import React, { useMemo, useSyncExternalStore } from 'react';
import { ExternalLink } from 'lucide-react';
import type { CalcCategory } from '../types.ts';
import type { AreaMeasurementItem } from '../utils/areaCommand.ts';
import { calcStore } from '../services/calcStore.ts';
import { closeA2UISurface, openA2UISurface } from '../services/a2uiSurfaces.ts';
import { CALC_CATEGORIES } from '../utils/calc.ts';

const SQFT_PER_ACRE = 43560;

/** Stable A2UI surface key/id for the floating AREA summary. */
export const AREA_SUMMARY_SURFACE_KEY = 'area-summary';

function formatNumber(value: number, maximumFractionDigits = 2): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits,
  });
}

function formatAcres(areaSqFt: number): string {
  const acres = areaSqFt / SQFT_PER_ACRE;
  if (!Number.isFinite(acres) || acres <= 0) return '0 ac';
  if (acres < 0.01) return '<0.01 ac';
  if (acres < 0.1) return `${acres.toFixed(3)} ac`;
  if (acres < 100) return `${acres.toFixed(2)} ac`;
  return `${formatNumber(acres, 0)} ac`;
}

/** Display fields shared by a live AREA pick and a saved Calc area. */
export interface AreaSummaryRow {
  id: string;
  label: string;
  areaSqFt: number;
  perimeter: number;
  vertexCount: number;
  holeCount: number;
}

export interface AreaSummaryPanelProps {
  items: AreaSummaryRow[];
  isOpen: boolean;
  isMeasuring: boolean;
  onClose: () => void;
  onFinish?: () => void;
  onClear?: () => void;
  onRemove?: (id: string) => void;
  /** Save the current AREA summary as a named Calc take-off. */
  onSaveAsCalc?: (category: CalcCategory) => void;
  /** Bring the Calc panel forward to manage saved take-offs. */
  onOpenCalc?: () => void;
  /** Pop the summary out into a floating A2UI surface. */
  onPopOut?: () => void;
  /**
   * `dialog` is the canvas-anchored readout opened by the AREA command.
   * `surface` is the same content hosted by the global A2UI surface window.
   */
  variant?: 'dialog' | 'surface';
}

/**
 * Persistent AutoCAD-style AREA readout: one row per measured object plus the
 * running total. The canvas keeps the session open so additional objects or
 * internal-point picks can be added before finishing.
 */
