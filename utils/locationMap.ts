/**
 * Location map helpers — the small "where is this site" map that lives in the
 * upper-right corner of a sheet titleblock.
 *
 * Everything here is paper-space geometry plus a tiny basemap loader, so the
 * live sheet and PDF export share the same box, extent, parcel overlay, and
 * markup.  Map images are cached per project session; the parcel itself is
 * always vector linework so it stays crisp at any plot scale.
 */

import proj4 from 'proj4';
import type { SurveyLine } from '../types.ts';
import { getStaticMap } from '../services/staticMapsService.ts';
import { initProjections, projectionProj4Key } from './projections.ts';

export type LocationMapSource = 'naip' | 'satellite' | 'roadmap';

export interface SheetLocationMapSettings {
  /** Per-sheet on/off switch. */
  enabled: boolean;
  /** Square map size on paper, in inches. */
  sizeIn: number;
  /** Engineer scale across the square: feet represented by one paper inch. */
  scaleFt: number;
  /** Panned map center in project coordinates; null follows the sheet viewport. */
  centerE: number | null;
  centerN: number | null;
  source: LocationMapSource;
  opacity: number;
  showParcel: boolean;
  /** Center-crop the raster into a square instead of stretching it. */
  squareCrop: boolean;
  /** Show the AI-drafted artwork instead of the photographic map. */
  useAiArtwork: boolean;
  /** Extra direction for the AI drafter (optional). */
  aiPrompt: string;
}

export const DEFAULT_LOCATION_MAP: SheetLocationMapSettings = {
  enabled: true,
  sizeIn: 2,
  scaleFt: 600,
  centerE: null,
  centerN: null,
  source: 'naip',
  opacity: 1,
  showParcel: true,
  squareCrop: true,
  useAiArtwork: false,
  aiPrompt: '',
};

export const LOCATION_MAP_SCALES = [100, 200, 300, 400, 600, 800, 1200, 1600, 2400] as const;

export interface PaperBoxInches {
  xIn: number;
  yIn: number;
  wIn: number;
  hIn: number;
}

export interface LocationMapExtent {
  minE: number;
  minN: number;
  maxE: number;
  maxN: number;
}

