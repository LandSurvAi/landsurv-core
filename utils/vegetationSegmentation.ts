// utils/vegetationSegmentation.ts
// Raw Replay vegetation sampling from the draped aerial/satellite basemap.
//
// The sampler reads the same raster that is draped on the TIN, classifies
// vegetation pixels locally (`isVegetationPixel`), and converts only those
// pixels into deterministic tree and grass placements. No SamGeo model is
// called on this path.

import { isVegetationPixel } from './geoRasterSegmentation';
import type { TinSurface } from '../types';

export interface VegetationMapSource {
  canvas: HTMLCanvasElement;
  minE: number;
  maxE: number;
  minN: number;
  maxN: number;
  label?: string;
}

export interface VegetationPlacement {
  easting: number;
  northing: number;
  /** Straight height of the plant in scene units (feet or metres). */
  scale: number;
  rotation: number;
  /** Tree species: 0 = deciduous, 1 = pine. Grass always uses 0. */
  variant: number;
}

export interface VegetationSample {
  available: boolean;
  reason?: string;
  trees: VegetationPlacement[];
  grass: VegetationPlacement[];
  canopyCoverage: number;
  grassCoverage: number;
  sampledCells: number;
}

export interface VegetationSampleOptions {
  unitsPerMeter?: number;
  maxTrees?: number;
  /** Soft ceiling; the actual count is density-based from the vegetation area. */
  maxGrass?: number;
  /** Sampling density; larger values use a finer stride across the raster. */
  gridSize?: number;
  seed?: number;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** Deterministic PRNG so the same map always grows the same vegetation. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic 2D hash used by the grass fractal field. */
const hash2D = (x: number, y: number, seed: number): number => {
  let hash = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
};

const smoothNoiseStep = (value: number): number => value * value * (3 - 2 * value);

const valueNoise2D = (x: number, y: number, seed: number): number => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = smoothNoiseStep(xf);
  const v = smoothNoiseStep(yf);
  const top = hash2D(xi, yi, seed) + (hash2D(xi + 1, yi, seed) - hash2D(xi, yi, seed)) * u;
  const bottom = hash2D(xi, yi + 1, seed) + (hash2D(xi + 1, yi + 1, seed) - hash2D(xi, yi + 1, seed)) * u;
  return top + (bottom - top) * v;
};

