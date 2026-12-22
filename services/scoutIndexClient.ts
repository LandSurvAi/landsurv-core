/**
 * scoutIndexClient — browser L0 mirror + fast client for Scout's amorphous GIS
 * index (`/api/scout/v2/index/*`).
 *
 * Goals:
 *   - Sub-millisecond repeat hits on the same device via a county/bbox-aware
 *     L0 localStorage mirror (fixing narrow point-based cache misses).
 *   - Fast (<1.5 s timeout, fail-open) shared lookup against `landsurv-scout`
 *     with zero Chromium launch and zero pre-probe.
 *   - Fire-and-forget write-on-success and auto-heal failure reporting so
 *     every working public URL (parcels, contours, map tiles, WMS, custom)
 *     makes future lookups instant and broken URLs self-heal automatically.
 */

const SCOUT_INDEX_BASE = '/api/scout/v2/index';
const MIRROR_STORAGE_KEY = 'landsurv.scoutIndexMirror.v1';
const MIRROR_MAX_ENTRIES = 200;
const MIRROR_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const DEFAULT_LOOKUP_TIMEOUT_MS = 1_500;
const RECORD_DEDUPE_WINDOW_MS = 30_000;

const SECRET_QUERY_KEYS = new Set([
  'token', 'api_key', 'apikey', 'key', 'access_token', 'auth',
  'authorization', 'signature', 'sig', 'secret', 'password',
  'passwd', 'client_secret', 'x-api-key', 'x_api_key', 'session',
  'sessionid', 'jwt', 'bearer',
]);

const TOPIC_STOPWORDS = new Set([
  'show', 'draw', 'display', 'map', 'maps', 'layer', 'layers', 'lines',
  'line', 'areas', 'area', 'boundaries', 'boundary', 'the', 'and', 'for',
  'with', 'public', 'data', 'gis', 'service', 'services', 'arcgis', 'rest',
  'server', 'featureserver', 'mapserver', 'imageserver', 'county', 'state',
]);

export interface ScoutIndexEntry {
  id: string;
  url: string;
  protocol: string;
  kind: string;
  label: string;
  provider: string;
  portal?: string | null;
  state?: string | null;
  counties: string[];
  scope?: string | null;
  topics: string[];
  extent_wgs84?: [number, number, number, number] | null;
  geometry_type?: string | null;
  wkid?: number | null;
  layer_name?: string | null;
  notes?: string | null;
  status: 'active' | 'degraded' | 'stale';
  confidence: number;
  verified_count: number;
  consecutive_failures: number;
  last_verified_at: number;
  extra?: Record<string, unknown>;
  index_score?: number;
}

export interface ScoutIndexLookupOptions {
  kind: string;
  bboxWgs84?: [number, number, number, number];
  state?: string;
  county?: string;
  query?: string;
  protocols?: string[];
  limit?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Skip L0 localStorage mirror and query Scout directly. */
  skipLocalMirror?: boolean;
  /** Skip remote Scout lookup (only check L0 mirror). */
  localOnly?: boolean;
}

export interface ScoutIndexLookupResult {
  entries: ScoutIndexEntry[];
  latencyMs: number;
  fromLocalMirror: boolean;
}

export interface ScoutIndexRecordInput {
  url: string;
  kind: string;
  protocol?: string;
  label?: string;
  provider?: string;
  portal?: string;
  state?: string;
  county?: string;
  counties?: string[];
  scope?: string;
  query?: string;
  topics?: string[];
  bboxWgs84?: [number, number, number, number];
  extentWgs84?: [number, number, number, number];
  geometryType?: string;
  wkid?: number;
  layerName?: string;
  featureCount?: number;
  notes?: string;
  extra?: Record<string, unknown>;
}