export interface LocationMapSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface LocationMapParcel {
  segments: LocationMapSegment[];
  /** Centroid of the parcel linework, in project coordinates. */
  label: { x: number; y: number } | null;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

/** Rect element id the titleblock uses to reserve the location map's paper slot. */
export const LOCATION_MAP_SLOT_ID = 'location-map-slot';

const METERS_PER_FOOT = 0.3048;
const METERS_PER_DEGREE_LAT = 111_320;

/** Titleblock box origin in paper inches (same origin as SheetView). */
export function titleblockBoxOnSheet(
  sheetWIn: number,
  sheetHIn: number,
  tbWidthIn: number,
  tbHeightIn: number,
): PaperBoxInches {
  const xIn = Math.max(0, sheetWIn - tbWidthIn - 0.5);
  // Tall titleblocks run down the right edge; short ones sit in the corner.
  const yIn = tbHeightIn > 5 ? 0.5 : Math.max(0, sheetHIn - tbHeightIn - 0.5);
  return { xIn, yIn, wIn: tbWidthIn, hIn: tbHeightIn };
}

/**
 * Place the square map just inside the titleblock's upper-right corner. When
 * the titleblock already has artwork there (the default seal box does), move
 * the map to a dedicated slot immediately left of the titleblock instead of
 * stacking it on top. Both placements keep the map locked to paper space.
 */
export function resolveLocationMapBox(
  sheetWIn: number,
  sheetHIn: number,
  tbWidthIn: number,
  tbHeightIn: number,
  sizeIn: number,
  avoidBoxes: PaperBoxInches[] = [],
): PaperBoxInches {
  const tb = titleblockBoxOnSheet(sheetWIn, sheetHIn, tbWidthIn, tbHeightIn);
  const inset = 0.12;
  const wIn = clamp(sizeIn, 0.8, Math.max(0.8, tb.wIn - inset * 2));
  const hIn = wIn;
  // The square is meant to sit in the titleblock's upper-right corner. A short
  // corner titleblock (1.75") cannot hold the default 2" square, and the old
  // preferred box hung it below the titleblock's bottom edge. Shrink the
  // preferred slot to the titleblock; if artwork still blocks it, the adjacent
  // slot below gets the full requested size.
  const preferredSize = Math.max(
    0.8,
    Math.min(sizeIn, tb.wIn - inset * 2, tb.hIn - inset * 2),
  );
  const preferred: PaperBoxInches = {
    xIn: tb.xIn + tb.wIn - preferredSize - inset,
    yIn: tb.yIn + inset,
    wIn: preferredSize,
    hIn: preferredSize,
  };

  const overlaps = avoidBoxes.some(box =>
    box.wIn > 0 && box.hIn > 0 &&
    preferred.xIn < box.xIn + box.wIn &&
    preferred.xIn + preferred.wIn > box.xIn &&
    preferred.yIn < box.yIn + box.hIn &&
    preferred.yIn + preferred.hIn > box.yIn,
  );
  if (!overlaps) return preferred;

  // Dedicated slot: aligned with the titleblock top, immediately to its left.
  const gap = 0.25;
  let xIn = tb.xIn - wIn - gap;
  let yIn = tb.yIn;
  if (xIn < 0.5) {
    // No room beside the titleblock (very narrow paper); use the band above it.
    xIn = Math.max(0.5, (sheetWIn - wIn) / 2);
    yIn = tb.yIn + tb.hIn + gap;
  }
  return {
    xIn: clamp(xIn, 0.5, Math.max(0.5, sheetWIn - wIn - 0.5)),
    yIn: clamp(yIn, 0.5, Math.max(0.5, sheetHIn - hIn - 0.5)),
    wIn,
    hIn,
  };
}

interface TitleblockSlotSource {
  widthIn: number;
  heightIn: number;
  elements: ReadonlyArray<{
    id: string;
    type: string;
    x: number;
    y: number;
    w?: number;
    h?: number;
  }>;
}

/**
 * The titleblock's reserved location-map slot, in sheet paper inches. Layouts
 * without a slot (older or custom titleblocks) fall back to the corner logic.
 */
export function findLocationMapSlot(
  layout: TitleblockSlotSource,
  sheetWIn: number,
  sheetHIn: number,
): PaperBoxInches | null {
  const element = layout.elements.find(
    el => el.id === LOCATION_MAP_SLOT_ID && el.type === 'rect' &&
      typeof el.w === 'number' && typeof el.h === 'number' && el.w > 0 && el.h > 0,
  );
  if (!element || element.w == null || element.h == null) return null;
  const tb = titleblockBoxOnSheet(sheetWIn, sheetHIn, layout.widthIn, layout.heightIn);
  return {
    xIn: tb.xIn + element.x,
    yIn: tb.yIn + element.y,
    wIn: element.w,
    hIn: element.h,
  };
}

/** Center the requested-sized square inside its reserved titleblock slot. */
export function fitLocationMapInSlot(
  slot: PaperBoxInches,
  sizeIn: number,
  inset = 0.08,
): PaperBoxInches {
  const maxSize = Math.max(0.5, Math.min(slot.wIn, slot.hIn) - inset * 2);
  const side = clamp(sizeIn, 0.8, maxSize);
  return {
    xIn: slot.xIn + (slot.wIn - side) / 2,
    yIn: slot.yIn + (slot.hIn - side) / 2,
    wIn: side,
    hIn: side,
  };
}

/** True when the CRS stores lng/lat (degrees) rather than projected units. */
export function isGeographicCrs(epsg?: number | null): boolean {
  if (typeof epsg !== 'number' || epsg <= 0) return false;
  if (epsg === 4326) return true;
  try {
    // Bundled worldwide definitions are registered lazily.
    initProjections();
    const definition = proj4.defs(projectionProj4Key(epsg)) as unknown;
    if (!definition || typeof definition === 'string') return false;
    return (definition as { projName?: string }).projName === 'longlat';
  } catch {
    return false;
  }
}

/**
 * Paper square → project-coordinate extent.
 *
 * Projected CRSs measure the paper window in feet. Geographic projects store
 * lng/lat instead, so the same ground window is converted to degrees —
 * without this, a 2" × 600' map asked for a ±600° window and the imagery
 * service returned the whole world.
 */
export function locationMapExtent(
  centerE: number,
  centerN: number,
  sizeIn: number,
  scaleFt: number,
  epsg?: number,
): LocationMapExtent {
  const spanFt = Math.max(0.5, sizeIn) * Math.max(1, scaleFt);
  if (isGeographicCrs(epsg)) {
    const lat = clamp(centerN, -85, 85);
    const spanN = (spanFt * METERS_PER_FOOT) / METERS_PER_DEGREE_LAT;
    const spanE = spanN / Math.max(0.05, Math.cos((lat * Math.PI) / 180));
    return {
      minE: centerE - spanE / 2,
      maxE: centerE + spanE / 2,
      minN: centerN - spanN / 2,
      maxN: centerN + spanN / 2,
    };
  }
  const half = spanFt / 2;
  return {
    minE: centerE - half,
    maxE: centerE + half,
    minN: centerN - half,
    maxN: centerN + half,
  };
}

/** Project coordinates → pixels inside the map square. */
export function worldToLocationMapPx(
  x: number,
  y: number,
  extent: LocationMapExtent,
  widthPx: number,
  heightPx: number,
): { x: number; y: number } {
  const w = Math.max(1e-9, extent.maxE - extent.minE);
  const h = Math.max(1e-9, extent.maxN - extent.minN);
  return {
    x: ((x - extent.minE) / w) * widthPx,
    y: ((extent.maxN - y) / h) * heightPx,
  };
}

function isParcelLine(line: SurveyLine): boolean {
  return line.type === 'parcel' || /PARCEL|TAX.?LOT|CADASTRE/i.test(line.layer ?? '');
}

function segmentIntersectsExtent(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  extent: LocationMapExtent,
): boolean {
  // Quick bbox overlap; the SVG clip path trims anything outside the square.
  return !(
    Math.max(x1, x2) < extent.minE ||
    Math.min(x1, x2) > extent.maxE ||
    Math.max(y1, y2) < extent.minN ||
    Math.min(y1, y2) > extent.maxN
  );
}

/**
 * Collect the property boundary that falls inside the map window. The parcel
 * label is placed at the center of the boundary's bounds so it reads inside the
 * lot even when the property is only partially in view.
 */
export function collectLocationMapParcel(
  lines: SurveyLine[],
  extent: LocationMapExtent,
  maxSegments = 1200,
): LocationMapParcel | null {
  const segments: LocationMapSegment[] = [];
  let minE = Infinity;
  let minN = Infinity;
  let maxE = -Infinity;
  let maxN = -Infinity;

  for (const line of lines) {
    if (line.hidden || !isParcelLine(line)) continue;
    const a = line.fromPt;
    const b = line.toPt;
    if (!a || !b) continue;
    if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(b.x) || !Number.isFinite(b.y)) {
      continue;
    }
    if (!segmentIntersectsExtent(a.x, a.y, b.x, b.y, extent)) continue;
    segments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    minE = Math.min(minE, a.x, b.x);
    minN = Math.min(minN, a.y, b.y);
    maxE = Math.max(maxE, a.x, b.x);
    maxN = Math.max(maxN, a.y, b.y);
    if (segments.length >= maxSegments) break;
  }

