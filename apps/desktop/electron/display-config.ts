import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { atomicJson } from './storage';

export const displayConfigFilename = 'display-config.json';
// ponytail: 4 KiB covers this fixed schema; raise only when a reviewed schema version needs more data.
export const maxDisplayConfigBytes = 4096;

export interface DisplayBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TargetHints {
  lastSessionId: number;
  label: string;
  bounds: DisplayBounds;
  scaleFactor: number;
  rotation: 0 | 90 | 180 | 270;
}

export type DisplayConfig =
  | { version: 1; mode: 'direct' }
  | {
      version: 1;
      mode: 'dedicated';
      selectedByOperator: true;
      target: TargetHints;
    };

export type ConfigValidation =
  | { status: 'valid'; config: DisplayConfig }
  | { status: 'unsupported_version' | 'invalid_schema' };

export type ConfigRead =
  | { status: 'absent' }
  | { status: 'valid'; config: DisplayConfig }
  | {
      status:
        | 'invalid_json'
        | 'invalid_schema'
        | 'unsupported_version'
        | 'oversized'
        | 'read_failure';
    };

export type ConfigWrite =
  | { status: 'saved' }
  | { status: 'invalid_schema' | 'unsupported_version' }
  | { status: 'write_uncertain' };

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const fields = (value: Record<string, unknown>, expected: string[]) =>
  Object.keys(value).sort().join(',') === expected.sort().join(',');

export const validDisplayBounds = (value: unknown): value is DisplayBounds =>
  object(value) &&
  fields(value, ['x', 'y', 'width', 'height']) &&
  [value.x, value.y, value.width, value.height].every(Number.isSafeInteger) &&
  (value.width as number) > 0 &&
  (value.height as number) > 0 &&
  Number.isSafeInteger((value.x as number) + (value.width as number)) &&
  Number.isSafeInteger((value.y as number) + (value.height as number));

export function validTargetHints(value: unknown): value is TargetHints {
  return (
    object(value) &&
    fields(value, [
      'lastSessionId',
      'label',
      'bounds',
      'scaleFactor',
      'rotation',
    ]) &&
    Number.isSafeInteger(value.lastSessionId) &&
    typeof value.label === 'string' &&
    value.label.length <= 128 &&
    validDisplayBounds(value.bounds) &&
    typeof value.scaleFactor === 'number' &&
    Number.isFinite(value.scaleFactor) &&
    value.scaleFactor > 0 &&
    [0, 90, 180, 270].includes(value.rotation as number)
  );
}

export function validateDisplayConfig(value: unknown): ConfigValidation {
  if (!object(value)) return { status: 'invalid_schema' };
  if (!('version' in value) || !Number.isSafeInteger(value.version)) {
    return { status: 'invalid_schema' };
  }
  if (value.version !== 1) {
    return { status: 'unsupported_version' };
  }
  if (value.mode === 'direct' && fields(value, ['version', 'mode'])) {
    return { status: 'valid', config: value as unknown as DisplayConfig };
  }
  if (
    value.mode === 'dedicated' &&
    fields(value, ['version', 'mode', 'selectedByOperator', 'target']) &&
    value.selectedByOperator === true &&
    validTargetHints(value.target)
  ) {
    return { status: 'valid', config: value as unknown as DisplayConfig };
  }
  return { status: 'invalid_schema' };
}

export async function readDisplayConfig(
  directory: string,
): Promise<ConfigRead> {
  const path = join(directory, displayConfigFilename);
  try {
    if ((await stat(path)).size > maxDisplayConfigBytes) {
      return { status: 'oversized' };
    }
    const raw = await readFile(path, 'utf8');
    if (Buffer.byteLength(raw) > maxDisplayConfigBytes) {
      return { status: 'oversized' };
    }
    try {
      const result = validateDisplayConfig(JSON.parse(raw));
      return result;
    } catch {
      return { status: 'invalid_json' };
    }
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT'
      ? { status: 'absent' }
      : { status: 'read_failure' };
  }
}

export async function writeDisplayConfig(
  directory: string,
  value: unknown,
): Promise<ConfigWrite> {
  const result = validateDisplayConfig(value);
  if (result.status !== 'valid') return result;
  if (
    Buffer.byteLength(JSON.stringify(result.config)) > maxDisplayConfigBytes
  ) {
    return { status: 'invalid_schema' };
  }
  try {
    await atomicJson(join(directory, displayConfigFilename), result.config);
    return { status: 'saved' };
  } catch {
    // Rename may have committed before an error became observable; caller must reread.
    return { status: 'write_uncertain' };
  }
}