/** Four-octave fractal field; drives organic grass scale and local scatter. */
const fractalNoise2D = (x: number, y: number, seed: number): number => {
  let value = 0;
  let total = 0;
  let amplitude = 0.5;
  let frequency = 1;
  for (let octave = 0; octave < 4; octave += 1) {
    value += valueNoise2D(x * frequency, y * frequency, seed + octave * 101) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return value / Math.max(1e-6, total);
};

const unavailable = (reason: string): VegetationSample => ({
  available: false,
  reason,
  trees: [],
  grass: [],
  canopyCoverage: 0,
  grassCoverage: 0,
  sampledCells: 0,
});

/**
 * Samples the basemap raster into tree and grass placements.
 *
 * Canopy pixels are darker green clusters; grass pixels are brighter green.
 * Coverage returns the fraction of sampled raster positions that matched each
 * class so the UI can be honest when a map has no vegetation.
 */
export function sampleVegetationFromMap(
  source: VegetationMapSource,
  options: VegetationSampleOptions = {},
): VegetationSample {
  const width = source.canvas.width;
  const height = source.canvas.height;
  if (!width || !height) return unavailable('Map imagery has no pixels to sample.');

  let imageData: ImageData;
  try {
    const ctx = source.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return unavailable('Map imagery is not readable in this browser.');
    imageData = ctx.getImageData(0, 0, width, height);
  } catch (error) {
    return unavailable(
      error instanceof Error
        ? `Map pixels are not accessible (${error.message}).`
        : 'Map pixels are not accessible in this browser.',
    );
  }

  const data = imageData.data;
  const gridSize = clamp(Math.round(options.gridSize ?? 220), 32, 480);
  const step = Math.max(1, Math.ceil(Math.max(width, height) / gridSize));
  // More than one sample per density cell lets narrow tree belts and curb
  // verges survive, without ever turning one pixel into a cell's worth of
  // plants. The support check below removes isolated green compression noise.
  const stride = Math.max(1, Math.floor(step / 3));
  const vegetationMask = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      if (data[offset + 3] >= 24 && isVegetationPixel(data[offset], data[offset + 1], data[offset + 2])) {
        vegetationMask[y * width + x] = 1;
      }
    }
  }

  const hasVegetationSupport = (x: number, y: number): boolean => {
    let support = 0;
    if (x > 0 && vegetationMask[y * width + x - 1]) support += 1;
    if (x + 1 < width && vegetationMask[y * width + x + 1]) support += 1;
    if (y > 0 && vegetationMask[(y - 1) * width + x]) support += 1;
    if (y + 1 < height && vegetationMask[(y + 1) * width + x]) support += 1;
    return support >= 2;
  };

  const canopyPixels: number[] = [];
  const grassPixels: number[] = [];
  let sampledCells = 0;

  for (let y = Math.floor(stride / 2); y < height; y += stride) {
    for (let x = Math.floor(stride / 2); x < width; x += stride) {
      sampledCells += 1;
      const index = y * width + x;
      if (!vegetationMask[index]) continue;
      if (!hasVegetationSupport(x, y)) continue;

      const offset = index * 4;
      const r = data[offset];
      const g = data[offset + 1];
      const b = data[offset + 2];
      const luminance = r * 0.299 + g * 0.587 + b * 0.114;
      // Aerial canopy reads dark and strongly green; lawns and pasture read
      // bright. Both tests stay inside `isVegetationPixel`, so pavement,
      // roofs, water and bare soil never enter either list.
      const isCanopy = luminance < 112 || (g > r + 30 && luminance < 140);
      if (isCanopy) {
        canopyPixels.push(index);
      } else {
        grassPixels.push(index);
      }
    }
  }

  const canopyCoverage = sampledCells > 0 ? canopyPixels.length / sampledCells : 0;
  const grassCoverage = sampledCells > 0 ? grassPixels.length / sampledCells : 0;
  if (canopyPixels.length === 0 && grassPixels.length === 0) {
    return {
      available: true,
      trees: [],
      grass: [],
      canopyCoverage,
      grassCoverage,
      sampledCells,
    };
  }

  const seed = options.seed
    ?? Math.round(Math.abs(source.minE + source.maxN) * 31 + Math.abs(source.maxE - source.minN));
  const rng = mulberry32(seed);
  const unitsPerMeter = clamp(options.unitsPerMeter ?? 1, 0.1, 12);
  const spanE = Math.max(1, source.maxE - source.minE);
  const spanN = Math.max(1, source.maxN - source.minN);
  const pixelSpanE = spanE / width;
  const pixelSpanN = spanN / height;

  const eastingAtPixel = (x: number): number =>
    source.minE + (x + 0.5) * pixelSpanE;
  const northingAtPixel = (y: number): number =>
    source.maxN - (y + 0.5) * pixelSpanN;

  /** Move a tuft within the local vegetation patch, never onto pavement. */
  const jitterGrassPixel = (x: number, y: number, radius = stride * 1.4): { x: number; y: number } => {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const nx = clamp(Math.round(x + (rng() - 0.5) * radius * 2), 0, width - 1);
      const ny = clamp(Math.round(y + (rng() - 0.5) * radius * 2), 0, height - 1);
      if (vegetationMask[ny * width + nx]) return { x: nx, y: ny };
    }
    return { x, y };
  };

  // ── Trees: pick actual canopy pixels, keeping crowns from stacking.
  const maxTrees = Math.max(0, Math.min(900, Math.round(options.maxTrees ?? 420)));
  const trees: VegetationPlacement[] = [];
  if (canopyPixels.length > 0 && maxTrees > 0) {
    const minSpacing = Math.max(unitsPerMeter * 3.2, Math.max(pixelSpanE, pixelSpanN) * stride * 1.2);
    const placed: Array<{ easting: number; northing: number }> = [];
    const attempts = Math.min(canopyPixels.length * 4, maxTrees * 48);
    for (let attempt = 0; attempt < attempts && trees.length < maxTrees; attempt += 1) {
      const packed = canopyPixels[Math.floor(rng() * canopyPixels.length)];
      const px = packed % width;
      const py = Math.floor(packed / width);
      const easting = eastingAtPixel(px);
      const northing = northingAtPixel(py);
      const tooClose = placed.some(point => Math.hypot(point.easting - easting, point.northing - northing) < minSpacing);
      if (tooClose) continue;
      placed.push({ easting, northing });
      trees.push({
        easting,
        northing,
        // Mature tree 24-46 ft / 7.5-14 m tall, so crowns read over the terrain.
        scale: unitsPerMeter * (7.5 + rng() * 6.5),
        rotation: rng() * Math.PI * 2,
        // Two species only: deciduous (0) and pine (1).
        variant: rng() < 0.3 ? 1 : 0,
      });
    }
  }

  // ── Grass: blanket the segmented vegetation, including shaded canopy.
  // The old path placed at most three tufts per sampled pixel and only used
  // bright-lawn pixels, so a large grassy-looking hill with few bright pixels
  // rendered as a handful of clumps. Use the whole vegetation mask (canopy is
  // ground cover too), derive a target from the mapped vegetation area, and
  // scatter with fractal-sized jitter so the blanket has organic clumps.
  const maxGrass = Math.max(0, Math.round(options.maxGrass ?? 80000));
  const grassCandidates = grassPixels.concat(canopyPixels);
  const grass: VegetationPlacement[] = [];
  if (grassCandidates.length > 0 && maxGrass > 0) {
    const sampleCellE = stride * pixelSpanE;
    const sampleCellN = stride * pixelSpanN;
    const vegetationArea = grassCandidates.length * sampleCellE * sampleCellN;
    // Roughly 0.6 m between clumps. The crossed cards are wider than that, so
    // their skirts overlap into a continuous carpet instead of isolated tufts.
    const clumpSpacing = Math.max(0.25, unitsPerMeter * 0.6);
    const areaTarget = Math.ceil(vegetationArea / (clumpSpacing * clumpSpacing));
    // Tiny isolated green specks stay conservative (and cannot spill onto the
    // surrounding pavement); real fields get the area-based blanket.
    const targetGrass = grassCandidates.length >= 32
      ? Math.min(maxGrass, Math.max(grassCandidates.length, areaTarget))
      : Math.min(maxGrass, grassCandidates.length * 3);
    const noiseSeed = (seed ^ 0x51ed270b) >>> 0;

    for (let index = 0; index < targetGrass; index += 1) {
      const packed = grassCandidates[Math.floor(rng() * grassCandidates.length)];
      const px = packed % width;
      const py = Math.floor(packed / width);
      const nx = (px / Math.max(1, width - 1)) * 5.5;
      const ny = (py / Math.max(1, height - 1)) * 5.5;
      const fractal = fractalNoise2D(nx, ny, noiseSeed);
      // Wider, ragged clumps in high-noise pockets; tighter ones elsewhere.
      const jitterRadius = Math.max(0.75, stride * (0.55 + fractal * 2.1));
      const jittered = jitterGrassPixel(px, py, jitterRadius);
      // Most clumps form the low carpet; every tenth placement is a taller
      // accent tuft using the same hand-painted clump card.
      const tuft = index % 10 === 0;
      grass.push({
        easting: eastingAtPixel(jittered.x),
        northing: northingAtPixel(jittered.y),
        scale: unitsPerMeter * (tuft
          ? 0.9 + rng() * 0.35
          : 0.34 + fractal * 0.34 + rng() * 0.2),
        rotation: rng() * Math.PI * 2,
        variant: 0,
      });
    }
  }

  return {
    available: true,
    trees,
    grass,
    canopyCoverage,
    grassCoverage,
    sampledCells,
  };
}

