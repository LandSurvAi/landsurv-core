/**
 * Basemap cache: grid-aligned tile planning, an in-memory bitmap LRU, and an
 * IndexedDB store so imagery survives reloads. Concurrent requests for the same
 * key share one fetch.
 */

const DB_NAME = 'landsurv-map-cache';
const STORE = 'entries';
const MAX_ENTRIES = 300;
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BITMAP_LRU_MAX = 256;

interface StoredEntry {
  key: string;
  at: number;
  blob?: Blob;
  text?: string;
}

export interface CacheOptions {
  ttlMs?: number;
  persist?: boolean;
}

// ── IndexedDB ────────────────────────────────────────────────────────────────

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise(resolve => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) {
            const store = db.createObjectStore(STORE, { keyPath: 'key' });
            store.createIndex('at', 'at');
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

async function idbGet(key: string): Promise<StoredEntry | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise(resolve => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result as StoredEntry | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

let writesSincePrune = 0;

async function idbPut(entry: StoredEntry): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  notifyMapCacheChanged();
  if (++writesSincePrune >= 25) {
    writesSincePrune = 0;
    void idbPrune(db);
  }
}

async function idbPrune(db: IDBDatabase): Promise<void> {
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const pruned: string[] = [];
    tx.oncomplete = () => {
      pruned.forEach(releaseTilePreview);
      notifyMapCacheChanged();
    };
    const countReq = store.count();
    countReq.onsuccess = () => {
      let excess = countReq.result - MAX_ENTRIES;
      if (excess <= 0) return;
      const cursorReq = store.index('at').openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor || excess <= 0) return;
        const prunedKey = (cursor.value as StoredEntry | undefined)?.key;
        if (prunedKey) pruned.push(prunedKey);
        cursor.delete();
        excess--;
        cursor.continue();
      };
    };
  } catch {
    /* best effort */
  }
}

/** Remove every persisted map entry. */
export async function clearMapCache(): Promise<void> {
  bitmapLru.clear();
  liveTiles.clear();
  [...tilePreviewUrls.keys()].forEach(releaseTilePreview);
  const db = await openDb();
  if (!db) {
    notifyMapCacheChanged();
    return;
  }
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  notifyMapCacheChanged();
}

// ── Persisted JSON values ────────────────────────────────────────────────────

export async function readPersisted<T>(key: string, ttlMs = DEFAULT_TTL_MS): Promise<T | undefined> {
  const entry = await idbGet(key);
  if (!entry?.text || Date.now() - entry.at > ttlMs) return undefined;
  try {
    return JSON.parse(entry.text) as T;
  } catch {
    return undefined;
  }
}

export async function writePersisted(key: string, value: unknown): Promise<void> {
  try {
    await idbPut({ key, at: Date.now(), text: JSON.stringify(value) });
  } catch {
    /* quota or serialization failure — cache is best effort */
  }
}

// ── Cached tile inventory ────────────────────────────────────────────────────

/** One imagery tile currently held in the offline map cache. */
export interface CachedMapTile {
  key: string;
  /** Epoch ms when the tile was stored. */
  at: number;
  bytes: number;
  /** Short provider label, e.g. "NAIP", "PASDA", "WMS". */
  provider: string;
  /** Image URL ready for an <img> preview (data URL or object URL). */
  previewUrl: string;
  /** Footprint of the fetched image, in the CRS named by `epsg`. */
  bbox: [number, number, number, number] | null;
  /** EPSG code that `bbox` is expressed in. */
  epsg: number | null;
}

export interface CachedMapTileSummary {
  /** Newest tiles first, capped at the caller's limit. */
  tiles: CachedMapTile[];
  /** Every cached imagery tile on this device. */
  total: number;
  totalBytes: number;
}

// Only imagery entries belong in the tile browser. Persisted JSON for probes
// and service metadata shares the same store and must stay out of it.
const TILE_KEY_PREFIXES = ['naip|', 'pasda|', 'state:', 'static|', 'wms-offline|', 'wms|'] as const;
const tilePreviewUrls = new Map<string, string>();
const cacheListeners = new Set<() => void>();
const liveTiles = new Map<string, CachedMapTile>();
const LIVE_TILE_LIMIT = 64;

