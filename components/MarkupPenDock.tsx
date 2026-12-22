import React, { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AgentType, type MarkupTool } from '../types.ts';
import { markupPenStore } from '../services/markupPenStore.ts';
import { isMarkupAgent, MARKUP_SEMANTICS } from '../utils/markupPen.ts';
import { useOptionalUIState } from '../contexts/UIStateContext.tsx';
import { useTimelineVisibility } from './timeline/timelineVisibility.ts';
import { useTimelineLayoutInsets } from './timeline/useTimelineLayoutInsets.ts';

const DISCLOSURE_KEY = 'landsurv.markupPen.disclosureAcknowledged';

/** The command bar's resting height; the timeline strip rests on this edge. */
const COMMAND_BAR_CLEARANCE = 76;
/** Timeline strip height (h-9) plus the gap between two stacked strips. */
const STACKED_STRIP_OFFSET = 44;

const TOOL_LABELS: Array<{ id: MarkupTool; label: string; shortcut: string; glyph: string }> = [
  { id: 'pen', label: 'Pen', shortcut: 'P', glyph: '✎' },
  { id: 'line', label: 'Line', shortcut: 'L', glyph: '╱' },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', glyph: '→' },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', glyph: '⌫' },
];

// Every markup control uses the monochrome black-hole treatment. The static
// modifier keeps the recessed core but drops the word-pulse until we tune it.
const BTN =
  'black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex shrink-0 items-center justify-center gap-1 rounded-md font-semibold text-white/70 transition-colors disabled:cursor-not-allowed disabled:opacity-35';
const BTN_ACTIVE = 'text-white ring-1 ring-inset ring-white/55';

export interface MarkupPenDockProps {
  agent: AgentType;
  /** False when the canvas has no points, lines or centerlines to mark up. */
  hasDrawableContent: boolean;
}

/**
 * The markup tool strip. It is a sibling of the timeline, not a Quick Thought
 * panel: the pencil in the command bar opens it, it consumes a strip above the
 * command bar, and when the timeline is also open this strip sits directly
 * above it. Quick Thought only surfaces a nudge when unsent ink is waiting.
 */