export interface ScoutIndexOutcomeInput {
  url: string;
  ok: boolean;
  reason?: string;
  layerName?: string;
  county?: string;
  bboxWgs84?: [number, number, number, number];
  featureCount?: number;
  extra?: Record<string, unknown>;
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (host === 'localhost' || host === '::1' || host === '[::1]' || host === 'metadata.google.internal') {
    return true;
  }
  if (
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.endsWith('.localdomain')
  ) {
    return true;
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
  }
  if (host.includes(':')) {
    const bare = host.replace(/^\[|\]$/g, '');
    if (bare === '::1' || bare === '::' || bare.startsWith('fc') || bare.startsWith('fd') || bare.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

/**
 * Validate and canonicalize a public GIS URL. Returns null for private hosts,
 * embedded credentials, or query strings containing tokens/API keys.
 */
export function sanitizePublicGisUrl(raw: string): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const candidate = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  if (!/^https?:\/\//i.test(candidate)) return null;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (isPrivateHost(parsed.hostname)) return null;

  for (const [key] of parsed.searchParams.entries()) {
    if (SECRET_QUERY_KEYS.has(key.trim().toLowerCase())) {
      return null;
    }
  }

  const arcgis = parsed.pathname.match(
    /^(.*?\/(?:FeatureServer|MapServer|ImageServer))(?:\/(\d+))?(?:\/(?:query|export|exportImage|legend|layers))?\/?$/i,
  );
  if (arcgis) {
    const cleanPath = arcgis[2] ? `${arcgis[1]}/${arcgis[2]}` : arcgis[1];
    return `${parsed.protocol}//${parsed.host}${cleanPath}`;
  }

  if (/\{z\}/i.test(candidate) && /\{x\}/i.test(candidate)) {
    return candidate.split('#')[0];
  }

  const isOgc = parsed.searchParams.has('service') || parsed.searchParams.has('request')
    || /\/(?:wms|wmts|wfs)\b|wmsserver/i.test(parsed.pathname);
  const kept = new URLSearchParams();
  for (const [k, v] of parsed.searchParams.entries()) {
    const kl = k.toLowerCase();
    if (kl === 'f' || kl === 'callback' || kl === 'jsonp' || kl === '_') continue;
    if (isOgc && (kl === 'request' || kl === 'service' || kl === 'version')) continue;
    kept.append(k, v);
  }
  const qs = kept.toString();
  const cleanPath = parsed.pathname.replace(/\/+$/, '') || '/';
  return `${parsed.protocol}//${parsed.host}${cleanPath}${qs ? `?${qs}` : ''}`;
}

function normalizeKind(raw: string): string {
  const clean = String(raw ?? 'custom').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
  if (['tile', 'tiles', 'maptile', 'maptiles', 'map-tiles', 'basemap', 'imagery', 'wms', 'wmts', 'xyz'].includes(clean)) {
    return 'map_tiles';
  }
  if (['parcel', 'parcels', 'cadastral'].includes(clean)) return 'parcels';
  if (['contour', 'contours', 'elevation'].includes(clean)) return 'contours';
  return clean || 'custom';
}

function normalizeState(raw?: string | null): string | null {
  const s = String(raw ?? '').trim().toUpperCase();
  if (!s) return null;
  if (s.length === 2) return s;
  return s;
}

function normalizeCounty(raw?: string | null): string | null {
  const cleaned = String(raw ?? '')
    .replace(/\b(?:county|parish|borough)\b/gi, '')
    .replace(/[^a-z0-9\s'-]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.toLowerCase() : null;
}

function extractTopics(...parts: Array<string | string[] | undefined | null>): string[] {
  const out = new Set<string>();
  for (const part of parts) {
    if (!part) continue;
    if (Array.isArray(part)) {
      for (const item of part) {
        for (const tok of extractTopics(item)) out.add(tok);
      }
      continue;
    }
    const matches = String(part).toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
    for (const word of matches) {
      if (!TOPIC_STOPWORDS.has(word)) out.add(word);
    }
  }
  return [...out].slice(0, 24);
}

function bboxesIntersect(
  a: [number, number, number, number],
  b: [number, number, number, number],
  pad = 0.01,
): boolean {
  return !(
    a[2] < b[0] - pad ||
    a[0] > b[2] + pad ||
    a[3] < b[1] - pad ||
    a[1] > b[3] + pad
  );
}

function mergeExtents(
  a?: [number, number, number, number] | null,
  b?: [number, number, number, number] | null,
): [number, number, number, number] | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return [
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.max(a[2], b[2]),
    Math.max(a[3], b[3]),
  ];
}

function inferProtocol(url: string, explicit?: string): string {
  if (explicit && explicit.trim()) return explicit.trim().toLowerCase();
  const low = url.toLowerCase();
  if (low.includes('service=wms') || low.includes('/wms') || low.includes('wmsserver')) return 'wms';
  if (low.includes('service=wmts') || low.includes('/wmts')) return 'wmts';
  if (low.includes('service=wfs') || low.includes('/wfs') || low.includes('wfsserver')) return 'wfs';
  if (low.includes('{z}') && low.includes('{x}')) return 'xyz-tile';
  if (low.includes('/mapserver/tile')) return 'arcgis-tile';
  if (low.includes('/featureserver')) return 'arcgis-feature';
  if (low.includes('/imageserver')) return 'arcgis-image';
  if (low.includes('/mapserver')) return 'arcgis-map';
  return 'http';
}

// ─── L0 Browser Mirror (county/bbox-aware localStorage LRU) ──────────────────

type MirrorMap = Record<string, ScoutIndexEntry>;

function readMirror(): MirrorMap {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(MIRROR_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed as MirrorMap : {};
  } catch {
    return {};
  }
}

function writeMirror(map: MirrorMap): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const entries = Object.entries(map);
    if (entries.length > MIRROR_MAX_ENTRIES) {
      entries.sort((a, b) => (b[1].last_verified_at ?? 0) - (a[1].last_verified_at ?? 0));
      const trimmed: MirrorMap = {};
      for (const [k, v] of entries.slice(0, MIRROR_MAX_ENTRIES)) {
        trimmed[k] = v;
      }
      localStorage.setItem(MIRROR_STORAGE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(MIRROR_STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* quota / private browsing — mirror is best effort */
  }
}

function mirrorKey(url: string, layerName?: string | null): string {
  const base = url.toLowerCase();
  return layerName && layerName.trim() ? `${base}|${layerName.trim().toLowerCase()}` : base;
}

function upsertMirrorEntry(entry: ScoutIndexEntry): void {
  const map = readMirror();
  const key = mirrorKey(entry.url, entry.layer_name);
  const existing = map[key];
  if (existing) {
    const counties = Array.from(new Set([...(existing.counties ?? []), ...(entry.counties ?? [])]));
    const topics = Array.from(new Set([...(existing.topics ?? []), ...(entry.topics ?? [])]));
    map[key] = {
      ...existing,
      ...entry,
      counties,
      topics,
      extent_wgs84: mergeExtents(existing.extent_wgs84, entry.extent_wgs84),
      extra: { ...(existing.extra ?? {}), ...(entry.extra ?? {}) },
    };
  } else {
    map[key] = entry;
  }
  writeMirror(map);
}

function demoteMirrorUrl(url: string, layerName?: string | null): void {
  const map = readMirror();
  const target = url.toLowerCase();
  let changed = false;
  for (const [key, entry] of Object.entries(map)) {
    const matchesUrl = entry.url.toLowerCase() === target;
    const matchesLayer = !layerName || (entry.layer_name ?? '').toLowerCase() === layerName.toLowerCase();
    if (matchesUrl && matchesLayer) {
      // Remove immediately from L0 mirror on failure so the next retry goes
      // straight to live discovery instead of looping on a broken URL.
      delete map[key];
      changed = true;
    }
  }
  if (changed) writeMirror(map);
}

function lookupMirror(opts: ScoutIndexLookupOptions): ScoutIndexEntry[] {
  const map = readMirror();
  const kind = normalizeKind(opts.kind);
  const state = normalizeState(opts.state);
  const county = normalizeCounty(opts.county);
  const queryTokens = extractTopics(opts.query);
  const allowedProtocols = opts.protocols?.length
    ? new Set(opts.protocols.map(p => p.toLowerCase()))
    : null;
  const now = Date.now();
  const scored: Array<{ score: number; entry: ScoutIndexEntry }> = [];

  for (const entry of Object.values(map)) {
    if (normalizeKind(entry.kind) !== kind) continue;
    if (entry.status !== 'active') continue;
    if (now - (entry.last_verified_at ?? 0) > MIRROR_TTL_MS) continue;
    if (allowedProtocols && !allowedProtocols.has(entry.protocol.toLowerCase())) continue;

    const entryState = normalizeState(entry.state);
    const entryCounties = new Set((entry.counties ?? []).map(c => normalizeCounty(c)).filter(Boolean));
    const countyMatch = Boolean(county && entryCounties.has(county));
    const bboxOverlap = Boolean(
      opts.bboxWgs84 && entry.extent_wgs84 && bboxesIntersect(opts.bboxWgs84, entry.extent_wgs84),
    );
    const isStatewide = entry.scope === 'statewide' && Boolean(state && entryState === state);
    const isNational = entry.scope === 'national' || entry.provider === 'federal';

    // Strict jurisdiction & spatial gate
    if (state && entryState && entryState !== state && !isNational && !bboxOverlap) {
      continue;
    }
    if (!countyMatch && !bboxOverlap && !isStatewide && !isNational) {
      continue;
    }
    if (opts.bboxWgs84 && entry.extent_wgs84 && !bboxOverlap && !countyMatch && !isStatewide && !isNational) {
      continue;
    }

    const entryTopics = new Set((entry.topics ?? []).map(t => t.toLowerCase()));
    const topicHits = queryTokens.filter(tok => entryTopics.has(tok)).length;
    if (kind === 'custom' && queryTokens.length > 0 && topicHits === 0) {
      continue;
    }

    let score = 0;
    if (countyMatch) score += 45;
    if (bboxOverlap) score += 30;
    if (state && entryState === state) score += 20;
    if (isStatewide) score += 15;
    else if (isNational) score += 5;
    score += Math.min(36, topicHits * 12);
    score += (entry.confidence ?? 0.75) * 25;
    score += Math.min(15, Math.log2((entry.verified_count ?? 1) + 1) * 4);
    scored.push({ score, entry: { ...entry, index_score: Math.round(score * 100) / 100 } });
  }

  scored.sort((a, b) => b.score - a.score || (b.entry.last_verified_at - a.entry.last_verified_at));
  return scored.slice(0, opts.limit ?? 8).map(item => item.entry);
}

export function clearScoutIndexMirror(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(MIRROR_STORAGE_KEY);
    }
  } catch {
    /* ignore */
  }
  recentRecords.clear();
}

// ─── Remote Scout Index API ──────────────────────────────────────────────────

const recentRecords = new Map<string, number>();

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Fast-path lookup: checks L0 browser mirror first (0 ms), then Scout's
 * RAM/persisted index (`POST /api/scout/v2/index/lookup`) with a tight timeout.
 * Never throws; returns empty list on miss, outage, or timeout.
 */
export async function lookupScoutIndex(
  opts: ScoutIndexLookupOptions,
): Promise<ScoutIndexLookupResult> {
  const startedAt = Date.now();
  if (!opts.skipLocalMirror) {
    const localHits = lookupMirror(opts);
    if (localHits.length > 0) {
      return {
        entries: localHits,
        latencyMs: Date.now() - startedAt,
        fromLocalMirror: true,
      };
    }
  }

  if (opts.localOnly || typeof fetch === 'undefined') {
    return { entries: [], latencyMs: Date.now() - startedAt, fromLocalMirror: false };
  }

  try {
    const resp = await fetchWithTimeout(
      `${SCOUT_INDEX_BASE}/lookup`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: normalizeKind(opts.kind),
          bbox_wgs84: opts.bboxWgs84,
          state: opts.state ?? '',
          county: opts.county ?? '',
          query: opts.query ?? '',
          protocols: opts.protocols,
          limit: opts.limit ?? 8,
        }),
      },
      opts.timeoutMs ?? DEFAULT_LOOKUP_TIMEOUT_MS,
      opts.signal,
    );
    if (!resp.ok) {
      return { entries: [], latencyMs: Date.now() - startedAt, fromLocalMirror: false };
    }
    const payload = await resp.json() as {
      entries?: Array<Partial<ScoutIndexEntry> & { url?: string; county?: string | null }>;
      index_latency_ms?: number;
    };
    const now = Date.now();
    const entries: ScoutIndexEntry[] = [];
    for (const raw of Array.isArray(payload.entries) ? payload.entries : []) {
      if (typeof raw?.url !== 'string' || !raw.url) continue;
      if (raw.status && raw.status !== 'active') continue;
      const cleanUrl = sanitizePublicGisUrl(raw.url);
      if (!cleanUrl) continue;
      const counties = Array.from(
        new Set(
          [...(Array.isArray(raw.counties) ? raw.counties : []), raw.county, opts.county]
            .map(c => String(c ?? '').replace(/\bcounty\b/gi, '').trim())
            .filter(Boolean),
        ),
      );
      const normalized: ScoutIndexEntry = {
        id: raw.id || mirrorKey(cleanUrl, raw.layer_name),
        url: cleanUrl,
        protocol: raw.protocol || inferProtocol(cleanUrl),
        kind: normalizeKind(raw.kind || opts.kind),
        label: (raw.label || cleanUrl).slice(0, 180),
        provider: raw.provider || 'scout',
        portal: raw.portal ?? null,
        state: normalizeState(raw.state ?? opts.state),
        counties,
        scope: raw.scope ?? null,
        topics: Array.isArray(raw.topics) && raw.topics.length > 0
          ? raw.topics
          : extractTopics(opts.query, raw.label, opts.kind),
        extent_wgs84: raw.extent_wgs84 ?? opts.bboxWgs84 ?? null,
        geometry_type: raw.geometry_type ?? null,
        wkid: typeof raw.wkid === 'number' ? raw.wkid : null,
        layer_name: raw.layer_name ?? null,
        notes: raw.notes ?? null,
        status: 'active',
        confidence: typeof raw.confidence === 'number' ? raw.confidence : 0.85,
        verified_count: typeof raw.verified_count === 'number' ? raw.verified_count : 1,
        consecutive_failures: 0,
        last_verified_at: typeof raw.last_verified_at === 'number' ? raw.last_verified_at : now,
        extra: raw.extra && typeof raw.extra === 'object' ? raw.extra : undefined,
      };
      entries.push(normalized);
      upsertMirrorEntry(normalized);
    }
    return {
      entries,
      latencyMs: typeof payload.index_latency_ms === 'number'
        ? payload.index_latency_ms
        : Date.now() - startedAt,
      fromLocalMirror: false,
    };
  } catch {
    return { entries: [], latencyMs: Date.now() - startedAt, fromLocalMirror: false };
  }
}

