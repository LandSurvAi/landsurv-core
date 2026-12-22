/**
 * Scout sign-in portals.
 *
 * Some public records sit behind a free account — Montgomery County, PA
 * recorded deeds are the beachhead — so Scout may ask the user for a sign-in.
 * The password is typed into a Quick Thought card, posted once to the backend's
 * guarded login route, and filled into Scout's own browser session. It is never
 * written to chat, model context, activity events, or the shared GIS index.
 *
 * A portal is listed here only when its login page, host, and self-service
 * account path have been verified. Add the next county by appending one entry
 * and mirroring it in backend/src/services/scoutCredentialPortals.ts.
 */

import type { ScoutCredentialField } from '../types.ts';

export interface ScoutCredentialPortal {
  /** Stable id shared with the backend allowlist. */
  id: string;
  label: string;
  state: string;
  stateAbbr: string;
  county?: string;
  /** Official sign-in page Scout fills. */
  loginUrl: string;
  /** Hosts allowed to receive a credential post (exact host or subdomain). */
  hosts: string[];
  /** Self-service account creation, when the portal offers one. */
  accountUrl?: string;
  /** Inputs the portal's sign-in screen asks for, in order. */
  fields?: ScoutCredentialField[];
  /** Label for the identity input when the portal calls it something else. */
  identityLabel?: string;
  /** What signing in unlocks, phrased for the user. */
  unlocks: string;
  /** One sentence explaining why Scout is asking. */
  reason: string;
  /** Follow-up sent to the agent once the user is signed in. */
  continuePrompt: string;
  /** Optional hint under the form (searchable identifiers, browser notes). */
  note?: string;
  /** Case-insensitive page markers that prove a login wall, not a mention. */
  loginMarkers?: string[];
}

export const MONTGOMERY_RECORDER_PORTAL: ScoutCredentialPortal = {
  id: 'pa-montgomery-recorder',
  label: 'Montgomery County Recorder of Deeds',
  state: 'Pennsylvania',
  stateAbbr: 'PA',
  county: 'Montgomery',
  loginUrl: 'https://rodviewer.montcopa.org/countyweb/loginDisplay.action?countyname=Montgomery',
  hosts: ['rodviewer.montcopa.org'],
  accountUrl: 'https://rodviewer.montcopa.org/countyweb/loginDisplay.action?countyname=Montgomery',
  fields: ['username', 'password'],
  identityLabel: 'Username or email',
  unlocks: 'recorded deeds, mortgages and document images (1784 to present)',
  reason: 'Scout needs your recorder sign-in to pull the recorded deed and document images for this parcel.',
  continuePrompt: 'I signed in to the Montgomery County Recorder of Deeds in Scout. Continue the deed search from the portal search page.',
  note: 'Search by parcel ID, owner name, address, or deed book and page.',
  loginMarkers: [
    'type="password"',
    "type='password'",
    'registered users please log in',
    'forgot password',
    'username:',
  ],
};

export const SCOUT_CREDENTIAL_PORTALS: ScoutCredentialPortal[] = [MONTGOMERY_RECORDER_PORTAL];

/** First beachhead portal; used when a directive names no other portal. */
export const SCOUT_CREDENTIAL_BEACHHEAD_PORTAL_ID = MONTGOMERY_RECORDER_PORTAL.id;

const DEFAULT_LOGIN_MARKERS = ['password', 'log in', 'login', 'sign in', 'username'];

/** True when a URL's host is the portal or one of its subdomains. */
export function hostMatchesScoutCredentialPortal(
  portal: ScoutCredentialPortal,
  rawUrl: string | null | undefined,
): boolean {
  let host = '';
  try {
    host = new URL(String(rawUrl ?? '')).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (!host) return false;
  return portal.hosts.some((allowed) => {
    const bare = allowed.toLowerCase();
    return host === bare || host.endsWith(`.${bare}`);
  });
}

/** Resolve a portal from an id/label/host hint, or from the current URL. */
export function findScoutCredentialPortal(
  hint?: string | null,
  url?: string | null,
): ScoutCredentialPortal | null {
  const needle = String(hint ?? '').trim().toLowerCase();
  if (needle) {
    const byName = SCOUT_CREDENTIAL_PORTALS.find(portal =>
      portal.id === needle
      || portal.label.toLowerCase() === needle
      || portal.label.toLowerCase().includes(needle)
      || portal.hosts.some(host => needle.includes(host)),
    );
    if (byName) return byName;
  }
  return url ? scoutCredentialPortalForUrl(url) : null;
}

export function scoutCredentialPortalForUrl(url?: string | null): ScoutCredentialPortal | null {
  if (!url) return null;
  return SCOUT_CREDENTIAL_PORTALS.find(portal => hostMatchesScoutCredentialPortal(portal, url)) ?? null;
}

/**
 * True only when the page is this portal's sign-in wall. A URL that merely
 * belongs to the portal (a search result, a document image) never asks for a
 * password on its own.
 */
export function detectScoutCredentialLoginWall(
  url: string | null | undefined,
  pageText: string | null | undefined,
): ScoutCredentialPortal | null {
  const portal = scoutCredentialPortalForUrl(url);
  if (!portal) return null;
  const text = String(pageText ?? '').toLowerCase();
  if (!text) return null;
  const markers = portal.loginMarkers?.length ? portal.loginMarkers : DEFAULT_LOGIN_MARKERS;
  return markers.some(marker => text.includes(marker)) ? portal : null;
}

export function listScoutCredentialPortals(): ScoutCredentialPortal[] {
  return [...SCOUT_CREDENTIAL_PORTALS];
}
