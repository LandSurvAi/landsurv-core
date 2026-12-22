/**
 * Live bridge between the Raw Replay scene and the docked A2UI surface
 * overview. The scene owns the review state and the camera; the surface reads
 * snapshots and calls actions, so docking never forks the review.
 */

export const SURFACE_OVERVIEW_KEY = 'raw-replay-surface-overview';

export interface SurfaceOverviewSnapshot {
  active: boolean;
  fileName: string | null;
  unitLabel: string;
  reviewOpen: boolean;
  inSurface: number;
  cuts: number;
  minZ: number | null;
  maxZ: number | null;
  planeZ: number;
  weight: number;
  bandUnits: number;
  pad: number;
  step: number;
  removed: number;
  isOrtho: boolean;
  overviewMode: boolean;
}

export interface SurfaceOverviewActions {
  setPlaneZ: (elevation: number) => void;
  setWeight: (weight: number) => void;
  cutBand: () => void;
  undo: () => void;
  reset: () => void;
  openReview: () => void;
  closeReview: () => void;
  enterOverview: () => void;
  spinBy: (radians: number) => void;
  northUp: () => void;
}

const EMPTY: SurfaceOverviewSnapshot = {
  active: false,
  fileName: null,
  unitLabel: 'ft',
  reviewOpen: false,
  inSurface: 0,
  cuts: 0,
  minZ: null,
  maxZ: null,
  planeZ: 0,
  weight: 0.35,
  bandUnits: 1,
  pad: 1,
  step: 0.01,
  removed: 0,
  isOrtho: false,
  overviewMode: false,
};

let snapshot: SurfaceOverviewSnapshot = EMPTY;
let actions: SurfaceOverviewActions | null = null;
const listeners = new Set<() => void>();

const emit = () => {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      /* a broken surface must never take the scene down */
    }
  }
};

export function subscribeSurfaceOverview(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSurfaceOverviewSnapshot(): SurfaceOverviewSnapshot {
  return snapshot;
}

export function publishSurfaceOverview(patch: Partial<SurfaceOverviewSnapshot>): void {
  const keys = Object.keys(patch) as Array<keyof SurfaceOverviewSnapshot>;
  let changed = false;
  for (const key of keys) {
    if (snapshot[key] !== patch[key]) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  snapshot = { ...snapshot, ...patch } as SurfaceOverviewSnapshot;
  emit();
}

export function registerSurfaceOverviewActions(next: SurfaceOverviewActions): void {
  actions = next;
}

export function getSurfaceOverviewActions(): SurfaceOverviewActions | null {
  return actions;
}

export function clearSurfaceOverview(): void {
  actions = null;
  if (snapshot === EMPTY) return;
  snapshot = EMPTY;
  emit();
}
