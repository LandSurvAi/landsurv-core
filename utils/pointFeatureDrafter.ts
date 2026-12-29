/**
 * Deterministic Field-to-Finish (F2F) Point-to-Feature Drafter.
 *
 * WHY THIS EXISTS
 * ----------------
 * Asking an LLM to scan 2,000+ raw PNEZD coordinate rows and transcribe
 * hundreds of exact point numbers into left/right parallel chains is slow,
 * expensive, and error-prone (dropped shots, mixed codes, road-to-driveway
 * laser beams).
 *
 * Real surveying point databases already encode:
 *   1. Exact field feature codes (EP, EOP, CURB, TC, BC, SHLD, DYL, WL/SWL,
 *      CL, DW/DRV, SW, TB/BB/TOE, FNC, WALL, BLDG, etc.) + optional string
 *      numbers (EP1/EP2, DW1/DW2, TB2).
 *   2. Exact 3D coordinates (N, E, Z).
 *   3. Consistent along-corridor station spacing and smooth local tangents.
 *
 * This module builds clean, non-crossing, curve-safe CAD linework directly
 * from survey points in milliseconds using:
 *   - Strict code-family & sub-code isolation (EP never mixes with DW, TB,
 *     BB, control spikes, or blank descriptions).
 *   - Spine-assisted or local-neighborhood directional tangent estimation
 *     (glides around 90° curves without collapsing them like global PCA).
 *   - Adaptive along-corridor spacing limits (prevents jumping 200+ ft across
 *     open ground to a stray shot or driveway).
 *   - Mutual-best forward/backward tangent-aligned rail linking (prevents
 *     cross-corridor sawtooths even when road width < station spacing).
 */

import type { SurveyLine, SurveyPoint } from '../types.ts';
import { formatBearing } from './cogo.ts';
import {
  expandChainsToLines,
  expandWidthCodedChains,
  polylineSelfIntersects,
  splitChainsAtCrossings,
  splitChainsAtGaps,
  type DrafterChain,
} from './linework.ts';
import {
  applyRoadCenterlineStyles,
  ensureDoubleYellowBands,
  queryRequestsRoadBaseline,
} from './roadStyles.ts';

export type PointFeatureFamily =
  | 'road-edge'
  | 'road-curb'
  | 'road-shoulder'
  | 'road-paint-yellow'
  | 'road-paint-white'
  | 'road-centerline'
  | 'driveway'
  | 'sidewalk'
  | 'breakline'
  | 'fence'
  | 'wall'
  | 'treeline';

export interface ClassifiedSurveyPoint {
  point: SurveyPoint;
  family: PointFeatureFamily;
  /** Distinct sub-code + optional string suffix (e.g. "EP", "EP1", "TC", "TB2"). */
  railGroupKey: string;
  /** Base normalized code used for CAD Manager layer lookup (e.g. "EP", "DW"). */
  baseCode: string;
  defaultLayer: string;
  defaultLineType: string;
  surfaceType?: SurveyLine['type'];
  isWidthCodedCenterline: boolean;
}

export interface PointDraftingLayerResolution {
  lineLayer?: string | null;
  lineType?: string | null;
}

export interface PointDraftingOptions {
  /** Optional CAD Manager layer resolver (point description or code → layer). */
  resolveLayerForCode?: (codeOrDescription: string) => PointDraftingLayerResolution | null | undefined;
  /** Override requested scope instead of parsing from `query`. */
  families?: PointFeatureFamily[];
  /** Include C-ROAD-CNTR centerlines even if query did not explicitly ask. */
  includeCenterline?: boolean;
  /** Existing canvas lines (road lines act as cross-road barriers for driveways/fences/etc.). */
  existingLines?: ReadonlyArray<SurveyLine>;
  /** Fit PC / POC / PT shot runs as native arcs. Default false: chords through every shot. */
  fitCurves?: boolean;
}

export interface PointFeatureFamilySummary {
  family: PointFeatureFamily;
  label: string;
  railCount: number;
  segmentCount: number;
  pointCount: number;
  codes: string[];
}

