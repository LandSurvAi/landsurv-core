// Markup Pen — ephemeral ink state.
//
// Ink lives here, never in the drawing state. The store is a passive holder:
// DrawingCanvas converts pointer input to world coordinates and calls in; the
// tray and Quick Thought read the snapshot through useSyncExternalStore.

import type {
  AgentType,
  MarkupAttachment,
  MarkupInkKind,
  MarkupInkSemantic,
  MarkupPenSessionState,
  MarkupStroke,
  MarkupSubmission,
  MarkupSubmitTarget,
  MarkupTool,
  MarkupWorldPoint,
} from '../types.ts';
import {
  MARKUP_MAX_POINTS,
  MARKUP_MAX_STROKES,
  MARKUP_POINT_EPSILON_WORLD,
  MARKUP_SEMANTICS,
  buildMarkupStrokeSummary,
  createMarkupStrokeId,
  markupBoundsFromPoints,
  markupPolylineLength,
  markupSemanticColor,
} from '../utils/markupPen.ts';

export interface MarkupPenSnapshot {
  /** The docked tool strip above the command bar is expanded. */
  dockOpen: boolean;
  armed: boolean;
  tool: MarkupTool;
  semantic: MarkupInkSemantic;
  strokes: MarkupStroke[];
  /** Live stroke being drawn, in world coordinates. */
  draftPoints: MarkupWorldPoint[];
  draftKind: MarkupInkKind | null;
  /** Draft explainer mirrored from the Quick Thought input. */
  note: string;
  isSubmitting: boolean;
  lastError: string | null;
  /** True when a failed submission is still available to retry. */
  hasRetry: boolean;
  /** Timestamp of the last successful settlement; lets the UI clear its draft. */
  settledAt: number;
}

type UndoEntry =
  | { type: 'add'; strokeId: string }
  | { type: 'erase'; stroke: MarkupStroke; index: number }
  | { type: 'clear'; strokes: MarkupStroke[] };

const MAX_UNDO = 50;
const TARGET_STORAGE_PREFIX = 'landsurv.markupPen.target.';

let snapshot: MarkupPenSnapshot = {
  dockOpen: false,
  armed: false,
  tool: 'pen',
  semantic: 'change',
  strokes: [],
  draftPoints: [],
  draftKind: null,
  note: '',
  isSubmitting: false,
  lastError: null,
  hasRetry: false,
  settledAt: 0,
};

let undoStack: UndoEntry[] = [];
let pendingSubmission: MarkupSubmission | null = null;
let pendingAttachment: MarkupAttachment | null = null;
let lastSubmission: MarkupSubmission | null = null;
let submissionTimer: ReturnType<typeof setTimeout> | null = null;

