/**
 * Unified file-point & boundary scope geometry for map tile downloading.
 *
 * Keeps automatic map downloads inside a tight spatial-cluster bubble anchored
 * to ALL points in the file (every PointList regardless of visibility/hidden
 * state plus parsed RawSurvey observations, setups, and base stations), while
 * detecting higher-order scopes (Property / Deed Boundaries, Inclusion
 * Boundaries, and Held AOIs) so the UI can progressively prompt the user to
 * adopt them without assuming them silently.
 */

import type {
  AoiBoundary,
  BoundaryFile,
  InclusionBoundary,
  PointList,
  SurveyLine,
  SurveyPoint,
} from '../types.ts';
import type { RawSurvey } from '../services/rawReplay/types.ts';
import { isAoiPolylineId } from './aoiBoundary.ts';
import { extractBoundaryFileLoop, isPointInPolygon, type Pt2D } from './hatchBoundaryTracer.ts';
import {
  buildInclusionRings,
  createSurveyPointLookup,
  resolveInclusionSegments,
} from './inclusionBoundary.ts';
import type {
  DefinedMapAreaBox,
  MapAvailableScopeOption,
  MapTileScopeKind,
} from './mapImageryStatus.ts';

export type WorldBbox = [number, number, number, number];

export interface WorldPoint {
  easting: number;
  northing: number;
}

export interface PolygonRingScope {
  id: string;
  name: string;
  kind: Exclude<MapTileScopeKind, 'points'>;
  vertices: Pt2D[];
  bbox: WorldBbox;
}

export interface CollectAllFilePointsInput {
  /** Direct canvas/visible points fallback when pointLists are not passed. */
  points?: ReadonlyArray<{ easting: number; northing: number }>;
  /** Every point list in the project (visible or hidden). */
  pointLists?: readonly PointList[];
  /** Parsed raw field file (observations, setups, base) even when not yet imported to canvas. */
  rawSurvey?: RawSurvey | null;
}

/**
 * Collect every finite 2D point in the project file, regardless of whether its
 * point list, layer, or individual marker is currently drawn on the canvas.
 */