export interface PointDraftingResult {
  handled: boolean;
  reason?: string;
  /** True when the quality gate intentionally drew nothing rather than emitting tangled spaghetti. */
  abortedAsMess?: boolean;
  /** Notes explaining held-back parking-lot/apron shots or suppressed tangled groups. */
  heldBackNotes?: string[];
  lines: SurveyLine[];
  derivedPoints: SurveyPoint[];
  summaries: PointFeatureFamilySummary[];
  requestedFamilies: PointFeatureFamily[];
  totalMatchedPoints: number;
  ignoredPointCount: number;
  durationMs: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Code classification (strict isolation — zero conflation)
// ─────────────────────────────────────────────────────────────────────────────

const CONTROL_OR_POINT_ONLY_RE =
  /^(?:TSPK|SPK|PK|MAG|MAGHUB|IP|IPF|IR|IRF|PIN|MON|REBAR|RB|COR|CALC|CP|CTRL|TRAV|BM|TBM|TREE|TRE|BUSH|SHRUB|SMH|STMH|EMH|TMH|MH|FH|HYD|WV|WM|GV|GM|UP|LP|PP|SIGN|SPOT|GS|GRD|GRND|SHOT|TOPO|CHK|BENCH|NAIL|HUB|STAKE|INL|HW|FES|TR|PED|POLE|STUMP|LSA|MARKER|GUY|LIGHT|MAILBOX|MB|BOLLARD|GATE)\d*$/;

/**
 * Tokens that identify non-road site objects (buildings, vegetation, signs,
 * utilities, landscape features). A point carrying any of these tokens must
 * NEVER be pulled into a public road corridor (e.g. "EDGE HEDGE", "SIGN LEFT
 * LANE", "STONE WALL", "HOUSE COR", "SHED", "PAVERS", "SEPT TANK", "18 RCP").
 */
const NON_ROAD_CONTEXT_TOKEN_RE =
  /^(?:SIGN|HEDGE|HEDGEROW|BUSH|SHRUB|WOODS|MULCH|LAWN|GRASS|TREE|TRE|STUMP|MAPLE|OAK|PINE|BIRCH|ASH|CHERRY|CEDAR|HOUSE|HSE|BLDG|BUILDING|SHED|GARAGE|PORCH|STEPS|STEP|STUCCO|DECK|PATIO|PAVERS|PAVER|POOL|SEPT|SEPTIC|TANK|WELL|HYD|HYDRANT|INL|INLET|RCP|CMP|PVC|HDPE|PIPE|MH|SMH|STMH|UP|POLE|LIGHT|GUY|MARKER|MAGHUB|LSA|GARDEN|BED|MAILBOX|MB|BOLLARD|GATE|METER|VALVE|TRANSFORMER|ACUNIT|PLUMB|CLINK|CHLINK|CHAINLINK)$/;

const BUILDING_STRUCTURE_TOKEN_RE =
  /^(?:HOUSE|HSE|BLDG|BUILDING|SHED|GARAGE|PORCH|STEPS|STEP|STUCCO|DECK|PATIO|PAVERS|PAVER|POOL|SEPT|SEPTIC)$/;

const DRIVEWAY_TOKEN_RE = /^(DW|DRV|DRIVE|DRWY|DRW|APRON|PKLOT|PARKING|PRK|PKING|STALL)(\d*)$/;
const ROAD_PAINT_Y_RE = /^(DYL|DBL)(\d*)$/;
const ROAD_PAINT_W_RE = /^(SWL|WL)(\d*)$/;
const ROAD_CL_RE = /^(CL|CTR|CENTERLINE|CROWN)(\d*)$/;
const ROAD_EDGE_RE = /^(EP|EOP|ER|EOR|EOB|EOM|EOT|EOA|RDE|RDG|BOP|PAV|PAVE|PVT|PVMT|PAVED|ROAD|RD|ASPH|ASPHALT|AC|BIT|BITUM|MAC|TAR)(\d*)$/;
const ROAD_GRAVEL_RE = /^(EOG|GRV|GRAV|GRAVEL)(\d*)$/;
const ROAD_CONC_EDGE_RE = /^(EOC)(\d*)$/;
const ROAD_CURB_RE = /^(CURB|TBC|TC|BC|DEP|GUTTER|GUT)(\d*)$/;
const ROAD_SHOULDER_RE = /^(SHLD|SHOULDER|SH|ES|EG)(\d*)$/;
const SIDEWALK_RE = /^(SW|SIDEWALK|WALK)(\d*)$/;
const BREAKLINE_RE = /^(TB|TBI|TOB|BB|BBI|BOB|TOE|EW|DITCH|SWALE|FLOW)(\d*)$/;
const FENCE_RE = /^(FNC|FENCE|FNCE|FN|CLINK|CHLINK)(\d*)$/;
const WALL_RE = /^(WALL|RETWALL|RWALL|RET)(\d*)$/;
const TREELINE_RE = /^(TL|TREELINE|WLN|WOODLINE)(\d*)$/;
/** Pure geometry keys that annotate a pavement line without naming a site object. */
const CORRIDOR_GEOMETRY_KEY_RE = /^(?:PC|POC|PT|PCC|PRC|POT)$/;

/**
 * True when a shot may carry a pavement edge past the last coded road shot.
 *
 * Only a blank description (the crew stopped coding) or a pure curve key
 * qualifies. Any named shot — `LOOKS`, `PROP COR`, `WITNESS`, `TOPO` — records
 * something the crew was locating, not pavement, and must never become a road
 * edge target just because it happens to sit on the bearing.
 */
export function isUncodedRoadContinuationShot(description: string | undefined): boolean {
  const desc = (description ?? '').trim();
  if (!desc) return true;
  const tokens = tokenizeDescription(desc);
  return tokens.length > 0 && tokens.every(token => CORRIDOR_GEOMETRY_KEY_RE.test(token));
}

const WATER_UTILITY_HINT_RE = /\b(?:WATER|WTR|WAT|VALVE|METER|HYDRANT|MAIN)\b/i;
const AC_UNIT_HINT_RE = /\b(?:AC\s+UNIT|A\/C|HVAC|CONDENSER)\b/i;
const WIDTH_CODE_RE = /(\d+(?:\.\d+)?)\s*W\b/i;
const SIDE_SUFFIX_RE = /^(L|R|LT|RT|LEFT|RIGHT|N|S|E|W|NB|SB|EB|WB)$/;

function tokenizeDescription(description: string | undefined): string[] {
  return (description ?? '')
    .toUpperCase()
    .replace(/\b\d+(?:\.\d+)?\s*(?:"|IN\b)/gi, ' ')
    .replace(/[*#'"`()]/g, ' ')
    .replace(/W\/L/g, 'WL')
    .replace(/C\/L/g, 'CL')
    .split(/[\s/,+&_.-]+/)
    .filter(Boolean);
}

function extractStringTag(tokens: string[], matchIndex: number, inlineDigits: string): string {
  if (inlineDigits) return inlineDigits;
  const next = tokens[matchIndex + 1];
  if (next && (/^\d+$/.test(next) || SIDE_SUFFIX_RE.test(next))) {
    return next;
  }
  return '';
}

/**
 * Classify a single survey point into its exact linear feature family.
 * Precedence is strict so compound descriptions like "EP DW" stay in
 * `driveway` (never `road-edge`) and "TB" / "BB" stay in `breakline`.
 */
export function classifySurveyPointCode(point: SurveyPoint): ClassifiedSurveyPoint | null {
  const desc = (point.description ?? '').trim();
  if (!desc) return null;
  if (!Number.isFinite(point.easting) || !Number.isFinite(point.northing)) return null;

  const tokens = tokenizeDescription(desc);
  if (tokens.length === 0) return null;

  // Reject pure point/control/monument features if no linear code accompanies them.
  const firstToken = tokens[0];
  if (CONTROL_OR_POINT_ONLY_RE.test(firstToken) && tokens.length === 1) {
    return null;
  }

  // Site objects (signs, hedges, buildings, sheds, pavers, trees, utilities)
  // must NEVER be misclassified as roads or road stripes.
  const hasNonRoadContext =
    AC_UNIT_HINT_RE.test(desc)
    || tokens.some(t => NON_ROAD_CONTEXT_TOKEN_RE.test(t));

  // Explicit fence / wall / sidewalk still classify cleanly even when accompanied
  // by material/context words like "STONE WALL" or "CHLINK FENCE".
  if (hasNonRoadContext) {
    for (let i = 0; i < tokens.length; i++) {
      const mf = tokens[i].match(FENCE_RE);
      if (mf) {
        const tag = extractStringTag(tokens, i, mf[2]);
        return {
          point,
          family: 'fence',
          railGroupKey: `fence:FNC${tag}`,
          baseCode: 'FNC',
          defaultLayer: 'L-FENCE',
          defaultLineType: 'FENCELINE',
          isWidthCodedCenterline: false,
        };
      }
      const mw = tokens[i].match(WALL_RE);
      if (mw) {
        const tag = extractStringTag(tokens, i, mw[2]);
        return {
          point,
          family: 'wall',
          railGroupKey: `wall:WALL${tag}`,
          baseCode: 'WALL',
          defaultLayer: 'L-WALL',
          defaultLineType: 'CONTINUOUS',
          isWidthCodedCenterline: false,
        };
      }
    }
    return null;
  }

  // 1. Driveways & parking lots take priority over generic EP so "EP DW" /
  //    "DW1 EP" / "PKLOT" is NEVER conflated into a main road edge.
  for (let i = 0; i < tokens.length; i++) {
    const m = tokens[i].match(DRIVEWAY_TOKEN_RE);
    if (m) {
      const tag = extractStringTag(tokens, i, m[2]);
      const isParking = /^(?:PKLOT|PARKING|PRK|PKING|STALL)/.test(m[1]);
      return {
        point,
        family: 'driveway',
        railGroupKey: isParking ? `driveway:PKLOT${tag}` : `driveway:DW${tag}`,
        baseCode: isParking ? 'PKLOT' : 'DW',
        defaultLayer: 'L-DRIVEWAY',
        defaultLineType: 'CONTINUOUS',
        isWidthCodedCenterline: false,
      };
    }
  }

  // 2. Road paint (DYL / WL / SWL) — distinct from pavement edges and centerlines.
  //    Compound "EP SWL" (pavement meeting sidewalk/apron in a lot) stays with
  //    EP rather than leaking into highway 4" solid white fog lines.
  const hasExplicitEpToken = tokens.some(t => /^(?:EP|EOP|ER|EOR)\d*$/.test(t));
  for (let i = 0; i < tokens.length; i++) {
    const my = tokens[i].match(ROAD_PAINT_Y_RE);
    if (my) {
      const tag = extractStringTag(tokens, i, my[2]);
      return {
        point,
        family: 'road-paint-yellow',
        railGroupKey: `road-paint-yellow:DYL${tag}`,
        baseCode: 'DYL',
        defaultLayer: 'L-ROAD-PAINT-Y',
        defaultLineType: 'CONTINUOUS',
        isWidthCodedCenterline: false,
      };
    }
  }
  if (!WATER_UTILITY_HINT_RE.test(desc) && !hasExplicitEpToken) {
    for (let i = 0; i < tokens.length; i++) {
      const mw = tokens[i].match(ROAD_PAINT_W_RE);
      if (mw) {
        const tag = extractStringTag(tokens, i, mw[2]);
        return {
          point,
          family: 'road-paint-white',
          railGroupKey: `road-paint-white:WL${tag}`,
          baseCode: 'WL',
          defaultLayer: 'L-ROAD-PAINT-W',
          defaultLineType: 'CONTINUOUS',
          isWidthCodedCenterline: false,
        };
      }
    }
  }

  // 3. Road centerline (CL / CTR). Width-coded CL (e.g. "CL 12W") expands into edges.
  for (let i = 0; i < tokens.length; i++) {
    const mc = tokens[i].match(ROAD_CL_RE);
    if (mc) {
      const tag = extractStringTag(tokens, i, mc[2]);
      const isWidthCoded = WIDTH_CODE_RE.test(desc);
      return {
        point,
        family: isWidthCoded ? 'road-edge' : 'road-centerline',
        railGroupKey: `road-centerline:CL${tag}`,
        baseCode: 'CL',
        defaultLayer: isWidthCoded ? 'L-ROAD' : 'C-ROAD-CNTR',
        defaultLineType: isWidthCoded ? 'CONTINUOUS' : 'DASHED',
        isWidthCodedCenterline: isWidthCoded,
      };
    }
  }

  // 4. Embankments / stream banks (TB / BB / TOB / BOB / TOE / EW / DITCH / SWALE).
  //    Check BEFORE road edge so "TB" / "BB" can never leak into roads.
  const hasExplicitRoadOrCurb = tokens.some(
    t =>
      ROAD_EDGE_RE.test(t)
      || ROAD_GRAVEL_RE.test(t)
      || ROAD_CONC_EDGE_RE.test(t)
      || ROAD_CURB_RE.test(t)
      || ROAD_SHOULDER_RE.test(t),
  );
  if (!hasExplicitRoadOrCurb) {
    const island = tokens.includes('I') || tokens.includes('ISLAND');
    for (let i = 0; i < tokens.length; i++) {
      const mb = tokens[i].match(BREAKLINE_RE);
      if (mb) {
        const raw = mb[1];
        const normBase = raw === 'TBI' || raw === 'TOB' ? 'TB'
          : raw === 'BBI' || raw === 'BOB' ? 'BB'
            : raw;
        const tag = extractStringTag(tokens, i, mb[2]);
        return {
          point,
          family: 'breakline',
          railGroupKey: `breakline:${normBase}${tag}${island ? '-ISLAND' : ''}`,
          baseCode: normBase,
          defaultLayer: normBase === 'TB' || normBase === 'BB' ? 'L-TOP-BANK' : 'C-TOPO-BRKL',
          defaultLineType: 'CONTINUOUS',
          surfaceType: 'breakline',
          isWidthCodedCenterline: false,
        };
      }
    }
  }

  // 5. Road pavement edges (EP / EOP / ER / EOR / EOB / ROAD / ASPH / AC / BIT / EOG / EOC).
  //    Keep gravel/dirt and concrete-edge roads in their own railGroupKey so a
  //    gravel side road never merges into an asphalt main road, while still
  //    drafting together under `road-edge`.
  for (let i = 0; i < tokens.length; i++) {
    const me = tokens[i].match(ROAD_EDGE_RE);
    if (me) {
      const tag = extractStringTag(tokens, i, me[2]);
      return {
        point,
        family: 'road-edge',
        railGroupKey: `road-edge:EP${tag}`,
        baseCode: 'EP',
        defaultLayer: 'L-ROAD',
        defaultLineType: 'CONTINUOUS',
        isWidthCodedCenterline: false,
      };
    }
    const mg = tokens[i].match(ROAD_GRAVEL_RE);
    if (mg) {
      const tag = extractStringTag(tokens, i, mg[2]);
      return {
        point,
        family: 'road-edge',
        railGroupKey: `road-edge:GRV${tag}`,
        baseCode: 'EOG',
        defaultLayer: 'L-ROAD',
        defaultLineType: 'CONTINUOUS',
        isWidthCodedCenterline: false,
      };
    }
    const mc = tokens[i].match(ROAD_CONC_EDGE_RE);
    if (mc) {
      const tag = extractStringTag(tokens, i, mc[2]);
      return {
        point,
        family: 'road-edge',
        railGroupKey: `road-edge:EOC${tag}`,
        baseCode: 'EOC',
        defaultLayer: 'L-ROAD',
        defaultLineType: 'CONTINUOUS',
        isWidthCodedCenterline: false,
      };
    }
  }

  // 6. Road curbs & gutter (TC / BC / TBC / CURB / DEP / GUTTER). Keep TC vs BC separate!
  for (let i = 0; i < tokens.length; i++) {
    const mk = tokens[i].match(ROAD_CURB_RE);
    if (mk) {
      const sub = mk[1] === 'GUT' ? 'GUTTER' : mk[1];
      const tag = extractStringTag(tokens, i, mk[2]);
      return {
        point,
        family: 'road-curb',
        railGroupKey: `road-curb:${sub}${tag}`,
        baseCode: sub,
        defaultLayer: 'L-CURB',
        defaultLineType: 'CONTINUOUS',
        isWidthCodedCenterline: false,
      };
    }
  }

  // 7. Road shoulders (SHLD / SH / ES / EG).
  for (let i = 0; i < tokens.length; i++) {
    const ms = tokens[i].match(ROAD_SHOULDER_RE);
    if (ms) {
      const sub = ms[1] === 'SHOULDER' || ms[1] === 'SH' ? 'SHLD' : ms[1];
      const tag = extractStringTag(tokens, i, ms[2]);
      return {
        point,
        family: 'road-shoulder',
        railGroupKey: `road-shoulder:${sub}${tag}`,
        baseCode: sub,
        defaultLayer: 'L-ROAD-SHLD',
        defaultLineType: 'CONTINUOUS',
        isWidthCodedCenterline: false,
      };
    }
  }

  // 8. Sidewalks, fences, walls, tree lines.
  for (let i = 0; i < tokens.length; i++) {
    const msw = tokens[i].match(SIDEWALK_RE);
    if (msw) {
      const tag = extractStringTag(tokens, i, msw[2]);
      return {
        point,
        family: 'sidewalk',
        railGroupKey: `sidewalk:SW${tag}`,
        baseCode: 'SW',
        defaultLayer: 'L-SIDEWALK',
        defaultLineType: 'CONTINUOUS',
        isWidthCodedCenterline: false,
      };
    }
    const mf = tokens[i].match(FENCE_RE);
    if (mf) {
      const tag = extractStringTag(tokens, i, mf[2]);
      return {
        point,
        family: 'fence',
        railGroupKey: `fence:FNC${tag}`,
        baseCode: 'FNC',
        defaultLayer: 'L-FENCE',
        defaultLineType: 'FENCELINE',
        isWidthCodedCenterline: false,
      };
    }
    const mw = tokens[i].match(WALL_RE);
    if (mw) {
      const tag = extractStringTag(tokens, i, mw[2]);
      return {
        point,
        family: 'wall',
        railGroupKey: `wall:WALL${tag}`,
        baseCode: 'WALL',
        defaultLayer: 'L-WALL',
        defaultLineType: 'CONTINUOUS',
        isWidthCodedCenterline: false,
      };
    }
    const mt = tokens[i].match(TREELINE_RE);
    if (mt) {
      const tag = extractStringTag(tokens, i, mt[2]);
      return {
        point,
        family: 'treeline',
        railGroupKey: `treeline:TL${tag}`,
        baseCode: 'TL',
        defaultLayer: 'L-TREELINE',
        defaultLineType: 'TREELINE',
        isWidthCodedCenterline: false,
      };
    }
  }

  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// PC / POC / PT — native arc fitting
// ─────────────────────────────────────────────────────────────────────────────

export type CurveKey = 'PC' | 'PT' | 'POC';

const CURVE_KEY_TOKEN_RE = /^(PC|PT|POC|PCC|PRC)(\d*)$/;

/**
 * Curve key carried by a shot description. `PC` opens a curve, `PT` closes it,
 * and `POC` (plus compound / reverse-curvature keys) is a shot on the arc.
 */
export function curveKeyForDescription(description?: string): CurveKey | undefined {
  const tokens = (description ?? '').toUpperCase().split(/[\s/,+&_.-]+/).filter(Boolean);
  for (const token of tokens) {
    const match = token.match(CURVE_KEY_TOKEN_RE);
    if (!match) continue;
    if (match[1] === 'PC') return 'PC';
    if (match[1] === 'PT') return 'PT';
    return 'POC';
  }
  return undefined;
}

export interface CircularArcFit {
  center: { easting: number; northing: number };
  radius: number;
  /** Total swept angle, in radians. */
  centralAngle: number;
  arcLength: number;
  direction: 'left' | 'right';
  chordBearingRad: number;
  tangentBearingRad: number;
}

const TAU = Math.PI * 2;
const normalizeRadians = (radians: number) => ((radians % TAU) + TAU) % TAU;

/**
 * Least-squares circle through three or more shots, returned as drafting arc
 * parameters. Projecting every shot keeps multiple POC shots on one bend on a
 * single arc instead of collapsing them into a three-point chord. Returns null
 * for collinear, noisy, or near-circular runs so the caller keeps chords.
 */
export function fitCircularArc(
  points: ReadonlyArray<{ easting: number; northing: number }>,
): CircularArcFit | null {
  if (points.length < 3) return null;
  const n = points.length;
  let sumX = 0;
  let sumY = 0;
  let sumX2 = 0;
  let sumY2 = 0;
  let sumXY = 0;
  let sumX3 = 0;
  let sumY3 = 0;
  let sumXY2 = 0;
  let sumX2Y = 0;
  for (const point of points) {
    const x = point.easting;
    const y = point.northing;
    sumX += x;
    sumY += y;
    sumX2 += x * x;
    sumY2 += y * y;
    sumXY += x * y;
    sumX3 += x * x * x;
    sumY3 += y * y * y;
    sumXY2 += x * y * y;
    sumX2Y += x * x * y;
  }
  const a = 2 * (sumX2 - (sumX * sumX) / n);
  const b = 2 * (sumXY - (sumX * sumY) / n);
  const c = 2 * (sumY2 - (sumY * sumY) / n);
  const d = sumX3 + sumXY2 - ((sumX2 + sumY2) * sumX) / n;
  const e = sumY3 + sumX2Y - ((sumX2 + sumY2) * sumY) / n;
  const denominator = a * c - b * b;
  if (!Number.isFinite(denominator) || Math.abs(denominator) < 1e-9) return null;

  const centerE = (d * c - b * e) / denominator;
  const centerN = (a * e - b * d) / denominator;
  if (!Number.isFinite(centerE) || !Number.isFinite(centerN)) return null;

  let radius = 0;
  for (const point of points) {
    radius += Math.hypot(point.easting - centerE, point.northing - centerN);
  }
  radius /= n;
  if (!Number.isFinite(radius) || radius < 2 || radius > 100_000) return null;

  const residualLimit = Math.max(0.5, radius * 0.02);
  for (const point of points) {
    const offCircle = Math.abs(
      Math.hypot(point.easting - centerE, point.northing - centerN) - radius,
    );
    if (offCircle > residualLimit) return null;
  }

  // Sweep direction and magnitude from the radius vectors, in shot order.
  let sweep = 0;
  let previous = Math.atan2(points[0].northing - centerN, points[0].easting - centerE);
  for (let i = 1; i < n; i++) {
    const angle = Math.atan2(points[i].northing - centerN, points[i].easting - centerE);
    let delta = angle - previous;
    if (delta > Math.PI) delta -= TAU;
    if (delta <= -Math.PI) delta += TAU;
    sweep += delta;
    previous = angle;
  }
  const centralAngle = Math.abs(sweep);
  // A driveway / road bend is a minor arc. Refuse noise, full circles and
  // near-U-turns (a sharp shot corner is not a curve just because 3 points
  // happen to define a circle).
  if (centralAngle < 0.02 || centralAngle > (5 * Math.PI) / 6) return null;

  const direction: 'left' | 'right' = sweep > 0 ? 'left' : 'right';
  const start = points[0];
  const end = points[n - 1];
  const chordE = end.easting - start.easting;
  const chordN = end.northing - start.northing;
  if (Math.hypot(chordE, chordN) < 1) return null;

  // Tangent at the start: perpendicular to the start radius, pointing along travel.
  const radiusE = start.easting - centerE;
  const radiusN = start.northing - centerN;
  let tangentE = direction === 'left' ? -radiusN : radiusN;
  let tangentN = direction === 'left' ? radiusE : -radiusE;
  if (tangentE * chordE + tangentN * chordN < 0) {
    tangentE = -tangentE;
    tangentN = -tangentN;
  }

  return {
    center: { easting: centerE, northing: centerN },
    radius,
    centralAngle,
    arcLength: radius * centralAngle,
    direction,
    chordBearingRad: normalizeRadians(Math.atan2(chordE, chordN)),
    tangentBearingRad: normalizeRadians(Math.atan2(tangentE, tangentN)),
  };
}

interface CurveSpan {
  /** Chain index the arc may start at (first tangent shot when available). */
  start: number;
  /** Chain index the arc may end at. */
  end: number;
  /** First PC/PT/POC shot in the span. */
  coreStart: number;
  /** Last PC/PT/POC shot in the span. */
  coreEnd: number;
}

/**
 * Curve spans in one ordered chain. A PC..PT run is one span. A POC run — the
 * common case when a driveway is shot only at its curve keys — is extended to
 * the tangent shots on either side so the arc can meet the straight legs, while
 * its core stays the surveyed curve shots for the circle fit.
 */
function findCurveSpans(
  pointNumbers: ReadonlyArray<string>,
  keyOf: (pointNumber: string) => CurveKey | undefined,
): Map<number, CurveSpan> {
  const keys = pointNumbers.map(pointNumber => keyOf(String(pointNumber)));
  const raw: CurveSpan[] = [];

  for (let i = 0; i < keys.length; i++) {
    if (keys[i] !== 'PC') continue;
    let j = i + 1;
    while (j < keys.length && keys[j] !== 'PT') j++;
    if (j < keys.length && j - i >= 2) {
      raw.push({ start: i, end: j, coreStart: i, coreEnd: j });
      i = j;
    }
  }

  for (let i = 0; i < keys.length; i++) {
    if (keys[i] !== 'POC') continue;
    let j = i;
    while (j + 1 < keys.length && keys[j + 1] === 'POC') j++;
    // A lone POC still defines the bulge between its two neighbours, so a
    // single shot is enough to propose an arc; the fit has the final say.
    // When the run sits next to an explicit PC / PT, that tangency limit is
    // part of the curve and must not be left as an unconnected straight leg.
    let coreStart = i;
    let coreEnd = j;
    if (coreStart > 0 && keys[coreStart - 1] === 'PC') coreStart -= 1;
    if (coreEnd + 1 < keys.length && keys[coreEnd + 1] === 'PT') coreEnd += 1;
    raw.push({
      start: i > 0 ? i - 1 : i,
      end: j + 1 < keys.length ? j + 1 : j,
      coreStart,
      coreEnd,
    });
    i = j;
  }

  raw.sort((a, b) => a.start - b.start);
  const merged: CurveSpan[] = [];
  for (const span of raw) {
    const last = merged[merged.length - 1];
    if (last && span.start <= last.end) {
      last.end = Math.max(last.end, span.end);
      last.coreStart = Math.min(last.coreStart, span.coreStart);
      last.coreEnd = Math.max(last.coreEnd, span.coreEnd);
    } else {
      merged.push({ ...span });
    }
  }

  return new Map(merged.map(span => [span.start, span]));
}

// ─────────────────────────────────────────────────────────────────────────────
// Request scope parser (decides when deterministic F2F should handle a turn)
// ─────────────────────────────────────────────────────────────────────────────

const DETERMINISTIC_BYPASS_RE =
  /\b(?:aerial|imagery|satellite|naip|ortho|synthesi[sz]e|pdf|plan\s+sheet|deed|legal\s+description|refine\s+with\s+ai|use\s+ai|ask\s+ai|ai\s+drafter|proposed|typical\s+section|cul[\s-]?de[\s-]?sac|circle|trapezoid|rectangle|triangle|polygon|star|offset\s+by|move\b|shift\b|delete\b|remove\b|erase\b|rename\b|renumber\b|label\b|annotate\b|hatch\b|building|buildings|structure|structures|footprint|footprints|contour|contours|parcel|parcels|boundary|boundaries|shrinkwrap|divide\b|station\b|profile\b|cut\s+sheet|cross\s+section|what\s+is|how\s+many|list\b|count\b|explain\b|why\b)\b/i;

const DRAW_ACTION_VERB_RE =
  /\b(?:draw|draft|connect|chain|trace|plot|generate|create|build|make)\w*\b/i;

/**
 * True when the operator explicitly asked for parking stalls / spaces / spots,
 * striping, or paving paint markings. In this mode evenly spaced single marks
 * are ONE END of each stall line (parallel stall lines across the stalls), NEVER
 * a corridor to chain end-to-end.
 */
export const PARKING_MARKING_REQUEST_RE = /\b(?:parking\s+(?:stalls?|spaces?|spots?|bays?|stripes?|striping|paint(?:ing)?|markings?|lines?)|stall\s+(?:lines?|stripes?|striping|paint(?:ing)?|markings?)|pav(?:ing|ement)\s+(?:paint(?:ing)?\s+)?(?:markings?|striping)|paint(?:ing)?\s+markings?|parking\s+lot\s+(?:striping|markings?|paint))\b/i;

export function isParkingStallOrMarkingRequest(query: string): boolean {
  return PARKING_MARKING_REQUEST_RE.test(query ?? '');
}

export interface ParsedPointDraftingScope {
  eligible: boolean;
  families: PointFeatureFamily[];
  includeCenterline: boolean;
  /** True when the request is for parking stalls / paving paint markings. */
  parkingMarkings: boolean;
}

export function parsePointDraftingScope(query: string): ParsedPointDraftingScope {
  const text = (query ?? '').trim();
  if (!text || text.length > 260) return { eligible: false, families: [], includeCenterline: false, parkingMarkings: false };
  if (!DRAW_ACTION_VERB_RE.test(text)) return { eligible: false, families: [], includeCenterline: false, parkingMarkings: false };
  if (DETERMINISTIC_BYPASS_RE.test(text)) return { eligible: false, families: [], includeCenterline: false, parkingMarkings: false };

  const includeCenterline = queryRequestsRoadBaseline(text);
  const parkingMarkings = isParkingStallOrMarkingRequest(text);
  const families = new Set<PointFeatureFamily>();

  const asksAllFeatures =
    /\b(?:all\s+(?:features?|linework|lines)|features?\s+from\s+(?:the\s+)?(?:survey\s+)?points|linework\s+from\s+(?:the\s+)?(?:survey\s+)?points|connect\s+(?:the\s+)?(?:survey\s+)?(?:shots|points)|auto[\s-]?connect)\b/i.test(text);

  if (asksAllFeatures) {
    families.add('road-edge');
    families.add('road-curb');
    families.add('road-shoulder');
    families.add('road-paint-yellow');
    families.add('road-paint-white');
    families.add('driveway');
    families.add('sidewalk');
    families.add('breakline');
    families.add('fence');
    families.add('wall');
    families.add('treeline');
    if (includeCenterline) families.add('road-centerline');
  } else {
    if (/\b(?:roads?|roadway|streets?|pavement|paved|corridors?|eop|ep)\b/i.test(text)) {
      families.add('road-edge');
      families.add('road-curb');
      families.add('road-shoulder');
      families.add('road-paint-yellow');
      families.add('road-paint-white');
      if (includeCenterline) families.add('road-centerline');
    }
    if (/\b(?:curbs?|gutters?|tc|bc|tbc|dep)\b/i.test(text)) {
      families.add('road-curb');
    }
    if (/\b(?:shoulders?|shld)\b/i.test(text)) {
      families.add('road-shoulder');
    }
    if (/\b(?:dyl|dbl|yellow\s+line|double\s+yellow|paint|striping|stripes?)\b/i.test(text)) {
      families.add('road-paint-yellow');
    }
    if (/\b(?:swl|wl|white\s+line|paint|striping|stripes?)\b/i.test(text)) {
      families.add('road-paint-white');
    }
    if (includeCenterline) {
      families.add('road-centerline');
    }
    if (/\b(?:driveways?|drwy|drv|dw|aprons?)\b/i.test(text)) {
      families.add('driveway');
    }
    if (/\b(?:sidewalks?|walks?)\b/i.test(text)) {
      families.add('sidewalk');
    }
    if (/\b(?:break\s*-?\s*lines?|breaklines?|banks?|top\s+of\s+bank|bottom\s+of\s+bank|toe\s+of\s+slope|embankments?|streams?|stream[\s-]?beds?|creeks?|ditch(?:es)?|swales?|tb|bb|tob|bob|toe)\b/i.test(text)) {
      families.add('breakline');
    }
    if (/\b(?:fences?|fencing|fnc)\b/i.test(text)) {
      families.add('fence');
    }
    if (/\b(?:walls?|retaining\s+walls?)\b/i.test(text)) {
      families.add('wall');
    }
    if (/\b(?:tree\s*lines?|wood\s*lines?)\b/i.test(text)) {
      families.add('treeline');
    }
  }

  if (parkingMarkings) {
    families.add('road-paint-white');
    families.add('road-paint-yellow');
  }

  return {
    eligible: families.size > 0,
    families: [...families],
    includeCenterline,
    parkingMarkings,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Curve-Safe Mutual-Best Tangent Rail Builder
// ─────────────────────────────────────────────────────────────────────────────

interface Pt2 {
  pointNumber: string;
  easting: number;
  northing: number;
}

interface Vec2 {
  x: number;
  y: number;
}

export interface RoadBarrierSegment {
  a: { easting: number; northing: number };
  b: { easting: number; northing: number };
  minE: number;
  maxE: number;
  minN: number;
  maxN: number;
  railId: string;
  kind: 'spine' | 'edge';
}

function makeBarrierSegment(
  a: { easting: number; northing: number },
  b: { easting: number; northing: number },
  railId: string,
  kind: 'spine' | 'edge',
): RoadBarrierSegment {
  return {
    a,
    b,
    minE: Math.min(a.easting, b.easting),
    maxE: Math.max(a.easting, b.easting),
    minN: Math.min(a.northing, b.northing),
    maxN: Math.max(a.northing, b.northing),
    railId,
    kind,
  };
}

function orient2(
  a: { easting: number; northing: number },
  b: { easting: number; northing: number },
  c: { easting: number; northing: number },
): number {
  return (b.easting - a.easting) * (c.northing - a.northing)
    - (b.northing - a.northing) * (c.easting - a.easting);
}

function strictlyIntersects(
  a: { easting: number; northing: number },
  b: { easting: number; northing: number },
  c: { easting: number; northing: number },
  d: { easting: number; northing: number },
): boolean {
  const EPS = 1e-6;
  const o1 = orient2(a, b, c);
  const o2 = orient2(a, b, d);
  if (!((o1 > EPS && o2 < -EPS) || (o1 < -EPS && o2 > EPS))) return false;
  const o3 = orient2(c, d, a);
  const o4 = orient2(c, d, b);
  return (o3 > EPS && o4 < -EPS) || (o3 < -EPS && o4 > EPS);
}

function closestPointOnSegment(
  p: { easting: number; northing: number },
  a: { easting: number; northing: number },
  b: { easting: number; northing: number },
): { easting: number; northing: number; dist: number } {
  const dx = b.easting - a.easting;
  const dy = b.northing - a.northing;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) {
    return { easting: a.easting, northing: a.northing, dist: dist2(p, a) };
  }
  const t = Math.max(
    0,
    Math.min(1, ((p.easting - a.easting) * dx + (p.northing - a.northing) * dy) / lenSq),
  );
  const cx = a.easting + t * dx;
  const cy = a.northing + t * dy;
  return { easting: cx, northing: cy, dist: Math.hypot(p.easting - cx, p.northing - cy) };
}

export interface BuildingFootprintZone {
  minE: number;
  maxE: number;
  minN: number;
  maxN: number;
  pointCount: number;
}

/**
 * Extract surveyed building/structure clusters (`BLDG`, `HOUSE`, `SHED`,
 * `STUCCO`, `PORCH`, `STEPS`, `PAVERS`, `SEPTIC`) so road rails and bridges
 * never slice through buildings and interior parking-lot `EP` shots around a
 * building are cleanly separated from public road corridors.
 */
export function extractBuildingFootprints(
  points: ReadonlyArray<SurveyPoint>,
): { footprints: BuildingFootprintZone[]; anchors: Pt2[] } {
  const anchors: Pt2[] = [];
  for (const p of points) {
    if (!Number.isFinite(p.easting) || !Number.isFinite(p.northing)) continue;
    const tokens = tokenizeDescription(p.description);
    if (tokens.some(t => BUILDING_STRUCTURE_TOKEN_RE.test(t))) {
      anchors.push({ pointNumber: p.pointNumber, easting: p.easting, northing: p.northing });
    }
  }
  if (anchors.length === 0) return { footprints: [], anchors };

  const visited = new Uint8Array(anchors.length);
  const footprints: BuildingFootprintZone[] = [];
  for (let i = 0; i < anchors.length; i++) {
    if (visited[i]) continue;
    visited[i] = 1;
    const queue = [i];
    const cluster: Pt2[] = [];
    while (queue.length > 0) {
      const idx = queue.shift()!;
      const cur = anchors[idx];
      cluster.push(cur);
      for (let j = 0; j < anchors.length; j++) {
        if (visited[j]) continue;
        if (dist2(cur, anchors[j]) <= 80) {
          visited[j] = 1;
          queue.push(j);
        }
      }
    }
    if (cluster.length >= 3) {
      let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
      for (const pt of cluster) {
        if (pt.easting < minE) minE = pt.easting;
        if (pt.easting > maxE) maxE = pt.easting;
        if (pt.northing < minN) minN = pt.northing;
        if (pt.northing > maxN) maxN = pt.northing;
      }
      if (maxE - minE >= 6 && maxN - minN >= 6) {
        footprints.push({ minE, maxE, minN, maxN, pointCount: cluster.length });
      }
    }
  }

  return { footprints, anchors };
}

/**
 * Returns true when segment `p1 -> p2` slices through the interior of any
 * surveyed building cluster (shrunk slightly inward so perimeter edge shots
 * right outside a wall are allowed, while chords cutting across a house or
 * commercial building are strictly forbidden).
 */
export function segmentSlicesThroughBuilding(
  p1: { easting: number; northing: number },
  p2: { easting: number; northing: number },
  footprints: ReadonlyArray<BuildingFootprintZone>,
): boolean {
  if (footprints.length === 0) return false;
  for (const fp of footprints) {
    const shrink = Math.min(3, Math.min(fp.maxE - fp.minE, fp.maxN - fp.minN) * 0.15);
    const minE = fp.minE + shrink;
    const maxE = fp.maxE - shrink;
    const minN = fp.minN + shrink;
    const maxN = fp.maxN - shrink;
    if (maxE <= minE || maxN <= minN) continue;

    // Liang-Barsky segment-vs-AABB clip
    const dx = p2.easting - p1.easting;
    const dy = p2.northing - p1.northing;
    let t0 = 0;
    let t1 = 1;
    const checks: Array<[number, number]> = [
      [-dx, p1.easting - minE],
      [dx, maxE - p1.easting],
      [-dy, p1.northing - minN],
      [dy, maxN - p1.northing],
    ];
    let intersects = true;
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-9) {
        if (q < 0) {
          intersects = false;
          break;
        }
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) { intersects = false; break; }
          if (r > t0) t0 = r;
        } else {
          if (r < t0) { intersects = false; break; }
          if (r < t1) t1 = r;
        }
      }
    }
    if (intersects && t1 - t0 > 0.05) return true;
  }
  return false;
}

/**
 * Returns true if connecting `p1 -> p2` would cross a paved road corridor or
 * cut through the roadbed between opposite road edges. Allows a driveway to
 * start right ON a road edge (`EP DW`) and run AWAY from the roadbed.
 */
export function segmentCrossesRoadBarrier(
  p1: { easting: number; northing: number },
  p2: { easting: number; northing: number },
  barriers: ReadonlyArray<RoadBarrierSegment>,
): boolean {
  if (barriers.length === 0) return false;
  const segMinE = Math.min(p1.easting, p2.easting);
  const segMaxE = Math.max(p1.easting, p2.easting);
  const segMinN = Math.min(p1.northing, p2.northing);
  const segMaxN = Math.max(p1.northing, p2.northing);

  // Check 1: Strict geometric crossing against any road edge, curb, paint, or centerline.
  for (const s of barriers) {
    if (segMaxE < s.minE || segMinE > s.maxE || segMaxN < s.minN || segMinN > s.maxN) {
      continue;
    }
    if (strictlyIntersects(p1, p2, s.a, s.b)) return true;
  }

  // Check 2: Midpoint-in-roadbed check (catches two opposite apron shots sitting
  // directly on left EP and right EP when no CL/DYL exists between them).
  const mid = {
    easting: (p1.easting + p2.easting) / 2,
    northing: (p1.northing + p2.northing) / 2,
  };
  const SEARCH_RADIUS = 38;
  const closestByRail = new Map<string, { vx: number; vy: number; dist: number }>();

  for (const s of barriers) {
    if (s.kind !== 'edge') continue;
    if (
      mid.easting + SEARCH_RADIUS < s.minE
      || mid.easting - SEARCH_RADIUS > s.maxE
      || mid.northing + SEARCH_RADIUS < s.minN
      || mid.northing - SEARCH_RADIUS > s.maxN
    ) {
      continue;
    }
    const cp = closestPointOnSegment(mid, s.a, s.b);
    if (cp.dist > SEARCH_RADIUS) continue;
    const prev = closestByRail.get(s.railId);
    if (!prev || cp.dist < prev.dist) {
      closestByRail.set(s.railId, {
        vx: cp.easting - mid.easting,
        vy: cp.northing - mid.northing,
        dist: cp.dist,
      });
    }
  }

  if (closestByRail.size >= 2) {
    const entries = [...closestByRail.values()];
    for (let i = 0; i < entries.length; i++) {
      const a = entries[i];
      if (a.dist < 0.25) continue;
      for (let j = i + 1; j < entries.length; j++) {
        const b = entries[j];
        if (b.dist < 0.25) continue;
        // Opposite vectors from the midpoint to two distinct road edges mean
        // the midpoint sits directly inside the paved roadbed.
        const cosAngle = (a.vx * b.vx + a.vy * b.vy) / (a.dist * b.dist);
        if (cosAngle < -0.55) return true;
      }
    }
  }

  return false;
}

function dist2(a: { easting: number; northing: number }, b: { easting: number; northing: number }): number {
  return Math.hypot(a.easting - b.easting, a.northing - b.northing);
}

function unit2(from: { easting: number; northing: number }, to: { easting: number; northing: number }): Vec2 | null {
  const dx = to.easting - from.easting;
  const dy = to.northing - from.northing;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  return { x: dx / len, y: dy / len };
}

function pcaDirection(points: ReadonlyArray<{ easting: number; northing: number }>): Vec2 | null {
  if (points.length < 2) return null;
  let ce = 0;
  let cn = 0;
  for (const p of points) {
    ce += p.easting;
    cn += p.northing;
  }
  ce /= points.length;
  cn /= points.length;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of points) {
    const dx = p.easting - ce;
    const dy = p.northing - cn;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const trace = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, (trace * trace) / 4 - det));
  const lambda = trace / 2 + disc;
  let ux: number;
  let uy: number;
  if (Math.abs(sxy) > 1e-9) {
    ux = lambda - syy;
    uy = sxy;
  } else if (sxx >= syy) {
    ux = 1;
    uy = 0;
  } else {
    ux = 0;
    uy = 1;
  }
  const mag = Math.hypot(ux, uy);
  if (mag < 1e-9) return null;
  return { x: ux / mag, y: uy / mag };
}

/**
 * Estimate a local corridor tangent at each point.
 *
 * When a single-rail spine (CL / DYL) is nearby, its local tangent gives the
 * exact road heading around tight curves without cross-road confusion. When no
 * spine is near, we compute a local PCA over corridor points within a bounded
 * neighborhood window (so a 90° bend stays curved instead of collapsing to one
 * global straight line).
 */
function estimateLocalTangents(
  points: Pt2[],
  spinePoints: Pt2[],
  allCorridorContext: Pt2[],
  windowFt = 140,
  barriers: ReadonlyArray<RoadBarrierSegment> = [],
): Vec2[] {
  const n = points.length;
  const tangents: Vec2[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const p = points[i];
    let dir: Vec2 | null = null;

    // 1. Prefer nearby single-rail spine points (CL or DYL) only when the point
    //    sits within typical road half-width (<= 32 ft) so intersecting side
    //    roads 35+ ft off the spine do not inherit a 90°-wrong tangent.
    if (spinePoints.length >= 2) {
      const nearSpine = spinePoints
        .map(s => ({ s, d: dist2(p, s) }))
        .filter(item => item.d <= 100)
        .sort((a, b) => a.d - b.d)
        .slice(0, 6)
        .map(item => item.s);
      if (nearSpine.length >= 2 && dist2(p, nearSpine[0]) <= 32) {
        dir = pcaDirection(nearSpine);
      }
    }

    // 2. Local corridor neighborhood PCA (never pulling points across a road barrier).
    if (!dir) {
      const pool = allCorridorContext.length >= 4 ? allCorridorContext : points;
      const nearby = pool
        .map(q => ({ q, d: dist2(p, q) }))
        .filter(item =>
          item.d <= windowFt
          && (item.d < 0.25 || !segmentCrossesRoadBarrier(p, item.q, barriers)),
        )
        .sort((a, b) => a.d - b.d)
        .slice(0, windowFt <= 70 ? 10 : 18)
        .map(item => item.q);
      if (nearby.length >= 3) {
        dir = pcaDirection(nearby);
      } else if (nearby.length === 2) {
        dir = unit2(nearby[0], nearby[1]);
      }
    }

    // 3. Fallback: nearest same-group neighbor on the same side of any barrier.
    if (!dir) {
      let nearest: Pt2 | null = null;
      let bestD = Infinity;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const d = dist2(p, points[j]);
        if (d > 0.25 && d < bestD && !segmentCrossesRoadBarrier(p, points[j], barriers)) {
          bestD = d;
          nearest = points[j];
        }
      }
      dir = nearest ? unit2(p, nearest) : { x: 1, y: 0 };
    }

    tangents[i] = dir ?? { x: 1, y: 0 };
  }

