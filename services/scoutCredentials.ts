/**
 * Scout credential flow (client side).
 *
 * Scout can ask for a sign-in in two ways: the model emits a
 * `request_credentials` directive, or a scrape reveals a verified portal's
 * login wall. Both land in the store and render as one Quick Thought card.
 * The card posts the values once to `/api/scout/credentials/login`; the
 * backend hands them to Scout's session-scoped browser and returns a status
 * message, never the credentials. Everything here is deliberately free of
 * model/chat plumbing so a password cannot leak into a transcript.
 */

import type { ScoutCredentialField, ScoutCredentialRequest } from '../types.ts';
import {
  detectScoutCredentialLoginWall,
  type ScoutCredentialPortal,
} from '../constants/scoutCredentialPortals.ts';
import { scoutActivityStore } from './scoutActivityStore.ts';

const USERNAME_STORAGE_PREFIX = 'landsurv.scoutCredential.username.';

/** Portal sign-in screens ask for a username and a password unless they say otherwise. */
export const DEFAULT_SCOUT_CREDENTIAL_FIELDS: ScoutCredentialField[] = ['username', 'password'];

/** Portals signed in during this tab; stops re-prompting after a successful login. */
const authenticatedPortals = new Set<string>();

export interface RequestScoutCredentialsInput {
  portal: ScoutCredentialPortal;
  /** Run that needs the sign-in; defaults to the primary Scout run. */
  runId?: string | null;
  loginUrl?: string;
  reason?: string;
  continuePrompt?: string;
  /** Inputs this sign-in screen needs, when it is not the portal's default. */
  fields?: ScoutCredentialField[];
  /** Instruction shown above the inputs (e.g. check the email for a code). */
  notice?: string;
}

/** Open (or reuse) the Quick Thought sign-in card for this portal. */
export function requestScoutCredentials(input: RequestScoutCredentialsInput): ScoutCredentialRequest {
  const { portal } = input;
  const runId = input.runId ?? scoutActivityStore.getSnapshot()?.id ?? undefined;
  const open = scoutActivityStore.getCredentialRequest();
  const alreadyOpen = Boolean(
    open
    && open.portalId === portal.id
    && (open.status === 'pending' || open.status === 'authenticating'),
  );

  const loginUrl = input.loginUrl || portal.loginUrl;
  let host = portal.hosts[0] ?? '';
  try {
    host = new URL(loginUrl).hostname || host;
  } catch {
    /* keep the registry host */
  }

  const request = scoutActivityStore.requestCredentials({
    portalId: portal.id,
    label: portal.label,
    loginUrl,
    host,
    accountUrl: portal.accountUrl,
    reason: input.reason || portal.reason,
    continuePrompt: input.continuePrompt || portal.continuePrompt,
    fields: input.fields?.length
      ? input.fields
      : portal.fields?.length
        ? portal.fields
        : DEFAULT_SCOUT_CREDENTIAL_FIELDS,
    ...(input.notice ? { notice: input.notice } : {}),
    runId,
  });

  if (!alreadyOpen && runId) {
    scoutActivityStore.narrate(
      runId,
      `${portal.label} needs a sign-in. Enter it in Quick Thought — Scout keeps it out of the page and chat.`,
      'warn',
    );
  }
  return request;
}

/**
 * Detect a verified login wall on the page Scout just read and, when the user
 * has not already signed in during this tab, open the card. Returns the open
 * request so callers can tailor their tool result.
 */
export function detectAndRequestScoutCredentials(
  url: string | null | undefined,
  pageText: string | null | undefined,
  runId?: string | null,
): ScoutCredentialRequest | null {
  const portal = detectScoutCredentialLoginWall(url, pageText);
  if (!portal || isScoutPortalAuthenticated(portal.id)) return null;

  const open = scoutActivityStore.getCredentialRequest();
  if (open && open.portalId === portal.id && open.status === 'pending') return open;

  return requestScoutCredentials({ portal, runId });
}

export interface ScoutSignInResult {
  ok: boolean;
  loggedIn: boolean;
  message: string;
  /** Scout's machine-readable outcome, e.g. `verification-required`. */
  reason?: string;
  url?: string;
}

