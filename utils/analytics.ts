/**
 * Product analytics (GA4) — the single entry point for front-end events.
 *
 * The gtag.js loader and base `config` call live in `/public/boot.js` so the
 * tag starts downloading before the React bundle instead of waiting for the
 * full page `load` event. This module assumes that queue exists (or creates
 * the same stub) and adds what the shell cannot know about:
 *   - in-app screen views, so agent/tool usage is not invisible in GA4
 *   - typed growth and PWA events
 *   - a stable user id for cross-session reporting
 *
 * Local development and recording playback are deliberately silent.
 */

export const ANALYTICS_MEASUREMENT_ID = 'G-467H2YZ5E4';

/** Domains that should retain the GA client/session when linking across hosts. */
export const ANALYTICS_LINKER_DOMAINS = [
  'landsurv.ai',
  'www.landsurv.ai',
  'documentation.landsurv.ai',
  'staging-documentation.landsurv.ai',
  'gateway.landsurv.ai',
  'civil3d.landsurv.ai',
];

export type GrowthEventName =
  | 'region_preset_shown'
  | 'region_preset_applied'
  | 'region_preset_dismissed'
  | 'region_preset_crs_selected'
  | 'arabic_landing_view'
  | 'arabic_landing_cta_click'
  | 'region_preset_undone'
  | 'region_sample_opened'
  | 'gulf_crs_selected'
  | 'aed_checkout_started';

export type GrowthEventParams = Record<string, string | number | boolean | null | undefined>;

export type AnalyticsParams = Record<string, unknown>;

type GtagFunction = {
  (command: 'event', eventName: string, params?: Record<string, unknown>): void;
  (command: 'config', measurementId: string, params?: Record<string, unknown>): void;
  (command: 'set', params: Record<string, unknown>): void;
  (command: 'set', scope: string, params: Record<string, unknown>): void;
  (command: 'js', date: Date): void;
};

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: GtagFunction;
  __landsurvGaConfigured?: boolean;
  /** Set by boot.js when gtag.js finishes loading. */
  __landsurvGaLoaded?: boolean;
  /** Set by boot.js when gtag.js is blocked or fails to load. */
  __landsurvGaLoadError?: boolean;
};

/** The last screen sent, so repeated renders of the same panel do not inflate views. */
let lastScreenKey: string | null = null;

export function isAnalyticsEnabled(): boolean {
  if (typeof window === 'undefined') return false;

  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '') {
    return false;
  }

  try {
    // Replay viewer traffic is a recording review, not a live user session.
    if (new URLSearchParams(window.location.search).has('replay')) return false;
  } catch {
    /* malformed query — keep analytics on */
  }

  return true;
}

function isDebugMode(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('ga_debug') === '1';
  } catch {
    return false;
  }
}

function getGtag(): GtagFunction | null {
  if (!isAnalyticsEnabled()) return null;

  const w = window as AnalyticsWindow;
  w.dataLayer = w.dataLayer || [];

  if (typeof w.gtag !== 'function') {
    w.gtag = function () {
      w.dataLayer!.push(arguments);
    } as unknown as GtagFunction;
  }

  // boot.js normally performs this config before the app loads. This is the
  // fallback for entry points that import analytics without the boot script.
  if (!w.__landsurvGaConfigured) {
    w.gtag('js', new Date());
    w.gtag('config', ANALYTICS_MEASUREMENT_ID, {
      cookie_domain: 'auto',
      cookie_flags: 'SameSite=None;Secure',
      send_page_view: true,
      debug_mode: isDebugMode(),
      linker: { domains: ANALYTICS_LINKER_DOMAINS },
    });
    w.__landsurvGaConfigured = true;
  }

  return w.gtag;
}

/**
 * Events mirrored to the first-party relay while gtag.js is blocked.
 *
 * An ad blocker or privacy browser stops the gtag.js download, so the queue
 * gtag keeps filling is never drained. These are the events worth recovering
 * through `/api/analytics/event`, which forwards them to GA4 over the
 * Measurement Protocol. Names match the gtag events so reports stay continuous
 * instead of splitting into a second schema.
 */