/**
 * Record a verified public GIS URL into both the L0 browser mirror and Scout's
 * shared amorphous index. Fire-and-forget; never throws.
 */
export function recordWorkingGisSource(input: ScoutIndexRecordInput): void {
  const cleanUrl = sanitizePublicGisUrl(input.url);
  if (!cleanUrl) return;

  const kind = normalizeKind(input.kind);
  const protocol = inferProtocol(cleanUrl, input.protocol);
  const state = normalizeState(input.state);
  const counties = Array.from(
    new Set(
      [input.county, ...(input.counties ?? [])]
        .map(c => String(c ?? '').replace(/\bcounty\b/gi, '').trim())
        .filter(Boolean),
    ),
  );
  const extent = input.extentWgs84 ?? input.bboxWgs84 ?? null;
  const now = Date.now();
  const provider = input.provider || 'scout';
  const scope = input.scope
    || (provider === 'federal' ? 'national'
      : provider === 'pasda' || provider === 'state' ? 'statewide'
        : counties.length > 0 ? 'county'
          : state ? 'statewide' : 'regional');

  const localEntry: ScoutIndexEntry = {
    id: mirrorKey(cleanUrl, input.layerName),
    url: cleanUrl,
    protocol,
    kind,
    label: (input.label || cleanUrl).slice(0, 180),
    provider,
    portal: input.portal ? sanitizePublicGisUrl(input.portal) : null,
    state,
    counties,
    scope,
    topics: extractTopics(input.topics, input.query, input.label, kind),
    extent_wgs84: extent,
    geometry_type: input.geometryType ?? null,
    wkid: input.wkid ?? null,
    layer_name: input.layerName ?? null,
    notes: input.notes ?? null,
    status: 'active',
    confidence: 0.8,
    verified_count: 1,
    consecutive_failures: 0,
    last_verified_at: now,
    extra: {
      ...(input.extra ?? {}),
      ...(typeof input.featureCount === 'number' ? { last_feature_count: input.featureCount } : {}),
    },
  };
  upsertMirrorEntry(localEntry);

  const dedupeKey = `${kind}|${cleanUrl.toLowerCase()}|${(input.layerName ?? '').toLowerCase()}|${counties.join(',').toLowerCase()}`;
  const lastSent = recentRecords.get(dedupeKey) ?? 0;
  if (now - lastSent < RECORD_DEDUPE_WINDOW_MS) return;
  recentRecords.set(dedupeKey, now);
  if (recentRecords.size > 300) {
    const oldest = recentRecords.keys().next().value;
    if (oldest) recentRecords.delete(oldest);
  }

  if (typeof fetch === 'undefined') return;
  void fetch(`${SCOUT_INDEX_BASE}/record`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: cleanUrl,
      kind,
      protocol,
      label: input.label,
      provider,
      portal: input.portal,
      state,
      county: input.county,
      counties,
      scope,
      query: input.query,
      topics: input.topics,
      bbox_wgs84: input.bboxWgs84,
      extent_wgs84: input.extentWgs84 ?? input.bboxWgs84,
      geometry_type: input.geometryType,
      wkid: input.wkid,
      layer_name: input.layerName,
      feature_count: input.featureCount,
      notes: input.notes,
      extra: input.extra,
    }),
  }).catch(() => {
    /* fire-and-forget; never interrupt caller */
  });
}

/**
 * Report whether an indexed GIS URL succeeded or failed on a real fetch.
 * On failure, immediately evicts from L0 mirror and notifies Scout to demote
 * or stale the entry. Fire-and-forget; never throws.
 */
export function reportGisSourceOutcome(input: ScoutIndexOutcomeInput): void {
  const cleanUrl = sanitizePublicGisUrl(input.url);
  if (!cleanUrl) return;

  if (!input.ok) {
    demoteMirrorUrl(cleanUrl, input.layerName);
  }

  if (typeof fetch === 'undefined') return;
  void fetch(`${SCOUT_INDEX_BASE}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: cleanUrl,
      ok: input.ok,
      reason: input.reason,
      layer_name: input.layerName,
      county: input.county,
      bbox_wgs84: input.bboxWgs84,
      feature_count: input.featureCount,
      extra: input.extra,
    }),
  }).catch(() => {
    /* fire-and-forget */
  });
}
