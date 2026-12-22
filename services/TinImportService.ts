import { SessionFile, TinSurface, TinVertex } from '../types.ts';
import { isAitMeshContent, AIT_FILE_FORMAT, AIT_FILE_VERSION } from './TinService.ts';
import { parseLandXmlDocument } from './landXml/parse.ts';
import { landXmlSurfaceToTinSurface } from './landXml/surfaces.ts';

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  if (sorted.length === 1) return sorted[0];
  const clamped = Math.max(0, Math.min(1, q));
  const idx = (sorted.length - 1) * clamped;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const t = idx - lo;
  return sorted[lo] * (1 - t) + sorted[hi] * t;
}

/**
 * Alpha-shape style pruning. `buildTinFromPoints` produces a Delaunay
 * triangulation that fills the entire CONVEX HULL of the point set, so any
 * concave boundary (notches, re-entrant corners) gets spanned by long, skinny
 * "bridge" triangles. These show up as the fan/streak lines reaching across
 * empty space.
 *
 * Real TIN triangles between neighboring shots are all roughly the same small
 * size (governed by the survey point spacing). Bridge triangles are several
 * times longer. We therefore compute the median longest-edge across all
 * triangles and drop any triangle whose longest edge exceeds a multiple of
 * that median. This is uniform (not boundary-restricted), so it removes
 * bridges everywhere without carving holes in the genuine interior mesh —
 * interior triangles sit near the median and always survive.
 */
function filterTriangleOutliers(surface: TinSurface): TinSurface {
  if (!surface.triangles || surface.triangles.length < 24) return surface;

  const maxEdges = surface.triangles.map((tri) => {
    const [ia, ib, ic] = tri;
    const a = surface.vertices[ia];
    const b = surface.vertices[ib];
    const c = surface.vertices[ic];
    if (!a || !b || !c) return Infinity;
    const ab = Math.hypot(a.easting - b.easting, a.northing - b.northing);
    const bc = Math.hypot(b.easting - c.easting, b.northing - c.northing);
    const ca = Math.hypot(c.easting - a.easting, c.northing - a.northing);
    return Math.max(ab, bc, ca);
  });

  const finiteSorted = maxEdges.filter(Number.isFinite).sort((x, y) => x - y);
  if (finiteSorted.length < 8) return surface;

  const median = quantile(finiteSorted, 0.5);
  if (!(median > 0)) return surface;

  // Alpha factor: triangles whose longest edge is more than ~4× the typical
  // spacing are bridges. 4× keeps legitimate larger interior triangles (sparse
  // shot areas) while still removing hull-spanning streaks.
  const alphaFactor = 4;
  const cutoff = median * alphaFactor;

  const filteredTriangles = surface.triangles.filter((_, i) =>
    Number.isFinite(maxEdges[i]) && maxEdges[i] <= cutoff
  );

  // Safety: if statistics over-prune (unusual point distribution), keep original.
  if (filteredTriangles.length < Math.max(3, Math.floor(surface.triangles.length * 0.4))) {
    return surface;
  }

  return { ...surface, triangles: filteredTriangles };
}

/**
 * Exterior "trim" — remove the empty corridor between the convex hull and the
 * true terrain footprint that a convex-hull Delaunay rebuild invents at concave
 * notches/re-entrants ("bridge" triangles), WITHOUT tearing interior holes.
 *
 * Discriminator (two conditions, both required for a triangle to be removed):
 *   1. ELIGIBLE: the triangle has ≥2 edges longer than `cutoff` (= edgeFactor ×
 *      median edge length). A thin/wide sliver spanning empty space has two long
 *      edges; a REAL terrain triangle — even a big one in a sparse area, or a
 *      perimeter triangle — has at most ONE long edge. So only genuine gap
 *      slivers are ever eligible → interior mesh and perimeter are never eaten.
 *   2. EXTERIOR-CONNECTED: starting from eligible triangles that sit on the
 *      convex hull, flood through LONG shared edges into eligible neighbors. The
 *      flood is the empty corridor reaching inward from the hull and halts at the
 *      real terrain perimeter (short edges). Enclosed interior voids (a pond, a
 *      building pad) are not reachable from the hull, so they stay FILLED.
 *
 * NOTE: This runs on the LandXML and legacy-import paths, where the footprint
 * is inferred from the mesh rather than drawn. Contour-built surfaces are
 * clipped to an inclusion boundary or AOI instead.
 */