  if (segments.length === 0) return null;
  return {
    segments,
    label: { x: (minE + maxE) / 2, y: (minN + maxN) / 2 },
  };
}

// ── Basemap loading ──────────────────────────────────────────────────────────

const LOCATION_MAP_IMAGE_CACHE = new Map<string, string>();
/** Actual ground window each cached raster covers (the service may not honor the request exactly). */
const LOCATION_MAP_EXTENT_CACHE = new Map<string, LocationMapExtent>();
const LOCATION_MAP_IMAGE_CACHE_MAX = 24;

function cacheGet(key: string): string | undefined {
  return LOCATION_MAP_IMAGE_CACHE.get(key);
}

function cacheSet(key: string, dataUrl: string, extent: LocationMapExtent): void {
  LOCATION_MAP_IMAGE_CACHE.set(key, dataUrl);
  LOCATION_MAP_EXTENT_CACHE.set(key, extent);
  while (LOCATION_MAP_IMAGE_CACHE.size > LOCATION_MAP_IMAGE_CACHE_MAX) {
    const oldest = LOCATION_MAP_IMAGE_CACHE.keys().next().value;
    if (oldest === undefined) break;
    LOCATION_MAP_IMAGE_CACHE.delete(oldest);
    LOCATION_MAP_EXTENT_CACHE.delete(oldest);
  }
}

/** Decimal places that keep nearby cache keys distinct for feet vs. degrees. */
function extentKeyPrecision(span: number): number {
  if (span < 0.01) return 7;
  if (span < 1) return 5;
  if (span < 100) return 2;
  return 0;
}

