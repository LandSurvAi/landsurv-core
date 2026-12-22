/**
 * Pure geometry builder for the Raw Replay context layer.
 *
 * Input is the embedded `SceneContextDocument`; output is world-space vertex
 * data for Babylon. No Babylon or DOM imports live here, so the triangulation,
 * height fit and feature placement are testable in Node.
 *
 * Third-party context is always visually distinct and never contributes to
 * survey geometry, area/volume or QA.
 */

import type {
  SceneContextBuilding,
  SceneContextDocument,
  SceneContextLine,
  SceneContextPolygon,
} from '../../../utils/sceneContext';

export interface ContextLayerVisibility {
  buildings: boolean;
  roads: boolean;
  water: boolean;
  barriers: boolean;
  trees: boolean;
  terrain: boolean;
}

export const DEFAULT_CONTEXT_LAYERS: ContextLayerVisibility = {
  buildings: true,
  roads: true,
  water: true,
  barriers: true,
  trees: true,
  terrain: true,
};

export type ContextWorldPoint = [number, number, number];

export interface ContextMeshData {
  positions: number[];
  indices: number[];
  /** RGBA per vertex, 0..1. */
  colors: number[];
}

export interface ContextTreeField {
  /** World-space base position per tree. */
  positions: number[];
  heights: number[];
  radii: number[];
}

export interface ContextSceneGeometry {
  buildings: ContextMeshData & { count: number; skipped: number };
  roads: ContextMeshData & { count: number };
  barriers: ContextMeshData & { count: number };
  water: ContextMeshData & { count: number };
  landuse: ContextMeshData & { count: number };
  trees: ContextTreeField & { count: number };
  terrain: ContextMeshData | null;
  outerTerrain: ContextMeshData | null;
}

export interface ContextTerrainSource {
  width: number;
  height: number;
  bboxWgs84: [number, number, number, number];
  /** Row 0 is north. */
  heightsM: ArrayLike<number>;
  minM: number;
  maxM: number;
}

export interface BuildContextGeometryOptions {
  document: SceneContextDocument;
  project: (longitude: number, latitude: number) => [number, number] | null;
  toWorld: (easting: number, northing: number, elevation: number) => ContextWorldPoint;
  /** 3DEP height in metres at a WGS84 point, or null outside the DEM. */
  groundMeters: (longitude: number, latitude: number) => number | null;
  /** Metres per survey vertical unit (0.3048 for feet). */
  verticalMetersPerUnit: number;
  /** Project horizontal units per metre (3.28 for US survey feet). */
  horizontalUnitsPerMeter: number;
  fallbackElevation: number;
  layers: ContextLayerVisibility;
  terrain?: ContextTerrainSource | null;
  outerTerrain?: ContextTerrainSource | null;
  maxBuildings?: number;
  maxTrees?: number;
}

const MAX_BUILDINGS_DEFAULT = 6_000;
const MAX_TREES_DEFAULT = 8_000;
const MAX_TERRAIN_GRID = 128;
/** Keep reference terrain just below the survey TIN so coplanar surfaces never z-fight. */
const TERRAIN_SINK_M = 0.2;
/** The outer tier sits below the inner tier and overlaps it by this band. */
const TERRAIN_SEAM_OVERLAP_M = 40;
const TERRAIN_OUTER_EXTRA_SINK_M = 0.35;
/** The coarse horizon ring is hidden below this camera height (§8.4.1). */
export const OUTER_TERRAIN_MIN_AGL_M = 15;
/** OSM `natural=tree_row` places one tree every 8 m (§8.3.7). */
const TREE_ROW_SPACING_M = 8;
const BARRIER_BOTTOM_LIFT_M = 0.02;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** True when the horizon ring should be drawn at the given camera altitude. */
export function shouldShowOuterTerrain(aglMeters: number): boolean {
  return Number.isFinite(aglMeters) && aglMeters >= OUTER_TERRAIN_MIN_AGL_M;
}

export function stableHash(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function parseHexColour(value: string | undefined): [number, number, number] | null {
  if (!value) return null;
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  const hex = match[1];
  if (hex.length === 3) {
    return [
      parseInt(hex[0] + hex[0], 16) / 255,
      parseInt(hex[1] + hex[1], 16) / 255,
      parseInt(hex[2] + hex[2], 16) / 255,
    ];
  }
  return [
    parseInt(hex.slice(0, 2), 16) / 255,
    parseInt(hex.slice(2, 4), 16) / 255,
    parseInt(hex.slice(4, 6), 16) / 255,
  ];
}

const BUILDING_PALETTE: Array<[number, number, number]> = [
  [0.66, 0.63, 0.57],
  [0.55, 0.44, 0.37],
  [0.62, 0.64, 0.64],
  [0.48, 0.5, 0.53],
  [0.7, 0.65, 0.54],
  [0.58, 0.56, 0.52],
];

export function contextBuildingHeightM(building: SceneContextBuilding, hash = stableHash(building.id)): number {
  if (building.heightM != null && Number.isFinite(building.heightM) && building.heightM > 0) {
    return building.heightM;
  }
  if (building.levels != null && Number.isFinite(building.levels) && building.levels > 0) {
    return building.levels * 3.2;
  }
  // Deterministic low-rise fallback keeps the skyline stable between loads.
  return 6 + (hash % 9);
}

export function widthMetersForRoad(kind: string | undefined): number {
  const value = (kind ?? '').toLowerCase();
  if (value.includes('motorway') || value.includes('trunk')) return 15;
  if (value.includes('primary')) return 12;
  if (value.includes('secondary')) return 10;
  if (value.includes('tertiary')) return 8.5;
  if (value.includes('residential') || value.includes('unclassified')) return 7;
  if (value.includes('service') || value.includes('alley')) return 4.5;
  if (value.includes('footway') || value.includes('path') || value.includes('cycleway')) return 2.5;
  if (value.includes('track')) return 3.5;
  return 6;
}

const signedArea = (ring: Array<[number, number]>): number => {
  let area = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const next = (index + 1) % ring.length;
    area += ring[index][0] * ring[next][1] - ring[next][0] * ring[index][1];
  }
  return area / 2;
};

