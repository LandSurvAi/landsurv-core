import JSZip from 'jszip';
import type { CachedMapTile } from './mapTileCache';
import { encodeGeoTiff, rgbaToRgb } from './geoTiffExport';
import { crsWktForEpsg } from './crsWkt';
import { authoritativeEpsgForProjection, isInternalSpcs83Id } from './projections';
import {
  linearUnitForEpsg,
  projectBboxToCrs,
  resolveExportCrs,
  warpRasterToCrs,
  type ExportCrs,
} from './mapTileWarp';

/**
 * Georeferenced tile export.
 *
 * A tile's image bytes alone say nothing about where they belong, so exports
 * either carry their georeferencing inside the file (GeoTIFF) or ship the
 * image with an ESRI world file, `.prj`, and a JSON sidecar (JPEG/PNG archive).
 *
 * Imagery is fetched in Web Mercator metres, but drawings are usually in a
 * State Plane zone in feet. Exports are therefore warped into the project CRS
 * before the georeferencing is written, so inserting the file into CAD at its
 * raw coordinates lands it in the right place.
 *
 * JPEG is the default raster because aerial imagery compresses well. Browsers
 * have no JPEG2000 encoder, so a `.jp2` payload cannot be produced client-side.
 */

export type MapTileExportFormat = 'jpeg' | 'png' | 'geotiff';

const MOSAIC_MAX_SIDE = 8192;
const MOSAIC_MAX_PIXELS = 24_000_000;

/**
 * WKT for a tile CRS, or null when the projection cannot be described safely.
 * `authorityEpsg` is the public EPSG alias; private SPCS83 codes generate WKT
 * without an EPSG authority rather than claiming a colliding code.
 */
export function tileCrsWkt(
  epsg: number | null,
  authorityEpsg?: number | null,
): string | null {
  if (epsg == null) return null;
  const authority = authorityEpsg === undefined
    ? authoritativeEpsgForProjection(epsg) ?? (isInternalSpcs83Id(epsg) ? null : epsg)
    : authorityEpsg;
  return crsWktForEpsg(epsg, authority);
}

const worldNumber = (value: number): string => String(Number(value.toFixed(12)));

/**
 * Six-line ESRI world file for a north-up image:
 * pixel width, rotation, rotation, pixel height (negative), X/Y of the centre
 * of the upper-left pixel.
 */
export function worldFileForTile(
  bbox: [number, number, number, number],
  widthPx: number,
  heightPx: number,
): string {
  const [minX, minY, maxX, maxY] = bbox;
  const width = Math.max(1, Math.round(widthPx));
  const height = Math.max(1, Math.round(heightPx));
  const pixelWidth = (maxX - minX) / width;
  const pixelHeight = (maxY - minY) / height;
  return [
    worldNumber(pixelWidth),
    '0',
    '0',
    worldNumber(-pixelHeight),
    worldNumber(minX + pixelWidth / 2),
    worldNumber(maxY - pixelHeight / 2),
  ].join('\n');
}

/** Stable archive base name for an exported tile. */
export function georeferencedTileBaseName(
  tile: CachedMapTile,
  crsLabel?: string,
): string {
  const provider = tile.provider.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'map';
  const [minX, minY] = tile.bbox ?? [0, 0];
  const crs = crsLabel ?? `epsg${tile.epsg ?? 'unknown'}`;
  return `${provider}-tile-${crs}-${Math.round(minX)}-${Math.round(minY)}`;
}

const exportCrsSlug = (prepared: { epsg: number | null; code: number }): string =>
  prepared.epsg != null ? `epsg${prepared.epsg}` : `spcs83-${prepared.code}`;

type GeoreferencedTile = CachedMapTile & {
  bbox: [number, number, number, number];
  epsg: number;
};

const hasFootprint = (tile: CachedMapTile): tile is GeoreferencedTile =>
  Boolean(tile.bbox && tile.epsg != null);

async function loadBitmap(url: string): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const source = await (await fetch(url)).blob();
    return await createImageBitmap(source);
  } catch (err) {
    console.warn('[MapTiles] Could not decode a cached tile', err);
    return null;
  }
}

const createCanvas = (width: number, height: number): HTMLCanvasElement | null => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

interface PreparedRaster {
  canvas: HTMLCanvasElement;
  bbox: [number, number, number, number];
  /** Safe public EPSG code for GeoKeys, or null for a private CRS. */
  epsg: number | null;
  /** Stored project code (private SPCS83 ids included) for file names/WKT. */
  code: number;
  geographic: boolean;
  linearUnit: number | null;
  warped: boolean;
}

