import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FREE_CAD_PROMPT_LIMIT } from '../services/freeCadPolicy.ts';
import { AGENT_SIDEBAR_LAYOUT_EVENT } from '../utils/layoutEvents.ts';

export interface FreeCadTrialUseNoticeProps {
  /** Free inference prompts remaining on this device. */
  remaining: number;
  /** Total free inference allowance (defaults to 20). */
  limit?: number;
  /** Optional deed sub-allowance remaining. */
  deedRemaining?: number;
  /** Optional pulse key incremented when a free inference is consumed. */
  pulseKey?: number;
  /** True when the device has held a paid plan and now resets monthly. */
  monthly?: boolean;
  /** Opens the API key / provider key options. */
  onKey?: () => void;
  /** Opens the plan / upgrade options when the user wants continuous AI inference. */
  onUpgrade?: () => void;
}

const NOTICE_LEFT_GAP = 12;
const NOTICE_TOP_GAP = 8;
const CANVAS_HEADER_FALLBACK_BOTTOM = 56;
const AUTO_COLLAPSE_MS = 4200;
const HOVER_LEAVE_COLLAPSE_MS = 1400;
const UPDATE_FLASH_MS = 2400;

interface NoticeAnchor {
  left: number;
  top: number;
}

/**
 * Anchor the notice to the canvas top-left corner: right of the agent rail
 * (so it travels with the rail as it opens, closes, or is resized) and just
 * below the canvas header (so it never covers the menu bar).
 */
function readNoticeAnchor(): NoticeAnchor {
  if (typeof document === 'undefined') {
    return { left: NOTICE_LEFT_GAP, top: CANVAS_HEADER_FALLBACK_BOTTOM + NOTICE_TOP_GAP };
  }

  const sidebar = document.querySelector<HTMLElement>('[data-testid="agent-sidebar"]');
  const sidebarRect = sidebar?.getBoundingClientRect();
  const left = Math.max(0, Math.round(sidebarRect && sidebarRect.width > 0 ? sidebarRect.right : 0)) + NOTICE_LEFT_GAP;

  const header = document.querySelector<HTMLElement>('[data-canvas-header]');
  const headerRect = header?.getBoundingClientRect();
  const top = Math.round(
    headerRect && headerRect.height > 0 ? headerRect.bottom : CANVAS_HEADER_FALLBACK_BOTTOM,
  ) + NOTICE_TOP_GAP;

  return { left, top };
}

/**
 * Free CAD remaining free AI inferences, styled after the black-hole controls:
 * a near-black recessed core, thin event horizon and accent ring. It opens
 * briefly on arrival, collapses to a dot, and expands again on hover, focus,
 * or when an inference is consumed so the updated count is visible.
 */
