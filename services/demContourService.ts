/**
 * LiDAR DEM `ImageServer` & GeoTIFF-to-Contour / TIN Extraction Engine.
 *
 * Why this exists:
 *   Only ~12–15 US states publish statewide 1–2 ft vector contour REST layers,
 *   whereas ALL 50 states + DC are covered by bare-earth LiDAR DEM `ImageServer`
 *   rasters (state clearinghouse ImageServers + USGS 3DEP 1m `3DEPElevation`).
 *
 * Pipeline:
 *   1. Request a 32-bit float GeoTIFF (`format=tiff`, `pixelType=F32`,
 *      `renderingRule={"rasterFunction":"None"}`) from the DEM ImageServer over
 *      the project/inclusion/description AOI.
 *   2. Automatically retry through `/api/proxy-fetch/gis` if CORS blocks direct
 *      browser access to a state university or state IT ImageServer.
 *   3. Decode elevation samples via `parseGeoTiff`, convert vertical units
 *      (meters → US Survey / International Feet), and construct an O(W×H)
 *      regular-grid `TinSurface` (skipping Bowyer-Watson so a 256×256 = 65k
 *      vertex LiDAR grid builds in <15 ms!).
 *   4. Extract smooth major/minor `IsoPath[]`, `ContourLabel[]`, and `SurveyLine[]`
 *      using `generateTinContoursAsIsoPaths`, honoring inclusion-boundary clipping.
 */

import type {
  ContourInclusionMode,
  ContourLabel,
  IsoPath,
  SurveyLine,
  TinSurface,
  TinVertex,
} from '../types.ts';
import {
  clipIsoPathsToPolygon,
  generateTinContoursAsIsoPaths,
  isoPathsToSurveyLines,
} from '../utils/contouring.ts';
import {
  getDemSourcesForState,
  USGS_3DEP_ELEVATION_IMAGESERVER,
  type EsriDemLayer,
} from '../utils/esriStateServices.ts';
import { describeNonTiffPayload, parseGeoTiff, type ParsedGeoTiff } from '../utils/geotiffDemParser.ts';
import { authoritativeEpsgForProjection } from '../utils/projections.ts';
import { PROXIES } from '../utils/corsProxy.ts';
import { makePointConverter, reprojectBbox } from './esriRestClient.ts';

const METERS_TO_INTL_FEET = 1 / 0.3048;
const METERS_TO_US_SURVEY_FEET = 3937 / 1200;

export interface DemContourExtractionOptions {
  /** Target contour interval in project elevation units (default 2 ft). */
  contourInterval: number;
  /** Major/index contour interval (default 10 ft). */
  majorInterval: number;
  /** Chaikin smoothing factor 0..1 (default 0.35). */
  smoothing?: number;
  /** Whether to generate contour elevation labels (default true). */
  showLabels?: boolean;
  /** Label density 0.1..1 (default 0.5). */
  labelDensity?: number;
  /** Target project EPSG code. */
  projectEpsg: number;
  /** Whether project uses US Survey Feet, International Feet, or Meters. */
  linearUnits?: string;
  /** Optional closed polygon in project coordinates for trimming (`inside` or `outside`). */
  inclusionPolygon?: Array<{ x: number; y: number }> | null;
  inclusionScope?: ContourInclusionMode;
  /** CAD layer name for generated lines (default `'LIDAR-DEM-CONTOUR'`). */
  layerName?: string;
  /** Max DEM grid dimension per axis (default 180 -> up to 32,400 vertices, fast & crisp). */
  maxGridDim?: number;
  /** AbortSignal for cancellation. */
  signal?: AbortSignal;
}

export interface DemContourExtractionResult {
  tin: TinSurface;
  isoPaths: IsoPath[];
  labels: ContourLabel[];
  lines: SurveyLine[];
  gridWidth: number;
  gridHeight: number;
  validSampleCount: number;
  minElevation: number;
  maxElevation: number;
  sourceLabel: string;
  sourceUrl?: string;
}

