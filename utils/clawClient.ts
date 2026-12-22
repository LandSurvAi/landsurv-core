/**
 * Frontend transport for the consolidated Scout browser runtime.
 *
 * The file and exports keep their historical Claw names for call-site
 * compatibility, but every request now goes through /api/scout. The agent
 * never talks to Scout directly; the Node backend keeps SCOUT_API_KEY private.
 */

import { isBlocklisted, recordBlockedAttempt, buildBlockedToolResult } from './clawCompliance';
import {
  detectScoutCredentialLoginWall,
  findScoutCredentialPortal,
  MONTGOMERY_RECORDER_PORTAL,
} from '../constants/scoutCredentialPortals';
import { isScoutPortalAuthenticated, requestScoutCredentials } from '../services/scoutCredentials';
import { scoutActivityStore } from '../services/scoutActivityStore';
import type { ScoutCredentialField } from '../types';

export type ClawContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; mimeType: string; data: string };

export interface ClawToolResponse {
  tool: string;
  content: ClawContentPart[];
}

export interface ClawToolSchema {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const CLAW_BASE = '/api/scout';

// ---------------------------------------------------------------------------
// Per-user browser isolation. Every browser tab gets its own opaque session
// id, forwarded as x-scout-session through the Node proxy to the Scout service,
// which maintains an isolated Chromium context (cookies, storage, current
// page) per id — concurrent users can never see or clobber each other's
// browsing session.
// ---------------------------------------------------------------------------
const CLAW_SESSION: string = (() => {
  try { return `t${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`; }
  catch { return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`; }
})();

/** The tab-scoped Claw session id (also useful as a prefix for auxiliary
 *  sessions like map-preview captures that must not disturb the agent's
 *  browsing state). */
export function getClawSessionId(): string {
  return CLAW_SESSION;
}

// ---------------------------------------------------------------------------
// Lightweight event bus — UI components (ClawStatusBadge) subscribe to learn
// when a tool call is in flight and what it returned. Module-scoped, no
// external dependency on a context provider.
// ---------------------------------------------------------------------------

export interface ClawCallEvent {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  startedAt: number;
  endedAt?: number;
  status: 'running' | 'ok' | 'error';
  error?: string;
  preview?: string;
}

type Listener = (evt: ClawCallEvent) => void;
const listeners = new Set<Listener>();

export function subscribeClawEvents(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(evt: ClawCallEvent): void {
  for (const fn of listeners) {
    try { fn(evt); } catch { /* listener errors are isolated */ }
  }
}

let _seq = 0;
const _nextId = () => `claw-${Date.now()}-${++_seq}`;

// ---------------------------------------------------------------------------
// Resolved-URL tracking. The Claw server (and any upstream redirect like
// Google Vertex AI grounding-api-redirect) can land the browser on a host
// that is NOT the host we asked it to navigate to. We therefore parse the
// resolved URL out of every navigate response and (a) post-check it against
// the blocklist, and (b) cache it so subsequent same-page tools (scrape_text,
// screenshot, get_page_info, etc.) inherit the same gate — you cannot scrape
// a blocked host even by navigating to a redirect that lands on it.
// Tracked PER SESSION — an auxiliary session's navigation (e.g. the map
// preview capture) must not pollute the agent session's gate.
// ---------------------------------------------------------------------------
const _lastResolvedBySession = new Map<string, string | null>();

const RESOLVED_URL_RE = /\burl=(https?:\/\/\S+?)(?:[\s'"`]|$)/;

function extractResolvedUrl(content: ClawContentPart[] | undefined): string | null {
  if (!content) return null;
  for (const p of content) {
    if (p.type === 'text' && p.text) {
      const m = p.text.match(RESOLVED_URL_RE);
      if (m) return m[1];
    }
  }
  return null;
}

/** Tools that read or capture the CURRENT page — they do not take a url arg
 *  but they expose whatever host is loaded. Must inherit the blocklist gate. */
const CURRENT_PAGE_TOOLS = new Set<string>(['scrape_text', 'scrape_html', 'extract_links', 'screenshot', 'get_page_info']);

// Scout's only credential surface. It is handled locally: the card collects the
// values and posts them to the guarded backend login route; this tool never
// carries a password to the model or to Scout's public REST surface.
const REQUEST_CREDENTIALS_TOOL = 'request_credentials';
const CREDENTIAL_DETECTION_TOOLS = new Set<string>([
  'navigate', 'scrape_text', 'scrape_html', 'get_page_info', 'extract_links', 'click', 'wait_for_selector',
]);

const CREDENTIAL_FIELDS = new Set<string>(['username', 'email', 'password', 'code']);

function readCredentialFields(value: unknown): ScoutCredentialField[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const fields = value
    .map(item => String(item ?? '').trim().toLowerCase())
    .filter((item): item is ScoutCredentialField => CREDENTIAL_FIELDS.has(item));
  return fields.length ? [...new Set(fields)] : undefined;
}

function handleCredentialDirective(args: Record<string, unknown>, session: string): ClawToolResponse {
  const portalHint = typeof args.portal === 'string' ? args.portal : '';
  const argUrl = typeof args.url === 'string' ? args.url : '';
  const currentUrl = _lastResolvedBySession.get(session) || '';
  const portal = findScoutCredentialPortal(portalHint || null, argUrl || currentUrl)
    // The beachhead defaults only when the model named nothing at all; an
    // explicit but unknown portal must fail rather than substitute Montgomery.
    ?? (!portalHint && !argUrl ? MONTGOMERY_RECORDER_PORTAL : null);

  if (!portal) {
    return {
      tool: REQUEST_CREDENTIALS_TOOL,
      content: [{
        type: 'text',
        text: 'ERROR: request_credentials only supports verified sign-in portals. '
          + 'Currently available: pa-montgomery-recorder (Montgomery County Recorder of Deeds). '
          + 'Pass portal="pa-montgomery-recorder" and the portal URL Scout is on.',
      }],
    };
  }

  const fields = readCredentialFields(args.fields);
  const notice = typeof args.notice === 'string' ? args.notice.trim().slice(0, 240) : undefined;
  requestScoutCredentials({
    portal,
    runId: scoutActivityStore.getSnapshot()?.id ?? null,
    ...(fields ? { fields } : {}),
    ...(notice ? { notice } : {}),
  });
  const asked = fields?.length ? ` It asks for: ${fields.join(', ')}.` : '';
  return {
    tool: REQUEST_CREDENTIALS_TOOL,
    content: [{
      type: 'text',
      text: `A sign-in card for ${portal.label} is open in Quick Thought.${asked} `
        + 'The user enters their own credentials there; they are never sent to you and must never be requested in chat. '
        + 'Do not call request_credentials again for this portal. '
        + 'End this turn and wait for the user to sign in, then continue from the portal search page.',
    }],
  };
}

/**
 * After a page-reading tool, offer a sign-in when the page is a verified
 * portal's login wall. Only fires while Scout is on the portal host and the
 * page actually shows a login form, so ordinary search results never prompt.
 */
function maybeOfferCredentialsAfterTool(
  tool: string,
  session: string,
  response: ClawToolResponse,
): void {
  if (!CREDENTIAL_DETECTION_TOOLS.has(tool)) return;
  const text = response.content?.find(part => part.type === 'text')?.text ?? '';
  if (!text) return;
  const resolved = extractResolvedUrl(response.content) || _lastResolvedBySession.get(session) || '';
  const portal = detectScoutCredentialLoginWall(resolved, text);
  if (!portal || isScoutPortalAuthenticated(portal.id)) return;
  requestScoutCredentials({ portal, runId: scoutActivityStore.getSnapshot()?.id ?? null });
}

async function clearBrowserState(session: string = CLAW_SESSION): Promise<void> {
  // Fire-and-forget. We use fetchClawTool (the un-gated raw call) because
  // reset_session has no URL and is not on the blocklist; we just don't want
  // to recursively trip our own checks.
  try { await fetchClawTool('reset_session', {}, session); }
  catch { /* best-effort — if reset fails the next navigate will overwrite state anyway */ }
  _lastResolvedBySession.set(session, null);
}

export async function listClawTools(): Promise<ClawToolSchema[]> {
  const r = await fetch(`${CLAW_BASE}/tools`);
  if (!r.ok) throw new Error(`Scout tools list failed: ${r.status}`);
  const body = await r.json();
  return body.tools || [];
}

/**
 * Raw, single-tool fetch with no policy gating. Used internally. Do NOT
 * call from agent-facing code — go through `callClawTool` so blocklisted
 * hosts are properly short-circuited.
 */
async function fetchClawTool(name: string, args: Record<string, unknown>, session: string = CLAW_SESSION): Promise<ClawToolResponse> {
  const r = await fetch(`${CLAW_BASE}/tools/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-scout-session': session },
    body: JSON.stringify(args),
  });
  if (!r.ok) {
    const text = await r.text().catch(() => '');
    throw new Error(`Scout tool ${name} failed: ${r.status} ${text}`);
  }
  return r.json() as Promise<ClawToolResponse>;
}

export async function callClawTool(
  name: string,
  args: Record<string, unknown> = {},
  opts?: { session?: string },
): Promise<ClawToolResponse> {
  const session = opts?.session || CLAW_SESSION;
  const id = _nextId();
  const startedAt = Date.now();
  emit({ id, tool: name, args, startedAt, status: 'running' });

  // Credential requests never leave the browser. The card collects the values
  // and the guarded backend route fills Scout's session; the model only sees
  // that a prompt is open.
  if (name === REQUEST_CREDENTIALS_TOOL) {
    const response = handleCredentialDirective(args, session);
    const first = response.content[0];
    const failed = first?.type === 'text' && first.text.startsWith('ERROR');
    emit({
      id, tool: name, args, startedAt, endedAt: Date.now(),
      status: failed ? 'error' : 'ok',
      preview: first?.type === 'text' ? first.text.slice(0, 240) : undefined,
    });
    return response;
  }

  // ------------------------------------------------------------------------
  // PERMISSIVE-SOURCE POLICY — hard block (PRE-FETCH).
  // If the navigate's url arg is itself on the blocklist, never make the
  // request. The agent gets a synthetic [BLOCKED] tool result and the user
  // is notified via the SourceBlockedNotice toast.
  // ------------------------------------------------------------------------
  const targetUrl = typeof args?.url === 'string' ? (args.url as string) : '';
  if (name === 'navigate' && targetUrl && isBlocklisted(targetUrl)) {
    recordBlockedAttempt(targetUrl, name);
    const blockedText = buildBlockedToolResult(targetUrl, name);
    const synthetic: ClawToolResponse = {
      tool: name,
      content: [{ type: 'text', text: blockedText }],
    };
    emit({
      id, tool: name, args, startedAt, endedAt: Date.now(),
      status: 'error',
      error: `Blocked by permissive-source policy: ${targetUrl}`,
      preview: `[blocked by TOS policy] ${targetUrl}`,
    });
    return synthetic;
  }

  // PERMISSIVE-SOURCE POLICY — hard block (CURRENT-PAGE TOOLS).
  // scrape_text / scrape_html / screenshot / extract_links / get_page_info do
  // not take a url arg — they read whatever page is currently loaded. If the
  // previous navigate landed (via redirect) on a blocked host, refuse before
  // we leak that content.
  const lastResolvedUrl = _lastResolvedBySession.get(session) || null;
  if (CURRENT_PAGE_TOOLS.has(name) && lastResolvedUrl && isBlocklisted(lastResolvedUrl)) {
    const blockedUrl = lastResolvedUrl;
    recordBlockedAttempt(blockedUrl, name);
    const blockedText = buildBlockedToolResult(blockedUrl, name);
    const synthetic: ClawToolResponse = {
      tool: name,
      content: [{ type: 'text', text: blockedText }],
    };
    emit({
      id, tool: name, args, startedAt, endedAt: Date.now(),
      status: 'error',
      error: `Blocked by permissive-source policy: current page is ${blockedUrl}`,
      preview: `[blocked by TOS policy] ${blockedUrl}`,
    });
    // Clear so a subsequent navigate to a permissive host isn't penalized.
    void clearBrowserState(session);
    return synthetic;
  }

  try {
    const json = await fetchClawTool(name, args, session);

    // ----------------------------------------------------------------------
    // PERMISSIVE-SOURCE POLICY — hard block (POST-FETCH).
    // navigate() commonly receives an opaque redirect URL (e.g. Google Vertex
    // AI grounding-api-redirect/<token>) whose destination cannot be known
    // until the server follows it. Inspect the resolved URL the Claw server
    // reports in the response text — if it lands on a blocklisted host,
    // wipe browser state and return a synthetic [BLOCKED] result so the
    // ecode360/municode/etc. body never reaches the agent.
    // ----------------------------------------------------------------------
    if (name === 'navigate') {
      const resolved = extractResolvedUrl(json.content);
      if (resolved && isBlocklisted(resolved)) {
        const reportedAs = resolved;
        recordBlockedAttempt(reportedAs, name);
        const blockedText = buildBlockedToolResult(reportedAs, name)
          + `\n\nNote: the request URL (${targetUrl || '<unknown>'}) was not itself on the blocklist, but it redirected to a blocked host (${reportedAs}). The browser session has been reset to prevent leakage to subsequent scrape calls.`;
        const synthetic: ClawToolResponse = {
          tool: name,
          content: [{ type: 'text', text: blockedText }],
        };
        emit({
          id, tool: name, args, startedAt, endedAt: Date.now(),
          status: 'error',
          error: `Blocked by permissive-source policy (redirect target): ${reportedAs}`,
          preview: `[blocked by TOS policy — redirect target] ${reportedAs}`,
        });
        void clearBrowserState(session);
        return synthetic;
      }
      // Track resolved URL for subsequent current-page tool gating.
      _lastResolvedBySession.set(session, resolved);
    } else if (name === 'get_page_info') {
      const resolved = extractResolvedUrl(json.content);
      if (resolved) _lastResolvedBySession.set(session, resolved);
    } else if (name === 'reset_session') {
      _lastResolvedBySession.set(session, null);
    }

    maybeOfferCredentialsAfterTool(name, session, json);

    const firstText = json.content?.find(p => p.type === 'text') as { text?: string } | undefined;
    const preview = (firstText?.text || '').slice(0, 240);
    emit({ id, tool: name, args, startedAt, endedAt: Date.now(), status: 'ok', preview });
    return json;
  } catch (e: any) {
    emit({ id, tool: name, args, startedAt, endedAt: Date.now(), status: 'error', error: String(e?.message || e) });
    throw e;
  }
}

/**
 * Render a tool response back to a short text block suitable for feeding
 * back to the LLM as the result of its tool call. Image content is summarized
 * (the model already issued the screenshot — we don't need to re-attach the
 * bytes, just acknowledge size + mime type).
 */
export function summarizeClawResponse(resp: ClawToolResponse, maxChars = 12000): string {
  const lines: string[] = [];
  for (const part of resp.content) {
    if (part.type === 'text') {
      lines.push(part.text);
    } else if (part.type === 'image') {
      const bytes = Math.floor((part.data?.length || 0) * 0.75);
      lines.push(`[screenshot captured — ${part.mimeType}, ~${bytes} bytes]`);
    }
  }
  let out = lines.join('\n').trim();
  if (out.length > maxChars) {
    out = out.slice(0, maxChars) + `\n…[truncated ${out.length - maxChars} chars]`;
  }
  return out;
}

/**
 * A single tool directive the model emitted inside a ```claw fence.
 * Shape: { "tool": "navigate", "args": { "url": "..." } }
 */
export interface ClawDirective {
  tool: string;
  args?: Record<string, unknown>;
}

const CLAW_FENCE_RE = /```claw\s*\n([\s\S]*?)\n```/g;

export function parseClawDirectives(text: string): ClawDirective[] {
  const out: ClawDirective[] = [];
  for (const m of text.matchAll(CLAW_FENCE_RE)) {
    const raw = (m[1] || '').trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && typeof parsed.tool === 'string') {
        out.push({ tool: parsed.tool, args: parsed.args || {} });
      }
    } catch {
      // Ignore malformed fences — the model will get the parse error on its
      // next turn via a synthetic system message if needed.
    }
  }
  return out;
}

/**
 * Execute every ```claw directive found in `text` and return a single
 * markdown-formatted transcript suitable for sending back to the model
 * as the next user turn.
 */
export async function runClawDirectives(text: string, limit = 4): Promise<string | null> {
  const directives = parseClawDirectives(text).slice(0, limit);
  if (directives.length === 0) return null;

  const blocks: string[] = ['Scout tool results:'];
  for (const d of directives) {
    try {
      const resp = await callClawTool(d.tool, d.args || {});
      const summary = summarizeClawResponse(resp);
      // Detect blocked / dead pages and tell the model to pivot instead of
      // retrying the same URL. The Zoning Agent has repeatedly hammered
      // ecode360.com (Cloudflare-protected) after a 403 instead of switching.
      let hint = '';
      if (/\[BLOCKED — TOS-RESTRICTED HOST\]/.test(summary)) {
        // Already an explicit policy block — the synthetic text carries the
        // pivot instructions; do not re-decorate.
        hint = '';
      } else if (/status=403/i.test(summary) || /cf_chl_rt_tk|cloudflare/i.test(summary)) {
        hint = '\n\n⚠️ **BLOCKED (HTTP 403 / Cloudflare)**: This URL is bot-protected. Do NOT retry the same URL. PIVOT to a different source — Zoneomics, the municipality\'s own .gov site, county GIS, or Google Search snippets.';
      } else if (/status=404/i.test(summary)) {
        hint = '\n\n⚠️ **NOT FOUND (HTTP 404)**: This URL is dead. PIVOT to a different source.';
      } else if (/status=5\d\d/i.test(summary)) {
        hint = '\n\n⚠️ **SERVER ERROR (5xx)**: The host is temporarily failing. PIVOT to a different source.';
      }
      blocks.push(`### ${d.tool}\nArgs: \`${JSON.stringify(d.args || {})}\`\n\n${summary}${hint}`);
    } catch (e: any) {
      blocks.push(`### ${d.tool}\nArgs: \`${JSON.stringify(d.args || {})}\`\n\nERROR: ${e?.message || e}`);
    }
  }
  return blocks.join('\n\n');
}
