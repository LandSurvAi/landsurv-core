import { SurveyPoint, TinSurface, TinVertex } from '../types.ts';
import { delaunay } from '../utils/contouring.ts';
import {
  LANDXML_DISCLAIMER,
  LANDXML_TOOL_NAME,
  LANDXML_TOOL_VERSION,
  landXmlUnitsForLinearUnit,
} from './landXml/types.ts';
import { writeLandXml } from './landXml/write.ts';
import { tinSurfaceToLandXmlSurface } from './landXml/surfaces.ts';

/**
 * TinService (v26.05.17.15) — minimal MVP for Triangulated Irregular Networks.
 *
 * Capabilities:
 *  - `buildTinFromPoints(points)`: Delaunay-triangulate a set of points-with-Z
 *    into a TinSurface (vertex array + triangle index triples).
 *  - `sampleElevationAt(tin, e, n)`: barycentric Z interpolation at any (E,N).
 *    Returns null if the point lies outside every triangle.
 *  - `sampleElevationsForPoints(tin, points)`: convenience wrapper that returns
 *    updated point objects with new elevations (only for points inside the TIN).
 *
 * The triangulation uses a Bowyer-Watson incremental Delaunay (self-contained,
 * no external dependency). This mirrors the approach already in
 * utils/contouring.ts but is exposed as a reusable surface object.
 */