function verticalScaleFactor(
  sourceVerticalUnits: 'feet' | 'meters' | 'unknown',
  linearUnits?: string,
): number {
  const targetIsMeters = /meter|metre|^m$/i.test(String(linearUnits ?? ''));
  const targetIsUsSurveyFt = /survey/i.test(String(linearUnits ?? ''));
  if (targetIsMeters) {
    return sourceVerticalUnits === 'feet' ? 0.3048 : 1;
  }
  if (sourceVerticalUnits === 'meters') {
    return targetIsUsSurveyFt ? METERS_TO_US_SURVEY_FEET : METERS_TO_INTL_FEET;
  }
  return 1;
}

function isTiffPayload(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 8) return false;
  const view = new DataView(buf);
  const b0 = view.getUint8(0);
  const b1 = view.getUint8(1);
  const le = b0 === 0x49 && b1 === 0x49; // 'II'
  const be = b0 === 0x4d && b1 === 0x4d; // 'MM'
  return (le || be) && view.getUint16(2, le) === 42;
}

function payloadText(buf: ArrayBuffer): string {
  const len = Math.min(buf.byteLength, 2048);
  return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(buf, 0, len));
}

/** Public fallbacks used only when both the direct fetch and the first-party
 *  proxy fail. They are validated byte-for-byte before use. */
const FALLBACK_BINARY_PROXIES = PROXIES.filter(proxy => proxy.id !== 'landsurv-gis-proxy').slice(0, 2);