const pointInTriangle = (
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): boolean => {
  const denominator = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  if (Math.abs(denominator) < 1e-12) return false;
  const a = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / denominator;
  const b = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / denominator;
  const c = 1 - a - b;
  return a >= -1e-9 && b >= -1e-9 && c >= -1e-9;
};

/**
 * Ear-clipping triangulation for a simple ring. Returns indices into the
 * original ring. Collinear/degenerate input falls back to a fan so a building
 * is never dropped just because OSM emitted an odd footprint.
 */
export function triangulateRing(ring: ReadonlyArray<readonly [number, number]>): number[] {
  if (ring.length < 3) return [];

  let work = ring.map((_, index) => index);
  if (signedArea(ring.map(point => [point[0], point[1]])) < 0) work = work.reverse();

  const indices: number[] = [];
  let guard = 0;

  while (work.length > 3 && guard < ring.length * ring.length) {
    guard += 1;
    let clipped = false;

    for (let position = 0; position < work.length; position += 1) {
      const previous = work[(position + work.length - 1) % work.length];
      const current = work[position];
      const next = work[(position + 1) % work.length];
      const a = ring[previous];
      const b = ring[current];
      const c = ring[next];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cross <= 1e-12) continue;

      const contains = work.some(candidate =>
        candidate !== previous
        && candidate !== current
        && candidate !== next
        && pointInTriangle(ring[candidate][0], ring[candidate][1], a[0], a[1], b[0], b[1], c[0], c[1]));

      if (contains) continue;
      indices.push(previous, current, next);
      work.splice(position, 1);
      clipped = true;
      break;
    }

    if (!clipped) break;
  }

  if (work.length === 3) indices.push(work[0], work[1], work[2]);
  if (indices.length === 0 && ring.length >= 3) {
    for (let index = 1; index < ring.length - 1; index += 1) {
      indices.push(0, index, index + 1);
    }
  }
  return indices;
}

type PlanPoint = [number, number];

const cross2 = (ax: number, az: number, bx: number, bz: number): number => ax * bz - az * bx;

function openRing(ring: ReadonlyArray<readonly [number, number]>): PlanPoint[] {
  const points = ring.map(([x, z]) => [x, z] as PlanPoint);
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-9) points.pop();
  }
  return points;
}

function centroidOfRing(ring: ReadonlyArray<PlanPoint>): PlanPoint {
  let x = 0;
  let z = 0;
  for (const point of ring) {
    x += point[0];
    z += point[1];
  }
  return [x / Math.max(1, ring.length), z / Math.max(1, ring.length)];
}

/** Convexity check for the roof plans; concave roofs fall back to flat. */
function ringIsConvex(ring: ReadonlyArray<PlanPoint>): boolean {
  if (ring.length < 3) return false;
  let sign = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index];
    const b = ring[(index + 1) % ring.length];
    const c = ring[(index + 2) % ring.length];
    const cross = cross2(b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]);
    if (Math.abs(cross) < 1e-9) continue;
    const next = cross > 0 ? 1 : -1;
    if (sign === 0) sign = next;
    else if (sign !== next) return false;
  }
  return sign !== 0;
}

function longestAxis(ring: ReadonlyArray<PlanPoint>): PlanPoint {
  let best: PlanPoint = [1, 0];
  let bestLength = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index];
    const b = ring[(index + 1) % ring.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length > bestLength) {
      bestLength = length;
      best = [dx / length, dz / length];
    }
  }
  return best;
}