  // Propagate consistent tangent sign via BFS across close neighbors on the
  // SAME side of any road barrier.
  const visited = new Uint8Array(n);
  for (let seed = 0; seed < n; seed++) {
    if (visited[seed]) continue;
    visited[seed] = 1;
    const queue = [seed];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const tCurr = tangents[curr];
      for (let j = 0; j < n; j++) {
        if (visited[j]) continue;
        if (dist2(points[curr], points[j]) > windowFt) continue;
        if (segmentCrossesRoadBarrier(points[curr], points[j], barriers)) continue;
        const dot = tCurr.x * tangents[j].x + tCurr.y * tangents[j].y;
        if (dot < 0) {
          tangents[j] = { x: -tangents[j].x, y: -tangents[j].y };
        }
        visited[j] = 1;
        queue.push(j);
      }
    }
  }

  return tangents;
}

export interface RailBuildParams {
  /** Hard ceiling on a single segment step (ft). Default 140. */
  maxHardGapFt?: number;
  /**
   * Max gap (ft) when the whole rail group holds exactly two shots — e.g. a
   * driveway edge surveyed only at its two POC keys. Defaults to `maxHardGapFt`.
   */
  pairMaxGapFt?: number;
  /**
   * Short-feature repair: re-integrate shots the tangent linker stranded at
   * bends (driveways / aprons with several PC/POC/PT keys). Default false.
   */
  repairShortFeatureRail?: boolean;
  /** Minimum adaptive ceiling (ft). Default 65. */
  minAdaptiveGapFt?: number;
  /** Minimum dot(u_ij, tangent) for tangent-aligned linking. Default 0.72 (~44°). */
  minTangentDot?: number;
  /** Hard lateral deviation cap per step (ft). Default 18. */
  maxLateralFt?: number;
  /**
   * Allowed lateral deviation as a fraction of the step length. Default 0.35
   * (~20°). Curved features shot with POC keys turn more per shot, so driveways
   * raise this; the tangent-direction gate still prevents cross-width jumps.
   */
  maxLateralStepFraction?: number;
  /** Local PCA neighborhood radius (ft). Default 140. */
  tangentWindowFt?: number;
  /** Optional max distance (ft) to stitch two collinear multi-point road rails across a survey gap. Default 0 (off). */
  collinearBridgeFt?: number;
  /** Optional max reach (ft) to extend open road rail ends through remaining collinear unlinked same-code shots to the end of the survey. Default 0 (off). */
  terminalExtendFt?: number;
  /**
       * Extra on-corridor shots (blank stations / pure curve keys) a road rail may
   * chain through so a sparsely-coded pavement run still draws as ONE road.
   * Default none.
   */
  corridorShots?: ReadonlyArray<Pt2>;
  /** Max reach (ft) for chaining `corridorShots` past an open road rail end. Default 0 (off). */
  corridorReachFt?: number;
  /** Allow sharp-corner chaining (for fences/walls that turn 90°). Default false. */
  allowSharpCorners?: boolean;
  /** Road barrier segments that this feature is forbidden to cross. */
  barriers?: ReadonlyArray<RoadBarrierSegment>;
  /** Surveyed building footprints that segments/bridges must never slice through. */
  buildingFootprints?: ReadonlyArray<BuildingFootprintZone>;
}

/**
 * Single pass of mutual-best forward/backward tangent rail linking on `subset`.
 * Returns the extracted simple paths plus the leftover unlinked points so an
 * intersecting perpendicular side road or sparser secondary road can be
 * extracted cleanly on a residual pass with its own independent tangents and
 * station spacing.
 */