/** A raster footprint of the surveyed surface, used to keep map-derived plants on the job. */
export interface VegetationCoverageMask {
  minE: number;
  maxE: number;
  minN: number;
  maxN: number;
  cols: number;
  rows: number;
  cellSize: number;
  cells: Uint8Array;
}

const pointInTriangle2D = (
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): boolean => {
  const denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  if (Math.abs(denom) < 1e-12) return false;
  const wA = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / denom;
  const wB = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / denom;
  const wC = 1 - wA - wB;
  const eps = -1e-7;
  return wA >= eps && wB >= eps && wC >= eps;
};

/**
 * Rasterises the union of visible TIN triangles into an E/N footprint. Imagery-
 * derived placements are filtered against this mask so vegetation cannot float
 * beyond the surveyed points or their generated surface.
 */
export function createVegetationCoverageMask(
  surfaces: readonly TinSurface[],
  resolution = 160,
): VegetationCoverageMask | null {
  const triangles: Array<{
    ax: number; ay: number; bx: number; by: number; cx: number; cy: number;
  }> = [];
  let minE = Number.POSITIVE_INFINITY;
  let maxE = Number.NEGATIVE_INFINITY;
  let minN = Number.POSITIVE_INFINITY;
  let maxN = Number.NEGATIVE_INFINITY;

  surfaces.filter(surface => !surface.hidden).forEach(surface => {
    surface.triangles.forEach(([ia, ib, ic]) => {
      const a = surface.vertices[ia];
      const b = surface.vertices[ib];
      const c = surface.vertices[ic];
      if (!a || !b || !c) return;
      if (![a.easting, a.northing, b.easting, b.northing, c.easting, c.northing].every(Number.isFinite)) return;
      minE = Math.min(minE, a.easting, b.easting, c.easting);
      maxE = Math.max(maxE, a.easting, b.easting, c.easting);
      minN = Math.min(minN, a.northing, b.northing, c.northing);
      maxN = Math.max(maxN, a.northing, b.northing, c.northing);
      triangles.push({
        ax: a.easting, ay: a.northing,
        bx: b.easting, by: b.northing,
        cx: c.easting, cy: c.northing,
      });
    });
  });

  if (triangles.length === 0 || !Number.isFinite(minE) || !Number.isFinite(minN)) return null;
  const spanE = Math.max(1e-6, maxE - minE);
  const spanN = Math.max(1e-6, maxN - minN);
  const size = clamp(Math.round(resolution), 32, 256);
  const cellSize = Math.max(spanE, spanN) / size;
  const cols = Math.max(1, Math.ceil(spanE / cellSize));
  const rows = Math.max(1, Math.ceil(spanN / cellSize));
  const cells = new Uint8Array(cols * rows);

  triangles.forEach(tri => {
    const tMinE = Math.min(tri.ax, tri.bx, tri.cx);
    const tMaxE = Math.max(tri.ax, tri.bx, tri.cx);
    const tMinN = Math.min(tri.ay, tri.by, tri.cy);
    const tMaxN = Math.max(tri.ay, tri.by, tri.cy);
    const x0 = clamp(Math.floor((tMinE - minE) / cellSize), 0, cols - 1);
    const x1 = clamp(Math.floor((tMaxE - minE) / cellSize), 0, cols - 1);
    const y0 = clamp(Math.floor((tMinN - minN) / cellSize), 0, rows - 1);
    const y1 = clamp(Math.floor((tMaxN - minN) / cellSize), 0, rows - 1);
    for (let y = y0; y <= y1; y += 1) {
      const northing = minN + (y + 0.5) * cellSize;
      for (let x = x0; x <= x1; x += 1) {
        const easting = minE + (x + 0.5) * cellSize;
        if (pointInTriangle2D(easting, northing, tri.ax, tri.ay, tri.bx, tri.by, tri.cx, tri.cy)) {
          cells[y * cols + x] = 1;
        }
      }
    }
  });

  return { minE, maxE, minN, maxN, cols, rows, cellSize, cells };
}