/**
 * Decode a tile and place it in the export CRS. When warping is unavailable
 * the native raster is returned with its native CRS — never relabeled.
 */
async function prepareTileRaster(
  tile: GeoreferencedTile,
  target: ExportCrs | null,
): Promise<PreparedRaster | null> {
  const bitmap = await loadBitmap(tile.previewUrl);
  if (!bitmap) return null;
  try {
    if (!(bitmap.width > 0) || !(bitmap.height > 0)) return null;
    const native = createCanvas(bitmap.width, bitmap.height);
    if (!native) return null;
    const nativeCtx = native.getContext('2d');
    if (!nativeCtx) return null;
    nativeCtx.drawImage(bitmap, 0, 0);

    const targetCrs = target && target.epsg !== tile.epsg ? target : null;
    if (targetCrs) {
      try {
        const image = nativeCtx.getImageData(0, 0, bitmap.width, bitmap.height);
        const warped = warpRasterToCrs(image, tile.bbox, tile.epsg, targetCrs);
        if (warped) {
          const canvas = createCanvas(warped.width, warped.height);
          const ctx = canvas?.getContext('2d');
          if (canvas && ctx) {
            ctx.putImageData(new ImageData(warped.rgba, warped.width, warped.height), 0, 0);
            return {
              canvas,
              bbox: warped.bbox,
              epsg: warped.epsg,
              code: targetCrs.code,
              geographic: targetCrs.geographic,
              linearUnit: targetCrs.linearUnit,
              warped: true,
            };
          }
        }
      } catch (err) {
        // Keeping native georeferencing is better than mislabeling the file.
        console.warn('[MapTiles] Tile reprojection failed; exporting in its native CRS', err);
      }
    }

    const nativeCrs = resolveExportCrs(tile.epsg);
    return {
      canvas: native,
      bbox: tile.bbox,
      epsg: nativeCrs?.epsg ?? null,
      code: tile.epsg,
      geographic: nativeCrs?.geographic ?? tile.epsg === 4326,
      linearUnit: nativeCrs?.linearUnit ?? linearUnitForEpsg(tile.epsg),
      warped: false,
    };
  } finally {
    bitmap.close?.();
  }
}

async function encodeTileImage(
  canvas: HTMLCanvasElement,
  format: 'jpeg' | 'png',
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  let source = canvas;
  if (format === 'jpeg') {
    // JPEG has no alpha; flatten transparent WMS or warp edges onto white.
    const flattened = createCanvas(canvas.width, canvas.height);
    const ctx = flattened?.getContext('2d');
    if (!flattened || !ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, flattened.width, flattened.height);
    ctx.drawImage(canvas, 0, 0);
    source = flattened;
  }
  return new Promise<Blob | null>(resolve => {
    source.toBlob(resolve, format === 'jpeg' ? 'image/jpeg' : 'image/png', format === 'jpeg' ? 0.92 : undefined);
  });
}

/**
 * Build the JPEG/PNG archive: the image plus world file, `.prj` when the CRS
 * WKT is known, and a JSON sidecar with the bbox/CRS.
 */