function pointInRing(point: PlanPoint, ring: ReadonlyArray<PlanPoint>): boolean {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [xi, zi] = ring[index];
    const [xj, zj] = ring[previous];
    if ((zi > point[1]) !== (zj > point[1])
      && point[0] < ((xj - xi) * (point[1] - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function lineRingIntersections(
  ring: ReadonlyArray<PlanPoint>,
  origin: PlanPoint,
  direction: PlanPoint,
): Array<{ point: PlanPoint; t: number }> {
  const [dx, dz] = direction;
  const results: Array<{ point: PlanPoint; t: number }> = [];

  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index];
    const b = ring[(index + 1) % ring.length];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const denominator = cross2(dx, dz, ex, ez);
    if (Math.abs(denominator) < 1e-12) continue;

    const rx = a[0] - origin[0];
    const rz = a[1] - origin[1];
    const t = cross2(rx, rz, ex, ez) / denominator;
    const s = cross2(rx, rz, dx, dz) / denominator;
    if (s < -1e-9 || s > 1 + 1e-9) continue;

    const point: PlanPoint = [origin[0] + dx * t, origin[1] + dz * t];
    if (!results.some(entry => Math.hypot(entry.point[0] - point[0], entry.point[1] - point[1]) < 1e-6)) {
      results.push({ point, t });
    }
  }

  return results.sort((a, b) => a.t - b.t);
}

type RoofPlan =
  | { kind: 'flat' }
  | { kind: 'skillion'; axis: PlanPoint; min: number; max: number }
  | { kind: 'pyramidal'; apex: PlanPoint }
  | { kind: 'gabled' | 'hipped'; ridgeA: PlanPoint; ridgeB: PlanPoint };

function planRoof(
  building: SceneContextBuilding,
  ring: ReadonlyArray<PlanPoint>,
  heightMeters: number,
  roofHeightMeters: number,
): RoofPlan {
  const shape = building.roofShape ?? 'flat';
  if (shape === 'flat' || heightMeters < 4 || roofHeightMeters < 0.2) return { kind: 'flat' };

  const centroid = centroidOfRing(ring);
  const longAxis = longestAxis(ring);
  const convex = ringIsConvex(ring);

  if (shape === 'skillion') {
    const axis: PlanPoint = [-longAxis[1], longAxis[0]];
    const projections = ring.map(point => point[0] * axis[0] + point[1] * axis[1]);
    const min = Math.min(...projections);
    const max = Math.max(...projections);
    if (max - min < 1) return { kind: 'flat' };
    return { kind: 'skillion', axis, min, max };
  }

  if (shape === 'pyramidal' || shape === 'dome' || shape === 'round') {
    return convex ? { kind: 'pyramidal', apex: centroid } : { kind: 'flat' };
  }

  if (!convex) return { kind: 'flat' };

  const intersections = lineRingIntersections(ring, centroid, longAxis);
  if (intersections.length !== 2) return { kind: 'flat' };

  const first = intersections[0].point;
  const last = intersections[1].point;
  const span = Math.hypot(last[0] - first[0], last[1] - first[1]);
  if (span < 1) return { kind: 'flat' };

  if (shape === 'gabled') {
    return { kind: 'gabled', ridgeA: first, ridgeB: last };
  }

  const ridgeA: PlanPoint = [first[0] + (last[0] - first[0]) * 0.25, first[1] + (last[1] - first[1]) * 0.25];
  const ridgeB: PlanPoint = [last[0] - (last[0] - first[0]) * 0.25, last[1] - (last[1] - first[1]) * 0.25];
  if (!pointInRing(ridgeA, ring) || !pointInRing(ridgeB, ring)) return { kind: 'flat' };
  if (Math.hypot(ridgeB[0] - ridgeA[0], ridgeB[1] - ridgeA[1]) < 0.5) return { kind: 'flat' };
  return { kind: 'hipped', ridgeA, ridgeB };
}

function skillionFraction(plan: Extract<RoofPlan, { kind: 'skillion' }>, point: PlanPoint): number {
  const projection = point[0] * plan.axis[0] + point[1] * plan.axis[1];
  return clamp((projection - plan.min) / Math.max(1e-9, plan.max - plan.min), 0, 1);
}

function pushOutwardTriangle(
  mesh: ContextMeshData,
  a: ContextWorldPoint,
  b: ContextWorldPoint,
  c: ContextWorldPoint,
  colour: [number, number, number],
  reference: ContextWorldPoint,
): void {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const midX = (a[0] + b[0] + c[0]) / 3 - reference[0];
  const midY = (a[1] + b[1] + c[1]) / 3 - reference[1];
  const midZ = (a[2] + b[2] + c[2]) / 3 - reference[2];

  const base = mesh.positions.length / 3;
  mesh.positions.push(...a, ...b, ...c);
  pushColour(mesh.colors, colour, 3);
  if (nx * midX + ny * midY + nz * midZ < 0) {
    mesh.indices.push(base, base + 2, base + 1);
  } else {
    mesh.indices.push(base, base + 1, base + 2);
  }
}

function buildPitchedRoof(
  mesh: ContextMeshData,
  ring: ReadonlyArray<PlanPoint>,
  plan: Exclude<RoofPlan, { kind: 'flat' }>,
  options: BuildContextGeometryOptions,
  eave: number,
  top: number,
  colour: [number, number, number],
): void {
  const worldAt = (point: PlanPoint, elevation: number): ContextWorldPoint =>
    options.toWorld(point[0], point[1], elevation);

  if (plan.kind === 'skillion') {
    const indices = triangulateRing(ring);
    for (let index = 0; index < indices.length; index += 3) {
      const a = ring[indices[index]];
      const b = ring[indices[index + 1]];
      const c = ring[indices[index + 2]];
      pushUpwardTriangle(
        mesh,
        worldAt(a, eave + (top - eave) * skillionFraction(plan, a)),
        worldAt(b, eave + (top - eave) * skillionFraction(plan, b)),
        worldAt(c, eave + (top - eave) * skillionFraction(plan, c)),
        colour,
      );
    }
    return;
  }

  if (plan.kind === 'pyramidal') {
    const apex = worldAt(plan.apex, top);
    for (let index = 0; index < ring.length; index += 1) {
      const a = ring[index];
      const b = ring[(index + 1) % ring.length];
      pushUpwardTriangle(mesh, worldAt(a, eave), worldAt(b, eave), apex, colour);
    }
    return;
  }

  const ridgeA = plan.ridgeA;
  const ridgeB = plan.ridgeB;
  const ridgeX = ridgeB[0] - ridgeA[0];
  const ridgeZ = ridgeB[1] - ridgeA[1];
  const ridgeLengthSq = Math.max(1e-9, ridgeX * ridgeX + ridgeZ * ridgeZ);
  const projection = (point: PlanPoint): { point: PlanPoint; t: number } => {
    const t = clamp(
      ((point[0] - ridgeA[0]) * ridgeX + (point[1] - ridgeA[1]) * ridgeZ) / ridgeLengthSq,
      0,
      1,
    );
    return { point: [ridgeA[0] + ridgeX * t, ridgeA[1] + ridgeZ * t], t };
  };

  const centroid = centroidOfRing(ring);
  const reference = worldAt(centroid, eave);

  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index];
    const b = ring[(index + 1) % ring.length];
    const aTop = projection(a);
    const bTop = projection(b);

    if (Math.abs(aTop.t - bTop.t) < 1e-3) {
      if (Math.hypot(a[0] - aTop.point[0], a[1] - aTop.point[1]) < 0.02) continue;
      if (plan.kind === 'gabled') {
        pushOutwardTriangle(
          mesh,
          worldAt(a, eave),
          worldAt(b, eave),
          worldAt(aTop.point, top),
          colour,
          reference,
        );
      } else {
        pushUpwardTriangle(mesh, worldAt(a, eave), worldAt(b, eave), worldAt(aTop.point, top), colour);
      }
      continue;
    }

    pushUpwardTriangle(
      mesh,
      worldAt(a, eave),
      worldAt(b, eave),
      worldAt(bTop.point, top),
      colour,
    );
    pushUpwardTriangle(
      mesh,
      worldAt(a, eave),
      worldAt(bTop.point, top),
      worldAt(aTop.point, top),
      colour,
    );
  }
}

