// Markup Pen geometry and summary helpers.
//
// Ink is stored in world coordinates so it stays glued to the plan through pan,
// zoom and resize. These helpers are pure so the store, the canvas overlay and
// the prompt builder can share one definition of bounds, length and direction.

import type {
  AgentType,
  MarkupAttachment,
  MarkupBounds,
  MarkupCompassDirection,
  MarkupInkKind,
  MarkupInkSemantic,
  MarkupPenSessionState,
  MarkupStroke,
  MarkupStrokeSummary,
  MarkupSubmission,
  MarkupSubmitTarget,
  MarkupSummary,
  MarkupViewContext,
  MarkupWorldPoint,
} from '../types.ts';

export const MARKUP_MAX_STROKES = 40;
export const MARKUP_MAX_POINTS = 20_000;
export const MARKUP_MAX_POINTS_PER_STROKE = 2_000;
export const MARKUP_POINT_EPSILON_WORLD = 1e-9;

export const MARKUP_SEMANTICS: Record<MarkupInkSemantic, {
  label: string;
  color: string;
  meaning: string;
}> = {
  change: { label: 'Change', color: '#F43F5E', meaning: 'remove or change existing work' },
  add: { label: 'Add', color: '#38BDF8', meaning: 'add new work or move it to this location' },
  verify: { label: 'Verify', color: '#FBBF24', meaning: 'check this against the design or the field' },
};

export const MARKUP_AGENT_SCOPE: AgentType[] = [
  'CIVIL_DRAFTER',
  'ROADING_AGENT',
  'STORMWATER_AGENT',
  'DEED_READER',
  'POINT_EDITOR',
  'CONTOURING_AGENT',
] as AgentType[];

export const MARKUP_TARGET_LABELS: Record<MarkupSubmitTarget, string> = {
  chat: 'Chat',
  refine: 'Refine pass',
  redraft: 'AI Redraft',
};

const EMPTY_KIND_COUNTS: Record<MarkupInkKind, number> = { freehand: 0, line: 0, arrow: 0 };
const EMPTY_SEMANTIC_COUNTS: Record<MarkupInkSemantic, number> = { change: 0, add: 0, verify: 0 };

export function isMarkupAgent(agent: AgentType | null | undefined): boolean {
  return Boolean(agent && MARKUP_AGENT_SCOPE.includes(agent));
}

