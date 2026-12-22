/**
 * Project-CRS export support for cached map tiles.
 *
 * Aerial tiles are fetched in EPSG:3857 (Web Mercator) metres, but a survey
 * drawing is normally in a State Plane zone in US survey feet. Writing the
 * Mercator extent into a world file / GeoTIFF means CAD inserts the image in
 * the wrong place unless the user reprojects it, so exports are warped into
 * the project CRS first.
 */
import proj4 from 'proj4';
import {
  authoritativeEpsgForProjection,
  initProjections,
  isInternalSpcs83Id,
  projectionProj4Key,
} from './projections.ts';

export interface ExportCrs {
  /** EPSG code for GeoKeys / `.prj`; null for a private zone with no alias. */
  epsg: number | null;
  /** Stored project code (private SPCS83 ids included), used for file names. */
  code: number;
  /** proj4 registry key used for transforms (may be a private SPCS83 key). */
  proj4Key: string;
  /** True for a latitude/longitude CRS. */
  geographic: boolean;
  /** GeoTIFF ProjLinearUnitsGeoKey: 9001 m, 9002 intl ft, 9003 US survey ft. */
  linearUnit: number | null;
  /** Metres per CRS unit (1 for metres, 0.3048… for feet). */
  metersPerUnit: number;
}

export interface RasterPixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface WarpedRaster {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  bbox: [number, number, number, number];
  epsg: number | null;
  /** False when the source was already in the target CRS. */
  warped: boolean;
}

const US_SURVEY_FOOT = 0.3048006096012192;
const INTERNATIONAL_FOOT = 0.3048;

/**
 * Resolve a stored project projection to a writable EPSG code and its units.
 * Private SPCS83 ids (e.g. PA South 27049) resolve to their public alias
 * (EPSG:2272) so CAD and GIS recognise the file.
 */
export function resolveExportCrs(epsg: number | null | undefined): ExportCrs | null {
  if (typeof epsg !== 'number' || !Number.isFinite(epsg)) return null;
  initProjections();

  const key = projectionProj4Key(epsg);
  let definition: unknown;
  try {
    definition = proj4.defs(key);
  } catch {
    return null;
  }
  if (!definition) return null;

  // Only EPSG-published aliases are safe to write into a file; a private
  // SPCS83 id (27xxx) collides with real EPSG codes for other zones, so the
  // export is still warped but the CRS code is omitted instead of mislabeled.
  const authoritative = authoritativeEpsgForProjection(epsg);
  const code = authoritative ?? (isInternalSpcs83Id(epsg) ? null : epsg);

  const parsed = definition as { units?: string; to_meter?: number; projName?: string };
  const geographic = parsed.projName === 'longlat' || epsg === 4326;
  if (geographic) {
    return {
      epsg: code,
      code: epsg,
      proj4Key: key,
      geographic: true,
      linearUnit: null,
      metersPerUnit: 1,
    };
  }

  const units = parsed.units;
  const toMeter = parsed.to_meter;
  if (units === 'us-ft' || (toMeter != null && Math.abs(toMeter - US_SURVEY_FOOT) < 1e-12)) {
    return {
      epsg: code,
      code: epsg,
      proj4Key: key,
      geographic: false,
      linearUnit: 9003,
      metersPerUnit: US_SURVEY_FOOT,
    };
  }
  if (units === 'ft' || (toMeter != null && Math.abs(toMeter - INTERNATIONAL_FOOT) < 1e-9)) {
    return {
      epsg: code,
      code: epsg,
      proj4Key: key,
      geographic: false,
      linearUnit: 9002,
      metersPerUnit: INTERNATIONAL_FOOT,
    };
  }
  return {
    epsg: code,
    code: epsg,
    proj4Key: key,
    geographic: false,
    linearUnit: 9001,
    metersPerUnit: toMeter != null && Number.isFinite(toMeter) ? toMeter : 1,
  };
}

/** Linear-unit GeoKey for an EPSG code, when it is a projected CRS. */
export function linearUnitForEpsg(epsg: number): number | null {
  return resolveExportCrs(epsg)?.linearUnit ?? null;
}

const finite = ([x, y]: [number, number]): boolean => Number.isFinite(x) && Number.isFinite(y);

const distance = (a: [number, number], b: [number, number]): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1]);