const pushColour = (
  colors: number[],
  colour: [number, number, number],
  count: number,
  alpha = 1,
): void => {
  for (let index = 0; index < count; index += 1) {
    colors.push(colour[0], colour[1], colour[2], alpha);
  }
};

/** Append a triangle and orient it so its face normal points up (+Y). */
function pushUpwardTriangle(
  mesh: ContextMeshData,
  a: ContextWorldPoint,
  b: ContextWorldPoint,
  c: ContextWorldPoint,
  colour: [number, number, number],
): void {
  const base = mesh.positions.length / 3;
  const ux = b[0] - a[0];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vz = c[2] - a[2];
  const crossY = uz * vx - ux * vz;

  mesh.positions.push(...a, ...b, ...c);
  pushColour(mesh.colors, colour, 3);
  if (crossY < 0) {
    mesh.indices.push(base, base + 2, base + 1);
  } else {
    mesh.indices.push(base, base + 1, base + 2);
  }
}

function pushWallQuad(
  mesh: ContextMeshData,
  bottomA: ContextWorldPoint,
  bottomB: ContextWorldPoint,
  topB: ContextWorldPoint,
  topA: ContextWorldPoint,
  colour: [number, number, number],
): void {
  const base = mesh.positions.length / 3;
  mesh.positions.push(...bottomA, ...bottomB, ...topB, ...topA);
  pushColour(mesh.colors, colour, 4);
  mesh.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

const emptyMesh = (): ContextMeshData => ({ positions: [], indices: [], colors: [] });

function projectRing(
  ring: ReadonlyArray<readonly [number, number]>,
  project: BuildContextGeometryOptions['project'],
): Array<[number, number]> | null {
  const projected: Array<[number, number]> = [];
  for (const [longitude, latitude] of ring) {
    const point = project(longitude, latitude);
    if (!point) return null;
    projected.push(point);
  }
  return projected.length >= 3 ? projected : null;
}

function buildBuildings(
  document: SceneContextDocument,
  options: BuildContextGeometryOptions,
): ContextSceneGeometry['buildings'] {
  const mesh = emptyMesh();
  const limit = Math.max(0, options.maxBuildings ?? MAX_BUILDINGS_DEFAULT);
  let count = 0;
  let skipped = 0;

  for (const building of document.features.buildings) {
    if (count >= limit) {
      skipped += 1;
      continue;
    }

    const projected = projectRing(building.ring, options.project);
    if (!projected) {
      skipped += 1;
      continue;
    }

    const ring = openRing(projected);
    if (ring.length < 3) {
      skipped += 1;
      continue;
    }

    const spanE = Math.max(...ring.map(([easting]) => easting)) - Math.min(...ring.map(([easting]) => easting));
    const spanN = Math.max(...ring.map(([, northing]) => northing)) - Math.min(...ring.map(([, northing]) => northing));
    if (spanE < 0.35 || spanN < 0.35) {
      skipped += 1;
      continue;
    }

    const longitude = building.ring.reduce((sum, [value]) => sum + value, 0) / building.ring.length;
    const latitude = building.ring.reduce((sum, [, value]) => sum + value, 0) / building.ring.length;
    const groundMeters = options.groundMeters(longitude, latitude);
    // datumOffsetM is surveyZ - demZ, so add it to put DEM heights on the
    // survey datum. Subtracting it doubles the mismatch.
    const ground = groundMeters == null
      ? options.fallbackElevation
      : (groundMeters + document.datumOffsetM) / options.verticalMetersPerUnit;

    const hash = stableHash(building.id);
    const heightMeters = Math.max(2.5, contextBuildingHeightM(building, hash));
    const roofHeightMeters = Math.min(
      Math.max(0.2, building.roofHeightM ?? Math.min(0.35 * heightMeters, 4)),
      Math.max(0.2, heightMeters * 0.4),
    );
    const minHeight = Math.max(0, building.minHeightM ?? 0) / options.verticalMetersPerUnit;
    const base = ground + minHeight + 0.05 / options.verticalMetersPerUnit;
    const top = base + heightMeters / options.verticalMetersPerUnit;
    const eave = top - roofHeightMeters / options.verticalMetersPerUnit;

    const palette = BUILDING_PALETTE[hash % BUILDING_PALETTE.length];
    const wallColour = parseHexColour(building.colour) ?? palette;
    const roofBase = parseHexColour(building.roofColour) ?? [
      clamp(wallColour[0] * 0.72, 0, 1),
      clamp(wallColour[1] * 0.72, 0, 1),
      clamp(wallColour[2] * 0.72, 0, 1),
    ] as [number, number, number];

    const plan = planRoof(building, ring, heightMeters, roofHeightMeters);
    const wallHeights = plan.kind === 'skillion'
      ? ring.map(point => eave + (top - eave) * skillionFraction(plan, point))
      : ring.map(() => (plan.kind === 'flat' ? top : eave));

    for (let index = 0; index < ring.length; index += 1) {
      const next = (index + 1) % ring.length;
      const [eastingA, northingA] = ring[index];
      const [eastingB, northingB] = ring[next];
      pushWallQuad(
        mesh,
        options.toWorld(eastingA, northingA, base),
        options.toWorld(eastingB, northingB, base),
        options.toWorld(eastingB, northingB, wallHeights[next]),
        options.toWorld(eastingA, northingA, wallHeights[index]),
        wallColour,
      );
    }

    if (plan.kind === 'flat') {
      const roofIndices = triangulateRing(ring);
      for (let index = 0; index < roofIndices.length; index += 3) {
        const [ea, na] = ring[roofIndices[index]];
        const [eb, nb] = ring[roofIndices[index + 1]];
        const [ec, nc] = ring[roofIndices[index + 2]];
        pushUpwardTriangle(
          mesh,
          options.toWorld(ea, na, top),
          options.toWorld(eb, nb, top),
          options.toWorld(ec, nc, top),
          roofBase,
        );
      }
    } else {
      buildPitchedRoof(mesh, ring, plan, options, eave, top, roofBase);
    }

    count += 1;
  }

  return { ...mesh, count, skipped };
}

function buildLines(
  lines: SceneContextLine[],
  options: BuildContextGeometryOptions,
  widthMeters: number,
  colour: [number, number, number],
  liftMeters: number,
): ContextMeshData & { count: number } {
  const mesh = emptyMesh();
  const halfWidth = (widthMeters * options.horizontalUnitsPerMeter) / 2;
  let count = 0;

  for (const line of lines) {
    const projected: Array<[number, number, number]> = [];
    for (const [longitude, latitude] of line.coordinates) {
      const point = options.project(longitude, latitude);
      if (!point) {
        projected.length = 0;
        break;
      }
      const height = options.groundMeters(longitude, latitude);
      const elevation = height == null
        ? options.fallbackElevation
        : (height + options.document.datumOffsetM) / options.verticalMetersPerUnit;
      projected.push([point[0], point[1], elevation + liftMeters / options.verticalMetersPerUnit]);
    }
    if (projected.length < 2) continue;

    for (let index = 0; index < projected.length - 1; index += 1) {
      const [eastingA, northingA, elevationA] = projected[index];
      const [eastingB, northingB, elevationB] = projected[index + 1];
      const deltaE = eastingB - eastingA;
      const deltaN = northingB - northingA;
      const length = Math.hypot(deltaE, deltaN);
      if (length < 1e-6) continue;
      const normalE = (-deltaN / length) * halfWidth;
      const normalN = (deltaE / length) * halfWidth;
      const elevation = (elevationA + elevationB) / 2;

      const a = options.toWorld(eastingA + normalE, northingA + normalN, elevation);
      const b = options.toWorld(eastingB + normalE, northingB + normalN, elevation);
      const c = options.toWorld(eastingB - normalE, northingB - normalN, elevation);
      const d = options.toWorld(eastingA - normalE, northingA - normalN, elevation);
      const base = mesh.positions.length / 3;
      mesh.positions.push(...a, ...b, ...c, ...d);
      pushColour(mesh.colors, colour, 4);
      mesh.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    // Small discs at interior vertices close the wedge gaps at joins.
    for (let index = 1; index < projected.length - 1; index += 1) {
      const [easting, northing, elevation] = projected[index];
      const steps = 6;
      const center = options.toWorld(easting, northing, elevation);
      for (let step = 0; step < steps; step += 1) {
        const angleA = (step / steps) * Math.PI * 2;
        const angleB = ((step + 1) / steps) * Math.PI * 2;
        pushUpwardTriangle(
          mesh,
          center,
          options.toWorld(easting + Math.cos(angleA) * halfWidth, northing + Math.sin(angleA) * halfWidth, elevation),
          options.toWorld(easting + Math.cos(angleB) * halfWidth, northing + Math.sin(angleB) * halfWidth, elevation),
          colour,
        );
      }
    }

    count += 1;
  }

  return { ...mesh, count };
}

function buildPolygons(
  polygons: SceneContextPolygon[],
  options: BuildContextGeometryOptions,
  colour: [number, number, number] | ((polygon: SceneContextPolygon) => [number, number, number]),
  liftMeters: number,
): ContextMeshData & { count: number } {
  const mesh = emptyMesh();
  let count = 0;

  for (const polygon of polygons) {
    const projected = projectRing(polygon.ring, options.project);
    if (!projected) continue;
    const fill = typeof colour === 'function' ? colour(polygon) : colour;

    const longitude = polygon.ring.reduce((sum, [value]) => sum + value, 0) / polygon.ring.length;
    const latitude = polygon.ring.reduce((sum, [, value]) => sum + value, 0) / polygon.ring.length;
    const height = options.groundMeters(longitude, latitude);
    const elevation = (height == null
      ? options.fallbackElevation
      : (height + options.document.datumOffsetM) / options.verticalMetersPerUnit) + liftMeters / options.verticalMetersPerUnit;

    const indices = triangulateRing(projected);
    for (let index = 0; index < indices.length; index += 3) {
      const [ea, na] = projected[indices[index]];
      const [eb, nb] = projected[indices[index + 1]];
      const [ec, nc] = projected[indices[index + 2]];
      pushUpwardTriangle(
        mesh,
        options.toWorld(ea, na, elevation),
        options.toWorld(eb, nb, elevation),
        options.toWorld(ec, nc, elevation),
        fill,
      );
    }
    count += 1;
  }

  return { ...mesh, count };
}

export function barrierHeightMeters(line: SceneContextLine): number {
  const raw = Number.parseFloat(line.tags?.height ?? '');
  if (Number.isFinite(raw) && raw > 0.1) return Math.min(12, raw);
  const kind = `${line.kind ?? ''} ${line.tags?.barrier ?? ''}`.toLowerCase();
  if (kind.includes('wall') || kind.includes('retaining')) return 1.8;
  if (kind.includes('hedge')) return 0.9;
  return 1.2;
}

function barrierColour(line: SceneContextLine): [number, number, number] {
  const kind = `${line.kind ?? ''} ${line.tags?.barrier ?? ''}`.toLowerCase();
  if (kind.includes('hedge')) return [0.28, 0.36, 0.22];
  if (kind.includes('wall')) return [0.52, 0.5, 0.46];
  return [0.4, 0.39, 0.36];
}

function buildBarriers(
  lines: SceneContextLine[],
  options: BuildContextGeometryOptions,
): ContextMeshData & { count: number } {
  const mesh = emptyMesh();
  let count = 0;

  for (const line of lines) {
    const projected: Array<[number, number, number]> = [];
    for (const [longitude, latitude] of line.coordinates) {
      const point = options.project(longitude, latitude);
      if (!point) {
        projected.length = 0;
        break;
      }
      const height = options.groundMeters(longitude, latitude);
      const elevation = (height == null
        ? options.fallbackElevation
        : (height + options.document.datumOffsetM) / options.verticalMetersPerUnit)
        + BARRIER_BOTTOM_LIFT_M / options.verticalMetersPerUnit;
      projected.push([point[0], point[1], elevation]);
    }
    if (projected.length < 2) continue;

    const heightWorld = barrierHeightMeters(line) / options.verticalMetersPerUnit;
    const colour = barrierColour(line);
    for (let index = 0; index < projected.length - 1; index += 1) {
      const [eastingA, northingA, elevationA] = projected[index];
      const [eastingB, northingB, elevationB] = projected[index + 1];
      pushWallQuad(
        mesh,
        options.toWorld(eastingA, northingA, elevationA),
        options.toWorld(eastingB, northingB, elevationB),
        options.toWorld(eastingB, northingB, elevationB + heightWorld),
        options.toWorld(eastingA, northingA, elevationA + heightWorld),
        colour,
      );
    }
    count += 1;
  }

  return { ...mesh, count };
}

function landuseColour(polygon: SceneContextPolygon): [number, number, number] {
  const kind = `${polygon.kind ?? ''} ${polygon.tags?.landuse ?? ''} ${polygon.tags?.natural ?? ''} ${polygon.tags?.leisure ?? ''}`.toLowerCase();
  if (kind.includes('forest') || kind.includes('wood')) return [0.2, 0.28, 0.18];
  if (kind.includes('scrub')) return [0.29, 0.33, 0.22];
  if (kind.includes('orchard') || kind.includes('vineyard')) return [0.28, 0.35, 0.2];
  if (kind.includes('cemetery')) return [0.32, 0.37, 0.29];
  if (kind.includes('residential')) return [0.35, 0.35, 0.33];
  if (kind.includes('pitch')) return [0.26, 0.38, 0.26];
  return [0.3, 0.38, 0.24];
}

function pushTree(
  field: ContextTreeField & { count: number },
  options: BuildContextGeometryOptions,
  longitude: number,
  latitude: number,
  id: string,
): boolean {
  const point = options.project(longitude, latitude);
  if (!point) return false;

  const groundMeters = options.groundMeters(longitude, latitude);
  const ground = groundMeters == null
    ? options.fallbackElevation
    : (groundMeters + options.document.datumOffsetM) / options.verticalMetersPerUnit;
  const world = options.toWorld(point[0], point[1], ground);
  const hash = stableHash(id);

  field.positions.push(...world);
  field.heights.push((5.5 + (hash % 50) / 10) / options.verticalMetersPerUnit);
  field.radii.push((1.5 + ((hash >>> 8) % 12) / 10) / options.horizontalUnitsPerMeter);
  field.count += 1;
  return true;
}

function buildTrees(
  document: SceneContextDocument,
  options: BuildContextGeometryOptions,
): ContextSceneGeometry['trees'] {
  const field: ContextTreeField & { count: number } = {
    positions: [],
    heights: [],
    radii: [],
    count: 0,
  };
  const limit = Math.max(0, options.maxTrees ?? MAX_TREES_DEFAULT);

  for (const tree of document.features.trees) {
    if (field.count >= limit) break;
    pushTree(field, options, tree.position[0], tree.position[1], tree.id);
  }

  // OSM tree rows place one tree every 8 m along the way (§8.3.7).
  for (const row of document.features.treeRows) {
    if (field.count >= limit) break;

    const points: Array<{ easting: number; northing: number; longitude: number; latitude: number }> = [];
    let broken = false;
    for (const [longitude, latitude] of row.coordinates) {
      const projected = options.project(longitude, latitude);
      if (!projected) {
        broken = true;
        break;
      }
      points.push({ easting: projected[0], northing: projected[1], longitude, latitude });
    }
    if (broken || points.length < 2) continue;

    const spacing = TREE_ROW_SPACING_M * options.horizontalUnitsPerMeter;
    let sample = 0;
    for (let index = 0; index < points.length - 1; index += 1) {
      const a = points[index];
      const b = points[index + 1];
      const length = Math.hypot(b.easting - a.easting, b.northing - a.northing);
      if (length < 1e-6) continue;

      for (let travelled = 0; travelled < length - 1e-6; travelled += spacing) {
        const t = travelled / length;
        pushTree(
          field,
          options,
          a.longitude + (b.longitude - a.longitude) * t,
          a.latitude + (b.latitude - a.latitude) * t,
          `${row.id}#${sample}`,
        );
        sample += 1;
        if (field.count >= limit) break;
      }
      if (field.count >= limit) break;
    }

    if (field.count < limit) {
      const last = points[points.length - 1];
      pushTree(field, options, last.longitude, last.latitude, `${row.id}#${sample}`);
    }
  }

  return field;
}

const TERRAIN_LOW: [number, number, number] = [0.31, 0.4, 0.28];
const TERRAIN_HIGH: [number, number, number] = [0.52, 0.49, 0.41];

function terrainColour(t: number): [number, number, number] {
  const ratio = clamp(t, 0, 1);
  return [
    TERRAIN_LOW[0] + (TERRAIN_HIGH[0] - TERRAIN_LOW[0]) * ratio,
    TERRAIN_LOW[1] + (TERRAIN_HIGH[1] - TERRAIN_LOW[1]) * ratio,
    TERRAIN_LOW[2] + (TERRAIN_HIGH[2] - TERRAIN_LOW[2]) * ratio,
  ];
}

export interface TerrainGridMeshOptions {
  /** Skip cells whose world-space centre is rejected (used for the outer hole). */
  keepCell?: (centerE: number, centerN: number) => boolean;
  /** Per-vertex alpha in world space; used for the outer seam fade. */
  vertexAlpha?: (worldE: number, worldN: number) => number;
  sinkMeters?: number;
}

export function buildTerrainMesh(
  terrain: ContextTerrainSource,
  options: Pick<
    BuildContextGeometryOptions,
    'document' | 'project' | 'toWorld' | 'verticalMetersPerUnit' | 'fallbackElevation'
  >,
  meshOptions: TerrainGridMeshOptions = {},
): ContextMeshData | null {
  if (terrain.width < 2 || terrain.height < 2) return null;

  const stepX = Math.max(1, Math.ceil(terrain.width / MAX_TERRAIN_GRID));
  const stepY = Math.max(1, Math.ceil(terrain.height / MAX_TERRAIN_GRID));
  const columns: number[] = [];
  const rows: number[] = [];
  for (let x = 0; x < terrain.width; x += stepX) columns.push(x);
  if (columns[columns.length - 1] !== terrain.width - 1) columns.push(terrain.width - 1);
  for (let y = 0; y < terrain.height; y += stepY) rows.push(y);
  if (rows[rows.length - 1] !== terrain.height - 1) rows.push(terrain.height - 1);

  const mesh = emptyMesh();
  const vertexIndex = new Map<string, number>();
  const [west, south, east, north] = terrain.bboxWgs84;

  for (const y of rows) {
    const latitude = north - (y / Math.max(1, terrain.height - 1)) * (north - south);
    for (const x of columns) {
      const longitude = west + (x / Math.max(1, terrain.width - 1)) * (east - west);
      const point = options.project(longitude, latitude);
      if (!point) {
        vertexIndex.set(`${x}:${y}`, -1);
        continue;
      }
      const heightMeters = terrain.heightsM[y * terrain.width + x];
      const sinkMeters = meshOptions.sinkMeters ?? TERRAIN_SINK_M;
      const elevation = (heightMeters + options.document.datumOffsetM) / options.verticalMetersPerUnit
        - sinkMeters / options.verticalMetersPerUnit;
      const world = options.toWorld(point[0], point[1], elevation);
      vertexIndex.set(`${x}:${y}`, mesh.positions.length / 3);
      mesh.positions.push(...world);
      const range = Math.max(1e-6, terrain.maxM - terrain.minM);
      const alpha = meshOptions.vertexAlpha?.(world[0], world[2]) ?? 1;
      pushColour(mesh.colors, terrainColour((heightMeters - terrain.minM) / range), 1, clamp(alpha, 0, 1));
    }
  }

  for (let yIndex = 0; yIndex < rows.length - 1; yIndex += 1) {
    for (let xIndex = 0; xIndex < columns.length - 1; xIndex += 1) {
      const x0 = columns[xIndex];
      const x1 = columns[xIndex + 1];
      const y0 = rows[yIndex];
      const y1 = rows[yIndex + 1];
      const a = vertexIndex.get(`${x0}:${y0}`) ?? -1;
      const b = vertexIndex.get(`${x1}:${y0}`) ?? -1;
      const c = vertexIndex.get(`${x1}:${y1}`) ?? -1;
      const d = vertexIndex.get(`${x0}:${y1}`) ?? -1;
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;

      const pointA = mesh.positions.slice(a * 3, a * 3 + 3) as ContextWorldPoint;
      const pointB = mesh.positions.slice(b * 3, b * 3 + 3) as ContextWorldPoint;
      const pointC = mesh.positions.slice(c * 3, c * 3 + 3) as ContextWorldPoint;
      const pointD = mesh.positions.slice(d * 3, d * 3 + 3) as ContextWorldPoint;
      if (meshOptions.keepCell) {
        const centerE = (pointA[0] + pointB[0] + pointC[0] + pointD[0]) / 4;
        const centerN = (pointA[2] + pointB[2] + pointC[2] + pointD[2]) / 4;
        if (!meshOptions.keepCell(centerE, centerN)) continue;
      }
      const cross = (pointB[2] - pointA[2]) * (pointC[0] - pointA[0])
        - (pointB[0] - pointA[0]) * (pointC[2] - pointA[2]);
      if (cross < 0) {
        mesh.indices.push(a, c, b, a, d, c);
      } else {
        mesh.indices.push(a, b, c, a, c, d);
      }
    }
  }

  return mesh.indices.length > 0 ? mesh : null;
}

/**
 * The outer DEM tier is a separate mesh with a hole over the inner tier. It
 * keeps a 40 m overlap band so the two tiers never crack, and sits slightly
 * lower so the inner mesh always wins the depth test.
 */
export function buildOuterTerrainMesh(
  outer: ContextTerrainSource,
  innerBboxWgs84: [number, number, number, number] | null,
  options: Pick<
    BuildContextGeometryOptions,
    'document' | 'project' | 'toWorld' | 'verticalMetersPerUnit' | 'horizontalUnitsPerMeter' | 'fallbackElevation'
  >,
  overlapMeters = TERRAIN_SEAM_OVERLAP_M,
): ContextMeshData | null {
  let keepCell: ((centerE: number, centerN: number) => boolean) | undefined;
  let vertexAlpha: ((worldE: number, worldN: number) => number) | undefined;

  if (innerBboxWgs84) {
    const [west, south, east, north] = innerBboxWgs84;
    const corners = [
      options.project(west, south),
      options.project(east, south),
      options.project(east, north),
      options.project(west, north),
    ].filter((point): point is [number, number] => Boolean(point));

    if (corners.length === 4) {
      const minE = Math.min(...corners.map(([easting]) => easting));
      const maxE = Math.max(...corners.map(([easting]) => easting));
      const minN = Math.min(...corners.map(([, northing]) => northing));
      const maxN = Math.max(...corners.map(([, northing]) => northing));
      const pad = Math.max(0, overlapMeters) * options.horizontalUnitsPerMeter;
      keepCell = (centerE, centerN) => !(
        centerE > minE + pad
        && centerE < maxE - pad
        && centerN > minN + pad
        && centerN < maxN - pad
      );
      // The outer tier stays opaque at the seam and fades out beneath the
      // inner tier so its 40 m overlap band cannot bleed through.
      const band = Math.max(1, pad);
      vertexAlpha = (worldE, worldN) => {
        const outside = Math.max(minE - worldE, worldE - maxE, minN - worldN, worldN - maxN);
        const inside = Math.max(0, -outside);
        return clamp(1 - inside / band, 0, 1);
      };
    }
  }

  return buildTerrainMesh(outer, options, {
    keepCell,
    vertexAlpha,
    sinkMeters: TERRAIN_SINK_M + TERRAIN_OUTER_EXTRA_SINK_M,
  });
}

export function buildContextGeometry(options: BuildContextGeometryOptions): ContextSceneGeometry {
  const { document, layers } = options;

  const buildings = layers.buildings
    ? buildBuildings(document, options)
    : { ...emptyMesh(), count: 0, skipped: 0 };

  const roads = layers.roads
    ? (() => {
      // Rebuild each corridor with its own width class.
      const mesh = emptyMesh();
      let count = 0;
      for (const road of document.features.roads) {
        const vertexOffset = mesh.positions.length / 3;
        const one = buildLines([road], options, widthMetersForRoad(road.kind), [0.19, 0.2, 0.22], 0.07);
        mesh.positions.push(...one.positions);
        mesh.colors.push(...one.colors);
        mesh.indices.push(...one.indices.map(index => index + vertexOffset));
        if (one.count > 0) count += 1;
      }
      return { ...mesh, count };
    })()
    : { ...emptyMesh(), count: 0 };

  const rail = layers.roads
    ? buildLines(document.features.rail, options, 2.6, [0.27, 0.26, 0.25], 0.08)
    : { ...emptyMesh(), count: 0 };

  const barriers = layers.barriers
    ? buildBarriers(document.features.barriers, options)
    : { ...emptyMesh(), count: 0 };

  const water = layers.water
    ? buildPolygons(document.features.water, options, [0.24, 0.42, 0.52], 0.05)
    : { ...emptyMesh(), count: 0 };

  // Landuse fills are the ground-cover half of the context tree layer.
  const landuse = layers.trees
    ? buildPolygons(document.features.landuse, options, landuseColour, 0.04)
    : { ...emptyMesh(), count: 0 };

  const trees = layers.trees
    ? buildTrees(document, options)
    : { positions: [], heights: [], radii: [], count: 0 };

  return {
    buildings,
    roads: {
      positions: [...roads.positions, ...rail.positions],
      indices: [
        ...roads.indices,
        ...rail.indices.map(index => index + roads.positions.length / 3),
      ],
      colors: [...roads.colors, ...rail.colors],
      count: roads.count + rail.count,
    },
    barriers,
    water,
    landuse,
    trees,
    terrain: layers.terrain && options.terrain
      ? buildTerrainMesh(options.terrain, options)
      : null,
    outerTerrain: layers.terrain && options.outerTerrain
      ? buildOuterTerrainMesh(options.outerTerrain, options.terrain?.bboxWgs84 ?? null, options)
      : null,
  };
}