export function collectAllFilePoints(input: CollectAllFilePointsInput): WorldPoint[] {
  const out: WorldPoint[] = [];
  const seen = new Set<string>();

  const pushPoint = (easting: number | undefined, northing: number | undefined) => {
    if (easting == null || northing == null) return;
    if (!Number.isFinite(easting) || !Number.isFinite(northing)) return;
    // Quantize to ~1 mm / 0.003 ft so duplicate references across lists/raw
    // records do not bloat the spatial index.
    const key = `${Math.round(easting * 256)},${Math.round(northing * 256)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ easting, northing });
  };

  if (input.pointLists && input.pointLists.length > 0) {
    for (const list of input.pointLists) {
      if (!list?.points) continue;
      for (const pt of list.points) {
        pushPoint(pt.easting, pt.northing);
      }
    }
  }

  if (input.points && input.points.length > 0) {
    for (const pt of input.points) {
      pushPoint(pt.easting, pt.northing);
    }
  }

  const survey = input.rawSurvey;
  if (survey) {
    if (survey.base) {
      pushPoint(survey.base.easting, survey.base.northing);
    }
    for (const setup of survey.setups ?? []) {
      pushPoint(setup.easting, setup.northing);
      pushPoint(setup.backsightEasting, setup.backsightNorthing);
    }
    for (const obs of survey.observations ?? []) {
      pushPoint(obs.easting, obs.northing);
    }
  }

  return out;
}

/**
 * Collect all SurveyPoints across every PointList (ignoring visibility) so
 * boundary calls and inclusion lines can resolve hidden point references too.
 */
export function collectAllSurveyPointsLookup(
  pointLists?: readonly PointList[],
  fallbackPoints?: readonly SurveyPoint[],
): Map<string, SurveyPoint> {
  const all: SurveyPoint[] = [];
  if (pointLists && pointLists.length > 0) {
    for (const list of pointLists) {
      if (list?.points) all.push(...list.points);
    }
  }
  if (fallbackPoints && fallbackPoints.length > 0) {
    all.push(...fallbackPoints);
  }
  return createSurveyPointLookup(all);
}

/** Squared distance from a 2D point `(px, py)` to an axis-aligned bbox. */
export function pointToBboxDistSq(px: number, py: number, bbox: WorldBbox): number {
  const [minE, minN, maxE, maxN] = bbox;
  const dx = px < minE ? minE - px : px > maxE ? px - maxE : 0;
  const dy = py < minN ? minN - py : py > maxN ? py - maxN : 0;
  return dx * dx + dy * dy;
}

/** True when `tileBbox` overlaps the axis-aligned 2-point `box`. */
export function bboxIntersectsBox(
  tileBbox: WorldBbox,
  box: DefinedMapAreaBox,
): boolean {
  if (
    !Number.isFinite(box.minE) ||
    !Number.isFinite(box.minN) ||
    !Number.isFinite(box.maxE) ||
    !Number.isFinite(box.maxN) ||
    !(box.maxE > box.minE) ||
    !(box.maxN > box.minN)
  ) {
    return false;
  }
  return (
    tileBbox[0] <= box.maxE &&
    tileBbox[2] >= box.minE &&
    tileBbox[1] <= box.maxN &&
    tileBbox[3] >= box.minN
  );
}

/** Minimum distance from point `(px, py)` to segment `(ax, ay)-(bx, by)` squared. */
function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-12) return wx * wx + wy * wy;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  const cx = ax + t * vx;
  const cy = ay + t * vy;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

function segmentsIntersect(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): boolean {
  const orient = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    (qx - px) * (ry - py) - (qy - py) * (rx - px);
  const o1 = orient(ax, ay, bx, by, cx, cy);
  const o2 = orient(ax, ay, bx, by, dx, dy);
  const o3 = orient(cx, cy, dx, dy, ax, ay);
  const o4 = orient(cx, cy, dx, dy, bx, by);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true;
  }
  return false;
}

/** Distance squared between segment `(ax, ay)-(bx, by)` and an axis-aligned bbox. */
function segmentToBboxDistSq(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  bbox: WorldBbox,
): number {
  const [minE, minN, maxE, maxN] = bbox;
  if (ax >= minE && ax <= maxE && ay >= minN && ay <= maxN) return 0;
  if (bx >= minE && bx <= maxE && by >= minN && by <= maxN) return 0;

  if (
    segmentsIntersect(ax, ay, bx, by, minE, minN, maxE, minN) ||
    segmentsIntersect(ax, ay, bx, by, maxE, minN, maxE, maxN) ||
    segmentsIntersect(ax, ay, bx, by, maxE, maxN, minE, maxN) ||
    segmentsIntersect(ax, ay, bx, by, minE, maxN, minE, minN)
  ) {
    return 0;
  }

  return Math.min(
    pointToBboxDistSq(ax, ay, bbox),
    pointToBboxDistSq(bx, by, bbox),
    pointToSegmentDistSq(minE, minN, ax, ay, bx, by),
    pointToSegmentDistSq(maxE, minN, ax, ay, bx, by),
    pointToSegmentDistSq(maxE, maxN, ax, ay, bx, by),
    pointToSegmentDistSq(minE, maxN, ax, ay, bx, by),
  );
}

function ringBbox(vertices: readonly Pt2D[]): WorldBbox | null {
  if (vertices.length < 3) return null;
  let minE = Infinity;
  let minN = Infinity;
  let maxE = -Infinity;
  let maxN = -Infinity;
  for (const v of vertices) {
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) continue;
    if (v.x < minE) minE = v.x;
    if (v.x > maxE) maxE = v.x;
    if (v.y < minN) minN = v.y;
    if (v.y > maxN) maxN = v.y;
  }
  if (!(maxE >= minE) || !(maxN >= minN)) return null;
  return [minE, minN, maxE, maxN];
}

/**
 * True when `tileBbox` is inside or within `padding` units of a closed polygon ring.
 */
export function bboxIntersectsBufferedPolygon(
  tileBbox: WorldBbox,
  ring: PolygonRingScope,
  padding: number,
): boolean {
  const pad = Math.max(0, Number.isFinite(padding) ? padding : 0);
  const [minE, minN, maxE, maxN] = tileBbox;
  const [rMinE, rMinN, rMaxE, rMaxN] = ring.bbox;
  if (maxE < rMinE - pad || minE > rMaxE + pad || maxN < rMinN - pad || minN > rMaxN + pad) {
    return false;
  }

  const verts = ring.vertices;
  if (verts.length < 3) return false;

  // 1. Tile center or any corner inside polygon
  const cx = (minE + maxE) * 0.5;
  const cy = (minN + maxN) * 0.5;
  if (
    isPointInPolygon({ x: cx, y: cy }, verts) ||
    isPointInPolygon({ x: minE, y: minN }, verts) ||
    isPointInPolygon({ x: maxE, y: minN }, verts) ||
    isPointInPolygon({ x: maxE, y: maxN }, verts) ||
    isPointInPolygon({ x: minE, y: maxN }, verts)
  ) {
    return true;
  }

  // 2. Any polygon vertex inside tile (handles small polygon entirely inside large coarse tile)
  for (let i = 0; i < verts.length; i++) {
    const v = verts[i];
    if (v.x >= minE && v.x <= maxE && v.y >= minN && v.y <= maxN) return true;
  }

  // 3. Any polygon edge within `pad` of the tile bbox
  const padSq = pad * pad;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    if (segmentToBboxDistSq(a.x, a.y, b.x, b.y, tileBbox) <= padSq) {
      return true;
    }
  }

  return false;
}

/**
 * Spatial-hash index over file points so per-point tight-bubble tests stay O(1)
 * for small tiles and O(points) worst-case for state-wide overview tiles, while
 * skipping empty gaps between distant control or base stations.
 */
export class SpatialPointBubble {
  readonly pointCount: number;
  readonly overallBbox: WorldBbox | null;
  readonly radius: number;
  private readonly radiusSq: number;
  private readonly cellSize: number;
  private readonly buckets: Map<string, WorldPoint[]>;
  private readonly allPoints: readonly WorldPoint[];

  constructor(points: readonly WorldPoint[], radius: number) {
    const cleanRadius = Math.max(0, Number.isFinite(radius) ? radius : 0);
    this.radius = cleanRadius;
    this.radiusSq = cleanRadius * cleanRadius;
    this.allPoints = points;
    this.pointCount = points.length;
    this.cellSize = Math.max(64, cleanRadius > 0 ? cleanRadius : 128);
    this.buckets = new Map();

    let minE = Infinity;
    let minN = Infinity;
    let maxE = -Infinity;
    let maxN = -Infinity;

    for (const pt of points) {
      if (!Number.isFinite(pt.easting) || !Number.isFinite(pt.northing)) continue;
      if (pt.easting < minE) minE = pt.easting;
      if (pt.easting > maxE) maxE = pt.easting;
      if (pt.northing < minN) minN = pt.northing;
      if (pt.northing > maxN) maxN = pt.northing;

      const gx = Math.floor(pt.easting / this.cellSize);
      const gy = Math.floor(pt.northing / this.cellSize);
      const key = `${gx},${gy}`;
      let list = this.buckets.get(key);
      if (!list) {
        list = [];
        this.buckets.set(key, list);
      }
      list.push(pt);
    }

    this.overallBbox = maxE >= minE && maxN >= minN ? [minE, minN, maxE, maxN] : null;
  }

  /** True when `tileBbox` is within `this.radius` of at least one file point. */
  intersectsTile(tileBbox: WorldBbox): boolean {
    if (!this.overallBbox) return false;
    const [minE, minN, maxE, maxN] = tileBbox;
    const [oMinE, oMinN, oMaxE, oMaxN] = this.overallBbox;
    if (
      maxE < oMinE - this.radius ||
      minE > oMaxE + this.radius ||
      maxN < oMinN - this.radius ||
      minN > oMaxN + this.radius
    ) {
      return false;
    }

    const qMinE = minE - this.radius;
    const qMaxE = maxE + this.radius;
    const qMinN = minN - this.radius;
    const qMaxN = maxN + this.radius;

    const gx0 = Math.floor(qMinE / this.cellSize);
    const gx1 = Math.floor(qMaxE / this.cellSize);
    const gy0 = Math.floor(qMinN / this.cellSize);
    const gy1 = Math.floor(qMaxN / this.cellSize);
    const cellSpan = (gx1 - gx0 + 1) * (gy1 - gy0 + 1);

    // When a coarse zoomed-out tile spans more grid cells than occupied buckets,
    // scan points directly instead of probing empty grid keys.
    if (cellSpan > this.buckets.size * 2) {
      for (let i = 0; i < this.allPoints.length; i++) {
        const pt = this.allPoints[i];
        if (pointToBboxDistSq(pt.easting, pt.northing, tileBbox) <= this.radiusSq) {
          return true;
        }
      }
      return false;
    }

    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const bucket = this.buckets.get(`${gx},${gy}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const pt = bucket[i];
          if (pointToBboxDistSq(pt.easting, pt.northing, tileBbox) <= this.radiusSq) {
            return true;
          }
        }
      }
    }
    return false;
  }
}

