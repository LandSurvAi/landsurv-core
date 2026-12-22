/**
 * calc — saved area take-offs ("Calc" objects).
 *
 * A Calc is a named collection of measured areas plus the metadata needed to
 * label, colour, total, and plot them. Areas come from the AREA command
 * (`AreaMeasurementItem`), so every Calc keeps the traced region's outer ring,
 * island holes, and source line ids.
 */

import type {
  CalcArea,
  CalcCategory,
  CalcObject,
  CanvasHatch,
  HatchBoundaryLoop,
} from '../types.ts';
import type { AreaMeasurementItem } from './areaCommand.ts';

export const SQFT_PER_ACRE = 43560;

export interface CalcCategoryMeta {
  id: CalcCategory;
  label: string;
  shortLabel: string;
  color: string;
  /** CAD hatch pattern used when the take-off is painted on the canvas. */
  hatchPattern: string;
}

export const CALC_CATEGORIES: readonly CalcCategoryMeta[] = [
  { id: 'impervious', label: 'Impervious area', shortLabel: 'Impervious', color: '#38bdf8', hatchPattern: 'ANSI31' },
  { id: 'pervious', label: 'Pervious area', shortLabel: 'Pervious', color: '#34d399', hatchPattern: 'GRASS' },
  { id: 'right-of-way', label: 'Right-of-way', shortLabel: 'ROW', color: '#fbbf24', hatchPattern: 'ANSI32' },
  { id: 'easement', label: 'Easement', shortLabel: 'Easement', color: '#a78bfa', hatchPattern: 'ANSI33' },
  { id: 'building', label: 'Building footprint', shortLabel: 'Building', color: '#fb7185', hatchPattern: 'BUILDING' },
  { id: 'other', label: 'Other area', shortLabel: 'Other', color: '#22d3ee', hatchPattern: 'ANSI37' },
];

/** CAD layer shared by every hatch generated from a Calc take-off. */
export const CALC_HATCH_LAYER = 'CALC-TAKEOFF';

/** Default hatch spacing multiplier for take-off hatches. */
export const CALC_HATCH_SCALE = 1;

/** Default hatch rotation (degrees) for take-off hatches. */
export const CALC_HATCH_ANGLE = 0;

/** Default hatch fill opacity for take-off hatches. */
export const CALC_HATCH_OPACITY = 0.38;

/** Common CAD patterns offered for a Calc's take-off hatch. */
export const CALC_HATCH_PATTERNS = [
  'ANSI31',
  'ANSI32',
  'ANSI33',
  'ANSI37',
  'GRASS',
  'BUILDING',
  'SOLID',
  'AR-CONC',
  'EARTH',
  'GRAVEL',
  'DOTS',
] as const;

function clampHatchScale(value: unknown): number {
  const scale = Number(value);
  if (!Number.isFinite(scale)) return CALC_HATCH_SCALE;
  return Math.min(20, Math.max(0.05, scale));
}

function clampHatchOpacity(value: unknown): number {
  const opacity = Number(value);
  if (!Number.isFinite(opacity)) return CALC_HATCH_OPACITY;
  return Math.min(1, Math.max(0.05, opacity));
}

/** Normalize a rotation to [0, 360) so saved styles stay predictable. */
function clampHatchAngle(value: unknown): number {
  const angle = Number(value);
  if (!Number.isFinite(angle)) return CALC_HATCH_ANGLE;
  return ((angle % 360) + 360) % 360;
}

function resolveHatchPattern(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

export function isCalcCategory(value: unknown): value is CalcCategory {
  return CALC_CATEGORIES.some(category => category.id === value);
}

export function calcCategoryMeta(category: CalcCategory | string | undefined): CalcCategoryMeta {
  return CALC_CATEGORIES.find(entry => entry.id === category) ?? CALC_CATEGORIES[ CALC_CATEGORIES.length - 1 ];
}

export function formatCalcNumber(value: number, maximumFractionDigits = 2): string {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits,
  });
}

export function formatCalcAcres(areaSqFt: number): string {
  const acres = areaSqFt / SQFT_PER_ACRE;
  if (!Number.isFinite(acres) || acres <= 0) return '0 ac';
  if (acres < 0.01) return '<0.01 ac';
  if (acres < 0.1) return `${acres.toFixed(3)} ac`;
  if (acres < 100) return `${acres.toFixed(2)} ac`;
  return `${formatCalcNumber(acres, 0)} ac`;
}