export function createMarkupStrokeId(): string {
  return `ink-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function markupSemanticColor(semantic: MarkupInkSemantic): string {
  return MARKUP_SEMANTICS[semantic]?.color ?? MARKUP_SEMANTICS.change.color;
}

export function markupBoundsFromPoints(points: MarkupWorldPoint[]): MarkupBounds {
  if (points.length === 0) return { minE: 0, minN: 0, maxE: 0, maxN: 0 };
  let minE = Infinity;
  let minN = Infinity;
  let maxE = -Infinity;
  let maxN = -Infinity;
  for (const point of points) {
    if (!Number.isFinite(point.easting) || !Number.isFinite(point.northing)) continue;
    if (point.easting < minE) minE = point.easting;
    if (point.easting > maxE) maxE = point.easting;
    if (point.northing < minN) minN = point.northing;
    if (point.northing > maxN) maxN = point.northing;
  }
  if (!Number.isFinite(minE)) return { minE: 0, minN: 0, maxE: 0, maxN: 0 };
  return { minE, minN, maxE, maxN };
}

export function unionMarkupBounds(bounds: MarkupBounds[]): MarkupBounds {
  if (bounds.length === 0) return { minE: 0, minN: 0, maxE: 0, maxN: 0 };
  return bounds.reduce((acc, next) => ({
    minE: Math.min(acc.minE, next.minE),
    minN: Math.min(acc.minN, next.minN),
    maxE: Math.max(acc.maxE, next.maxE),
    maxN: Math.max(acc.maxN, next.maxN),
  }), bounds[0]);
}

export function markupPolylineLength(points: MarkupWorldPoint[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const dx = points[index].easting - points[index - 1].easting;
    const dy = points[index].northing - points[index - 1].northing;
    total += Math.hypot(dx, dy);
  }
  return total;
}

function perpendicularDistance(point: MarkupWorldPoint, start: MarkupWorldPoint, end: MarkupWorldPoint): number {
  const dx = end.easting - start.easting;
  const dy = end.northing - start.northing;
  if (dx === 0 && dy === 0) {
    return Math.hypot(point.easting - start.easting, point.northing - start.northing);
  }
  const t = ((point.easting - start.easting) * dx + (point.northing - start.northing) * dy) / (dx * dx + dy * dy);
  const clamped = Math.max(0, Math.min(1, t));
  const projE = start.easting + clamped * dx;
  const projN = start.northing + clamped * dy;
  return Math.hypot(point.easting - projE, point.northing - projN);
}

/**
 * Ramer–Douglas–Peucker simplification in world units. The caller converts the
 * screen tolerance to world units at the current zoom.
 */
export function simplifyMarkupPoints(points: MarkupWorldPoint[], tolerance: number): MarkupWorldPoint[] {
  if (points.length <= 2) return points.slice();
  if (!Number.isFinite(tolerance) || tolerance <= 0) return points.slice();

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];

  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let maxDistance = -1;
    let index = -1;
    for (let cursor = first + 1; cursor < last; cursor += 1) {
      const distance = perpendicularDistance(points[cursor], points[first], points[last]);
      if (distance > maxDistance) {
        maxDistance = distance;
        index = cursor;
      }
    }
    if (maxDistance > tolerance && index > -1) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }

  const result: MarkupWorldPoint[] = [];
  for (let index = 0; index < points.length; index += 1) {
    if (keep[index]) result.push(points[index]);
  }
  return result.length >= 2 ? result : [points[0], points[points.length - 1]];
}

export function markupStrokeDirection(points: MarkupWorldPoint[]): MarkupCompassDirection {
  if (points.length < 2) return '-';
  const start = points[0];
  const end = points[points.length - 1];
  const dx = end.easting - start.easting;
  const dy = end.northing - start.northing;
  if (Math.abs(dx) < MARKUP_POINT_EPSILON_WORLD && Math.abs(dy) < MARKUP_POINT_EPSILON_WORLD) return '-';
  const degrees = (Math.atan2(dy, dx) * 180) / Math.PI;
  const normalized = (degrees + 360) % 360;
  const compass: MarkupCompassDirection[] = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE'];
  return compass[Math.round(normalized / 45) % 8];
}

export function isClosedMarkupStroke(points: MarkupWorldPoint[], length = markupPolylineLength(points)): boolean {
  if (points.length < 3 || length <= MARKUP_POINT_EPSILON_WORLD) return false;
  const first = points[0];
  const last = points[points.length - 1];
  return Math.hypot(last.easting - first.easting, last.northing - first.northing) <= Math.max(length * 0.03, MARKUP_POINT_EPSILON_WORLD);
}

export function buildMarkupStrokeSummary(stroke: MarkupStroke): MarkupStrokeSummary {
  return {
    id: stroke.id,
    kind: stroke.kind,
    semantic: stroke.semantic,
    bounds: {
      minE: round(stroke.bounds.minE),
      minN: round(stroke.bounds.minN),
      maxE: round(stroke.bounds.maxE),
      maxN: round(stroke.bounds.maxN),
    },
    length: round(stroke.length),
    direction: markupStrokeDirection(stroke.points),
    closed: isClosedMarkupStroke(stroke.points, stroke.length),
  };
}

export function buildMarkupSummary(
  strokes: MarkupStroke[],
  view: MarkupViewContext,
  units?: string,
): MarkupSummary {
  const byKind = { ...EMPTY_KIND_COUNTS };
  const bySemantic = { ...EMPTY_SEMANTIC_COUNTS };
  let pointTotal = 0;
  let weightedE = 0;
  let weightedN = 0;
  let longest: MarkupStroke | null = null;

  for (const stroke of strokes) {
    byKind[stroke.kind] += 1;
    bySemantic[stroke.semantic] += 1;
    pointTotal += stroke.points.length;
    for (const point of stroke.points) {
      weightedE += point.easting;
      weightedN += point.northing;
    }
    if (!longest || stroke.length > longest.length) longest = stroke;
  }

  const bounds = unionMarkupBounds(strokes.map(stroke => stroke.bounds));
  const centroid = pointTotal > 0
    ? { easting: weightedE / pointTotal, northing: weightedN / pointTotal }
    : { easting: (bounds.minE + bounds.maxE) / 2, northing: (bounds.minN + bounds.maxN) / 2 };

  const summaries = strokes.slice(0, MARKUP_MAX_STROKES).map(buildMarkupStrokeSummary);
  const dominantDirection = summaries.length > 0
    ? summaries.reduce((best, next) => (next.length > best.length ? next : best), summaries[0]).direction
    : '-';

  return {
    strokeCount: strokes.length,
    byKind,
    bySemantic,
    bounds: {
      minE: round(bounds.minE),
      minN: round(bounds.minN),
      maxE: round(bounds.maxE),
      maxN: round(bounds.maxN),
    },
    centroid: { easting: round(centroid.easting), northing: round(centroid.northing) },
    extent: { east: round(bounds.maxE - bounds.minE), north: round(bounds.maxN - bounds.minN) },
    dominantDirection,
    strokes: summaries,
    view: {
      ...view,
      worldBounds: {
        minE: round(view.worldBounds.minE),
        minN: round(view.worldBounds.minN),
        maxE: round(view.worldBounds.maxE),
        maxN: round(view.worldBounds.maxN),
      },
    },
    units,
  };
}

export function buildMarkupPromptText(submission: MarkupSubmission): string {
  const target = MARKUP_TARGET_LABELS[submission.target] ?? 'Chat';
  const note = submission.note.trim() || 'Apply the marked-up change.';
  const summary = JSON.stringify({ markupVersion: 1, target, ...submission.summary });
  return [
    'USER MARKUP — the user sketched directly on the plan to explain this request.',
    'The ink is NOT drafted geometry. Never keep, re-create, or export the ink itself.',
    'Ink colour is intent: red (#F43F5E) = change/remove, blue (#38BDF8) = add/move,',
    'amber (#FBBF24) = verify/ask.',
    '',
    'Image 1 is the full viewport at drawing time. Image 2 is a 2x detail crop of the ink.',
    'Use them to locate the mark; use the canvas entities and the user note for the change.',
    '',
    'MARKUP SUMMARY (world coordinates, project units):',
    summary,
    '',
    `USER NOTE: "${note}"`,
    '',
    'Required response behavior:',
    '1. State what you believe each mark refers to (entity type + label/number, or "new geometry").',
    '2. If a mark is ambiguous, ask ONE targeted question and do not guess silently.',
    '3. Ink over empty space means proposed new geometry, not an error.',
    '4. Never claim the drawing is changed until the canvas confirms the edit.',
    '5. Treat the ink as a scratch annotation after it has served its purpose.',
  ].join('\n');
}

export function formatMarkupCoordinate(value: number): string {
  return Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '0';
}

export function formatMarkupTimelineLabel(submission: MarkupSubmission): string {
  const count = submission.strokes.length;
  const target = MARKUP_TARGET_LABELS[submission.target] ?? 'Chat';
  return `Markup — ${count} stroke${count === 1 ? '' : 's'} → ${target}`;
}

export function formatMarkupTimelineDetail(submission: MarkupSubmission): string {
  const { bySemantic, bounds } = submission.summary;
  const coord = `E ${formatMarkupCoordinate(bounds.minE)}–${formatMarkupCoordinate(bounds.maxE)} / N ${formatMarkupCoordinate(bounds.minN)}–${formatMarkupCoordinate(bounds.maxN)}`;
  return `${bySemantic.change} change · ${bySemantic.add} add · ${bySemantic.verify} verify · ${coord}`.slice(0, 160);
}

export function buildMarkupAttachmentSummaryText(submission: MarkupSubmission): string {
  const { bySemantic } = submission.summary;
  const parts = [
    bySemantic.change > 0 ? `${bySemantic.change} change` : '',
    bySemantic.add > 0 ? `${bySemantic.add} add` : '',
    bySemantic.verify > 0 ? `${bySemantic.verify} verify` : '',
  ].filter(Boolean);
  return parts.join(' · ') || 'Markup';
}

function round(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Builds the only image persisted with a markup turn: a <=320 px JPEG thumbnail.
 * The full viewport and crop stay in the model payload and are never saved.
 */
export async function buildMarkupAttachment(
  submission: MarkupSubmission,
  thumbnailSource?: string,
): Promise<MarkupAttachment> {
  const thumbnailDataUrl = await createMarkupThumbnail(thumbnailSource ?? submission.snapshot.cropDataUrl);
  return {
    id: submission.id,
    strokeCount: submission.strokes.length,
    bySemantic: submission.summary.bySemantic,
    byKind: submission.summary.byKind,
    bounds: submission.summary.bounds,
    target: submission.target,
    agent: submission.agent,
    thumbnailDataUrl,
    createdAt: submission.createdAt,
  };
}

function createMarkupThumbnail(dataUrl: string): Promise<string> {
  if (!dataUrl || typeof document === 'undefined') return Promise.resolve('');
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => {
      try {
        const width = image.naturalWidth || image.width;
        const height = image.naturalHeight || image.height;
        if (!width || !height) {
          resolve('');
          return;
        }
        const scale = Math.min(1, 320 / Math.max(width, height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        ctx.fillStyle = '#0d1117';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      } catch {
        resolve('');
      }
    };
    image.onerror = () => resolve('');
    image.src = dataUrl;
  });
}

/** Drops malformed persisted strokes and enforces the session caps. */
export function sanitizeMarkupPenState(raw: unknown): MarkupPenSessionState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Partial<MarkupPenSessionState>;
  const strokes: MarkupStroke[] = [];
  let totalPoints = 0;

  for (const entry of Array.isArray(candidate.strokes) ? candidate.strokes : []) {
    if (!entry || typeof entry !== 'object') continue;
    const stroke = entry as Partial<MarkupStroke>;
    if (stroke.kind !== 'freehand' && stroke.kind !== 'line' && stroke.kind !== 'arrow') continue;
    if (stroke.semantic !== 'change' && stroke.semantic !== 'add' && stroke.semantic !== 'verify') continue;
    const points: MarkupWorldPoint[] = [];
    for (const point of Array.isArray(stroke.points) ? stroke.points : []) {
      if (!point || typeof point !== 'object') continue;
      const { easting, northing } = point as MarkupWorldPoint;
      if (!Number.isFinite(easting) || !Number.isFinite(northing)) continue;
      points.push({ easting: Number(easting), northing: Number(northing) });
    }
    if (points.length < 1) continue;
    if (totalPoints + points.length > MARKUP_MAX_POINTS) break;
    totalPoints += points.length;
    const widthWorld = Number(stroke.widthWorld);
    strokes.push({
      id: typeof stroke.id === 'string' && stroke.id ? stroke.id : createMarkupStrokeId(),
      kind: stroke.kind,
      semantic: stroke.semantic,
      color: typeof stroke.color === 'string' && stroke.color ? stroke.color : markupSemanticColor(stroke.semantic),
      widthWorld: Number.isFinite(widthWorld) && widthWorld > 0 ? widthWorld : 1,
      points,
      bounds: markupBoundsFromPoints(points),
      length: markupPolylineLength(points),
      createdAt: Number.isFinite(stroke.createdAt) ? Number(stroke.createdAt) : Date.now(),
    });
    if (strokes.length >= MARKUP_MAX_STROKES) break;
  }

  const tool: MarkupPenSessionState['tool'] =
    candidate.tool === 'line' || candidate.tool === 'arrow' || candidate.tool === 'eraser' || candidate.tool === 'pen'
      ? candidate.tool
      : 'pen';
  const semantic: MarkupInkSemantic =
    candidate.semantic === 'add' || candidate.semantic === 'verify' || candidate.semantic === 'change'
      ? candidate.semantic
      : 'change';

  const lastTargetByAgent: Partial<Record<AgentType, MarkupSubmitTarget>> = {};
  if (candidate.lastTargetByAgent && typeof candidate.lastTargetByAgent === 'object') {
    for (const [agent, target] of Object.entries(candidate.lastTargetByAgent)) {
      if (target === 'chat' || target === 'refine' || target === 'redraft') {
        lastTargetByAgent[agent as AgentType] = target;
      }
    }
  }

  return {
    strokes,
    tool,
    semantic,
    armed: false,
    ...(Object.keys(lastTargetByAgent).length > 0 ? { lastTargetByAgent } : {}),
  };
}
