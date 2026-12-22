/**
 * staticMapsService — Google Static Maps with a single-key cascade.
 *
 * Users should never NEED a second API key just for map imagery. Resolution
 * order for every request:
 *
 *   1. `user-maps`   — explicit Google Maps key from Settings (power-user
 *                      override; always trusted).
 *   2. `user-gemini` — the user's AI-Studio/Gemini key. AI Studio keys are
 *                      standard GCP API keys: when the underlying project has
 *                      the Static Maps API enabled + billing, the SAME key
 *                      works for maps. We probe once and cache the verdict.
 *   3. `proxy`       — backend `/api/maps/static` proxy signed with the
 *                      app's server-side key from GCP Secret Manager
 *                      (cached, rate-limited).
 *
 * All fetches return a data-URL so the imagery can be attached directly as a
 * Gemini Vision inlineData part.
 *
 * LandSurv-funded imagery (the backend proxies) is a Business CAD perk: once a
 * Free CAD device has spent its 20 trial inferences, proxy downloads pause.
 * A personal Google Static Maps key keeps Google imagery available because it
 * pays for the request directly.
 */

import {
  isAppFundedMapImageryLocked,
  isMapImageryTrialLocked,
  mapImageryLockedError,
  MAP_IMAGERY_LOCKED_MESSAGE,
} from './mapImageryAccess.ts';
import { readPersisted, writePersisted } from '../utils/mapTileCache.ts';
import { DEFAULT_PASDA_SOURCE, type PasdaSourceId } from '../utils/pasdaImagery.ts';
import { getPublicImagerySource } from '../utils/stateImagerySources.ts';

export type StaticMapSource =
  | 'user-maps'
  | 'user-gemini'
  | 'proxy'
  | 'naip-proxy'
  | 'pasda-proxy'
  | 'state-imagery-proxy';

// Google imagery is kept short-lived to stay within Maps terms; NAIP and PASDA
// are public-domain sources with longer-lived tiles.
const STATIC_PERSIST_TTL_MS = 24 * 60 * 60 * 1000;
const PUBLIC_IMAGERY_PERSIST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface StaticMapRequest {
  lat: number;
  lng: number;
  zoom?: number;              // default 18
  width?: number;             // default 640 (max 640)
  height?: number;            // default 640 (max 640)
  maptype?:
    | 'roadmap'
    | 'satellite'
    | 'hybrid'
    | 'terrain'
    | 'naip'
    | 'pasda'
    | 'state-imagery'
    | 'usgs-topo'
    | 'usgs-3dep-hillshade';
  /** PASDA collection to request when maptype is 'pasda'. */
  pasdaSource?: PasdaSourceId;
  /** Public / state clearinghouse source ID when maptype is 'state-imagery' (or usgs-topo / usgs-3dep-hillshade). */
  stateImagerySourceId?: string;
  /** Optional markers as "lat,lng|lat,lng". */
  markers?: string;
  /**
   * CRS-native request: a projected bbox [minX, minY, maxX, maxY] plus `sr`
   * (EPSG code). When provided (naip/pasda only), the image is fetched and
   * reprojected server-side into that SR so it can be drawn 1:1 into the map
   * extent with no lat/lng→grid warping. Overrides lat/lng/zoom.
   */
  projectedBbox?: [number, number, number, number];
  /** EPSG code that `projectedBbox` is expressed in. */
  sr?: number;
}

export interface StaticMapResult {
  /** data:image/png;base64,… */
  dataUrl: string;
  /** base64 payload only (for inlineData parts). */
  base64: string;
  mimeType: string;
  source: StaticMapSource;
  /**
   * Actual projected extent [minX, minY, maxX, maxY] the returned NAIP image
   * occupies, in the requested `sr`. Present only for CRS-native NAIP results.
   */
  extent?: [number, number, number, number];
}

export interface StaticMapKeys {
  /** The user's AI-Studio / Gemini key (settings.userApiKey). */
  geminiKey?: string;
  /** Explicit Google Maps key (legacy power-user override; not required). */
  mapsKey?: string;
}

export interface StaticMapOptions {
  /** Streaming download progress in [0,1]; called as image bytes arrive. */
  onProgress?: (fraction: number) => void;
  /** Abort the request after this many milliseconds. */
  timeoutMs?: number;
  /**
   * Abort this caller's wait. Public imagery downloads are shared: the
   * underlying request is aborted only when every caller has detached.
   */
  signal?: AbortSignal;
}

