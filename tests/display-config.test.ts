import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
  mkdir,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  displayConfigFilename,
  maxDisplayConfigBytes,
  readDisplayConfig,
  validateDisplayConfig,
  writeDisplayConfig,
} from '../apps/desktop/electron/display-config';

const target = {
  lastSessionId: 27,
  label: '',
  bounds: { x: -1920, y: -1080, width: 1920, height: 1080 },
  scaleFactor: 1.25,
  rotation: 90,
};
const dedicated = {
  version: 1,
  mode: 'dedicated',
  selectedByOperator: true,
  target,
};
const direct = { version: 1, mode: 'direct' };
const directories: string[] = [];
const renameFault = vi.hoisted(() => ({ fail: false }));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    rename: async (...args: Parameters<typeof actual.rename>) => {
      if (renameFault.fail)
        throw new Error('simulated pre-commit rename failure');
      return actual.rename(...args);
    },
  };
});

async function directory() {
  const path = await mkdtemp(join(tmpdir(), 'senkom-display-config-'));
  directories.push(path);
  return path;
}

afterEach(async () => {
  renameFault.fail = false;
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe('display configuration', () => {
  it('accepts direct and dedicated configuration, including negative coordinates and blank label', () => {
    expect(validateDisplayConfig(direct)).toEqual({
      status: 'valid',
      config: direct,
    });
    expect(validateDisplayConfig(dedicated)).toEqual({
      status: 'valid',
      config: dedicated,
    });
  });

  it('distinguishes absent file and never creates it while reading', async () => {
    const path = await directory();
    expect(await readDisplayConfig(path)).toEqual({ status: 'absent' });
    expect(await readdir(path)).toEqual([]);
  });

  it('round-trips and atomically replaces valid configuration', async () => {
    const path = await directory();
    expect(await writeDisplayConfig(path, direct)).toEqual({ status: 'saved' });
    expect(await writeDisplayConfig(path, dedicated)).toEqual({
      status: 'saved',
    });
    expect(await readDisplayConfig(path)).toEqual({
      status: 'valid',
      config: dedicated,
    });
    expect(await readdir(path)).toEqual([displayConfigFilename]);
  });

  it.each([
    ['non-object root', null, 'invalid_schema'],
    ['missing version', { mode: 'direct' }, 'invalid_schema'],
    ['unknown mode', { version: 1, mode: 'wall' }, 'invalid_schema'],
    [
      'unsupported version',
      { version: 2, mode: 'direct' },
      'unsupported_version',
    ],
    ['unexpected direct field', { ...direct, target }, 'invalid_schema'],
    [
      'false operator marker',
      { ...dedicated, selectedByOperator: false },
      'invalid_schema',
    ],
    [
      'missing target',
      { version: 1, mode: 'dedicated', selectedByOperator: true },
      'invalid_schema',
    ],
    [
      'invalid ID',
      { ...dedicated, target: { ...target, lastSessionId: '27' } },
      'invalid_schema',
    ],
    [
      'long label',
      { ...dedicated, target: { ...target, label: 'x'.repeat(129) } },
      'invalid_schema',
    ],
    [
      'zero width',
      {
        ...dedicated,
        target: { ...target, bounds: { ...target.bounds, width: 0 } },
      },
      'invalid_schema',
    ],
    [
      'unsafe edge',
      {
        ...dedicated,
        target: {
          ...target,
          bounds: { x: Number.MAX_SAFE_INTEGER, y: 0, width: 1, height: 1 },
        },
      },
      'invalid_schema',
    ],
    [
      'invalid scale',
      { ...dedicated, target: { ...target, scaleFactor: Infinity } },
      'invalid_schema',
    ],
    [
      'invalid rotation',
      { ...dedicated, target: { ...target, rotation: 45 } },
      'invalid_schema',
    ],
  ] as const)('rejects %s', (_name, value, status) => {
    expect(validateDisplayConfig(value).status).toBe(status);
  });

  it('distinguishes malformed JSON, unsupported version, and oversized input without changing files', async () => {
    const path = await directory();
    const file = join(path, displayConfigFilename);
    for (const [raw, status] of [
      ['{', 'invalid_json'],
      [JSON.stringify({ version: 2, mode: 'direct' }), 'unsupported_version'],
      [' '.repeat(maxDisplayConfigBytes + 1), 'oversized'],
    ] as const) {
      await writeFile(file, raw);
      expect((await readDisplayConfig(path)).status).toBe(status);
      expect(await readFile(file, 'utf8')).toBe(raw);
    }
  });

  it('accepts exact byte limit and rejects one byte more', async () => {
    const path = await directory();
    const file = join(path, displayConfigFilename);
    const raw = JSON.stringify(direct);
    await writeFile(file, raw.padEnd(maxDisplayConfigBytes, ' '));
    expect(await readDisplayConfig(path)).toEqual({
      status: 'valid',
      config: direct,
    });
    await writeFile(file, raw.padEnd(maxDisplayConfigBytes + 1, ' '));
    expect(await readDisplayConfig(path)).toEqual({ status: 'oversized' });
  });

  it('rejects invalid write before touching prior valid file', async () => {
    const path = await directory();
    const file = join(path, displayConfigFilename);
    await writeDisplayConfig(path, direct);
    const before = await readFile(file, 'utf8');
    expect(
      await writeDisplayConfig(path, { ...direct, mode: 'other' }),
    ).toEqual({ status: 'invalid_schema' });
    expect(await readFile(file, 'utf8')).toBe(before);
  });

  it('preserves prior configuration and cleans temporary file on simulated pre-commit failure', async () => {
    const path = await directory();
    const file = join(path, displayConfigFilename);
    expect(await writeDisplayConfig(path, direct)).toEqual({ status: 'saved' });
    const before = await readFile(file, 'utf8');
    renameFault.fail = true;
    expect(await writeDisplayConfig(path, dedicated)).toEqual({
      status: 'write_uncertain',
    });
    renameFault.fail = false;
    expect(await readFile(file, 'utf8')).toBe(before);
    expect(await readdir(path)).toEqual([displayConfigFilename]);
  });

  it('reports read failure separately from absence', async () => {
    const path = await directory();
    await mkdir(join(path, displayConfigFilename));
    expect(await readDisplayConfig(path)).toEqual({ status: 'read_failure' });
  });

  it('reports failed rename as uncertain and removes temporary file', async () => {
    const path = await directory();
    await mkdir(join(path, displayConfigFilename));
    expect(await writeDisplayConfig(path, direct)).toEqual({
      status: 'write_uncertain',
    });
    expect(await readdir(path)).toEqual([displayConfigFilename]);
  });
});