export function formatCalcArea(areaSqFt: number): string {
  return `${formatCalcNumber(areaSqFt, 0)} sq ft (${formatCalcAcres(areaSqFt)})`;
}

/**
 * Anchor point for an area's on-canvas value chip. Uses the polygon centroid so
 * the label sits inside irregular rings instead of near their bounding box.
 */
export function calcAreaLabelPoint(area: Pick<CalcArea, 'ring'>): { x: number; y: number } | null {
  const ring = area.ring ?? [];
  if (ring.length === 0) return null;

  let sumX = 0;
  let sumY = 0;
  for (const point of ring) {
    sumX += point.x;
    sumY += point.y;
  }
  const average = { x: sumX / ring.length, y: sumY / ring.length };
  if (ring.length < 3) return average;

  let twiceArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const current = ring[i];
    const next = ring[(i + 1) % ring.length];
    const cross = current.x * next.y - next.x * current.y;
    twiceArea += cross;
    cx += (current.x + next.x) * cross;
    cy += (current.y + next.y) * cross;
  }
  if (Math.abs(twiceArea) < 1e-9) return average;
  return { x: cx / (3 * twiceArea), y: cy / (3 * twiceArea) };
}

/** Convert one AREA command row into the persisted Calc area shape. */
export function calcAreaFromMeasurement(item: AreaMeasurementItem): CalcArea {
  const outer = item.region.outerLoop.vertices.map(vertex => ({ x: vertex.x, y: vertex.y }));
  const holes = item.region.holes
    .map(loop => loop.vertices.map(vertex => ({ x: vertex.x, y: vertex.y })))
    .filter(ring => ring.length >= 3);
  return {
    id: item.id || `calc-area-${item.label}`,
    label: item.label || 'Measured area',
    areaSqFt: item.areaSqFt,
    perimeterFt: item.perimeter,
    vertexCount: item.vertexCount,
    holeCount: item.holeCount,
    lineIds: [...new Set(item.region.boundingLineIds ?? [])],
    ring: outer,
    ...(holes.length > 0 ? { holes } : {}),
  };
}

function normalizeRing(raw: unknown): Array<{ x: number; y: number }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(point => {
      if (!point || typeof point !== 'object') return null;
      const value = point as { x?: unknown; y?: unknown };
      const x = Number(value.x);
      const y = Number(value.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      return { x, y };
    })
    .filter((point): point is { x: number; y: number } => Boolean(point));
}

/** Validate one area loaded from a project or from AREA before it is saved. */
export function normalizeCalcArea(raw: unknown): CalcArea | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<CalcArea>;
  const ring = normalizeRing(value.ring);
  const areaSqFt = Number(value.areaSqFt);
  if (ring.length < 3 || !Number.isFinite(areaSqFt) || areaSqFt <= 0) return null;
  const holes = Array.isArray(value.holes)
    ? value.holes.map(normalizeRing).filter(loop => loop.length >= 3)
    : [];
  return {
    id: typeof value.id === 'string' && value.id ? value.id : `calc-area-${ring.length}-${Math.round(areaSqFt)}`,
    label: typeof value.label === 'string' && value.label.trim() ? value.label : 'Measured area',
    areaSqFt,
    perimeterFt: Number.isFinite(Number(value.perimeterFt)) ? Number(value.perimeterFt) : 0,
    vertexCount: Number.isFinite(Number(value.vertexCount)) ? Math.max(0, Math.round(Number(value.vertexCount))) : ring.length,
    holeCount: Number.isFinite(Number(value.holeCount)) ? Math.max(0, Math.round(Number(value.holeCount))) : holes.length,
    lineIds: Array.isArray(value.lineIds) ? value.lineIds.filter((id): id is string => typeof id === 'string') : [],
    ring,
    ...(holes.length > 0 ? { holes } : {}),
  };
}

/** Build a fresh Calc object around already-normalized areas. */
export function createCalcObject(params: {
  id: string;
  name: string;
  category?: CalcCategory;
  color?: string;
  notes?: string;
  areas: CalcArea[];
  now?: string;
}): CalcObject {
  const category = params.category ?? 'other';
  const meta = calcCategoryMeta(category);
  const now = params.now ?? new Date().toISOString();
  return {
    id: params.id,
    name: params.name,
    category,
    color: params.color ?? meta.color,
    notes: params.notes ?? '',
    visible: true,
    hatchPattern: meta.hatchPattern,
    hatchScale: CALC_HATCH_SCALE,
    hatchAngle: CALC_HATCH_ANGLE,
    hatchOpacity: CALC_HATCH_OPACITY,
    areas: params.areas,
    createdAt: now,
    updatedAt: now,
  };
}

