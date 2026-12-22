/**
 * Superuser (operator) session for the browser.
 *
 * The unlock password is not part of this bundle anymore: it is exchanged with
 * POST /api/auth/superuser for a short-lived signed session, and the app only
 * reports superuser status while that server-issued token is present. A
 * hand-edited `landsurv_superuser` flag alone no longer produces a session.
 */

export const SUPERUSER_TOKEN_STORAGE = 'landsurv_superuser_token';
export const SUPERUSER_FLAG_STORAGE = 'landsurv_superuser';

export interface SuperUserSession {
  token: string;
  expiresAt: string | null;
}

function safeGet(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    /* storage disabled — the session simply will not survive a reload */
  }
}

function safeRemove(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function getStoredSuperUserToken(): string | null {
  const token = safeGet(SUPERUSER_TOKEN_STORAGE)?.trim();
  return token ? token : null;
}

/** True only when a server-issued token is present *and* the flag mirrors it. */
export function hasStoredSuperUserSession(): boolean {
  return Boolean(getStoredSuperUserToken()) && safeGet(SUPERUSER_FLAG_STORAGE) === 'true';
}

export function storeSuperUserSession(session: SuperUserSession): void {
  safeSet(SUPERUSER_TOKEN_STORAGE, session.token);
  safeSet(SUPERUSER_FLAG_STORAGE, 'true');
}

export function clearSuperUserSession(): void {
  safeRemove(SUPERUSER_TOKEN_STORAGE);
  safeRemove(SUPERUSER_FLAG_STORAGE);
}

/** Ask the server to trade the operator password for a signed session. */
export async function requestSuperUserSession(password: string): Promise<SuperUserSession | null> {
  const candidate = password.trim();
  if (!candidate) return null;

  try {
    const response = await fetch('/api/auth/superuser', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: candidate }),
    });
    if (!response.ok) return null;

    const payload = (await response.json().catch(() => null)) as
      | { token?: unknown; expiresAt?: unknown }
      | null;
    if (!payload || typeof payload.token !== 'string' || !payload.token.trim()) return null;

    const session: SuperUserSession = {
      token: payload.token,
      expiresAt: typeof payload.expiresAt === 'string' ? payload.expiresAt : null,
    };
    storeSuperUserSession(session);
    return session;
  } catch {
    return null;
  }
}

/**
 * Re-validate the stored session with the server. An explicit rejection clears
 * it; a network failure keeps the token (so a later request can retry) but does
 * not claim superuser for this session.
 */
export async function verifyStoredSuperUserSession(): Promise<boolean> {
  const token = getStoredSuperUserToken();
  if (!token) return false;

  try {
    const response = await fetch('/api/auth/superuser', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      clearSuperUserSession();
      return false;
    }
    const payload = (await response.json().catch(() => null)) as { superUser?: unknown } | null;
    if (payload?.superUser !== true) {
      clearSuperUserSession();
      return false;
    }
    safeSet(SUPERUSER_FLAG_STORAGE, 'true');
    return true;
  } catch {
    return false;
  }
}