const UPSTREAM = 'https://maps.googleapis.com/maps/api/staticmap';
const PROXY = '/api/maps/static';
const NAIP_PROXY = '/api/maps/naip';
const PASDA_PROXY = '/api/maps/pasda';
const STATE_IMAGERY_PROXY = '/api/maps/state-imagery';
const PROBE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
// USGS NAIP exports routinely take longer than the old 20 s cap when a tile is
// not cached upstream. Aborting there made a slow-but-healthy request look
// like a failure, so give imagery room to finish.
const DEFAULT_IMAGE_TIMEOUT_MS = 60_000;

// ─── Gemini-key probe cache ───────────────────────────────────────────────────

function probeCacheKey(key: string): string {
  // Never persist the key itself — a stable non-reversible-ish tag suffices
  // for cache identity (key is already in localStorage elsewhere).
  return `staticmaps-probe:${key.length}:${key.slice(-6)}`;
}

function readProbeCache(key: string): boolean | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(probeCacheKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; ok: boolean };
    if (Date.now() - parsed.at > PROBE_TTL_MS) return null;
    return parsed.ok;
  } catch { return null; }
}

function writeProbeCache(key: string, ok: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(probeCacheKey(key), JSON.stringify({ at: Date.now(), ok }));
  } catch { /* ignore */ }
}

/** Test hook. */
export function clearStaticMapsProbeCache(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const kill: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith('staticmaps-probe:')) kill.push(k);
    }
    kill.forEach(k => localStorage.removeItem(k));
  } catch { /* ignore */ }
}

/**
 * Probe whether a (Gemini) key can call the Static Maps API. One cheap
 * 100×100 request; verdict cached for 7 days.
 */
export async function probeKeyForStaticMaps(key: string): Promise<boolean> {
  const cached = readProbeCache(key);
  if (cached !== null) return cached;
  try {
    const params = new URLSearchParams({
      center: '0,0', zoom: '1', size: '100x100', maptype: 'roadmap', key,
    });
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 10_000);
    try {
      const resp = await fetch(`${UPSTREAM}?${params.toString()}`, { signal: ctl.signal });
      const ok = resp.ok && (resp.headers.get('content-type') ?? '').startsWith('image/');
      writeProbeCache(key, ok);
      return ok;
    } finally {
      clearTimeout(t);
    }
  } catch {
    // Network/CORS failure — do NOT cache negative verdicts from transient
    // errors for the full TTL; treat as not-usable this session only.
    return false;
  }
}

// ─── Fetch helpers ────────────────────────────────────────────────────────────

async function blobToDataUrl(blob: Blob): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
  const comma = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, comma);
  const base64 = dataUrl.slice(comma + 1);
  const mimeType = header.match(/^data:([^;]+)/)?.[1] ?? 'image/png';
  return { dataUrl, base64, mimeType };
}

function buildParams(req: StaticMapRequest, key?: string): URLSearchParams {
  const isPublicProxyType =
    req.maptype === 'naip' ||
    req.maptype === 'pasda' ||
    req.maptype === 'state-imagery' ||
    req.maptype === 'usgs-topo' ||
    req.maptype === 'usgs-3dep-hillshade';
  const params = new URLSearchParams({
    center: `${req.lat},${req.lng}`,
    zoom: String(req.zoom ?? 18),
    size: `${Math.min(req.width ?? 640, 640)}x${Math.min(req.height ?? 640, 640)}`,
    scale: '2',
    maptype: isPublicProxyType ? 'satellite' : (req.maptype ?? 'satellite'),
  });
  if (req.markers) params.set('markers', req.markers);
  if (key) params.set('key', key);
  return params;
}

// ─── Public imagery result cache (in-memory LRU) ─────────────────────────────
// The canvas re-requests imagery on every pan/zoom/re-render. Identical view
// requests (revisiting an extent, toggling opacity, StrictMode double-render,
// debounce trailing calls) should reuse the already-decoded image instead of
// re-hitting a backend proxy — which is both slow and bounded by a per-IP
// daily limit. Keyed by the exact request URL so results are always correct.
const NAIP_CACHE_MAX = 60;
const naipCache = new Map<string, StaticMapResult>();

interface NaipJob {
  promise: Promise<StaticMapResult>;
  /** Every caller currently watching this download. */
  listeners: Set<(fraction: number) => void>;
  /** Highest fraction reported so far, replayed to callers that join late. */
  fraction: number;
  /** Aborts the one underlying network request. */
  controller: AbortController;
  /** Callers still waiting; the last one to leave aborts the download. */
  callers: number;
  settled: boolean;
}