function extractRailsSinglePass(
  unique: Pt2[],
  spinePoints: Pt2[],
  allCorridorContext: Pt2[],
  params: {
    maxHardGap: number;
    /** Gap allowed when only two shots form the whole group (defaults to maxHardGap). */
    pairMaxGap?: number;
    minAdaptiveGap: number;
    minTangentDot: number;
    maxLateralCap: number;
    /** Lateral deviation allowed per step, as a fraction of the step length. */
    lateralStepFraction: number;
    tangentWindowFt: number;
    barriers: ReadonlyArray<RoadBarrierSegment>;
  },
): { rails: string[][]; unlinked: Pt2[]; maxStepFt: number } {
  const n = unique.length;
  if (n < 2) return { rails: [], unlinked: unique, maxStepFt: params.minAdaptiveGap };
  if (n === 2) {
    const pairGap = params.pairMaxGap ?? params.maxHardGap;
    const d = dist2(unique[0], unique[1]);
    if (d >= 0.5 && d <= pairGap && !segmentCrossesRoadBarrier(unique[0], unique[1], params.barriers)) {
      return { rails: [[unique[0].pointNumber, unique[1].pointNumber]], unlinked: [], maxStepFt: Math.max(pairGap, params.maxHardGap) };
    }
    return { rails: [], unlinked: unique, maxStepFt: params.maxHardGap };
  }

  const { maxHardGap, minAdaptiveGap, minTangentDot, maxLateralCap, lateralStepFraction, tangentWindowFt, barriers } = params;
  const tangents = estimateLocalTangents(
    unique,
    spinePoints,
    allCorridorContext,
    tangentWindowFt,
    barriers,
  );

  // Estimate the group's typical along-corridor station spacing from tangent-
  // aligned nearest neighbors on the same side of any road barrier.
  const alongSteps: number[] = [];
  for (let i = 0; i < n; i++) {
    let bestD = Infinity;
    const ti = tangents[i];
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const d = dist2(unique[i], unique[j]);
      if (d < 0.5 || d > maxHardGap) continue;
      if (segmentCrossesRoadBarrier(unique[i], unique[j], barriers)) continue;
      const u = unit2(unique[i], unique[j]);
      if (!u) continue;
      const align = Math.abs(u.x * ti.x + u.y * ti.y);
      if (align < minTangentDot) continue;
      const lateral = Math.abs(
        (unique[j].easting - unique[i].easting) * ti.y
        - (unique[j].northing - unique[i].northing) * ti.x,
      );
      if (lateral > maxLateralCap) continue;
      if (d < bestD) bestD = d;
    }
    if (Number.isFinite(bestD)) alongSteps.push(bestD);
  }
  alongSteps.sort((a, b) => a - b);
  const medianStep = alongSteps.length > 0 ? alongSteps[Math.floor(alongSteps.length / 2)] : 50;
  const maxStepFt = Math.min(maxHardGap, Math.max(minAdaptiveGap, medianStep * 2.6));

  // Pass 1: Mutual-best forward/backward tangent-aligned linking.
  const bestFwd = new Int32Array(n).fill(-1);
  const bestBwd = new Int32Array(n).fill(-1);

  const pickDirectionalBest = (i: number, sign: 1 | -1): number => {
    const pi = unique[i];
    const tx = tangents[i].x * sign;
    const ty = tangents[i].y * sign;
    let bestIdx = -1;
    let bestCost = Infinity;

    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const dx = unique[j].easting - pi.easting;
      const dy = unique[j].northing - pi.northing;
      const d = Math.hypot(dx, dy);
      if (d < 0.5 || d > maxStepFt) continue;

      const dot = (dx * tx + dy * ty) / d;
      if (dot < minTangentDot) continue;

      // Also require target tangent to roughly agree (allows smooth curves).
      const tjDot = tx * (tangents[j].x * sign) + ty * (tangents[j].y * sign);
      if (tjDot < 0.55) continue;

      const lateral = Math.abs(dx * ty - dy * tx);
      const stepLateralLimit = Math.min(maxLateralCap, Math.max(6, d * lateralStepFraction));
      if (lateral > stepLateralLimit) continue;

      if (segmentCrossesRoadBarrier(pi, unique[j], barriers)) continue;

      const cost = d * (1 + 2.5 * (1 - dot)) + 3.0 * lateral;
      if (cost < bestCost) {
        bestCost = cost;
        bestIdx = j;
      }
    }
    return bestIdx;
  };

  for (let i = 0; i < n; i++) {
    bestFwd[i] = pickDirectionalBest(i, 1);
    bestBwd[i] = pickDirectionalBest(i, -1);
  }

  const nextOf = new Int32Array(n).fill(-1);
  const prevOf = new Int32Array(n).fill(-1);

  for (let i = 0; i < n; i++) {
    const j = bestFwd[i];
    if (j !== -1 && bestBwd[j] === i && nextOf[i] === -1 && prevOf[j] === -1) {
      nextOf[i] = j;
      prevOf[j] = i;
    }
  }

  // Pass 2: Bridge clean 1-to-1 remaining open endpoints along the actual chain
  // tangent — strictly non-crossing, same side of any road barrier, within maxStepFt.
  const endpointCandidates: Array<{ from: number; to: number; cost: number }> = [];
  for (let i = 0; i < n; i++) {
    if (nextOf[i] !== -1) continue;
    const dir = prevOf[i] !== -1
      ? (unit2(unique[prevOf[i]], unique[i]) ?? tangents[i])
      : tangents[i];
    for (let j = 0; j < n; j++) {
      if (i === j || prevOf[j] !== -1) continue;
      if (prevOf[i] === j) continue;
      const dx = unique[j].easting - unique[i].easting;
      const dy = unique[j].northing - unique[i].northing;
      const d = Math.hypot(dx, dy);
      if (d < 0.5 || d > maxStepFt) continue;
      const dot = (dx * dir.x + dy * dir.y) / d;
      if (dot < 0.84) continue;
      const lateral = Math.abs(dx * dir.y - dy * dir.x);
      if (lateral > Math.min(10, Math.max(5, d * 0.26))) continue;
      if (nextOf[j] !== -1) {
        const nextDir = unit2(unique[j], unique[nextOf[j]]);
        if (nextDir) {
          const outDot = (dx * nextDir.x + dy * nextDir.y) / d;
          if (outDot < 0.80) continue;
        }
      }
      if (segmentCrossesRoadBarrier(unique[i], unique[j], barriers)) continue;
      endpointCandidates.push({
        from: i,
        to: j,
        cost: d * (1 + 2.5 * (1 - dot)) + 3.0 * lateral,
      });
    }
  }
  endpointCandidates.sort((a, b) => a.cost - b.cost);

  const createsCycle = (from: number, to: number): boolean => {
    let cur = to;
    let steps = 0;
    while (cur !== -1 && steps <= n) {
      if (cur === from) return true;
      cur = nextOf[cur];
      steps++;
    }
    return false;
  };

  for (const cand of endpointCandidates) {
    if (nextOf[cand.from] !== -1 || prevOf[cand.to] !== -1) continue;
    if (createsCycle(cand.from, cand.to)) continue;
    nextOf[cand.from] = cand.to;
    prevOf[cand.to] = cand.from;
  }

  // Extract simple paths (every node has inDegree <= 1, outDegree <= 1).
  const rails: string[][] = [];
  const emitted = new Uint8Array(n);
  const usedPns = new Set<string>();

  const emitPath = (start: number) => {
    const path: Pt2[] = [];
    let cur = start;
    while (cur !== -1 && !emitted[cur]) {
      emitted[cur] = 1;
      path.push(unique[cur]);
      cur = nextOf[cur];
    }
    if (path.length < 2) return;
    const gapRuns = splitChainsAtGaps(path, maxStepFt);
    const cleanRuns = gapRuns.flatMap(run => splitChainsAtCrossings(run));
    for (const run of cleanRuns) {
      if (run.length >= 2 && !polylineSelfIntersects(run)) {
        rails.push(run.map(p => p.pointNumber));
        for (const p of run) usedPns.add(p.pointNumber);
      }
    }
  };

  for (let i = 0; i < n; i++) {
    if (prevOf[i] === -1 && nextOf[i] !== -1) emitPath(i);
  }
  for (let i = 0; i < n; i++) {
    if (!emitted[i] && nextOf[i] !== -1) emitPath(i);
  }

  const unlinked = unique.filter(p => !usedPns.has(p.pointNumber));
  return { rails, unlinked, maxStepFt };
}

/**
 * Build clean, non-crossing, curve-safe rails (polylines) from a set of
 * same-code survey points. Runs iterative residual extraction so intersecting
 * perpendicular side roads or sparser secondary roads are never drowned out by
 * a denser primary road's tangent or station spacing.
 */
export function buildCurveSafeRails(
  points: Pt2[],
  spinePoints: Pt2[] = [],
  allCorridorContext: Pt2[] = [],
  params: RailBuildParams = {},
): string[][] {
  // Deduplicate exact-coordinate / duplicate-pointNumber entries.
  const unique: Pt2[] = [];
  const seenPn = new Set<string>();
  for (const p of points) {
    if (!Number.isFinite(p.easting) || !Number.isFinite(p.northing)) continue;
    if (seenPn.has(p.pointNumber)) continue;
    seenPn.add(p.pointNumber);
    unique.push(p);
  }
  const n = unique.length;
  const barriers = params.barriers ?? [];
  const buildingFootprints = params.buildingFootprints ?? [];
  if (n < 2) return [];

  const maxHardGap = params.maxHardGapFt ?? 140;
  const pairMaxGap = params.pairMaxGapFt ?? maxHardGap;
  const minAdaptiveGap = params.minAdaptiveGapFt ?? 65;
  const minTangentDot = params.minTangentDot ?? 0.72;
  const maxLateralCap = params.maxLateralFt ?? 18;
  const lateralStepFraction = params.maxLateralStepFraction ?? 0.35;
  const tangentWindowFt = params.tangentWindowFt ?? 140;
  const allowSharpCorners = params.allowSharpCorners === true;

  // Sharp-corner features (fences / retaining walls) don't run as parallel
  // cross-section rails — use conservative nearest-neighbor path chaining.
  if (allowSharpCorners) {
    return buildCornerFeatureChains(unique, maxHardGap, barriers);
  }

  // Pass A: Primary corridor extraction.
  const passA = extractRailsSinglePass(unique, spinePoints, allCorridorContext, {
    maxHardGap,
    pairMaxGap,
    minAdaptiveGap,
    minTangentDot,
    maxLateralCap,
    lateralStepFraction,
    tangentWindowFt,
    barriers,
  });

  // Release tiny 2-point stubs (< 40 ft) from Pass A back into the residual pool
  // whenever other points or a longer rail exist — at intersections or road
  // limits, an isolated left/right pair can accidentally link across the 24-ft
  // roadbed; releasing them lets Pass B (side road) or Pass 4 (terminal road
  // extension) claim them cleanly instead of forming a bogus cross-road bar!
  const byPnAll = new Map<string, Pt2>(unique.map(p => [p.pointNumber, p]));
  const rails: string[][] = [];
  const releasedPns = new Set<string>();
  const deferredStubs: string[][] = [];
  const hasLongerRail = passA.rails.some(r => r.length >= 3);
  const canDeferShortStubs =
    passA.unlinked.length >= 2
    || (hasLongerRail && (params.terminalExtendFt ?? 0) > 0);
  for (const r of passA.rails) {
    if (canDeferShortStubs && r.length === 2) {
      const a = byPnAll.get(r[0]);
      const b = byPnAll.get(r[1]);
      if (a && b && dist2(a, b) < 40) {
        deferredStubs.push(r);
        releasedPns.add(r[0]);
        releasedPns.add(r[1]);
        continue;
      }
    }
    rails.push(r);
  }
  let maxStepFt = passA.maxStepFt;

  // Pass B (Iterative residual extraction): Recover intersecting perpendicular
  // side roads or sparser secondary roads whose points were drowned out by the
  // primary corridor's spine, neighborhood PCA, or tight median station spacing.
  // Crucially, residual passes estimate tangents and spacing from ONLY the
  // remaining unlinked points — never biased by the primary road!
  let residual: Pt2[] = [
    ...passA.unlinked,
    ...unique.filter(p => releasedPns.has(p.pointNumber)),
  ];
  const claimedInResidual = new Set<string>();
  for (let round = 0; round < 2 && residual.length >= 2; round++) {
    // On residual rounds, also treat already-extracted primary rails as soft
    // non-crossing barriers so a perpendicular side road stops cleanly at the
    // main road edge rather than shooting across the main roadbed!
    const primaryBarriers: RoadBarrierSegment[] = [...barriers];
    let prSeq = 0;
    for (const r of rails) {
      const rid = `primary-rail-${++prSeq}`;
      for (let k = 0; k < r.length - 1; k++) {
        const a = byPnAll.get(r[k]);
        const b = byPnAll.get(r[k + 1]);
        if (a && b) primaryBarriers.push(makeBarrierSegment(a, b, rid, 'edge'));
      }
    }

    const resPass = extractRailsSinglePass(residual, [], residual, {
      maxHardGap,
      pairMaxGap,
      minAdaptiveGap: Math.max(minAdaptiveGap, Math.min(maxHardGap, 95)),
      minTangentDot,
      maxLateralCap,
      lateralStepFraction,
      tangentWindowFt: Math.min(tangentWindowFt, 120),
      barriers: primaryBarriers,
    });
    if (resPass.rails.length === 0) break;
    let addedLongRail = false;
    for (const r of resPass.rails) {
      if ((params.terminalExtendFt ?? 0) > 0 && r.length === 2) {
        const a = byPnAll.get(r[0]);
        const b = byPnAll.get(r[1]);
        if (a && b && dist2(a, b) < 40) {
          deferredStubs.push(r);
          continue;
        }
      }
      rails.push(r);
      addedLongRail = true;
      for (const pn of r) claimedInResidual.add(pn);
    }
    maxStepFt = Math.max(maxStepFt, resPass.maxStepFt);
    residual = resPass.unlinked;
    if (!addedLongRail) break;
  }

  // Pass 3 + Pass 4 (Road corridors only):
  //   - Pass 3 stitches two collinear multi-point rails facing each other across
  //     a survey gap (up to collinearBridgeFt, e.g. 700 ft on straightaways).
  //   - Pass 4 extends open road rail endpoints forward along their exact tangent
  //     through any remaining unlinked same-code road shots (including deferred
  //     <40ft cross-road end pairs!) all the way to the survey limit.
  const collinearBridgeFt = params.collinearBridgeFt ?? 0;
  const terminalExtendFt = params.terminalExtendFt ?? 0;
  const finalDeferredStubs = (usedSet?: ReadonlySet<string>): string[][] => {
    const out: string[][] = [];
    const seenPairs = new Set<string>();
    for (const stub of deferredStubs) {
      if (stub.length !== 2) continue;
      const a = stub[0];
      const b = stub[1];
      if (usedSet?.has(a) || usedSet?.has(b)) continue;
      if (claimedInResidual.has(a) || claimedInResidual.has(b)) continue;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
      out.push(stub);
    }
    return out;
  };

  const corridorReach = params.corridorReachFt ?? 0;
  if ((collinearBridgeFt > maxStepFt || terminalExtendFt > maxStepFt || corridorReach > maxStepFt) && rails.length >= 1) {
    const railPts = rails.map(r => r.map(pn => byPnAll.get(pn)!).filter(Boolean));

    const bridgeCrossesAnyRail = (a: Pt2, b: Pt2, skipI: number, skipJ: number): boolean => {
      if (segmentCrossesRoadBarrier(a, b, barriers)) return true;
      if (segmentSlicesThroughBuilding(a, b, buildingFootprints)) return true;
      for (let k = 0; k < railPts.length; k++) {
        const pts = railPts[k];
        for (let s = 0; s < pts.length - 1; s++) {
          // Skip segments directly adjacent to the endpoints we're joining.
          if (k === skipI && (pts[s] === a || pts[s + 1] === a)) continue;
          if (k === skipJ && (pts[s] === b || pts[s + 1] === b)) continue;
          if (strictlyIntersects(a, b, pts[s], pts[s + 1])) return true;
        }
      }
      return false;
    };

    const runCollinearStitch = () => {
      if (collinearBridgeFt <= maxStepFt || railPts.length < 2) return;
      let merged = true;
      while (merged && railPts.length >= 2) {
        merged = false;
        let best: { i: number; j: number; combined: Pt2[]; gap: number } | null = null;

        for (let i = 0; i < railPts.length; i++) {
          const ra = railPts[i];
          if (ra.length < 2) continue;
          for (let j = i + 1; j < railPts.length; j++) {
            const rb = railPts[j];
            if (rb.length < 2) continue;
            // Require at least one substantial rail (>= 3 pts) so two isolated
            // 2-point stubs never fire a 700-ft chord across open ground.
            if (ra.length < 3 && rb.length < 3) continue;

            // Compute outward unit tangents at both ends (use 2-step lookback when available for stability).
            const aStart = ra[0];
            const aStartPrev = ra[Math.min(2, ra.length - 1)];
            const aEnd = ra[ra.length - 1];
            const aEndPrev = ra[Math.max(0, ra.length - 3)];
            const bStart = rb[0];
            const bStartPrev = rb[Math.min(2, rb.length - 1)];
            const bEnd = rb[rb.length - 1];
            const bEndPrev = rb[Math.max(0, rb.length - 3)];

            const combos: Array<{
              from: Pt2;
              fromPrev: Pt2;
              to: Pt2;
              toNext: Pt2;
              combined: Pt2[];
            }> = [
              { from: aEnd, fromPrev: aEndPrev, to: bStart, toNext: bStartPrev, combined: [...ra, ...rb] },
              { from: aEnd, fromPrev: aEndPrev, to: bEnd, toNext: bEndPrev, combined: [...ra, ...rb.slice().reverse()] },
              { from: aStart, fromPrev: aStartPrev, to: bStart, toNext: bStartPrev, combined: [...ra.slice().reverse(), ...rb] },
              { from: aStart, fromPrev: aStartPrev, to: bEnd, toNext: bEndPrev, combined: [...rb, ...ra] },
            ];

            for (const c of combos) {
              const gap = dist2(c.from, c.to);
              if (gap < 1 || gap > collinearBridgeFt) continue;
              const bridgeDir = unit2(c.from, c.to);
              const dirA = unit2(c.fromPrev, c.from);
              const dirB = unit2(c.to, c.toNext);
              if (!bridgeDir || !dirA || !dirB) continue;

              // Tighten alignment requirement for longer straightaway gaps (> 250 ft).
              const minDot = gap > 250 ? 0.95 : 0.91;
              const dotA = dirA.x * bridgeDir.x + dirA.y * bridgeDir.y;
              const dotB = dirB.x * bridgeDir.x + dirB.y * bridgeDir.y;
              if (dotA < minDot || dotB < minDot) continue;

              // Both endpoints must sit tighter than a 2-lane road width to prevent
              // bridging from the left edge of a road across to the right edge.
              const dx = c.to.easting - c.from.easting;
              const dy = c.to.northing - c.from.northing;
              const latA = Math.abs(dx * dirA.y - dy * dirA.x);
              const latB = Math.abs(dx * dirB.y - dy * dirB.x);
              const maxLat = gap > 250
                ? Math.min(18, Math.max(9, gap * 0.06))
                : Math.min(14, Math.max(7, gap * 0.10));
              if (latA > maxLat || latB > maxLat) continue;

              if (bridgeCrossesAnyRail(c.from, c.to, i, j)) continue;
              if (polylineSelfIntersects(c.combined)) continue;

              if (!best || gap < best.gap) {
                best = { i, j, combined: c.combined, gap };
              }
            }
          }
        }

        if (best) {
          railPts[best.i] = best.combined;
          railPts.splice(best.j, 1);
          merged = true;
        }
      }
    };

    runCollinearStitch();

    // Pass 4: Extend substantial open road rail endpoints (>= 3 pts, >= 60 ft)
    // through remaining unlinked collinear same-code shots to the end of the survey.
    const usedSet = new Set<string>();
    for (const pts of railPts) {
      for (const p of pts) usedSet.add(p.pointNumber);
    }

    if (terminalExtendFt > maxStepFt) {
      for (let i = 0; i < railPts.length; i++) {
        if (railPts[i].length < 3) continue;
        let railLen = 0;
        for (let k = 0; k < railPts[i].length - 1; k++) {
          railLen += dist2(railPts[i][k], railPts[i][k + 1]);
        }
        if (railLen < 60) continue;

        for (const end of ['start', 'end'] as const) {
          for (let step = 0; step < 24; step++) {
            const pts = railPts[i];
            const atStart = end === 'start';
            const tip = atStart ? pts[0] : pts[pts.length - 1];
            const lookback = atStart
              ? pts[Math.min(2, pts.length - 1)]
              : pts[Math.max(0, pts.length - 3)];
            const outward = unit2(lookback, tip);
            if (!outward) break;

            let bestCand: { pt: Pt2; score: number } | null = null;
            for (const cand of unique) {
              if (usedSet.has(cand.pointNumber)) continue;
              const dx = cand.easting - tip.easting;
              const dy = cand.northing - tip.northing;
              const d = Math.hypot(dx, dy);
              if (d < 1 || d > terminalExtendFt) continue;

              const dot = (dx * outward.x + dy * outward.y) / d;
              const minDot = d > 250 ? 0.95 : d > 140 ? 0.92 : 0.88;
              if (dot < minDot) continue;

              // Tighter than a 24-ft 2-lane road so an edge rail never jumps to the opposite side.
              const lateral = Math.abs(dx * outward.y - dy * outward.x);
              const maxLat = Math.min(18, Math.max(9, d * 0.06));
              if (lateral > maxLat) continue;

              if (bridgeCrossesAnyRail(tip, cand, i, i)) continue;

              // Prefer the nearest tightly collinear point so we step through
              // every surveyed shot instead of skipping over intermediate shots.
              const score = d + lateral * 3.5 + (1 - dot) * 200;
              if (!bestCand || score < bestCand.score) {
                bestCand = { pt: cand, score };
              }
            }

            if (!bestCand) break;
            const nextList = atStart ? [bestCand.pt, ...pts] : [...pts, bestCand.pt];
            if (polylineSelfIntersects(nextList)) break;
            railPts[i] = nextList;
            usedSet.add(bestCand.pt.pointNumber);
          }
        }
      }

      // One more Pass 3 stitch in case terminal extension brought two rails into alignment.
      runCollinearStitch();
    }

    // Pass 5: corridor continuation through blank stations and pure curve keys.
    // Field crews routinely stop coding once the pavement edges are established,
    // so the last third of a road can carry blank stations. Those shots ARE the
    // road: chain the rail end through them, in survey order, until the shots
    // end. Gates are deliberately tight (<= 8 ft lateral, dead-straight bearing)
    // so an uncoded monument / tree / house-corner can never bend the edge.
    const corridorShots = params.corridorShots ?? [];
    if (corridorReach > 0 && corridorShots.length > 0) {
      for (let i = 0; i < railPts.length; i++) {
        if (railPts[i].length < 2) continue;
        for (const end of ['start', 'end'] as const) {
          const original = railPts[i];
          const atStart = end === 'start';
          // Collect the continuation first, then commit it. Two or more
          // consecutive on-bearing stations are evidence that the pavement
          // continues; a single stray shot is not a reason to draw to a point.
          const continuation: Pt2[] = [];
          const continuationPns = new Set<string>();
          for (let step = 0; step < 40; step++) {
            const sequence = atStart
              ? [...continuation.slice().reverse(), ...original]
              : [...original, ...continuation];
            const tip = atStart ? sequence[0] : sequence[sequence.length - 1];
            const lookback = atStart
              ? sequence[Math.min(3, sequence.length - 1)]
              : sequence[Math.max(0, sequence.length - 4)];
            const outward = unit2(lookback, tip);
            if (!outward) break;

            let bestCand: { pt: Pt2; score: number } | null = null;
            for (const cand of corridorShots) {
              if (usedSet.has(cand.pointNumber) || continuationPns.has(cand.pointNumber)) continue;
              const dx = cand.easting - tip.easting;
              const dy = cand.northing - tip.northing;
              const d = Math.hypot(dx, dy);
              if (d < 1 || d > corridorReach) continue;

              const dot = (dx * outward.x + dy * outward.y) / d;
              const minDot = d > 300 ? 0.995 : d > 120 ? 0.99 : 0.975;
              if (dot < minDot) continue;

              const lateral = Math.abs(dx * outward.y - dy * outward.x);
              const maxLat = Math.min(8, Math.max(3, d * 0.02));
              if (lateral > maxLat) continue;

              if (bridgeCrossesAnyRail(tip, cand, i, i)) continue;

              // Walk the nearest on-bearing shot first so the rail follows every
              // surveyed station instead of leaping to the farthest one.
              const score = d + lateral * 8 + (1 - dot) * 500;
              if (!bestCand || score < bestCand.score) bestCand = { pt: cand, score };
            }

            if (!bestCand) break;
            continuation.push(bestCand.pt);
            continuationPns.add(bestCand.pt.pointNumber);
          }

          if (continuation.length < 2) continue;
          const nextList = atStart
            ? [...continuation.slice().reverse(), ...original]
            : [...original, ...continuation];
          if (polylineSelfIntersects(nextList)) continue;
          railPts[i] = nextList;
          for (const p of continuation) usedSet.add(p.pointNumber);
        }
      }
      // Extending both facing ends can re-align two rails that sparse coding had
      // split — close them into one continuous edge.
      runCollinearStitch();
    }

    const finalRails = railPts
      .filter(pts => {
        // When real multi-point road rails exist, drop isolated 2-point orphan
        // chords > 45 ft (prevents stray cross-intersection or cross-lane jumps).
        if (hasLongerRail && pts.length === 2 && dist2(pts[0], pts[1]) > 45) return false;
        return pts.length >= 2;
      })
      .map(pts => pts.map(p => p.pointNumber));
    // Restore any genuine short 2-point stub that was NOT absorbed by Pass B or Pass 4.
    for (const stub of finalDeferredStubs(usedSet)) {
      finalRails.push(stub);
    }
    return params.repairShortFeatureRail
      ? repairShortFeatureRails(finalRails, unique, maxStepFt, barriers)
      : finalRails;
  }

  // Restore any genuine 2-point stub that was NOT absorbed into a longer side-road rail.
  for (const stub of finalDeferredStubs()) {
    rails.push(stub);
  }

  return params.repairShortFeatureRail
    ? repairShortFeatureRails(rails, unique, maxStepFt, barriers)
    : rails;
}

