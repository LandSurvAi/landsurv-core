/**
 * Developer-session flag.
 *
 * A device that typed "it's me" and was approved in the DevOps Audience tab
 * runs as the operator's dev session. The flag is cosmetic: it enables the
 * Decision 1 inspector and pulses the File menu red. It never grants
 * entitlement or access.
 *
 * The status is cached so the flag survives reloads and offline use; a failed
 * refresh keeps the last known value instead of clearing it. An opted-out
 * device stays off even while DevOps still lists its claim as approved, so
 * "it's me" is not the only way back: "it's not me" (or "disable dev mode")
 * pins the flag off locally until the owner claims the device again.
 */

import { getDeviceFingerprint } from './deviceFingerprint.ts';

export type DeveloperSessionStatus = 'unknown' | 'none' | 'pending' | 'approved' | 'rejected';
export type DeveloperClaimStatus = Exclude<DeveloperSessionStatus, 'unknown'>;

const STORAGE_KEY = 'landsurv_developer_session';
const OPT_OUT_KEY = 'landsurv_developer_session_off';
const REQUEST_TIMEOUT_MS = 8000;

function apiBase(): string {
  const env = (import.meta as any)?.env;
  const configured = env?.VITE_API_URL as string | undefined;
  if (!configured) return '';
  return configured.replace(/\/api\/?$/, '');
}

function isClaimStatus(value: unknown): value is DeveloperClaimStatus {
  return value === 'none' || value === 'pending' || value === 'approved' || value === 'rejected';
}

function readCachedStatus(): DeveloperSessionStatus {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return isClaimStatus(raw) ? raw : 'unknown';
  } catch {
    return 'unknown';
  }
}

function readOptOut(): boolean {
  try {
    return window.localStorage.getItem(OPT_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

let currentStatus: DeveloperSessionStatus = readCachedStatus();
let optedOut = readOptOut();

export function getDeveloperSessionStatus(): DeveloperSessionStatus {
  return currentStatus;
}

/** True when DevOps approved this device's "it's me" claim and it is not opted out. */
export function isDeveloperSession(): boolean {
  return currentStatus === 'approved' && !optedOut;
}

/** True after the owner turned the dev session off on this device. */
export function isDeveloperSessionOptedOut(): boolean {
  return optedOut;
}

/**
 * Apply a status the caller already knows, such as an "it's me" response.
 * `explicit` marks a fresh "it's me" claim, which clears an earlier opt-out so
 * the owner can turn dev mode back on from chat.
 */
export function applyDeveloperSessionStatus(
  status: DeveloperClaimStatus | null | undefined,
  options?: { explicit?: boolean },
): boolean {
  if (isClaimStatus(status)) {
    currentStatus = status;
    try {
      window.localStorage.setItem(STORAGE_KEY, status);
    } catch {
      /* storage disabled — the in-memory flag still works for this session */
    }
  }
  if (options?.explicit) clearOptOut();
  return isDeveloperSession();
}

/**
 * Turn the dev session off on this device without touching the approved claim.
 * The opt-out is local and survives reloads and focus refreshes.
 */
export function disableDeveloperSession(): boolean {
  optedOut = true;
  try {
    window.localStorage.setItem(OPT_OUT_KEY, '1');
  } catch {
    /* storage disabled — the in-memory opt-out still works for this session */
  }
  return isDeveloperSession();
}

function clearOptOut(): void {
  optedOut = false;
  try {
    window.localStorage.removeItem(OPT_OUT_KEY);
  } catch {
    /* storage disabled — the in-memory flag already changed */
  }
}

/** Re-read this device's claim from the ledger. Keeps the cached flag on failure. */
export async function refreshDeveloperSession(): Promise<boolean> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;

  try {
    const fingerprint = await getDeviceFingerprint();
    if (!fingerprint.id) return isDeveloperSession();

    const response = await fetch(
      `${apiBase()}/api/deeds/developer-claim?fingerprintId=${encodeURIComponent(fingerprint.id)}`,
      { cache: 'no-store', signal: controller?.signal },
    );
    if (!response.ok) return isDeveloperSession();

    const data = (await response.json().catch(() => null)) as { status?: unknown } | null;
    if (isClaimStatus(data?.status)) applyDeveloperSessionStatus(data.status);
    return isDeveloperSession();
  } catch {
    return isDeveloperSession();
  } finally {
    if (timer) clearTimeout(timer);
  }
}