/**
 * Identical tiles requested while one is already in flight share that request.
 * A tile is kept on this map until it settles, so a view that pans away and
 * comes back re-attaches to the bytes already on the wire instead of starting
 * a second download.
 */
const naipInflight = new Map<string, NaipJob>();

export function clearStaticMapsCache(): void {
  naipCache.clear();
}

/**
 * `StaticMapResult` carries the same image bytes twice (`dataUrl` and
 * `base64`). Serializing both doubles every IndexedDB write during a pan, so
 * the persisted copy drops `dataUrl` and rebuilds it on read.
 */
function stripStaticMapForStore(result: StaticMapResult): StaticMapResult {
  return { ...result, dataUrl: '' };
}

function restoreStoredStaticMap(result: StaticMapResult): StaticMapResult {
  if (result.dataUrl || !result.base64) return result;
  return { ...result, dataUrl: `data:${result.mimeType || 'image/png'};base64,${result.base64}` };
}

function naipCacheGet(key: string): StaticMapResult | undefined {
  const hit = naipCache.get(key);
  if (hit) {
    // Refresh recency (Map preserves insertion order → move to newest).
    naipCache.delete(key);
    naipCache.set(key, hit);
  }
  return hit;
}

function naipCacheSet(key: string, value: StaticMapResult): void {
  if (naipCache.has(key)) naipCache.delete(key);
  naipCache.set(key, value);
  while (naipCache.size > NAIP_CACHE_MAX) {
    const oldest = naipCache.keys().next().value;
    if (oldest === undefined) break;
    naipCache.delete(oldest);
  }
}

function buildNaipParams(req: StaticMapRequest): URLSearchParams {
  // NAIP is served by the USGS ImageServer (not Google Static Maps), so it can
  // render larger than the 640px Static-Maps free-tier cap — allow up to 1280px
  // per dimension for 2× retina imagery.
  const NAIP_MAX_DIM = 1280;
  // CRS-native path: projected bbox + SR (drawn 1:1 by the caller).
  if (req.projectedBbox && typeof req.sr === 'number') {
    const [minX, minY, maxX, maxY] = req.projectedBbox;
    return new URLSearchParams({
      bbox: `${minX},${minY},${maxX},${maxY}`,
      sr: String(req.sr),
      size: `${Math.min(req.width ?? 640, NAIP_MAX_DIM)}x${Math.min(req.height ?? 640, NAIP_MAX_DIM)}`,
    });
  }
  return new URLSearchParams({
    center: `${req.lat},${req.lng}`,
    zoom: String(req.zoom ?? 18),
    size: `${Math.min(req.width ?? 640, NAIP_MAX_DIM)}x${Math.min(req.height ?? 640, NAIP_MAX_DIM)}`,
  });
}

function buildPasdaParams(req: StaticMapRequest): URLSearchParams {
  const PASDA_MAX_DIM = 1280;
  const source = req.pasdaSource ?? DEFAULT_PASDA_SOURCE;
  if (req.projectedBbox && typeof req.sr === 'number') {
    const [minX, minY, maxX, maxY] = req.projectedBbox;
    return new URLSearchParams({
      source,
      bbox: `${minX},${minY},${maxX},${maxY}`,
      sr: String(req.sr),
      size: `${Math.min(req.width ?? 640, PASDA_MAX_DIM)}x${Math.min(req.height ?? 640, PASDA_MAX_DIM)}`,
    });
  }
  return new URLSearchParams({
    source,
    center: `${req.lat},${req.lng}`,
    zoom: String(req.zoom ?? 18),
    size: `${Math.min(req.width ?? 640, PASDA_MAX_DIM)}x${Math.min(req.height ?? 640, PASDA_MAX_DIM)}`,
  });
}

function buildStateImageryParams(req: StaticMapRequest): { params: URLSearchParams; sourceId: string } {
  const MAX_DIM = 1280;
  const sourceId =
    req.maptype === 'usgs-topo'
      ? 'usgs-topo'
      : req.maptype === 'usgs-3dep-hillshade'
        ? 'usgs-3dep-hillshade'
        : (req.stateImagerySourceId || 'usgs-naip');
  if (req.projectedBbox && typeof req.sr === 'number') {
    const [minX, minY, maxX, maxY] = req.projectedBbox;
    return {
      sourceId,
      params: new URLSearchParams({
        source: sourceId,
        bbox: `${minX},${minY},${maxX},${maxY}`,
        sr: String(req.sr),
        size: `${Math.min(req.width ?? 640, MAX_DIM)}x${Math.min(req.height ?? 640, MAX_DIM)}`,
      }),
    };
  }
  return {
    sourceId,
    params: new URLSearchParams({
      source: sourceId,
      center: `${req.lat},${req.lng}`,
      zoom: String(req.zoom ?? 18),
      size: `${Math.min(req.width ?? 640, MAX_DIM)}x${Math.min(req.height ?? 640, MAX_DIM)}`,
    }),
  };
}