export function locationMapImageKey(
  sheetId: string,
  source: LocationMapSource,
  extent: LocationMapExtent,
): string {
  const spanE = Math.abs(extent.maxE - extent.minE);
  const spanN = Math.abs(extent.maxN - extent.minN);
  const decimals = Math.max(extentKeyPrecision(spanE), extentKeyPrecision(spanN));
  const scale = 10 ** decimals;
  const q = (value: number): number => Math.round(value * scale) / scale;
  return [
    sheetId,
    source,
    q(extent.minE),
    q(extent.minN),
    q(extent.maxE),
    q(extent.maxN),
  ].join('|');
}

/** Web-Mercator zoom that fits the extent across `pixelWidth` pixels. */
export function locationMapZoom(
  extent: LocationMapExtent,
  latitude: number,
  pixelWidth = 640,
  epsg?: number,
): number {
  // A projected extent is in feet; a geographic one is already in degrees.
  const spanM = isGeographicCrs(epsg)
    ? (Math.abs(extent.maxN - extent.minN) * METERS_PER_DEGREE_LAT)
    : (Math.max(1, extent.maxE - extent.minE) * 0.3048);
  const metersPerPixel = spanM / Math.max(1, pixelWidth);
  const latRad = (clamp(latitude, -85, 85) * Math.PI) / 180;
  const groundResolution = 156543.03392 * Math.cos(latRad);
  const zoom = Math.log2(groundResolution / Math.max(1e-6, metersPerPixel));
  return clamp(Math.round(zoom * 100) / 100, 10, 21);
}

function latToWorldY(latDeg: number): number {
  const lat = clamp(latDeg, -85.05112878, 85.05112878);
  const sinLat = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);
}

function worldYToLat(worldY: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - 2 * worldY))) * 180) / Math.PI;
}

/**
 * Ground window a center/zoom static image actually covers. Google renders a
 * 640-pixel-wide map at the (rounded) zoom, which rarely matches the requested
 * engineer-scale extent exactly; projecting the real image window into the
 * project CRS keeps the parcel overlay registered to the imagery.
 */
export function staticMapExtentFromCenterZoom(
  center: { lat: number; lng: number },
  zoom: number,
  widthPx = 640,
  heightPx = 640,
  epsg?: number,
): LocationMapExtent | null {
  const scale = 256 * Math.pow(2, zoom);
  if (!Number.isFinite(scale) || scale <= 0) return null;
  const cx = ((center.lng + 180) / 360) * scale;
  const cy = latToWorldY(center.lat) * scale;
  const halfW = Math.max(1, widthPx) / 2;
  const halfH = Math.max(1, heightPx) / 2;
  const west = ((cx - halfW) / scale) * 360 - 180;
  const east = ((cx + halfW) / scale) * 360 - 180;
  const north = worldYToLat((cy - halfH) / scale);
  const south = worldYToLat((cy + halfH) / scale);
  if (![west, east, south, north].every(Number.isFinite)) return null;

  if (isGeographicCrs(epsg)) {
    return { minE: west, minN: south, maxE: east, maxN: north };
  }

  try {
    // The sheet can render before the root projection hook has registered the
    // bundled State Plane definitions; registration is idempotent.
    initProjections();
    const corners = [
      [west, south],
      [east, south],
      [east, north],
      [west, north],
    ].map(([lng, lat]) => proj4('EPSG:4326', projectionProj4Key(epsg), [lng, lat]) as [number, number]);
    if (corners.some(([e, n]) => !Number.isFinite(e) || !Number.isFinite(n))) return null;
    return {
      minE: Math.min(...corners.map(([e]) => e)),
      minN: Math.min(...corners.map(([, n]) => n)),
      maxE: Math.max(...corners.map(([e]) => e)),
      maxN: Math.max(...corners.map(([, n]) => n)),
    };
  } catch {
    return null;
  }
}

export interface LoadLocationMapOptions {
  sheetId: string;
  source: LocationMapSource;
  extent: LocationMapExtent;
  /** Project EPSG for CRS-native NAIP requests. */
  epsg?: number;
  /** WGS84 center, required for Google roadmap/satellite tiles. */
  centerLatLng?: { lat: number; lng: number } | null;
  /** Optional user Gemini key (the static-map service can use it for Maps). */
  apiKey?: string;
}

/**
 * A sane imagery window is within a small factor of the requested one. A
 * service that clamps an out-of-range bbox can answer with its full extent
 * (a continent/world image); plotting that makes the sheet look like it is
 * zoomed all the way out, so treat it as a failed request instead.
 */