export interface BuildMapScopeCatalogInput extends CollectAllFilePointsInput {
  /** Radius in project coordinate units (e.g. 250 ft) around file points / boundaries. */
  radiusProjectUnits: number;
  /** All project lines (inclusion & AOI rings are extracted even when hidden). */
  lines?: readonly SurveyLine[];
  /** Deed / property boundary files. */
  boundaryFiles?: readonly BoundaryFile[];
  /** Named inclusion boundary metadata. */
  inclusionBoundaries?: readonly InclusionBoundary[];
  /** Held AOI boundaries. */
  aoiBoundaries?: readonly AoiBoundary[];
  /** Currently active AOI boundary id, if held. */
  activeAoiBoundaryId?: string | null;
  /** Broad address-bar lookup envelope when an entry was searched in the Address bar. */
  addressBubble?: { label: string; bbox: WorldBbox } | null;
  /** Independent user-defined 2-point box ceiling (final word across all zoom levels). */
  definedAreaBox?: DefinedMapAreaBox | null;
  /** Requested scope mode from settings (defaults to 'points'). */
  requestedScope?: MapTileScopeKind;
}

export interface MapScopeCatalog {
  pointBubble: SpatialPointBubble;
  filePointCount: number;
  boundaryRings: PolygonRingScope[];
  inclusionRings: PolygonRingScope[];
  aoiRings: PolygonRingScope[];
  addressRing: PolygonRingScope | null;
  definedAreaBox: DefinedMapAreaBox | null;
  /** Hard ceiling mask when `definedAreaBox` is set; null otherwise. */
  intersectsHardLimit: ((tileBbox: WorldBbox) => boolean) | null;
  /** Effective scope after falling back if the requested scope has no geometry. */
  effectiveScope: MapTileScopeKind;
  /** Ordered progressive scopes present in the current project. */
  availableScopes: MapAvailableScopeOption[];
  /** Next progressive scope upgrade beyond `'points'` when others are set, for prompting. */
  suggestedUpgrade: MapAvailableScopeOption | null;
  /** True when the project has any constraining geometry (points or boundaries). */
  hasAnyConstraint: boolean;
  /** Test whether `tileBbox` falls inside the active tight bubble. */
  intersectsActiveBubble: (tileBbox: WorldBbox) => boolean;
  /** Approximate bounding box of the active tight bubble (for centering / donut distance). */
  activeEnvelope: WorldBbox | null;
}

