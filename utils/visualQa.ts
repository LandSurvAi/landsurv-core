/**
 * Post-Draw Visual QA Patcher.
 *
 * Flips Visual QA from a slow pre-draw connect-the-dots guesser into a
 * fast, surgical post-draw visual verifier:
 *
 *   1. Deterministic Field-to-Finish (F2F) draws the linework onto the canvas
 *      immediately (~15 ms).
 *   2. This module builds a compact inventory of open rail endpoints and up to
 *      2 zoomed-in camera windows centered on any gaps or suspect jumps.
 *   3. Visual QA renders 1 overview + up to 2 gap close-ups of the
 *      FINISHED linework over the points, and asks a fast vision pass for a
 *      tiny JSON surgical patch (`stitch`, `removeSegments`, `removePolylines`).
 *   4. `applyVisualQaPatch` validates every patch against strict survey
 *      guardrails (existing point numbers only, no TB/BB/control conflation,
 *      no cross-road driveway jumps, bounded hop length) before mutating lines.
 */

import type { SurveyLine, SurveyPoint } from '../types.ts';
import type { VisionDefectMarker, VisionFailureWindow } from './civilDrafterVision.ts';
import { isPureEmbankmentBankDescription } from './linework.ts';
import {
  buildCurveSafeRails,
  classifySurveyPointCode,
  extractBuildingFootprints,
  isParkingStallOrMarkingRequest,
  isUncodedRoadContinuationShot,
  segmentCrossesRoadBarrier,
  segmentSlicesThroughBuilding,
  type RoadBarrierSegment,
} from './pointFeatureDrafter.ts';
import {
  extractRoadGrounding,
  runRoadTakeReview,
  type RoadTakeReport,
} from './roadTakeReview.ts';

export interface DrawnRailSummary {
  polylineId: string;
  layer: string;
  startPn: string;
  /** Adjacent vertex connected to `startPn` when the rail has >= 2 segments. */
  startNextPn?: string;
  endPn: string;
  /** Adjacent vertex connected to `endPn` when the rail has >= 2 segments. */
  endPrevPn?: string;
  startE: number;
  startN: number;
  endE: number;
  endN: number;
  startDesc: string;
  endDesc: string;
  segmentCount: number;
  lengthFt: number;
  /** Typical segment spacing (ft) when the rail is a row of evenly spaced marks. */
  evenSpacingFt?: number;
  /** True when the rail looks like connected one-end marks (e.g. parking stalls). */
  possibleOneEndMarks?: boolean;
}

export interface CandidateGap {
  id: string;
  layer: string;
  fromRail: string;
  toRail: string;
  fromPn: string;
  toPn: string;
  gapFt: number;
  midE: number;
  midN: number;
  /** Unconnected same-family shots sitting inside the gap corridor. */
  intermediatePns: string[];
}

export interface OpenRoadContinuation {
  id: string;
  polylineId: string;
  layer: string;
  end: 'start' | 'end';
  tipPn: string;
  tipE: number;
  tipN: number;
  maxReachFt: number;
  midE: number;
  midN: number;
  /** Unlinked shots directly along the outward tangent, ordered nearest→farthest. */
  aheadShots: Array<{
    pointNumber: string;
    description: string;
    aheadFt: number;
    lateralFt: number;
    isRoadCoded: boolean;
  }>;
}

export interface UnlinkedChain {
  id: string;
  layer: string;
  family: string;
  familyLabel: string;
  /** Point numbers in survey order (start -> end of the missed feature). */
  pointNumbers: string[];
  lengthFt: number;
  minE: number;
  maxE: number;
  minN: number;
  maxN: number;
  /** Typical spacing (ft) when the shots are evenly spaced single marks. */
  evenSpacingFt?: number;
  /**
   * True when the chain is evenly spaced single shots (~6–14 ft apart) — the
   * signature of one-end marks such as parking-stall paint lines, not a
   * continuous rail. Verify against the aerial image before drawing.
   */
  possibleOneEndMarks?: boolean;
}

export interface VisualQaContext {
  rails: DrawnRailSummary[];
  openGaps: CandidateGap[];
  openContinuations: OpenRoadContinuation[];
  /** Complete coded point chains that the first draft did not link. */
  unlinkedChains: UnlinkedChain[];
  failureWindows: VisionFailureWindow[];
  defectMarkers: VisionDefectMarker[];
  totalLines: number;
}

export interface VisualQaStitchOp {
  from: string;
  to: string;
  via?: string[];
  layer?: string;
  polylineId?: string;
  reason?: string;
}

export interface VisualQaRemoveSegmentOp {
  from: string;
  to: string;
  reason?: string;
}

export interface VisualQaRemovePolylineOp {
  polylineId: string;
  reason?: string;
}

export interface VisualQaAddRailOp {
  /** Ordered survey point numbers of a whole missed chain. */
  points: string[];
  layer?: string;
  polylineId?: string;
  reason?: string;
}

export interface VisualQaPatch {
  status: 'clean' | 'patched';
  summary: string;
  /** The reviewer's reading of the whole site layout (what the point patterns are). */
  layoutSynthesis?: string;
  sanityCheckNotes?: string;
  question?: string;
  /** Live, scene-specific reply/action choices tailored to `question` (never generic boilerplate). */
  options?: string[];
  stitch: VisualQaStitchOp[];
  /** Draw complete new rails through unlinked coded point chains. */
  addRails?: VisualQaAddRailOp[];
  removeSegments: VisualQaRemoveSegmentOp[];
  removePolylines: VisualQaRemovePolylineOp[];
}

export interface VisualQaApplyResult {
  lines: SurveyLine[];
  changed: boolean;
  addedSegments: number;
  removedSegments: number;
  cleanedOverlaps: number;
  rejectedOps: number;
  summary: string;
}

export interface OverlapCleanupResult {
  lines: SurveyLine[];
  removedCount: number;
  trimmedCount: number;
}

const ROAD_LAYER_RE = /(?:ROAD|PAV|CURB|SHLD|CNTR|CENTER|PAINT|EOP|EP)/i;
const DRIVEWAY_LAYER_RE = /(?:DRIVE|DRWY|DW)/i;
const CONTROL_DESC_RE =
  /\b(?:TSPK|SPK|PK|MAG|IP|IPF|IR|IRF|PIN|MON|REBAR|RB|COR|CALC|CP|CTRL|TRAV|BM|TBM)\b/i;
function dist(aE: number, aN: number, bE: number, bN: number): number {
  return Math.hypot(bE - aE, bN - aN);
}

/**
 * True when every point of a stitch sits on one straight bearing. Uncoded
 * shots are accepted as road-continuation evidence only through a straight
 * corridor, so a blank monument / house corner / tree shot can never be used
 * as a hinge that bends a pavement edge across the site.
 */
function isStraightCorridorEvidence(seq: ReadonlyArray<SurveyPoint>): boolean {
  if (seq.length < 2) return false;
  const a = seq[0];
  const b = seq[seq.length - 1];
  const chord = dist(a.easting, a.northing, b.easting, b.northing);
  if (chord < 1) return false;
  const ux = (b.easting - a.easting) / chord;
  const uy = (b.northing - a.northing) / chord;
  const maxOff = Math.min(6, Math.max(2, chord * 0.01));
  for (const p of seq) {
    const dx = p.easting - a.easting;
    const dy = p.northing - a.northing;
    const along = dx * ux + dy * uy;
    if (along < -1 || along > chord + 1) return false; // no doubling back
    if (Math.abs(dx * uy - dy * ux) > maxOff) return false;
  }
  return true;
}

/** Bearing of the longest drawn segment touching `pn` (a rail's own tangent). */
function railBearingAt(
  lines: ReadonlyArray<SurveyLine>,
  pn: string,
  pointLookup: ReadonlyMap<string, SurveyPoint>,
): { x: number; y: number } | null {
  let best: { x: number; y: number; len: number } | null = null;
  for (const line of lines) {
    let otherPn = '';
    if (line.from === pn) otherPn = line.to;
    else if (line.to === pn) otherPn = line.from;
    else continue;
    const a = pointLookup.get(pn);
    const b = pointLookup.get(otherPn);
    const ax = a?.easting ?? line.fromPt?.x;
    const ay = a?.northing ?? line.fromPt?.y;
    const bx = b?.easting ?? line.toPt?.x;
    const by = b?.northing ?? line.toPt?.y;
    if (ax === undefined || ay === undefined || bx === undefined || by === undefined) continue;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1) continue;
    if (!best || len > best.len) best = { x: (bx - ax) / len, y: (by - ay) / len, len };
  }
  return best ? { x: best.x, y: best.y } : null;
}

