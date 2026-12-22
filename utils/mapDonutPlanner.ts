/**
 * Level-locked coarse-to-fine map tile & donut ring planner.
 *
 * Prevents runaway tile expansion and bandwidth clogging when zooming out or
 * panning:
 *  1. Locks the viewport to a discrete power-of-two world cell level (`cell = 2^exp`)
 *     so zooming out selects large coarse overview cells and zooming in steps
 *     cleanly down to smaller detail cells ("large to small").
 *  2. Auto-downloads ONLY cells intersecting the active tight bubble (plus any
 *     cells explicitly unlocked by the user at that exact level), capped by
 *     `maxAutoTiles`.
 *  3. Grossly aggregates outside available cells at the current locked level
 *     into concentric Donut Rings (`ring = 1, 2, ...` around the core footprint)
 *     so the UI can render subtle shaded area hints and let the user download
 *     one ring at a time — wash, rinse, repeat across zoom levels!
 */

import type { PlannedTile } from './mapTileCache.ts';
import type { WorldBbox } from './mapScopeGeometry.ts';

export interface LevelLockedCell extends PlannedTile {
  /** Power-of-two exponent (`cell = 2^exp`). Larger `exp` = coarser/larger world image. */
  exp: number;
  /** World width/height of the square cell (`2^exp`). */
  cellSize: number;
  /** Integer grid column index (`minE = ix * cellSize`). */
  ix: number;
  /** Integer grid row index (`minN = iy * cellSize`). */
  iy: number;
  /** Canonical level-locked cell key: `${exp}:${ix}:${iy}`. */
  cellKey: string;
}

export interface DonutRingGroup {
  /** 1-based concentric ring index outside the active core (1 = immediate surround). */
  ringIndex: number;
  /** Power-of-two exponent for this locked level. */
  exp: number;
  /** World size of each tile in this ring. */
  cellSize: number;
  /** Tiles belonging to this donut ring at the locked level. */
  tiles: LevelLockedCell[];
  /** Outer bounding box of the ring (`[minE, minN, maxE, maxN]`). */
  outerBbox: WorldBbox;
  /** Inner hole bounding box cut out of the donut (`[minE, minN, maxE, maxN]`), if enclosed. */
  innerHoleBbox: WorldBbox | null;
}

export interface DonutPlanOptions {
  tilePx?: number;
  /** Max viewport cells considered at a single locked level before stepping coarser. Default 25. */
  maxViewportCells?: number;
  /** Max auto-fetched tiles inside the bubble per view settle. Default 12. */
  maxAutoTiles?: number;
  /** Max concentric donut rings offered outside the bubble at the current level. Default 2. */
  maxDonutRings?: number;
  /** Minimum cell exponent (prevents sub-foot micro-tiles when hyper-zoomed in). Default 6 (64 units). */
  minExp?: number;
  /** Maximum cell exponent (prevents continent-sized tiles exceeding State Plane CRS domain on extreme zoom-out). Default 16 (65,536 units ≈ 12.4 mi). */
  maxExp?: number;
  /** Optional survey envelope to center bounded cells around when zoomed out beyond `maxExp`. */
  anchorEnvelope?: WorldBbox | null;
}

export interface DonutTilePlan {
  /** Locked level exponent (`cellSize = 2^exp`). */
  exp: number;
  /** World width/height of each cell at this level. */
  cellSize: number;
  /** Tiles to fetch automatically (inside tight bubble or explicitly unlocked at this level). */
  activeTiles: LevelLockedCell[];
  /** Grossly aggregated concentric donut rings outside the bubble available on click. */
  donutRings: DonutRingGroup[];
  /** Core grid index bounds (`[ix0, iy0, ix1, iy1]`) used as the donut's inner hole. */
  coreGridBounds: [number, number, number, number] | null;
}

export function makeUnlockedCellKey(exp: number, ix: number, iy: number): string {
  return `${exp}:${ix}:${iy}`;
}

/**
 * Compute level-locked viewport cells (`2^exp`).
 * Uses hysteresis-friendly `Math.floor(Math.log2(tilePx / pxPerUnit))` clamped by
 * `minExp` and stepped up until the viewport fits within `maxViewportCells`.
 */