/** Hand the credentials to the guarded backend route; nothing is stored here. */
export async function signInToScoutPortal(input: {
  portal: ScoutCredentialPortal;
  /** Omitted when finishing with a verification code on the portal's own screen. */
  username?: string;
  password?: string;
  /** Code the portal emailed, for a verification step after the password. */
  code?: string;
  session: string;
}): Promise<ScoutSignInResult> {
  try {
    const body: Record<string, string> = {
      portalId: input.portal.id,
      loginUrl: input.portal.loginUrl,
      session: input.session,
    };
    if (input.username) body.username = input.username;
    if (input.password) body.password = input.password;
    if (input.code) body.code = input.code;

    const response = await fetch('/api/scout/credentials/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => null) as {
      ok?: boolean;
      loggedIn?: boolean;
      message?: string;
      error?: string;
      reason?: string;
      url?: string;
    } | null;

    if (!response.ok) {
      return {
        ok: false,
        loggedIn: false,
        message: redactScoutCredentialMessage(
          payload?.message || payload?.error || `Scout sign-in failed (HTTP ${response.status}).`,
          [input.username, input.password, input.code],
        ),
        reason: payload?.reason,
      };
    }
    return {
      ok: true,
      loggedIn: Boolean(payload?.loggedIn),
      message: redactScoutCredentialMessage(
        payload?.message || '',
        [input.username, input.password, input.code],
      ),
      reason: payload?.reason,
      url: payload?.url,
    };
  } catch (error) {
    return {
      ok: false,
      loggedIn: false,
      message: error instanceof Error ? error.message : 'Scout sign-in failed.',
    };
  }
}

export interface ScoutCredentialFollowUp {
  fields: ScoutCredentialField[];
  notice: string;
}

const VERIFICATION_PAGE_RE = /reason=verification-required|verification code|one-?time (?:code|passcode)|check your (?:e-?mail|inbox)|verify your (?:e-?mail|account)|authenticator|two-factor|security code/i;

/**
 * A rejected password is not a follow-up: keep asking for the same values.
 * A verification screen is: the portal emailed a code, so switch the card to
 * asking for that code and tell the user to check the inbox.
 */
export function scoutCredentialFollowUp(
  result: Pick<ScoutSignInResult, 'loggedIn' | 'reason' | 'message'>,
): ScoutCredentialFollowUp | null {
  if (result.loggedIn) return null;
  if (result.reason !== 'verification-required' && !VERIFICATION_PAGE_RE.test(result.message ?? '')) {
    return null;
  }
  return {
    fields: ['code'],
    notice: 'The portal emailed a verification code to the address on this account. Check that inbox, then enter the code here to finish signing in.',
  };
}

/** Defensive: strip credential text if an upstream ever echoes it back. */
export function redactScoutCredentialMessage(
  message: string,
  secrets: Array<string | undefined | null>,
): string {
  let out = String(message ?? '');
  for (const secret of secrets) {
    const value = String(secret ?? '');
    if (value.length >= 3) out = out.split(value).join('[redacted]');
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, 240);
}

export function isScoutPortalAuthenticated(portalId: string): boolean {
  return authenticatedPortals.has(portalId);
}

export function markScoutPortalAuthenticated(portalId: string): void {
  authenticatedPortals.add(portalId);
}

export function resetScoutCredentialSession(): void {
  authenticatedPortals.clear();
}

export function readRememberedScoutUsername(portalId: string): string {
  try {
    if (typeof localStorage === 'undefined') return '';
    return localStorage.getItem(`${USERNAME_STORAGE_PREFIX}${portalId}`) ?? '';
  } catch {
    return '';
  }
}

export function rememberScoutUsername(portalId: string, username: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${USERNAME_STORAGE_PREFIX}${portalId}`, username);
    }
  } catch {
    /* private mode / quota — the sign-in still works */
  }
}

export function forgetScoutUsername(portalId: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(`${USERNAME_STORAGE_PREFIX}${portalId}`);
    }
  } catch {
    /* ignore */
  }
}