/**
 * Re-integrate shots a tangent linker stranded at a bend.
 *
 * Driveway edges are frequently shot only at their curve keys (PC / POC / PT).
 * At a hard turn the mutual-best tangent matcher refuses the corner step, so the
 * chain fragments. The residual pass then pairs the leftovers into a leapfrog
 * chord (B1 -> B4), which the gap splitter and the tangle audit discard — and the
 * legs to the road disappear from the drawing.
 *
 * The tangent rails stay the backbone. This pass only rescues what they missed:
 *   1. Drop a two-shot rail that leaps over other same-code shots it skipped
 *      (a chord that overflies surveyed shots is always wrong).
 *   2. Insert a stranded shot between the two rail vertices it projects
 *      between, so the POC actually bends the line instead of being ignored.
 *   3. Attach remaining stranded shots to the nearest open rail end.
 *   4. Chain anything still left with corner-tolerant nearest-neighbour
 *      chaining — driveways turn hard, so straight-line linking is not required.
 */
function repairShortFeatureRails(
  rails: string[][],
  points: Pt2[],
  maxStepFt: number,
  barriers: ReadonlyArray<RoadBarrierSegment>,
): string[][] {
  const byPn = new Map(points.map(p => [p.pointNumber, p]));
  const toPts = (rail: readonly string[]) =>
    rail.map(pn => byPn.get(pn)).filter((p): p is Pt2 => Boolean(p));
  const repaired = rails.map(r => r.slice());
  const used = new Set(repaired.flat());

  // Typical along-feature shot spacing, used to tell a jump-over chord from a
  // short legitimate 2-shot edge.
  const nearestDistances = points.map(p => {
    let best = Infinity;
    for (const q of points) {
      if (q.pointNumber === p.pointNumber) continue;
      const d = dist2(p, q);
      if (d < best) best = d;
    }
    return best;
  }).filter(d => Number.isFinite(d)).sort((a, b) => a - b);
  const medianSpacing = nearestDistances.length > 0
    ? nearestDistances[Math.floor(nearestDistances.length / 2)]
    : 0;

  // 1. A 2-shot rail is a bad chord when it passes straight through another
  // same-code shot, or when it is much longer than the feature's own shot
  // spacing yet skips a same-code shot in its interior.
  for (let i = repaired.length - 1; i >= 0; i--) {
    const rail = repaired[i];
    if (rail.length !== 2) continue;
    const a = byPn.get(rail[0]);
    const b = byPn.get(rail[1]);
    if (!a || !b) {
      repaired.splice(i, 1);
      for (const pn of rail) used.delete(pn);
      continue;
    }
    const dx = b.easting - a.easting;
    const dy = b.northing - a.northing;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-9) continue;
    const railLength = Math.sqrt(lenSq);
    const looksLong = medianSpacing > 0 && railLength > medianSpacing * 2;
    const skipped = points.some(p => {
      if (p.pointNumber === rail[0] || p.pointNumber === rail[1]) return false;
      const t = ((p.easting - a.easting) * dx + (p.northing - a.northing) * dy) / lenSq;
      if (t <= 0.12 || t >= 0.88) return false;
      const lateral = Math.abs(
        (p.easting - a.easting) * dy - (p.northing - a.northing) * dx,
      ) / railLength;
      if (lateral <= 2) return true;
      return looksLong && lateral <= 30;
    });
    if (skipped) {
      repaired.splice(i, 1);
      for (const pn of rail) used.delete(pn);
    }
  }

  const insertBetween = (pn: string): boolean => {
    const p = byPn.get(pn);
    if (!p) return false;
    let best: { rail: number; index: number; lateral: number } | null = null;
    for (let ri = 0; ri < repaired.length; ri++) {
      const pts = toPts(repaired[ri]);
      for (let si = 0; si < pts.length - 1; si++) {
        const a = pts[si];
        const b = pts[si + 1];
        const dx = b.easting - a.easting;
        const dy = b.northing - a.northing;
        const lenSq = dx * dx + dy * dy;
        if (lenSq < 1e-9) continue;
        const t = ((p.easting - a.easting) * dx + (p.northing - a.northing) * dy) / lenSq;
        if (t <= 0.08 || t >= 0.92) continue;
        const lateral = Math.abs(
          (p.easting - a.easting) * dy - (p.northing - a.northing) * dx,
        ) / Math.sqrt(lenSq);
        if (lateral > 30) continue;
        if (!best || lateral < best.lateral) best = { rail: ri, index: si + 1, lateral };
      }
    }
    if (!best) return false;
    const candidate = repaired[best.rail].slice();
    candidate.splice(best.index, 0, pn);
    if (polylineSelfIntersects(toPts(candidate))) return false;
    repaired[best.rail] = candidate;
    return true;
  };

  const attachAtEnd = (pn: string): boolean => {
    const p = byPn.get(pn);
    if (!p) return false;
    let best: { rail: number; atStart: boolean; distance: number } | null = null;
    for (let ri = 0; ri < repaired.length; ri++) {
      const pts = toPts(repaired[ri]);
      if (pts.length < 2) continue;
      for (const atStart of [true, false]) {
        const tip = atStart ? pts[0] : pts[pts.length - 1];
        const distance = dist2(p, tip);
        if (distance > maxStepFt * 1.25) continue;
        if (segmentCrossesRoadBarrier(p, tip, barriers)) continue;
        const anchor = atStart ? pts[1] : pts[pts.length - 2];
        const outward = unit2(anchor, tip);
        const step = unit2(tip, p);
        // Never fold a rail straight back on itself; a hard corner is fine.
        if (outward && step && outward.x * step.x + outward.y * step.y < -0.2) continue;
        if (!best || distance < best.distance) best = { rail: ri, atStart, distance };
      }
    }
    if (!best) return false;
    const candidate = repaired[best.rail].slice();
    if (best.atStart) candidate.unshift(pn);
    else candidate.push(pn);
    if (polylineSelfIntersects(toPts(candidate))) return false;
    repaired[best.rail] = candidate;
    return true;
  };

  let changed = true;
  while (changed) {
    changed = false;
    for (const p of points) {
      if (used.has(p.pointNumber)) continue;
      if (insertBetween(p.pointNumber) || attachAtEnd(p.pointNumber)) {
        used.add(p.pointNumber);
        changed = true;
      }
    }
  }

  // 4. A hard bend can split one short feature into two straight runs. Join
  // rail ends that continue each other, but never join the two parallel edges
  // of a corridor across its width.
  let joined = true;
  while (joined) {
    joined = false;
    mergeAttempt:
    for (let ri = 0; ri < repaired.length; ri++) {
      const railA = repaired[ri];
      if (railA.length < 2) continue;
      for (let rj = ri + 1; rj < repaired.length; rj++) {
        const railB = repaired[rj];
        if (railB.length < 2) continue;
        for (const aAtEnd of [true, false]) {
          const aPns = aAtEnd ? railA : railA.slice().reverse();
          const aTip = byPn.get(aPns[aPns.length - 1]);
          const aPrev = byPn.get(aPns[aPns.length - 2]);
          const dirA = aTip && aPrev ? unit2(aPrev, aTip) : null;
          if (!aTip || !dirA) continue;
          for (const bAtStart of [true, false]) {
            const bPns = bAtStart ? railB : railB.slice().reverse();
            const bTip = byPn.get(bPns[0]);
            const bNext = byPn.get(bPns[1]);
            const dirB = bTip && bNext ? unit2(bTip, bNext) : null;
            if (!bTip || !dirB) continue;

            const gap = dist2(aTip, bTip);
            if (gap < 0.5 || gap > maxStepFt * 1.25) continue;
            if (segmentCrossesRoadBarrier(aTip, bTip, barriers)) continue;

            const step = unit2(aTip, bTip);
            if (!step) continue;
            const continueA = dirA.x * step.x + dirA.y * step.y;
            const continueB = dirB.x * step.x + dirB.y * step.y;
            const parallelRails =
              Math.abs(dirA.x * dirB.x + dirA.y * dirB.y) > 0.9;
            // Two parallel rails linked by a perpendicular short step are the
            // two edges of one corridor, not a continuation.
            if (parallelRails && Math.abs(continueA) < 0.5 && Math.abs(continueB) < 0.5) continue;
            if (continueA < -0.3 || continueB < -0.3) continue;

            const merged = [...aPns, ...bPns];
            if (polylineSelfIntersects(toPts(merged))) continue;
            repaired[ri] = merged;
            repaired.splice(rj, 1);
            joined = true;
            break mergeAttempt;
          }
        }
      }
    }
  }

  const stranded = points.filter(p => !used.has(p.pointNumber));
  if (stranded.length >= 2) {
    for (const rail of buildCornerFeatureChains(stranded, maxStepFt, barriers)) {
      repaired.push(rail);
    }
  }

  return repaired;
}