export function planLockedViewportCells(
  view: WorldBbox,
  viewPxWidth: number,
  opts: DonutPlanOptions = {},
): { exp: number; cellSize: number; cells: LevelLockedCell[] } {
  const tilePx = Math.max(64, Math.round(opts.tilePx ?? 1024));
  const maxViewportCells = Math.max(4, Math.floor(opts.maxViewportCells ?? 25));
  const minExp = opts.minExp ?? 6; // 2^6 = 64 ft minimum tile side in projected CRS
  const maxExp = Math.max(minExp, opts.maxExp ?? (minExp < 0 ? -1 : 16));
  const maxDonutRings = Math.max(1, Math.floor(opts.maxDonutRings ?? 2));

  const [minX, minY, maxX, maxY] = view;
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (!(spanX > 0) || !(spanY > 0) || !(viewPxWidth > 0)) {
    return { exp: minExp, cellSize: Math.pow(2, minExp), cells: [] };
  }

  const pxPerUnit = viewPxWidth / spanX;
  let exp = Math.max(minExp, Math.min(maxExp, Math.floor(Math.log2(tilePx / pxPerUnit))));
  if (!Number.isFinite(exp)) exp = minExp;

  const cover = (e: number) => {
    const cellSize = Math.pow(2, e);
    const x0 = Math.floor(minX / cellSize);
    const x1 = Math.floor(maxX / cellSize);
    const y0 = Math.floor(minY / cellSize);
    const y1 = Math.floor(maxY / cellSize);
    const cols = x1 - x0 + 1;
    const rows = y1 - y0 + 1;
    return { cellSize, x0, x1, y0, y1, count: cols * rows };
  };

  let grid = cover(exp);
  while (grid.count > maxViewportCells && exp < maxExp) {
    exp++;
    grid = cover(exp);
  }

  // When zoomed out beyond regional scale (`grid.count > maxViewportCells` at `maxExp`),
  // bound the candidate grid window around `anchorEnvelope` (or viewport center) so we
  // never enumerate thousands of off-zone cells or exceed Transverse Mercator limits.
  if (grid.count > maxViewportCells) {
    const maxSide = Math.max(2, Math.floor(Math.sqrt(maxViewportCells)));
    const halfSpan = Math.max(maxDonutRings, Math.floor(maxSide / 2));
    const anchor = opts.anchorEnvelope;
    if (anchor && anchor[2] >= anchor[0] && anchor[3] >= anchor[1]) {
      const ax0 = Math.floor(anchor[0] / grid.cellSize) - maxDonutRings;
      const ax1 = Math.floor(anchor[2] / grid.cellSize) + maxDonutRings;
      const ay0 = Math.floor(anchor[1] / grid.cellSize) - maxDonutRings;
      const ay1 = Math.floor(anchor[3] / grid.cellSize) + maxDonutRings;
      // Intersect with viewport and cap span if the survey envelope itself is huge
      let cx0 = Math.max(grid.x0, ax0);
      let cx1 = Math.min(grid.x1, ax1);
      let cy0 = Math.max(grid.y0, ay0);
      let cy1 = Math.min(grid.y1, ay1);
      if (cx1 - cx0 + 1 > maxSide) {
        const midX = Math.floor((cx0 + cx1) / 2);
        cx0 = midX - halfSpan;
        cx1 = midX + halfSpan;
      }
      if (cy1 - cy0 + 1 > maxSide) {
        const midY = Math.floor((cy0 + cy1) / 2);
        cy0 = midY - halfSpan;
        cy1 = midY + halfSpan;
      }
      grid = {
        cellSize: grid.cellSize,
        x0: cx0,
        x1: cx1,
        y0: cy0,
        y1: cy1,
        count: Math.max(0, cx1 - cx0 + 1) * Math.max(0, cy1 - cy0 + 1),
      };
    } else {
      const midX = Math.floor(((minX + maxX) * 0.5) / grid.cellSize);
      const midY = Math.floor(((minY + maxY) * 0.5) / grid.cellSize);
      const cx0 = Math.max(grid.x0, midX - halfSpan);
      const cx1 = Math.min(grid.x1, midX + halfSpan);
      const cy0 = Math.max(grid.y0, midY - halfSpan);
      const cy1 = Math.min(grid.y1, midY + halfSpan);
      grid = {
        cellSize: grid.cellSize,
        x0: cx0,
        x1: cx1,
        y0: cy0,
        y1: cy1,
        count: Math.max(0, cx1 - cx0 + 1) * Math.max(0, cy1 - cy0 + 1),
      };
    }
  }

  const cells: LevelLockedCell[] = [];
  for (let iy = grid.y0; iy <= grid.y1; iy++) {
    for (let ix = grid.x0; ix <= grid.x1; ix++) {
      cells.push({
        bbox: [
          ix * grid.cellSize,
          iy * grid.cellSize,
          (ix + 1) * grid.cellSize,
          (iy + 1) * grid.cellSize,
        ],
        sizePx: tilePx,
        exp,
        cellSize: grid.cellSize,
        ix,
        iy,
        cellKey: makeUnlockedCellKey(exp, ix, iy),
      });
    }
  }

  return { exp, cellSize: grid.cellSize, cells };
}