export interface CalcCategoryTotal {
  category: CalcCategory;
  label: string;
  color: string;
  calcs: number;
  areas: number;
  totalSqFt: number;
}

export interface CalcTotals {
  calcs: number;
  areas: number;
  totalSqFt: number;
  totalAcres: number;
  byCategory: CalcCategoryTotal[];
}

/** Aggregate the take-off across a list of Calc objects. */
export function calcTotals(calcs: readonly CalcObject[]): CalcTotals {
  let areas = 0;
  let totalSqFt = 0;
  const categories = new Map<CalcCategory, CalcCategoryTotal>();

  for (const calc of calcs) {
    const meta = calcCategoryMeta(calc.category);
    const entry = categories.get(calc.category) ?? {
      category: calc.category,
      label: meta.label,
      color: meta.color,
      calcs: 0,
      areas: 0,
      totalSqFt: 0,
    };
    entry.calcs += 1;
    entry.areas += calc.areas.length;
    for (const area of calc.areas) {
      const value = Number(area.areaSqFt);
      if (!Number.isFinite(value) || value <= 0) continue;
      areas += 1;
      totalSqFt += value;
      entry.totalSqFt += value;
    }
    categories.set(calc.category, entry);
  }

  return {
    calcs: calcs.length,
    areas,
    totalSqFt,
    totalAcres: totalSqFt / SQFT_PER_ACRE,
    byCategory: [...categories.values()].sort((a, b) => b.totalSqFt - a.totalSqFt),
  };
}

/**
 * Build one CAD hatch per Calc area. Hatch ids are deterministic and carry the
 * Calc/area ids, so the model-space hatch stays associated with its take-off
 * across edits, saves, and project reloads.
 */
export function buildCalcHatches(calcs: readonly CalcObject[]): CanvasHatch[] {
  const hatches: CanvasHatch[] = [];
  for (const calc of calcs) {
    const meta = calcCategoryMeta(calc.category);
    const patternName = resolveHatchPattern(calc.hatchPattern, meta.hatchPattern);
    const scale = clampHatchScale(calc.hatchScale ?? CALC_HATCH_SCALE);
    const angleDeg = clampHatchAngle(calc.hatchAngle ?? CALC_HATCH_ANGLE);
    const opacity = clampHatchOpacity(calc.hatchOpacity ?? CALC_HATCH_OPACITY);
    for (const area of calc.areas) {
      if (!area.ring || area.ring.length < 3) continue;
      const loops: HatchBoundaryLoop[] = [{
        vertices: area.ring.map(point => ({ x: point.x, y: point.y })),
        ...(area.lineIds.length > 0 ? { sourceLineIds: [...area.lineIds] } : {}),
      }];
      for (const hole of area.holes ?? []) {
        if (hole.length < 3) continue;
        loops.push({ vertices: hole.map(point => ({ x: point.x, y: point.y })), isHole: true });
      }
      hatches.push({
        id: `calc-hatch-${calc.id}-${area.id}`,
        name: `${calc.name} — ${area.label}`,
        patternName,
        loops,
        scale,
        angleDeg,
        color: calc.color || meta.color,
        opacity,
        layer: CALC_HATCH_LAYER,
        ...(area.lineIds.length > 0 ? { associativeLineIds: [...area.lineIds] } : {}),
        areaSqFt: area.areaSqFt,
        hidden: !calc.visible,
        calcId: calc.id,
        calcAreaId: area.id,
        sourceMode: 'calc',
        createdAt: calc.createdAt,
      });
    }
  }
  return hatches;
}

export interface CalcHatchStylePatch {
  hatchPattern?: string;
  hatchScale?: number;
  hatchAngle?: number;
  hatchOpacity?: number;
  color?: string;
}

/**
 * Translate a single-hatch style edit into a Calc-wide style patch. Geometry,
 * layer, and association fields are deliberately ignored: a Calc hatch is a
 * projection of its take-off, so only paint properties can be overridden.
 */