function trimExteriorBridges(surface: TinSurface, edgeFactor = 2.4): TinSurface {
  if (!surface.triangles || surface.triangles.length < 24) return surface;

  const tris = surface.triangles;
  const edgeLen = (i: number, j: number): number => {
    const a = surface.vertices[i];
    const b = surface.vertices[j];
    if (!a || !b) return Infinity;
    return Math.hypot(a.easting - b.easting, a.northing - b.northing);
  };
  const edgeId = (i: number, j: number) => (i < j ? `${i}|${j}` : `${j}|${i}`);

  // cutoff = edgeFactor × median edge length (typical point spacing).
  const allEdges: number[] = [];
  for (const t of tris) {
    allEdges.push(edgeLen(t[0], t[1]), edgeLen(t[1], t[2]), edgeLen(t[2], t[0]));
  }
  const sortedEdges = allEdges.filter(Number.isFinite).sort((x, y) => x - y);
  if (sortedEdges.length < 12) return surface;
  const median = quantile(sortedEdges, 0.5);
  if (!(median > 0)) return surface;
  const cutoff = median * edgeFactor;

  // Map each undirected edge -> the triangle(s) that use it (≤2 in a manifold).
  const edgeToTris = new Map<string, number[]>();
  for (let t = 0; t < tris.length; t++) {
    const tri = tris[t];
    const keys = [edgeId(tri[0], tri[1]), edgeId(tri[1], tri[2]), edgeId(tri[2], tri[0])];
    for (const k of keys) {
      const arr = edgeToTris.get(k);
      if (arr) arr.push(t);
      else edgeToTris.set(k, [t]);
    }
  }

  // Per-triangle edge classification.
  const longEdges = new Int8Array(tris.length); // count of edges longer than cutoff
  const hasHullEdge = new Uint8Array(tris.length);
  for (let t = 0; t < tris.length; t++) {
    const tri = tris[t];
    const e: [number, number][] = [[tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]]];
    let n = 0;
    for (const [i, j] of e) {
      if (edgeLen(i, j) > cutoff) n++;
      if (edgeToTris.get(edgeId(i, j))!.length === 1) hasHullEdge[t] = 1;
    }
    longEdges[t] = n;
  }

  // ---------------------------------------------------------------------------
  // EXTERIOR = the empty region between the convex hull and the true terrain.
  //
  // A triangle is EXTERIOR-ELIGIBLE only if it has ≥2 long edges — i.e. it is a
  // thin/wide sliver genuinely spanning a gap. Real terrain triangles (even big
  // ones in sparse areas, and perimeter triangles) have AT MOST ONE long edge,
  // so they are never eligible → no holes, no nibbled edges.
  //
  // We then FLOOD the exterior region starting from eligible triangles that sit
  // on the convex hull, crossing into a neighbor ONLY through a LONG shared edge
  // and ONLY if that neighbor is itself eligible. The flood is therefore the
  // connected empty corridor reaching in from the hull; it halts at the real
  // terrain perimeter (short edges). Enclosed interior voids are not reachable
  // from the hull, so they stay filled.
  // ---------------------------------------------------------------------------
  const eligible = (t: number) => longEdges[t] >= 2;

  const exterior = new Uint8Array(tris.length);
  const stack: number[] = [];
  for (let t = 0; t < tris.length; t++) {
    if (hasHullEdge[t] && eligible(t)) { exterior[t] = 1; stack.push(t); }
  }

  while (stack.length > 0) {
    const t = stack.pop()!;
    const tri = tris[t];
    const e: [number, number][] = [[tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]]];
    for (const [i, j] of e) {
      if (edgeLen(i, j) <= cutoff) continue;            // only travel through gaps
      const users = edgeToTris.get(edgeId(i, j))!;
      for (const n of users) {
        if (n !== t && !exterior[n] && eligible(n)) {
          exterior[n] = 1;
          stack.push(n);
        }
      }
    }
  }

  const kept = tris.filter((_, t) => !exterior[t]);
  const floor = Math.max(3, Math.floor(tris.length * 0.35));
  const removedCount = tris.length - kept.length;
  // eslint-disable-next-line no-console
  console.log(
    `[TIN trim] in=${tris.length} tris, median=${median.toFixed(2)}, cutoff=${cutoff.toFixed(2)}, ` +
    `removed(exterior)=${removedCount}, out=${kept.length}`,
  );
  if (kept.length === tris.length) return surface;
  if (kept.length < floor) return surface; // safety: never gut the surface
  return { ...surface, triangles: kept };
}