/**
 * Partition level-locked viewport cells into:
 *  - `activeTiles`: tight-bubble cells + cells explicitly unlocked at this `exp`
 *    (prioritizing cells closest to the viewport center and capped to `maxAutoTiles`).
 *  - `donutRings`: concentric Chebyshev donut rings (`ringIndex = 1..maxDonutRings`)
 *    around the core footprint so zoomed-out or panned views show clean shaded
 *    progressive download rings instead of firing runaway tile requests.
 */
export function buildDonutTilePlan(
  view: WorldBbox,
  viewPxWidth: number,
  params: {
    hasConstraint: boolean;
    intersectsBubble: (bbox: WorldBbox) => boolean;
    activeEnvelope: WorldBbox | null;
    unlockedCellKeys?: ReadonlySet<string>;
    /** Final-word hard ceiling (e.g. user-defined 2-point circle): tiles outside are excluded from BOTH auto-downloads and Load-area rings at every level. */
    intersectsHardLimit?: ((bbox: WorldBbox) => boolean) | null;
  },
  opts: DonutPlanOptions = {},
): DonutTilePlan {
  const maxAutoTiles = Math.max(1, Math.floor(opts.maxAutoTiles ?? 12));
  const maxDonutRings = Math.max(1, Math.floor(opts.maxDonutRings ?? 2));
  const minExp = opts.minExp ?? 6;

  const { exp, cellSize, cells: rawCells } = planLockedViewportCells(view, viewPxWidth, {
    ...opts,
    minExp,
    anchorEnvelope: opts.anchorEnvelope ?? params.activeEnvelope,
  });

  // Apply the hard user-defined area ceiling across ALL zoom levels before
  // planning either automatic tiles or Load-area outer rings!
  const cells = params.intersectsHardLimit
    ? rawCells.filter(cell => params.intersectsHardLimit!(cell.bbox))
    : rawCells;

  if (cells.length === 0) {
    return {
      exp,
      cellSize,
      activeTiles: [],
      donutRings: [],
      coreGridBounds: null,
    };
  }

  const viewCenterE = (view[0] + view[2]) * 0.5;
  const viewCenterN = (view[1] + view[3]) * 0.5;
  const distToViewCenterSq = (cell: LevelLockedCell) => {
    const cx = (cell.bbox[0] + cell.bbox[2]) * 0.5;
    const cy = (cell.bbox[1] + cell.bbox[3]) * 0.5;
    const dx = cx - viewCenterE;
    const dy = cy - viewCenterN;
    return dx * dx + dy * dy;
  };

  // Unconstrained project (no file points and no boundaries): cap center cells
  // and place remaining outer viewport cells into progressive donut rings so
  // zooming out on an empty georeferenced project still cannot clog bandwidth.
  if (!params.hasConstraint) {
    const sorted = [...cells].sort((a, b) => distToViewCenterSq(a) - distToViewCenterSq(b));
    const coreCap = Math.min(4, maxAutoTiles);
    const activeSet = new Set<string>();
    const activeTiles: LevelLockedCell[] = [];
    for (const cell of sorted) {
      if (params.unlockedCellKeys?.has(cell.cellKey) || activeTiles.length < coreCap) {
        activeTiles.push(cell);
        activeSet.add(cell.cellKey);
      }
    }
    const coreBounds = computeGridBounds(activeTiles);
    const outside = cells.filter(c => !activeSet.has(c.cellKey));
    const donutRings = aggregateIntoDonutRings(outside, coreBounds, exp, cellSize, maxDonutRings);
    return {
      exp,
      cellSize,
      activeTiles,
      donutRings,
      coreGridBounds: coreBounds,
    };
  }

  const bubbleAndUnlocked: LevelLockedCell[] = [];
  const unlockedOnly: LevelLockedCell[] = [];
  const outsideCells: LevelLockedCell[] = [];

  for (const cell of cells) {
    const isUnlocked = params.unlockedCellKeys?.has(cell.cellKey) ?? false;
    const inBubble = params.intersectsBubble(cell.bbox);
    if (isUnlocked) {
      unlockedOnly.push(cell);
    } else if (inBubble) {
      bubbleAndUnlocked.push(cell);
    } else {
      outsideCells.push(cell);
    }
  }

  // Sort bubble tiles closest to viewport center first; cap automatic bubble tiles
  // to `maxAutoTiles` (any overflow gently spills into Ring 1 so nothing is lost
  // while protecting bandwidth). Explicitly clicked donut tiles are always honored.
  bubbleAndUnlocked.sort((a, b) => distToViewCenterSq(a) - distToViewCenterSq(b));
  const cappedBubble = bubbleAndUnlocked.slice(0, maxAutoTiles);
  const overflowBubble = bubbleAndUnlocked.slice(maxAutoTiles);

  const activeTiles = [...cappedBubble, ...unlockedOnly];
  const remainingOutside = [...overflowBubble, ...outsideCells];

  // Anchor donut rings around the active core in view, or around the project's
  // active envelope when the user has panned completely outside the survey bubble!
  let coreBounds = computeGridBounds(activeTiles);
  if (!coreBounds && params.activeEnvelope) {
    const [eMinX, eMinY, eMaxX, eMaxY] = params.activeEnvelope;
    coreBounds = [
      Math.floor(eMinX / cellSize),
      Math.floor(eMinY / cellSize),
      Math.floor(eMaxX / cellSize),
      Math.floor(eMaxY / cellSize),
    ];
  }

  const donutRings = aggregateIntoDonutRings(
    remainingOutside,
    coreBounds,
    exp,
    cellSize,
    maxDonutRings,
  );

  return {
    exp,
    cellSize,
    activeTiles,
    donutRings,
    coreGridBounds: coreBounds,
  };
}