export function buildTinFromPoints(
  points: SurveyPoint[],
  opts: { name?: string; color?: string } = {}
): TinSurface | null {
  const usable = points.filter(
    p => typeof p.elevation === 'number' && Number.isFinite(p.elevation) &&
         Number.isFinite(p.northing) && Number.isFinite(p.easting)
  );
  if (usable.length < 3) return null;

  // Use the normalized, circumcenter-precomputed triangulator shared with
  // contour generation. The previous local Bowyer-Watson ballooned on rounded,
  // co-circular contours (3.2k vertices -> 184k triangles and ~44s).
  const tris = delaunay(usable.map(p => ({
    x: p.easting,
    y: p.northing,
    z: p.elevation as number,
  })));
  if (tris.length === 0) return null;

  const vertices: TinVertex[] = usable.map(p => ({
    easting: p.easting,
    northing: p.northing,
    elevation: p.elevation as number,
  }));

  return {
    id: `tin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: opts.name || `TIN ${new Date().toLocaleString()}`,
    createdAt: new Date().toISOString(),
    vertices,
    triangles: tris.map(t => [t.p1, t.p2, t.p3] as [number, number, number]),
    sourcePointIds: usable.map(p => p.pointNumber),
    color: opts.color || '#06b6d4',
  };
}

/** Barycentric containment + interpolation for one triangle. */
function interpolateTriangle(
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  px: number, py: number
): number | null {
  const denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  if (Math.abs(denom) < 1e-12) return null;
  const wA = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / denom;
  const wB = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / denom;
  const wC = 1 - wA - wB;
  const eps = -1e-9;
  if (wA < eps || wB < eps || wC < eps) return null;
  return wA * az + wB * bz + wC * cz;
}

export function sampleElevationAt(tin: TinSurface, easting: number, northing: number): number | null {
  for (const [ia, ib, ic] of tin.triangles) {
    const a = tin.vertices[ia];
    const b = tin.vertices[ib];
    const c = tin.vertices[ic];
    const z = interpolateTriangle(
      a.easting, a.northing, a.elevation,
      b.easting, b.northing, b.elevation,
      c.easting, c.northing, c.elevation,
      easting, northing
    );
    if (z !== null) return z;
  }
  return null;
}

export function sampleElevationsForPoints(
  tin: TinSurface,
  points: SurveyPoint[]
): { updated: SurveyPoint[]; sampled: number; skipped: number } {
  let sampled = 0;
  let skipped = 0;
  const updated = points.map(p => {
    const z = sampleElevationAt(tin, p.easting, p.northing);
    if (z === null) { skipped++; return p; }
    sampled++;
    return { ...p, elevation: z };
  });
  return { updated, sampled, skipped };
}

/**
 * A contour source accepted by {@link buildTinFromContours}. Supports both the
 * legacy segment form (fromPt/toPt) used by older callers and the IsoPath form
 * (`vertices` + `elevation`) produced by contour generation.
 */
export interface TinContourSource {
  elevation?: number;
  fromPt?: { x: number; y: number; z?: number };
  toPt?: { x: number; y: number; z?: number };
  vertices?: Array<{ x: number; y: number }>;
}

/**
 * Maximum plan deviation, in project units, allowed when a contour network is
 * too large to triangulate verbatim. Kept below drafting tolerance (0.01 ft is
 * about 1/8 inch) so the TIN still lies on the drawn contour lines.
 */
export const TIN_CONTOUR_SIMPLIFY_TOLERANCE = 0.01;

/**
 * Douglas–Peucker simplification. Keeps both endpoints and every bend that
 * leaves the kept chord by more than `tolerance`. Simplifying by shape (rather
 * than dropping vertices at a fixed spacing) is what keeps the TIN on the
 * contours: a spacing pass can cut an entire curved section down to a chord.
 */
export function simplifyContourPath(
  vertices: Array<{ x: number; y: number }>,
  tolerance: number,
): Array<{ x: number; y: number }> {
  const n = vertices.length;
  if (n <= 2 || !(tolerance > 0)) return vertices;

  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const toleranceSq = tolerance * tolerance;
  const stack: Array<[number, number]> = [[0, n - 1]];

  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    const a = vertices[start];
    const b = vertices[end];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    let farthest = -1;
    let farthestSq = toleranceSq;

    for (let i = start + 1; i < end; i++) {
      const p = vertices[i];
      let distSq: number;
      if (lengthSq <= 1e-18) {
        const px = p.x - a.x;
        const py = p.y - a.y;
        distSq = px * px + py * py;
      } else {
        const t = Math.max(
          0,
          Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq),
        );
        const px = a.x + dx * t - p.x;
        const py = a.y + dy * t - p.y;
        distSq = px * px + py * py;
      }
      if (distSq > farthestSq) {
        farthestSq = distSq;
        farthest = i;
      }
    }

    if (farthest >= 0) {
      keep[farthest] = 1;
      stack.push([start, farthest], [farthest, end]);
    }
  }

  return vertices.filter((_, i) => keep[i] === 1);
}

/**
 * Build a TIN from contour lines by extracting elevation-tagged vertices.
 * Each vertex in each contour line becomes a sample point at that contour's elevation.
 * Returns null if fewer than 3 usable points are extracted.
 *
 * The TIN is meant to agree with the contours it was built from. When the
 * contour network fits the triangulation budget, every drawn vertex is used
 * verbatim; only over-budget networks are simplified, and then by shape within
 * a sub-visible tolerance so no contour curve is replaced by a long chord.
 */
export const MAX_TIN_CONTOUR_VERTICES = 8_000;

export function buildTinFromContours(
  contourLines: TinContourSource[],
  opts: { name?: string; color?: string } = {}
): TinSurface | null {
  // Materialize the contour paths once so the budget pass and the vertex pass
  // operate on identical geometry.
  const paths: Array<{ elevation: number; vertices: Array<{ x: number; y: number }> }> = [];
  let rawVertexCount = 0;

  for (const line of contourLines) {
    const elev = line.elevation ?? line.fromPt?.z ?? line.toPt?.z ?? 0;
    if (line.vertices && line.vertices.length > 0) {
      paths.push({ elevation: elev, vertices: line.vertices });
      rawVertexCount += line.vertices.length;
      continue;
    }
    const vertices: Array<{ x: number; y: number }> = [];
    if (line.fromPt) vertices.push({ x: line.fromPt.x, y: line.fromPt.y });
    if (line.toPt) vertices.push({ x: line.toPt.x, y: line.toPt.y });
    if (vertices.length > 0) {
      paths.push({ elevation: elev, vertices });
      rawVertexCount += vertices.length;
    }
  }

  let simplified: Array<Array<{ x: number; y: number }>> | null = null;
  if (rawVertexCount > MAX_TIN_CONTOUR_VERTICES) {
    // Start at drafting tolerance and only loosen it if the network still does
    // not fit, so ordinary projects keep their contour geometry exactly.
    let tolerance = TIN_CONTOUR_SIMPLIFY_TOLERANCE;
    for (let attempt = 0; attempt < 16; attempt++) {
      simplified = paths.map(path => simplifyContourPath(path.vertices, tolerance));
      const kept = simplified.reduce((sum, path) => sum + path.length, 0);
      if (kept <= MAX_TIN_CONTOUR_VERTICES) break;
      tolerance *= 2;
    }
  }

  const points: Array<{ x: number; y: number; z: number }> = [];
  const pointMap = new Map<string, { x: number; y: number; z: number }>();

  // Contour stitching and smoothing can leave nearly coincident endpoints
  // (a closing ring differs from its start by ~1e-13). Exact-string dedupe
  // misses those, and the duplicates then produce degenerate triangles.
  const addVertex = (x: number, y: number, z: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)}`;
    if (pointMap.has(key)) return;
    const pt = { x, y, z };
    points.push(pt);
    pointMap.set(key, pt);
  };

  paths.forEach((path, pathIndex) => {
    const vertices = simplified?.[pathIndex] ?? path.vertices;
    for (const v of vertices) addVertex(v.x, v.y, path.elevation);
  });

  if (points.length < 3) return null;

  const tris = delaunay(points);
  if (tris.length === 0) return null;

  const vertices: TinVertex[] = points.map(p => ({
    easting: p.x,
    northing: p.y,
    elevation: p.z,
  }));

  return {
    id: `tin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: opts.name || `TIN from Contours ${new Date().toLocaleString()}`,
    createdAt: new Date().toISOString(),
    vertices,
    triangles: tris.map(t => [t.p1, t.p2, t.p3] as [number, number, number]),
    sourcePointIds: points.map((_, i) => `contour-${i}`),
    color: opts.color || '#06b6d4',
  };
}

/** Canvas draw style for a surface. */
export type TinSurfaceDisplayMode = 'wireframe' | 'shaded';

/** Formats a TIN surface can be exported to. */
export type TinExportFormat = 'landxml' | 'ait';

/**
 * LandSurv Ai-TIN (`.ait`) — LandSurv.ai's own proprietary triangulated
 * surface format.
 *
 * `.ait` is a versioned JSON mesh owned by LandSurv.ai. It is NOT the
 * Carlson/Civil 3D `.tin` format and does not reuse that binary layout. New
 * exports should prefer `.ait`; LandXML is the interoperable handoff format.
 */
export const AIT_FILE_FORMAT = 'LandSurv Ai-TIN';

/** Current `.ait` schema version. */
export const AIT_FILE_VERSION = 1;

/** Native file extension for the proprietary LandSurv Ai-TIN mesh. */
export const AIT_FILE_EXTENSION = '.ait';

/** MIME type used when downloading or uploading an Ai-TIN mesh. */
export const AIT_FILE_MEDIA_TYPE = 'application/vnd.landsurv.ait+json';

/** One-line, user-facing description of the proprietary format. */
export const AIT_FILE_DESCRIPTION =
  'LandSurv.ai proprietary triangulated surface (Ai-TIN), topology-exact and versioned';

/** Per-surface canvas style, falling back to the workspace-wide shading toggle. */
export function tinSurfaceDisplayMode(
  surface: TinSurface,
  shadedByDefault = false,
): TinSurfaceDisplayMode {
  if (surface.displayMode === 'shaded' || surface.displayMode === 'wireframe') {
    return surface.displayMode;
  }
  return shadedByDefault ? 'shaded' : 'wireframe';
}

/** Plan-space bounds and elevation range for a surface, or null when empty. */
export function tinSurfaceBounds(surface: TinSurface): {
  minE: number;
  maxE: number;
  minN: number;
  maxN: number;
  minZ: number;
  maxZ: number;
} | null {
  const vertices = surface.vertices;
  if (!vertices || vertices.length === 0) return null;
  let minE = Infinity, maxE = -Infinity;
  let minN = Infinity, maxN = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const v of vertices) {
    if (v.easting < minE) minE = v.easting;
    if (v.easting > maxE) maxE = v.easting;
    if (v.northing < minN) minN = v.northing;
    if (v.northing > maxN) maxN = v.northing;
    if (v.elevation < minZ) minZ = v.elevation;
    if (v.elevation > maxZ) maxZ = v.elevation;
  }
  return { minE, maxE, minN, maxN, minZ, maxZ };
}

/** Total plan (horizontal) area of the TIN triangles, in squared project units. */
export function tinSurfacePlanArea(surface: TinSurface): number {
  const vertices = surface.vertices;
  let area = 0;
  for (const tri of surface.triangles) {
    const a = vertices[tri[0]];
    const b = vertices[tri[1]];
    const c = vertices[tri[2]];
    if (!a || !b || !c) continue;
    area += Math.abs(
      (b.easting - a.easting) * (c.northing - a.northing) -
      (c.easting - a.easting) * (b.northing - a.northing),
    ) / 2;
  }
  return area;
}

/**
 * Serialize a TIN to the proprietary/**
 * Serialize a TIN to the proprietary `.ait` (LandSurv Ai-TIN) format.
 *
 * `.ait` is a versioned JSON mesh owned by LandSurv.ai. Vertices are stored as
 * `[easting, northing, elevation]` and faces as zero-based `[a, b, c]` index
 * triples. Importing restores that exact topology — no hull rebuild, bridge
 * trim, or re-triangulation — so a mesh built from contours stays on those
 * contours when it is loaded again.
 */
export function tinSurfaceToAit(tin: TinSurface): string {
  return JSON.stringify({
    format: AIT_FILE_FORMAT,
    version: AIT_FILE_VERSION,
    vendor: 'LandSurv.ai',
    proprietary: true,
    name: tin.name,
    createdAt: tin.createdAt,
    ...(tin.boundaryId
      ? {
          boundary: {
            id: tin.boundaryId,
            ...(tin.boundaryName ? { name: tin.boundaryName } : {}),
            ...(tin.boundaryKind ? { kind: tin.boundaryKind } : {}),
          },
        }
      : {}),
    ...(tin.color ? { color: tin.color } : {}),
    vertices: tin.vertices.map(v => [v.easting, v.northing, v.elevation]),
    triangles: tin.triangles.map(([a, b, c]) => [a, b, c]),
  });
}

/** True when the content carries the LandSurv `.ait` (Ai-TIN) format marker. */
export function isAitMeshContent(content: string): boolean {
  const head = content.trimStart();
  return head.startsWith('{') && head.includes(AIT_FILE_FORMAT);
}

/**
 * Serialize a TIN to LandXML 1.2 (surfaces / Pnts + Faces) through the shared
 * LandXML module. Kept as a compatibility wrapper for existing callers/tests;
 * new export code should use the export dialog and `writeLandXml`.
 */
export function tinSurfaceToLandXml(tin: TinSurface): string {
  return writeLandXml({
    metadata: {
      units: landXmlUnitsForLinearUnit('usSurveyFoot'),
      application: {
        name: LANDXML_TOOL_NAME,
        version: LANDXML_TOOL_VERSION,
        manufacturer: 'LSAI, Inc.',
      },
      disclaimer: LANDXML_DISCLAIMER,
    },
    cgPoints: [],
    parcels: [],
    alignments: [],
    surfaces: [tinSurfaceToLandXmlSurface(tin)],
  });
}

/** File-system-safe base name for an exported surface. */
export function tinSurfaceFileBaseName(tin: TinSurface): string {
  const base = (tin.name || 'tin-surface')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9._-]+/gi, '_')
    .replace(/^_+|_+$/g, '');
  return base || 'tin-surface';
}
