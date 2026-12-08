import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it, vi } from 'vitest';
import {
  displayConfigFilename,
  writeDisplayConfig,
} from '../apps/desktop/electron/display-config';
import {
  acceptsRoleRequest,
  assetPath,
  recoveryUrl,
  settingsUrl,
} from '../apps/desktop/electron/security';
import {
  recordCurrentSessionSelection,
  resolveDedicatedTarget,
} from '../apps/desktop/electron/display-policy';
import type { DisplayInfo } from '@senkom/shared-types/viewer';

const directory = resolve('apps/desktop/dist/renderer');
const postRenameFault = vi.hoisted(() => ({ enabled: false }));
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    rename: async (...args: Parameters<typeof actual.rename>) => {
      await actual.rename(...args);
      if (postRenameFault.enabled)
        throw new Error('synthetic post-rename failure');
    },
  };
});

it('SB-NEG14: post-rename uncertainty leaves observable new state', async () => {
  const path = await mkdtemp(join(tmpdir(), 'senkom-stage-b-write-'));
  try {
    postRenameFault.enabled = true;
    expect(
      await writeDisplayConfig(path, { version: 1, mode: 'direct' }),
    ).toEqual({ status: 'write_uncertain' });
    expect(
      JSON.parse(await readFile(join(path, displayConfigFilename), 'utf8')),
    ).toEqual({
      version: 1,
      mode: 'direct',
    });
  } finally {
    postRenameFault.enabled = false;
    await rm(path, { recursive: true, force: true });
  }
});
const display = (id: number, x: number): DisplayInfo => ({
  id,
  label: `Synthetic ${id}`,
  bounds: { x, y: 0, width: 1920, height: 1080 },
  workArea: { x, y: 0, width: 1920, height: 1040 },
  scaleFactor: 1,
  rotation: 0,
});

it('SB-NEG07/21/32: exact role route and main frame only', () => {
  expect(acceptsRoleRequest('settings', settingsUrl, true, 0, 0)).toBe(true);
  expect(acceptsRoleRequest('recovery', recoveryUrl, true, 0, 0)).toBe(true);
  for (const [role, url, frame, count] of [
    ['settings', recoveryUrl, true, 0],
    ['settings', settingsUrl + '?x=1', true, 0],
    ['settings', settingsUrl, false, 0],
    ['settings', settingsUrl, true, 1],
  ] as const)
    expect(acceptsRoleRequest(role, url, frame, count, 0)).toBe(false);
  expect(assetPath(settingsUrl, directory)).toBe(
    resolve(directory, 'settings.html'),
  );
  expect(assetPath(recoveryUrl, directory)).toBe(
    resolve(directory, 'recovery.html'),
  );
  expect(assetPath(settingsUrl + '?x=1', directory)).toBeNull();
});

it('SB-NEG27/28: rejects primary, missing, and ambiguous display selection', () => {
  const primary = display(1, 0);
  const target = display(2, 1920);
  expect(recordCurrentSessionSelection(1, [primary, target], 1)).toBeNull();
  expect(recordCurrentSessionSelection(3, [primary, target], 1)).toBeNull();
  const selection = recordCurrentSessionSelection(2, [primary, target], 1);
  expect(selection).not.toBeNull();
  const config = {
    version: 1 as const,
    mode: 'dedicated' as const,
    selectedByOperator: true as const,
    target: selection!.target,
  };
  expect(
    resolveDedicatedTarget(config, [primary, target], 1, selection!),
  ).toMatchObject({
    status: 'current_session_candidate',
  });
  expect(
    resolveDedicatedTarget(config, [primary, target], 2, selection!),
  ).toMatchObject({
    status: 'primary_target',
  });
  expect(resolveDedicatedTarget(config, [primary], 1)).toMatchObject({
    status: 'missing',
  });
  expect(
    resolveDedicatedTarget(config, [primary, target, { ...target, id: 3 }], 1),
  ).toMatchObject({ status: 'ambiguous' });
});
