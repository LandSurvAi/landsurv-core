import { readCadEntryMode, type CadEntryMode } from './freeCadPolicy.ts';
import { getCachedTrialSnapshot } from './freeCadTrial.ts';

/**
 * Map imagery entitlement.
 *
 * LandSurv-funded map imagery (the Google Static Maps proxy plus the NAIP,
 * PASDA, and State GIS clearinghouse proxies) is part of Business CAD. A Free
 * CAD device may download it while its 20 lifetime trial inferences remain;
 * once they are used, map downloads pause and only the drawing tools continue.
 *
 * A user-supplied Google Static Maps key is the documented way around this:
 * the key pays Google directly, so the app is no longer funding the imagery.
 *
 * The checks here are a courtesy gate, not a license. They read the same local
 * trial mirror the badge uses and fail open when no trial state is reachable,
 * so an offline device is never dead-ended.
 */

export const MAP_IMAGERY_LOCKED_ERROR_NAME = 'MapImageryLockedError';

export const MAP_IMAGERY_LOCKED_MESSAGE =
  'Map imagery is included with Business CAD. This device has used its 20 free trial inferences, '
  + 'so LandSurv map downloads are paused — drawing, editing, and exports stay free. '
  + 'To keep using map imagery here, add your own Google Static Maps API key in Settings → Map Imagery '
  + 'and choose a Google provider (satellite, hybrid, road, or terrain).';

const SUPERUSER_STORAGE = 'landsurv_superuser';
const SERVICE_KEY_STORAGE = 'landsurv_service_key';
const API_KEY_STORAGE = 'landsurv_user_api_key';
const SERVICE_EXPIRY_STORAGE = 'landsurv_service_access_expires_at';
const SERVICE_TIMER_OVERRIDE_STORAGE = 'landsurv_service_disable_free_cycle_timer';
const CREDITS_STORAGE = 'landsurv_compute_credits';

export interface MapImageryTrialInput {
  /** CadEntryMode; defaults to the persisted entry mode. */
  cadEntryMode?: CadEntryMode;
  /** Trial prompts left; defaults to the cached trial snapshot. */
  trialRemaining?: number | null;
  /** Paid entitlement (superuser, LandSurv key, service access, or credits). */
  hasBusinessEntitlement?: boolean;
}

function storageOrNull(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function read(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * True when this device holds a paid/entitled LandSurv access state. Mirrors
 * the trial-meter exemptions in `services/freeCadMetering.ts`.
 */
export function hasBusinessMapEntitlement(storage: Storage | null = storageOrNull()): boolean {
  if (!storage) return false;
  if (read(storage, SUPERUSER_STORAGE) === 'true') return true;
  if (read(storage, SERVICE_TIMER_OVERRIDE_STORAGE) === 'true') return true;

  const credits = Number(read(storage, CREDITS_STORAGE) || 0);
  if (Number.isFinite(credits) && credits > 0) return true;

  const serviceKey = read(storage, SERVICE_KEY_STORAGE) ?? '';
  const apiKey = read(storage, API_KEY_STORAGE) ?? '';
  if (serviceKey.startsWith('lsa_') || apiKey.startsWith('lsa_')) return true;

  const expiresAt = read(storage, SERVICE_EXPIRY_STORAGE);
  if (expiresAt) {
    const time = new Date(expiresAt).getTime();
    if (Number.isFinite(time) && time > Date.now()) return true;
  }
  return false;
}

/**
 * True when the Free CAD trial has spent its 20 inferences and no paid
 * entitlement covers map imagery. Callers that hold their own Google key
 * should use `isAppFundedMapImageryLocked` instead.
 */
export function isMapImageryTrialLocked(input: MapImageryTrialInput = {}): boolean {
  const mode = input.cadEntryMode ?? readCadEntryMode();
  if (mode !== 'free') return false;
  if (input.hasBusinessEntitlement ?? hasBusinessMapEntitlement()) return false;

  const remaining = input.trialRemaining === undefined
    ? (getCachedTrialSnapshot()?.remaining ?? null)
    : input.trialRemaining;
  return remaining !== null && remaining <= 0;
}

/**
 * True when a request would be served with LandSurv's own map keys. A personal
 * Google Static Maps key removes the block because it funds the request itself.
 */
export function isAppFundedMapImageryLocked(input: { mapsKey?: string | null } = {}): boolean {
  if (input.mapsKey?.trim()) return false;
  return isMapImageryTrialLocked();
}

export function mapImageryLockedError(message = MAP_IMAGERY_LOCKED_MESSAGE): Error {
  const error = new Error(message);
  error.name = MAP_IMAGERY_LOCKED_ERROR_NAME;
  return error;
}

export function isMapImageryLockedError(error: unknown): boolean {
  return error instanceof Error && error.name === MAP_IMAGERY_LOCKED_ERROR_NAME;
}