export const ANALYTICS_BLOCKED_EVENTS = [
  'page_view',
  'view_item',
  'begin_checkout',
  'checkout_redirect',
  'checkout_returned',
  'checkout_cancelled',
  'checkout_error',
  'pricing_view',
  'purchase',
  'team_waitlist_view',
  'team_waitlist_submit',
] as const;

const BLOCKED_EVENT_SET = new Set<string>(ANALYTICS_BLOCKED_EVENTS);

/** True when boot.js reported that the gtag.js download failed. */
export function isGtagBlocked(): boolean {
  if (typeof window === 'undefined') return false;
  return (window as AnalyticsWindow).__landsurvGaLoadError === true;
}

/**
 * A client id the Measurement Protocol can attach fallback events to. Prefers
 * the real `_ga` client id; otherwise persists a generated one so a blocked
 * visitor still reads as one returning user instead of a new one per page.
 */
function getFallbackClientId(): string | undefined {
  const existing = getAnalyticsClientId();
  if (existing) return existing;

  const generated = `blocked.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 10)}`;
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem('landsurv_ga_fallback_client_id');
      if (stored) return stored;
      localStorage.setItem('landsurv_ga_fallback_client_id', generated);
    }
  } catch {
    /* storage blocked; a per-page id still beats dropping the event */
  }
  return generated;
}

function relayBlockedEvent(eventName: string, params: AnalyticsParams): void {
  if (!BLOCKED_EVENT_SET.has(eventName) || !isGtagBlocked()) return;

  try {
    if (typeof fetch !== 'function') return;
    void fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: eventName,
        clientId: getFallbackClientId(),
        params,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* analytics must never break the page */
  }
}

/**
 * The document-level page_view boot.js normally sends. When gtag.js is blocked
 * nothing leaves the browser, so relay it once per session. In-app screens
 * still arrive through `trackScreenView`.
 */
function relayBlockedDocumentPageView(): void {
  if (!isGtagBlocked()) return;

  try {
    const key = 'landsurv_analytics_fallback_page_view_v1';
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    /* storage blocked; still relay */
  }

  const pathname = typeof window.location.pathname === 'string' ? window.location.pathname : '';
  relayBlockedEvent('page_view', {
    page_location: `${window.location.origin}${pathname}`,
    page_title: typeof document !== 'undefined' && typeof document.title === 'string' ? document.title : '',
    screen_name: 'document',
    content_group: 'landing',
  });
}

export function trackEvent(
  eventName: string,
  params: AnalyticsParams = {},
  category?: string
): void {
  const gtag = getGtag();
  if (!gtag) return;

  const payload = {
    ...(category ? { event_category: category } : {}),
    ...params,
  };
  gtag('event', eventName, payload);
  relayBlockedEvent(eventName, payload);
}

/** First-touch campaign attribution from the landing URL's UTM parameters. */
export interface CampaignAttribution {
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  term?: string;
}

const CAMPAIGN_STORAGE_KEY = 'landsurv_campaign_attribution_v1';
const CAMPAIGN_KEYS: Array<[keyof CampaignAttribution, string]> = [
  ['source', 'utm_source'],
  ['medium', 'utm_medium'],
  ['campaign', 'utm_campaign'],
  ['content', 'utm_content'],
  ['term', 'utm_term'],
];

function readCampaignParams(search: string): CampaignAttribution {
  const attribution: CampaignAttribution = {};
  try {
    const params = new URLSearchParams(search);
    for (const [field, param] of CAMPAIGN_KEYS) {
      const value = (params.get(param) ?? '').trim().slice(0, 120);
      if (value) attribution[field] = value;
    }
  } catch {
    /* malformed query */
  }
  return attribution;
}

/**
 * Campaign parameters for the session's landing URL.
 *
 * GA4 already attributes the session itself. This copy exists so custom events
 * (and the first-party DevOps click counter) can be split by campaign without
 * waiting on a GA4 Data API export. The most recent tagged URL is kept for the
 * rest of the browser session, so later untagged navigation cannot erase it.
 */
