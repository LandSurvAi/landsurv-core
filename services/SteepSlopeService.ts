import {
  SurveyLine,
  SteepSlopeBand,
  SteepSlopeComponentSummary,
  SteepSlopeRunResult,
  SteepSlopeRunSettings,
  SteepSlopeTriangleSummary,
  TinSurface,
} from '../types.ts';

interface TriangleMetrics {
  triangleIndex: number;
  slopePercent: number;
  minElevation: number;
  maxElevation: number;
  centroidX: number;
  centroidY: number;
  centroidZ: number;
  gradX: number;
  gradY: number;
  bandId: string | null;
}

interface ComponentBuild {
  id: string;
  triangleIndices: number[];
  minElevation: number;
  maxElevation: number;
  verticalSpan: number;
  linearSpan: number;
  kept: boolean;
}

const DEFAULT_BANDS: SteepSlopeBand[] = [
  { id: 'ss-0-15', minPercent: 0, maxPercent: 15, color: '#10b981', layerName: 'SS_0_15' },
  { id: 'ss-15-30', minPercent: 15, maxPercent: 30, color: '#f59e0b', layerName: 'SS_15_30' },
  { id: 'ss-30-plus', minPercent: 30, maxPercent: Number.POSITIVE_INFINITY, color: '#ef4444', layerName: 'SS_30_PLUS' },
];

const EPSILON = 1e-9;

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function classifyBand(slopePercent: number, bands: SteepSlopeBand[]): string | null {
  for (const band of bands) {
    if (slopePercent >= band.minPercent && slopePercent < band.maxPercent) {
      return band.id;
    }
  }

  if (bands.length > 0 && slopePercent === bands[bands.length - 1].maxPercent) {
    return bands[bands.length - 1].id;
  }

  return null;
}

function computeTriangleSlopeData(tin: TinSurface, triangle: [number, number, number]): { slopePercent: number; gradX: number; gradY: number } {
  const [ia, ib, ic] = triangle;
  const a = tin.vertices[ia];
  const b = tin.vertices[ib];
  const c = tin.vertices[ic];

  const ux = b.easting - a.easting;
  const uy = b.northing - a.northing;
  const uz = b.elevation - a.elevation;

  const vx = c.easting - a.easting;
  const vy = c.northing - a.northing;
  const vz = c.elevation - a.elevation;

  // Normal of triangle plane from cross product u x v.
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;

  if (Math.abs(nz) < EPSILON) {
    return { slopePercent: Number.POSITIVE_INFINITY, gradX: 0, gradY: 0 };
  }

  const dzdx = -nx / nz;
  const dzdy = -ny / nz;
  const riseOverRun = Math.hypot(dzdx, dzdy);
  const gradMag = Math.hypot(dzdx, dzdy);

  if (gradMag < EPSILON) {
    return { slopePercent: riseOverRun * 100, gradX: 0, gradY: 0 };
  }

  return {
    slopePercent: riseOverRun * 100,
    gradX: dzdx / gradMag,
    gradY: dzdy / gradMag,
  };
}

function computeTriangleMetrics(tin: TinSurface, bands: SteepSlopeBand[]): TriangleMetrics[] {
  return tin.triangles.map((triangle, triangleIndex) => {
    const [ia, ib, ic] = triangle;
    const va = tin.vertices[ia];
    const vb = tin.vertices[ib];
    const vc = tin.vertices[ic];
    const za = va.elevation;
    const zb = vb.elevation;
    const zc = vc.elevation;
    const minElevation = Math.min(za, zb, zc);
    const maxElevation = Math.max(za, zb, zc);
    const slopeData = computeTriangleSlopeData(tin, triangle);
    const slopePercent = slopeData.slopePercent;
    const bandId = classifyBand(slopePercent, bands);

    return {
      triangleIndex,
      slopePercent,
      minElevation,
      maxElevation,
      centroidX: (va.easting + vb.easting + vc.easting) / 3,
      centroidY: (va.northing + vb.northing + vc.northing) / 3,
      centroidZ: (za + zb + zc) / 3,
      gradX: slopeData.gradX,
      gradY: slopeData.gradY,
      bandId,
    };
  });
}