function clearSubmissionTimer(): void {
  if (submissionTimer !== null) {
    clearTimeout(submissionTimer);
    submissionTimer = null;
  }
}
let lastTargetByAgent: Partial<Record<AgentType, MarkupSubmitTarget>> = {};
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function replace(patch: Partial<MarkupPenSnapshot>): void {
  let changed = false;
  for (const key of Object.keys(patch) as Array<keyof MarkupPenSnapshot>) {
    if (patch[key] !== snapshot[key]) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  snapshot = { ...snapshot, ...patch };
  emit();
}

function pushUndo(entry: UndoEntry): void {
  undoStack.push(entry);
  if (undoStack.length > MAX_UNDO) undoStack = undoStack.slice(undoStack.length - MAX_UNDO);
}

function totalPoints(strokes: MarkupStroke[]): number {
  return strokes.reduce((total, stroke) => total + stroke.points.length, 0);
}

function defaultTargetForAgent(agent: AgentType): MarkupSubmitTarget {
  const remembered = lastTargetByAgent[agent];
  if (remembered === 'chat' || remembered === 'refine' || remembered === 'redraft') return remembered;
  if (typeof localStorage !== 'undefined') {
    try {
      const stored = localStorage.getItem(`${TARGET_STORAGE_PREFIX}${agent}`);
      if (stored === 'chat' || stored === 'refine' || stored === 'redraft') return stored;
    } catch {
      // Ignore storage failures (private mode / quota).
    }
  }
  return 'chat';
}

export const markupPenStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot(): MarkupPenSnapshot {
    return snapshot;
  },
  isArmed(): boolean {
    return snapshot.armed;
  },

  /** Expand the docked tool strip. */
  openDock(): void {
    if (snapshot.dockOpen) return;
    replace({ dockOpen: true });
  },
  /** Retract the tools and stop drawing; any ink already on the plan stays. */
  closeDock(): void {
    if (!snapshot.dockOpen && !snapshot.armed) return;
    replace({ dockOpen: false, armed: false, draftPoints: [], draftKind: null });
  },
  toggleDock(): void {
    if (snapshot.dockOpen) {
      replace({ dockOpen: false, armed: false, draftPoints: [], draftKind: null });
      return;
    }
    replace({ dockOpen: true });
  },

  arm(): void {
    if (snapshot.isSubmitting) return;
    if (snapshot.armed && snapshot.dockOpen) return;
    replace({ dockOpen: true, armed: true, lastError: null });
  },
  disarm(): void {
    if (!snapshot.armed) return;
    replace({ armed: false, draftPoints: [], draftKind: null });
  },

  setTool(tool: MarkupTool): void {
    if (snapshot.tool === tool) return;
    replace({ tool, draftPoints: [], draftKind: null });
  },
  setSemantic(semantic: MarkupInkSemantic): void {
    if (snapshot.semantic === semantic) return;
    replace({ semantic });
    if (snapshot.tool === 'eraser') replace({ tool: 'pen' });
  },

  setNote(note: string): void {
    if (snapshot.note === note) return;
    replace({ note });
  },

  beginDraft(kind: MarkupInkKind, point: MarkupWorldPoint): void {
    if (snapshot.isSubmitting || !snapshot.armed) return;
    if (!Number.isFinite(point.easting) || !Number.isFinite(point.northing)) return;
    replace({ draftKind: kind, draftPoints: [point], lastError: null });
  },
  /** Straight line / arrow: the second point follows the pointer. */
  updateDraftEndpoint(point: MarkupWorldPoint): void {
    if (snapshot.isSubmitting || !snapshot.armed || !snapshot.draftKind) return;
    if (!Number.isFinite(point.easting) || !Number.isFinite(point.northing)) return;
    const first = snapshot.draftPoints[0];
    if (!first) return;
    replace({ draftPoints: [first, point] });
  },
  appendDraftPoint(point: MarkupWorldPoint, minDistanceWorld = 0): void {
    if (snapshot.isSubmitting || !snapshot.armed || !snapshot.draftKind) return;
    if (!Number.isFinite(point.easting) || !Number.isFinite(point.northing)) return;
    const points = snapshot.draftPoints;
    const last = points[points.length - 1];
    if (last) {
      const distance = Math.hypot(point.easting - last.easting, point.northing - last.northing);
      if (distance < Math.max(0, minDistanceWorld)) return;
    }
    if (points.length >= 2000) return;
    replace({ draftPoints: [...points, point] });
  },
  cancelDraft(): void {
    if (snapshot.draftPoints.length === 0 && !snapshot.draftKind) return;
    replace({ draftPoints: [], draftKind: null });
  },

  /**
   * Commits the current draft. `finalPoints` lets the canvas hand back the
   * simplified polyline (RDP applied in world units).
   */
  commitDraft(finalPoints?: MarkupWorldPoint[], screenScale = 1): MarkupStroke | null {
    const kind = snapshot.draftKind;
    const points = finalPoints ?? snapshot.draftPoints;
    if (!kind || snapshot.isSubmitting || points.length === 0) {
      replace({ draftPoints: [], draftKind: null });
      return null;
    }
    if (snapshot.strokes.length >= MARKUP_MAX_STROKES) {
      replace({
        draftPoints: [],
        draftKind: null,
        lastError: `Markup limit reached (${MARKUP_MAX_STROKES} strokes). Clear some ink to continue.`,
      });
      return null;
    }
    if (totalPoints(snapshot.strokes) + points.length > MARKUP_MAX_POINTS) {
      replace({
        draftPoints: [],
        draftKind: null,
        lastError: `Markup limit reached (${MARKUP_MAX_POINTS.toLocaleString()} points). Clear some ink to continue.`,
      });
      return null;
    }

    // Store a world width equivalent to the 2.5 screen-pixel pen at draw time;
    // it then scales with zoom because ink is world-anchored.
    const widthWorld = (snapshot.semantic === 'verify' ? 1.8 : 2.5) / Math.max(1e-9, Math.abs(screenScale));
    const stroke: MarkupStroke = {
      id: createMarkupStrokeId(),
      kind,
      semantic: snapshot.semantic,
      color: markupSemanticColor(snapshot.semantic),
      widthWorld,
      points: points.slice(),
      bounds: markupBoundsFromPoints(points),
      length: markupPolylineLength(points),
      createdAt: Date.now(),
    };
    pushUndo({ type: 'add', strokeId: stroke.id });
    replace({
      strokes: [...snapshot.strokes, stroke],
      draftPoints: [],
      draftKind: null,
      lastError: null,
    });
    return stroke;
  },

  eraseAt(point: MarkupWorldPoint, radiusWorld: number): boolean {
    if (snapshot.isSubmitting) return false;
    const radius = Math.max(0, radiusWorld);
    let hitIndex = -1;
    for (let index = snapshot.strokes.length - 1; index >= 0; index -= 1) {
      const stroke = snapshot.strokes[index];
      const bounds = stroke.bounds;
      if (
        point.easting < bounds.minE - radius
        || point.easting > bounds.maxE + radius
        || point.northing < bounds.minN - radius
        || point.northing > bounds.maxN + radius
      ) continue;
      for (const vertex of stroke.points) {
        if (Math.hypot(vertex.easting - point.easting, vertex.northing - point.northing) <= radius) {
          hitIndex = index;
          break;
        }
      }
      if (hitIndex > -1) break;
    }
    if (hitIndex < 0) return false;
    const stroke = snapshot.strokes[hitIndex];
    const strokes = snapshot.strokes.slice();
    strokes.splice(hitIndex, 1);
    pushUndo({ type: 'erase', stroke, index: hitIndex });
    replace({ strokes, lastError: null });
    return true;
  },

  undo(): boolean {
    if (snapshot.isSubmitting) return false;
    const entry = undoStack.pop();
    if (!entry) return false;
    if (entry.type === 'add') {
      replace({ strokes: snapshot.strokes.filter(stroke => stroke.id !== entry.strokeId), lastError: null });
      return true;
    }
    if (entry.type === 'erase') {
      const strokes = snapshot.strokes.slice();
      strokes.splice(Math.min(entry.index, strokes.length), 0, entry.stroke);
      replace({ strokes, lastError: null });
      return true;
    }
    replace({ strokes: entry.strokes.slice(), lastError: null });
    return true;
  },

  clearAll(): void {
    if (snapshot.isSubmitting || snapshot.strokes.length === 0) return;
    pushUndo({ type: 'clear', strokes: snapshot.strokes.slice() });
    replace({ strokes: [], draftPoints: [], draftKind: null, lastError: null });
  },

  canUndo(): boolean {
    return undoStack.length > 0;
  },

  setLastError(message: string | null): void {
    replace({ lastError: message });
  },

  getTargetForAgent(agent: AgentType): MarkupSubmitTarget {
    return defaultTargetForAgent(agent);
  },
  setTargetForAgent(agent: AgentType, target: MarkupSubmitTarget): void {
    lastTargetByAgent = { ...lastTargetByAgent, [agent]: target };
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(`${TARGET_STORAGE_PREFIX}${agent}`, target);
      } catch {
        // Non-fatal: the in-memory preference still applies for this session.
      }
    }
    replace({ lastError: null });
  },

  stageSubmission(submission: MarkupSubmission, attachment?: MarkupAttachment): void {
    pendingSubmission = submission;
    pendingAttachment = attachment ?? null;
    lastSubmission = submission;
    replace({ isSubmitting: true, lastError: null, hasRetry: false });
    clearSubmissionTimer();
    // If a turn never reaches the send pipeline (an early deterministic
    // intercept or a stalled handler), release the frozen ink instead of
    // trapping the tray in "Preparing markup…" forever.
    submissionTimer = setTimeout(() => {
      if (snapshot.isSubmitting) {
        pendingSubmission = null;
        pendingAttachment = null;
        replace({
          isSubmitting: false,
          hasRetry: lastSubmission !== null,
          lastError: 'Markup send timed out. Your ink is still here.',
        });
      }
    }, 90_000);
  },
  setPendingAttachment(attachment: MarkupAttachment | null): void {
    pendingAttachment = attachment;
  },
  hasPendingSubmission(): boolean {
    return pendingSubmission !== null;
  },
  peekPendingSubmission(): MarkupSubmission | null {
    return pendingSubmission;
  },
  takePendingSubmission(): MarkupSubmission | null {
    const submission = pendingSubmission;
    pendingSubmission = null;
    return submission;
  },
  takePendingAttachment(): MarkupAttachment | null {
    const attachment = pendingAttachment;
    pendingAttachment = null;
    return attachment;
  },
  getLastSubmission(): MarkupSubmission | null {
    return lastSubmission;
  },
  settleSuccess(): void {
    clearSubmissionTimer();
    undoStack = [];
    pendingSubmission = null;
    pendingAttachment = null;
    lastSubmission = null;
    replace({
      armed: false,
      strokes: [],
      draftPoints: [],
      draftKind: null,
      note: '',
      isSubmitting: false,
      lastError: null,
      hasRetry: false,
      settledAt: Date.now(),
    });
  },
  settleFailure(message: string): void {
    clearSubmissionTimer();
    pendingSubmission = null;
    replace({
      isSubmitting: false,
      lastError: message,
      hasRetry: lastSubmission !== null,
    });
  },
  clearRetry(): void {
    lastSubmission = null;
    replace({ hasRetry: false, lastError: null });
  },

  hydrate(state?: MarkupPenSessionState): void {
    clearSubmissionTimer();
    undoStack = [];
    pendingSubmission = null;
    pendingAttachment = null;
    lastSubmission = null;
    if (!state) {
      replace({
        dockOpen: false,
        armed: false,
        strokes: [],
        draftPoints: [],
        draftKind: null,
        note: '',
        isSubmitting: false,
        lastError: null,
        hasRetry: false,
        settledAt: 0,
      });
      return;
    }
    lastTargetByAgent = { ...(state.lastTargetByAgent ?? {}) };
    replace({
      dockOpen: false,
      armed: false,
      tool: state.tool,
      semantic: state.semantic,
      strokes: Array.isArray(state.strokes) ? state.strokes.slice() : [],
      draftPoints: [],
      draftKind: null,
      note: '',
      isSubmitting: false,
      lastError: null,
      hasRetry: false,
      settledAt: 0,
    });
  },
  serialize(): MarkupPenSessionState | undefined {
    if (snapshot.strokes.length === 0 && Object.keys(lastTargetByAgent).length === 0) return undefined;
    return {
      strokes: snapshot.strokes.slice(),
      tool: snapshot.tool,
      semantic: snapshot.semantic,
      armed: false,
      ...(Object.keys(lastTargetByAgent).length > 0 ? { lastTargetByAgent: { ...lastTargetByAgent } } : {}),
    };
  },

  /** Test-only: drop every listener and reset module state. */
  __resetForTests(): void {
    clearSubmissionTimer();
    undoStack = [];
    pendingSubmission = null;
    pendingAttachment = null;
    lastSubmission = null;
    lastTargetByAgent = {};
    listeners.clear();
    snapshot = {
      dockOpen: false,
      armed: false,
      tool: 'pen',
      semantic: 'change',
      strokes: [],
      draftPoints: [],
      draftKind: null,
      note: '',
      isSubmitting: false,
      lastError: null,
      hasRetry: false,
      settledAt: 0,
    };
  },

  /** Recomputes the summary detail shown in the tray. */
  describeInk(): string {
    if (snapshot.strokes.length === 0) return 'No ink yet';
    const summaries = snapshot.strokes.map(buildMarkupStrokeSummary);
    const counts = summaries.reduce<Record<MarkupInkSemantic, number>>(
      (acc, stroke) => ({ ...acc, [stroke.semantic]: acc[stroke.semantic] + 1 }),
      { change: 0, add: 0, verify: 0 },
    );
    const parts = (Object.keys(MARKUP_SEMANTICS) as MarkupInkSemantic[])
      .filter(semantic => counts[semantic] > 0)
      .map(semantic => `${counts[semantic]} ${MARKUP_SEMANTICS[semantic].label.toLowerCase()}`);
    return parts.join(' · ') || `${summaries.length} stroke${summaries.length === 1 ? '' : 's'}`;
  },
};

export function markupStrokeHitRadiusWorld(screenPixels: number, scale: number): number {
  return Math.abs(screenPixels) / Math.max(1e-9, Math.abs(scale));
}

export function markupDraftIsEmpty(): boolean {
  return snapshot.draftPoints.length === 0;
}

export function markupPointDistance(a: MarkupWorldPoint, b: MarkupWorldPoint): number {
  return Math.hypot(a.easting - b.easting, a.northing - b.northing);
}

export function markupMinimumSampleWorld(screenPixels: number, scale: number): number {
  return markupStrokeHitRadiusWorld(screenPixels, scale);
}

export function markupWorldPointEquals(a: MarkupWorldPoint, b: MarkupWorldPoint): boolean {
  return Math.abs(a.easting - b.easting) <= MARKUP_POINT_EPSILON_WORLD
    && Math.abs(a.northing - b.northing) <= MARKUP_POINT_EPSILON_WORLD;
}