/** Notify tile-browser UIs after the cache changes. */
function notifyMapCacheChanged(): void {
  cacheListeners.forEach(listener => listener());
}

/** Subscribe to cache writes, deletes, prunes, and clears. */
export function subscribeMapCache(listener: () => void): () => void {
  cacheListeners.add(listener);
  return () => {
    cacheListeners.delete(listener);
  };
}

/**
 * Register a tile the canvas just downloaded. The tile browser lists these
 * alongside the persisted cache, so tiles stay visible even when the
 * IndexedDB write is delayed, blocked, or unavailable (private windows).
 */
export function recordDownloadedMapTile(tile: CachedMapTile): void {
  if (!tile.key || !tile.previewUrl) return;
  liveTiles.delete(tile.key);
  liveTiles.set(tile.key, tile);
  while (liveTiles.size > LIVE_TILE_LIMIT) {
    const oldest = liveTiles.keys().next().value;
    if (oldest === undefined) break;
    liveTiles.delete(oldest);
  }
  notifyMapCacheChanged();
}

function releaseTilePreview(key: string): void {
  const url = tilePreviewUrls.get(key);
  if (!url) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    /* already revoked */
  }
  tilePreviewUrls.delete(key);
}

/** Human provider name for a cached tile key. */
export function mapTileProviderLabel(key: string): string {
  if (key.startsWith('wms-offline|')) return 'Offline WMS';
  if (key.startsWith('wms|')) return 'WMS';
  if (key.startsWith('naip|')) return 'NAIP';
  if (key.startsWith('pasda|')) return 'PASDA';
  if (key.startsWith('static|')) return 'Google';
  if (key.startsWith('state:')) {
    const sourceId = key.slice('state:'.length, key.indexOf('|'));
    if (sourceId === 'usgs-topo') return 'USGS Topo';
    if (sourceId === 'usgs-3dep-hillshade') return '3DEP Hillshade';
    return 'State GIS';
  }
  return 'Map tile';
}

/** Compact byte size for tile rows, e.g. "820 B", "9.4 KB", "1.2 MB". */
export function formatTileBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isTileEntry(entry: StoredEntry): boolean {
  return TILE_KEY_PREFIXES.some(prefix => entry.key.startsWith(prefix));
}

const WEB_MERCATOR_HALF_WORLD = Math.PI * 6378137;

/**
 * Footprint and CRS of a cached imagery request.
 *
 * Public imagery keys carry the CRS-native request (`bbox` + `sr`), WMS keys
 * carry `bbox` + `CRS`, and Google Static Maps keys only carry a center/zoom,
 * whose Web-Mercator box is derived here. Null means nothing usable was
 * recorded, so the tile can still be listed but not highlighted on the canvas.
 */