function buildTriangleAdjacency(tin: TinSurface): Map<number, Set<number>> {
  const adjacency = new Map<number, Set<number>>();
  const edgeOwners = new Map<string, number[]>();

  for (let i = 0; i < tin.triangles.length; i++) {
    adjacency.set(i, new Set<number>());
    const [a, b, c] = tin.triangles[i];

    for (const [u, v] of [[a, b], [b, c], [c, a]] as Array<[number, number]>) {
      const key = edgeKey(u, v);
      const owners = edgeOwners.get(key);
      if (!owners) {
        edgeOwners.set(key, [i]);
      } else {
        owners.push(i);
      }
    }
  }

  for (const owners of edgeOwners.values()) {
    if (owners.length < 2) continue;
    for (let i = 0; i < owners.length; i++) {
      for (let j = i + 1; j < owners.length; j++) {
        adjacency.get(owners[i])?.add(owners[j]);
        adjacency.get(owners[j])?.add(owners[i]);
      }
    }
  }

  return adjacency;
}

function buildComponents(
  metrics: TriangleMetrics[],
  adjacency: Map<number, Set<number>>,
  bands: SteepSlopeBand[],
  minComponentLinearSpan: number,
): { components: ComponentBuild[]; triangleToComponent: Map<number, string> } {
  const components: ComponentBuild[] = [];
  const triangleToComponent = new Map<number, string>();
  const visited = new Set<number>();

  // The gentlest band (minPercent === 0) represents the background terrain. It
  // is always kept and is never subject to small-outlier removal. Every steeper
  // band is evaluated INDEPENDENTLY: regions are grouped within a single band,
  // and small non-continuous outliers are removed band-by-band (per range).
  let gentleBandId: string | null = null;
  let lowestMin = Number.POSITIVE_INFINITY;
  for (const band of bands) {
    if (band.minPercent < lowestMin) {
      lowestMin = band.minPercent;
      gentleBandId = band.minPercent <= EPSILON ? band.id : null;
    }
  }

  for (const metric of metrics) {
    if (metric.bandId === null || visited.has(metric.triangleIndex)) continue;

    const seedBandId = metric.bandId;
    const seedIsSteep = seedBandId !== gentleBandId;

    const queue = [metric.triangleIndex];
    const triangleIndices: number[] = [];
    let minElevation = Number.POSITIVE_INFINITY;
    let maxElevation = Number.NEGATIVE_INFINITY;

    while (queue.length > 0) {
      const current = queue.pop()!;
      if (visited.has(current)) continue;

      const currentMetric = metrics[current];
      if (!currentMetric || currentMetric.bandId === null) continue;
      // Group strictly within a single slope band (per-range evaluation).
      if (currentMetric.bandId !== seedBandId) continue;

      visited.add(current);
      triangleIndices.push(current);
      minElevation = Math.min(minElevation, currentMetric.minElevation);
      maxElevation = Math.max(maxElevation, currentMetric.maxElevation);

      const neighbors = adjacency.get(current);
      if (!neighbors) continue;

      // Full edge-adjacency growth within the band — do not fragment terrain.
      for (const neighbor of neighbors) {
        if (visited.has(neighbor)) continue;
        const neighborMetric = metrics[neighbor];
        if (!neighborMetric || neighborMetric.bandId === null) continue;
        if (neighborMetric.bandId !== seedBandId) continue;
        queue.push(neighbor);
      }
    }

    if (triangleIndices.length === 0) continue;

    const verticalSpan = maxElevation - minElevation;

    // Gentle background terrain is always kept. A steep region is retained only
    // if it forms a CONNECTED RUN OF MULTIPLE TRIANGLES that together descend at
    // least `minComponentLinearSpan` feet of elevation. We measure this with the
    // span of triangle CENTROID elevations (not vertex elevations):
    //   - A lone steep triangle has a single centroid -> span 0 -> always
    //     removed, no matter how steep. This fixes the 30%+ band, where a single
    //     steep triangle's vertices alone could clear 6 ft and never get culled.
    //   - The 6 ft must be accumulated across several stacked triangles stepping
    //     down the slope, which is exactly the "continuous multi-triangle run".
    //   - It is band-independent, so 30%+ shards are filtered like 15-30% ones.
    let linearSpan = verticalSpan;
    let kept = true;
    if (seedIsSteep) {
      let minCentroidZ = Number.POSITIVE_INFINITY;
      let maxCentroidZ = Number.NEGATIVE_INFINITY;
      for (const idx of triangleIndices) {
        const cz = metrics[idx]?.centroidZ;
        if (cz === undefined) continue;
        if (cz < minCentroidZ) minCentroidZ = cz;
        if (cz > maxCentroidZ) maxCentroidZ = cz;
      }
      const centroidSpan = (Number.isFinite(minCentroidZ) && Number.isFinite(maxCentroidZ))
        ? maxCentroidZ - minCentroidZ
        : 0;
      linearSpan = centroidSpan;
      kept = triangleIndices.length >= 2 && centroidSpan >= minComponentLinearSpan;
    }

    const componentId = `comp-${components.length + 1}`;
    for (const triangleIndex of triangleIndices) {
      triangleToComponent.set(triangleIndex, componentId);
    }

    components.push({
      id: componentId,
      triangleIndices,
      minElevation,
      maxElevation,
      verticalSpan,
      linearSpan,
      kept,
    });
  }

  return { components, triangleToComponent };
}