function createTinId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function parseLandXml(content: string, name: string): TinSurface {
  const parsed = parseLandXmlDocument(content);
  const surface = parsed.document.surfaces[0];
  if (!surface) {
    throw new Error(`LandXML parser found no usable TIN surface in ${name}.`);
  }
  const tin = landXmlSurfaceToTinSurface(surface, {
    name,
    id: createTinId('tin-import-xml'),
    color: '#06b6d4',
  });
  if (tin.vertices.length < 3) {
    throw new Error(`LandXML parser found fewer than 3 points in ${name}.`);
  }
  if (tin.triangles.length === 0) {
    throw new Error(`LandXML parser found no triangle faces in ${name}.`);
  }
  return tin;
}

/**
 * Read the legacy app-local text `.tin` mesh (VERTICES / TRIANGLES). This is
 * not a Carlson/Civil 3D binary file; it stays read-only so older LandSurv.ai
 * exports still open. New surfaces use the proprietary `.ait` mesh.
 */
function parseNativeTin(content: string, name: string): TinSurface {
  const lines = content
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));

  const vertices: TinVertex[] = [];
  const triangles: [number, number, number][] = [];

  let section: 'vertices' | 'triangles' | null = null;
  for (const line of lines) {
    const upper = line.toUpperCase();
    if (upper === 'VERTICES' || upper === '[VERTICES]') {
      section = 'vertices';
      continue;
    }
    if (upper === 'TRIANGLES' || upper === '[TRIANGLES]' || upper === 'FACES' || upper === '[FACES]') {
      section = 'triangles';
      continue;
    }

    const parts = line.split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 3) continue;

    if (section === 'vertices') {
      const nums = parts.slice(0, 3).map(Number);
      if (nums.some(v => Number.isNaN(v))) continue;
      const [easting, northing, elevation] = nums;
      vertices.push({ easting, northing, elevation });
      continue;
    }

    if (section === 'triangles') {
      const nums = parts.slice(0, 3).map(v => Number(v));
      if (nums.some(v => Number.isNaN(v))) continue;
      const [aRaw, bRaw, cRaw] = nums;
      const zeroBased = [aRaw - 1, bRaw - 1, cRaw - 1];
      if (zeroBased.some(v => v < 0)) continue;
      triangles.push(zeroBased as [number, number, number]);
      continue;
    }
  }

  if (vertices.length < 3 || triangles.length === 0) {
    throw new Error(
      `Legacy .tin import requires explicit VERTICES/TRIANGLES sections and could not parse ${name}.`,
    );
  }

  return {
    id: createTinId('tin-import-native'),
    name,
    createdAt: new Date().toISOString(),
    vertices,
    triangles,
    color: '#06b6d4',
  };
}

/**
 * Parse the native `.ait` (Ai-TIN) mesh format. This is deliberately topology-exact:
 * the vertex table and triangle table are restored verbatim after validation,
 * with no exterior-bridge trimming or re-triangulation.
 */