export function isPlausibleImageExtent(
  actual: LocationMapExtent,
  requested: LocationMapExtent,
  maxRatio = 8,
): boolean {
  const span = (extent: LocationMapExtent, axis: 'E' | 'N'): number =>
    axis === 'E'
      ? Math.abs(extent.maxE - extent.minE)
      : Math.abs(extent.maxN - extent.minN);
  const ratios: number[] = [];
  for (const axis of ['E', 'N'] as const) {
    const a = span(actual, axis);
    const r = span(requested, axis);
    if (!Number.isFinite(a) || !Number.isFinite(r) || a <= 0 || r <= 0) return false;
    ratios.push(a / r, r / a);
  }
  return Math.max(...ratios) <= maxRatio;
}

/**
 * Fetch the raster for a map window. NAIP is requested in project coordinates
 * when an EPSG is known, so the parcel overlay aligns exactly. If that source
 * is down, fall back to the WGS84 center when one is available; Google tile
 * failures likewise fall back to key-free NAIP so a map is always attempted.
 */
export async function loadLocationMapImage(
  opts: LoadLocationMapOptions,
): Promise<string | null> {
  const key = locationMapImageKey(opts.sheetId, opts.source, opts.extent);
  const cached = cacheGet(key);
  if (cached) return cached;

  const keys = opts.apiKey ? { geminiKey: opts.apiKey } : {};
  const googleZoom = opts.centerLatLng
    ? locationMapZoom(opts.extent, opts.centerLatLng.lat, 640, opts.epsg)
    : undefined;

  /** The NAIP service echoes the exact window it exported; prefer it over the request. */
  const naipExtent = (result: { extent?: [number, number, number, number] }): LocationMapExtent => {
    const e = result.extent;
    if (!e || e.length !== 4 || !e.every(Number.isFinite)) return opts.extent;
    return { minE: e[0], minN: e[1], maxE: e[2], maxN: e[3] };
  };

  const fetchNaip = async () => getStaticMap(
    {
      lat: opts.centerLatLng?.lat ?? 0,
      lng: opts.centerLatLng?.lng ?? 0,
      // Without a project SR the proxy falls back to center/zoom. Use the zoom
      // that matches the map's engineer scale instead of the proxy's default.
      zoom: googleZoom,
      maptype: 'naip',
      width: 640,
      height: 640,
      projectedBbox: [opts.extent.minE, opts.extent.minN, opts.extent.maxE, opts.extent.maxN],
      sr: opts.epsg,
    },
    keys,
  );
  const fetchGoogle = async (maptype: 'satellite' | 'roadmap' | 'terrain' | 'hybrid') => {
    if (!opts.centerLatLng || googleZoom == null) return null;
    return getStaticMap(
      {
        lat: opts.centerLatLng.lat,
        lng: opts.centerLatLng.lng,
        zoom: googleZoom,
        maptype,
        width: 640,
        height: 640,
      },
      keys,
    );
  };
  const googleExtent = (): LocationMapExtent => {
    if (!opts.centerLatLng || googleZoom == null || !opts.epsg) return opts.extent;
    return staticMapExtentFromCenterZoom(opts.centerLatLng, googleZoom, 640, 640, opts.epsg) ?? opts.extent;
  };

  if (opts.source === 'naip' && opts.epsg) {
    try {
      const result = await fetchNaip();
      const actual = naipExtent(result);
      if (!isPlausibleImageExtent(actual, opts.extent)) {
        throw new Error('NAIP returned an out-of-scale image');
      }
      cacheSet(key, result.dataUrl, actual);
      return result.dataUrl;
    } catch {
      // A projected NAIP outage should not blank the sheet; try the WGS84
      // satellite source below before giving up.
    }
  }

  if (opts.centerLatLng) {
    try {
      const source = opts.source === 'naip' ? 'satellite' : opts.source;
      const result = await fetchGoogle(source);
      if (result) {
        cacheSet(key, result.dataUrl, googleExtent());
        return result.dataUrl;
      }
    } catch {
      // Fall through to NAIP below when a Google tile request fails.
    }
  }

  if (opts.epsg && opts.source !== 'naip') {
    try {
      const result = await fetchNaip();
      const actual = naipExtent(result);
      if (!isPlausibleImageExtent(actual, opts.extent)) return null;
      cacheSet(key, result.dataUrl, actual);
      return result.dataUrl;
    } catch {
      return null;
    }
  }

  return null;
}

/** Synchronous cache peek for PDF export after a prefetch. */
export function peekLocationMapImage(key: string): string | undefined {
  return cacheGet(key);
}