const polylineLength = (points: Array<[number, number]>): number => {
  let total = 0;
  for (let index = 1; index < points.length; index++) total += distance(points[index - 1], points[index]);
  return total;
};

const GRID_STEP = 16;
const EDGE_SAMPLES = 8;
const MAX_EXPORT_SIDE = 4096;

/**
 * Warp a north-up reprojected raster so it becomes north-up in `target`.
 *
 * The source tile is a rotated quadrilateral in the target CRS. The output
 * covers that quad's envelope, samples the source through the inverse
 * projection, and leaves pixels outside the quad transparent. The projection
 * mapping is evaluated on a coarse grid and bilinearly interpolated, which
 * keeps a 1 km tile at sub-centimetre accuracy without a per-pixel proj4 call.
 */
export function warpRasterToCrs(
  source: RasterPixels,
  bbox: [number, number, number, number],
  sourceEpsg: number,
  target: ExportCrs,
): WarpedRaster | null {
  const { width: srcW, height: srcH, data } = source;
  if (!(srcW > 0) || !(srcH > 0) || data.length < srcW * srcH * 4) return null;
  const [minX, minY, maxX, maxY] = bbox;
  if (!(maxX > minX) || !(maxY > minY)) return null;

  initProjections();
  const sourceKey = projectionProj4Key(sourceEpsg);
  if (sourceKey === target.proj4Key) {
    return {
      width: srcW,
      height: srcH,
      rgba: data,
      bbox: [minX, minY, maxX, maxY],
      epsg: target.epsg,
      warped: false,
    };
  }
  if (!proj4.defs(sourceKey)) return null;

  const project = (point: [number, number]): [number, number] =>
    proj4(sourceKey, target.proj4Key, point) as [number, number];
  const unproject = (point: [number, number]): [number, number] =>
    proj4(target.proj4Key, sourceKey, point) as [number, number];

  const top: Array<[number, number]> = [];
  const bottom: Array<[number, number]> = [];
  const left: Array<[number, number]> = [];
  const right: Array<[number, number]> = [];
  for (let index = 0; index <= EDGE_SAMPLES; index++) {
    const t = index / EDGE_SAMPLES;
    top.push(project([minX + (maxX - minX) * t, maxY]));
    bottom.push(project([minX + (maxX - minX) * t, minY]));
    left.push(project([minX, minY + (maxY - minY) * t]));
    right.push(project([maxX, minY + (maxY - minY) * t]));
  }
  if (![...top, ...bottom, ...left, ...right].every(finite)) return null;

  const xs = [...top, ...bottom].map(point => point[0]);
  const ys = [...left, ...right].map(point => point[1]);
  const outMinX = Math.min(...xs);
  const outMaxX = Math.max(...xs);
  const outMinY = Math.min(...ys);
  const outMaxY = Math.max(...ys);
  const spanX = outMaxX - outMinX;
  const spanY = outMaxY - outMinY;
  if (!(spanX > 0) || !(spanY > 0)) return null;

  // Preserve the tile's ground resolution instead of its pixel count: a foot
  // CRS and a metre CRS need different pixel dimensions for the same ground.
  const pixelX = (polylineLength(top) + polylineLength(bottom)) / (2 * srcW);
  const pixelY = (polylineLength(left) + polylineLength(right)) / (2 * srcH);
  if (!(pixelX > 0) || !(pixelY > 0) || !Number.isFinite(pixelX) || !Number.isFinite(pixelY)) return null;

  let outW = Math.max(1, Math.round(spanX / pixelX));
  let outH = Math.max(1, Math.round(spanY / pixelY));
  const shrink = Math.max(outW / MAX_EXPORT_SIDE, outH / MAX_EXPORT_SIDE, 1);
  outW = Math.max(1, Math.round(outW / shrink));
  outH = Math.max(1, Math.round(outH / shrink));

  const gridCols = Math.ceil(outW / GRID_STEP) + 1;
  const gridRows = Math.ceil(outH / GRID_STEP) + 1;
  const gridU = new Float64Array(gridCols * gridRows);
  const gridV = new Float64Array(gridCols * gridRows);
  for (let row = 0; row < gridRows; row++) {
    // Deliberately extends past the raster edge so every interval is exactly
    // GRID_STEP wide; clamping the last point would distort its interpolation.
    const py = row * GRID_STEP;
    const gy = outMaxY - (py / outH) * spanY;
    for (let col = 0; col < gridCols; col++) {
      const px = col * GRID_STEP;
      const gx = outMinX + (px / outW) * spanX;
      const projected = unproject([gx, gy]);
      const index = row * gridCols + col;
      if (!finite(projected)) {
        gridU[index] = Number.NaN;
        gridV[index] = Number.NaN;
      } else {
        gridU[index] = ((projected[0] - minX) / (maxX - minX)) * srcW;
        gridV[index] = ((maxY - projected[1]) / (maxY - minY)) * srcH;
      }
    }
  }

  const out = new Uint8ClampedArray(outW * outH * 4);
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

  for (let y = 0; y < outH; y++) {
    const gy = (y + 0.5) / GRID_STEP;
    const row0 = Math.min(gridRows - 2, Math.max(0, Math.floor(gy)));
    const fy = gy - row0;
    const rowBase = row0 * gridCols;
    const rowNext = rowBase + gridCols;

    for (let x = 0; x < outW; x++) {
      const gx = (x + 0.5) / GRID_STEP;
      const col0 = Math.min(gridCols - 2, Math.max(0, Math.floor(gx)));
      const fx = gx - col0;

      const u = lerp(
        lerp(gridU[rowBase + col0], gridU[rowBase + col0 + 1], fx),
        lerp(gridU[rowNext + col0], gridU[rowNext + col0 + 1], fx),
        fy,
      );
      const v = lerp(
        lerp(gridV[rowBase + col0], gridV[rowBase + col0 + 1], fx),
        lerp(gridV[rowNext + col0], gridV[rowNext + col0 + 1], fx),
        fy,
      );
      if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
      if (u < 0 || u > srcW || v < 0 || v > srcH) continue;

      const su = u - 0.5;
      const sv = v - 0.5;
      const sx0 = Math.max(0, Math.min(srcW - 1, Math.floor(su)));
      const sy0 = Math.max(0, Math.min(srcH - 1, Math.floor(sv)));
      const sx1 = Math.min(srcW - 1, sx0 + 1);
      const sy1 = Math.min(srcH - 1, sy0 + 1);
      const tx = Math.max(0, Math.min(1, su - sx0));
      const ty = Math.max(0, Math.min(1, sv - sy0));

      const p00 = (sy0 * srcW + sx0) * 4;
      const p10 = (sy0 * srcW + sx1) * 4;
      const p01 = (sy1 * srcW + sx0) * 4;
      const p11 = (sy1 * srcW + sx1) * 4;
      const outIndex = (y * outW + x) * 4;

      for (let channel = 0; channel < 3; channel++) {
        const topValue = lerp(data[p00 + channel], data[p10 + channel], tx);
        const bottomValue = lerp(data[p01 + channel], data[p11 + channel], tx);
        out[outIndex + channel] = Math.round(lerp(topValue, bottomValue, ty));
      }
      out[outIndex + 3] = 255;
    }
  }

  return {
    width: outW,
    height: outH,
    rgba: out,
    bbox: [outMinX, outMinY, outMaxX, outMaxY],
    epsg: target.epsg,
    warped: true,
  };
}

/** Envelope of a source-CRS bbox after projection into the target CRS. */
export function projectBboxToCrs(
  bbox: [number, number, number, number],
  sourceEpsg: number,
  target: ExportCrs,
): [number, number, number, number] | null {
  initProjections();
  const sourceKey = projectionProj4Key(sourceEpsg);
  if (sourceKey === target.proj4Key) return bbox;
  if (!proj4.defs(sourceKey)) return null;
  const [minX, minY, maxX, maxY] = bbox;
  const points: Array<[number, number]> = [];
  for (let index = 0; index <= EDGE_SAMPLES; index++) {
    const t = index / EDGE_SAMPLES;
    points.push(
      proj4(sourceKey, target.proj4Key, [minX + (maxX - minX) * t, maxY]) as [number, number],
      proj4(sourceKey, target.proj4Key, [minX + (maxX - minX) * t, minY]) as [number, number],
      proj4(sourceKey, target.proj4Key, [minX, minY + (maxY - minY) * t]) as [number, number],
      proj4(sourceKey, target.proj4Key, [maxX, minY + (maxY - minY) * t]) as [number, number],
    );
  }
  if (!points.every(finite)) return null;
  const xs = points.map(point => point[0]);
  const ys = points.map(point => point[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
