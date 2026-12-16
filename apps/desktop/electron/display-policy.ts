import type { DisplayInfo } from '@senkom/shared-types/viewer';
import type { ConfigRead, DisplayConfig, TargetHints } from './display-config';
import { validDisplayBounds, validTargetHints } from './display-config';

export type DeploymentIntent =
  | { mode: 'direct'; source: 'legacy' | 'explicit' }
  | { mode: 'dedicated'; config: Extract<DisplayConfig, { mode: 'dedicated' }> }
  | {
      mode: 'configuration_error';
      reason: Exclude<ConfigRead['status'], 'absent' | 'valid'>;
    };

export function deploymentIntent(read: ConfigRead): DeploymentIntent {
  if (read.status === 'absent') return { mode: 'direct', source: 'legacy' };
  if (read.status !== 'valid') {
    return { mode: 'configuration_error', reason: read.status };
  }
  return read.config.mode === 'direct'
    ? { mode: 'direct', source: 'explicit' }
    : { mode: 'dedicated', config: read.config };
}

const selectionBrand: unique symbol = Symbol(
  'current-session display selection',
);
export interface CurrentSessionSelection {
  readonly [selectionBrand]: true;
  readonly target: TargetHints;
}

export type TargetResolution =
  | { status: 'unconfigured' | 'missing' | 'ambiguous' | 'invalid_snapshot' }
  | {
      status: 'invalid_target' | 'primary_target' | 'confirmation_required';
      candidateId: number;
    }
  | { status: 'current_session_candidate'; candidateId: number };

function hints(display: DisplayInfo): TargetHints {
  return {
    lastSessionId: display.id,
    label: display.label,
    bounds: { ...display.bounds },
    scaleFactor: display.scaleFactor,
    rotation: display.rotation as TargetHints['rotation'],
  };
}

function sameMetadata(a: TargetHints, b: TargetHints): boolean {
  return (
    a.label === b.label &&
    a.bounds.x === b.bounds.x &&
    a.bounds.y === b.bounds.y &&
    a.bounds.width === b.bounds.width &&
    a.bounds.height === b.bounds.height &&
    a.scaleFactor === b.scaleFactor &&
    a.rotation === b.rotation
  );
}

// Apply needs saved composite hints, never the previous Electron ID alone.
export function matchesSavedTarget(
  config: DisplayConfig,
  selected: CurrentSessionSelection,
): boolean {
  return (
    config.mode === 'dedicated' && sameMetadata(config.target, selected.target)
  );
}

function validSnapshot(displays: DisplayInfo[], primaryId: number): boolean {
  return (
    Number.isSafeInteger(primaryId) &&
    displays.some((display) => display.id === primaryId) &&
    new Set(displays.map((display) => display.id)).size === displays.length &&
    displays.every(
      (display) =>
        Number.isSafeInteger(display.id) &&
        typeof display.label === 'string' &&
        display.label.length <= 128,
    )
  );
}

// Call only after explicit local operator selection; never reconstruct this value from JSON.
export function recordCurrentSessionSelection(
  selectedId: number,
  displays: DisplayInfo[],
  primaryId: number,
): CurrentSessionSelection | null {
  if (!validSnapshot(displays, primaryId) || selectedId === primaryId)
    return null;
  const selected = displays.find((display) => display.id === selectedId);
  if (
    !selected ||
    !validTargetHints(hints(selected)) ||
    !validDisplayBounds(selected.workArea)
  )
    return null;
  return { [selectionBrand]: true, target: hints(selected) };
}

export function resolveDedicatedTarget(
  config: DisplayConfig,
  displays: DisplayInfo[],
  primaryId: number,
  selection?: CurrentSessionSelection,
): TargetResolution {
  if (config.mode !== 'dedicated') return { status: 'unconfigured' };
  if (!validSnapshot(displays, primaryId))
    return { status: 'invalid_snapshot' };

  const current =
    selection?.[selectionBrand] === true ? selection.target : null;
  const expected = current ?? config.target;
  const exact = displays.filter((display) =>
    sameMetadata(hints(display), expected),
  );
  if (exact.length > 1) return { status: 'ambiguous' };
  const idMatch = displays.find(
    (display) => display.id === expected.lastSessionId,
  );
  const candidate = exact[0] ?? idMatch;
  if (!candidate) return { status: 'missing' };
  if (candidate.id === primaryId) {
    return { status: 'primary_target', candidateId: candidate.id };
  }
  if (
    !validDisplayBounds(candidate.bounds) ||
    !validDisplayBounds(candidate.workArea) ||
    !validTargetHints(hints(candidate)) ||
    !Number.isFinite(candidate.scaleFactor)
  ) {
    return { status: 'invalid_target', candidateId: candidate.id };
  }
  if (
    current &&
    candidate.id === current.lastSessionId &&
    sameMetadata(hints(candidate), current)
  ) {
    return { status: 'current_session_candidate', candidateId: candidate.id };
  }
  return { status: 'confirmation_required', candidateId: candidate.id };
}