export function cachedTileFootprint(
  key: string,
  storedText?: string,
): { bbox: [number, number, number, number]; epsg: number } | null {
  const pipe = key.indexOf('|');
  if (pipe < 0) return null;
  let params: URLSearchParams;
  try {
    params = new URL(key.slice(pipe + 1), 'https://landsurv.local').searchParams;
  } catch {
    return null;
  }

  const epsgText = params.get('sr')
    ?? params.get('crs')
    ?? params.get('CRS')
    ?? params.get('srs')
    ?? params.get('SRS');
  const epsg = epsgText ? Number(epsgText.replace(/^EPSG:/i, '')) : NaN;

  // The stored result reports the extent the proxy actually rendered, which
  // can differ by a pixel or two from the requested bbox. Prefer it so the
  // canvas highlight and the exported world file sit exactly on the imagery.
  if (storedText && Number.isFinite(epsg)) {
    try {
      const parsed = JSON.parse(storedText) as { extent?: unknown };
      const extent = Array.isArray(parsed.extent) ? parsed.extent.map(Number) : null;
      if (
        extent && extent.length === 4 && extent.every(Number.isFinite)
        && extent[2] > extent[0] && extent[3] > extent[1]
      ) {
        return { bbox: [extent[0], extent[1], extent[2], extent[3]], epsg };
      }
    } catch {
      /* not a static-map payload */
    }
  }

  const bboxText = params.get('bbox');
  if (bboxText && Number.isFinite(epsg)) {
    const parts = bboxText.split(',').map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > parts[0] && parts[3] > parts[1]) {
      return { bbox: [parts[0], parts[1], parts[2], parts[3]], epsg };
    }
  }

  // Google Static Maps: derive the Web-Mercator box from center + zoom + size.
  const center = params.get('center');
  const zoom = Number(params.get('zoom'));
  const size = params.get('size');
  if (center && size && Number.isFinite(zoom)) {
    const [latText, lngText] = center.split(',');
    const [wText, hText] = size.split('x');
    const lat = Number(latText);
    const lng = Number(lngText);
    // `size` is the logical map size; `scale=2` only returns more image pixels
    // over that same ground extent. Multiplying by scale doubled the footprint
    // and shifted every Google tile exported from the cache.
    const widthPx = Number(wText);
    const heightPx = Number(hText);
    if (
      [lat, lng, widthPx, heightPx].every(Number.isFinite)
      && lat > -85.06 && lat < 85.06
      && widthPx > 0 && heightPx > 0
    ) {
      const metersPerPx = (2 * WEB_MERCATOR_HALF_WORLD) / (256 * Math.pow(2, zoom));
      const centerX = (lng * WEB_MERCATOR_HALF_WORLD) / 180;
      const centerY = Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 6378137;
      const halfW = (widthPx / 2) * metersPerPx;
      const halfH = (heightPx / 2) * metersPerPx;
      return { bbox: [centerX - halfW, centerY - halfH, centerX + halfW, centerY + halfH], epsg: 3857 };
    }
  }

  return null;
}