export function isPointInVegetationCoverage(
  mask: VegetationCoverageMask,
  easting: number,
  northing: number,
): boolean {
  if (!Number.isFinite(easting) || !Number.isFinite(northing)) return false;
  if (easting < mask.minE || easting > mask.maxE || northing < mask.minN || northing > mask.maxN) return false;
  const x = clamp(Math.floor((easting - mask.minE) / mask.cellSize), 0, mask.cols - 1);
  const y = clamp(Math.floor((northing - mask.minN) / mask.cellSize), 0, mask.rows - 1);
  return mask.cells[y * mask.cols + x] === 1;
}

export function clipVegetationToCoverage(
  sample: VegetationSample,
  mask: VegetationCoverageMask,
): VegetationSample {
  if (!sample.available) return sample;
  return {
    ...sample,
    trees: sample.trees.filter(tree => isPointInVegetationCoverage(mask, tree.easting, tree.northing)),
    grass: sample.grass.filter(grass => isPointInVegetationCoverage(mask, grass.easting, grass.northing)),
  };
}

export type SurveyVegetationClass = 'deciduous' | 'pine' | 'shrub' | 'groundcover';

export interface SurveyVegetationPoint {
  easting: number;
  northing: number;
  pointNumber?: string;
  description?: string;
}

export interface SurveyVegetationSampleOptions {
  unitsPerMeter?: number;
  seed?: number;
}

