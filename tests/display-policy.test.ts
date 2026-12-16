import { describe, expect, it } from 'vitest';
import type { DisplayInfo } from '@senkom/shared-types/viewer';
import type { DisplayConfig } from '../apps/desktop/electron/display-config';
import {
  deploymentIntent,
  matchesSavedTarget,
  recordCurrentSessionSelection,
  resolveDedicatedTarget,
} from '../apps/desktop/electron/display-policy';

const display = (
  id: number,
  x: number,
  label = `Display ${id}`,
  scaleFactor = 1,
): DisplayInfo => ({
  id,
  label,
  bounds: { x, y: -100, width: 1920, height: 1080 },
  workArea: { x, y: -100, width: 1920, height: 1040 },
  scaleFactor,
  rotation: 0,
});
const primary = display(1, 0);
const target = display(2, -1920, 'NVD', 1.25);
const config: DisplayConfig = {
  version: 1,
  mode: 'dedicated',
  selectedByOperator: true,
  target: {
    lastSessionId: target.id,
    label: target.label,
    bounds: target.bounds,
    scaleFactor: target.scaleFactor,
    rotation: 0,
  },
};

describe('deployment intent', () => {
  it('keeps absent and explicit direct separate from dedicated', () => {
    expect(deploymentIntent({ status: 'absent' })).toEqual({
      mode: 'direct',
      source: 'legacy',
    });
    expect(
      deploymentIntent({
        status: 'valid',
        config: { version: 1, mode: 'direct' },
      }),
    ).toEqual({ mode: 'direct', source: 'explicit' });
    expect(deploymentIntent({ status: 'valid', config })).toEqual({
      mode: 'dedicated',
      config,
    });
  });

  it('never converts corrupt configuration to direct', () => {
    expect(deploymentIntent({ status: 'invalid_json' })).toEqual({
      mode: 'configuration_error',
      reason: 'invalid_json',
    });
  });
});

describe('dedicated target resolution', () => {
  it('requires saved composite hints at Apply even when Electron ID matches', () => {
    const current = recordCurrentSessionSelection(2, [primary, target], 1)!;
    expect(matchesSavedTarget(config, current)).toBe(true);
    for (const changed of [
      { ...target, label: 'Changed' },
      { ...target, bounds: { ...target.bounds, x: -2000 } },
      { ...target, scaleFactor: 1 },
      { ...target, rotation: 90 },
    ]) {
      const selection = recordCurrentSessionSelection(
        2,
        [primary, changed],
        1,
      )!;
      expect(matchesSavedTarget(config, selection)).toBe(false);
    }
  });
  it('requires confirmation even when persisted ID and metadata match exactly', () => {
    expect(resolveDedicatedTarget(config, [primary, target], 1)).toEqual({
      status: 'confirmation_required',
      candidateId: 2,
    });
  });

  it('accepts only explicit current-process selection as a conditional candidate', () => {
    const selection = recordCurrentSessionSelection(2, [target, primary], 1);
    expect(selection).not.toBeNull();
    expect(
      resolveDedicatedTarget(config, [primary, target], 1, selection!),
    ).toEqual({ status: 'current_session_candidate', candidateId: 2 });
    expect(
      resolveDedicatedTarget(config, [target, primary], 1, selection!),
    ).toEqual({ status: 'current_session_candidate', candidateId: 2 });
    expect(
      resolveDedicatedTarget(
        config,
        [primary, target],
        1,
        JSON.parse(JSON.stringify(selection)),
      ),
    ).toEqual({ status: 'confirmation_required', candidateId: 2 });
  });

  it.each([
    ['changed label', { ...target, label: 'Changed' }],
    [
      'changed coordinates',
      { ...target, bounds: { ...target.bounds, x: -2000 } },
    ],
    [
      'changed resolution',
      { ...target, bounds: { ...target.bounds, width: 1600 } },
    ],
    ['changed scale', { ...target, scaleFactor: 1 }],
    ['changed rotation', { ...target, rotation: 90 }],
  ])('requires confirmation after %s', (_name, changed) => {
    const selection = recordCurrentSessionSelection(2, [primary, target], 1)!;
    expect(
      resolveDedicatedTarget(config, [primary, changed], 1, selection),
    ).toEqual({ status: 'confirmation_required', candidateId: 2 });
  });

  it('does not auto-accept changed ID with otherwise matching metadata', () => {
    const changed = { ...target, id: 9 };
    expect(resolveDedicatedTarget(config, [primary, changed], 1)).toEqual({
      status: 'confirmation_required',
      candidateId: 9,
    });
  });

  it('does not choose by label, resolution, or first non-primary display', () => {
    const other = display(3, -3840, 'NVD');
    expect(resolveDedicatedTarget(config, [primary, other], 1)).toEqual({
      status: 'missing',
    });
    expect(resolveDedicatedTarget(config, [other, primary], 1)).toEqual({
      status: 'missing',
    });
  });

  it('reports indistinguishable composite candidates as ambiguous', () => {
    const twin = { ...target, id: 9 };
    expect(resolveDedicatedTarget(config, [primary, target, twin], 1)).toEqual({
      status: 'ambiguous',
    });
  });

  it('rejects duplicate IDs and inconsistent primary information', () => {
    expect(
      resolveDedicatedTarget(config, [primary, target, { ...target }], 1),
    ).toEqual({ status: 'invalid_snapshot' });
    expect(resolveDedicatedTarget(config, [primary, target], 9)).toEqual({
      status: 'invalid_snapshot',
    });
    expect(resolveDedicatedTarget(config, [], 1)).toEqual({
      status: 'invalid_snapshot',
    });
  });

  it('rejects primary target and refuses another non-primary fallback', () => {
    expect(resolveDedicatedTarget(config, [primary, target], 2)).toEqual({
      status: 'primary_target',
      candidateId: 2,
    });
    expect(recordCurrentSessionSelection(2, [primary, target], 2)).toBeNull();
  });

  it('rejects invalid target geometry and selection of it', () => {
    const invalid = { ...target, bounds: { ...target.bounds, width: 0 } };
    expect(resolveDedicatedTarget(config, [primary, invalid], 1)).toEqual({
      status: 'invalid_target',
      candidateId: 2,
    });
    expect(recordCurrentSessionSelection(2, [primary, invalid], 1)).toBeNull();
    expect(
      recordCurrentSessionSelection(
        2,
        [primary, { ...target, workArea: { ...target.workArea, width: 0 } }],
        1,
      ),
    ).toBeNull();
  });

  it('does not turn dedicated failure into direct mode', () => {
    expect(resolveDedicatedTarget(config, [primary], 1)).toEqual({
      status: 'missing',
    });
    expect(deploymentIntent({ status: 'valid', config }).mode).toBe(
      'dedicated',
    );
    expect(
      resolveDedicatedTarget(
        { version: 1, mode: 'direct' },
        [primary, target],
        1,
      ),
    ).toEqual({ status: 'unconfigured' });
  });
});