async function idbGetAll(): Promise<StoredEntry[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise(resolve => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredEntry[] | undefined) ?? []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function tilePreview(entry: StoredEntry): { previewUrl: string; bytes: number } | null {
  if (entry.blob) {
    let url = tilePreviewUrls.get(entry.key);
    if (!url) {
      try {
        url = URL.createObjectURL(entry.blob);
      } catch {
        return null;
      }
      tilePreviewUrls.set(entry.key, url);
    }
    return { previewUrl: url, bytes: entry.blob.size };
  }
  if (!entry.text) return null;
  try {
    const parsed = JSON.parse(entry.text) as { base64?: unknown; mimeType?: unknown };
    if (typeof parsed.base64 !== 'string' || parsed.base64.length === 0) return null;
    const mimeType = typeof parsed.mimeType === 'string' && parsed.mimeType.startsWith('image/')
      ? parsed.mimeType
      : 'image/png';
    return {
      previewUrl: `data:${mimeType};base64,${parsed.base64}`,
      bytes: Math.round(parsed.base64.length * 0.75),
    };
  } catch {
    return null;
  }
}

/** Newest-first inventory of the imagery tiles cached on this device. */
export async function listCachedMapTiles(limit = 48): Promise<CachedMapTileSummary> {
  const entries = (await idbGetAll()).filter(isTileEntry).sort((a, b) => b.at - a.at);
  const max = Math.max(1, Math.floor(limit));
  const merged = new Map<string, CachedMapTile>();
  const footprintKey = (tile: CachedMapTile): string =>
    tile.bbox && tile.epsg != null ? `${tile.epsg}|${tile.bbox.join(',')}` : tile.key;

  for (const entry of entries) {
    const preview = tilePreview(entry);
    if (!preview) continue;
    const footprint = cachedTileFootprint(entry.key, entry.text);
    const tile: CachedMapTile = {
      key: entry.key,
      at: entry.at,
      bytes: preview.bytes,
      provider: mapTileProviderLabel(entry.key),
      previewUrl: preview.previewUrl,
      bbox: footprint?.bbox ?? null,
      epsg: footprint?.epsg ?? null,
    };
    const key = footprintKey(tile);
    if (!merged.has(key)) merged.set(key, tile);
  }

  // Persisted entries win over the live copy because they can be deleted and
  // exported from disk; the live copy only fills in when persistence is missing.
  for (const tile of liveTiles.values()) {
    const key = footprintKey(tile);
    if (!merged.has(key)) merged.set(key, tile);
  }

  const all = [...merged.values()].sort((a, b) => b.at - a.at);
  const totalBytes = all.reduce((sum, tile) => sum + tile.bytes, 0);
  return { tiles: all.slice(0, max), total: all.length, totalBytes };
}

/** Drop one cached tile so it is fetched again the next time it is needed. */
export async function deleteCachedMapTile(key: string): Promise<void> {
  bitmapLru.delete(key);
  releaseTilePreview(key);
  liveTiles.delete(key);
  // A live copy of the same footprint would immediately reappear in the grid.
  const footprint = cachedTileFootprint(key);
  if (footprint) {
    for (const [liveKey, liveTile] of liveTiles) {
      if (
        liveTile.epsg === footprint.epsg
        && liveTile.bbox
        && liveTile.bbox.join(',') === footprint.bbox.join(',')
      ) {
        liveTiles.delete(liveKey);
      }
    }
  }
  const db = await openDb();
  if (!db) {
    notifyMapCacheChanged();
    return;
  }
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  notifyMapCacheChanged();
}

// ── Download activity ────────────────────────────────────────────────────────

let pendingTiles = 0;
const activityListeners = new Set<() => void>();

export function getPendingTileCount(): number {
  return pendingTiles;
}

export function subscribeTileActivity(listener: () => void): () => void {
  activityListeners.add(listener);
  return () => {
    activityListeners.delete(listener);
  };
}

/** Count `task` as an in-flight tile download until it settles. */
export function trackTileLoad<T>(task: () => Promise<T>): Promise<T> {
  pendingTiles++;
  activityListeners.forEach(l => l());
  return task().finally(() => {
    pendingTiles--;
    activityListeners.forEach(l => l());
  });
}

// ── Bitmap cache ─────────────────────────────────────────────────────────────

const bitmapLru = new Map<string, ImageBitmap>();
const inflight = new Map<string, Promise<ImageBitmap>>();
const failedUntil = new Map<string, number>();
const FAILURE_BACKOFF_MS = 30_000;

function lruGet(key: string): ImageBitmap | undefined {
  const hit = bitmapLru.get(key);
  if (hit) {
    bitmapLru.delete(key);
    bitmapLru.set(key, hit);
  }
  return hit;
}

function lruSet(key: string, bmp: ImageBitmap): void {
  bitmapLru.delete(key);
  bitmapLru.set(key, bmp);
  while (bitmapLru.size > BITMAP_LRU_MAX) {
    const oldest = bitmapLru.keys().next().value;
    if (oldest === undefined) break;
    bitmapLru.delete(oldest);
  }
}

/** Memory-only lookup so callers can skip async work on a hit. */
export function peekCachedBitmap(key: string): ImageBitmap | undefined {
  return lruGet(key);
}

/**
 * Return a decoded bitmap for `key`: memory, then IndexedDB (if fresh), then
 * `fetchBlob`. A stale persisted copy is used when the network fails.
 */
export function getCachedBitmap(
  key: string,
  fetchBlob: () => Promise<Blob>,
  opts: CacheOptions = {},
): Promise<ImageBitmap> {
  const hit = lruGet(key);
  if (hit) return Promise.resolve(hit);
  const pending = inflight.get(key);
  if (pending) return pending;
  const retryAt = failedUntil.get(key);
  if (retryAt && Date.now() < retryAt) return Promise.reject(new Error('Tile fetch recently failed'));

  const ttl = opts.ttlMs ?? DEFAULT_TTL_MS;
  const persist = opts.persist !== false;

  const task = (async () => {
    const stored = persist ? await idbGet(key) : undefined;
    if (stored?.blob && Date.now() - stored.at <= ttl) {
      try {
        return await createImageBitmap(stored.blob);
      } catch {
        /* corrupt entry — refetch */
      }
    }
    try {
      const blob = await trackTileLoad(fetchBlob);
      const bmp = await createImageBitmap(blob);
      if (persist) void idbPut({ key, at: Date.now(), blob });
      return bmp;
    } catch (err) {
      if (stored?.blob) return await createImageBitmap(stored.blob);
      throw err;
    }
  })()
    .then(bmp => {
      failedUntil.delete(key);
      lruSet(key, bmp);
      return bmp;
    }, err => {
      failedUntil.set(key, Date.now() + FAILURE_BACKOFF_MS);
      throw err;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, task);
  return task;
}

// ── Decoded <img> cache for data URLs ────────────────────────────────────────

const imageByDataUrl = new Map<string, Promise<HTMLImageElement>>();

/** Decode a data URL once; repeated calls return the same element. */
export function decodeImageCached(dataUrl: string): Promise<HTMLImageElement> {
  const hit = imageByDataUrl.get(dataUrl);
  if (hit) {
    imageByDataUrl.delete(dataUrl);
    imageByDataUrl.set(dataUrl, hit);
    return hit;
  }
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Overlay image decode failed'));
    img.src = dataUrl;
  });
  p.catch(() => imageByDataUrl.delete(dataUrl));
  imageByDataUrl.set(dataUrl, p);
  while (imageByDataUrl.size > 40) {
    const oldest = imageByDataUrl.keys().next().value;
    if (oldest === undefined) break;
    imageByDataUrl.delete(oldest);
  }
  return p;
}