function parseAitMesh(content: string, name: string): TinSurface {
  let payload: unknown;
  try {
    payload = JSON.parse(content.trimStart());
  } catch {
    throw new Error(`Invalid .ait mesh ${name}: the file is not valid JSON.`);
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(`Invalid .ait mesh ${name}: expected a JSON object.`);
  }

  const record = payload as Record<string, unknown>;
  if (record.format !== AIT_FILE_FORMAT) {
    throw new Error(`Invalid .ait mesh ${name}: missing the "${AIT_FILE_FORMAT}" format marker.`);
  }
  if (record.version !== AIT_FILE_VERSION) {
    throw new Error(
      `Unsupported .ait mesh version ${String(record.version)} in ${name}; this app reads version ${AIT_FILE_VERSION}.`,
    );
  }
  if (!Array.isArray(record.vertices) || !Array.isArray(record.triangles)) {
    throw new Error(`Invalid .ait mesh ${name}: vertices and triangles must be arrays.`);
  }

  const vertices: TinVertex[] = record.vertices.map((raw, index) => {
    if (!Array.isArray(raw) || raw.length < 3) {
      throw new Error(
        `Invalid .ait mesh ${name}: vertex ${index + 1} must be [easting, northing, elevation].`,
      );
    }
    const [easting, northing, elevation] = raw;
    if (
      typeof easting !== 'number' || !Number.isFinite(easting) ||
      typeof northing !== 'number' || !Number.isFinite(northing) ||
      typeof elevation !== 'number' || !Number.isFinite(elevation)
    ) {
      throw new Error(`Invalid .ait mesh ${name}: vertex ${index + 1} has a non-numeric coordinate.`);
    }
    return { easting, northing, elevation };
  });
  if (vertices.length < 3) {
    throw new Error(`Invalid .ait mesh ${name}: at least 3 vertices are required.`);
  }

  const triangles: [number, number, number][] = record.triangles.map((raw, index) => {
    if (!Array.isArray(raw) || raw.length < 3) {
      throw new Error(`Invalid .ait mesh ${name}: triangle ${index + 1} must be [a, b, c].`);
    }
    const indices = raw.slice(0, 3);
    for (const value of indices) {
      if (!Number.isInteger(value) || (value as number) < 0 || (value as number) >= vertices.length) {
        throw new Error(
          `Invalid .ait mesh ${name}: triangle ${index + 1} references a vertex index outside 0..${vertices.length - 1}.`,
        );
      }
    }
    const [a, b, c] = indices as [number, number, number];
    if (a === b || b === c || a === c) {
      throw new Error(`Invalid .ait mesh ${name}: triangle ${index + 1} repeats a vertex index.`);
    }
    return [a, b, c];
  });
  if (triangles.length === 0) {
    throw new Error(`Invalid .ait mesh ${name}: at least one triangle is required.`);
  }

  const createdAt =
    typeof record.createdAt === 'string' && !Number.isNaN(Date.parse(record.createdAt))
      ? record.createdAt
      : new Date().toISOString();
  const displayName =
    typeof record.name === 'string' && record.name.trim() ? record.name.trim() : name;
  const boundaryRecord =
    record.boundary && typeof record.boundary === 'object' && !Array.isArray(record.boundary)
      ? (record.boundary as Record<string, unknown>)
      : null;
  const rawBoundaryId = boundaryRecord?.id;
  const rawBoundaryName = boundaryRecord?.name;
  const boundaryId =
    typeof rawBoundaryId === 'string' && rawBoundaryId.trim() ? rawBoundaryId : undefined;
  const boundaryName =
    typeof rawBoundaryName === 'string' && rawBoundaryName.trim() ? rawBoundaryName : undefined;
  const boundaryKind: 'aoi' | 'inclusion' | undefined =
    boundaryRecord?.kind === 'aoi' || boundaryRecord?.kind === 'inclusion'
      ? boundaryRecord.kind
      : undefined;

  return {
    id: createTinId('tin-import-ait'),
    name: displayName,
    createdAt,
    vertices,
    triangles,
    color: typeof record.color === 'string' && record.color.trim() ? record.color : '#06b6d4',
    ...(boundaryId
      ? {
          boundaryId,
          ...(boundaryName ? { boundaryName } : {}),
          ...(boundaryKind ? { boundaryKind } : {}),
        }
      : {}),
  };
}

export function importTinSurfaceFromSessionFile(file: SessionFile): TinSurface {
  const name = file.name || 'Imported TIN';
  const ext = name.toLowerCase();
  const content = file.content || '';

  if (ext.endsWith('.ait') || isAitMeshContent(content)) {
    // eslint-disable-next-line no-console
    console.log('[TIN import] branch=.ait (exact topology)');
    return parseAitMesh(content, name);
  }

  if (ext.endsWith('.xml') || ext.endsWith('.landxml') || content.includes('<LandXML')) {
    // eslint-disable-next-line no-console
    console.log('[TIN import] branch=LandXML (explicit topology)');
    return trimExteriorBridges(parseLandXml(content, name));
  }

  if (ext.endsWith('.tin')) {
    // Legacy app-local text mesh only (VERTICES / TRIANGLES sections). This is
    // not the Carlson/Civil 3D binary .tin container; that reverse-engineered
    // reader was removed so LandSurv.ai never depends on a vendor byte layout.
    const looksBinary = Boolean(file.fileData) || /carlson\s+dtm/i.test(content);
    if (looksBinary) {
      throw new Error(
        'Binary Carlson/Civil 3D .tin files are not supported (' + name + '). ' +
        'Export the surface as LandXML from that package and import the .xml/.landxml file; ' +
        'LandSurv Ai-TIN (.ait) is the native format for surfaces created here.',
      );
    }
    const legacy = parseNativeTin(content, name);
    // eslint-disable-next-line no-console
    console.log('[TIN import] branch=legacy app-local text .tin, ' + legacy.triangles.length + ' triangles');
    return legacy;
  }

  throw new Error(`Unsupported TIN format for ${name}. Expected .ait, .xml, or .landxml.`);
}
