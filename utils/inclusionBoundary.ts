import proj4 from 'proj4';
import type { SurveyLine, SurveyPoint } from '../types.ts';
import { initProjections, projectionProj4Key } from './projections.ts';
import { resolveArcGeometry } from './offsetGeometry.ts';

/**
 * Inclusion boundary recognition.
 *
 * A drawn/shrinkwrapped inclusion segment can carry both a point reference
 * (`from`/`to`) and a cached coordinate (`fromPt`/`toPt`). The canvas resolves
 * the point reference first, so the visible line follows the live point when it
 * is edited. Every recognizer must do the same: cached coordinates are only a
 * fallback for imported linework whose point no longer exists.
 *
 * Bounds are computed from every vertex, not just the south-west/north-east
 * corners. State Plane axes are rotated relative to lon/lat, so reprojecting
 * two corners can leave part of the boundary outside the query bbox.
 */

export interface SurveyEndpoint {
  x: number;
  y: number;
  z?: number;
}

export type SurveyPointLookup = ReadonlyMap<
  string,
  Pick<SurveyPoint, 'easting' | 'northing' | 'elevation'>
>;

export type InclusionBounds = [number, number, number, number];

export interface InclusionSegment {
  line: SurveyLine;
  a: SurveyEndpoint;
  b: SurveyEndpoint;
}

export interface InclusionRing {
  vertices: SurveyEndpoint[];
}