// ── Tile planning ────────────────────────────────────────────────────────────

export interface PlannedTile {
  bbox: [number, number, number, number];
  sizePx: number;
}

export interface TileLoadProgress {
  bbox: [number, number, number, number];
  /** Fraction of the image body received so far (0..1). */
  fraction: number;
  status: 'queued' | 'loading' | 'ready' | 'error' | 'paused';
  /** When the tile's first attempt started; drives the live estimate. */
  startedAt: number;
}

/**
 * Fraction the overlay shows for a tile. Bytes are authoritative once they
 * flow, but the imagery proxy is often silent while USGS renders, so a slow
 * tile ramps toward 90% on elapsed time. A paused tile keeps the value frozen
 * at the moment it was stopped, which is what makes Resume continue at the
 * same badge instead of restarting at 0%.
 */
export function displayedTileFraction(tile: TileLoadProgress, now = Date.now()): number {
  if (tile.status === 'paused') return Math.min(0.99, Math.max(0, tile.fraction));
  if (tile.status === 'queued' || tile.startedAt <= 0) return 0;
  const elapsed = Math.max(0, now - tile.startedAt);
  const estimate = 0.9 * (1 - Math.exp(-elapsed / 12000));
  return Math.min(0.99, Math.max(0, tile.fraction, estimate));
}

/**
 * Reconcile live per-tile progress with a new view's tile plan.
 *
 * Panning or zooming used to wipe every tile back to 0%, so a download that
 * was 90% done looked like it restarted when the user came back to it. Tiles
 * that survive into the new plan keep their exact state object (fraction and
 * start time), and tiles that are still downloading off-plan are retained so
 * returning to them resumes where they left off.
 */
export function mergeTileLoadStates(
  planned: ReadonlyArray<{ bbox: [number, number, number, number] }>,
  previous: ReadonlyMap<string, TileLoadProgress>,
  maxRetained = 64,
): Map<string, TileLoadProgress> {
  const next = new Map<string, TileLoadProgress>();
  for (const tile of planned) {
    const key = tile.bbox.join(',');
    next.set(key, previous.get(key) ?? {
      bbox: tile.bbox,
      fraction: 0,
      status: 'queued',
      startedAt: 0,
    });
  }
  for (const [key, state] of previous) {
    if (next.has(key)) continue;
    // Completed or failed tiles are cheap to reload and would only clutter the
    // overlay; only in-progress or paused work is worth carrying.
    if (state.status !== 'loading' && state.status !== 'queued' && state.status !== 'paused') continue;
    if (next.size >= maxRetained) break;
    next.set(key, state);
  }
  return next;
}