/** Maps a field description/code to one of the two supported plant families. */
export function classifySurveyVegetation(description?: string): SurveyVegetationClass | null {
  const text = description?.trim().toLowerCase();
  if (!text) return null;
  if (/\b(grass|lawn|turf|meadow|ground\s*cover|groundcover)\b/i.test(text)) return 'groundcover';
  if (/\b(pine|conifer|evergreen|spruce|fir|cedar)\b/i.test(text)) return 'pine';
  if (/\b(tree|trees|oak|maple|birch|willow|palm|canopy|deciduous)\b/i.test(text)) return 'deciduous';
  if (/\b(shrub|bush|hedge|vegetation|veg|plant|planting|landscape|landscaped)\b/i.test(text)) return 'shrub';
  return null;
}

const hashText = (value: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const unitFromHash = (hash: number): number => (hash % 100000) / 100000;

/** Plants trees and groundcover at survey points whose descriptions identify them. */
export function sampleVegetationFromSurveyPoints(
  points: readonly SurveyVegetationPoint[],
  options: SurveyVegetationSampleOptions = {},
): VegetationSample {
  const unitsPerMeter = clamp(options.unitsPerMeter ?? 1, 0.1, 12);
  const seed = Math.round(options.seed ?? 17);
  const trees: VegetationPlacement[] = [];
  const grass: VegetationPlacement[] = [];
  let classifiedPoints = 0;
  let treePoints = 0;
  let grassPoints = 0;

  points.forEach((point, index) => {
    if (!Number.isFinite(point.easting) || !Number.isFinite(point.northing)) return;
    const kind = classifySurveyVegetation(point.description);
    if (!kind) return;
    classifiedPoints += 1;
    const hash = hashText(`${point.pointNumber ?? ''}|${point.description ?? ''}|${index}|${seed}`);
    const first = unitFromHash(hash);
    const second = unitFromHash(hash ^ 0x9e3779b9);
    const third = unitFromHash(hash ^ 0x85ebca6b);

    if (kind === 'groundcover') {
      grassPoints += 1;
      const tufts = 3 + Math.floor(first * 3);
      for (let tuft = 0; tuft < tufts; tuft += 1) {
        const angle = third * Math.PI * 2 + (tuft / tufts) * Math.PI * 2;
        const offset = unitsPerMeter * (0.22 + tuft * 0.16);
        grass.push({
          easting: point.easting + Math.cos(angle) * offset,
          northing: point.northing + Math.sin(angle) * offset,
          scale: unitsPerMeter * (0.55 + second * 0.55),
          rotation: angle + third * Math.PI,
          variant: 0,
        });
      }
      return;
    }

    treePoints += 1;
    const shrub = kind === 'shrub';
    trees.push({
      easting: point.easting,
      northing: point.northing,
      scale: shrub
        ? unitsPerMeter * (2.2 + second * 2.3)
        : unitsPerMeter * (7.5 + second * 6.5),
      rotation: third * Math.PI * 2,
      variant: kind === 'pine' ? 1 : 0,
    });
  });

  return {
    available: true,
    trees,
    grass,
    canopyCoverage: classifiedPoints > 0 ? treePoints / classifiedPoints : 0,
    grassCoverage: classifiedPoints > 0 ? grassPoints / classifiedPoints : 0,
    sampledCells: classifiedPoints,
  };
}
