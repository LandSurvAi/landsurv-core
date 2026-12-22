/**
 * Point elevation lookup from the nationwide USGS 3DEP bare-earth DEM.
 *
 * The combined grid factor needs a height. 3DEP publishes an `ImageServer`
 * identify operation that returns the pixel value at a lon/lat, in meters,
 * without downloading a raster. The value is an orthometric (NAVD88) height,
 * not an ellipsoid height — callers must label that distinction.
 *
 * Direct browser access is tried first, then the first-party GIS proxy, then
 * the remaining public proxies. 3DEP covers the United States and territories;
 * outside coverage the service answers NoData, which is reported as a failure
 * rather than a zero elevation.
 */
import { PROXIES } from '../utils/corsProxy.ts';
import { USGS_3DEP_ELEVATION_IMAGESERVER } from '../utils/esriStateServices.ts';

const METERS_TO_US_SURVEY_FEET = 3937 / 1200;
const METERS_TO_INTERNATIONAL_FEET = 1 / 0.3048;

const IDENTIFY_ENDPOINT = `${USGS_3DEP_ELEVATION_IMAGESERVER.url.replace(/\/+$/, '')}/identify`;

export interface ElevationLookupOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface ElevationLookupResult {
  latitude: number;
  longitude: number;
  /** Bare-earth elevation in meters. */
  meters: number;
  feetUS: number;
  feetInternational: number;
  /** 3DEP reports NAVD88 orthometric heights; this is not an ellipsoid height. */
  verticalDatum: string;
  sourceLabel: string;
  sourceUrl: string;
}

/** Build the identify request URL. Exported for tests and diagnostics. */
export function buildElevationIdentifyUrl(latitude: number, longitude: number): string {
  const geometry = JSON.stringify({
    x: Number(longitude.toFixed(8)),
    y: Number(latitude.toFixed(8)),
    spatialReference: { wkid: 4326 },
  });
  const params = new URLSearchParams({
    geometry,
    geometryType: 'esriGeometryPoint',
    returnCatalogItems: 'false',
    returnGeometry: 'false',
    f: 'json',
  });
  return `${IDENTIFY_ENDPOINT}?${params.toString()}`;
}

/** Extract the elevation in meters from an ImageServer identify payload. */
export function parseElevationIdentifyMeters(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const raw = (payload as { value?: unknown }).value;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /no\s*data/i.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function assertCoordinate(latitude: number, longitude: number): void {
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90) {
    throw new Error('Elevation lookup needs a valid latitude between −90 and 90.');
  }
  if (!Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    throw new Error('Elevation lookup needs a valid longitude between −180 and 180.');
  }
}

async function fetchIdentifyJson(
  url: string,
  options: ElevationLookupOptions,
): Promise<unknown> {
  const timeoutMs = options.timeoutMs ?? 12_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    const text = await response.text();
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new Error('the service did not return JSON.');
    }
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Look up the bare-earth elevation for a WGS84 coordinate from USGS 3DEP.
 * Throws with the upstream reason when the point is outside coverage or every
 * transport fails.
 */
export async function lookupElevationAt(
  latitude: number,
  longitude: number,
  options: ElevationLookupOptions = {},
): Promise<ElevationLookupResult> {
  assertCoordinate(latitude, longitude);
  const target = buildElevationIdentifyUrl(latitude, longitude);

  const proxied = PROXIES.map(proxy => ({ id: proxy.id, url: proxy.wrap(target) }));
  const candidates = [
    { id: 'USGS 3DEP (direct)', url: target },
    ...proxied.filter(proxy => proxy.id === 'landsurv-gis-proxy'),
    ...proxied.filter(proxy => proxy.id !== 'landsurv-gis-proxy'),
  ];

  const failures: string[] = [];
  for (const candidate of candidates) {
    try {
      const payload = await fetchIdentifyJson(candidate.url, options);
      const error = (payload as { error?: { message?: unknown; details?: unknown } } | null)?.error;
      if (error) {
        const message =
          typeof error.message === 'string' ? error.message : 'the service returned an error.';
        failures.push(`${candidate.id}: ${message}`);
        continue;
      }
      const meters = parseElevationIdentifyMeters(payload);
      if (meters == null) {
        // A valid response with no value means the point has no 3DEP coverage.
        failures.push(`${candidate.id}: no elevation data at this coordinate.`);
        continue;
      }
      return {
        latitude,
        longitude,
        meters,
        feetUS: meters * METERS_TO_US_SURVEY_FEET,
        feetInternational: meters * METERS_TO_INTERNATIONAL_FEET,
        verticalDatum: 'NAVD88 (orthometric)',
        sourceLabel: 'USGS 3DEP bare-earth DEM',
        sourceUrl: USGS_3DEP_ELEVATION_IMAGESERVER.url,
      };
    } catch (err) {
      if (options.signal?.aborted) throw err;
      failures.push(`${candidate.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(
    `USGS 3DEP elevation lookup failed — ${[...new Set(failures)].slice(0, 3).join(' | ')}`,
  );
}
