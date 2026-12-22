import { useEffect } from 'react';
import type { ProjectionSetting } from '../types.ts';
import { authoritativeEpsgForProjection, initProjections } from '../utils/projections.ts';
import { ensureCrsRegistered } from '../utils/crs/registry.ts';

export const PROJECTION_STORAGE_KEY = 'landsurv_projection';

const isFiniteEpsg = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** Last projection the user chose in this browser, or null when none is stored. */
export function readStoredProjection(): ProjectionSetting | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PROJECTION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ProjectionSetting> | null;
    if (!parsed || !isFiniteEpsg(parsed.epsg)) return null;
    return {
      state: typeof parsed.state === 'string' ? parsed.state : null,
      zoneName: typeof parsed.zoneName === 'string' ? parsed.zoneName : null,
      epsg: parsed.epsg,
      ...(isFiniteEpsg(parsed.epoch) ? { epoch: parsed.epoch } : {}),
    };
  } catch {
    return null;
  }
}

/** Remember the active projection so a reload keeps the user's CRS choice. */
export function persistProjection(projection: ProjectionSetting | null | undefined): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (!projection || !isFiniteEpsg(projection.epsg)) {
      localStorage.removeItem(PROJECTION_STORAGE_KEY);
      return;
    }
    localStorage.setItem(PROJECTION_STORAGE_KEY, JSON.stringify(projection));
  } catch {
    // Ignore unavailable storage (private browsing, quota).
  }
}

/**
 * Custom hook that initializes projection systems on component mount.
 * This sets up the coordinate projection library (proj4) with all necessary projection definitions.
 *
 * It also re-registers the last projection the user chose so a saved global
 * EPSG (including worldwide codes outside the bundled catalog) survives reload.
 *
 * @example
 * ```tsx
 * useProjectionInit(); // Call once in your root component
 * ```
 */
export function useProjectionInit(): void {
  useEffect(() => {
    initProjections();

    // Internal SPCS83 zone ids are registered by initProjections() and must
    // never be fetched as EPSG:27xxx, which are different real-world zones.
    const authoritative = authoritativeEpsgForProjection(readStoredProjection()?.epsg);
    if (authoritative) {
      void ensureCrsRegistered(authoritative).catch(() => {
        // Offline or unknown code: the stored projection remains selected and
        // projection-dependent tools report the failure when they run.
      });
    }
  }, []);
}