/** Conservative greedy path chaining for cornered features (fences / walls). */
function buildCornerFeatureChains(
  points: Pt2[],
  maxGapFt: number,
  barriers: ReadonlyArray<RoadBarrierSegment> = [],
): string[][] {
  const n = points.length;
  const remaining = new Set<number>(Array.from({ length: n }, (_, i) => i));
  const rails: string[][] = [];

  while (remaining.size >= 2) {
    // Seed at an endpoint-like point (largest distance to its nearest valid neighbor).
    let seed = -1;
    let maxNearest = -1;
    for (const idx of remaining) {
      let nearestD = Infinity;
      for (const other of remaining) {
        if (other === idx) continue;
        const d = dist2(points[idx], points[other]);
        if (d < nearestD && !segmentCrossesRoadBarrier(points[idx], points[other], barriers)) {
          nearestD = d;
        }
      }
      if (nearestD <= maxGapFt && nearestD > maxNearest) {
        maxNearest = nearestD;
        seed = idx;
      }
    }
    if (seed === -1) break;

    remaining.delete(seed);
    const path: Pt2[] = [points[seed]];
    let curr = seed;
    while (remaining.size > 0) {
      let best = -1;
      let bestD = Infinity;
      for (const cand of remaining) {
        const d = dist2(points[curr], points[cand]);
        if (
          d >= 0.5
          && d <= maxGapFt
          && d < bestD
          && !segmentCrossesRoadBarrier(points[curr], points[cand], barriers)
        ) {
          bestD = d;
          best = cand;
        }
      }
      if (best === -1) break;
      remaining.delete(best);
      path.push(points[best]);
      curr = best;
    }

    const cleanRuns = splitChainsAtCrossings(path);
    for (const run of cleanRuns) {
      if (run.length >= 2) rails.push(run.map(p => p.pointNumber));
    }
  }

  return rails;
}

// ─────────────────────────────────────────────────────────────────────────────
// Main entry point
// ─────────────────────────────────────────────────────────────────────────────

const FAMILY_LABELS: Record<PointFeatureFamily, string> = {
  'road-edge': 'Road Pavement Edges',
  'road-curb': 'Curbs & Gutters',
  'road-shoulder': 'Road Shoulders',
  'road-paint-yellow': 'Yellow Road Paint (DYL)',
  'road-paint-white': 'White Road Paint (WL/SWL)',
  'road-centerline': 'Road Centerlines',
  driveway: 'Driveways',
  sidewalk: 'Sidewalks',
  breakline: 'Breaklines / Embankments',
  fence: 'Fences',
  wall: 'Walls',
  treeline: 'Tree Lines',
};

const ROAD_CORRIDOR_FAMILIES = new Set<PointFeatureFamily>([
  'road-edge',
  'road-curb',
  'road-shoulder',
  'road-paint-yellow',
  'road-paint-white',
  'road-centerline',
]);

const ROAD_SPINE_FAMILIES = new Set<PointFeatureFamily>([
  'road-paint-yellow',
  'road-centerline',
]);

const SPINE_LAYER_RE = /(?:PAINT-Y|CNTR|CENTER)/i;

function minDistanceToBarriers(
  p: { easting: number; northing: number },
  barriers: ReadonlyArray<RoadBarrierSegment>,
): number {
  let best = Infinity;
  for (const s of barriers) {
    const cp = closestPointOnSegment(p, s.a, s.b);
    if (cp.dist < best) best = cp.dist;
  }
  return best;
}

function pointNearBuildingLotZone(
  p: { easting: number; northing: number },
  footprints: ReadonlyArray<BuildingFootprintZone>,
  anchors: ReadonlyArray<Pt2>,
): boolean {
  for (const fp of footprints) {
    const pad = 95;
    if (
      p.easting >= fp.minE - pad && p.easting <= fp.maxE + pad
      && p.northing >= fp.minN - pad && p.northing <= fp.maxN + pad
    ) {
      return true;
    }
  }
  if (anchors.length >= 2) {
    let nearCount = 0;
    for (const a of anchors) {
      if (dist2(p, a) <= 55) {
        nearCount += 1;
        if (nearCount >= 2) return true;
      }
    }
  }
  return false;
}

/**
 * Post-draft anti-spaghetti & "draw nothing rather than a mess" quality gate.
 *
 * Strips:
 *  - Any segment slicing straight through a surveyed building footprint.
 *  - Any non-spine road/driveway segment crossing a road spine (`DYL`/`CL`).
 *  - Any shallow/diagonal tangled crossing (< 40°) or long chord (> 140 ft)
 *    crossing another rail — iteratively removing the worst offending chords.
 *  - Isolated single-segment chords > 180 ft with zero intermediate shots.
 *
 * If a feature family still collapses into chaos (> 45% of its segments had to
 * be purged for tangling on a >= 4-segment group), that entire messy family is
 * suppressed so the user gets clean linework (or nothing) instead of a mess.
 */
function auditAndCleanDraftedLines(
  lines: SurveyLine[],
  familyByPolyline: ReadonlyMap<string, { family: PointFeatureFamily; code: string }>,
  footprints: ReadonlyArray<BuildingFootprintZone>,
  heldBackNotes: string[],
): { lines: SurveyLine[]; abortedFamilies: Set<PointFeatureFamily> } {
  interface SegRec {
    idx: number;
    line: SurveyLine;
    family: PointFeatureFamily | 'other';
    /** Native arcs are exact geometry — never purge them as straight-line tangles. */
    isArc: boolean;
    isSpine: boolean;
    a: { easting: number; northing: number };
    b: { easting: number; northing: number };
    len: number;
    ux: number;
    uy: number;
    minE: number;
    maxE: number;
    minN: number;
    maxN: number;
    pid: string;
    dropped: boolean;
    tangleDropped: boolean;
  }

  const pidCounts = new Map<string, number>();
  for (const l of lines) {
    const pid = l.polylineId || '';
    if (pid) pidCounts.set(pid, (pidCounts.get(pid) ?? 0) + 1);
  }

  const segs: SegRec[] = [];
  const rawCountByFamily = new Map<PointFeatureFamily, number>();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.fromPt || !line.toPt) continue;
    const dx = line.toPt.x - line.fromPt.x;
    const dy = line.toPt.y - line.fromPt.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.25) continue;
    const pid = line.polylineId || `seg-${i}`;
    const basePid = pid.replace(/-(?:left|right|band-[12])$/, '');
    const meta = familyByPolyline.get(pid) ?? familyByPolyline.get(basePid);
    const family: PointFeatureFamily | 'other' = meta?.family ?? 'other';
    if (family !== 'other') {
      rawCountByFamily.set(family, (rawCountByFamily.get(family) ?? 0) + 1);
    }
    const isSpine = SPINE_LAYER_RE.test(line.layer ?? '') || family === 'road-paint-yellow' || family === 'road-centerline';
    segs.push({
      idx: i,
      line,
      family,
      isArc: line.isCurve === true,
      isSpine,
      a: { easting: line.fromPt.x, northing: line.fromPt.y },
      b: { easting: line.toPt.x, northing: line.toPt.y },
      len,
      ux: dx / len,
      uy: dy / len,
      minE: Math.min(line.fromPt.x, line.toPt.x),
      maxE: Math.max(line.fromPt.x, line.toPt.x),
      minN: Math.min(line.fromPt.y, line.toPt.y),
      maxN: Math.max(line.fromPt.y, line.toPt.y),
      pid,
      dropped: false,
      tangleDropped: false,
    });
  }

  // 1. Purge segments slicing through surveyed building footprints or isolated
  //    long single-segment chords (> 180 ft with no intermediate points).
  for (const s of segs) {
    if (segmentSlicesThroughBuilding(s.a, s.b, footprints)) {
      s.dropped = true;
      s.tangleDropped = true;
      continue;
    }
    if ((pidCounts.get(s.pid) ?? 1) === 1 && s.len > 180) {
      s.dropped = true;
      s.tangleDropped = true;
    }
  }

  // 2. Purge any non-spine segment strictly crossing a road spine (DYL / CL).
  const activeSpines = segs.filter(s => !s.dropped && s.isSpine);
  for (const s of segs) {
    if (s.dropped || s.isSpine) continue;
    for (const sp of activeSpines) {
      if (s.maxE < sp.minE || s.minE > sp.maxE || s.maxN < sp.minN || s.minN > sp.maxN) continue;
      if (strictlyIntersects(s.a, s.b, sp.a, sp.b)) {
        s.dropped = true;
        s.tangleDropped = true;
        break;
      }
    }
  }

  // 3. Iteratively drop offending chords involved in shallow/tangled crossings
  //    (sin(angle) < 0.65, i.e. < ~40.5°, OR a long chord > 140 ft crossing any rail).
  for (let iter = 0; iter < 60; iter++) {
    const crossCounts = new Int32Array(segs.length);
    let totalBadCrossings = 0;

    for (let i = 0; i < segs.length; i++) {
              const s1 = segs[i];
        if (s1.dropped || s1.isArc) continue;
        for (let j = i + 1; j < segs.length; j++) {
          const s2 = segs[j];
          if (s2.dropped || s2.isArc) continue;
        // Skip shared endpoints (adjacent segments in a polyline / T-junction)
        if (
          s1.line.from === s2.line.from || s1.line.from === s2.line.to
          || s1.line.to === s2.line.from || s1.line.to === s2.line.to
        ) {
          continue;
        }
        if (s1.maxE < s2.minE || s1.minE > s2.maxE || s1.maxN < s2.minN || s1.minN > s2.maxN) {
          continue;
        }
        if (!strictlyIntersects(s1.a, s1.b, s2.a, s2.b)) continue;

        const sinAngle = Math.abs(s1.ux * s2.uy - s1.uy * s2.ux);
        const isShallowTangle = sinAngle < 0.65;
        const isLongChordCross = Math.max(s1.len, s2.len) > 140;
        const isSameFamilyCross = s1.family === s2.family;
        if (!isShallowTangle && !isLongChordCross && !isSameFamilyCross) continue;

        crossCounts[i] += 1;
        crossCounts[j] += 1;
        totalBadCrossings += 1;
      }
    }

    if (totalBadCrossings === 0) break;

    // Pick the single worst offender to remove: most bad crossings, then longest
    // chord, then smallest polyline size.
    let worst = -1;
    let worstScore = -1;
    for (let i = 0; i < segs.length; i++) {
      if (segs[i].dropped || crossCounts[i] === 0) continue;
      const polyLen = pidCounts.get(segs[i].pid) ?? 1;
      const score = crossCounts[i] * 10000 + segs[i].len * 10 + (polyLen <= 2 ? 500 : 0);
      if (score > worstScore) {
        worstScore = score;
        worst = i;
      }
    }
    if (worst === -1) break;
    segs[worst].dropped = true;
    segs[worst].tangleDropped = true;
  }

  // 4. Per-family "draw nothing rather than a mess" abort gate.
  const tangleDroppedByFamily = new Map<PointFeatureFamily, number>();
  for (const s of segs) {
    if (s.tangleDropped && s.family !== 'other') {
      tangleDroppedByFamily.set(s.family, (tangleDroppedByFamily.get(s.family) ?? 0) + 1);
    }
  }

  const abortedFamilies = new Set<PointFeatureFamily>();
  for (const [family, rawCount] of rawCountByFamily.entries()) {
    const droppedCount = tangleDroppedByFamily.get(family) ?? 0;
    if (rawCount >= 4 && droppedCount / rawCount > 0.45) {
      abortedFamilies.add(family);
      heldBackNotes.push(
        `Suppressed **${FAMILY_LABELS[family]}** (${droppedCount}/${rawCount} segments were tangled/crossing — held back rather than drawing a mess).`,
      );
    } else if (droppedCount > 0) {
      heldBackNotes.push(
        `Cleaned **${droppedCount}** tangled/crossing segment${droppedCount === 1 ? '' : 's'} from **${FAMILY_LABELS[family]}**.`,
      );
    }
  }

  const surviving = segs
    .filter(s => !s.dropped && (s.family === 'other' || !abortedFamilies.has(s.family)))
    .map(s => s.line);

  return { lines: surviving, abortedFamilies };
}

// ─────────────────────────────────────────────────────────────────────────────
// Parking-stall / pavement-marking layout (one-end marks → parallel stall lines)
// ─────────────────────────────────────────────────────────────────────────────

const STALL_ROW_MIN_SPACING_FT = 5.5;
const STALL_ROW_MAX_SPACING_FT = 13.5;
const STALL_ROW_LATERAL_TOL_FT = 2.5;
const STALL_ROW_MIN_MARKS = 4;
const STALL_DEFAULT_DEPTH_FT = 18;

interface StallMarkRow {
  marks: ClassifiedSurveyPoint[];
  /** Unit vector along the row (row of marks). */
  u: Vec2;
  /** Unit vector across the row (stall-line direction, ±). */
  n: Vec2;
  spacingFt: number;
  layer: string;
  lineType: string;
  centroid: { easting: number; northing: number };
  minT: number;
  maxT: number;
}

interface ParkingStallChainPlan {
  markPn: string;
  endPn: string;
  layer: string;
  lineType: string;
}

interface ParkingStallLayout {
  consumedPns: Set<string>;
  chains: ParkingStallChainPlan[];
  derivedPoints: SurveyPoint[];
  notes: string[];
}

function medianOf(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function isParkingStallMarkCandidate(item: ClassifiedSurveyPoint): boolean {
  if (item.family !== 'road-paint-white') return false;
  const desc = (item.point.description ?? '').toUpperCase();
  // BEG/END/curve keys belong to a continuous surveyed line, not one-end stall marks.
  if (/\b(?:BEG|BEGIN|START|END|PC|POC|PT|PCC|PRC|POT)\b/.test(desc)) return false;
  return true;
}

/**
 * Find straight rows of equally spaced single white-paint marks (~6–13 ft,
 * at least 4 shots) — the classic surveyor signature for marking only ONE END
 * of every parking-stall paint line.
 */
function detectParkingStallMarkRows(items: ReadonlyArray<ClassifiedSurveyPoint>): StallMarkRow[] {
  const pool = items.filter(isParkingStallMarkCandidate);
  const rows: StallMarkRow[] = [];
  while (pool.length >= STALL_ROW_MIN_MARKS) {
    let best: { row: StallMarkRow; score: number } | null = null;
    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        const a = pool[i].point;
        const b = pool[j].point;
        const seedDist = dist2(a, b);
        if (seedDist < STALL_ROW_MIN_SPACING_FT || seedDist > STALL_ROW_MAX_SPACING_FT) continue;
        const seedDir = unit2(a, b);
        if (!seedDir) continue;
        const seedN = { x: -seedDir.y, y: seedDir.x };
        const onLine: Array<{ item: ClassifiedSurveyPoint; t: number }> = [];
        for (const item of pool) {
          const dx = item.point.easting - a.easting;
          const dy = item.point.northing - a.northing;
          const across = dx * seedN.x + dy * seedN.y;
          if (Math.abs(across) > STALL_ROW_LATERAL_TOL_FT) continue;
          onLine.push({ item, t: dx * seedDir.x + dy * seedDir.y });
        }
        onLine.sort((p, q) => p.t - q.t);
        const runMaxGap = STALL_ROW_MAX_SPACING_FT * 2.5;
        let start = 0;
        for (let k = 1; k <= onLine.length; k++) {
          const split = k === onLine.length || onLine[k].t - onLine[k - 1].t > runMaxGap;
          if (!split) continue;
          const run = onLine.slice(start, k);
          start = k;
          if (run.length < STALL_ROW_MIN_MARKS) continue;
          const steps: number[] = [];
          for (let s = 1; s < run.length; s++) steps.push(run[s].t - run[s - 1].t);
          const sortedSteps = [...steps].sort((p, q) => p - q);
          const median = sortedSteps[Math.floor(sortedSteps.length / 2)];
          if (median < STALL_ROW_MIN_SPACING_FT || median > STALL_ROW_MAX_SPACING_FT) continue;
          const regular = steps.filter(step => step >= median * 0.65 && step <= median * 1.45).length;
          if (regular / steps.length < 0.75) continue;
          const marks = run.map(r => r.item);
          const u = pcaDirection(marks.map(m => m.point)) ?? seedDir;
          const n = { x: -u.y, y: u.x };
          let ce = 0;
          let cn = 0;
          for (const m of marks) {
            ce += m.point.easting;
            cn += m.point.northing;
          }
          ce /= marks.length;
          cn /= marks.length;
          let minT = Infinity;
          let maxT = -Infinity;
          let maxLat = 0;
          for (const m of marks) {
            const dx = m.point.easting - ce;
            const dy = m.point.northing - cn;
            const t = dx * u.x + dy * u.y;
            if (t < minT) minT = t;
            if (t > maxT) maxT = t;
            const lat = Math.abs(dx * n.x + dy * n.y);
            if (lat > maxLat) maxLat = lat;
          }
          if (maxLat > STALL_ROW_LATERAL_TOL_FT + 1.5) continue;
          const score = marks.length * 100 - maxLat * 10 - median;
          if (!best || score > best.score) {
            best = {
              score,
              row: {
                marks,
                u,
                n,
                spacingFt: median,
                layer: marks[0].defaultLayer,
                lineType: marks[0].defaultLineType,
                centroid: { easting: ce, northing: cn },
                minT,
                maxT,
              },
            };
          }
        }
      }
    }
    if (!best) break;
    rows.push(best.row);
    const used = new Set(best.row.marks.map(m => m.point.pointNumber));
    for (let i = pool.length - 1; i >= 0; i--) {
      if (used.has(pool[i].point.pointNumber)) pool.splice(i, 1);
    }
  }
  return rows;
}

/**
 * Turn rows of one-end marks into PARALLEL stall lines instead of chaining the
 * row into a corridor. The side and depth come from evidence in the survey:
 *  - A matched row of marks ~12–22 ft across the stalls (both ends shot).
 *  - A hard boundary (curb, EOP, sidewalk, building) 10–32 ft on one side.
 *  - The aisle paint line sitting close to the marks (the stalls extend away).
 * Otherwise the marks are kept as points and a note explains why.
 */