export function defaultSteepSlopeSettings(partial: Partial<SteepSlopeRunSettings> = {}): SteepSlopeRunSettings {
  const minLinear = partial.minComponentLinearSpan ?? partial.minComponentVerticalSpan ?? 6;
  return {
    sourceTinId: partial.sourceTinId,
    includeBoundaryId: partial.includeBoundaryId ?? null,
    minComponentLinearSpan: minLinear,
    minComponentVerticalSpan: minLinear,
    bands: partial.bands && partial.bands.length > 0 ? partial.bands : DEFAULT_BANDS,
  };
}

export function runSteepSlopeAnalysis(
  tin: TinSurface,
  settingsInput: Partial<SteepSlopeRunSettings> = {},
): SteepSlopeRunResult {
  const settings = defaultSteepSlopeSettings(settingsInput);
  const metrics = computeTriangleMetrics(tin, settings.bands);
  const adjacency = buildTriangleAdjacency(tin);
  const { components, triangleToComponent } = buildComponents(
    metrics,
    adjacency,
    settings.bands,
    settings.minComponentLinearSpan ?? settings.minComponentVerticalSpan ?? 6,
  );

  const componentMap = new Map<string, ComponentBuild>();
  for (const component of components) {
    componentMap.set(component.id, component);
  }

  const triangleSummaries: SteepSlopeTriangleSummary[] = [];
  let keptTriangleCount = 0;
  let removedTriangleCount = 0;

  for (const metric of metrics) {
    if (metric.bandId === null) continue;
    const componentId = triangleToComponent.get(metric.triangleIndex);
    if (!componentId) continue;

    const component = componentMap.get(componentId);
    if (!component) continue;

    if (component.kept) keptTriangleCount += 1;
    else removedTriangleCount += 1;

    triangleSummaries.push({
      triangleIndex: metric.triangleIndex,
      slopePercent: metric.slopePercent,
      componentId,
      bandId: metric.bandId,
    });
  }

  const componentSummaries: SteepSlopeComponentSummary[] = components.map(component => ({
    id: component.id,
    triangleCount: component.triangleIndices.length,
    minElevation: component.minElevation,
    maxElevation: component.maxElevation,
    verticalSpan: component.verticalSpan,
    linearSpan: component.linearSpan,
    kept: component.kept,
  }));

  return {
    id: `steep-slope-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: `Steep Slope ${new Date().toLocaleString()}`,
    createdAt: new Date().toISOString(),
    settings,
    sourceTinId: settings.sourceTinId ?? tin.id,
    analyzedTriangleCount: metrics.filter(m => m.bandId !== null).length,
    keptTriangleCount,
    removedTriangleCount,
    components: componentSummaries,
    triangles: triangleSummaries,
  };
}

interface SlopeFieldPoint {
  x: number;
  y: number;
  z: number;
  /** Smooth slope (%) carried by this point, used to cut band edges. */
  slope: number;
}

/**
 * Build a smooth slope (%) value at every TIN vertex from area-weighted
 * adjacent face normals.
 *
 * A TIN face has one constant slope, so classifying whole faces makes every
 * slope-band edge follow a triangle chord. On steep terrain those chords cut
 * between contours and the band shapes read as shifted away from the terrain.
 * Interpolating this vertex field lets each face be cut at the exact band
 * threshold, so band edges run with the contours instead of the triangulation.
 */
export function computeVertexSlopePercents(tin: TinSurface): number[] {
  const nx = new Float64Array(tin.vertices.length);
  const ny = new Float64Array(tin.vertices.length);
  const nz = new Float64Array(tin.vertices.length);

  for (const [ia, ib, ic] of tin.triangles) {
    const a = tin.vertices[ia];
    const b = tin.vertices[ib];
    const c = tin.vertices[ic];
    if (!a || !b || !c) continue;

    const ux = b.easting - a.easting;
    const uy = b.northing - a.northing;
    const uz = b.elevation - a.elevation;
    const vx = c.easting - a.easting;
    const vy = c.northing - a.northing;
    const vz = c.elevation - a.elevation;

    let fx = uy * vz - uz * vy;
    let fy = uz * vx - ux * vz;
    let fz = ux * vy - uy * vx;
    if (!Number.isFinite(fx) || !Number.isFinite(fy) || !Number.isFinite(fz)) continue;
    // Face normals inherit the triangle winding; flip so every contribution
    // points upward before averaging.
    if (fz < 0) {
      fx = -fx;
      fy = -fy;
      fz = -fz;
    }
    // Cross-product magnitude is proportional to face area, so plain sums are
    // area weighted and a single large flat face dominates a small steep face.
    for (const idx of [ia, ib, ic]) {
      nx[idx] += fx;
      ny[idx] += fy;
      nz[idx] += fz;
    }
  }

  return tin.vertices.map((_, i) => {
    if (Math.abs(nz[i]) < EPSILON) return 0;
    const gradient = Math.hypot(nx[i], ny[i]) / Math.abs(nz[i]);
    return Number.isFinite(gradient) ? gradient * 100 : 0;
  });
}

/**
 * Clip a polygon against a slope threshold. The interpolation is exact for
 * the linear slope field carried by a single TIN triangle, and both sides of
 * a shared TIN edge receive identical boundary points so fills meet cleanly.
 */
function clipSlopePolygon(
  polygon: SlopeFieldPoint[],
  threshold: number,
  keep: 'above' | 'below',
): SlopeFieldPoint[] {
  if (polygon.length === 0) return [];
  const isInside = (p: SlopeFieldPoint) =>
    keep === 'above' ? p.slope >= threshold : p.slope < threshold;

  const out: SlopeFieldPoint[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i];
    const q = polygon[(i + 1) % polygon.length];
    const pIn = isInside(p);
    const qIn = isInside(q);
    if (pIn) out.push(p);
    if (pIn !== qIn) {
      const ds = q.slope - p.slope;
      if (Math.abs(ds) > 1e-12) {
        const t = (threshold - p.slope) / ds;
        out.push({
          x: p.x + (q.x - p.x) * t,
          y: p.y + (q.y - p.y) * t,
          z: p.z + (q.z - p.z) * t,
          slope: threshold,
        });
      }
    }
  }
  return out;
}

/** Drop coincident vertices that a clip through an existing vertex can create. */
function cleanSlopePolygon(polygon: SlopeFieldPoint[]): SlopeFieldPoint[] {
  const out: SlopeFieldPoint[] = [];
  for (const p of polygon) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 1e-9) out.push(p);
  }
  if (out.length > 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 1e-9) out.pop();
  }
  return out;
}

/** Portion of one triangle whose interpolated slope falls inside `band`. */
function triangleBandPiece(
  triangle: [SlopeFieldPoint, SlopeFieldPoint, SlopeFieldPoint],
  band: SteepSlopeBand,
): SlopeFieldPoint[] {
  let polygon: SlopeFieldPoint[] = [...triangle];
  if (Number.isFinite(band.minPercent) && band.minPercent > 0) {
    polygon = clipSlopePolygon(polygon, band.minPercent, 'above');
  }
  if (polygon.length >= 3 && Number.isFinite(band.maxPercent)) {
    polygon = clipSlopePolygon(polygon, band.maxPercent, 'below');
  }
  polygon = cleanSlopePolygon(polygon);
  return polygon.length >= 3 ? polygon : [];
}

/** Render-time options for turning a run into canvas fill geometry. */
export interface SteepSlopeRenderOptions {
  /**
   * Repaint filtered components with the band of their overwhelming kept
   * neighbors so minimum-span culling cannot punch holes in the band fills.
   * Default true.
   */
  healCulledComponents?: boolean;
  /**
   * Also emit the raw classification of filtered components as hidden
   * `steep-slope-preview` fill geometry for the UI's pre-cull overlay option.
   * Default false.
   */
  includePreCullOverlay?: boolean;
}

/**
 * Decide which band each filtered component should be healed into.
 *
 * Every kept triangle seeds a multi-source BFS across the mesh. Each filtered
 * triangle therefore receives the band of its nearest kept neighbor, and each
 * filtered component is repainted with the band that wins a majority of its
 * triangles. That is the "overwhelming neighbor" rule: an isolated steep shard
 * is absorbed by the surrounding terrain instead of leaving a hole.
 */
function resolveHealedComponentBands(
  tin: TinSurface,
  run: SteepSlopeRunResult,
): Map<string, string> {
  const componentKept = new Map<string, boolean>();
  for (const component of run.components) componentKept.set(component.id, component.kept);

  const bandByTriangle = new Map<number, string>();
  for (const tri of run.triangles) bandByTriangle.set(tri.triangleIndex, tri.bandId);

  const adjacency = buildTriangleAdjacency(tin);
  const nearestKeptBand = new Map<number, string>();
  const queue: number[] = [];

  for (const tri of run.triangles) {
    if (!componentKept.get(tri.componentId)) continue;
    nearestKeptBand.set(tri.triangleIndex, tri.bandId);
    queue.push(tri.triangleIndex);
  }

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const bandId = nearestKeptBand.get(current);
    if (!bandId) continue;
    const neighbors = adjacency.get(current);
    if (!neighbors) continue;
    for (const neighbor of neighbors) {
      if (nearestKeptBand.has(neighbor)) continue;
      if (!bandByTriangle.has(neighbor)) continue;
      nearestKeptBand.set(neighbor, bandId);
      queue.push(neighbor);
    }
  }

  // Majority vote per filtered component, deterministic by band order.
  const tallyByComponent = new Map<string, Map<string, number>>();
  const bandsPerComponent = new Map<string, Map<string, number>>();
  for (const tri of run.triangles) {
    const bandId = bandByTriangle.get(tri.triangleIndex);
    if (!bandId) continue;

    let rawTally = bandsPerComponent.get(tri.componentId);
    if (!rawTally) {
      rawTally = new Map<string, number>();
      bandsPerComponent.set(tri.componentId, rawTally);
    }
    rawTally.set(bandId, (rawTally.get(bandId) ?? 0) + 1);

    if (componentKept.get(tri.componentId)) continue;
    const nearestBandId = nearestKeptBand.get(tri.triangleIndex);
    if (!nearestBandId) continue;

    let tally = tallyByComponent.get(tri.componentId);
    if (!tally) {
      tally = new Map<string, number>();
      tallyByComponent.set(tri.componentId, tally);
    }
    tally.set(nearestBandId, (tally.get(nearestBandId) ?? 0) + 1);
  }

  const bandOrder = new Map<string, number>();
  run.settings.bands.forEach((band, index) => bandOrder.set(band.id, index));

  const pickDominant = (tally: Map<string, number> | undefined): string | null => {
    if (!tally) return null;
    let bestBandId: string | null = null;
    let bestCount = -1;
    let bestOrder = Number.POSITIVE_INFINITY;
    for (const [bandId, count] of tally) {
      const order = bandOrder.get(bandId) ?? Number.POSITIVE_INFINITY;
      if (count > bestCount || (count === bestCount && order < bestOrder)) {
        bestBandId = bandId;
        bestCount = count;
        bestOrder = order;
      }
    }
    return bestBandId;
  };

  const healed = new Map<string, string>();
  for (const component of run.components) {
    if (component.kept) continue;
    const bandId = pickDominant(tallyByComponent.get(component.id))
      // Every component was filtered (no kept seed reachable). Fall back to the
      // component's own dominant raw band so the surface is still fully filled.
      ?? pickDominant(bandsPerComponent.get(component.id));
    if (bandId) healed.set(component.id, bandId);
  }

  return healed;
}

function pushFillTriangle(
  out: SurveyLine[],
  id: string,
  band: SteepSlopeBand,
  type: SurveyLine['type'],
  points: [SlopeFieldPoint, SlopeFieldPoint, SlopeFieldPoint],
  hidden?: boolean,
): void {
  const [p0, p1, p2] = points;
  const area2 = (p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y);
  if (Math.abs(area2) < 1e-9) return;

  out.push({
    id: `ss-fill-${id}`,
    from: `ss-${id}-a`,
    to: `ss-${id}-b`,
    type,
    layer: band.layerName,
    color: band.color,
    lineType: 'CONTINUOUS',
    fromPt: { x: p0.x, y: p0.y, z: p0.z },
    toPt: { x: p1.x, y: p1.y, z: p1.z },
    fillPath: [
      { x: p0.x, y: p0.y, z: p0.z },
      { x: p1.x, y: p1.y, z: p1.z },
      { x: p2.x, y: p2.y, z: p2.z },
    ],
    ...(hidden ? { hidden: true } : {}),
  });
}

export function steepSlopeRunToSurveyLines(
  tin: TinSurface,
  run: SteepSlopeRunResult,
  options: SteepSlopeRenderOptions = {},
): SurveyLine[] {
  const componentKept = new Map<string, boolean>();
  for (const component of run.components) componentKept.set(component.id, component.kept);

  const bandById = new Map<string, SteepSlopeBand>();
  for (const band of run.settings.bands) bandById.set(band.id, band);

  const healedBandByComponent = options.healCulledComponents === false
    ? new Map<string, string>()
    : resolveHealedComponentBands(tin, run);

  const vertexSlopes = computeVertexSlopePercents(tin);
  const fillTriangles: SurveyLine[] = [];
  let pieceSequence = 0;

  const triangleCorners = (triangleIndex: number, withSlopes: boolean): [SlopeFieldPoint, SlopeFieldPoint, SlopeFieldPoint] | null => {
    const t = tin.triangles[triangleIndex];
    if (!t) return null;
    const aV = tin.vertices[t[0]];
    const bV = tin.vertices[t[1]];
    const cV = tin.vertices[t[2]];
    if (!aV || !bV || !cV) return null;
    return [
      { x: aV.easting, y: aV.northing, z: aV.elevation, slope: withSlopes ? (vertexSlopes[t[0]] ?? 0) : 0 },
      { x: bV.easting, y: bV.northing, z: bV.elevation, slope: withSlopes ? (vertexSlopes[t[1]] ?? 0) : 0 },
      { x: cV.easting, y: cV.northing, z: cV.elevation, slope: withSlopes ? (vertexSlopes[t[2]] ?? 0) : 0 },
    ];
  };

  for (const tri of run.triangles) {
    const t = tin.triangles[tri.triangleIndex];
    if (!t) continue;

    if (!componentKept.get(tri.componentId)) {
      // Heal a filtered component by repainting the entire face in the band of
      // its overwhelmed neighbors. No slope clipping here: the point is to
      // close the hole, not to re-classify the removed noise.
      const healedBandId = healedBandByComponent.get(tri.componentId);
      const healedBand = healedBandId ? bandById.get(healedBandId) : undefined;
      const corners = healedBand ? triangleCorners(tri.triangleIndex, false) : null;
      if (healedBand && corners) {
        pushFillTriangle(
          fillTriangles,
          `${run.id}-heal-${tri.triangleIndex}`,
          healedBand,
          'steep-slope',
          corners,
        );
      }
      continue;
    }

    const corners = triangleCorners(tri.triangleIndex, true);
    if (!corners) continue;

    // Partition the whole face by the smooth slope field. Emitting every band
    // piece (not just the face's own band) keeps adjacent bands watertight at
    // shared edges and removes the old triangle-sized band steps.
    for (const band of run.settings.bands) {
      const piece = triangleBandPiece(corners, band);
      if (piece.length < 3) continue;

      for (let i = 1; i < piece.length - 1; i++) {
        const pieceId = `${run.id}-${tri.triangleIndex}-${band.id}-${pieceSequence++}`;
        pushFillTriangle(
          fillTriangles,
          pieceId,
          band,
          'steep-slope',
          [piece[0], piece[i], piece[i + 1]],
        );
      }
    }
  }

  if (options.includePreCullOverlay) {
    // Raw classification of the components culling removed, emitted as hidden
    // translucent geometry. Kept faces already render identically, so these
    // fills restore the complete pre-cull picture when overlaid on the healed
    // result. The panel's overlay option toggles these lines.
    for (const tri of run.triangles) {
      if (componentKept.get(tri.componentId)) continue;
      const band = bandById.get(tri.bandId);
      if (!band) continue;
      const corners = triangleCorners(tri.triangleIndex, false);
      if (!corners) continue;
      pushFillTriangle(
        fillTriangles,
        `${run.id}-pre-${tri.triangleIndex}`,
        band,
        'steep-slope-preview',
        corners,
        true,
      );
    }
  }

  return fillTriangles;
}