export const AreaSummaryPanel: React.FC<AreaSummaryPanelProps> = ({
  items,
  isOpen,
  isMeasuring,
  onClose,
  onFinish,
  onClear,
  onRemove,
  onSaveAsCalc,
  onOpenCalc,
  onPopOut,
  variant = 'dialog',
}) => {
  // The pending category lives in the store so the canvas can hatch the areas
  // with the selected style while the AREA session is still collecting picks.
  const calcCategory = useSyncExternalStore(
    calcStore.subscribe,
    () => calcStore.getSnapshot().draftCategory,
    () => calcStore.getSnapshot().draftCategory,
  );
  if (!isOpen) return null;
  if (items.length === 0 && variant === 'dialog') return null;
  const totalAreaSqFt = items.reduce((total, item) => total + item.areaSqFt, 0);
  const totalPerimeter = items.reduce((total, item) => total + item.perimeter, 0);
  const isSurface = variant === 'surface';

  return (
    <div
      {...(!isSurface ? { role: 'dialog', 'aria-label': 'Area summary' } : {})}
      data-testid="area-summary-panel"
      data-variant={variant}
      className={
        isSurface
          ? 'flex h-full min-h-0 w-full flex-col overflow-hidden text-xs text-gray-200'
          : 'absolute right-4 top-24 z-40 flex w-[340px] max-w-[calc(100%-2rem)] flex-col overflow-hidden rounded-xl border border-cyan-500/40 bg-gray-900/95 text-xs text-gray-200 shadow-2xl backdrop-blur-md'
      }
    >
      <div className="flex items-center justify-between border-b border-cyan-500/20 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.14em] text-cyan-300">
            AREA
          </span>
          <span className="font-semibold text-cyan-100">
            {items.length === 1 ? '1 area' : `${items.length} areas`}
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          {onPopOut && !isSurface && (
            <button
              type="button"
              onClick={onPopOut}
              title="Open the area summary in a floating A2UI window"
              aria-label="Open the area summary in a floating A2UI window"
              className="rounded p-0.5 text-gray-400 hover:bg-gray-700 hover:text-emerald-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close area summary"
            aria-label="Close area summary"
            className="rounded p-0.5 text-gray-400 hover:bg-gray-700 hover:text-white"
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="px-4 py-8 text-center text-[11px] leading-relaxed text-gray-500">
          No AREA measurement yet. Run <span className="font-mono text-gray-300">AREA</span> on the
          canvas, then select closed objects or click inside a closed polyline.
        </div>
      ) : (
        <>
          <div className="max-h-[320px] overflow-y-auto px-3 py-2">
            {items.map((item, index) => {
              const holeNote = item.holeCount > 0
                ? ` · ${item.holeCount} island${item.holeCount === 1 ? '' : 's'} excluded`
                : '';
              return (
                <div
                  key={item.id || `${item.label}-${index}`}
                  className="group border-b border-gray-800 py-2 last:border-b-0"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-gray-100">{item.label}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-cyan-300">
                        {formatNumber(item.areaSqFt, 0)} sq ft
                        <span className="text-gray-500"> · </span>
                        {formatAcres(item.areaSqFt)}
                      </div>
                    </div>
                    {onRemove && (
                      <button
                        type="button"
                        onClick={() => onRemove(item.id)}
                        title={`Remove ${item.label}`}
                        aria-label={`Remove ${item.label}`}
                        className="mt-0.5 rounded p-0.5 text-gray-600 opacity-0 transition-opacity hover:bg-gray-700 hover:text-rose-300 group-hover:opacity-100"
                      >
                        <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    )}
                  </div>
                  <div className="mt-0.5 text-[10px] text-gray-500">
                    {formatNumber(item.perimeter, 2)} ft perimeter · {item.vertexCount} vertices{holeNote}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-t border-cyan-500/20 bg-cyan-950/20 px-3 py-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-400">
                {items.length === 1 ? 'Total' : 'Combined total'}
              </span>
              <span data-testid="area-summary-total" className="text-right font-mono text-sm font-semibold text-cyan-200">
                {formatNumber(totalAreaSqFt, 0)} sq ft
                <span className="ml-1.5 text-xs text-cyan-400/80">{formatAcres(totalAreaSqFt)}</span>
              </span>
            </div>
            <div className="mt-0.5 text-right text-[10px] text-gray-500">
              {formatNumber(totalPerimeter, 2)} ft combined perimeter
            </div>
          </div>

          {onSaveAsCalc && (
            <div className="flex items-center gap-1.5 border-t border-gray-800 px-3 py-2">
              <select
                aria-label="Calc category"
                value={calcCategory}
                onChange={event => calcStore.setDraftCategory(event.target.value as CalcCategory)}
                className="min-w-0 flex-1 rounded border border-gray-700 bg-gray-800 px-1.5 py-1 text-[11px] text-gray-200 outline-none focus:border-cyan-500"
              >
                {CALC_CATEGORIES.map(category => (
                  <option key={category.id} value={category.id}>
                    {category.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onSaveAsCalc(calcCategory)}
                title="Save these measured areas as a Calc object"
                className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
              >
                Save as Calc
              </button>
            </div>
          )}
        </>
      )}

      {onOpenCalc && (
        <div className="border-t border-gray-800 px-3 py-1.5">
          <button
            type="button"
            onClick={onOpenCalc}
            title="Open the Calc panel to manage saved take-offs"
            className="w-full rounded border border-emerald-500/40 px-2 py-1 text-[10px] font-semibold text-emerald-300 transition-colors hover:border-emerald-400 hover:bg-emerald-500/10 hover:text-emerald-200"
          >
            Open Calc panel
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-gray-800 px-3 py-2">
        <span className="text-[10px] text-gray-500">
          {isMeasuring ? 'Click inside an area or select a closed object' : 'Measurement complete'}
        </span>
        <div className="flex items-center gap-1.5">
          {onClear && (
            <button
              type="button"
              onClick={onClear}
              className="rounded border border-gray-700 px-2 py-1 text-[11px] font-medium text-gray-300 hover:border-gray-500 hover:text-white"
            >
              Clear
            </button>
          )}
          {isMeasuring && onFinish ? (
            <button
              type="button"
              onClick={onFinish}
              className="rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500"
            >
              Done
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-gray-700 px-2 py-1 text-[11px] font-medium text-gray-300 hover:border-gray-500 hover:text-white"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export interface OpenAreaSummarySurfaceOptions {
  onClose?: () => void;
  onFinish?: () => void;
  onClear?: () => void;
  onRemove?: (id: string) => void;
  onSaveAsCalc?: (category: CalcCategory) => void;
  onOpenCalc?: () => void;
}

/**
 * Live AREA summary rendered inside the global A2UI surface window. It reads
 * the store instead of a props snapshot so picks, clears, and session state
 * stay current while the surface is open.
 */
export const AreaSummarySurface: React.FC<{ handlers?: OpenAreaSummarySurfaceOptions }> = ({
  handlers,
}) => {
  const snapshot = useSyncExternalStore(
    calcStore.subscribe,
    calcStore.getSnapshot,
    calcStore.getSnapshot,
  );
  const items = useMemo<AreaSummaryRow[]>(
    () => snapshot.currentMeasurements.map(area => ({
      id: area.id,
      label: area.label,
      areaSqFt: area.areaSqFt,
      perimeter: area.perimeterFt,
      vertexCount: area.vertexCount,
      holeCount: area.holeCount,
    })),
    [snapshot.currentMeasurements],
  );

  const saveAsCalc = handlers?.onSaveAsCalc ?? ((category: CalcCategory) => {
    calcStore.createFromMeasurements({ category });
    window.dispatchEvent(new CustomEvent('landsurv:panel-alert', { detail: { panelId: 'calc' } }));
  });
  const openCalc = handlers?.onOpenCalc ?? (() => {
    window.dispatchEvent(new CustomEvent('landsurv:panel-alert', { detail: { panelId: 'calc' } }));
  });

  return (
    <AreaSummaryPanel
      items={items}
      isOpen
      isMeasuring={snapshot.measuring}
      variant="surface"
      onClose={handlers?.onClose ?? (() => closeA2UISurface(AREA_SUMMARY_SURFACE_KEY))}
      onFinish={handlers?.onFinish}
      onClear={handlers?.onClear}
      onRemove={handlers?.onRemove}
      onSaveAsCalc={saveAsCalc}
      onOpenCalc={openCalc}
    />
  );
};

/**
 * Open (or focus) the AREA summary as a floating A2UI window. The AREA command
 * keeps its canvas-anchored dialog; this is the catalog and pop-out path.
 */
export function openAreaSummarySurface(options: OpenAreaSummarySurfaceOptions = {}): string {
  return openA2UISurface({
    key: AREA_SUMMARY_SURFACE_KEY,
    definitionId: AREA_SUMMARY_SURFACE_KEY,
    title: 'Area summary',
    subtitle: 'Live AREA take-off — totals, category, and Calc save',
    category: 'dialog',
    accent: 'cyan',
    size: 'compact',
    source: 'area-summary',
    content: <AreaSummarySurface handlers={options} />,
  });
}

export default AreaSummaryPanel;