function buildParkingStallLayout(
  classified: ReadonlyArray<ClassifiedSurveyPoint>,
  buildingAnchors: ReadonlyArray<{ easting: number; northing: number }> = [],
): ParkingStallLayout {
  const result: ParkingStallLayout = {
    consumedPns: new Set(),
    chains: [],
    derivedPoints: [],
    notes: [],
  };
  const rows = detectParkingStallMarkRows(classified);
  if (rows.length === 0) return result;

  const rowMarkPns = new Set<string>();
  for (const row of rows) {
    for (const m of row.marks) rowMarkPns.add(m.point.pointNumber);
  }

  const hardAnchors: Array<{ easting: number; northing: number }> = [
    ...buildingAnchors.map(a => ({ easting: a.easting, northing: a.northing })),
  ];
  const paintAnchors: Array<{ easting: number; northing: number }> = [];
  for (const c of classified) {
    if (rowMarkPns.has(c.point.pointNumber)) continue;
    if (c.family === 'road-paint-white' || c.family === 'road-paint-yellow') {
      paintAnchors.push({ easting: c.point.easting, northing: c.point.northing });
    } else if (
      c.family === 'road-edge'
      || c.family === 'road-curb'
      || c.family === 'road-shoulder'
      || c.family === 'sidewalk'
      || c.family === 'driveway'
      || c.family === 'breakline'
      || c.family === 'fence'
      || c.family === 'wall'
    ) {
      hardAnchors.push({ easting: c.point.easting, northing: c.point.northing });
    }
  }

  const chainKeys = new Set<string>();
  const addChain = (markPn: string, endPn: string, layer: string, lineType: string): void => {
    if (markPn === endPn) return;
    const key = markPn < endPn ? `${markPn}|${endPn}` : `${endPn}|${markPn}`;
    if (chainKeys.has(key)) return;
    chainKeys.add(key);
    result.chains.push({ markPn, endPn, layer, lineType });
  };
  const emitDerivedLine = (
    mark: ClassifiedSurveyPoint,
    dir: Vec2,
    depth: number,
    layer: string,
    lineType: string,
  ): void => {
    const p = mark.point;
    const endPn = `__STALL_${p.pointNumber}_END`;
    result.derivedPoints.push({
      pointNumber: endPn,
      easting: p.easting + dir.x * depth,
      northing: p.northing + dir.y * depth,
      elevation: p.elevation ?? 0,
      description: `PARKING STALL END ${Math.round(depth)}FT`,
    });
    result.consumedPns.add(p.pointNumber);
    addChain(p.pointNumber, endPn, layer, lineType);
  };

  // 1. Pair parallel rows that are two shot ends of the SAME stall lines.
  const pairedRows = new Set<number>();
  const pairedLeftovers: Array<{
    rowIndex: number;
    marks: ClassifiedSurveyPoint[];
    toward: Vec2;
    depth: number;
  }> = [];

  for (let i = 0; i < rows.length; i++) {
    if (pairedRows.has(i)) continue;
    for (let j = i + 1; j < rows.length; j++) {
      if (pairedRows.has(j)) continue;
      const a = rows[i];
      const b = rows[j];
      if (Math.abs(a.u.x * b.u.x + a.u.y * b.u.y) < 0.985) continue;
      const acrossVals = b.marks.map(m => {
        const dx = m.point.easting - a.centroid.easting;
        const dy = m.point.northing - a.centroid.northing;
        return { across: dx * a.n.x + dy * a.n.y, along: dx * a.u.x + dy * a.u.y };
      });
      const medianAcross = medianOf(acrossVals.map(v => Math.abs(v.across)));
      if (medianAcross === null || medianAcross < 12 || medianAcross > 22) continue;
      const sign = acrossVals.reduce((acc, v) => acc + v.across, 0) >= 0 ? 1 : -1;
      if (acrossVals.some(v => Math.sign(v.across) !== sign || Math.abs(Math.abs(v.across) - medianAcross) > 3)) {
        continue;
      }
      const matchedA = new Set<string>();
      const matchedB = new Set<string>();
      const matches: Array<{ fromPn: string; toPn: string }> = [];
      for (const ma of a.marks) {
        const q = ma.point;
        let bestMark: ClassifiedSurveyPoint | null = null;
        let bestOff = 4;
        for (const mb of b.marks) {
          const dx = mb.point.easting - q.easting;
          const dy = mb.point.northing - q.northing;
          const alongOff = Math.abs(dx * a.u.x + dy * a.u.y);
          const across = Math.abs(dx * a.n.x + dy * a.n.y);
          if (Math.abs(across - medianAcross) > 3) continue;
          if (alongOff <= bestOff) {
            bestOff = alongOff;
            bestMark = mb;
          }
        }
        if (bestMark) {
          matchedA.add(q.pointNumber);
          matchedB.add(bestMark.point.pointNumber);
          matches.push({ fromPn: q.pointNumber, toPn: bestMark.point.pointNumber });
        }
      }
      if (
        matchedA.size < Math.ceil(a.marks.length * 0.6)
        || matchedB.size < Math.ceil(b.marks.length * 0.6)
      ) {
        continue;
      }
      pairedRows.add(i);
      pairedRows.add(j);
      for (const match of matches) {
        result.consumedPns.add(match.fromPn);
        result.consumedPns.add(match.toPn);
        addChain(match.fromPn, match.toPn, a.layer, a.lineType);
      }
      const leftoversA = a.marks.filter(m => !matchedA.has(m.point.pointNumber));
      const leftoversB = b.marks.filter(m => !matchedB.has(m.point.pointNumber));
      if (leftoversA.length > 0) {
        pairedLeftovers.push({
          rowIndex: i,
          marks: leftoversA,
          toward: { x: a.n.x * sign, y: a.n.y * sign },
          depth: medianAcross,
        });
      }
      if (leftoversB.length > 0) {
        pairedLeftovers.push({
          rowIndex: j,
          marks: leftoversB,
          toward: { x: -a.n.x * sign, y: -a.n.y * sign },
          depth: medianAcross,
        });
      }
      break;
    }
  }

  for (const leftover of pairedLeftovers) {
    const row = rows[leftover.rowIndex];
    for (const m of leftover.marks) {
      if (result.consumedPns.has(m.point.pointNumber)) continue;
      emitDerivedLine(m, leftover.toward, leftover.depth, row.layer, row.lineType);
    }
  }

  // 2. Unpaired rows: choose the stall side from a hard boundary or the aisle line.
  for (let i = 0; i < rows.length; i++) {
    if (pairedRows.has(i)) continue;
    const row = rows[i];
    const sides = [1, -1].map(sign => {
      let hardCount = 0;
      const hardDists: number[] = [];
      let paintNear = 0;
      let paintCount = 0;
      const paintDists: number[] = [];
      const collect = (pool: ReadonlyArray<{ easting: number; northing: number }>, onPoint: (d: number) => void) => {
        for (const q of pool) {
          const dx = q.easting - row.centroid.easting;
          const dy = q.northing - row.centroid.northing;
          const along = dx * row.u.x + dy * row.u.y;
          if (along < row.minT - 10 || along > row.maxT + 10) continue;
          const across = dx * row.n.x + dy * row.n.y;
          if (Math.sign(across) !== sign) continue;
          onPoint(Math.abs(across));
        }
      };
      collect(hardAnchors, d => {
        if (d >= 10 && d <= 32) {
          hardCount += 1;
          hardDists.push(d);
        }
      });
      collect(paintAnchors, d => {
        if (d >= 0.5 && d <= 9) {
          paintNear += 1;
        } else if (d >= 10 && d <= 23) {
          paintCount += 1;
          paintDists.push(d);
        }
      });
      return {
        sign,
        score: hardCount * 3 + paintCount - paintNear * 2,
        hardMedian: medianOf(hardDists),
        paintMedian: medianOf(paintDists),
      };
    });
    const sortedSides = [...sides].sort((p, q) => q.score - p.score);
    const chosen = sortedSides[0];
    const other = sortedSides[1];
    const ambiguous = chosen.score <= 0
      || (chosen.score === other.score
        && (chosen.hardMedian ?? 999) === (other.hardMedian ?? 999));
    if (ambiguous) {
      for (const m of row.marks) result.consumedPns.add(m.point.pointNumber);
      result.notes.push(
        `Recognized **${row.marks.length}** one-end parking-stall marks near \`#${row.marks[0].point.pointNumber}\` (~${Math.round(row.spacingFt)} ft apart), but the side the stalls face is unclear — left as points rather than chaining them into a corridor.`,
      );
      continue;
    }
    let depth = STALL_DEFAULT_DEPTH_FT;
    if (chosen.hardMedian !== null) depth = Math.min(22, Math.max(14, chosen.hardMedian));
    else if (chosen.paintMedian !== null) depth = Math.min(22, Math.max(14, chosen.paintMedian));
    const dir: Vec2 = { x: row.n.x * chosen.sign, y: row.n.y * chosen.sign };
    for (const m of row.marks) {
      if (result.consumedPns.has(m.point.pointNumber)) continue;
      emitDerivedLine(m, dir, depth, row.layer, row.lineType);
    }
    result.notes.push(
      `Recognized **${row.marks.length}** one-end parking-stall marks near \`#${row.marks[0].point.pointNumber}\` (~${Math.round(row.spacingFt)} ft apart) and drew **${row.marks.length}** parallel stall lines ~${Math.round(depth)} ft deep instead of chaining the row into a corridor.`,
    );
  }

  return result;
}

/**
 * Deterministically draft survey features directly from coded survey points.
 * Returns `handled: false` if the query is not eligible or no matching coded
 * points exist, allowing the caller to fall through cleanly to the LLM.
 */