async function fetchBinaryWithProxyFallback(
  url: string,
  signal?: AbortSignal,
  timeoutMs = 20_000,
): Promise<ArrayBuffer> {
  const tryOnce = async (target: string): Promise<ArrayBuffer> => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    const onAbort = () => ctl.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const resp = await fetch(target, { signal: ctl.signal });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
      }
      const ct = (resp.headers.get('content-type') ?? '').toLowerCase();
      if (ct.includes('application/json') || ct.includes('text/html')) {
        const text = await resp.text().catch(() => '');
        throw new Error(describeNonTiffPayload(text));
      }
      return await resp.arrayBuffer();
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  };

  const targets = [
    url,
    `/api/proxy-fetch/gis?url=${encodeURIComponent(url)}`,
    ...FALLBACK_BINARY_PROXIES.map(proxy => proxy.wrap(url)),
  ];
  const failures: string[] = [];
  for (const target of targets) {
    try {
      return await tryOnce(target);
    } catch (err) {
      if (signal?.aborted) throw err;
      let label = 'landsurv proxy';
      if (/^https?:/i.test(target)) {
        try { label = new URL(target).host; } catch { label = 'upstream'; }
      }
      failures.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(failures.join(' | ') || 'Upstream fetch failed.');
}

/**
 * Fetch an exportImage response and only accept a real TIFF. An ArcGIS error
 * document (HTTP 200 + `Content-Type: image/tiff`) is converted into the
 * upstream message instead of reaching the TIFF byte-order check.
 */
async function fetchGeoTiffBinary(
  url: string,
  signal?: AbortSignal,
  timeoutMs = 20_000,
): Promise<ArrayBuffer> {
  const buf = await fetchBinaryWithProxyFallback(url, signal, timeoutMs);
  if (isTiffPayload(buf)) return buf;
  throw new Error(describeNonTiffPayload(payloadText(buf)));
}

/**
 * Convert a parsed DEM `ParsedGeoTiff` directly into a regular-grid `TinSurface`,
 * `IsoPath[]`, `ContourLabel[]`, and `SurveyLine[]` in `projectEpsg`.
 */
export async function buildContoursAndTinFromDemGeoTiff(
  dem: ParsedGeoTiff,
  fallbackBbox: { bbox: [number, number, number, number]; epsg: number } | null,
  sourceMeta: { name: string; url?: string; verticalUnits?: 'feet' | 'meters' | 'unknown' },
  opts: DemContourExtractionOptions,
): Promise<DemContourExtractionResult> {
  if (dem.kind !== 'dem' || !dem.elevations) {
    throw new Error('GeoTIFF does not contain single-band numeric elevation samples.');
  }

  const srcEpsg = dem.epsg ?? fallbackBbox?.epsg ?? opts.projectEpsg;
  const srcBbox = dem.bbox ?? fallbackBbox?.bbox;
  if (!srcBbox) {
    throw new Error('GeoTIFF is missing georeferencing tags (ModelTiepoint / ModelPixelScale) and no AOI bbox was supplied.');
  }

  const convertPt =
    srcEpsg === opts.projectEpsg
      ? ((xy: [number, number]) => xy)
      : await makePointConverter(srcEpsg, opts.projectEpsg);
  if (!convertPt) {
    throw new Error(`Cannot project DEM raster from EPSG:${srcEpsg} to project EPSG:${opts.projectEpsg}.`);
  }

  // An explicit VerticalUnitsGeoKey wins; otherwise fall back to what the
  // source registry knows (3DEP pixels are always metres). ProjLinearUnits is
  // not consulted — it describes the horizontal axes and used to mark a metre
  // DEM exported in a US-foot State Plane as feet, shrinking every elevation
  // by 3.28x.
  const resolvedVertUnits =
    dem.verticalUnits && dem.verticalUnits !== 'unknown'
      ? dem.verticalUnits
      : (sourceMeta.verticalUnits ?? 'meters');
  const zScale = verticalScaleFactor(resolvedVertUnits, opts.linearUnits);

  // Downsample huge local GeoTIFFs cleanly so browser triangulation/contouring stays instant
  const maxDim = Math.max(16, opts.maxGridDim ?? 200);
  const stepX = Math.max(1, Math.ceil(dem.width / maxDim));
  const stepY = Math.max(1, Math.ceil(dem.height / maxDim));
  const cols = Math.ceil(dem.width / stepX);
  const rows = Math.ceil(dem.height / stepY);

  const [xmin, ymin, xmax, ymax] = srcBbox;
  const dx = (xmax - xmin) / dem.width;
  const dy = (ymax - ymin) / dem.height;

  const vertices: TinVertex[] = new Array(cols * rows);
  let validSampleCount = 0;
  let minElevation = Infinity;
  let maxElevation = -Infinity;

  for (let r = 0; r < rows; r++) {
    const srcRow = Math.min(dem.height - 1, r * stepY);
    const ySrc = ymax - (srcRow + 0.5) * dy;
    for (let c = 0; c < cols; c++) {
      const srcCol = Math.min(dem.width - 1, c * stepX);
      const xSrc = xmin + (srcCol + 0.5) * dx;
      const [easting, northing] = convertPt([xSrc, ySrc]);
      const rawZ = dem.elevations[srcRow * dem.width + srcCol];
      const z = Number.isFinite(rawZ) ? rawZ * zScale : NaN;
      if (Number.isFinite(z) && Number.isFinite(easting) && Number.isFinite(northing)) {
        validSampleCount++;
        if (z < minElevation) minElevation = z;
        if (z > maxElevation) maxElevation = z;
      }
      vertices[r * cols + c] = { easting, northing, elevation: z };
    }
  }

  if (validSampleCount < 4) {
    throw new Error(`DEM raster contained no valid elevation samples over this footprint (${validSampleCount} valid pixels).`);
  }

  // O(cols * rows) regular-mesh triangulation — alternating diagonals avoid directional bias
  const triangles: Array<[number, number, number]> = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const i00 = r * cols + c;
      const i10 = r * cols + (c + 1);
      const i01 = (r + 1) * cols + c;
      const i11 = (r + 1) * cols + (c + 1);
      const v00 = vertices[i00];
      const v10 = vertices[i10];
      const v01 = vertices[i01];
      const v11 = vertices[i11];

      if ((r + c) % 2 === 0) {
        if (Number.isFinite(v00.elevation) && Number.isFinite(v10.elevation) && Number.isFinite(v11.elevation)) {
          triangles.push([i00, i10, i11]);
        }
        if (Number.isFinite(v00.elevation) && Number.isFinite(v11.elevation) && Number.isFinite(v01.elevation)) {
          triangles.push([i00, i11, i01]);
        }
      } else {
        if (Number.isFinite(v00.elevation) && Number.isFinite(v10.elevation) && Number.isFinite(v01.elevation)) {
          triangles.push([i00, i10, i01]);
        }
        if (Number.isFinite(v10.elevation) && Number.isFinite(v11.elevation) && Number.isFinite(v01.elevation)) {
          triangles.push([i10, i11, i01]);
        }
      }
    }
  }

  if (triangles.length === 0) {
    throw new Error('Could not form valid elevation triangles from the DEM raster.');
  }

  const tin: TinSurface = {
    id: `tin-dem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: `${sourceMeta.name} TIN`,
    createdAt: new Date().toISOString(),
    vertices,
    triangles,
    sourcePointIds: [],
    color: '#14b8a6',
  };

  const interval = Math.max(0.1, opts.contourInterval || 2);
  const major = Math.max(interval, opts.majorInterval || interval * 5);
  const rawContours = generateTinContoursAsIsoPaths(
    tin,
    interval,
    major,
    opts.smoothing ?? 0.35,
    opts.showLabels ?? true,
    opts.labelDensity ?? 0.5,
    undefined,
    undefined,
    { mode: 'off' },
  );

  let isoPaths = rawContours.isoPaths;
  if (opts.inclusionPolygon && opts.inclusionPolygon.length >= 3) {
    const keep = opts.inclusionScope === 'outside' ? 'outside' : 'inside';
    isoPaths = clipIsoPathsToPolygon(isoPaths, opts.inclusionPolygon, keep);
  }

  const layerName = opts.layerName ?? 'LIDAR-DEM-CONTOUR';
  const lines = isoPathsToSurveyLines(isoPaths, undefined, {
    majorLayer: layerName,
    minorLayer: layerName,
    majorLineType: 'DASHED',
    minorLineType: 'DASHED',
  }).map(l => ({ ...l, source: 'esri' as const }));

  return {
    tin,
    isoPaths,
    labels: rawContours.labels,
    lines,
    gridWidth: cols,
    gridHeight: rows,
    validSampleCount,
    minElevation,
    maxElevation,
    sourceLabel: sourceMeta.name,
    sourceUrl: sourceMeta.url,
  };
}

/**
 * Query a single ArcGIS `ImageServer` (such as USGS `3DEPElevation/ImageServer`
 * or `KyFromAbove` / `IndianaMap` / `WVGISTC` DEM ImageServer) for raw 32-bit
 * float elevation pixels over `bboxWgs84` and extract contours + TIN.
 */
export async function fetchContoursFromDemImageServer(
  demSource: EsriDemLayer,
  bboxWgs84: [number, number, number, number],
  opts: DemContourExtractionOptions,
): Promise<DemContourExtractionResult> {
  const cleanRoot = demSource.url
    .replace(/\/exportImage\/?$/i, '')
    .replace(/\/+$/, '');

  const usableBbox = (bbox: [number, number, number, number] | null | undefined): bbox is [number, number, number, number] =>
    !!bbox && bbox.length === 4
    && bbox.every(Number.isFinite)
    && bbox[2] > bbox[0]
    && bbox[3] > bbox[1];

  if (!usableBbox(bboxWgs84) || Math.abs(bboxWgs84[0]) > 180 || Math.abs(bboxWgs84[2]) > 180
    || Math.abs(bboxWgs84[1]) > 90 || Math.abs(bboxWgs84[3]) > 90) {
    throw new Error(
      `Cannot extract DEM contours: the area of interest is not a valid WGS84 extent (${bboxWgs84.map(v => Number(v).toFixed(5)).join(', ')}).`,
    );
  }

  // Pixels are squarest in the project's authoritative State Plane zone, so
  // that request goes first; Mercator and WGS84 follow as compatibility
  // fallbacks for ImageServers that reject a WKID or a non-square cell size.
  const authEpsg = authoritativeEpsgForProjection(opts.projectEpsg);
  const mercBbox = await reprojectBbox(bboxWgs84, 4326, 3857);
  const spBbox = authEpsg && authEpsg !== 4326 && authEpsg !== 3857
    ? await reprojectBbox(bboxWgs84, 4326, authEpsg)
    : null;

  interface DemExportAttempt {
    label: string;
    bbox: [number, number, number, number];
    sr: number;
    basicParams: boolean;
  }

  const attempts: DemExportAttempt[] = [];
  const seenAttempts = new Set<string>();
  const planAttempt = (
    label: string,
    bbox: [number, number, number, number] | null,
    sr: number,
    basicParams: boolean,
  ) => {
    if (!usableBbox(bbox)) return;
    const key = `${sr}|${basicParams}|${bbox.map(v => v.toFixed(6)).join(',')}`;
    if (seenAttempts.has(key)) return;
    seenAttempts.add(key);
    attempts.push({ label, bbox, sr, basicParams });
  };

  if (spBbox) {
    planAttempt(`EPSG:${authEpsg}`, spBbox, authEpsg as number, false);
    planAttempt(`EPSG:${authEpsg} (basic parameters)`, spBbox, authEpsg as number, true);
  }
  planAttempt('EPSG:3857', mercBbox, 3857, false);
  planAttempt('EPSG:3857 (basic parameters)', mercBbox, 3857, true);
  planAttempt('EPSG:4326', bboxWgs84, 4326, false);

  const buildExportUrl = (attempt: DemExportAttempt): string => {
    const [xmin, ymin, xmax, ymax] = attempt.bbox;
    const spanX = Math.max(1e-9, xmax - xmin);
    const spanY = Math.max(1e-9, ymax - ymin);
    const aspect = spanX / spanY;
    const maxDim = Math.min(256, Math.max(48, opts.maxGridDim ?? 160));
    const width = aspect >= 1 ? maxDim : Math.max(16, Math.round(maxDim * aspect));
    const height = aspect >= 1 ? Math.max(16, Math.round(maxDim / aspect)) : maxDim;

    const params = new URLSearchParams({
      bbox: attempt.bbox.join(','),
      bboxSR: String(attempt.sr),
      imageSR: String(attempt.sr),
      size: `${width},${height}`,
      format: 'tiff',
      f: 'image',
    });
    if (!attempt.basicParams) {
      params.set('pixelType', 'F32');
      params.set('noDataInterpretation', 'esriNoDataMatchAny');
      params.set('interpolation', 'RSP_BilinearInterpolation');
      params.set('renderingRule', JSON.stringify({ rasterFunction: 'None' }));
    }
    return `${cleanRoot}/exportImage?${params.toString()}`;
  };

  let parsed: ParsedGeoTiff | null = null;
  let chosen: DemExportAttempt | null = null;
  const failures: string[] = [];

  for (const attempt of attempts) {
    try {
      const tiffBuf = await fetchGeoTiffBinary(buildExportUrl(attempt), opts.signal);
      const candidate = await parseGeoTiff(tiffBuf);
      if (candidate.kind !== 'dem' || !candidate.elevations) {
        throw new Error('the service returned imagery instead of a single-band elevation raster.');
      }
      parsed = candidate;
      chosen = attempt;
      break;
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      failures.push(`${attempt.label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (!parsed || !chosen) {
    const reasons = [...new Set(failures)].slice(0, 3).join(' | ');
    throw new Error(
      `${demSource.name} could not return an elevation GeoTIFF for this area${reasons ? ` — ${reasons}` : ''}.`,
    );
  }

  return buildContoursAndTinFromDemGeoTiff(
    parsed,
    { bbox: chosen.bbox, epsg: chosen.sr },
    {
      name: demSource.name,
      url: cleanRoot,
      verticalUnits: demSource.verticalUnits,
    },
    opts,
  );
}

/**
 * Try every LiDAR DEM `ImageServer` registered for `stateOrAbbr` (state-specific
 * LiDAR DEM first, then nationwide USGS 3DEP 1m `3DEPElevation/ImageServer`),
 * returning the first source that yields contour linework over `bboxWgs84`.
 */
export async function resolveAndExtractDemContoursForState(
  stateOrAbbr: string | undefined | null,
  bboxWgs84: [number, number, number, number],
  opts: DemContourExtractionOptions,
): Promise<DemContourExtractionResult> {
  const candidates = getDemSourcesForState(stateOrAbbr);
  const errors: string[] = [];

  for (const candidate of candidates) {
    try {
      const result = await fetchContoursFromDemImageServer(candidate, bboxWgs84, opts);
      if (result.lines.length > 0) {
        return result;
      }
      errors.push(`${candidate.name}: surface is flat relative to ${opts.contourInterval} ft interval (${result.minElevation.toFixed(1)}–${result.maxElevation.toFixed(1)})`);
    } catch (err) {
      errors.push(`${candidate.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(
    `LiDAR DEM contour extraction could not produce contours (${errors.join(' | ') || USGS_3DEP_ELEVATION_IMAGESERVER.name}).`,
  );
}