export const MarkupPenDock: React.FC<MarkupPenDockProps> = ({ agent, hasDrawableContent }) => {
  const snapshot = useSyncExternalStore(
    markupPenStore.subscribe,
    markupPenStore.getSnapshot,
    markupPenStore.getSnapshot,
  );
  const ui = useOptionalUIState();
  const { enabled: timelineEnabled, visible: timelineVisible } = useTimelineVisibility();
  const toolShelfOpen = Boolean(ui
    && ui.activeVisualPanel === 'canvas'
    && ui.isToolShelfVisible
    && !ui.isInitialScreen
    && !ui.showWelcome);
  const layoutInsets = useTimelineLayoutInsets(toolShelfOpen, ui?.toolShelfWidth ?? 0);
  const [disclosureAcknowledged, setDisclosureAcknowledged] = React.useState(() => {
    if (typeof localStorage === 'undefined') return true;
    try {
      return localStorage.getItem(DISCLOSURE_KEY) === '1';
    } catch {
      return true;
    }
  });

  if (typeof document === 'undefined') return null;
  if (!isMarkupAgent(agent) || !snapshot.dockOpen) return null;

  const disabled = !hasDrawableContent;
  const hasInk = snapshot.strokes.length > 0;
  const armed = snapshot.armed;
  const acknowledge = () => {
    setDisclosureAcknowledged(true);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(DISCLOSURE_KEY, '1');
      } catch {
        // Non-fatal.
      }
    }
  };

  const status = snapshot.isSubmitting
    ? 'Preparing markup…'
    : disabled
      ? 'Load points or linework to mark up.'
      : hasInk
        ? markupPenStore.describeInk()
        : armed
          ? 'Scribble on the plan, then type your note below.'
          : 'Pick a tool, then scribble on the plan.';

  // The timeline keeps the bottom rung of the stack; this strip rests on it.
  const bottom = COMMAND_BAR_CLEARANCE
    + (timelineEnabled && timelineVisible ? STACKED_STRIP_OFFSET : 0);

  return createPortal(
    <div
      data-testid="markup-pen-dock"
      role="region"
      aria-label="Markup tools"
      className="pointer-events-none fixed z-40 px-2"
      style={{
        left: layoutInsets.left,
        right: layoutInsets.right,
        bottom,
      }}
    >
      <div className="pointer-events-auto mx-auto flex w-full max-w-6xl flex-col gap-1">
        {snapshot.lastError && (
          <p
            role="status"
            className="rounded-lg border border-rose-400/30 bg-[#1a0b10]/95 px-2.5 py-1.5 text-[9.5px] leading-snug text-rose-200 shadow-[0_16px_44px_-30px_rgba(0,0,0,0.95)] backdrop-blur-xl"
          >
            {snapshot.lastError}
          </p>
        )}

        {!disclosureAcknowledged && (
          <div className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#080d14]/95 px-2.5 py-1.5 shadow-[0_16px_44px_-30px_rgba(0,0,0,0.95)] backdrop-blur-xl">
            <p className="min-w-0 flex-1 text-[9.5px] leading-snug text-white/55">
              Markup views are sent to your configured model provider for refinement. Ink is temporary
              and is not saved as drawing geometry.
            </p>
            <button
              type="button"
              data-no-drag
              onClick={acknowledge}
              className={`${BTN} h-5 px-1.5 text-[8.5px] uppercase tracking-[0.08em]`}
            >
              Got it
            </button>
          </div>
        )}

        <div
          data-testid="markup-pen-strip"
          className="relative flex h-9 items-center gap-2 overflow-hidden rounded-lg border border-slate-700/80 border-t-slate-600 bg-[#080d14]/97 px-2.5 shadow-[0_16px_44px_-22px_rgba(0,0,0,0.95)] backdrop-blur-xl"
        >
          <span className="shrink-0 text-[8.5px] font-bold uppercase tracking-[0.14em] text-white/45">
            Markup
          </span>

          <div className="scrollbar-hide flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {TOOL_LABELS.map(tool => {
              const active = snapshot.tool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  data-no-drag
                  data-testid={`markup-pen-tool-${tool.id}`}
                  aria-pressed={active}
                  disabled={disabled}
                  title={disabled ? 'Load points or linework to mark up.' : `${tool.label} (${tool.shortcut})`}
                  onClick={() => {
                    markupPenStore.setTool(tool.id);
                    markupPenStore.arm();
                  }}
                  className={`${BTN} h-6 px-1.5 text-[9px] ${active ? BTN_ACTIVE : ''}`}
                >
                  <span aria-hidden="true">{tool.glyph}</span>
                  <span>{tool.label}</span>
                </button>
              );
            })}

            <span className="mx-0.5 h-4 w-px shrink-0 bg-white/10" aria-hidden="true" />

            {(Object.keys(MARKUP_SEMANTICS) as Array<keyof typeof MARKUP_SEMANTICS>).map(key => {
              const entry = MARKUP_SEMANTICS[key];
              const active = snapshot.semantic === key;
              return (
                <button
                  key={key}
                  type="button"
                  data-no-drag
                  data-testid={`markup-pen-semantic-${key}`}
                  aria-pressed={active}
                  title={`${entry.label}: ${entry.meaning}`}
                  onClick={() => markupPenStore.setSemantic(key)}
                  className={`${BTN} h-6 px-1.5 text-[9px] ${active ? BTN_ACTIVE : ''}`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: entry.color }}
                    aria-hidden="true"
                  />
                  {entry.label}
                </button>
              );
            })}

            <span className="mx-0.5 h-4 w-px shrink-0 bg-white/10" aria-hidden="true" />

            <button
              type="button"
              data-no-drag
              data-testid="markup-pen-undo"
              disabled={!markupPenStore.canUndo() || snapshot.isSubmitting}
              onClick={() => markupPenStore.undo()}
              className={`${BTN} h-6 px-1.5 text-[9px]`}
              title="Undo last ink action (Ctrl/Cmd+Z)"
            >
              <span aria-hidden="true">↶</span>
              <span>Undo</span>
            </button>
            <button
              type="button"
              data-no-drag
              data-testid="markup-pen-clear"
              disabled={!hasInk || snapshot.isSubmitting}
              onClick={() => markupPenStore.clearAll()}
              className={`${BTN} h-6 px-1.5 text-[9px]`}
              title="Clear all ink (undoable)"
            >
              Clear
            </button>
            {armed && (
              <button
                type="button"
                data-no-drag
                data-testid="markup-pen-done"
                onClick={() => markupPenStore.disarm()}
                className={`${BTN} h-6 px-1.5 text-[9px]`}
                title="Stop drawing (ink is kept)"
              >
                Done
              </button>
            )}
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1.5 border-l border-slate-800 pl-2">
            <span
              data-testid="markup-pen-status"
              title={status}
              className="hidden max-w-[210px] truncate text-[9px] leading-tight text-white/45 lg:block"
            >
              {status}
            </span>
            {hasInk && !snapshot.isSubmitting && (
              <span className="hidden shrink-0 font-mono text-[8.5px] uppercase tracking-[0.08em] text-white/45 xl:inline">
                Send → {agent === AgentType.CIVIL_DRAFTER ? 'Refine' : 'Agent'}
              </span>
            )}
            {hasInk && (
              <span className="shrink-0 rounded-full border border-white/20 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[8.5px] font-semibold tabular-nums text-white/70">
                {snapshot.strokes.length}
              </span>
            )}
            <button
              type="button"
              data-no-drag
              data-testid="markup-pen-dock-close"
              onClick={() => markupPenStore.closeDock()}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-white/45 transition-colors hover:bg-white/[0.08] hover:text-white"
              aria-label="Close markup tools"
              title="Close markup tools"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default MarkupPenDock;