export function draftFeaturesFromPoints(
  points: SurveyPoint[],
  query: string,
  options: PointDraftingOptions = {},
): PointDraftingResult {
  const startedAt = Date.now();
  const scope = options.families
    ? {
        eligible: options.families.length > 0,
        families: options.families,
        includeCenterline: options.includeCenterline ?? options.families.includes('road-centerline'),
        parkingMarkings: isParkingStallOrMarkingRequest(query),
      }
    : parsePointDraftingScope(query);

  if (!scope.eligible || points.length < 2) {
    return {
      handled: false,
      reason: points.length < 2 ? 'insufficient points' : 'query requires AI or non-point workflow',
      lines: [],
      derivedPoints: [],
      summaries: [],
      requestedFamilies: scope.families,
      totalMatchedPoints: 0,
      ignoredPointCount: points.length,
      durationMs: Date.now() - startedAt,
    };
  }

  const requestedSet = new Set<PointFeatureFamily>(scope.families);
  if (options.includeCenterline) requestedSet.add('road-centerline');

  const classifiedAll: ClassifiedSurveyPoint[] = [];
  for (const pt of points) {
    const c = classifySurveyPointCode(pt);
    if (c) classifiedAll.push(c);
  }

  // Build spine & road-corridor geometry context from ALL road points (even
  // when CL isn't being emitted, CL/DYL points guide the local curve tangent!).
  const spinePoints: Pt2[] = classifiedAll
    .filter(c => c.family === 'road-centerline' || c.family === 'road-paint-yellow')
    .map(c => ({
      pointNumber: c.point.pointNumber,
      easting: c.point.easting,
      northing: c.point.northing,
    }));
  const roadCorridorContext: Pt2[] = classifiedAll
    .filter(c => ROAD_CORRIDOR_FAMILIES.has(c.family))
    .map(c => ({
      pointNumber: c.point.pointNumber,
      easting: c.point.easting,
      northing: c.point.northing,
    }));

  // Uncoded shots that sit on the corridor are the evidence a road has not
  // ended: crews often stop coding partway down a block. A named shot is never
  // continuation evidence — a property-corner "LOOKS" point is not pavement.
  const corridorEvidence: Pt2[] = [];
  for (const pt of points) {
    if (classifySurveyPointCode(pt)) continue;
    if (!isUncodedRoadContinuationShot(pt.description)) continue;
    corridorEvidence.push({
      pointNumber: pt.pointNumber,
      easting: pt.easting,
      northing: pt.northing,
    });
  }

  const selected = classifiedAll.filter(c => requestedSet.has(c.family));
  if (selected.length < 2) {
    return {
      handled: false,
      reason: 'no matching coded survey points for requested feature(s)',
      lines: [],
      derivedPoints: [],
      summaries: [],
      requestedFamilies: [...requestedSet],
      totalMatchedPoints: selected.length,
      ignoredPointCount: points.length - selected.length,
      durationMs: Date.now() - startedAt,
    };
  }

  // Group strictly by railGroupKey (family + sub-code + optional string number).
  const groups = new Map<string, ClassifiedSurveyPoint[]>();
  for (const item of selected) {
    const bucket = groups.get(item.railGroupKey) ?? [];
    bucket.push(item);
    groups.set(item.railGroupKey, bucket);
  }

  const pointByPn = new Map<string, SurveyPoint>(points.map(p => [p.pointNumber, p]));
  const rawChains: Array<{ chain: DrafterChain; family: PointFeatureFamily; code: string }> = [];
  const familyStats = new Map<
    PointFeatureFamily,
    { railCount: number; segmentCount: number; pointCount: number; codes: Set<string> }
  >();

  // Build road corridor barrier segments so non-road features (driveways,
  // sidewalks, fences, walls, treelines, breaklines) can NEVER jump across a
  // paved road from one side to the other — even when only driveways are requested.
  // Also extract surveyed building footprints so road rails/bridges NEVER slice
  // through houses/commercial buildings and parking-lot `EP` shots clustered
  // around buildings stay separated from public road corridors!
  const { footprints: buildingFootprints, anchors: buildingAnchors } =
    extractBuildingFootprints(points);
  const heldBackNotes: string[] = [];

  // Parking-stall / pavement-marking requests: rows of evenly spaced single
  // white-paint marks are ONE END of each stall line. Draw parallel stall lines
  // from those marks instead of chaining the row into a corridor rail.
  const stallLayout = scope.parkingMarkings
    ? buildParkingStallLayout(classifiedAll, buildingAnchors)
    : null;
  const consumedStallMarkPns = stallLayout?.consumedPns ?? new Set<string>();
  if (stallLayout) {
    for (const note of stallLayout.notes) heldBackNotes.push(note);
  }
  const spineBarriers: RoadBarrierSegment[] = [];
  const roadBarriers: RoadBarrierSegment[] = [];
  const addRailToBarriers = (
    railPns: string[],
    railId: string,
    kind: 'spine' | 'edge',
  ) => {
    for (let i = 0; i < railPns.length - 1; i++) {
      const a = pointByPn.get(railPns[i]);
      const b = pointByPn.get(railPns[i + 1]);
      if (a && b) {
        const seg = makeBarrierSegment(a, b, railId, kind);
        roadBarriers.push(seg);
        if (kind === 'spine') spineBarriers.push(seg);
      }
    }
  };

  // Seed barriers from any road lines already present on the canvas.
  if (options.existingLines && options.existingLines.length > 0) {
    let existingIdx = 0;
    for (const line of options.existingLines) {
      if (line.hidden || !line.fromPt || !line.toPt) continue;
      const layer = (line.layer ?? '').toUpperCase();
      if (!/(?:ROAD|PAV|CURB|SHLD|CNTR|CENTER|PAINT|EOP|EP)/.test(layer)) continue;
      const kind: 'spine' | 'edge' = /(?:CNTR|CENTER|PAINT-Y)/.test(layer) ? 'spine' : 'edge';
      const railId = line.polylineId || `canvas-road-${existingIdx++}`;
      const seg = makeBarrierSegment(
        { easting: line.fromPt.x, northing: line.fromPt.y },
        { easting: line.toPt.x, northing: line.toPt.y },
        railId,
        kind,
      );
      roadBarriers.push(seg);
      if (kind === 'spine') spineBarriers.push(seg);
    }
  }

  // Group ALL road-corridor points first. Build SPINES (`DYL` / `CL` / `CROWN`)
  // BEFORE road edges (`EP` / `SWL` / `CURB` / `SHLD`) so:
  //   1. Spine rails act as hard barriers preventing an `EP` or `SWL` rail from
  //      ever cutting diagonally across the yellow line to the opposite edge.
  //   2. Interior parking-lot / apron `EP` & `SWL` shots sitting far from any
  //      public road spine (> 48 ft) and next to surveyed buildings are cleanly
  //      separated from public road corridors instead of creating a yard mess!
  const roadGroups = new Map<string, ClassifiedSurveyPoint[]>();
  for (const item of classifiedAll) {
    if (!ROAD_CORRIDOR_FAMILIES.has(item.family)) continue;
    const bucket = roadGroups.get(item.railGroupKey) ?? [];
    bucket.push(item);
    roadGroups.set(item.railGroupKey, bucket);
  }

  const builtRoadRailsByKey = new Map<string, string[][]>();
  let barrierRailSeq = 0;

  // Stage 1: Spine groups (`DYL`, `CL`, `CROWN`)
  for (const [roadKey, roadItems] of roadGroups.entries()) {
    if (roadItems.length < 2) continue;
    const sample = roadItems[0];
    if (!ROAD_SPINE_FAMILIES.has(sample.family)) continue;
    const roadPts: Pt2[] = roadItems.map(item => ({
      pointNumber: item.point.pointNumber,
      easting: item.point.easting,
      northing: item.point.northing,
    }));
    const rails = buildCurveSafeRails(roadPts, spinePoints, roadCorridorContext, {
      maxHardGapFt: 140,
      minAdaptiveGapFt: 65,
      minTangentDot: 0.72,
      maxLateralFt: 16,
      tangentWindowFt: 140,
      collinearBridgeFt: 800,
      terminalExtendFt: 850,
      corridorShots: corridorEvidence,
      corridorReachFt: 1200,
      buildingFootprints,
    });
    builtRoadRailsByKey.set(roadKey, rails);
    for (const railPns of rails) {
      addRailToBarriers(railPns, `road-barrier-${roadKey}-${++barrierRailSeq}`, 'spine');
    }
  }

  // Stage 2: Non-spine road groups (`EP`, `SWL`, `CURB`, `SHLD`) — protected by
  // `spineBarriers` + `buildingFootprints`, and separated from building-adjacent
  // interior parking-lot / apron shots when road spines exist!
  let heldBackParkingShotCount = 0;
  for (const [roadKey, roadItems] of roadGroups.entries()) {
    if (roadItems.length < 2) continue;
    const sample = roadItems[0];
    if (ROAD_SPINE_FAMILIES.has(sample.family)) continue;

    let corridorItems = consumedStallMarkPns.size > 0
      ? roadItems.filter(item => !consumedStallMarkPns.has(item.point.pointNumber))
      : roadItems;
    if (corridorItems.length < 2) {
      builtRoadRailsByKey.set(roadKey, []);
      continue;
    }
    if (spineBarriers.length > 0 && (buildingFootprints.length > 0 || buildingAnchors.length >= 2)) {
      const kept: ClassifiedSurveyPoint[] = [];
      let separated = 0;
      for (const item of roadItems) {
        const pt = { easting: item.point.easting, northing: item.point.northing };
        const dSpine = minDistanceToBarriers(pt, spineBarriers);
        if (dSpine > 48 && pointNearBuildingLotZone(pt, buildingFootprints, buildingAnchors)) {
          separated += 1;
          continue;
        }
        kept.push(item);
      }
      if (separated > 0) {
        corridorItems = kept;
        heldBackParkingShotCount += separated;
      }
    }

    if (corridorItems.length < 2) {
      builtRoadRailsByKey.set(roadKey, []);
      continue;
    }

    const roadPts: Pt2[] = corridorItems.map(item => ({
      pointNumber: item.point.pointNumber,
      easting: item.point.easting,
      northing: item.point.northing,
    }));
    const rails = buildCurveSafeRails(roadPts, spinePoints, roadCorridorContext, {
      maxHardGapFt: 140,
      minAdaptiveGapFt: 65,
      minTangentDot: 0.72,
      maxLateralFt: 18,
      tangentWindowFt: 140,
      collinearBridgeFt: 800,
      terminalExtendFt: 850,
      corridorShots: corridorEvidence,
      corridorReachFt: 1200,
      barriers: spineBarriers,
      buildingFootprints,
    });
    builtRoadRailsByKey.set(roadKey, rails);
    for (const railPns of rails) {
      addRailToBarriers(railPns, `road-barrier-${roadKey}-${++barrierRailSeq}`, 'edge');
    }
  }

  if (heldBackParkingShotCount > 0) {
    heldBackNotes.push(
      `Held back **${heldBackParkingShotCount}** interior parking-lot / building-apron \`EP\`/\`SWL\` shot${heldBackParkingShotCount === 1 ? '' : 's'} outside the public road corridor so parking lots never tangle with roads.`,
    );
  }

  let chainSeq = 0;
  for (const [groupKey, items] of groups.entries()) {
    if (items.length < 2) continue;
    const usableItems = consumedStallMarkPns.size > 0
      ? items.filter(item => !consumedStallMarkPns.has(item.point.pointNumber))
      : items;
    if (usableItems.length < 2) continue;
    const sample = usableItems[0];
    const isRoadFamily = ROAD_CORRIDOR_FAMILIES.has(sample.family);
    const isCornerFeature = sample.family === 'fence' || sample.family === 'wall';

    let rails: string[][];
    if (isRoadFamily && builtRoadRailsByKey.has(groupKey)) {
      rails = builtRoadRailsByKey.get(groupKey)!;
    } else {
      const pts: Pt2[] = usableItems.map(item => ({
        pointNumber: item.point.pointNumber,
        easting: item.point.easting,
        northing: item.point.northing,
      }));
      rails = buildCurveSafeRails(
        pts,
        isRoadFamily ? spinePoints : [],
        isRoadFamily ? roadCorridorContext : pts,
        {
          maxHardGapFt: sample.family === 'driveway' ? 70 : sample.family === 'sidewalk' ? 95 : 140,
          minAdaptiveGapFt: sample.family === 'driveway' ? 35 : sample.family === 'sidewalk' ? 45 : 65,
          minTangentDot: sample.family === 'breakline' ? 0.68 : 0.72,
          maxLateralFt: sample.family === 'driveway' ? 24 : sample.family === 'sidewalk' ? 10 : 18,
          // POC keys mean a real curve: a ~45° turn per shot must stay one run.
          maxLateralStepFraction: sample.family === 'driveway' ? 0.72 : 0.35,
          tangentWindowFt: sample.family === 'driveway' ? 55 : sample.family === 'sidewalk' ? 85 : 140,
          // A driveway edge is often surveyed only at its two PC/POC/PT keys.
          // Those two shots are the driveway — do not drop it for being > 70 ft.
          pairMaxGapFt: sample.family === 'driveway' ? 150 : undefined,
          repairShortFeatureRail: sample.family === 'driveway',
          allowSharpCorners: isCornerFeature,
          barriers: isRoadFamily ? spineBarriers : roadBarriers,
          buildingFootprints,
        },
      );
    }

    if (rails.length === 0) continue;

    // Resolve layer through CAD Manager if provided, keeping road paint and
    // road centerline standards intact.
    let layer = sample.defaultLayer;
    let lineType = sample.defaultLineType;
    if (
      options.resolveLayerForCode
      && sample.family !== 'road-paint-yellow'
      && sample.family !== 'road-paint-white'
      && sample.family !== 'road-centerline'
    ) {
      const resolved = options.resolveLayerForCode(sample.point.description ?? sample.baseCode)
        ?? options.resolveLayerForCode(sample.baseCode);
      if (resolved?.lineLayer && resolved.lineLayer !== '-') layer = resolved.lineLayer;
      if (resolved?.lineType && resolved.lineType !== '-') lineType = resolved.lineType;
    }

    for (const railPns of rails) {
      chainSeq += 1;
      rawChains.push({
        family: sample.family,
        code: sample.baseCode,
        chain: {
          polylineId: `f2f-${groupKey.replace(/[^a-z0-9_-]/gi, '-').toLowerCase()}-${chainSeq}`,
          layer,
          lineType,
          type: sample.surfaceType,
          pointNumbers: railPns,
        },
      });
    }
  }

  // Append the parallel parking-stall lines built from one-end marks.
  const stallDerivedPoints: SurveyPoint[] = [];
  if (stallLayout && stallLayout.chains.length > 0) {
    for (const sc of stallLayout.chains) {
      chainSeq += 1;
      rawChains.push({
        family: 'road-paint-white',
        code: 'WL',
        chain: {
          polylineId: `f2f-parking-stall-${chainSeq}`,
          layer: sc.layer,
          lineType: sc.lineType,
          pointNumbers: [sc.markPn, sc.endPn],
        },
      });
    }
    for (const dp of stallLayout.derivedPoints) {
      stallDerivedPoints.push(dp);
      pointByPn.set(dp.pointNumber, dp);
    }
  }

  if (rawChains.length === 0) {
    return {
      handled: false,
      reason: 'coded points did not form any continuous linear chains',
      lines: [],
      derivedPoints: [],
      summaries: [],
      requestedFamilies: [...requestedSet],
      totalMatchedPoints: selected.length,
      ignoredPointCount: points.length - selected.length,
      durationMs: Date.now() - startedAt,
    };
  }

  // Expand width-coded centerlines (e.g. "CL 12W") into left/right edge pairs.
  const widthExpanded = expandWidthCodedChains(
    rawChains.map(r => r.chain),
    pn => pointByPn.get(pn),
  );
  const derivedPoints: SurveyPoint[] = [
    ...stallDerivedPoints,
    ...widthExpanded.points.map(p => ({
      pointNumber: p.pointNumber,
      easting: p.easting,
      northing: p.northing,
      elevation: p.elevation ?? 0,
      description: p.description ?? 'OFFSET EDGE',
    })),
  ];
  for (const dp of derivedPoints) pointByPn.set(dp.pointNumber, dp);

  // Build ordered SurveyLine segments preserving our curve-safe rail ordering
  // (do NOT pass back through global PCA orderPointsAlongFeature!).
  const allLines: SurveyLine[] = [];
  const familyByPolyline = new Map<string, { family: PointFeatureFamily; code: string }>();
  for (const entry of rawChains) {
    if (entry.chain.polylineId) {
      familyByPolyline.set(entry.chain.polylineId, { family: entry.family, code: entry.code });
    }
  }

  for (const chain of widthExpanded.chains) {
    const pns = chain.pointNumbers ?? [];
    if (pns.length < 2) continue;
    const basePid = (chain.polylineId ?? '').replace(/-(?:left|right)$/, '');
    const meta = familyByPolyline.get(chain.polylineId ?? '') ?? familyByPolyline.get(basePid);
    let segCount = 0;

    // Width-expanded offset chains already have exact ordered left/right points;
    // curve-safe rails are already in exact station order.
    // Opt-in: PC / POC / PT spans become ONE native arc. Fit through the whole
    // span first (tangent shots included); if that fails, fit the surveyed
    // curve shots only and leave the tangent shots as straight legs. With the
    // setting off, every span stays chords through all shots.
    const curveSpans = options.fitCurves === true
      ? findCurveSpans(
          pns,
          pointNumber => curveKeyForDescription(pointByPn.get(String(pointNumber))?.description),
        )
      : new Map<number, CurveSpan>();
    const pointAt = (index: number): SurveyPoint | undefined => pointByPn.get(String(pns[index]));
    const pushChord = (fromIndex: number, toIndex: number): void => {
      const fromPtObj = pointAt(fromIndex);
      const toPtObj = pointAt(toIndex);
      if (!fromPtObj || !toPtObj) return;
      allLines.push({
        from: fromPtObj.pointNumber,
        to: toPtObj.pointNumber,
        fromPt: { x: fromPtObj.easting, y: fromPtObj.northing, z: fromPtObj.elevation ?? 0 },
        toPt: { x: toPtObj.easting, y: toPtObj.northing, z: toPtObj.elevation ?? 0 },
        layer: chain.layer,
        lineType: chain.lineType,
        type: chain.type,
        polylineId: chain.polylineId,
      });
      segCount += 1;
    };
    const pushArc = (startIndex: number, endIndex: number, arc: CircularArcFit): void => {
      const startPtObj = pointAt(startIndex);
      const endPtObj = pointAt(endIndex);
      if (!startPtObj || !endPtObj) return;
      const chordDistance = Math.hypot(
        endPtObj.easting - startPtObj.easting,
        endPtObj.northing - startPtObj.northing,
      );
      const chordBearing = formatBearing(arc.chordBearingRad);
      allLines.push({
        from: startPtObj.pointNumber,
        to: endPtObj.pointNumber,
        fromPt: { x: startPtObj.easting, y: startPtObj.northing, z: startPtObj.elevation ?? 0 },
        toPt: { x: endPtObj.easting, y: endPtObj.northing, z: endPtObj.elevation ?? 0 },
        layer: chain.layer,
        lineType: chain.lineType,
        type: chain.type,
        polylineId: chain.polylineId,
        isCurve: true,
        curveRadius: Number(arc.radius.toFixed(4)),
        arcLength: Number(arc.arcLength.toFixed(4)),
        curveDirection: arc.direction,
        chordBearing,
        tangentBearing: formatBearing(arc.tangentBearingRad),
        bearing: chordBearing,
        distance: chordDistance.toFixed(2),
        chordDistance: chordDistance.toFixed(2),
        circleCenter: { x: arc.center.easting, y: arc.center.northing, z: 0 },
      });
      segCount += 1;
    };

    const pointsInRange = (startIndex: number, endIndex: number): SurveyPoint[] =>
      pns
        .slice(startIndex, endIndex + 1)
        .map(pointNumber => pointByPn.get(String(pointNumber)))
        .filter((point): point is SurveyPoint => Boolean(point));

    let i = 0;
    while (i < pns.length - 1) {
      const span = curveSpans.get(i);
      // The surveyed curve keys decide the arc whenever there are at least
      // three of them; tangent shots on either side stay straight legs.
      const coreSpan = span ?? [...curveSpans.values()].find(candidate => candidate.coreStart === i);
      if (coreSpan && i === coreSpan.coreStart && coreSpan.coreEnd > coreSpan.coreStart + 1) {
        const coreFit = fitCircularArc(pointsInRange(coreSpan.coreStart, coreSpan.coreEnd));
        if (coreFit) {
          pushArc(coreSpan.coreStart, coreSpan.coreEnd, coreFit);
          i = coreSpan.coreEnd;
          continue;
        }
      }
      // A POC run with only one or two curve-key shots needs its neighbours to
      // make three points, so fall back to the whole span.
      if (span && span.end > i + 1) {
        const wholeFit = fitCircularArc(pointsInRange(span.start, span.end));
        if (wholeFit) {
          pushArc(span.start, span.end, wholeFit);
          i = span.end;
          continue;
        }
      }
      pushChord(i, i + 1);
      i += 1;
    }

    if (segCount > 0 && meta) {
      const stat = familyStats.get(meta.family) ?? {
        railCount: 0,
        segmentCount: 0,
        pointCount: 0,
        codes: new Set<string>(),
      };
      stat.railCount += 1;
      stat.segmentCount += segCount;
      stat.pointCount += pns.length;
      stat.codes.add(meta.code);
      familyStats.set(meta.family, stat);
    }
  }

  // Run post-draft anti-spaghetti & "draw nothing rather than a mess" quality gate
  // BEFORE styling double-yellow bands (so dual offset bands don't count as crossings).
  const audited = auditAndCleanDraftedLines(
    allLines,
    familyByPolyline,
    buildingFootprints,
    heldBackNotes,
  );
  let finalLines = audited.lines;

  // Recompute accurate familyStats from the surviving clean lines.
  familyStats.clear();
  const railIdsByFamily = new Map<PointFeatureFamily, Set<string>>();
  const pnsByFamily = new Map<PointFeatureFamily, Set<string>>();
  for (const line of finalLines) {
    const pid = line.polylineId ?? '';
    const basePid = pid.replace(/-(?:left|right)$/, '');
    const meta = familyByPolyline.get(pid) ?? familyByPolyline.get(basePid);
    if (!meta) continue;
    const stat = familyStats.get(meta.family) ?? {
      railCount: 0,
      segmentCount: 0,
      pointCount: 0,
      codes: new Set<string>(),
    };
    stat.segmentCount += 1;
    stat.codes.add(meta.code);
    familyStats.set(meta.family, stat);

    const railSet = railIdsByFamily.get(meta.family) ?? new Set<string>();
    if (pid) railSet.add(pid);
    railIdsByFamily.set(meta.family, railSet);

    const pnSet = pnsByFamily.get(meta.family) ?? new Set<string>();
    pnSet.add(line.from);
    pnSet.add(line.to);
    pnsByFamily.set(meta.family, pnSet);
  }
  for (const [fam, stat] of familyStats.entries()) {
    stat.railCount = Math.max(1, railIdsByFamily.get(fam)?.size ?? 0);
    stat.pointCount = pnsByFamily.get(fam)?.size ?? 0;
  }

  // Apply standard road paint double-yellow bands & centerline dashed styling.
  if (finalLines.some(l => l.layer === 'L-ROAD-PAINT-Y')) {
    const dyl = ensureDoubleYellowBands(finalLines);
    if (dyl.changed) finalLines = dyl.lines;
  }
  finalLines = applyRoadCenterlineStyles(finalLines);

  const summaries: PointFeatureFamilySummary[] = [...familyStats.entries()].map(
    ([family, stat]) => ({
      family,
      label: FAMILY_LABELS[family],
      railCount: stat.railCount,
      segmentCount: stat.segmentCount,
      pointCount: stat.pointCount,
      codes: [...stat.codes],
    }),
  );

  // Unused import guard for expandChainsToLines not needed directly since rails
  // preserve curve-safe ordering.
  void expandChainsToLines;

  const abortedAsMess = finalLines.length === 0 && audited.abortedFamilies.size > 0;

  return {
    handled: finalLines.length > 0 || abortedAsMess,
    abortedAsMess,
    heldBackNotes: heldBackNotes.length > 0 ? heldBackNotes : undefined,
    lines: finalLines,
    derivedPoints,
    summaries,
    requestedFamilies: [...requestedSet],
    totalMatchedPoints: selected.length,
    ignoredPointCount: Math.max(0, points.length - selected.length),
    durationMs: Date.now() - startedAt,
  };
}

/** Concise human-readable summary of a deterministic F2F draw for chat. */
export function formatPointDraftingReply(result: PointDraftingResult): string {
  const notesBlock =
    result.heldBackNotes && result.heldBackNotes.length > 0
      ? `\n\n**Quality guardrails:**\n${result.heldBackNotes.map(n => `- ${n}`).join('\n')}`
      : '';

  if (result.abortedAsMess && result.lines.length === 0) {
    return [
      `Held back drafting (**0 lines drawn**) because the matched survey shots would have produced tangled/crossing linework rather than clean features.`,
      notesBlock.trimStart(),
      '',
      `Tip: Try drafting one corridor or feature type at a time (e.g. \`draw roads\` vs \`draw driveways\`), or zoom into an area and use **Refine pass**.`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  const totalRails = result.summaries.reduce((sum, s) => sum + s.railCount, 0);
  const breakdown = result.summaries
    .map(
      s =>
        `- **${s.label}** (\`${s.codes.join(', ')}\`): ${s.railCount} polyline${s.railCount === 1 ? '' : 's'}, ${s.segmentCount} segment${s.segmentCount === 1 ? '' : 's'}`,
    )
    .join('\n');
  return [
    `Drafted **${result.lines.length} line segment${result.lines.length === 1 ? '' : 's'}** across **${totalRails} polyline${totalRails === 1 ? '' : 's'}** directly from your survey points in **${result.durationMs} ms** (deterministic Field-to-Finish — no LLM round-trip):`,
    '',
    breakdown,
    '',
    `Ignored **${result.ignoredPointCount.toLocaleString()}** unrelated point${result.ignoredPointCount === 1 ? '' : 's'} (other codes, embankments, control, or uncoded topo).${notesBlock}`,
  ].join('\n');
}