/**
 * Bounding box of every project point, expanded by `radius` in project units.
 * Null means there are no usable points, so callers should not restrict tiles.
 */
export function pointAreaTileBounds(
  points: ReadonlyArray<{ easting: number; northing: number }>,
  radius: number,
): [number, number, number, number] | null {
  let minE = Infinity;
  let minN = Infinity;
  let maxE = -Infinity;
  let maxN = -Infinity;
  for (const point of points) {
    if (!Number.isFinite(point.easting) || !Number.isFinite(point.northing)) continue;
    if (point.easting < minE) minE = point.easting;
    if (point.easting > maxE) maxE = point.easting;
    if (point.northing < minN) minN = point.northing;
    if (point.northing > maxN) maxN = point.northing;
  }
  if (!(maxE >= minE) || !(maxN >= minN)) return null;
  const pad = Math.max(0, Number.isFinite(radius) ? radius : 0);
  return [minE - pad, minN - pad, maxE + pad, maxN + pad];
}

/**
 * Keep only tiles that intersect the point area (points plus `radius`).
 * With no points every tile is allowed, so linework-only projects still get
 * imagery instead of a blank canvas.
 */
export function filterTilesToPointArea<T extends { bbox: [number, number, number, number] }>(
  tiles: readonly T[],
  points: ReadonlyArray<{ easting: number; northing: number }>,
  radius: number,
): T[] {
  const bounds = pointAreaTileBounds(points, radius);
  if (!bounds) return [...tiles];
  const [minE, minN, maxE, maxN] = bounds;
  return tiles.filter(tile => {
    const [tileMinE, tileMinN, tileMaxE, tileMaxN] = tile.bbox;
    return tileMaxE >= minE && tileMinE <= maxE && tileMaxN >= minN && tileMinN <= maxN;
  });
}

/**
 * Cover `view` with power-of-two-sized world cells so panning reuses the same
 * tiles. Cell size keeps tile resolution at or above the screen resolution.
 */
export function planMapTiles(
  view: [number, number, number, number],
  viewPxWidth: number,
  opts: { tilePx?: number; maxTiles?: number } = {},
): PlannedTile[] {
  const tilePx = opts.tilePx ?? 1024;
  const maxTiles = opts.maxTiles ?? 36;
  const [minX, minY, maxX, maxY] = view;
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (!(spanX > 0) || !(spanY > 0) || !(viewPxWidth > 0)) return [];

  const pxPerUnit = viewPxWidth / spanX;
  let exp = Math.floor(Math.log2(tilePx / pxPerUnit));
  const cover = (e: number) => {
    const cell = Math.pow(2, e);
    const x0 = Math.floor(minX / cell);
    const x1 = Math.floor(maxX / cell);
    const y0 = Math.floor(minY / cell);
    const y1 = Math.floor(maxY / cell);
    return { cell, x0, x1, y0, y1, count: (x1 - x0 + 1) * (y1 - y0 + 1) };
  };

  let c = cover(exp);
  while (c.count > maxTiles && exp < 60) {
    exp++;
    c = cover(exp);
  }

  const tiles: PlannedTile[] = [];
  for (let iy = c.y0; iy <= c.y1; iy++) {
    for (let ix = c.x0; ix <= c.x1; ix++) {
      tiles.push({
        bbox: [ix * c.cell, iy * c.cell, (ix + 1) * c.cell, (iy + 1) * c.cell],
        sizePx: tilePx,
      });
    }
  }
  return tiles;
}

/** Run `worker` over `items` with at most `limit` in flight. */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await worker(items[i]);
    }
  });
  await Promise.all(runners);
  return results;
}