/** Layer implied by the coded survey points themselves (e.g. SWL -> L-ROAD-PAINT-W). */
function inferLayerForSequence(seq: ReadonlyArray<SurveyPoint>): string | undefined {
  const counts = new Map<string, number>();
  for (const pt of seq) {
    const c = classifySurveyPointCode(pt);
    if (!c?.defaultLayer) continue;
    counts.set(c.defaultLayer, (counts.get(c.defaultLayer) ?? 0) + 1);
  }
  let best: string | undefined;
  let bestCount = 0;
  for (const [layer, count] of counts.entries()) {
    if (count > bestCount) {
      best = layer;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Inspect freshly drafted linework to summarize every polyline rail, locate
 * open same-layer gaps (up to 450 ft) with any unlinked intermediate shots,
 * and generate up to 2 zoomed-in Visual QA inspection windows.
 */
/**
 * Detect a row of evenly spaced single marks (parking-stall end marks).
 * Returns the median spacing in feet when at least 4 shots sit on a regular
 * ~6–14 ft cadence, otherwise null.
 */
function detectEvenSpacing(steps: number[]): number | null {
  if (steps.length < 3) return null;
  const sorted = [...steps].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
  if (!Number.isFinite(median) || median < 6 || median > 14) return null;
  const regular = steps.filter(step => step >= median * 0.7 && step <= median * 1.4).length;
  return regular >= Math.ceil(steps.length * 0.8) ? median : null;
}

export interface VisualQaContextOptions {
  /** Max drawn rails summarised (default 40). */
  maxRails?: number;
  /** Max candidate gaps listed (default 6). */
  maxGaps?: number;
  /** Max open-end continuation entries listed (default 8). */
  maxContinuations?: number;
  /** Max zoom windows rendered for defects (default 2). */
  maxFailureWindows?: number;
  /** Max unlinked coded point chains reported for new rails (default 6). */
  maxUnlinkedChains?: number;
}

export function buildVisualQaContext(
  drawnLines: ReadonlyArray<SurveyLine>,
  allPoints: ReadonlyArray<SurveyPoint>,
  options: VisualQaContextOptions = {},
): VisualQaContext {
  const maxRails = Math.max(1, Math.round(options.maxRails ?? 40));
  const maxGaps = Math.max(1, Math.round(options.maxGaps ?? 6));
  const maxContinuations = Math.max(1, Math.round(options.maxContinuations ?? 8));
  const maxFailureWindows = Math.max(1, Math.round(options.maxFailureWindows ?? 2));
  const maxUnlinkedChains = Math.max(1, Math.round(options.maxUnlinkedChains ?? 6));
  const pointByPn = new Map<string, SurveyPoint>(allPoints.map(p => [p.pointNumber, p]));
  const usedPns = new Set<string>();
  const byPid = new Map<string, SurveyLine[]>();

  drawnLines.forEach((line, idx) => {
    if (line.hidden) return;
    usedPns.add(line.from);
    usedPns.add(line.to);
    const pid = line.polylineId?.trim() || `seg-${idx}`;
    const bucket = byPid.get(pid) ?? [];
    bucket.push(line);
    byPid.set(pid, bucket);
  });

  const rails: DrawnRailSummary[] = [];
  for (const [polylineId, segs] of byPid.entries()) {
    if (segs.length === 0) continue;
    const first = segs[0];
    const last = segs[segs.length - 1];
    const startPt = pointByPn.get(first.from);
    const endPt = pointByPn.get(last.to);
    const startE = startPt?.easting ?? first.fromPt?.x;
    const startN = startPt?.northing ?? first.fromPt?.y;
    const endE = endPt?.easting ?? last.toPt?.x;
    const endN = endPt?.northing ?? last.toPt?.y;
    if (
      startE === undefined || startN === undefined
      || endE === undefined || endN === undefined
      || ![startE, startN, endE, endN].every(Number.isFinite)
    ) {
      continue;
    }

    let lengthFt = 0;
    const segLengths: number[] = [];
    for (const s of segs) {
      const a = pointByPn.get(s.from);
      const b = pointByPn.get(s.to);
      const ax = a?.easting ?? s.fromPt?.x ?? 0;
      const ay = a?.northing ?? s.fromPt?.y ?? 0;
      const bx = b?.easting ?? s.toPt?.x ?? 0;
      const by = b?.northing ?? s.toPt?.y ?? 0;
      const segLen = dist(ax, ay, bx, by);
      lengthFt += segLen;
      segLengths.push(segLen);
    }
    const railSpacing = detectEvenSpacing(segLengths);

    rails.push({
      polylineId,
      layer: first.layer ?? 'L-LINEWORK',
      startPn: first.from,
      startNextPn: segs.length >= 2 ? first.to : undefined,
      endPn: last.to,
      endPrevPn: segs.length >= 2 ? last.from : undefined,
      startE,
      startN,
      endE,
      endN,
      startDesc: startPt?.description ?? '',
      endDesc: endPt?.description ?? '',
      segmentCount: segs.length,
      lengthFt: Math.round(lengthFt),
      ...(railSpacing ? { evenSpacingFt: Math.round(railSpacing), possibleOneEndMarks: true } : {}),
    });
  }

  // Locate open endpoint pairs on the same layer within 450 ft.
  const openGaps: CandidateGap[] = [];
  const classifiedByPn = new Map<string, ReturnType<typeof classifySurveyPointCode>>();
  for (const p of allPoints) {
    const c = classifySurveyPointCode(p);
    if (c) classifiedByPn.set(p.pointNumber, c);
  }

  for (let i = 0; i < rails.length; i++) {
    for (let j = i + 1; j < rails.length; j++) {
      const a = rails[i];
      const b = rails[j];
      if (a.layer.toUpperCase() !== b.layer.toUpperCase()) continue;
      // Short parallel parking-stall lines are not road rails to gap-stitch.
      if (/^f2f-parking-stall-/.test(a.polylineId) || /^f2f-parking-stall-/.test(b.polylineId)) continue;

      const pairs: Array<{ fromPn: string; fE: number; fN: number; toPn: string; tE: number; tN: number }> = [
        { fromPn: a.endPn, fE: a.endE, fN: a.endN, toPn: b.startPn, tE: b.startE, tN: b.startN },
        { fromPn: a.endPn, fE: a.endE, fN: a.endN, toPn: b.endPn, tE: b.endE, tN: b.endN },
        { fromPn: a.startPn, fE: a.startE, fN: a.startN, toPn: b.startPn, tE: b.startE, tN: b.startN },
        { fromPn: a.startPn, fE: a.startE, fN: a.startN, toPn: b.endPn, tE: b.endE, tN: b.endN },
      ];

      let bestPair = pairs[0];
      let bestDist = Infinity;
      for (const pair of pairs) {
        if (pair.fromPn === pair.toPn) continue;
        const d = dist(pair.fE, pair.fN, pair.tE, pair.tN);
        if (d < bestDist) {
          bestDist = d;
          bestPair = pair;
        }
      }

      const maxGap = DRIVEWAY_LAYER_RE.test(a.layer) ? 90 : 750;
      if (bestDist < 12 || bestDist > maxGap) continue;

      // Find unconnected points of the same feature family inside the gap box.
      const famA = classifiedByPn.get(bestPair.fromPn)?.family;
      const minE = Math.min(bestPair.fE, bestPair.tE) - 35;
      const maxE = Math.max(bestPair.fE, bestPair.tE) + 35;
      const minN = Math.min(bestPair.fN, bestPair.tN) - 35;
      const maxN = Math.max(bestPair.fN, bestPair.tN) + 35;

      const intermediatePns: string[] = [];
      if (famA) {
        for (const p of allPoints) {
          if (usedPns.has(p.pointNumber)) continue;
          if (p.easting < minE || p.easting > maxE || p.northing < minN || p.northing > maxN) continue;
          const fam = classifiedByPn.get(p.pointNumber)?.family;
          // Same-family shots anywhere in the gap box, or an uncoded station
          // sitting on the gap chord itself (the road continues through it).
          const uncodedOnChord = !fam
            && isUncodedRoadContinuationShot(p.description)
            && Math.abs(
              (p.easting - bestPair.fE) * (bestPair.tN - bestPair.fN)
              - (p.northing - bestPair.fN) * (bestPair.tE - bestPair.fE),
            ) / Math.max(1, bestDist) <= 4;
          if (fam !== famA && !uncodedOnChord) continue;
          intermediatePns.push(p.pointNumber);
          if (intermediatePns.length >= 12) break;
        }
      }

      openGaps.push({
        id: `GAP-${openGaps.length + 1}`,
        layer: a.layer,
        fromRail: a.polylineId,
        toRail: b.polylineId,
        fromPn: bestPair.fromPn,
        toPn: bestPair.toPn,
        gapFt: Math.round(bestDist),
        midE: (bestPair.fE + bestPair.tE) / 2,
        midN: (bestPair.fN + bestPair.tN) / 2,
        intermediatePns,
      });
    }
  }

  // Prioritize road gaps and larger gaps first.
  openGaps.sort((a, b) => {
    const aRoad = ROAD_LAYER_RE.test(a.layer) ? 1 : 0;
    const bRoad = ROAD_LAYER_RE.test(b.layer) ? 1 : 0;
    if (aRoad !== bRoad) return bRoad - aRoad;
    return b.gapFt - a.gapFt;
  });

  const topGaps = openGaps.slice(0, maxGaps);
  const failureWindows: VisionFailureWindow[] = [];
  const defectMarkers: VisionDefectMarker[] = [];

  // Detect EVERY complete coded point chain that the first draft did not link —
  // white/yellow road paint (SWL/WL/DYL), pavement edges, curbs, sidewalks,
  // driveways, breaklines, fences, walls, tree lines. These are whole missed
  // features, not gaps between rails, so Visual QA gets their exact ordered
  // point numbers to draw as new rails.
  const unlinkedByGroup = new Map<string, Array<{ pt: SurveyPoint; family: string; layer: string }>>();
  for (const p of allPoints) {
    if (usedPns.has(p.pointNumber)) continue;
    if (!Number.isFinite(p.easting) || !Number.isFinite(p.northing)) continue;
    const c = classifiedByPn.get(p.pointNumber);
    if (!c) continue;
    const bucket = unlinkedByGroup.get(c.railGroupKey) ?? [];
    bucket.push({ pt: p, family: c.family, layer: c.defaultLayer });
    unlinkedByGroup.set(c.railGroupKey, bucket);
  }

  const UNLINKED_FAMILY_LABELS: Record<string, string> = {
    'road-edge': 'Road Edge (EP/EOP)',
    'road-curb': 'Road Curb/Gutter',
    'road-shoulder': 'Road Shoulder',
    'road-paint-yellow': 'Yellow Road Paint (DYL)',
    'road-paint-white': 'White Road Paint (WL/SWL)',
    'road-centerline': 'Road Centerline (CL)',
    driveway: 'Driveway / Parking',
    sidewalk: 'Sidewalk',
    breakline: 'Breakline (TB/BB)',
    fence: 'Fence',
    wall: 'Wall',
    treeline: 'Tree Line',
  };

  const allUnlinkedChains: UnlinkedChain[] = [];
  for (const items of unlinkedByGroup.values()) {
    if (items.length < 2) continue;
    const family = items[0].family;
    const layer = items[0].layer;
    const isCorner = family === 'fence' || family === 'wall';
    const railsFound = buildCurveSafeRails(
      items.map(i => ({
        pointNumber: i.pt.pointNumber,
        easting: i.pt.easting,
        northing: i.pt.northing,
      })),
      [],
      [],
      {
        maxHardGapFt: family === 'driveway' ? 70 : family === 'sidewalk' ? 95 : 140,
        minAdaptiveGapFt: family === 'driveway' ? 35 : family === 'sidewalk' ? 45 : 65,
        minTangentDot: family === 'breakline' ? 0.68 : 0.72,
        maxLateralFt: family === 'driveway' ? 24 : family === 'sidewalk' ? 10 : 18,
        maxLateralStepFraction: family === 'driveway' ? 0.72 : 0.35,
        tangentWindowFt: family === 'driveway' ? 55 : family === 'sidewalk' ? 85 : 140,
        pairMaxGapFt: family === 'driveway' ? 150 : undefined,
        repairShortFeatureRail: family === 'driveway',
        allowSharpCorners: isCorner,
      },
    );
    for (const rail of railsFound) {
      if (rail.length < 2) continue;
      let lengthFt = 0;
      let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
      const steps: number[] = [];
      for (let i = 0; i < rail.length; i++) {
        const pt = pointByPn.get(rail[i]);
        if (!pt) continue;
        if (pt.easting < minE) minE = pt.easting;
        if (pt.easting > maxE) maxE = pt.easting;
        if (pt.northing < minN) minN = pt.northing;
        if (pt.northing > maxN) maxN = pt.northing;
        if (i > 0) {
          const prev = pointByPn.get(rail[i - 1]);
          if (prev) {
            const step = dist(prev.easting, prev.northing, pt.easting, pt.northing);
            lengthFt += step;
            steps.push(step);
          }
        }
      }
      if (!Number.isFinite(minE) || !Number.isFinite(minN)) continue;
      // Ignore tiny two-shot stubs unless they span real feature length.
      if (rail.length === 2 && lengthFt < 40) continue;
      const spacing = detectEvenSpacing(steps);
      allUnlinkedChains.push({
        id: '',
        layer,
        family,
        familyLabel: UNLINKED_FAMILY_LABELS[family] ?? family,
        pointNumbers: rail,
        lengthFt: Math.round(lengthFt),
        minE,
        maxE,
        minN,
        maxN,
        ...(spacing ? { evenSpacingFt: Math.round(spacing), possibleOneEndMarks: true } : {}),
      });
    }
  }
  allUnlinkedChains.sort((a, b) => b.lengthFt - a.lengthFt || b.pointNumbers.length - a.pointNumbers.length);
  const topUnlinkedChains = allUnlinkedChains.slice(0, maxUnlinkedChains);
  topUnlinkedChains.forEach((chain, idx) => {
    chain.id = `UNLINKED-${idx + 1}`;
  });

  // Spend most close-up frames on the largest missed chains but keep at least
  // one slot for continuation/gap windows when the mode allows more than one.
  const chainWindowSlots = Math.max(1, maxFailureWindows - 1);
  for (const chain of topUnlinkedChains.slice(0, chainWindowSlots)) {
    if (failureWindows.length >= maxFailureWindows) break;
    const spanE = chain.maxE - chain.minE;
    const spanN = chain.maxN - chain.minN;
    const pad = Math.max(60, Math.min(260, Math.max(spanE, spanN) * 0.35));
    failureWindows.push({
      corridorId: chain.layer,
      gate: 'visual-qa-unlinked-chain',
      stationStartFt: 0,
      stationEndFt: chain.lengthFt,
      bounds: {
        minE: chain.minE - pad,
        maxE: chain.maxE + pad,
        minN: chain.minN - pad,
        maxN: chain.maxN + pad,
      },
      label: `${chain.id} · ${chain.layer} (${chain.pointNumbers.length} unlinked shots, ${chain.lengthFt} ft)`,
    });
    defectMarkers.push({
      easting: (chain.minE + chain.maxE) / 2,
      northing: (chain.minN + chain.maxN) / 2,
      label: `${chain.id} · ${chain.pointNumbers.length} pts`,
      severity: 'red',
    });
  }

  // Scan forward from every open road rail endpoint (start & end) up to 1,400 ft
  // to list unlinked shots continuing along the road's bearing (catches roads
  // that stopped halfway due to sparse spacing or an alternate field code).
  const openContinuations: OpenRoadContinuation[] = [];
  for (const rail of rails) {
    if (!ROAD_LAYER_RE.test(rail.layer)) continue;
    // A stall line ends at a curb/stall depth, not at a continuing road corridor.
    if (/^f2f-parking-stall-/.test(rail.polylineId)) continue;
    const segs = byPid.get(rail.polylineId);
    if (!segs || segs.length === 0) continue;

    // Build ordered vertex list for this rail to get stable outward tangents.
    const railPts: Array<{ pn: string; e: number; n: number }> = [];
    for (let sIdx = 0; sIdx < segs.length; sIdx++) {
      const s = segs[sIdx];
      const a = pointByPn.get(s.from);
      const ae = a?.easting ?? s.fromPt?.x;
      const an = a?.northing ?? s.fromPt?.y;
      if (sIdx === 0 && ae !== undefined && an !== undefined) {
        railPts.push({ pn: s.from, e: ae, n: an });
      }
      const b = pointByPn.get(s.to);
      const be = b?.easting ?? s.toPt?.x;
      const bn = b?.northing ?? s.toPt?.y;
      if (be !== undefined && bn !== undefined) {
        railPts.push({ pn: s.to, e: be, n: bn });
      }
    }
    if (railPts.length < 2) continue;

    for (const end of ['start', 'end'] as const) {
      const atStart = end === 'start';
      const tip = atStart ? railPts[0] : railPts[railPts.length - 1];
      const back = atStart
        ? railPts[Math.min(3, railPts.length - 1)]
        : railPts[Math.max(0, railPts.length - 4)];
      const dxOut = tip.e - back.e;
      const dyOut = tip.n - back.n;
      const outLen = Math.hypot(dxOut, dyOut);
      if (outLen < 1) continue;
      const ux = dxOut / outLen;
      const uy = dyOut / outLen;

      const aheadShots: OpenRoadContinuation['aheadShots'] = [];
      for (const p of allPoints) {
        if (usedPns.has(p.pointNumber)) continue;
        if (!Number.isFinite(p.easting) || !Number.isFinite(p.northing)) continue;
        if (CONTROL_DESC_RE.test(p.description ?? '')) continue;
        if (isPureEmbankmentBankDescription(p.description)) continue;
        const c = classifiedByPn.get(p.pointNumber);
        if (c?.family === 'driveway' || c?.family === 'breakline' || c?.family === 'fence' || c?.family === 'wall') {
          continue;
        }
        const dx = p.easting - tip.e;
        const dy = p.northing - tip.n;
        const ahead = dx * ux + dy * uy;
        if (ahead < 15 || ahead > 1400) continue;
        const lateral = Math.abs(dx * uy - dy * ux);
        const maxLat = Math.min(75, Math.max(22, ahead * 0.14));
        if (lateral > maxLat) continue;

        const isRoadCoded = Boolean(
          c && (
            c.family === 'road-edge'
            || c.family === 'road-curb'
            || c.family === 'road-shoulder'
            || c.family === 'road-paint-yellow'
            || c.family === 'road-paint-white'
            || c.family === 'road-centerline'
          ),
        );
        // Only blank stations and pure curve keys can continue the pavement. A
        // named shot (property-corner LOOKS, monument, topo note) is not road
        // evidence no matter how close it sits to the bearing.
        if (!isRoadCoded && !isUncodedRoadContinuationShot(p.description)) continue;
        // For non-road-coded continuation shots, require a tighter corridor:
        // those are the sparse stations continuing the pavement. An unrelated
        // blank topo shot 40+ ft off the line is not.
        if (!isRoadCoded) {
          const corridorLatFt = Math.min(16, Math.max(6, ahead * 0.02));
          if (lateral > corridorLatFt) continue;
        }

        aheadShots.push({
          pointNumber: p.pointNumber,
          description: (p.description ?? '').trim(),
          aheadFt: Math.round(ahead),
          lateralFt: Math.round(lateral),
          isRoadCoded,
        });
      }

      if (aheadShots.length === 0) continue;
      aheadShots.sort((a, b) => a.aheadFt - b.aheadFt);
      const topShots = aheadShots.slice(0, 14);
      const farthest = topShots[topShots.length - 1];
      const farPt = pointByPn.get(farthest.pointNumber)!;
      openContinuations.push({
        id: `EXT-${openContinuations.length + 1}`,
        polylineId: rail.polylineId,
        layer: rail.layer,
        end,
        tipPn: tip.pn,
        tipE: tip.e,
        tipN: tip.n,
        maxReachFt: farthest.aheadFt,
        midE: (tip.e + farPt.easting) / 2,
        midN: (tip.n + farPt.northing) / 2,
        aheadShots: topShots,
      });
    }
  }

  openContinuations.sort((a, b) => {
    const aRoadCount = a.aheadShots.filter(s => s.isRoadCoded).length;
    const bRoadCount = b.aheadShots.filter(s => s.isRoadCoded).length;
    if (aRoadCount !== bRoadCount) return bRoadCount - aRoadCount;
    return b.maxReachFt - a.maxReachFt;
  });

  // Add a dedicated Visual QA zoom window for the largest truncated road continuation.
  for (const cont of openContinuations.slice(0, 1)) {
    if (failureWindows.length >= maxFailureWindows) break;
    const halfSpan = Math.max(160, Math.min(480, cont.maxReachFt * 0.65));
    failureWindows.push({
      corridorId: cont.layer,
      gate: 'visual-qa-road-continuation',
      stationStartFt: 0,
      stationEndFt: cont.maxReachFt,
      bounds: {
        minE: cont.midE - halfSpan,
        maxE: cont.midE + halfSpan,
        minN: cont.midN - halfSpan,
        maxN: cont.midN + halfSpan,
      },
      label: `${cont.id} · ${cont.polylineId} (${cont.aheadShots.length} shots up to ${cont.maxReachFt} ft ahead of #${cont.tipPn})`,
    });
    defectMarkers.push({
      easting: cont.tipE,
      northing: cont.tipN,
      label: `${cont.id} +${cont.maxReachFt}ft`,
      severity: 'red',
    });
  }

  for (const gap of topGaps.slice(0, 2)) {
    if (failureWindows.length >= maxFailureWindows) break;
    const halfSpan = Math.max(110, Math.min(280, gap.gapFt * 0.85));
    // Avoid overlapping windows right next to each other.
    const overlapsExisting = failureWindows.some(w => {
      const cx = (w.bounds.minE + w.bounds.maxE) / 2;
      const cy = (w.bounds.minN + w.bounds.maxN) / 2;
      return dist(cx, cy, gap.midE, gap.midN) < halfSpan * 0.9;
    });
    if (!overlapsExisting) {
      failureWindows.push({
        corridorId: gap.layer,
        gate: 'visual-qa-gap',
        stationStartFt: 0,
        stationEndFt: gap.gapFt,
        bounds: {
          minE: gap.midE - halfSpan,
          maxE: gap.midE + halfSpan,
          minN: gap.midN - halfSpan,
          maxN: gap.midN + halfSpan,
        },
        label: `${gap.id} · ${gap.layer} (${gap.gapFt} ft between #${gap.fromPn} and #${gap.toPn})`,
      });
    }
    defectMarkers.push({
      easting: gap.midE,
      northing: gap.midN,
      label: `${gap.id} ${gap.gapFt}ft`,
      severity: gap.gapFt >= 80 ? 'red' : 'amber',
    });
  }

  return {
    rails: rails.slice(0, maxRails),
    openGaps: openGaps.slice(0, maxGaps),
    openContinuations: openContinuations.slice(0, maxContinuations),
    unlinkedChains: topUnlinkedChains,
    failureWindows,
    defectMarkers,
    totalLines: drawnLines.length,
  };
}

export interface VisualQaPromptOptions {
  /** Direct feedback from the surveyor about what looks wrong. */
  userFeedback?: string;
  /** True when a Google Maps reference image is attached for sanity checking. */
  hasGoogleMapSanityCheck?: boolean;
  /** True when an aerial/map reference frame (loaded map tiles or Google Maps) is attached. */
  hasAerialReference?: boolean;
  /** Summary/question from the immediately preceding Visual QA turn for multi-turn continuity. */
  previousNote?: string;
  /** Max drawn rails listed in the prompt (default 28). */
  maxRailLines?: number;
  /** Feedback from the previous review round (e.g. why a patch was rejected). */
  reviewFeedback?: string;
}

/**
 * Build a short, laser-focused prompt for the post-draw Visual QA pass.
 * Returns ONLY a tiny JSON patch (never asks the LLM to re-emit the
 * whole drawing).
 */
export function buildVisualQaPrompt(
  ctx: VisualQaContext,
  userQuery: string,
  frameLabels: string[],
  options: VisualQaPromptOptions = {},
): string {
  const railLines = ctx.rails.slice(0, Math.max(1, Math.round(options.maxRailLines ?? 28))).map(r => {
    const startEdge = r.startNextPn
      ? `#${r.startPn}(${r.startDesc})→#${r.startNextPn}`
      : `#${r.startPn}(${r.startDesc})`;
    const endEdge = r.endPrevPn
      ? `#${r.endPrevPn}→#${r.endPn}(${r.endDesc})`
      : `#${r.endPn}(${r.endDesc})`;
    const span = r.startNextPn || r.endPrevPn ? `${startEdge} … ${endEdge}` : `${startEdge} → ${endEdge}`;
    const spacingNote = r.possibleOneEndMarks
      ? ` · EVEN ~${r.evenSpacingFt} ft SEGMENTS — check the aerial: may be connected ONE-END MARKS (e.g. parking stall paint), not a continuous line`
      : '';
    return `  - ${r.polylineId} [${r.layer}] ${span} · ${r.segmentCount} segs, ${r.lengthFt} ft${spacingNote}`;
  });

  const gapLines = ctx.openGaps.length > 0
    ? ctx.openGaps.map(g =>
        `  - ${g.id} [${g.layer}]: #${g.fromPn} (${g.fromRail}) ↔ #${g.toPn} (${g.toRail}) · ${g.gapFt} ft` +
        (g.intermediatePns.length > 0 ? ` · unlinked shots in gap: [${g.intermediatePns.join(', ')}]` : ''),
      )
    : ['  - (none between two drawn rails)'];

  const unlinkedChains = ctx.unlinkedChains ?? [];
  const unlinkedChainLines = unlinkedChains.length > 0
    ? unlinkedChains.map(c =>
        `  - ${c.id} [${c.layer} · ${c.familyLabel}] ${c.pointNumbers.length} shots, ${c.lengthFt} ft, in survey order: ` +
        c.pointNumbers.map(pn => `#${pn}`).join(', ') +
        (c.possibleOneEndMarks
          ? ` · EVEN ~${c.evenSpacingFt} ft SPACING — likely ONE-END MARKS (e.g. parking stall paint), NOT a continuous rail`
          : ''),
      )
    : ['  - (none — every coded point chain is connected to a drawn rail)'];

  const continuationLines = ctx.openContinuations.length > 0
    ? ctx.openContinuations.map(c => {
        const shots = c.aheadShots
          .slice(0, 10)
          .map(s => `#${s.pointNumber}(${s.description || 'blank'} @${s.aheadFt}ft)`)
          .join(', ');
        return `  - ${c.id} [${c.layer}] past ${c.polylineId} ${c.end} #${c.tipPn}: ${shots}`;
      })
    : ['  - (no unlinked shots found directly ahead of open road endpoints)'];

  const priorTurnBlock = options.previousNote?.trim()
    ? [
        '',
        'PRIOR VISUAL QA OBSERVATION (for continuity if the operator is replying to your last question):',
        `  "${options.previousNote.trim()}"`,
        '  If the operator\'s feedback confirms or chooses an action you just proposed, execute it directly via `stitch`, `removeSegments`, or `removePolylines` using the exact point numbers and rail endpoints listed below.',
      ]
    : [];

  const feedbackBlock = options.userFeedback?.trim()
    ? [
        '',
        `OPERATOR FEEDBACK (PRIORITIZE FIXING THIS): "${options.userFeedback.trim()}"`,
        'Address the operator\'s concern directly using the real survey point numbers below. If you need confirmation or cannot fix it automatically, explain what you see, ask a concise follow-up question in `"question"`, and provide 2–3 concrete, scene-specific clickable replies in `"options"`.',
      ]
    : [];

  const reviewFeedbackBlock = options.reviewFeedback?.trim()
    ? [
        '',
        'PREVIOUS REVIEW ROUND FEEDBACK (fix this before replying):',
        `  "${options.reviewFeedback.trim()}"`,
      ]
    : [];

  const hasAerialReference = Boolean(options.hasAerialReference ?? options.hasGoogleMapSanityCheck);
  const parkingMarkingRequest = isParkingStallOrMarkingRequest(userQuery);
  const googleMapsBlock = hasAerialReference
    ? [
        '',
        'AERIAL LAYOUT REFERENCE (map/aerial imagery is attached — READ THE SITE WITH IT):',
        'Use the attached aerial image FIRST to understand the whole layout before any edit: roads, drive aisles, parking stalls, islands, curbs, sidewalks, buildings, painted markings.',
        '  • Cross-check the point patterns against the aerial and say what the points are calling out.',
        '  • Surveyors often mark only ONE END of a parking-stall paint line. A row of evenly spaced single marks (about 8–11 ft apart) beside a paved aisle, matching painted stall lines on the aerial, is a parking-stall pattern — not a continuous line. Do NOT connect those marks into one rail. Name the pattern in `"layoutSynthesis"`; if the operator explicitly asked for parking stalls/spaces/spots or paving paint markings, do NOT ask whether to draw them.',
        '  • The aerial explains the layout; the survey points still give the coordinates. Every drawn vertex MUST be a real survey point number from the lists below — never invent coordinates from pixels.',
        '  • Report your aerial-vs-linework finding in `"sanityCheckNotes"` (e.g. "The aerial confirms the SE road continues ~600 ft past #1420; extended through shots #1425, #1431").',
      ]
    : [];

  const parkingRequestBlock = parkingMarkingRequest
    ? [
        '',
        'PARKING-STALL / PAVEMENT-MARKING REQUEST (READ BEFORE ANY EDIT):',
        'The operator asked for parking stalls, spaces, spots, striping, or paving paint markings. Treat this as a parking-stall layout, NOT a road corridor.',
        '  • Single survey marks spaced ~8–11 ft along one line are ONE END of each stall line. Stall lines are PARALLEL to each other and run across the stall (roughly perpendicular to the row/aisle), about 16–20 ft deep. NEVER join those marks end-to-end along the row.',
        '  • A drawn rail that chains evenly spaced marks along the row (flagged "EVEN ~N ft SEGMENTS") is WRONG — remove it with `removePolylines` and say so in `"layoutSynthesis"`. A drawn row of short parallel stall lines from the marks is RIGHT — keep it.',
        '  • Compare the drawn parallel stall lines with the painted stalls on the attached aerial: check side, direction and depth. If they do not match (for example angled stalls), fix what you safely can, or ask ONE specific question with concrete options and point numbers.',
        '  • Do NOT ask "should I draw stall lines?" — the operator already asked. Ask only about a specific geometric doubt.',
        '  • RULE 3 / UNLINKED CHAIN LAW OVERRIDE: a chain flagged ONE-END MARKS is parking-stall paint — never `addRails` it; the deterministic stall builder draws the parallel lines.',
      ]
    : [];

  const oneEndRule = parkingMarkingRequest
    ? '  3. ONE-END MARKS / PARKING STALLS — a row of evenly spaced single marks (~8–11 ft apart) beside a paved aisle is a surveyor calling out stall paint by marking only one end. The deterministic draft should have drawn PARALLEL stall lines off those marks. If it instead drew a rail connecting the marks along the row (flagged "EVEN ~N ft SEGMENTS"), remove that rail with `removePolylines`. Check the parallel stall lines against the aerial for side, direction and depth; never `addRails` a ONE-END MARKS chain.'
    : '  3. ONE-END MARKS / PARKING STALLS — a row of evenly spaced single marks (~8–11 ft apart) beside a paved aisle is often a surveyor calling out stall paint by marking only one end. When the aerial shows painted stalls there, do NOT connect the marks into one continuous rail and do NOT use `addRails` on them. If such marks were already drawn as one rail (flagged "EVEN ~N ft SEGMENTS"), remove that rail with `removePolylines`. Identify the pattern in `"layoutSynthesis"` and ask the operator what they want if no safe edit exists.';

  const oneEndChainLaw = parkingMarkingRequest
    ? '  • A chain flagged "EVEN ~N ft SPACING — likely ONE-END MARKS" is parking-stall paint, NOT a line to connect. Do NOT draw it with `addRails`; the deterministic stall builder already draws the parallel stall lines from those marks. Verify them against the aerial and ask only if the direction or depth looks wrong.'
    : '  • A chain flagged "EVEN ~N ft SPACING — likely ONE-END MARKS" is probably parking-stall paint or similar single-end marks, NOT a line to connect. Do NOT draw it with `addRails`. Identify the pattern in `"layoutSynthesis"`, check it against the aerial reference when one is attached, and ask the operator what they want (leave as points, or draw stall lines from each mark).';

  return [
    'POST-DRAW VISUAL QA (SURGICAL PATCH ONLY)',
    `Original user request: "${userQuery}"`,
    `Attached frames (${frameLabels.length}): ${frameLabels.join(' | ')}`,
    ...priorTurnBlock,
    ...feedbackBlock,
    ...reviewFeedbackBlock,
    ...googleMapsBlock,
    ...parkingRequestBlock,
    '',
    'STEP 0 — LAYOUT SYNTHESIS (always do this first):',
    '  Before any edit, read the attached frame(s) and, when present, the aerial reference as one scene. Decide what kind of place this is (street, cul-de-sac, parking lot, drive aisle, sidewalk, building frontage) and what each point pattern means. State it in `"layoutSynthesis"` in one or two plain sentences, e.g. "It looks like the evenly spaced marks #13010–#13034 are one-end points for the parking stalls along the north aisle; the aerial shows painted stalls there."',
    '  Then apply the rules below: patch only what the evidence supports; for anything the points alone cannot settle (such as the unmarked end of a stall line), ask a specific question with concrete options instead of guessing.',
    '',
    'Inspect the attached Visual QA frame(s) and current drafted linework over the survey points with a licensed surveyor\'s judgement, adapting to whatever the operator marked up or asked about:',
    '  1. TRUNCATED ROADS / MISSING GAPS — check whether any road stops early while UNLINKED SHOTS CONTINUING AHEAD exist along the same corridor.',
    '  2. WRONG CONNECTIONS, OUTLIER TIPS, PARKING-LOT MIXING & STACKED LINES — remove any outlier endpoint pinching rails together, any driveway/parking-lot line crossing a road, any road edge cutting into a private parking lot or through a building (`HOUSE`/`BLDG`/`SHED`), any criss-crossing diagonal chords across a road corridor, OR duplicate/overlapping lines stacked on top of each other (via `removeSegments`/`removePolylines`). Note that each drawn rail below shows its terminal segments (`#start→#next … #prev→#end`) so you can surgically trim a single bad tip segment with `removeSegments` without deleting the whole rail.',
    oneEndRule,
    '  4. NEVER draw lines on top of existing lines and NEVER mix public roads with interior parking lots/driveways even if both use `EP` — start extensions from the exact open endpoint `#tipPn`, and if something is ambiguous, leave it undrawn and ask.',
    '  5. ADAPTIVE QUESTIONS & OPTIONS — if you need the operator\'s decision before editing (or if something is ambiguous), set `"status": "clean"`, ask a direct, specific `"question"` grounded in what you actually see, and include 2–3 short, self-contained `"options"` that directly answer THAT question using the exact feature names, polyline IDs, or point numbers involved. NEVER output generic boilerplate options (like "Extend the road to the end of the survey" or "Missed an intersecting road") unless they specifically describe a real defect you just observed with its identifiers. If everything is resolved and no decision is needed, omit `"question"` and `"options"`.',
    '',
    'DRAWN RAILS:',
    ...railLines,
    '',
    'UNLINKED CODED POINT CHAINS (features the deterministic draft missed — draw each real line, EXCEPT chains flagged as one-end marks):',
    ...unlinkedChainLines,
    '',
    'CANDIDATE OPEN GAPS:',
    ...gapLines,
    '',
    'UNLINKED CHAIN LAW (read before replying):',
    '  • Each chain listed under UNLINKED CODED POINT CHAINS is a real coded feature (e.g. SWL/WL white paint, EP road edge, curb, sidewalk, driveway, breakline). It is NOT noise.',
    '  • Draw each real line chain as ONE polyline with one `addRails` entry, using ALL of that chain\'s point numbers in the listed order.',
    oneEndChainLaw,
    '  • Do NOT stop after one or two chains. Include one `addRails` entry for EVERY listed chain that is a real line.',
    '  • Each chain has exact survey point numbers even when no frame zooms on it — use the list; do not wait for a close-up.',
    '  • If you omit a chain because its points contradict each other, name the chain in `summary` and say why.',
    '',
    'ROAD CONTINUITY LAW (the most common drafting failure — read before patching):',
    '  • A paved road edge is ONE unbroken polyline for the whole surveyed corridor. Parallel fragments that line up end-to-end are the SAME edge, not separate roads.',
    '  • If blank stations (or PC/POC/PT curve keys) continue along the open end bearing, that is the same road continuing. Stitch from the tip through those stations in survey order, out to the last one. Do NOT stop the edge because the continuation stations are blank.',
    '  • Shots listed as "(blank @NNNft)" are uncoded continuation evidence and are valid `via` points on a straight corridor. Include every nearer shot in order; never skip one to leap to a farther shot.',
    '  • Only stop an edge at a real surveyed feature (cul-de-sac, road limit, parcel line, driveway apron) or where shots genuinely end. A code change or wider spacing is NOT a reason to break the line.',
    '',
    'UNLINKED SHOTS CONTINUING AHEAD OF OPEN ROAD ENDS (exact point numbers you may stitch through):',
    ...continuationLines,
    '',
    'Reply with ONLY a single fenced ```json object matching this exact schema (no extra prose):',
    '```json',
    '{',
    '  "status": "clean" | "patched",',
    '  "summary": "One short sentence describing what you saw (and patched, if anything).",',
    '  "layoutSynthesis": "1–2 sentences: what this place looks like and what the point patterns mean (e.g. \"It looks like #13010–#13034 are one-end marks for the parking stalls along the north aisle; the aerial shows painted stalls there.\").",',
    '  "sanityCheckNotes": "Optional 1-sentence finding from the aerial/map reference.",',
    '  "question": "Optional short, scene-specific question if confirmation is needed or something is ambiguous.",',
    '  "options": [',
    '    "Optional 2–3 short, self-contained replies tailored directly to `question` and the exact features/points seen (omit or [] when no decision is needed)"',
    '  ],',
    '  "stitch": [',
    '    { "from": "1042", "to": "1058", "via": ["1047"], "layer": "L-ROAD", "reason": "Extends SE road to end of survey" }',
    '  ],',
    '  "addRails": [',
    '    { "points": ["13001", "13002", "13003"], "layer": "L-ROAD-PAINT-W", "reason": "Drew the missed SWL white-paint chain in order" }',
    '  ],',
    '  "removeSegments": [',
    '    { "from": "2010", "to": "2045", "reason": "Wrong jump across road" }',
    '  ],',
    '  "removePolylines": [',
    '    { "polylineId": "f2f-driveway-dw-7", "reason": "Stray artifact" }',
    '  ]',
    '}',
    '```',
  ].join('\n');
}

/** Parse a Visual QA JSON patch from model output (fenced or bare JSON). */
export function parseVisualQaResponse(rawText: string): VisualQaPatch | null {
  const text = (rawText ?? '').trim();
  if (!text) return null;

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;

  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
    const stitch: VisualQaStitchOp[] = Array.isArray(parsed.stitch)
      ? parsed.stitch
          .filter((op): op is Record<string, unknown> => Boolean(op && typeof op === 'object'))
          .map(op => ({
            from: String(op.from ?? '').trim(),
            to: String(op.to ?? '').trim(),
            via: Array.isArray(op.via)
              ? op.via.map(v => String(v ?? '').trim()).filter(Boolean)
              : undefined,
            layer: typeof op.layer === 'string' && op.layer.trim() ? op.layer.trim() : undefined,
            polylineId:
              typeof op.polylineId === 'string' && op.polylineId.trim()
                ? op.polylineId.trim()
                : undefined,
            reason: typeof op.reason === 'string' ? op.reason.trim() : undefined,
          }))
          .filter(op => Boolean(op.from && op.to && op.from !== op.to))
      : [];

    const parsePointList = (raw: unknown): string[] =>
      Array.isArray(raw)
        ? raw.map(v => String(v ?? '').replace(/^#/, '').trim()).filter(Boolean)
        : [];
    const addRails: VisualQaAddRailOp[] = Array.isArray(parsed.addRails)
      ? parsed.addRails
          .filter((op): op is Record<string, unknown> => Boolean(op && typeof op === 'object'))
          .map(op => {
            const direct = parsePointList(op.points ?? op.pointNumbers);
            const fallback = parsePointList([
              op.from,
              ...(Array.isArray(op.via) ? op.via : []),
              op.to,
            ]);
            return {
              points: direct.length >= 2 ? direct : fallback,
              layer: typeof op.layer === 'string' && op.layer.trim() ? op.layer.trim() : undefined,
              polylineId:
                typeof op.polylineId === 'string' && op.polylineId.trim()
                  ? op.polylineId.trim()
                  : undefined,
              reason: typeof op.reason === 'string' ? op.reason.trim() : undefined,
            };
          })
          .filter(op => op.points.length >= 2)
      : [];

    const removeSegments: VisualQaRemoveSegmentOp[] = Array.isArray(parsed.removeSegments)
      ? parsed.removeSegments
          .filter((op): op is Record<string, unknown> => Boolean(op && typeof op === 'object'))
          .map(op => ({
            from: String(op.from ?? '').trim(),
            to: String(op.to ?? '').trim(),
            reason: typeof op.reason === 'string' ? op.reason.trim() : undefined,
          }))
          .filter(op => Boolean(op.from && op.to))
      : [];

    const removePolylines: VisualQaRemovePolylineOp[] = Array.isArray(parsed.removePolylines)
      ? parsed.removePolylines
          .filter((op): op is Record<string, unknown> => Boolean(op && typeof op === 'object'))
          .map(op => ({
            polylineId: String(op.polylineId ?? '').trim(),
            reason: typeof op.reason === 'string' ? op.reason.trim() : undefined,
          }))
          .filter(op => Boolean(op.polylineId))
      : [];

    const hasOps =
      stitch.length > 0 || addRails.length > 0 || removeSegments.length > 0 || removePolylines.length > 0;
    const status: 'clean' | 'patched' =
      parsed.status === 'patched' || hasOps ? 'patched' : 'clean';
    const summary =
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : hasOps
          ? 'Applied Visual QA corrections.'
          : 'Visual QA check passed with no gaps or stray lines.';

    const layoutSynthesis =
      typeof parsed.layoutSynthesis === 'string' && parsed.layoutSynthesis.trim()
        ? parsed.layoutSynthesis.trim()
        : undefined;
    const sanityCheckNotes =
      typeof parsed.sanityCheckNotes === 'string' && parsed.sanityCheckNotes.trim()
        ? parsed.sanityCheckNotes.trim()
        : undefined;
    const question =
      typeof parsed.question === 'string' && parsed.question.trim()
        ? parsed.question.trim()
        : undefined;

    const rawOptions =
      Array.isArray(parsed.options) ? parsed.options
      : Array.isArray(parsed.suggestedReplies) ? parsed.suggestedReplies
      : Array.isArray(parsed.followUpOptions) ? parsed.followUpOptions
      : Array.isArray(parsed.choices) ? parsed.choices
      : [];
    const seenOptions = new Set<string>();
    const options: string[] = [];
    for (const item of rawOptions) {
      if (typeof item !== 'string') continue;
      const cleaned = item.replace(/\s*\(refine with ai\)\s*$/i, '').trim();
      if (!cleaned) continue;
      const dedupeKey = cleaned.toLowerCase();
      if (seenOptions.has(dedupeKey)) continue;
      seenOptions.add(dedupeKey);
      options.push(cleaned);
      if (options.length >= 4) break;
    }

    return {
      status,
      summary,
      layoutSynthesis,
      sanityCheckNotes,
      question,
      ...(options.length > 0 ? { options } : {}),
      stitch,
      addRails,
      removeSegments,
      removePolylines,
    };
  } catch {
    return null;
  }
}

function buildRoadBarriersFromLines(lines: ReadonlyArray<SurveyLine>): RoadBarrierSegment[] {
  const barriers: RoadBarrierSegment[] = [];
  let seq = 0;
  for (const line of lines) {
    if (line.hidden || !line.fromPt || !line.toPt) continue;
    const layer = (line.layer ?? '').toUpperCase();
    if (!ROAD_LAYER_RE.test(layer)) continue;
    const kind: 'spine' | 'edge' = /(?:CNTR|CENTER|PAINT-Y)/.test(layer) ? 'spine' : 'edge';
    const a = { easting: line.fromPt.x, northing: line.fromPt.y };
    const b = { easting: line.toPt.x, northing: line.toPt.y };
    barriers.push({
      a,
      b,
      minE: Math.min(a.easting, b.easting),
      maxE: Math.max(a.easting, b.easting),
      minN: Math.min(a.northing, b.northing),
      maxN: Math.max(a.northing, b.northing),
      railId: line.polylineId || `qa-road-${++seq}`,
      kind,
    });
  }
  return barriers;
}

const PROTECTED_OVERLAP_LAYER_RE =
  /^(?:AOI|BOUNDARY|PARCEL|ROW|EASEMENT|LOT|SUBD|PROPERTY|CONTOUR|C-TOPO|SURVEY-EXTENT)/i;

function isProtectedFromOverlapCleanup(line: SurveyLine): boolean {
  if (line.hidden) return true;
  const type = (line.type ?? '').toLowerCase();
  if (
    type.startsWith('contour')
    || type === 'inclusion'
    || type === 'boundary'
    || type === 'parcel'
    || type === 'steep-slope'
    || type === 'steep-slope-preview'
  ) {
    return true;
  }
  const layer = (line.layer ?? '').trim();
  if (PROTECTED_OVERLAP_LAYER_RE.test(layer)) return true;
  return false;
}

function overlapBucketForLayer(layerRaw: string | undefined): string {
  const layer = (layerRaw ?? '').trim().toUpperCase();
  if (!layer) return 'L-LINEWORK';
  if (/(?:CURB|GUTTER)/.test(layer)) return 'road-curb';
  if (/(?:SHLD|SHOULDER|\bES\b)/.test(layer)) return 'road-shoulder';
  if (/(?:CNTR|CENTER|\bCL\b)/.test(layer)) return 'road-centerline';
  if (/(?:PAINT-Y|YELLOW|\bDY\b)/.test(layer)) return 'road-paint-yellow';
  if (/(?:PAINT-W|WHITE|STRIPE)/.test(layer)) return 'road-paint-white';
  if (/(?:DRIVE|DRWY|\bDW\b)/.test(layer)) return 'driveway';
  if (/(?:ROAD|PAV|EOP|\bEP\b|LANE|ASPH)/.test(layer)) return 'road-edge';
  return layer;
}

interface ResolvedSeg {
  line: SurveyLine;
  origIdx: number;
  bucket: string;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  len: number;
  ux: number;
  uy: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface SegEndRef {
  pn: string;
  x: number;
  y: number;
  z: number;
}

interface CoveredInterval {
  lo: number;
  hi: number;
  loEnd: SegEndRef | null;
  hiEnd: SegEndRef | null;
}

function resolveSegment(
  line: SurveyLine,
  origIdx: number,
  pointLookup?: ReadonlyMap<string, SurveyPoint>,
): ResolvedSeg | null {
  const pa = pointLookup?.get(line.from);
  const pb = pointLookup?.get(line.to);
  const ax = line.fromPt?.x ?? pa?.easting;
  const ay = line.fromPt?.y ?? pa?.northing;
  const az = line.fromPt?.z ?? pa?.elevation ?? 0;
  const bx = line.toPt?.x ?? pb?.easting;
  const by = line.toPt?.y ?? pb?.northing;
  const bz = line.toPt?.z ?? pb?.elevation ?? 0;
  if (
    ax === undefined || ay === undefined || bx === undefined || by === undefined
    || ![ax, ay, bx, by].every(Number.isFinite)
  ) {
    return null;
  }
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  return {
    line,
    origIdx,
    bucket: overlapBucketForLayer(line.layer),
    ax,
    ay,
    az: Number.isFinite(az) ? az : 0,
    bx,
    by,
    bz: Number.isFinite(bz) ? bz : 0,
    len,
    ux: dx / len,
    uy: dy / len,
    minX: Math.min(ax, bx),
    maxX: Math.max(ax, bx),
    minY: Math.min(ay, by),
    maxY: Math.max(ay, by),
  };
}

function perpDistToLine(px: number, py: number, s: ResolvedSeg): number {
  return Math.abs((px - s.ax) * s.uy - (py - s.ay) * s.ux);
}

/**
 * CAD-style OVERKILL cleanup for drafted survey linework:
 *  - Drops exact duplicate / reversed segments in the same feature bucket.
 *  - Drops redundant spanning chords laid on top of detailed shot-to-shot chains
 *    (shorter detailed segments always win over longer overlapping chords).
 *  - Trims partial-overlap extensions (e.g. a stitch that started 1-2 shots too
 *    early on an existing rail) so only the non-overlapping extension survives,
 *    snapped to real survey endpoints with zero invented coordinates.
 *  - Leaves contours, boundaries, parcels, inclusions, hidden lines, and
 *    distinct parallel features (opposite road edges, curb vs EOP) untouched.
 */
export function cleanupOverlappingLines(
  inputLines: ReadonlyArray<SurveyLine>,
  pointLookup?: ReadonlyMap<string, SurveyPoint>,
): OverlapCleanupResult {
  const protectedEntries: Array<{ origIdx: number; line: SurveyLine }> = [];
  const byBucket = new Map<string, ResolvedSeg[]>();
  let removedCount = 0;
  let trimmedCount = 0;

  for (let i = 0; i < inputLines.length; i++) {
    const line = inputLines[i];
    if (isProtectedFromOverlapCleanup(line)) {
      protectedEntries.push({ origIdx: i, line });
      continue;
    }
    const seg = resolveSegment(line, i, pointLookup);
    if (!seg) {
      protectedEntries.push({ origIdx: i, line });
      continue;
    }
    if (seg.len < 0.25) {
      removedCount += 1;
      continue;
    }
    const list = byBucket.get(seg.bucket) ?? [];
    list.push(seg);
    byBucket.set(seg.bucket, list);
  }

  const keptEntries: Array<{ origIdx: number; line: SurveyLine }> = [];

  for (const [, bucketSegs] of byBucket.entries()) {
    // Pass 1: exact unordered point-number pair & coincident-endpoint dedupe
    // (preserves earlier / existing linework over newly appended duplicates).
    const deduped: ResolvedSeg[] = [];
    const seenPairs = new Set<string>();
    for (const seg of bucketSegs) {
      const aPn = seg.line.from < seg.line.to ? seg.line.from : seg.line.to;
      const bPn = seg.line.from < seg.line.to ? seg.line.to : seg.line.from;
      const pairKey = `${aPn}|${bPn}`;
      if (aPn && bPn && seenPairs.has(pairKey)) {
        removedCount += 1;
        continue;
      }
      const isCoordDup = deduped.some(other => {
        if (Math.abs(other.len - seg.len) > 0.5) return false;
        const sameDir = dist(other.ax, other.ay, seg.ax, seg.ay) <= 0.25
          && dist(other.bx, other.by, seg.bx, seg.by) <= 0.25;
        const revDir = dist(other.ax, other.ay, seg.bx, seg.by) <= 0.25
          && dist(other.bx, other.by, seg.ax, seg.ay) <= 0.25;
        return sameDir || revDir;
      });
      if (isCoordDup) {
        removedCount += 1;
        continue;
      }
      if (aPn && bPn) seenPairs.add(pairKey);
      deduped.push(seg);
    }

    // Pass 2: shorter-first collinear overlap detection & interval trimming.
    deduped.sort((a, b) => {
      if (Math.abs(a.len - b.len) > 0.5) return a.len - b.len;
      return a.origIdx - b.origIdx;
    });

    const accepted: ResolvedSeg[] = [];
    const acceptedPairKeys = new Set<string>();

    const registerAccepted = (s: ResolvedSeg) => {
      const aPn = s.line.from < s.line.to ? s.line.from : s.line.to;
      const bPn = s.line.from < s.line.to ? s.line.to : s.line.from;
      if (aPn && bPn) acceptedPairKeys.add(`${aPn}|${bPn}`);
      accepted.push(s);
    };

    for (const cand of deduped) {
      const intervals: CoveredInterval[] = [];

      for (const acc of accepted) {
        // Fast AABB rejection with 3 ft pad
        if (
          cand.maxX + 3 < acc.minX || acc.maxX + 3 < cand.minX
          || cand.maxY + 3 < acc.minY || acc.maxY + 3 < cand.minY
        ) {
          continue;
        }
        const dot = Math.abs(cand.ux * acc.ux + cand.uy * acc.uy);
        if (dot < 0.965) continue;

        const tA = (acc.ax - cand.ax) * cand.ux + (acc.ay - cand.ay) * cand.uy;
        const tB = (acc.bx - cand.ax) * cand.ux + (acc.by - cand.ay) * cand.uy;
        const aIsLo = tA <= tB;
        const tLo = aIsLo ? tA : tB;
        const tHi = aIsLo ? tB : tA;

        const ovLo = Math.max(0, tLo);
        const ovHi = Math.min(cand.len, tHi);
        if (ovHi - ovLo < 0.75) continue;

        const maxLat = Math.min(2.5, Math.max(1.5, Math.min(cand.len, acc.len) * 0.02));
        const pLoX = cand.ax + ovLo * cand.ux;
        const pLoY = cand.ay + ovLo * cand.uy;
        const pHiX = cand.ax + ovHi * cand.ux;
        const pHiY = cand.ay + ovHi * cand.uy;
        if (perpDistToLine(pLoX, pLoY, acc) > maxLat || perpDistToLine(pHiX, pHiY, acc) > maxLat) {
          continue;
        }

        const accAEnd: SegEndRef = { pn: acc.line.from, x: acc.ax, y: acc.ay, z: acc.az };
        const accBEnd: SegEndRef = { pn: acc.line.to, x: acc.bx, y: acc.by, z: acc.bz };
        const loEnd = tLo >= -0.5 && tLo <= cand.len + 0.5 ? (aIsLo ? accAEnd : accBEnd) : null;
        const hiEnd = tHi >= -0.5 && tHi <= cand.len + 0.5 ? (aIsLo ? accBEnd : accAEnd) : null;

        intervals.push({ lo: ovLo, hi: ovHi, loEnd, hiEnd });
      }

      if (intervals.length === 0) {
        registerAccepted(cand);
        continue;
      }

      // Merge overlapping / touching covered intervals (0.5 ft gap tolerance).
      intervals.sort((a, b) => a.lo - b.lo);
      const merged: CoveredInterval[] = [intervals[0]];
      for (let k = 1; k < intervals.length; k++) {
        const cur = intervals[k];
        const last = merged[merged.length - 1];
        if (cur.lo <= last.hi + 0.5) {
          if (cur.hi > last.hi) {
            last.hi = cur.hi;
            last.hiEnd = cur.hiEnd;
          }
        } else {
          merged.push({ ...cur });
        }
      }

      // Compute uncovered sub-intervals of [0, cand.len].
      const minUncoveredFt = Math.min(8.0, Math.max(2.0, cand.len * 0.12));
      const candStartEnd: SegEndRef = { pn: cand.line.from, x: cand.ax, y: cand.ay, z: cand.az };
      const candFinishEnd: SegEndRef = { pn: cand.line.to, x: cand.bx, y: cand.by, z: cand.bz };

      const rawGaps: Array<{ uStart: number; uEnd: number; startEnd: SegEndRef | null; finishEnd: SegEndRef | null }> = [];
      let cursor = 0;
      let prevHiEnd: SegEndRef | null = candStartEnd;
      for (const cov of merged) {
        if (cov.lo > cursor) {
          rawGaps.push({
            uStart: cursor,
            uEnd: cov.lo,
            startEnd: cursor <= 0.5 ? candStartEnd : prevHiEnd,
            finishEnd: cov.loEnd,
          });
        }
        cursor = Math.max(cursor, cov.hi);
        prevHiEnd = cov.hiEnd;
      }
      if (cursor < cand.len) {
        rawGaps.push({
          uStart: cursor,
          uEnd: cand.len,
          startEnd: prevHiEnd,
          finishEnd: candFinishEnd,
        });
      }

      let emittedForCand = 0;
      for (const gap of rawGaps) {
        if (gap.uEnd - gap.uStart < minUncoveredFt) continue;
        if (!gap.startEnd || !gap.finishEnd) continue;
        if (gap.startEnd.pn && gap.finishEnd.pn && gap.startEnd.pn === gap.finishEnd.pn) continue;
        if (dist(gap.startEnd.x, gap.startEnd.y, gap.finishEnd.x, gap.finishEnd.y) < minUncoveredFt) {
          continue;
        }
        const aPn = gap.startEnd.pn < gap.finishEnd.pn ? gap.startEnd.pn : gap.finishEnd.pn;
        const bPn = gap.startEnd.pn < gap.finishEnd.pn ? gap.finishEnd.pn : gap.startEnd.pn;
        if (aPn && bPn && acceptedPairKeys.has(`${aPn}|${bPn}`)) continue;

        const trimmedLine: SurveyLine = {
          ...cand.line,
          from: gap.startEnd.pn,
          to: gap.finishEnd.pn,
          fromPt: { x: gap.startEnd.x, y: gap.startEnd.y, z: gap.startEnd.z },
          toPt: { x: gap.finishEnd.x, y: gap.finishEnd.y, z: gap.finishEnd.z },
        };
        const resolvedTrim = resolveSegment(trimmedLine, cand.origIdx, pointLookup);
        if (resolvedTrim) {
          registerAccepted(resolvedTrim);
          emittedForCand += 1;
        }
      }

      if (emittedForCand > 0) {
        trimmedCount += 1;
      } else {
        removedCount += 1;
      }
    }

    for (const acc of accepted) {
      keptEntries.push({ origIdx: acc.origIdx, line: acc.line });
    }
  }

  const combined = [...protectedEntries, ...keptEntries];
  combined.sort((a, b) => a.origIdx - b.origIdx);

  return {
    lines: combined.map(entry => entry.line),
    removedCount,
    trimmedCount,
  };
}

/**
 * Deterministically apply a Visual QA patch with strict survey guardrails,
 * followed by CAD overlap cleanup so refinement never leaves lines stacked on
 * top of lines.
 */
export function applyVisualQaPatch(
  currentLines: ReadonlyArray<SurveyLine>,
  patch: VisualQaPatch,
  pointLookup: ReadonlyMap<string, SurveyPoint>,
  options: { maxPatchSegmentFt?: number } = {},
): VisualQaApplyResult {
  const maxSegmentFt = options.maxPatchSegmentFt ?? 1000;
  let working = [...currentLines];
  let removedSegments = 0;
  let rejectedOps = 0;

  // 1. Remove flagged polylines.
  if (patch.removePolylines.length > 0) {
    const pids = new Set(patch.removePolylines.map(op => op.polylineId));
    const before = working.length;
    working = working.filter(line => !line.polylineId || !pids.has(line.polylineId));
    removedSegments += before - working.length;
  }

  // 2. Remove flagged individual segments (direction-insensitive).
  if (patch.removeSegments.length > 0) {
    const pairKeys = new Set(
      patch.removeSegments.map(op => {
        const a = op.from < op.to ? op.from : op.to;
        const b = op.from < op.to ? op.to : op.from;
        return `${a}|${b}`;
      }),
    );
    const before = working.length;
    working = working.filter(line => {
      const a = line.from < line.to ? line.from : line.to;
      const b = line.from < line.to ? line.to : line.from;
      return !pairKeys.has(`${a}|${b}`);
    });
    removedSegments += before - working.length;
  }

  // 3. Apply validated stitch operations.
  const existingKeys = new Set(
    working.map(l => {
      const a = l.from < l.to ? l.from : l.to;
      const b = l.from < l.to ? l.to : l.from;
      return `${a}|${b}|${overlapBucketForLayer(l.layer)}`;
    }),
  );
  const roadBarriers = buildRoadBarriersFromLines(working);
  const spineBarriers = roadBarriers.filter(b => b.kind === 'spine');
  const { footprints: buildingFootprints } = extractBuildingFootprints([...pointLookup.values()]);
  const existingBeforeStitchCount = working.length;

  const addRailOps: VisualQaStitchOp[] = (patch.addRails ?? [])
    .map(op => {
      const points = (op.points ?? [])
        .map(pn => String(pn ?? '').replace(/^#/, '').trim())
        .filter(Boolean);
      return {
        from: points[0] ?? '',
        to: points[points.length - 1] ?? '',
        via: points.slice(1, -1),
        layer: op.layer,
        polylineId: op.polylineId,
        reason: op.reason,
      };
    })
    .filter(op => Boolean(op.from && op.to && op.from !== op.to));
  const stitchOps = [...patch.stitch, ...addRailOps];

  let stitchSeq = 0;
  for (const op of stitchOps) {
    const sequence = [op.from, ...(op.via ?? []), op.to];
    const resolvedPts: SurveyPoint[] = [];
    let valid = true;

    for (const pn of sequence) {
      const pt = pointLookup.get(pn);
      if (!pt || !Number.isFinite(pt.easting) || !Number.isFinite(pt.northing)) {
        valid = false;
        break;
      }
      if (CONTROL_DESC_RE.test(pt.description ?? '')) {
        valid = false;
        break;
      }
      resolvedPts.push(pt);
    }

    if (!valid || resolvedPts.length < 2) {
      rejectedOps += 1;
      continue;
    }

    // Infer layer from existing lines touching `from`/`to` if not provided.
    const inferredLine = working.find(
      l => l.from === op.from || l.to === op.from || l.from === op.to || l.to === op.to,
    );
    const layer = op.layer || inferredLine?.layer || inferLayerForSequence(resolvedPts) || 'L-ROAD';
    const isRoadStitch = ROAD_LAYER_RE.test(layer);

    // Guardrail: never let a road stitch pull in TB/BB embankment, DW driveway,
    // or non-road site object shots (EDGE HEDGE, SIGN, HOUSE, BLDG, SHED, PAVERS).
    if (isRoadStitch) {
      const unknownCorridorPts: SurveyPoint[] = [];
      const hasDisallowed = resolvedPts.some(pt => {
        const desc = pt.description ?? '';
        if (isPureEmbankmentBankDescription(desc)) return true;
        const c = classifySurveyPointCode(pt);
        if (!c) {
          // Only a blank station or a pure curve key may continue a road; a
          // named shot (property-corner LOOKS, monument, topo note) may not.
          if (!isUncodedRoadContinuationShot(desc)) return true;
          unknownCorridorPts.push(pt);
          return false;
        }
        return c.family === 'driveway' || c.family === 'breakline' || c.family === 'fence' || c.family === 'wall';
      });
      if (hasDisallowed) {
        rejectedOps += 1;
        continue;
      }

      // Uncoded stations may extend a road, but only along the bearing it is
      // already drawn on: a blank monument / tree / house-corner shot must never
      // be usable as a hinge that kicks the pavement edge off at an angle.
      if (unknownCorridorPts.length > 0) {
        const fromPt = resolvedPts[0];
        const toPt = resolvedPts[resolvedPts.length - 1];
        const chord = dist(fromPt.easting, fromPt.northing, toPt.easting, toPt.northing);
        const stepDir = chord > 0
          ? {
              x: (toPt.easting - fromPt.easting) / chord,
              y: (toPt.northing - fromPt.northing) / chord,
            }
          : null;
        const bearings = [fromPt, toPt]
          .map(p => railBearingAt(working, p.pointNumber, pointLookup))
          .filter((b): b is { x: number; y: number } => Boolean(b));
        const keepsBearing = Boolean(stepDir) && bearings.some(
          b => Math.abs(b.x * stepDir!.x + b.y * stepDir!.y) >= 0.98,
        );
        if (!keepsBearing || !isStraightCorridorEvidence(resolvedPts)) {
          rejectedOps += 1;
          continue;
        }
      }
    }

    const isSpineStitch = /(?:CNTR|CENTER|PAINT-Y)/i.test(layer);

    // Validate every hop's length, building clearance, and road/spine barrier clearance.
    let hopsValid = true;
    for (let i = 0; i < resolvedPts.length - 1; i++) {
      const a = resolvedPts[i];
      const b = resolvedPts[i + 1];
      const d = dist(a.easting, a.northing, b.easting, b.northing);
      if (d < 0.5 || d > maxSegmentFt) {
        hopsValid = false;
        break;
      }
      if (segmentSlicesThroughBuilding(a, b, buildingFootprints)) {
        hopsValid = false;
        break;
      }
      if (!isRoadStitch && segmentCrossesRoadBarrier(a, b, roadBarriers)) {
        hopsValid = false;
        break;
      }
      if (isRoadStitch && !isSpineStitch && segmentCrossesRoadBarrier(a, b, spineBarriers)) {
        hopsValid = false;
        break;
      }
    }
    if (!hopsValid) {
      rejectedOps += 1;
      continue;
    }

    const pid = op.polylineId || inferredLine?.polylineId || `qa-stitch-${++stitchSeq}`;
    for (let i = 0; i < resolvedPts.length - 1; i++) {
      const a = resolvedPts[i];
      const b = resolvedPts[i + 1];
      const kA = a.pointNumber < b.pointNumber ? a.pointNumber : b.pointNumber;
      const kB = a.pointNumber < b.pointNumber ? b.pointNumber : a.pointNumber;
      const key = `${kA}|${kB}|${overlapBucketForLayer(layer)}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      working.push({
        from: a.pointNumber,
        to: b.pointNumber,
        fromPt: { x: a.easting, y: a.northing, z: a.elevation ?? 0 },
        toPt: { x: b.easting, y: b.northing, z: b.elevation ?? 0 },
        layer,
        lineType: inferredLine?.lineType || 'CONTINUOUS',
        type: inferredLine?.type,
        polylineId: pid,
      });
    }
  }

  // 4. Always clean up any stacked / duplicate / overlapping lines (both newly
  //    introduced overlaps and pre-existing lines on top of lines).
  const preCleanupExisting = new Set(working.slice(0, existingBeforeStitchCount));
  const cleanup = cleanupOverlappingLines(working, pointLookup);
  const cleanedOverlaps = cleanup.removedCount + cleanup.trimmedCount;
  const addedSegments = cleanup.lines.reduce(
    (acc, line) => acc + (preCleanupExisting.has(line) ? 0 : 1),
    0,
  );

  return {
    lines: cleanup.lines,
    changed: addedSegments > 0 || removedSegments > 0 || cleanedOverlaps > 0,
    addedSegments,
    removedSegments,
    cleanedOverlaps,
    rejectedOps,
    summary: patch.summary,
  };
}

export interface LineworkAuditResult {
  lines: SurveyLine[];
  changed: boolean;
  summary: string;
  /** Unresolved road defects in plain language (empty when clean). */
  remaining: string[];
  roadReport: RoadTakeReport;
  overlapsRemoved: number;
  overlapsTrimmed: number;
}

/**
 * Deterministic Auto Refine audit: run the road take review (stitch gaps,
 * remove stray/duplicate lines, extend ends to surveyed shots) and then the
 * CAD-style OVERKILL overlap cleanup. No AI call — this is the guaranteed
 * clean-up pass that always runs before the visual audit.
 */
export function auditAndCleanLinework(
  inputLines: ReadonlyArray<SurveyLine>,
  points: ReadonlyArray<SurveyPoint>,
): LineworkAuditResult {
  const pointLookup = new Map<string, SurveyPoint>(points.map(p => [p.pointNumber, p]));
  const grounding = extractRoadGrounding([...inputLines]);
  const roadReview = runRoadTakeReview([...inputLines], grounding, {
    maxTakes: 3,
    surveyPoints: [...points],
  });
  const afterRoad = roadReview.changed ? roadReview.lines : [...inputLines];
  const overlaps = cleanupOverlappingLines(afterRoad, pointLookup);
  const overlapCount = overlaps.removedCount + overlaps.trimmedCount;

  const parts: string[] = [];
  const report = roadReview.report;
  if (report.featuresAudited > 0) {
    parts.push(
      report.defectsFound > 0
        ? `checked ${report.featuresAudited} road line${report.featuresAudited === 1 ? '' : 's'} — ${report.defectsFound} defect${report.defectsFound === 1 ? '' : 's'} found, ${report.defectsCorrected} repaired`
        : `checked ${report.featuresAudited} road line${report.featuresAudited === 1 ? '' : 's'} — no road defects`,
    );
  } else {
    parts.push('no road layers to audit');
  }
  parts.push(
    overlapCount > 0
      ? `${overlaps.removedCount} removed and ${overlaps.trimmedCount} trimmed overlapping line${overlapCount === 1 ? '' : 's'}`
      : 'no overlapping lines',
  );
  if (report.remaining.length > 0) {
    parts.push(`${report.remaining.length} item${report.remaining.length === 1 ? '' : 's'} still need${report.remaining.length === 1 ? 's' : ''} attention`);
  }

  return {
    lines: overlaps.lines,
    changed: roadReview.changed || overlapCount > 0,
    summary: parts.join('; '),
    remaining: report.remaining,
    roadReport: report,
    overlapsRemoved: overlaps.removedCount,
    overlapsTrimmed: overlaps.trimmedCount,
  };
}