export function calcHatchStylePatch(
  patch: Partial<CanvasHatch>,
  calc: CalcObject,
): CalcHatchStylePatch | null {
  const next: CalcHatchStylePatch = {};
  if (patch.patternName !== undefined) next.hatchPattern = patch.patternName;
  if (patch.scale !== undefined) next.hatchScale = patch.scale;
  if (patch.angleDeg !== undefined) next.hatchAngle = patch.angleDeg;
  if (patch.opacity !== undefined) next.hatchOpacity = patch.opacity;
  if ('color' in patch) {
    next.color = patch.color ?? calcCategoryMeta(calc.category).color;
  }
  return Object.keys(next).length > 0 ? next : null;
}

export interface CalcTimelineDocument {
  features: ReadonlyArray<{ id: string; calcId?: string; suppressed?: boolean }>;
  cursorFeatureId?: string;
}

/**
 * Calcs are saved in their own store, outside the canvas snapshots the timeline
 * replays. When the cursor sits before a Calc's step, or that step is
 * suppressed, the take-off must not paint its rings, chips, or hatch either.
 * Calcs with no timeline step (timeline disabled, or a hydrated older project)
 * are left exactly as the user left them.
 */
export function calcsVisibleAtTimelineCursor(
  calcs: readonly CalcObject[],
  timeline: CalcTimelineDocument | null | undefined,
): CalcObject[] {
  if (!timeline || timeline.features.length === 0) return calcs as CalcObject[];
  const found = timeline.features.findIndex(feature => feature.id === timeline.cursorFeatureId);
  const cursorIndex = found >= 0 ? found : 0;

  const tracked = new Set<string>();
  const inHistory = new Set<string>();
  timeline.features.forEach((feature, index) => {
    if (!feature.calcId) return;
    tracked.add(feature.calcId);
    if (index <= cursorIndex && !feature.suppressed) inHistory.add(feature.calcId);
  });
  if (tracked.size === 0) return calcs as CalcObject[];

  let changed = false;
  const next = calcs.map(calc => {
    if (!tracked.has(calc.id)) return calc;
    const visible = calc.visible && inHistory.has(calc.id);
    if (visible === calc.visible) return calc;
    changed = true;
    return { ...calc, visible };
  });
  return changed ? next : (calcs as CalcObject[]);
}

/**
 * Merge generated Calc hatches into the live hatch list. Manual hatches are
 * preserved, stale Calc hatches are dropped, and unchanged output keeps the
 * existing array so the canvas does not repaint or record undo history.
 */
export function reconcileCalcHatches(
  existing: readonly CanvasHatch[],
  generated: readonly CanvasHatch[],
): CanvasHatch[] {
  const pending = new Map(generated.map(hatch => [hatch.id, hatch]));
  const next: CanvasHatch[] = [];
  let changed = false;

  for (const hatch of existing) {
    if (!hatch.calcId) {
      next.push(hatch);
      continue;
    }
    const replacement = pending.get(hatch.id);
    if (!replacement) {
      changed = true;
      continue;
    }
    pending.delete(hatch.id);
    if (JSON.stringify(replacement) !== JSON.stringify(hatch)) changed = true;
    next.push(replacement);
  }

  for (const hatch of pending.values()) {
    changed = true;
    next.push(hatch);
  }

  return changed ? next : (existing as CanvasHatch[]);
}

export const CALC_CSV_HEADER =
  'Calc,Category,Area,Area label,Sq ft,Acres,Perimeter ft,Vertices,Holes,Notes';

function formatCsvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export interface CalcCsvOptions {
  /** Append per-Calc subtotal rows and a grand total. Defaults to true. */
  includeTotals?: boolean;
}

function formatCsvAcres(areaSqFt: number): string {
  return (areaSqFt / SQFT_PER_ACRE).toFixed(4);
}

/**
 * One CSV row per measured area, ready for spreadsheets and estimating tools.
 * Multi-area Calcs get a subtotal row and multi-Calc exports get a grand total,
 * so an imported sheet carries the take-off arithmetic with its line items.
 */