export function getCampaignAttribution(): CampaignAttribution {
  if (typeof window === 'undefined') return {};

  const fromUrl = readCampaignParams(window.location.search);
  if (Object.keys(fromUrl).length > 0) {
    try {
      window.sessionStorage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(fromUrl));
    } catch {
      /* storage blocked; the event still carries the URL values */
    }
    return fromUrl;
  }

  try {
    const stored = window.sessionStorage.getItem(CAMPAIGN_STORAGE_KEY);
    if (!stored) return {};
    const parsed = JSON.parse(stored) as Record<string, unknown>;
    const attribution: CampaignAttribution = {};
    for (const [field] of CAMPAIGN_KEYS) {
      const value = typeof parsed[field] === 'string'
        ? parsed[field].trim().slice(0, 120)
        : '';
      if (value) attribution[field] = value;
    }
    return attribution;
  } catch {
    return {};
  }
}

/** Best-effort same-origin delivery for the DevOps pulse endpoints. */
function sendAnalyticsBeacon(path: string, params: AnalyticsParams): void {
  if (!isAnalyticsEnabled() || typeof fetch !== 'function') return;

  const body = JSON.stringify(params);
  try {
    if (
      typeof navigator !== 'undefined'
      && typeof navigator.sendBeacon === 'function'
      && typeof Blob !== 'undefined'
      && navigator.sendBeacon(path, new Blob([body], { type: 'application/json' }))
    ) {
      return;
    }
  } catch {
    /* fall through to fetch */
  }

  try {
    void fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* analytics must never break the page */
  }
}

/**
 * Mirror a welcome click to the first-party counter behind DevOps → Analytics.
 * GA4 stays the system of record; this keeps the console useful even when a
 * browser blocks the tag, without sending any personal data.
 */
export function beaconWelcomeClick(params: AnalyticsParams): void {
  sendAnalyticsBeacon('/api/analytics/welcome-click', params);
}

/** Mirror an accepted trial so the DevOps cards can pair clicks with starts. */
export function beaconTrialStart(params: AnalyticsParams): void {
  sendAnalyticsBeacon('/api/analytics/trial-start', params);
}

/**
 * Report an in-app screen as a GA4 `page_view`.

 * The static shell emits one page_view per hard load, so without this every
 * agent/tool switch is invisible and "Pages and screens" only ever shows the
 * entry document. `page_location` uses a virtual `/app/...` path so screens
 * remain distinguishable from real documents.
 */