/** Create a stable id for one hand-drawn inclusion chain. */
export function createInclusionPolylineId(): string {
  return `inclusion_${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Convert selected canvas linework into one real managed inclusion group.
 * Every selected segment gets `type: 'inclusion'` and the same polyline id,
 * which is exactly what the inclusion manager, AOI chips, and clipping
 * engines recognize. Unselected lines and their grouping are untouched.
 */
export function convertSelectedLinesToInclusion(
  lines: readonly SurveyLine[],
  selectedLines: readonly SurveyLine[],
  polylineId: string,
): SurveyLine[] {
  const keyOf = (line: SurveyLine) => line.id || `${line.from}-${line.to}`;
  const selectedKeys = new Set(selectedLines.map(keyOf));
  if (selectedKeys.size === 0) return [...lines];

  return lines.map(line => {
    if (!selectedKeys.has(keyOf(line))) return line;
    return {
      ...line,
      type: 'inclusion',
      polylineId,
      hidden: undefined,
    };
  });
}

/**
 * Backfill group ids on inclusion linework drawn before the canvas stamped
 * them. Connected segments are kept together and separate boundaries stay
 * separate, so the AOI manager sees one entry per real boundary.
 */
export function assignMissingInclusionPolylineIds(
  lines: readonly SurveyLine[],
  points: readonly SurveyPoint[],
  createId: () => string,
  tolerance = 0.05,
): SurveyLine[] | null {
  const orphanIndices: number[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (line.type === 'inclusion' && !line.polylineId?.trim()) {
      orphanIndices.push(index);
    }
  }
  if (orphanIndices.length === 0) return null;

  const lookup = createSurveyPointLookup(points);
  const endpoints = orphanIndices.map(index => {
    const line = lines[index];
    return [
      resolveLineEndpoint(line, 'from', lookup),
      resolveLineEndpoint(line, 'to', lookup),
    ] as const;
  });

  const parent = orphanIndices.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    while (parent[index] !== index) {
      const next = parent[index];
      parent[index] = root;
      index = next;
    }
    return root;
  };
  const union = (a: number, b: number) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[rootB] = rootA;
  };

  for (let i = 0; i < endpoints.length; i++) {
    for (let j = i + 1; j < endpoints.length; j++) {
      const connected = endpoints[i].some(a =>
        a && endpoints[j].some(b =>
          b && Math.hypot(a.x - b.x, a.y - b.y) <= tolerance,
        ),
      );
      if (connected) union(i, j);
    }
  }

  const idByRoot = new Map<number, string>();
  const result = [...lines];
  for (let index = 0; index < orphanIndices.length; index++) {
    const root = find(index);
    let id = idByRoot.get(root);
    if (!id) {
      id = createId();
      idByRoot.set(root, id);
    }
    const lineIndex = orphanIndices[index];
    result[lineIndex] = { ...lines[lineIndex], polylineId: id };
  }
  return result;
}

export function createSurveyPointLookup(
  points: readonly SurveyPoint[],
): Map<string, SurveyPoint> {
  const lookup = new Map<string, SurveyPoint>();
  for (const point of points) {
    const raw = point?.pointNumber;
    if (typeof raw !== 'string' || raw.length === 0) continue;
    lookup.set(raw, point);
    const trimmed = raw.trim();
    if (trimmed && trimmed !== raw) lookup.set(trimmed, point);
  }
  return lookup;
}

/** Resolve one line end, preferring the live point over the cached coordinate. */
export function resolveLineEndpoint(
  line: Pick<SurveyLine, 'from' | 'to' | 'fromPt' | 'toPt'>,
  end: 'from' | 'to',
  lookup: SurveyPointLookup,
): SurveyEndpoint | null {
  const rawRef = end === 'from' ? line.from : line.to;
  if (typeof rawRef === 'string') {
    const ref = rawRef.trim();
    const point = ref ? lookup.get(ref) : undefined;
    if (
      point &&
      Number.isFinite(point.easting) &&
      Number.isFinite(point.northing)
    ) {
      return {
        x: point.easting,
        y: point.northing,
        z: Number.isFinite(point.elevation) ? point.elevation : 0,
      };
    }
  }

  const cached = end === 'from' ? line.fromPt : line.toPt;
  if (cached && Number.isFinite(cached.x) && Number.isFinite(cached.y)) {
    return {
      x: cached.x,
      y: cached.y,
      z: Number.isFinite(cached.z) ? cached.z : 0,
    };
  }
  return null;
}

/** All usable inclusion segments, optionally narrowed to one polyline group. */
/**
 * Angle step used when a curved inclusion segment is sampled. Matches the
 * hatch/area tracing step (7.5°) so clipping, fills and area labels follow the
 * same drawn curve instead of the chord.
 */
const ARC_SAMPLE_STEP_RADIANS = Math.PI / 24;
const MAX_ARC_SAMPLES = 96;

/**
 * Intermediate samples along one curved inclusion segment, start → end.
 *
 * Inclusion clipping used to read only a segment's endpoints, so a curved
 * inclusion boundary (arc, fillet, curve tool) clipped soils, parcels, flood
 * zones and TINs along its chord while the canvas drew the arc. Sampling the
 * same arc geometry the canvas renders keeps every consumer on the visible
 * linework.
 */
function sampleCurvedInclusionSegment(
  line: SurveyLine,
  a: SurveyEndpoint,
  b: SurveyEndpoint,
): SurveyEndpoint[] | null {
  if (!line.isCurve || line.isCircle) return null;
  if (!(line.curveRadius && line.curveRadius > 0)) return null;
  if (!(line.arcLength && line.arcLength > 0)) return null;

  const arc = resolveArcGeometry(
    { x: a.x, y: a.y },
    { x: b.x, y: b.y },
    {
      radius: line.curveRadius,
      arcLength: line.arcLength,
      center: line.circleCenter ? { x: line.circleCenter.x, y: line.circleCenter.y } : undefined,
      curveDirection: line.curveDirection,
      tangentBearing: line.tangentBearing,
      chordBearing: line.chordBearing,
      bearing: line.bearing,
    },
  );
  if (!arc || !(arc.centralAngle > 1e-6)) return null;

  const steps = Math.max(4, Math.min(MAX_ARC_SAMPLES, Math.ceil(arc.centralAngle / ARC_SAMPLE_STEP_RADIANS)));
  const path: SurveyEndpoint[] = [{ x: a.x, y: a.y, z: a.z }];
  for (let i = 1; i < steps; i++) {
    const theta = arc.isLeftCurve
      ? arc.startAngle + (arc.centralAngle * i) / steps
      : arc.startAngle - (arc.centralAngle * i) / steps;
    path.push({
      x: arc.center.x + arc.radius * Math.cos(theta),
      y: arc.center.y + arc.radius * Math.sin(theta),
      z: a.z,
    });
  }
  path.push({ x: b.x, y: b.y, z: b.z });
  return path;
}

/**
 * All usable inclusion segments, optionally narrowed to one polyline group.
 * Curved segments are subdivided along the drawn arc so ring stitching (and
 * therefore every clip, area and export) follows the curve, not its chord.
 */
export function resolveInclusionSegments(
  lines: readonly SurveyLine[],
  points: readonly SurveyPoint[],
  polylineId?: string | null,
): InclusionSegment[] {
  const lookup = createSurveyPointLookup(points);
  const segments: InclusionSegment[] = [];

  for (const line of lines) {
    if (line.type !== 'inclusion') continue;
    if (polylineId && line.polylineId !== polylineId) continue;

    const a = resolveLineEndpoint(line, 'from', lookup);
    const b = resolveLineEndpoint(line, 'to', lookup);
    if (!a || !b) continue;
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-9) continue;

    const path = sampleCurvedInclusionSegment(line, a, b);
    if (!path) {
      segments.push({ line, a, b });
      continue;
    }

    for (let i = 0; i < path.length - 1; i++) {
      const p1 = path[i];
      const p2 = path[i + 1];
      if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 1e-9) continue;
      segments.push({ line, a: p1, b: p2 });
    }
  }

  return segments;
}

/** Project-coordinate bbox for inclusion segments. */
export function inclusionBoundsProjected(
  segments: readonly InclusionSegment[],
): InclusionBounds | null {
  let xmin = Infinity;
  let ymin = Infinity;
  let xmax = -Infinity;
  let ymax = -Infinity;
  let found = false;

  for (const segment of segments) {
    for (const point of [segment.a, segment.b]) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
      xmin = Math.min(xmin, point.x);
      ymin = Math.min(ymin, point.y);
      xmax = Math.max(xmax, point.x);
      ymax = Math.max(ymax, point.y);
      found = true;
    }
  }

  return found ? [xmin, ymin, xmax, ymax] : null;
}

/**
 * WGS84 bbox for inclusion segments. Every vertex is projected, so a rotated
 * State Plane boundary is fully covered instead of trusting two corners.
 */
export function inclusionBoundsWgs84(
  segments: readonly InclusionSegment[],
  epsg?: number | null,
): InclusionBounds | null {
  if (!epsg || epsg === 4326) return inclusionBoundsProjected(segments);

  // State Plane zones are bundled but only registered once the app initializes
  // projections. Do it here too so a recognizer never depends on mount order.
  initProjections();

  let xmin = Infinity;
  let ymin = Infinity;
  let xmax = -Infinity;
  let ymax = -Infinity;
  let found = false;

  for (const segment of segments) {
    for (const point of [segment.a, segment.b]) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
      try {
        const projected = proj4(projectionProj4Key(epsg), 'EPSG:4326', [point.x, point.y]);
        const lon = projected[0];
        const lat = projected[1];
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
        xmin = Math.min(xmin, lon);
        ymin = Math.min(ymin, lat);
        xmax = Math.max(xmax, lon);
        ymax = Math.max(ymax, lat);
        found = true;
      } catch {
        // Skip only the unprojectable vertex; the rest still contributes.
      }
    }
  }

  return found ? [xmin, ymin, xmax, ymax] : null;
}

function samePoint(a: SurveyEndpoint, b: SurveyEndpoint, tolerance: number): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) <= tolerance;
}

function ringArea(vertices: readonly SurveyEndpoint[]): number {
  let area = 0;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

function canonicalRing(vertices: SurveyEndpoint[]): SurveyEndpoint[] {
  const clean: SurveyEndpoint[] = [];
  for (const vertex of vertices) {
    const previous = clean[clean.length - 1];
    if (previous && samePoint(previous, vertex, 1e-9)) continue;
    clean.push(vertex);
  }
  while (clean.length > 2 && samePoint(clean[0], clean[clean.length - 1], 1e-9)) {
    clean.pop();
  }
  if (clean.length < 3) return [];

  // A stable start and winding make recognition independent of segment order.
  let start = 0;
  for (let i = 1; i < clean.length; i++) {
    if (
      clean[i].x < clean[start].x ||
      (clean[i].x === clean[start].x && clean[i].y < clean[start].y)
    ) {
      start = i;
    }
  }
  const rotated = [...clean.slice(start), ...clean.slice(0, start)];
  if (ringArea(rotated) < 0) rotated.reverse();

  // Re-anchor after a possible reverse so the output is always canonical.
  let anchored = 0;
  for (let i = 1; i < rotated.length; i++) {
    if (
      rotated[i].x < rotated[anchored].x ||
      (rotated[i].x === rotated[anchored].x && rotated[i].y < rotated[anchored].y)
    ) {
      anchored = i;
    }
  }
  const result = [...rotated.slice(anchored), ...rotated.slice(0, anchored)];
  return Math.abs(ringArea(result)) > 1e-9 ? result : [];
}

/**
 * Stitch inclusion segments into closed rings. Open chains are not boundaries
 * and are deliberately omitted. Segments are consumed once, branches are
 * resolved deterministically, and each ring is canonicalized so shuffling the
 * line order cannot move or reshape the recognized boundary.
 */
export function buildInclusionRings(
  segments: readonly InclusionSegment[],
  tolerance = 0.05,
): InclusionRing[] {
  if (segments.length < 3) return [];

  type Working = {
    a: SurveyEndpoint;
    b: SurveyEndpoint;
    used: boolean;
    key: string;
  };

  const working: Working[] = segments.map(segment => ({
    a: segment.a,
    b: segment.b,
    used: false,
    key: [
      segment.line.id ?? '',
      segment.line.polylineId ?? '',
      segment.a.x, segment.a.y,
      segment.b.x, segment.b.y,
    ].join('|'),
  }));

  const rings: InclusionRing[] = [];
  const signatures = new Set<string>();

  for (let startIndex = 0; startIndex < working.length; startIndex++) {
    if (working[startIndex].used) continue;
    if (samePoint(working[startIndex].a, working[startIndex].b, tolerance)) {
      working[startIndex].used = true;
      continue;
    }

    working[startIndex].used = true;
    const vertices: SurveyEndpoint[] = [working[startIndex].a, working[startIndex].b];
    let closed = false;

    for (let guard = 0; guard < working.length + 1; guard++) {
      const tail = vertices[vertices.length - 1];
      if (vertices.length >= 3 && samePoint(tail, vertices[0], tolerance)) {
        vertices.pop();
        closed = true;
        break;
      }

      let bestIndex = -1;
      let bestNext: SurveyEndpoint | null = null;
      let bestDistance = Infinity;
      let bestKey = '';

      for (let index = 0; index < working.length; index++) {
        const candidate = working[index];
        if (candidate.used) continue;

        const fromStart = samePoint(candidate.a, tail, tolerance);
        const fromEnd = samePoint(candidate.b, tail, tolerance);
        if (!fromStart && !fromEnd) continue;

        const next = fromStart ? candidate.b : candidate.a;
        const distance = Math.hypot(next.x - tail.x, next.y - tail.y);
        if (
          distance < bestDistance - 1e-9 ||
          (Math.abs(distance - bestDistance) <= 1e-9 && candidate.key < bestKey)
        ) {
          bestIndex = index;
          bestNext = next;
          bestDistance = distance;
          bestKey = candidate.key;
        }
      }

      if (bestIndex < 0 || !bestNext) break;
      working[bestIndex].used = true;
      if (samePoint(bestNext, tail, 1e-9)) continue;
      vertices.push(bestNext);
    }

    if (!closed) continue;
    const ring = canonicalRing(vertices);
    if (ring.length < 3) continue;

    const signature = ring
      .map(vertex => `${vertex.x.toFixed(6)},${vertex.y.toFixed(6)}`)
      .join(';');
    if (signatures.has(signature)) continue;
    signatures.add(signature);
    rings.push({ vertices: ring });
  }

  rings.sort((a, b) => {
    const keyA = a.vertices.map(vertex => `${vertex.x},${vertex.y}`).join(';');
    const keyB = b.vertices.map(vertex => `${vertex.x},${vertex.y}`).join(';');
    return keyA.localeCompare(keyB);
  });
  return rings;
}

/**
 * Total enclosed area of the closed rings in one inclusion group, in projected
 * units squared (the survey canvas stores feet). Open chains contribute zero,
 * matching how every clipping consumer treats them.
 */
export function inclusionAreaProjected(
  segments: readonly InclusionSegment[],
  tolerance = 0.05,
): number {
  let total = 0;
  for (const ring of buildInclusionRings(segments, tolerance)) {
    total += Math.abs(ringArea(ring.vertices));
  }
  return total;
}