function computeGridBounds(cells: readonly LevelLockedCell[]): [number, number, number, number] | null {
  if (cells.length === 0) return null;
  let ix0 = Infinity;
  let iy0 = Infinity;
  let ix1 = -Infinity;
  let iy1 = -Infinity;
  for (const c of cells) {
    if (c.ix < ix0) ix0 = c.ix;
    if (c.iy < iy0) iy0 = c.iy;
    if (c.ix > ix1) ix1 = c.ix;
    if (c.iy > iy1) iy1 = c.iy;
  }
  return [ix0, iy0, ix1, iy1];
}

function chebyshevDistToGridBox(
  ix: number,
  iy: number,
  box: [number, number, number, number],
): number {
  const [ix0, iy0, ix1, iy1] = box;
  const dx = ix < ix0 ? ix0 - ix : ix > ix1 ? ix - ix1 : 0;
  const dy = iy < iy0 ? iy0 - iy : iy > iy1 ? iy - iy1 : 0;
  return Math.max(dx, dy);
}

function aggregateIntoDonutRings(
  outsideCells: readonly LevelLockedCell[],
  coreBounds: [number, number, number, number] | null,
  exp: number,
  cellSize: number,
  maxRings: number,
): DonutRingGroup[] {
  if (outsideCells.length === 0) return [];

  // Group cells by Chebyshev ring distance from `coreBounds`.
  // If `outsideCells` are far away (e.g. user panned several screens away from
  // the survey), rebase ring distances relative to the nearest visible cell so
  // Ring 1 is always immediately actionable in the current view.
  const rawDists = outsideCells.map(cell =>
    coreBounds ? Math.max(1, chebyshevDistToGridBox(cell.ix, cell.iy, coreBounds)) : 1,
  );
  const minDist = Math.min(...rawDists);
  const byRing = new Map<number, LevelLockedCell[]>();

  for (let i = 0; i < outsideCells.length; i++) {
    const normalizedRing = rawDists[i] - minDist + 1;
    if (normalizedRing > maxRings) continue;
    let bucket = byRing.get(normalizedRing);
    if (!bucket) {
      bucket = [];
      byRing.set(normalizedRing, bucket);
    }
    bucket.push(outsideCells[i]);
  }

  const rings: DonutRingGroup[] = [];
  const sortedIndices = [...byRing.keys()].sort((a, b) => a - b);

  for (const ringIndex of sortedIndices) {
    const tiles = byRing.get(ringIndex)!;
    const tBounds = computeGridBounds(tiles)!;
    const outerBbox: WorldBbox = [
      tBounds[0] * cellSize,
      tBounds[1] * cellSize,
      (tBounds[2] + 1) * cellSize,
      (tBounds[3] + 1) * cellSize,
    ];

    let innerHoleBbox: WorldBbox | null = null;
    if (coreBounds) {
      const expand = minDist + ringIndex - 2; // inner edge of this Chebyshev shell
      const hIx0 = coreBounds[0] - expand;
      const hIy0 = coreBounds[1] - expand;
      const hIx1 = coreBounds[2] + expand;
      const hIy1 = coreBounds[3] + expand;
      const candidateHole: WorldBbox = [
        hIx0 * cellSize,
        hIy0 * cellSize,
        (hIx1 + 1) * cellSize,
        (hIy1 + 1) * cellSize,
      ];
      // Only record an inner hole when it intersects the outer box
      if (
        candidateHole[2] > outerBbox[0] &&
        candidateHole[0] < outerBbox[2] &&
        candidateHole[3] > outerBbox[1] &&
        candidateHole[1] < outerBbox[3]
      ) {
        innerHoleBbox = candidateHole;
      }
    }

    rings.push({
      ringIndex,
      exp,
      cellSize,
      tiles,
      outerBbox,
      innerHoleBbox,
    });
  }

  return rings;
}