export function trackScreenView(
  screenName: string,
  params: AnalyticsParams & { title?: string; path?: string; contentGroup?: string } = {}
): void {
  if (!screenName || !isAnalyticsEnabled()) return;

  const { title, path: requestedPath, contentGroup, ...extra } = params;
  const path = typeof requestedPath === 'string' && requestedPath.startsWith('/')
    ? requestedPath
    : `/app/${screenName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
  const key = `${screenName}|${path}`;
  if (lastScreenKey === key) return;

  const gtag = getGtag();
  if (!gtag) return;
  lastScreenKey = key;

  const payload = {
    page_location: `${window.location.origin}${path}`,
    page_path: path,
    page_title: title ?? `${screenName} · LandSurv.ai`,
    screen_name: screenName,
    content_group: contentGroup ?? 'app',
    ...extra,
  };
  gtag('event', 'page_view', payload);
  relayBlockedEvent('page_view', payload);
}

/**
 * Attach the stable, non-PII browser user id so GA4 can report returning
 * users across sessions even before an account exists.
 */
export function setAnalyticsUser(userId: string, properties: AnalyticsParams = {}): void {
  if (!userId) return;

  const gtag = getGtag();
  if (!gtag) return;

  gtag('set', { user_id: userId });
  if (Object.keys(properties).length > 0) {
    gtag('set', 'user_properties', properties);
  }
}

export function trackGrowthEvent(
  eventName: GrowthEventName,
  params: GrowthEventParams = {}
): void {
  trackEvent(eventName, params, 'growth');
}

/**
 * The GA4 client id from the `_ga` cookie (`GA1.1.<client_id>`).
 *
 * The server needs this to attach a Measurement Protocol purchase or deed event
 * to the same browser session instead of creating a new direct user. When the
 * cookie is unavailable (blocked, ITP, first page view), fall back to the stable
 * LandSurv browser id already used for `user_id`.
 */
export function getAnalyticsClientId(): string | undefined {
  if (typeof document === 'undefined') return undefined;

  try {
    const match = document.cookie?.match(/(?:^|;\s*)_ga=GA\d+\.\d+\.(\d+\.\d+)/);
    if (match?.[1]) return match[1];
  } catch {
    /* cookie access blocked */
  }

  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem('landsurv_user_id') || undefined;
    }
  } catch {
    /* storage unavailable */
  }

  return undefined;
}

/**
 * Report a completed deed through the same-origin relay so ad blockers cannot
 * drop the business-critical event. If the server has no Measurement Protocol
 * secret (or the relay is unavailable), fall back to the browser gtag event.
 */
export async function trackDeedCompletion(params: {
  tractCount: number;
  inputType: 'pdf' | 'text';
}): Promise<void> {
  if (!isAnalyticsEnabled()) return;

  const eventParams = {
    tract_count: params.tractCount,
    input_type: params.inputType,
  };

  try {
    if (typeof fetch === 'function') {
      const response = await fetch('/api/analytics/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'deed_completed',
          clientId: getAnalyticsClientId(),
          params: eventParams,
        }),
        keepalive: true,
      });
      if (response.ok) {
        const result = await response.json().catch(() => null) as { forwarded?: boolean } | null;
        if (result?.forwarded === true) return;
      }
    }
  } catch {
    /* fall through to the client-side event */
  }

  trackEvent('deed_completed', eventParams);
}

export type AnalyticsLinkKind = 'subdomain' | 'outbound';

export interface AnalyticsLink {
  kind: AnalyticsLinkKind;
  host: string;
  path: string;
}

/**
 * Classify a link for journey tracking. Internal anchors are ignored; anything
 * on a landsurv.ai host is a subdomain hop, everything else is outbound.
 */
export function classifyAnalyticsLink(href: string, currentOrigin: string): AnalyticsLink | null {
  try {
    const url = new URL(href, currentOrigin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.origin === currentOrigin) return null;

    const host = url.hostname.toLowerCase();
    const isLandSurvHost = host === 'landsurv.ai' || host.endsWith('.landsurv.ai');
    return {
      kind: isLandSurvHost ? 'subdomain' : 'outbound',
      host,
      path: url.pathname,
    };
  } catch {
    return null;
  }
}

let linkTrackingInstalled = false;

/**
 * Track clicks that move a visitor between LandSurv properties or off-site.
 * Installed once from the live app shell; anchors are read in the bubble phase
 * so React handlers that call preventDefault are respected.
 */
export function installGlobalLinkTracking(): void {
  if (linkTrackingInstalled || typeof document === 'undefined') return;
  if (typeof document.addEventListener !== 'function') return;
  linkTrackingInstalled = true;

  document.addEventListener('click', (event) => {
    const mouseEvent = event as MouseEvent;
    if (mouseEvent.defaultPrevented) return;
    if (mouseEvent.button !== 0 || mouseEvent.metaKey || mouseEvent.ctrlKey || mouseEvent.shiftKey || mouseEvent.altKey) {
      return;
    }

    const target = mouseEvent.target as Element | null;
    const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!anchor || anchor.hasAttribute('download')) return;

    const link = classifyAnalyticsLink(anchor.href, window.location.origin);
    if (!link) return;

    const linkText = (anchor.dataset.analyticsLabel || anchor.getAttribute('aria-label') || anchor.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
    const fromHost = window.location.hostname;

    trackEvent(link.kind === 'subdomain' ? 'subdomain_navigation' : 'outbound_click', {
      from_host: fromHost,
      to_host: link.host,
      to_path: link.path,
      link_text: linkText,
      journey: `${fromHost} → ${link.host}`,
    });
  }, { passive: true });
}

export type AnalyticsHealthStatus = 'ok' | 'blocked' | 'timeout' | 'unconfigured' | 'disabled';

export interface AnalyticsHealthReport {
  status: AnalyticsHealthStatus;
  measurementId: string;
  host: string;
  reason?: string;
  checkedAt: string;
}

function healthBase(): Pick<AnalyticsHealthReport, 'measurementId' | 'host' | 'checkedAt'> {
  return {
    measurementId: ANALYTICS_MEASUREMENT_ID,
    host: typeof window !== 'undefined' ? window.location.hostname : '',
    checkedAt: new Date().toISOString(),
  };
}

/** Current health snapshot; a missing loader after the grace period is "timeout". */
export function checkAnalyticsHealth(): AnalyticsHealthReport {
  const base = healthBase();
  if (!isAnalyticsEnabled()) return { ...base, status: 'disabled' };

  const w = window as AnalyticsWindow;
  const configured = w.__landsurvGaConfigured === true || typeof w.gtag === 'function';
  if (!configured) return { ...base, status: 'unconfigured', reason: 'ga-config-missing' };
  if (w.__landsurvGaLoadError) return { ...base, status: 'blocked', reason: 'gtag-script-load-error' };

  const gtagLoaded = w.__landsurvGaLoaded === true ||
    typeof (w as unknown as { google_tag_manager?: unknown }).google_tag_manager !== 'undefined';
  if (gtagLoaded) return { ...base, status: 'ok' };

  return { ...base, status: 'timeout', reason: 'gtag-script-not-loaded' };
}

function reportAnalyticsHealth(report: AnalyticsHealthReport): void {
  const w = window as AnalyticsWindow & { __landsurvAnalyticsHealth?: AnalyticsHealthReport };
  w.__landsurvAnalyticsHealth = report;

  if (report.status !== 'ok' && report.status !== 'disabled') {
    console.warn(`[Analytics] ${report.status}: ${report.reason ?? 'GA4 did not initialize'}`);
  }

  try {
    window.dispatchEvent(new CustomEvent('landsurv:analytics-health', { detail: report }));
  } catch {
    /* non-browser test environment */
  }

  if (report.status === 'disabled') return;

  // One report per status per browser session keeps the endpoint quiet.
  try {
    const key = `landsurv_analytics_health_v1:${report.status}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    /* storage blocked; still report */
  }

  const body = JSON.stringify(report);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function' && typeof Blob !== 'undefined') {
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon('/api/analytics/health', blob)) return;
    }
  } catch {
    /* fall through to fetch */
  }

  try {
    if (typeof fetch === 'function') {
      void fetch('/api/analytics/health', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    /* analytics must never break the page */
  }
}

/**
 * Wait for boot.js to finish loading gtag.js, then report one health snapshot.
 * `blocked` means the request failed (commonly an ad blocker); `timeout` means
 * no load or error fired within the grace period.
 */
export function startAnalyticsHealthCheck(options: { timeoutMs?: number } = {}): () => void {
  if (!isAnalyticsEnabled()) {
    reportAnalyticsHealth(checkAnalyticsHealth());
    return () => {};
  }

  const timeoutMs = options.timeoutMs ?? 10000;
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished = false;

  const finish = (status: AnalyticsHealthStatus, reason?: string) => {
    if (finished) return;
    finished = true;
    if (timer) clearTimeout(timer);
    reportAnalyticsHealth({ ...healthBase(), status, ...(reason ? { reason } : {}) });
    // A blocked tag means the document page_view never left the browser.
    if (status === 'blocked') relayBlockedDocumentPageView();
  };

  const poll = () => {
    if (finished) return;

    const w = window as AnalyticsWindow;
    if (w.__landsurvGaLoadError) {
      finish('blocked', 'gtag-script-load-error');
      return;
    }

    const configured = w.__landsurvGaConfigured === true || typeof w.gtag === 'function';
    if (!configured) {
      // boot.js may be served from an older cache; give the app's analytics
      // fallback a moment to configure the stream before calling it missing.
      if (Date.now() - started >= timeoutMs) {
        finish('unconfigured', 'ga-config-missing');
        return;
      }
      timer = setTimeout(poll, 500);
      return;
    }

    const gtagLoaded = w.__landsurvGaLoaded === true ||
      typeof (w as unknown as { google_tag_manager?: unknown }).google_tag_manager !== 'undefined';
    if (gtagLoaded) {
      finish('ok');
      return;
    }

    if (Date.now() - started >= timeoutMs) {
      finish('timeout', 'gtag-script-not-loaded');
      return;
    }

    timer = setTimeout(poll, 500);
  };

  poll();
  return () => {
    finished = true;
    if (timer) clearTimeout(timer);
  };
}