const FreeCadTrialUseNotice: React.FC<FreeCadTrialUseNoticeProps> = ({
  remaining,
  limit = FREE_CAD_PROMPT_LIMIT,
  deedRemaining,
  pulseKey,
  monthly = false,
  onKey,
  onUpgrade,
}) => {
  const [justUpdated, setJustUpdated] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [anchor, setAnchor] = useState<NoticeAnchor>(readNoticeAnchor);
  const collapseTimerRef = useRef<number | null>(null);
  const hoveringRef = useRef(false);

  const safeLimit = Math.max(1, Math.floor(limit));
  const left = Math.max(0, Math.min(safeLimit, Math.floor(remaining)));
  const exhausted = left <= 0;
  const toneClass = exhausted ? 'black-hole-btn--indigo' : 'black-hole-btn--cyan';
  const dotTone = exhausted
    ? 'bg-indigo-300 shadow-[0_0_8px_#a5b4fc]'
    : 'bg-cyan-300 shadow-[0_0_8px_#67e8f9]';
  const announcement = monthly
    ? `Free CAD: ${left} of ${safeLimit} AI prompts left this month. CAD is always free.`
    : `Free CAD trial: ${left} of ${safeLimit} free AI inferences left. CAD is always free; trial inference is not for business use.`;

  const clearCollapse = useCallback(() => {
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  }, []);

  const scheduleCollapse = useCallback((delay: number) => {
    clearCollapse();
    collapseTimerRef.current = window.setTimeout(() => {
      collapseTimerRef.current = null;
      if (!hoveringRef.current) setExpanded(false);
    }, delay);
  }, [clearCollapse]);

  const expand = useCallback(() => {
    clearCollapse();
    setExpanded(true);
  }, [clearCollapse]);

  // Show the full notice briefly on arrival, then leave only the dot.
  useEffect(() => {
    scheduleCollapse(AUTO_COLLAPSE_MS);
    return clearCollapse;
  }, [clearCollapse, scheduleCollapse]);

  // A consumed inference reopens the notice so the new number is visible.
  useEffect(() => {
    if (pulseKey === undefined) return;
    setExpanded(true);
    setJustUpdated(true);
    scheduleCollapse(AUTO_COLLAPSE_MS);
    const flashTimer = window.setTimeout(() => setJustUpdated(false), UPDATE_FLASH_MS);
    return () => window.clearTimeout(flashTimer);
  }, [pulseKey, scheduleCollapse]);

  // Also reopen whenever the count itself moves, even if no pulse key is sent.
  const previousRemainingRef = useRef(left);
  useEffect(() => {
    if (previousRemainingRef.current === left) return;
    previousRemainingRef.current = left;
    setExpanded(true);
    scheduleCollapse(AUTO_COLLAPSE_MS);
  }, [left, scheduleCollapse]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let frame = 0;
    let disposed = false;

    const measure = () => {
      frame = 0;
      if (disposed) return;
      const next = readNoticeAnchor();
      setAnchor(current => (
        current.left === next.left && current.top === next.top ? current : next
      ));
    };

    const scheduleMeasure = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(measure);
    };

    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(scheduleMeasure)
      : null;

    const observeLayout = () => {
      observer?.disconnect();
      const selectors = ['[data-testid="agent-sidebar"]', '[data-canvas-header]'];
      for (const selector of selectors) {
        const element = document.querySelector<HTMLElement>(selector);
        if (element) observer?.observe(element);
      }
      scheduleMeasure();
    };

    observeLayout();

    window.addEventListener('resize', observeLayout);
    window.addEventListener(AGENT_SIDEBAR_LAYOUT_EVENT, observeLayout);

    return () => {
      disposed = true;
      if (frame) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', observeLayout);
      window.removeEventListener(AGENT_SIDEBAR_LAYOUT_EVENT, observeLayout);
    };
  }, []);

  const handleMouseEnter = () => {
    hoveringRef.current = true;
    expand();
  };

  const handleMouseLeave = () => {
    hoveringRef.current = false;
    scheduleCollapse(HOVER_LEAVE_COLLAPSE_MS);
  };

  const handleFocus = () => {
    hoveringRef.current = true;
    expand();
  };

  const handleBlur = (event: React.FocusEvent<HTMLElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    hoveringRef.current = false;
    scheduleCollapse(HOVER_LEAVE_COLLAPSE_MS);
  };

  return (
    <aside
      data-testid="free-cad-top-inference-indicator"
      style={{
        left: anchor.left,
        top: anchor.top,
        maxWidth: `calc(100vw - ${anchor.left + NOTICE_LEFT_GAP}px)`,
      }}
      className="fixed z-[9600]"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
      {expanded ? (
        <div
          data-testid="free-cad-inference-surface"
          className={`black-hole-btn ${toneClass} flex items-center gap-2 rounded-md px-2.5 py-1 text-[11px] text-white transition-[box-shadow,border-color,filter] duration-300 ${
            justUpdated ? 'ring-2 ring-cyan-300/55' : ''
          }`}
        >
          <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${dotTone}`} />
          <span
            className={`shrink-0 whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wide ${
              exhausted
                ? 'border-indigo-300/45 bg-indigo-400/15 text-indigo-100'
                : 'border-cyan-300/45 bg-cyan-400/15 text-cyan-100'
            }`}
          >
            {exhausted
              ? (monthly ? '0 prompts left this month' : '0 free inferences left')
              : monthly
                ? `${left}/${safeLimit} prompts left this month`
                : `${left}/${safeLimit} free inference${left === 1 ? '' : 's'} left`}
          </span>
          <span className="hidden whitespace-nowrap text-[10.5px] font-medium text-white/70 sm:inline">
            {exhausted
              ? 'CAD stays free · AI paused'
              : `CAD always free${typeof deedRemaining === 'number' ? ` · ${Math.max(0, deedRemaining)} deed AI` : ''}${monthly ? ' · resets monthly' : ' · Trial only'}`}
          </span>
          {onKey && (
            <button
              type="button"
              onClick={onKey}
              className="black-hole-btn black-hole-btn--neutral inline-flex h-6 shrink-0 items-center rounded px-2 text-[10px] font-bold tracking-wide text-white"
            >
              Key
            </button>
          )}
          {onUpgrade && (
            <button
              type="button"
              onClick={onUpgrade}
              className="black-hole-btn black-hole-btn--cyan inline-flex h-6 shrink-0 items-center rounded px-2 text-[10px] font-bold tracking-wide text-white"
            >
              Upgrade
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          data-testid="free-cad-inference-dot"
          aria-label={`${left} of ${safeLimit} free AI inferences left. Show AI and plan options.`}
          title={`${left}/${safeLimit} free inferences left`}
          onClick={expand}
          className={`black-hole-btn ${toneClass} flex h-9 w-9 items-center justify-center rounded-full text-white`}
        >
          <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${dotTone}`} />
        </button>
      )}
    </aside>
  );
};

export default FreeCadTrialUseNotice;