function timeoutError(timeoutMs: number): Error {
  const err = new Error(`Map image request timed out after ${Math.round(timeoutMs / 1000)}s`);
  err.name = 'TimeoutError';
  return err;
}

function abortError(): Error {
  const err = new Error('Map image request aborted');
  err.name = 'AbortError';
  return err;
}

/** Reject a caller immediately on abort while the shared job keeps running. */
function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      value => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      error => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

/** Read an image body while reporting how many bytes have arrived. */
async function readImageBlob(resp: Response, onProgress?: (fraction: number) => void): Promise<Blob> {
  const contentType = resp.headers.get('content-type') ?? 'image/png';
  const length = Number(resp.headers.get('content-length') ?? 0);
  if (!resp.body || !Number.isFinite(length) || length <= 0 || typeof resp.body.getReader !== 'function') {
    const blob = await resp.blob();
    onProgress?.(1);
    return blob;
  }
  const reader = resp.body.getReader();
  const chunks: BlobPart[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    chunks.push(value as unknown as BlobPart);
    received += value.byteLength;
    onProgress?.(Math.min(1, received / length));
  }
  onProgress?.(1);
  return new Blob(chunks, { type: contentType });
}

/** Fetch an image and expose the raw Response so callers can read headers. */
async function fetchImageWithResponse(
  url: string,
  timeoutMs = DEFAULT_IMAGE_TIMEOUT_MS,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<{ blob: Blob; response: Response }> {
  if (signal?.aborted) throw abortError();
  const ctl = new AbortController();
  let timedOut = false;
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const t = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, timeoutMs);
  try {
    const resp = await fetch(url, { signal: ctl.signal });
    if (!resp.ok) {
      let detail = `${resp.status} ${resp.statusText}`;
      try {
        const body = await resp.json();
        if (body?.error) detail = String(body.error);
      } catch { /* image/text body */ }
      throw new Error(`Static map fetch failed: ${detail}`);
    }
    const ct = resp.headers.get('content-type') ?? '';
    if (!ct.startsWith('image/')) throw new Error(`Static map returned non-image content (${ct})`);
    return { blob: await readImageBlob(resp, onProgress), response: resp };
  } catch (err) {
    if (timedOut) throw timeoutError(timeoutMs);
    if (signal?.aborted) throw abortError();
    throw err;
  } finally {
    clearTimeout(t);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function fetchImage(
  url: string,
  timeoutMs = DEFAULT_IMAGE_TIMEOUT_MS,
  onProgress?: (fraction: number) => void,
): Promise<Blob> {
  const ctl = new AbortController();
  let timedOut = false;
  const t = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, timeoutMs);
  try {
    const resp = await fetch(url, { signal: ctl.signal });
    if (!resp.ok) {
      let detail = `${resp.status} ${resp.statusText}`;
      try {
        const body = await resp.json();
        if (body?.error) detail = String(body.error);
      } catch { /* image/text body */ }
      throw new Error(`Static map fetch failed: ${detail}`);
    }
    const ct = resp.headers.get('content-type') ?? '';
    if (!ct.startsWith('image/')) throw new Error(`Static map returned non-image content (${ct})`);
    return await readImageBlob(resp, onProgress);
  } catch (err) {
    if (timedOut) throw timeoutError(timeoutMs);
    throw err;
  } finally {
    clearTimeout(t);
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Fetch a static map through the key cascade. Throws only when every source
 * fails (including the proxy).
 */
export async function getStaticMap(
  req: StaticMapRequest,
  keys: StaticMapKeys = {},
  options: StaticMapOptions = {},
): Promise<StaticMapResult> {
  const errors: string[] = [];
  // Proxy-backed imagery is funded by LandSurv. A personal Google Maps key
  // (explicit or a Static-Maps-capable Gemini key) is not app-funded.
  const appFundedAllowed = !isAppFundedMapImageryLocked({ mapsKey: keys.mapsKey });

  // Public aerial/topo/hillshade imagery is fetched through app proxies (USGS NAIP,
  // PASDA, or the 51-jurisdiction State Imagery proxy) so clients never need an
  // upstream key or a CORS-enabled map server.
  if (
    req.maptype === 'naip' ||
    req.maptype === 'pasda' ||
    req.maptype === 'state-imagery' ||
    req.maptype === 'usgs-topo' ||
    req.maptype === 'usgs-3dep-hillshade'
  ) {
    // No personal key can serve NAIP/PASDA/State GIS imagery, so the trial
    // gate applies to the whole public-imagery path — a Google key supplied
    // for the Google provider does not unlock these proxies.
    if (isMapImageryTrialLocked()) throw mapImageryLockedError();
    const isPasda = req.maptype === 'pasda';
    const isStateImagery =
      req.maptype === 'state-imagery' ||
      req.maptype === 'usgs-topo' ||
      req.maptype === 'usgs-3dep-hillshade';
    const stateBuilt = isStateImagery ? buildStateImageryParams(req) : null;
    const naipUrl = isPasda
      ? `${PASDA_PROXY}?${buildPasdaParams(req)}`
      : isStateImagery
        ? `${STATE_IMAGERY_PROXY}?${stateBuilt!.params}`
        : `${NAIP_PROXY}?${buildNaipParams(req)}`;
    const proxySource: StaticMapSource = isPasda
      ? 'pasda-proxy'
      : isStateImagery
        ? 'state-imagery-proxy'
        : 'naip-proxy';
    const proxyLabel = isPasda
      ? 'PASDA'
      : isStateImagery
        ? (getPublicImagerySource(stateBuilt!.sourceId)?.shortLabel ?? 'State GIS')
        : 'NAIP';
    const extentHeaderName = isPasda
      ? 'X-Pasda-Extent'
      : isStateImagery
        ? 'X-Imagery-Extent'
        : 'X-Naip-Extent';
    const cachePrefix = isPasda
      ? 'pasda'
      : isStateImagery
        ? `state:${stateBuilt!.sourceId}`
        : 'naip';
    const cached = naipCacheGet(naipUrl);
    if (cached) {
      options.onProgress?.(1);
      return cached;
    }

    const existing = naipInflight.get(naipUrl);
    if (existing) {
      // Join the download that is already running. Replay the bytes received
      // so far so a tile that was 90% done when the view moved away shows 90%
      // immediately instead of appearing to start over.
      const listener = options.onProgress;
      const signal = options.signal;
      existing.callers += 1;
      let detached = false;
      let detachAbort = () => {};
      const detach = () => {
        if (detached) return;
        detached = true;
        detachAbort();
        if (listener) existing.listeners.delete(listener);
        existing.callers -= 1;
        if (existing.callers <= 0 && !existing.settled) {
          naipInflight.delete(naipUrl);
          existing.controller.abort();
        }
      };
      if (listener) {
        existing.listeners.add(listener);
        if (existing.fraction > 0) {
          try { listener(existing.fraction); } catch { /* observers are best effort */ }
        }
      }
      void existing.promise.then(detach, detach);
      if (!signal) return existing.promise;
      if (signal.aborted) {
        detach();
        return Promise.reject(abortError());
      }
      const onAbort = () => detach();
      signal.addEventListener('abort', onAbort, { once: true });
      detachAbort = () => signal.removeEventListener('abort', onAbort);
      return raceWithAbort(existing.promise, signal);
    }

    let job: NaipJob | null = null;
    const controller = new AbortController();
    const reportProgress = (fraction: number): void => {
      if (!job) return;
      const next = Math.max(0, Math.min(1, fraction));
      if (!(next > job.fraction)) return;
      job.fraction = next;
      for (const listener of job.listeners) {
        try { listener(next); } catch { /* one bad observer must not kill the download */ }
      }
    };

    const task = (async (): Promise<StaticMapResult> => {
      const persistedNaip = await readPersisted<StaticMapResult>(`${cachePrefix}|${naipUrl}`, PUBLIC_IMAGERY_PERSIST_TTL_MS);
      if (persistedNaip) {
        const restored = restoreStoredStaticMap(persistedNaip);
        naipCacheSet(naipUrl, restored);
        reportProgress(1);
        return restored;
      }
      try {
        const { blob, response } = await fetchImageWithResponse(
          naipUrl,
          options.timeoutMs ?? DEFAULT_IMAGE_TIMEOUT_MS,
          reportProgress,
          controller.signal,
        );
        const base = { ...(await blobToDataUrl(blob)), source: proxySource };
        const extentHeader = response.headers.get(extentHeaderName);
        let result: StaticMapResult = base;
        if (extentHeader) {
          const parts = extentHeader.split(',').map(Number);
          if (parts.length === 4 && parts.every(n => Number.isFinite(n))) {
            result = { ...base, extent: [parts[0], parts[1], parts[2], parts[3]] };
          }
        }
        naipCacheSet(naipUrl, result);
        void writePersisted(`${cachePrefix}|${naipUrl}`, stripStaticMapForStore(result));
        reportProgress(1);
        return result;
      } catch (e) {
        if (controller.signal.aborted || (e instanceof Error && e.name === 'AbortError')) {
          throw abortError();
        }
        errors.push(`${proxyLabel} proxy: ${e instanceof Error ? e.message : String(e)}`);
        const wrapped = new Error(`${proxyLabel} static map fetch failed — ${errors.join(' | ')}`);
        // Keep the timeout identity so the caller can distinguish "slow" from
        // "broken" and keep the tile downloading instead of flashing an error.
        if (e instanceof Error && e.name === 'TimeoutError') wrapped.name = 'TimeoutError';
        throw wrapped;
      }
    })();

    job = {
      promise: task,
      listeners: new Set(),
      fraction: 0,
      controller,
      callers: 1,
      settled: false,
    };
    if (options.onProgress) job.listeners.add(options.onProgress);
    naipInflight.set(naipUrl, job);

    let released = false;
    let detachAbort = () => {};
    const release = () => {
      if (released) return;
      released = true;
      detachAbort();
      if (options.onProgress) job!.listeners.delete(options.onProgress);
      job!.callers -= 1;
      if (job!.callers <= 0 && !job!.settled) {
        if (naipInflight.get(naipUrl) === job) naipInflight.delete(naipUrl);
        job!.controller.abort();
      }
    };
    const cleanup = () => {
      job!.settled = true;
      if (naipInflight.get(naipUrl) === job) naipInflight.delete(naipUrl);
    };
    // Do not `.finally` here: it would create a rejected promise nobody awaits.
    void task.then(cleanup, cleanup);
    void task.then(release, release);

    const signal = options.signal;
    if (!signal) return task;
    const onAbort = () => release();
    detachAbort = () => signal.removeEventListener('abort', onAbort);
    if (signal.aborted) release();
    else signal.addEventListener('abort', onAbort, { once: true });
    return raceWithAbort(task, signal);
  }

  // 1. Explicit user Maps key.
  const staticKey = `static|${buildParams(req).toString()}`;
  const persistedStatic = await readPersisted<StaticMapResult>(staticKey, STATIC_PERSIST_TTL_MS);
  if (persistedStatic) {
    options.onProgress?.(1);
    return restoreStoredStaticMap(persistedStatic);
  }
  const remember = (result: StaticMapResult): StaticMapResult => {
    void writePersisted(staticKey, stripStaticMapForStore(result));
    return result;
  };

  if (keys.mapsKey) {
    try {
      const blob = await fetchImage(`${UPSTREAM}?${buildParams(req, keys.mapsKey)}`, options.timeoutMs, options.onProgress);
      return remember({ ...(await blobToDataUrl(blob)), source: 'user-maps' });
    } catch (e) {
      errors.push(`user-maps: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // 2. User's Gemini key (probe-verified).
  if (keys.geminiKey && await probeKeyForStaticMaps(keys.geminiKey)) {
    try {
      const blob = await fetchImage(`${UPSTREAM}?${buildParams(req, keys.geminiKey)}`, options.timeoutMs, options.onProgress);
      return remember({ ...(await blobToDataUrl(blob)), source: 'user-gemini' });
    } catch (e) {
      errors.push(`user-gemini: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // 3. Backend proxy — LandSurv-funded imagery, so it stops when the Free CAD
  // trial inferences are gone.
  if (!appFundedAllowed) {
    throw mapImageryLockedError(
      errors.length > 0
        ? `${MAP_IMAGERY_LOCKED_MESSAGE} (${errors.join(' | ')})`
        : undefined,
    );
  }
  try {
    const blob = await fetchImage(`${PROXY}?${buildParams(req)}`, options.timeoutMs, options.onProgress);
    return remember({ ...(await blobToDataUrl(blob)), source: 'proxy' });
  } catch (e) {
    errors.push(`proxy: ${e instanceof Error ? e.message : String(e)}`);
  }

  throw new Error(`All static map sources failed — ${errors.join(' | ')}`);
}