/**
 * Merge newly loaded tiles with previously cached canvas tiles, sorted from
 * coarsest (largest world area) at the bottom to finest (smallest world area)
 * on top.
 *
 * This powers smooth coarse-to-fine ("wash, rinse, repeat") refinement: when
 * the user downloads a coarse overview donut while zoomed out and then zooms
 * in, the coarse image remains visible as an underlay until sharper child tiles
 * finish loading on top of it, without ever painting blurry coarse pixels over
 * already-loaded sharp inner tiles!
 */
export function mergeAndSortTilesCoarseToFine<
  T extends { bbox: [number, number, number, number] },
>(
  existing: readonly T[],
  arrived: readonly T[],
  maxRetained = 64,
): T[] {
  const byKey = new Map<string, T>();
  for (const item of existing) {
    byKey.set(item.bbox.join(','), item);
  }
  for (const item of arrived) {
    byKey.set(item.bbox.join(','), item);
  }

  const all = [...byKey.values()];
  const areaOf = (t: T) =>
    Math.max(0, t.bbox[2] - t.bbox[0]) * Math.max(0, t.bbox[3] - t.bbox[1]);

  // If over budget, evict oldest entries first while keeping all newly arrived tiles.
  const arrivedKeys = new Set(arrived.map(t => t.bbox.join(',')));
  let trimmed = all;
  if (trimmed.length > maxRetained) {
    const keep: T[] = [];
    for (let i = trimmed.length - 1; i >= 0 && keep.length < maxRetained; i--) {
      const candidate = trimmed[i];
      if (arrivedKeys.has(candidate.bbox.join(',')) || keep.length < maxRetained) {
        keep.push(candidate);
      }
    }
    trimmed = keep.reverse();
  }

  // Painter's order: largest world cell first (bottom), smallest world cell last (top).
  return [...trimmed].sort((a, b) => areaOf(b) - areaOf(a));
}
