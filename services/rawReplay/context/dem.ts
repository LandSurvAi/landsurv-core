/**
 * Decode and sample embedded 3DEP DEM tiles.
 *
 * Tiles are 16-bit PNGs in WGS84 (`SceneContextDemTile`). Decoding is cached
 * because the datum fit and the scene build both sample the same inner tile.
 */

import type { SceneContextDemTile, SceneContextDocument } from '../../../utils/sceneContext';
import { decodePng16Base64, type Png16Image } from './png16';

export interface ContextTerrainGrid {
  width: number;
  height: number;
  bboxWgs84: [number, number, number, number];
  /** Row 0 is north, matching PNG scanline order. */
  heightsM: ArrayLike<number>;
  minM: number;
  maxM: number;
}

export interface ContextDemSampler {
  inner: ContextTerrainGrid | null;
  outer: ContextTerrainGrid | null;
  sample: (longitude: number, latitude: number) => number | null;
}

const CACHE_MAX = 8;
const imageCache = new Map<string, Promise<Png16Image | null>>();

const cacheKey = (tile: SceneContextDemTile): string =>
  `${tile.bboxWgs84.join(',')}|${tile.width}x${tile.height}|${tile.png16Base64.length}|${tile.png16Base64.slice(0, 48)}`;

function decodeCached(tile: SceneContextDemTile): Promise<Png16Image | null> {
  const key = cacheKey(tile);
  const cached = imageCache.get(key);
  if (cached) return cached;

  const pending = decodePng16Base64(tile.png16Base64).catch(() => null);
  imageCache.set(key, pending);

  if (imageCache.size > CACHE_MAX) {
    const oldest = imageCache.keys().next().value as string | undefined;
    if (oldest) imageCache.delete(oldest);
  }

  return pending;
}

export const clearDemDecodeCache = (): void => {
  imageCache.clear();
};

function toGrid(tile: SceneContextDemTile, image: Png16Image): ContextTerrainGrid {
  const { width, height, channels, data } = image;
  const heightsM = new Float32Array(width * height);
  // The proxy scales real metres into the full 16-bit range and records the
  // endpoints. Decoding must undo that scale; raw samples are not metres.
  const span = tile.maxM - tile.minM;
  const scale = span / 65535;

  for (let pixel = 0; pixel < width * height; pixel += 1) {
    heightsM[pixel] = tile.minM + data[pixel * channels] * scale;
  }

  return {
    width,
    height,
    bboxWgs84: tile.bboxWgs84,
    heightsM,
    minM: tile.minM,
    maxM: tile.maxM,
  };
}

export async function decodeDemTile(tile: SceneContextDemTile): Promise<ContextTerrainGrid | null> {
  const image = await decodeCached(tile);
  if (!image) return null;
  if (image.width !== tile.width || image.height !== tile.height) return null;
  return toGrid(tile, image);
}

/** Bilinear height sample; returns null outside the tile or on non-finite data. */
export function sampleTerrainGrid(
  grid: ContextTerrainGrid,
  longitude: number,
  latitude: number,
): number | null {
  const [west, south, east, north] = grid.bboxWgs84;
  if (!(longitude >= west && longitude <= east && latitude >= south && latitude <= north)) {
    return null;
  }

  const x = ((longitude - west) / Math.max(1e-12, east - west)) * (grid.width - 1);
  const y = ((north - latitude) / Math.max(1e-12, north - south)) * (grid.height - 1);
  const x0 = Math.max(0, Math.min(grid.width - 1, Math.floor(x)));
  const y0 = Math.max(0, Math.min(grid.height - 1, Math.floor(y)));
  const x1 = Math.min(grid.width - 1, x0 + 1);
  const y1 = Math.min(grid.height - 1, y0 + 1);
  const tx = Math.max(0, Math.min(1, x - x0));
  const ty = Math.max(0, Math.min(1, y - y0));

  const at = (px: number, py: number): number => grid.heightsM[py * grid.width + px];
  const top = at(x0, y0) * (1 - tx) + at(x1, y0) * tx;
  const bottom = at(x0, y1) * (1 - tx) + at(x1, y1) * tx;
  const value = top * (1 - ty) + bottom * ty;
  return Number.isFinite(value) ? value : null;
}

/**
 * Decode both DEM tiers once and return a sampler that prefers the inner tile
 * and falls back to the outer ring. Failures return null rather than throwing:
 * a missing DEM must not prevent buildings from drawing.
 */
export async function createDemSampler(
  document: Pick<SceneContextDocument, 'dem'>,
): Promise<ContextDemSampler> {
  const [inner, outer] = await Promise.all([
    document.dem.inner ? decodeDemTile(document.dem.inner) : Promise.resolve(null),
    document.dem.outer ? decodeDemTile(document.dem.outer) : Promise.resolve(null),
  ]);

  const sample = (longitude: number, latitude: number): number | null => {
    if (inner) {
      const value = sampleTerrainGrid(inner, longitude, latitude);
      if (value != null) return value;
    }
    return outer ? sampleTerrainGrid(outer, longitude, latitude) : null;
  };

  return { inner, outer, sample };
}