export function buildCalcCsv(calcs: readonly CalcObject[], options: CalcCsvOptions = {}): string {
  if (calcs.length === 0) return '';
  const includeTotals = options.includeTotals !== false;
  const lines = [CALC_CSV_HEADER];
  for (const calc of calcs) {
    const meta = calcCategoryMeta(calc.category);
    calc.areas.forEach((area, index) => {
      lines.push([
        calc.name,
        meta.label,
        index + 1,
        area.label,
        area.areaSqFt,
        formatCsvAcres(area.areaSqFt),
        area.perimeterFt,
        area.vertexCount,
        area.holeCount,
        calc.notes ?? '',
      ].map(formatCsvCell).join(','));
    });
    if (includeTotals && calc.areas.length > 1) {
      const subtotal = calcTotals([calc]).totalSqFt;
      lines.push([
        calc.name,
        meta.label,
        calc.areas.length,
        'Subtotal',
        subtotal,
        formatCsvAcres(subtotal),
        '',
        '',
        '',
        '',
      ].map(formatCsvCell).join(','));
    }
  }
  if (includeTotals && calcs.length > 1) {
    const totals = calcTotals(calcs);
    lines.push([
      'TOTAL',
      '',
      totals.areas,
      'Grand total',
      totals.totalSqFt,
      formatCsvAcres(totals.totalSqFt),
      '',
      '',
      '',
      '',
    ].map(formatCsvCell).join(','));
  }
  return lines.join('\r\n');
}

/**
 * Paper-space table text for Sheet View. The sheet's notes block wraps long
 * lines automatically, so each row is kept to one readable quantity line.
 */
export function buildCalcSheetNotes(calcs: readonly CalcObject[]): string {
  const totals = calcTotals(calcs);
  if (totals.calcs === 0) return '';

  const lines: string[] = [];
  lines.push(
    `${totals.calcs} CALC${totals.calcs === 1 ? '' : 'S'} · ` +
    `${totals.areas} AREA${totals.areas === 1 ? '' : 'S'} · ` +
    `${formatCalcNumber(totals.totalSqFt, 0)} SQ FT · ${formatCalcAcres(totals.totalSqFt)}`,
  );

  for (const calc of calcs) {
    const meta = calcCategoryMeta(calc.category);
    const calcTotal = calcTotals([calc]);
    const share = totals.totalSqFt > 0 ? (calcTotal.totalSqFt / totals.totalSqFt) * 100 : 0;
    lines.push('');
    lines.push(`${calc.name.toUpperCase()} — ${meta.label.toUpperCase()}`);
    lines.push(
      `${calcTotal.areas} AREA${calcTotal.areas === 1 ? '' : 'S'} · ` +
      `${formatCalcNumber(calcTotal.totalSqFt, 0)} SQ FT · ${formatCalcAcres(calcTotal.totalSqFt)} · ` +
      `${share.toFixed(1)}% OF TAKE-OFF`,
    );
    const notes = calc.notes?.trim();
    if (notes) lines.push(notes);
    calc.areas.forEach((area, index) => {
      lines.push(
        `${index + 1}. ${area.label} — ${formatCalcNumber(area.areaSqFt, 0)} SQ FT ` +
        `(${formatCalcAcres(area.areaSqFt)})`,
      );
    });
  }

  lines.push('');
  lines.push('AREAS COMPUTED FROM THE PROJECT DRAWING · LAND SURV.AI CALC');
  return lines.join('\n').trim();
}

/** Normalize a Calc object loaded from a saved project. */
export function normalizeCalcObject(raw: unknown, fallbackSequence = 1): CalcObject | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<CalcObject>;
  const category = isCalcCategory(value.category) ? value.category : 'other';
  const meta = calcCategoryMeta(category);
  const areas = Array.isArray(value.areas)
    ? value.areas.map(normalizeCalcArea).filter((area): area is CalcArea => Boolean(area))
    : [];
  // A Calc is a collection of measured areas; an empty shell carries no data.
  if (areas.length === 0) return null;
  const now = new Date().toISOString();
  const id = typeof value.id === 'string' && value.id ? value.id : `calc-${fallbackSequence}`;
  return {
    id,
    name: typeof value.name === 'string' && value.name.trim() ? value.name : `Calc ${fallbackSequence}`,
    category,
    color: typeof value.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(value.color) ? value.color : meta.color,
    notes: typeof value.notes === 'string' ? value.notes : '',
    visible: value.visible !== false,
    hatchPattern: resolveHatchPattern(value.hatchPattern, meta.hatchPattern),
    hatchScale: clampHatchScale(value.hatchScale ?? CALC_HATCH_SCALE),
    hatchAngle: clampHatchAngle(value.hatchAngle ?? CALC_HATCH_ANGLE),
    hatchOpacity: clampHatchOpacity(value.hatchOpacity ?? CALC_HATCH_OPACITY),
    areas,
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : now,
  };
}