/** Ground window of the cached raster, when it differs from the request. */
export function peekLocationMapExtent(key: string): LocationMapExtent | undefined {
  return LOCATION_MAP_EXTENT_CACHE.get(key);
}

export function clearLocationMapImageCache(): void {
  LOCATION_MAP_IMAGE_CACHE.clear();
  LOCATION_MAP_EXTENT_CACHE.clear();
}

// ── SVG markup (shared by the live sheet and PDF export) ─────────────────────

export interface LocationMapSvgOptions {
  widthPx: number;
  heightPx: number;
  extent: LocationMapExtent;
  parcel: LocationMapParcel | null;
  imageUrl: string | null;
  opacity: number;
  showParcel: boolean;
  squareCrop: boolean;
  borderColor?: string;
  /** Text shown before imagery arrives or when it cannot be loaded. */
  emptyLabel?: string;
}

const escapeSvgText = (value: string): string =>
  value.replace(/[<>&"']/g, character => (
    { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' } as Record<string, string>
  )[character]);

/**
 * Inner SVG for a location map square. The caller positions it; this returns a
 * clipped image plus the parcel boundary and its "Parcel" callout.
 */
export function buildLocationMapSvgMarkup(opts: LocationMapSvgOptions): string {
  const w = Math.max(1, opts.widthPx);
  const h = Math.max(1, opts.heightPx);
  const clipId = `locmap-${Math.round(w)}-${Math.round(h)}`;
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `<defs><clipPath id="${clipId}"><rect x="0" y="0" width="${w}" height="${h}" /></clipPath></defs>`,
    `<rect x="0" y="0" width="${w}" height="${h}" fill="#f8fafc" />`,
  ];

  if (opts.imageUrl) {
    parts.push(
      `<g clip-path="url(#${clipId})"><image href="${opts.imageUrl}" xlink:href="${opts.imageUrl}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="${opts.squareCrop ? 'xMidYMid slice' : 'none'}" opacity="${clamp(opts.opacity, 0.05, 1)}" /></g>`,
    );
  } else {
    parts.push(
      `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" dominant-baseline="middle" font-family="Arial, sans-serif" font-size="${Math.max(7, w * 0.045)}" fill="#94a3b8">${escapeSvgText(opts.emptyLabel ?? 'Location map')}</text>`,
    );
  }

  if (opts.showParcel && opts.parcel) {
    parts.push(`<g clip-path="url(#${clipId})">`);
    for (const segment of opts.parcel.segments) {
      const a = worldToLocationMapPx(segment.x1, segment.y1, opts.extent, w, h);
      const b = worldToLocationMapPx(segment.x2, segment.y2, opts.extent, w, h);
      parts.push(
        `<line x1="${a.x.toFixed(2)}" y1="${a.y.toFixed(2)}" x2="${b.x.toFixed(2)}" y2="${b.y.toFixed(2)}" stroke="#ffffff" stroke-width="3.4" stroke-opacity="0.85" />`,
        `<line x1="${a.x.toFixed(2)}" y1="${a.y.toFixed(2)}" x2="${b.x.toFixed(2)}" y2="${b.y.toFixed(2)}" stroke="#dc2626" stroke-width="1.6" />`,
      );
    }
    parts.push(`</g>`);

    if (opts.parcel.label) {
      const label = worldToLocationMapPx(opts.parcel.label.x, opts.parcel.label.y, opts.extent, w, h);
      const fontSize = Math.max(7, w * 0.045);
      const pad = Math.max(2.5, fontSize * 0.35);
      const textWidth = fontSize * 2.6;
      parts.push(
        `<g transform="translate(${label.x.toFixed(2)} ${label.y.toFixed(2)})">`,
        `<rect x="${(-textWidth / 2 - pad).toFixed(2)}" y="${(-fontSize / 2 - pad).toFixed(2)}" width="${(textWidth + pad * 2).toFixed(2)}" height="${(fontSize + pad * 2).toFixed(2)}" fill="#ffffff" fill-opacity="0.9" stroke="#dc2626" stroke-width="0.7" rx="1.5" />`,
        `<text x="0" y="0" text-anchor="middle" dominant-baseline="middle" font-family="Arial, sans-serif" font-size="${fontSize.toFixed(2)}" font-weight="700" fill="#b91c1c">${escapeSvgText('Parcel')}</text>`,
        `</g>`,
      );
    }
  }

  parts.push(
    `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" fill="none" stroke="${opts.borderColor ?? '#111827'}" stroke-width="1" />`,
    `</svg>`,
  );
  return parts.join('');
}