function unionBboxes(boxes: ReadonlyArray<WorldBbox | null | undefined>, pad = 0): WorldBbox | null {
  let minE = Infinity;
  let minN = Infinity;
  let maxE = -Infinity;
  let maxN = -Infinity;
  let found = false;
  for (const b of boxes) {
    if (!b) continue;
    if (b[0] < minE) minE = b[0];
    if (b[1] < minN) minN = b[1];
    if (b[2] > maxE) maxE = b[2];
    if (b[3] > maxN) maxN = b[3];
    found = true;
  }
  return found ? [minE - pad, minN - pad, maxE + pad, maxN + pad] : null;
}

/**
 * Extract closed Property / Deed Boundary rings, Inclusion Boundary rings, and
 * AOI rings alongside the full-file spatial point bubble.
 */
export function buildMapScopeCatalog(input: BuildMapScopeCatalogInput): MapScopeCatalog {
  const radius = Math.max(0, Number.isFinite(input.radiusProjectUnits) ? input.radiusProjectUnits : 0);
  const filePoints = collectAllFilePoints(input);
  const pointBubble = new SpatialPointBubble(filePoints, radius);

  const fallbackSurveyPoints = (input.points ?? []) as readonly SurveyPoint[];
  const pointLookup = collectAllSurveyPointsLookup(input.pointLists, fallbackSurveyPoints);

  // 1. Property / Deed Boundaries (`BoundaryFile`)
  const boundaryRings: PolygonRingScope[] = [];
  for (const bf of input.boundaryFiles ?? []) {
    if (!bf || bf.hidden || !bf.calls || bf.calls.length < 3) continue;
    const verts = extractBoundaryFileLoop(bf, pointLookup);
    if (!verts || verts.length < 3) continue;
    const bbox = ringBbox(verts);
    if (!bbox) continue;
    boundaryRings.push({
      id: bf.id,
      name: bf.name || 'Property Boundary',
      kind: 'boundary',
      vertices: verts,
      bbox,
    });
  }

  // 2. Inclusion Boundaries vs Held AOIs (both use `line.type === 'inclusion'`,
  //    separated by `isAoiPolylineId(line.polylineId)`).
  const inclusionRings: PolygonRingScope[] = [];
  const aoiRings: PolygonRingScope[] = [];
  const allLines = input.lines ?? [];

  if (allLines.length > 0) {
    const aoiLines = allLines.filter(l => l.type === 'inclusion' && isAoiPolylineId(l.polylineId));
    const regularInclusionLines = allLines.filter(
      l => l.type === 'inclusion' && !isAoiPolylineId(l.polylineId),
    );

    const allSurveyPts = [...pointLookup.values()];

    if (regularInclusionLines.length >= 3) {
      const segs = resolveInclusionSegments(regularInclusionLines, allSurveyPts);
      const stitched = buildInclusionRings(segs);
      stitched.forEach((ring, idx) => {
        const verts = ring.vertices.map(v => ({ x: v.x, y: v.y }));
        const bbox = ringBbox(verts);
        if (!bbox) return;
        const meta = input.inclusionBoundaries?.[idx];
        inclusionRings.push({
          id: meta?.id ?? `inclusion-${idx}`,
          name: meta?.name ?? 'Inclusion Boundary',
          kind: 'inclusion',
          vertices: verts,
          bbox,
        });
      });
    }

    if (aoiLines.length >= 3) {
      // Prefer the active held AOI when set; otherwise include all drawn AOI loops.
      const activeAoi = input.activeAoiBoundaryId
        ? input.aoiBoundaries?.find(a => a.id === input.activeAoiBoundaryId)
        : null;
      const scopedAoiLines = activeAoi
        ? aoiLines.filter(l => l.polylineId === activeAoi.polylineId)
        : aoiLines;
      const effectiveAoiLines = scopedAoiLines.length >= 3 ? scopedAoiLines : aoiLines;
      const segs = resolveInclusionSegments(effectiveAoiLines, allSurveyPts);
      const stitched = buildInclusionRings(segs);
      stitched.forEach((ring, idx) => {
        const verts = ring.vertices.map(v => ({ x: v.x, y: v.y }));
        const bbox = ringBbox(verts);
        if (!bbox) return;
        aoiRings.push({
          id: activeAoi?.id ?? `aoi-${idx}`,
          name: activeAoi?.name ?? 'Area of Interest',
          kind: 'aoi',
          vertices: verts,
          bbox,
        });
      });
    }
  }

  // 3. Broad Address Bar envelope (used automatically when no points/boundaries/AOIs exist)
  let addressRing: PolygonRingScope | null = null;
  if (input.addressBubble) {
    const [aMinE, aMinN, aMaxE, aMaxN] = input.addressBubble.bbox;
    if (
      [aMinE, aMinN, aMaxE, aMaxN].every(Number.isFinite) &&
      aMaxE > aMinE &&
      aMaxN > aMinN
    ) {
      addressRing = {
        id: 'address-bar-scope',
        name: input.addressBubble.label || 'Address area',
        kind: 'address',
        vertices: [
          { x: aMinE, y: aMinN },
          { x: aMaxE, y: aMinN },
          { x: aMaxE, y: aMaxN },
          { x: aMinE, y: aMaxN },
        ],
        bbox: [aMinE, aMinN, aMaxE, aMaxN],
      };
    }
  }

  // Build progressive scope options in natural order:
  // File Points (default) -> Property Boundary -> Inclusion -> AOI (and Address fallback if none other exists)
  const availableScopes: MapAvailableScopeOption[] = [];
  if (filePoints.length > 0) {
    availableScopes.push({
      kind: 'points',
      label: `File points (${filePoints.length})`,
      detail: 'Tight cluster bubble around all points in the raw/project file',
    });
  }
  if (boundaryRings.length > 0) {
    availableScopes.push({
      kind: 'boundary',
      label: boundaryRings.length === 1 ? 'Property boundary' : `Property boundaries (${boundaryRings.length})`,
      detail: boundaryRings.map(r => r.name).join(', '),
    });
  }
  if (inclusionRings.length > 0) {
    availableScopes.push({
      kind: 'inclusion',
      label: inclusionRings.length === 1 ? 'Inclusion' : `Inclusions (${inclusionRings.length})`,
      detail: inclusionRings.map(r => r.name).join(', '),
    });
  }
  if (aoiRings.length > 0) {
    availableScopes.push({
      kind: 'aoi',
      label: aoiRings.length === 1 ? `AOI: ${aoiRings[0].name}` : `AOIs (${aoiRings.length})`,
      detail: aoiRings.map(r => r.name).join(', '),
    });
  }
  if (addressRing && availableScopes.length === 0) {
    availableScopes.push({
      kind: 'address',
      label: `Address: ${addressRing.name}`,
      detail: `Broad bubble around "${addressRing.name}" from the Address bar`,
    });
  } else if (addressRing) {
    availableScopes.push({
      kind: 'address',
      label: 'Address area',
      detail: `Broad bubble around "${addressRing.name}"`,
    });
  }

  const requested = input.requestedScope ?? 'points';
  const hasScope = (kind: MapTileScopeKind): boolean => availableScopes.some(s => s.kind === kind);

  // Default strictly to file points when present unless the user explicitly
  // selected another available scope; if no points/boundaries/AOIs exist,
  // broadly base the bubble on the Address bar entry when available!
  let effectiveScope: MapTileScopeKind = 'points';
  if (hasScope(requested)) {
    effectiveScope = requested;
  } else if (hasScope('points')) {
    effectiveScope = 'points';
  } else if (availableScopes.length > 0) {
    effectiveScope = availableScopes[0].kind;
  }

  // Progressive upgrade suggestion: when currently on 'points' (or a smaller tier)
  // and higher-order scopes exist in the project (excluding fallback address), offer the next tier cleanly.
  const tierOrder: MapTileScopeKind[] = ['points', 'boundary', 'inclusion', 'aoi'];
  const currentTierIdx = tierOrder.indexOf(effectiveScope);
  const suggestedUpgrade =
    currentTierIdx >= 0
      ? availableScopes.find(opt => {
          const idx = tierOrder.indexOf(opt.kind);
          return idx > currentTierIdx;
        }) ?? null
      : null;

  const activeRingsForScope = (scope: MapTileScopeKind): PolygonRingScope[] => {
    switch (scope) {
      case 'boundary':
        return boundaryRings;
      case 'inclusion':
        return inclusionRings;
      case 'aoi':
        return aoiRings;
      case 'address':
        return addressRing ? [addressRing] : [];
      default:
        return [];
    }
  };

  const activeRings = activeRingsForScope(effectiveScope);
  const validDefinedBox: DefinedMapAreaBox | null =
    input.definedAreaBox &&
    Number.isFinite(input.definedAreaBox.minE) &&
    Number.isFinite(input.definedAreaBox.minN) &&
    Number.isFinite(input.definedAreaBox.maxE) &&
    Number.isFinite(input.definedAreaBox.maxN) &&
    input.definedAreaBox.maxE > input.definedAreaBox.minE &&
    input.definedAreaBox.maxN > input.definedAreaBox.minN
      ? input.definedAreaBox
      : null;

  const intersectsHardLimit: ((tileBbox: WorldBbox) => boolean) | null = validDefinedBox
    ? (tileBbox: WorldBbox) => bboxIntersectsBox(tileBbox, validDefinedBox)
    : null;

  const baseConstraint =
    filePoints.length > 0 ||
    boundaryRings.length > 0 ||
    inclusionRings.length > 0 ||
    aoiRings.length > 0 ||
    addressRing !== null;

  const hasAnyConstraint = baseConstraint || validDefinedBox !== null;

  // Keep boundary/inclusion/AOI scopes tightly padded; address scope already carries a broad ~300 m window
  const polygonPad = effectiveScope === 'address' ? Math.min(radius, 100) : Math.min(radius, 150);

  const intersectsBaseScope = (tileBbox: WorldBbox): boolean => {
    if (!baseConstraint) return true;
    if (effectiveScope === 'points') {
      return pointBubble.intersectsTile(tileBbox);
    }
    // When promoted to boundary / inclusion / AOI / address, include both the chosen polygon(s)
    // AND the file-point bubble (if any) so survey control is never orphaned.
    for (let i = 0; i < activeRings.length; i++) {
      if (bboxIntersectsBufferedPolygon(tileBbox, activeRings[i], polygonPad)) {
        return true;
      }
    }
    return pointBubble.intersectsTile(tileBbox);
  };

  // When a user defines a 2-point box, it is the FINAL WORD across all zoom
  // levels: if it narrows down a broad search (e.g. "Plano, TX") or an empty
  // session, tiles inside the box (intersected with base scope if base overlaps,
  // or the box itself if it was placed outside/narrowing a broad area)
  // govern downloads, and nothing outside the box ever downloads!
  const definedBoxEnvelope: WorldBbox | null = validDefinedBox
    ? [
        validDefinedBox.minE,
        validDefinedBox.minN,
        validDefinedBox.maxE,
        validDefinedBox.maxN,
      ]
    : null;

  const baseEnvelope =
    effectiveScope === 'points'
      ? pointBubble.overallBbox
        ? unionBboxes([pointBubble.overallBbox], radius)
        : null
      : unionBboxes(
          [
            ...activeRings.map(r => unionBboxes([r.bbox], polygonPad)),
            pointBubble.overallBbox ? unionBboxes([pointBubble.overallBbox], radius) : null,
          ],
          0,
        );

  // Check whether the user's defined box overlaps the base scope envelope;
  // if the user picked a box over a specific neighborhood inside or outside
  // a broad search (or with no points loaded), the box itself drives the
  // active bubble while strictly clipping anything outside it.
  const intersectsActiveBubble = (tileBbox: WorldBbox): boolean => {
    if (validDefinedBox) {
      if (!bboxIntersectsBox(tileBbox, validDefinedBox)) return false;
      // If base scope is tight file points/boundary that overlaps the box,
      // keep tight scope inside the box; for broad 'address' searches (like
      // "Plano, TX") or unconstrained sessions, the defined box IS the target!
      if (!baseConstraint || effectiveScope === 'address') {
        return true;
      }
      if (
        baseEnvelope &&
        definedBoxEnvelope &&
        baseEnvelope[2] >= definedBoxEnvelope[0] &&
        baseEnvelope[0] <= definedBoxEnvelope[2] &&
        baseEnvelope[3] >= definedBoxEnvelope[1] &&
        baseEnvelope[1] <= definedBoxEnvelope[3]
      ) {
        return intersectsBaseScope(tileBbox);
      }
      return true;
    }
    return intersectsBaseScope(tileBbox);
  };

  const activeEnvelope: WorldBbox | null = validDefinedBox
    ? definedBoxEnvelope
    : baseEnvelope;

  return {
    pointBubble,
    filePointCount: filePoints.length,
    boundaryRings,
    inclusionRings,
    aoiRings,
    addressRing,
    definedAreaBox: validDefinedBox,
    intersectsHardLimit,
    effectiveScope,
    availableScopes,
    suggestedUpgrade,
    hasAnyConstraint,
    intersectsActiveBubble,
    activeEnvelope,
  };
}