export async function buildGeoreferencedTileZip(
  tile: CachedMapTile,
  format: 'jpeg' | 'png' = 'jpeg',
  target: ExportCrs | null = null,
): Promise<{ blob: Blob; fileName: string } | null> {
  if (!hasFootprint(tile)) return null;
  const prepared = await prepareTileRaster(tile, target);
  if (!prepared) return null;

  const image = await encodeTileImage(prepared.canvas, format);
  if (!image) return null;

  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const worldExt = format === 'jpeg' ? 'jgw' : 'pgw';
  const base = georeferencedTileBaseName(tile, exportCrsSlug(prepared));
  const worldFile = worldFileForTile(prepared.bbox, prepared.canvas.width, prepared.canvas.height);
  const zip = new JSZip();
  zip.file(`${base}.${ext}`, image);
  zip.file(`${base}.${worldExt}`, worldFile);
  const wkt = tileCrsWkt(prepared.code, prepared.epsg);
  if (wkt) zip.file(`${base}.prj`, wkt);
  zip.file(
    `${base}.json`,
    JSON.stringify(
      {
        provider: tile.provider,
        crs: prepared.epsg != null ? `EPSG:${prepared.epsg}` : `SPCS83:${prepared.code}`,
        bbox: prepared.bbox,
        widthPx: prepared.canvas.width,
        heightPx: prepared.canvas.height,
        worldFile: worldFile.split('\n').map(Number),
        format,
        projectedFrom: prepared.warped ? `EPSG:${tile.epsg}` : null,
        exportedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  const blob = await zip.generateAsync({ type: 'blob' });
  return { blob, fileName: `${base}.zip` };
}

/** Build a single self-georeferenced GeoTIFF for one cached tile. */
export async function buildGeoreferencedTileGeoTiff(
  tile: CachedMapTile,
  target: ExportCrs | null = null,
): Promise<{ blob: Blob; fileName: string } | null> {
  if (!hasFootprint(tile)) return null;
  const prepared = await prepareTileRaster(tile, target);
  if (!prepared) return null;
  try {
    const ctx = prepared.canvas.getContext('2d');
    if (!ctx) return null;
    const image = ctx.getImageData(0, 0, prepared.canvas.width, prepared.canvas.height);
    const blob = encodeGeoTiff({
      width: prepared.canvas.width,
      height: prepared.canvas.height,
      rgb: rgbaToRgb(image.data),
      bbox: prepared.bbox,
      epsg: prepared.epsg,
      geographic: prepared.geographic,
      linearUnit: prepared.linearUnit,
    });
    return { blob, fileName: `${georeferencedTileBaseName(tile, exportCrsSlug(prepared))}.tif` };
  } catch (err) {
    console.warn('[MapTiles] GeoTIFF tile export failed', err);
    return null;
  }
}

/**
 * Stitch cached tiles into one GeoTIFF mosaic.
 *
 * With a project CRS, every tile is warped into that CRS and placed on a
 * single north-up grid at native resolution, so the file inserts correctly in
 * a drawing that does not reproject rasters. Without one, the dominant native
 * CRS is used. The grid is capped so a large project cannot exhaust memory.
 */
export async function buildGeoreferencedMosaic(
  tiles: readonly CachedMapTile[],
  target: ExportCrs | null = null,
  onProgress?: (completed: number, total: number) => void,
): Promise<{ blob: Blob; fileName: string; widthPx: number; heightPx: number } | null> {
  if (typeof document === 'undefined') return null;
  const candidates = tiles.filter(hasFootprint);
  if (candidates.length === 0) return null;

  let group: GeoreferencedTile[] = candidates;
  let epsg: number | null;
  let code: number | null;
  let geographic: boolean;
  let unit: number | null;

  if (target) {
    epsg = target.epsg;
    code = target.code;
    geographic = target.geographic;
    unit = target.linearUnit;
  } else {
    const byEpsg = new Map<number, GeoreferencedTile[]>();
    for (const tile of candidates) {
      const existing = byEpsg.get(tile.epsg);
      if (existing) existing.push(tile);
      else byEpsg.set(tile.epsg, [tile]);
    }
    [epsg, group] = [...byEpsg.entries()].sort((a, b) => b[1].length - a[1].length)[0];
    const crs = resolveExportCrs(epsg);
    code = crs?.code ?? epsg;
    geographic = crs?.geographic ?? epsg === 4326;
    unit = crs?.linearUnit ?? linearUnitForEpsg(epsg);
  }

  // Envelopes in the output CRS, computed from metadata so the canvas can be
  // allocated before any imagery is decoded.
  const planned: Array<{
    tile: GeoreferencedTile;
    bbox: [number, number, number, number];
    pixelSize: number;
  }> = [];
  for (const tile of group) {
    const bbox = target ? projectBboxToCrs(tile.bbox, tile.epsg, target) : tile.bbox;
    if (!bbox) continue;
    const spanX = bbox[2] - bbox[0];
    const spanY = bbox[3] - bbox[1];
    if (!(spanX > 0) || !(spanY > 0)) continue;
    planned.push({ tile, bbox, pixelSize: Math.max(spanX, spanY) / 1024 });
  }
  if (planned.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let pixelSize = Infinity;
  for (const item of planned) {
    minX = Math.min(minX, item.bbox[0]);
    minY = Math.min(minY, item.bbox[1]);
    maxX = Math.max(maxX, item.bbox[2]);
    maxY = Math.max(maxY, item.bbox[3]);
    if (item.pixelSize > 0) pixelSize = Math.min(pixelSize, item.pixelSize);
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (!(spanX > 0) || !(spanY > 0) || !(pixelSize > 0) || !Number.isFinite(pixelSize)) return null;

  let widthPx = Math.max(1, Math.ceil(spanX / pixelSize));
  let heightPx = Math.max(1, Math.ceil(spanY / pixelSize));
  const limitFactor = Math.max(
    widthPx / MOSAIC_MAX_SIDE,
    heightPx / MOSAIC_MAX_SIDE,
    Math.sqrt((widthPx * heightPx) / MOSAIC_MAX_PIXELS),
    1,
  );
  widthPx = Math.max(1, Math.round(widthPx / limitFactor));
  heightPx = Math.max(1, Math.round(heightPx / limitFactor));

  const canvas = createCanvas(widthPx, heightPx);
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const toPixelRect = (
    bbox: [number, number, number, number],
  ): { x: number; y: number; width: number; height: number } | null => {
    const x0 = Math.max(0, Math.floor(((bbox[0] - minX) / spanX) * widthPx));
    const y0 = Math.max(0, Math.floor(((maxY - bbox[3]) / spanY) * heightPx));
    const x1 = Math.min(widthPx, Math.ceil(((bbox[2] - minX) / spanX) * widthPx));
    const y1 = Math.min(heightPx, Math.ceil(((maxY - bbox[1]) / spanY) * heightPx));
    if (!(x1 > x0) || !(y1 > y0)) return null;
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  };

  for (let index = 0; index < planned.length; index++) {
    const { tile } = planned[index];
    const bitmap = await loadBitmap(tile.previewUrl);
    if (bitmap) {
      try {
        const needsWarp = Boolean(target && target.epsg !== tile.epsg);
        if (needsWarp && target) {
          const sourceCanvas = createCanvas(bitmap.width, bitmap.height);
          const sourceCtx = sourceCanvas?.getContext('2d');
          if (sourceCanvas && sourceCtx) {
            sourceCtx.drawImage(bitmap, 0, 0);
            try {
              const sourceImage = sourceCtx.getImageData(0, 0, bitmap.width, bitmap.height);
              const warped = warpRasterToCrs(sourceImage, tile.bbox, tile.epsg, target);
              if (warped) {
                const warpedCanvas = createCanvas(warped.width, warped.height);
                const warpedCtx = warpedCanvas?.getContext('2d');
                if (warpedCanvas && warpedCtx) {
                  warpedCtx.putImageData(new ImageData(warped.rgba, warped.width, warped.height), 0, 0);
                  const rect = toPixelRect(warped.bbox);
                  if (rect) ctx.drawImage(warpedCanvas, rect.x, rect.y, rect.width, rect.height);
                }
              }
            } catch (err) {
              console.warn('[MapTiles] Mosaic tile reprojection failed', err);
            }
          }
        } else {
          const rect = toPixelRect(planned[index].bbox);
          if (rect) ctx.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height);
        }
      } finally {
        bitmap.close?.();
      }
    }
    onProgress?.(index + 1, planned.length);
  }

  try {
    const pixels = ctx.getImageData(0, 0, widthPx, heightPx);
    const blob = encodeGeoTiff({
      width: widthPx,
      height: heightPx,
      rgb: rgbaToRgb(pixels.data),
      bbox: [minX, minY, maxX, maxY],
      epsg,
      geographic,
      linearUnit: unit,
    });
    return {
      blob,
      fileName: `map-mosaic-${epsg != null ? `epsg${epsg}` : `spcs83-${code}`}-${widthPx}x${heightPx}.tif`,
      widthPx,
      heightPx,
    };
  } catch (err) {
    console.warn('[MapTiles] Mosaic export failed', err);
    return null;
  }
}

function downloadBlob(blob: Blob, fileName: string): boolean {
  if (typeof document === 'undefined') return false;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

/** Download one tile as a georeferenced GeoTIFF or JPEG/PNG archive. */
export async function saveGeoreferencedTileArchive(
  tile: CachedMapTile,
  format: MapTileExportFormat = 'jpeg',
  target: ExportCrs | null = null,
): Promise<boolean> {
  if (format === 'geotiff') {
    const tif = await buildGeoreferencedTileGeoTiff(tile, target);
    return tif ? downloadBlob(tif.blob, tif.fileName) : false;
  }
  const archive = await buildGeoreferencedTileZip(tile, format, target);
  return archive ? downloadBlob(archive.blob, archive.fileName) : false;
}

/** Download every cached tile as one georeferenced GeoTIFF mosaic. */
export async function saveGeoreferencedMosaic(
  tiles: readonly CachedMapTile[],
  target: ExportCrs | null = null,
  onProgress?: (completed: number, total: number) => void,
): Promise<boolean> {
  const mosaic = await buildGeoreferencedMosaic(tiles, target, onProgress);
  return mosaic ? downloadBlob(mosaic.blob, mosaic.fileName) : false;
}
