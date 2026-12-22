import React, { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { Download, ExternalLink, Eye, EyeOff, Send, Tag, Trash2 } from 'lucide-react';
import type { CalcCategory, CalcObject } from '../types.ts';
import { calcStore } from '../services/calcStore.ts';
import { openA2UISurface } from '../services/a2uiSurfaces.ts';
import { ALL_BUILT_IN_HATCHES, getHatchByName } from '../services/hatchLibrary.ts';
import { useOptionalCanvasHistory } from '../contexts/CanvasHistoryContext.tsx';
import { HatchPreviewCanvas } from './CadManager/HatchManagerPanel.tsx';
import {
  CALC_CATEGORIES,
  CALC_HATCH_ANGLE,
  CALC_HATCH_OPACITY,
  CALC_HATCH_PATTERNS,
  CALC_HATCH_SCALE,
  buildCalcCsv,
  calcCategoryMeta,
  calcTotals,
  formatCalcAcres,
  formatCalcNumber,
} from '../utils/calc.ts';

export interface A2UICalcManagerProps {
  /** Hand the chosen Calc objects to the paper-space Sheet View. */
  onPushToSheet?: (calcs: CalcObject[]) => void;
  /** Open Sheet View to inspect or plot the pushed table. */
  onOpenSheetView?: () => void;
  /** Pop this manager out into a floating A2UI window. */
  onPopOut?: () => void;
}

/**
 * Calc — saved area take-offs.
 *
 * Areas measured by the AREA command are published to `calcStore`; this panel
 * turns them into named Calc objects with a category, colour, and notes. Each
 * Calc can be shown or hidden on the model-space canvas, and one or more can be
 * pushed to Sheet View as a paper-space area table.
 */
export const A2UICalcManager: React.FC<A2UICalcManagerProps> = ({
  onPushToSheet,
  onOpenSheetView,
  onPopOut,
}) => {
  const snapshot = useSyncExternalStore(
    calcStore.subscribe,
    calcStore.getSnapshot,
    calcStore.getSnapshot,
  );
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<CalcCategory>('other');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const history = useOptionalCanvasHistory();

  // Funnel every Calc edit through one coalesced history entry. The derived
  // hatch update lands in a following render and merges under the same key.
  const updateCalc = useCallback((id: string, patch: Parameters<typeof calcStore.updateCalc>[1]) => {
    if (history) {
      history.setCoalesceKey('calc-edit');
      window.setTimeout(() => history.setCoalesceKey(null), 50);
    }
    calcStore.updateCalc(id, patch);
  }, [history]);

  const totals = useMemo(() => calcTotals(snapshot.calcs), [snapshot.calcs]);
  const visibleCalcs = useMemo(
    () => snapshot.calcs.filter(calc => calc.visible),
    [snapshot.calcs],
  );
  const pushableCalcs = useMemo(
    () => visibleCalcs.filter(calc => calc.areas.length > 0),
    [visibleCalcs],
  );
  const currentSqFt = snapshot.currentMeasurements.reduce((sum, area) => sum + area.areaSqFt, 0);
  const hasMeasurements = snapshot.currentMeasurements.length > 0;

  const saveCurrent = () => {
    const calc = calcStore.createFromMeasurements({
      name: newName.trim() || undefined,
      category: newCategory,
    });
    if (!calc) {
      setStatus('Run the AREA command first, then save the measured areas.');
      return;
    }
    setNewName('');
    setStatus(
      `Saved ${calc.name} — ${calc.areas.length} ${calc.areas.length === 1 ? 'area' : 'areas'} (${formatCalcNumber(calcTotals([calc]).totalSqFt, 0)} sq ft).`,
    );
  };

  const exportCsv = () => {
    const csv = buildCalcCsv(snapshot.calcs);
    if (!csv) return;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'calc-takeoffs.csv';
    link.click();
    URL.revokeObjectURL(url);
    const includesTotals = snapshot.calcs.length > 1
      || snapshot.calcs.some(calc => calc.areas.length > 1);
    setStatus(`Exported ${totals.areas} area rows${includesTotals ? ' with subtotals' : ''} to CSV.`);
  };

  const push = (calcs: CalcObject[]) => {
    if (!onPushToSheet || calcs.length === 0) return;
    onPushToSheet(calcs);
    setStatus(
      calcs.length === 1
        ? `Pushed ${calcs[0].name} to Sheet View.`
        : `Pushed ${calcs.length} Calc objects to Sheet View.`,
    );
  };

  return (
    <div
      data-testid="a2ui-calc-manager"
      className="flex h-full min-h-0 w-full flex-col bg-[#0a0f16] text-slate-200"
    >
      <header className="border-b border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.14em] text-emerald-300">
            CALC
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-white">Area take-offs</h3>
            <p className="text-[10px] text-slate-500">
              Saved collections of measured areas, with canvas and paper controls.
            </p>
          </div>
          {onPopOut && (
            <button
              type="button"
              onClick={onPopOut}
              aria-label="Open Calc in a floating window"
              title="Open in a floating A2UI window"
              className="ml-auto shrink-0 rounded border border-white/10 p-1 text-slate-400 transition-colors hover:border-emerald-400/40 hover:text-emerald-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div
          data-testid="calc-totals"
          className="mt-2 rounded-md border border-emerald-500/20 bg-emerald-500/[0.06] px-2 py-1.5 font-mono text-[11px] text-emerald-200"
        >
          {totals.calcs === 0
            ? 'No Calc objects yet'
            : `${totals.calcs} calc${totals.calcs === 1 ? '' : 's'} · ${totals.areas} area${totals.areas === 1 ? '' : 's'} · ${formatCalcNumber(totals.totalSqFt, 0)} sq ft · ${formatCalcAcres(totals.totalSqFt)}`}
          {totals.calcs > 0 && (
            <span className="ml-1 text-emerald-400/70">
              ({visibleCalcs.length} shown)
            </span>
          )}
        </div>
        {totals.byCategory.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {totals.byCategory.map(entry => (
              <span
                key={entry.category}
                className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[9px] font-medium text-slate-300"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: entry.color }}
                />
                {entry.label} · {formatCalcNumber(entry.totalSqFt, 0)} sf
              </span>
            ))}
          </div>
        )}
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <section className="rounded-lg border border-cyan-500/25 bg-cyan-500/[0.04] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[10px] font-bold uppercase tracking-[0.16em] text-cyan-300">
              New Calc from AREA
            </h4>
            <span className="font-mono text-[9.5px] text-slate-500">
              {hasMeasurements
                ? `${snapshot.currentMeasurements.length} area${snapshot.currentMeasurements.length === 1 ? '' : 's'} · ${formatCalcNumber(currentSqFt, 0)} sf`
                : 'no measurement'}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <input
              aria-label="New calc name"
              value={newName}
              onChange={event => setNewName(event.target.value)}
              placeholder="Calc name (optional)"
              className="min-w-0 rounded border border-white/10 bg-slate-950/70 px-2 py-1 text-[11px] text-white outline-none placeholder:text-slate-600 focus:border-cyan-400"
            />
            <select
              aria-label="New calc category"
              value={newCategory}
              onChange={event => setNewCategory(event.target.value as CalcCategory)}
              className="min-w-0 rounded border border-white/10 bg-slate-950/70 px-1.5 py-1 text-[11px] text-slate-200 outline-none focus:border-cyan-400"
            >
              {CALC_CATEGORIES.map(category => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={saveCurrent}
            disabled={!hasMeasurements}
            className="mt-1.5 w-full rounded bg-cyan-600 px-2 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-cyan-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
          >
            Save as Calc
          </button>
          {!hasMeasurements && (
            <p className="mt-1 text-[9.5px] leading-snug text-slate-500">
              Type <span className="font-mono text-slate-300">AREA</span> or select closed areas and press
              <span className="font-mono text-slate-300"> A</span>; each pick joins the summary, then save it here.
            </p>
          )}
        </section>

        {status && (
          <p
            role="status"
            className="rounded border border-emerald-500/25 bg-emerald-500/[0.07] px-2 py-1.5 text-[10px] text-emerald-200"
          >
            {status}
          </p>
        )}

        {snapshot.calcs.length === 0 ? (
          <p className="rounded-lg border border-dashed border-white/10 px-3 py-6 text-center text-[11px] text-slate-500">
            No saved take-offs. Measure areas with AREA, then save the summary as a Calc.
          </p>
        ) : (
          <ul className="space-y-2">
            {snapshot.calcs.map(calc => {
              const meta = calcCategoryMeta(calc.category);
              const calcTotal = calcTotals([calc]);
              const hatchPreview = getHatchByName(calc.hatchPattern ?? meta.hatchPattern, [])
                ?? ALL_BUILT_IN_HATCHES[0];
              const isExpanded = expandedId === calc.id;
              const share = totals.totalSqFt > 0 ? (calcTotal.totalSqFt / totals.totalSqFt) * 100 : 0;
              return (
                <li
                  key={calc.id}
                  data-testid={`calc-object-${calc.id}`}
                  className={`rounded-lg border p-2.5 transition-colors ${
                    calc.visible
                      ? 'border-white/12 bg-slate-950/40'
                      : 'border-white/[0.06] bg-slate-950/20 opacity-75'
                  }`}
                >
                  <div className="flex items-start gap-1.5">
                    <span
                      aria-hidden="true"
                      className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/10"
                      style={{ backgroundColor: calc.color }}
                    />
                    <input
                      aria-label={`Name for ${calc.name}`}
                      value={calc.name}
                      onChange={event => updateCalc(calc.id, { name: event.target.value })}
                      className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-[12px] font-semibold text-white outline-none hover:border-white/10 focus:border-cyan-400 focus:bg-slate-950/70"
                    />
                    <button
                      type="button"
                      aria-label={`${calc.visible ? 'Hide' : 'Show'} ${calc.name} on canvas`}
                      title={calc.visible ? 'Hide on canvas' : 'Show on canvas'}
                      onClick={() => calcStore.setVisible(calc.id, !calc.visible)}
                      className={`rounded border px-1.5 py-1 transition-colors ${
                        calc.visible
                          ? 'border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/15'
                          : 'border-white/10 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {calc.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </button>
                  </div>

                  <div className="mt-1.5 flex items-center gap-1.5">
                    <select
                      aria-label={`Category for ${calc.name}`}
                      value={calc.category}
                      onChange={event => updateCalc(calc.id, { category: event.target.value as CalcCategory })}
                      className="min-w-0 flex-1 rounded border border-white/10 bg-slate-950/70 px-1.5 py-1 text-[10px] text-slate-200 outline-none focus:border-cyan-400"
                    >
                      {CALC_CATEGORIES.map(category => (
                        <option key={category.id} value={category.id}>
                          {category.label}
                        </option>
                      ))}
                    </select>
                    <label className="inline-flex shrink-0 items-center gap-1 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
                      Color
                      <input
                        aria-label={`Color for ${calc.name}`}
                        title="Colour for the Calc overlay, label, and hatch"
                        type="color"
                        value={/^#[0-9a-f]{6}$/i.test(calc.color) ? calc.color : meta.color}
                        onChange={event => updateCalc(calc.id, { color: event.target.value })}
                        className="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent p-0"
                      />
                    </label>
                  </div>

                  {/* The Calc owns its CAD hatches; these controls repaint them. */}
                  <div className="mt-1.5 space-y-1 rounded border border-white/[0.06] bg-black/15 p-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="w-9 shrink-0 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
                        Hatch
                      </span>
                      <span
                        data-testid={`calc-hatch-preview-${calc.id}`}
                        className="shrink-0 overflow-hidden rounded border border-white/10 bg-slate-950/70"
                      >
                        <HatchPreviewCanvas
                          hatch={hatchPreview}
                          size={26}
                          scale={calc.hatchScale ?? CALC_HATCH_SCALE}
                          angleDeg={calc.hatchAngle ?? CALC_HATCH_ANGLE}
                          color={calc.color || meta.color}
                          opacity={calc.hatchOpacity ?? CALC_HATCH_OPACITY}
                        />
                      </span>
                      <select
                        aria-label={`Hatch pattern for ${calc.name}`}
                        value={calc.hatchPattern ?? meta.hatchPattern}
                        onChange={event => updateCalc(calc.id, { hatchPattern: event.target.value })}
                        className="min-w-0 flex-1 rounded border border-white/10 bg-slate-950/70 px-1.5 py-1 font-mono text-[10px] text-slate-200 outline-none focus:border-cyan-400"
                      >
                        {(CALC_HATCH_PATTERNS as readonly string[]).includes(calc.hatchPattern ?? meta.hatchPattern)
                          ? CALC_HATCH_PATTERNS.map(pattern => (
                              <option key={pattern} value={pattern}>{pattern}</option>
                            ))
                          : (
                              <>
                                <option value={calc.hatchPattern}>{calc.hatchPattern}</option>
                                {CALC_HATCH_PATTERNS.map(pattern => (
                                  <option key={pattern} value={pattern}>{pattern}</option>
                                ))}
                              </>
                            )}
                      </select>
                    </div>
                    <div className="flex items-center gap-2 pl-[42px] text-[9px] text-slate-500">
                      <label className="inline-flex items-center gap-1" title="Pattern scale multiplier">
                        Scale
                        <input
                          aria-label={`Hatch scale for ${calc.name}`}
                          type="number"
                          min={0.05}
                          max={20}
                          step={0.25}
                          value={calc.hatchScale ?? CALC_HATCH_SCALE}
                          onChange={event => updateCalc(calc.id, { hatchScale: Number(event.target.value) })}
                          className="w-12 rounded border border-white/10 bg-slate-950/70 px-1 py-1 font-mono text-[10px] text-slate-200 outline-none focus:border-cyan-400"
                        />
                        ×
                      </label>
                      <label className="inline-flex items-center gap-1" title="Pattern rotation in degrees">
                        Angle
                        <input
                          aria-label={`Hatch angle for ${calc.name}`}
                          type="number"
                          min={0}
                          max={360}
                          step={15}
                          value={calc.hatchAngle ?? CALC_HATCH_ANGLE}
                          onChange={event => updateCalc(calc.id, { hatchAngle: Number(event.target.value) })}
                          className="w-12 rounded border border-white/10 bg-slate-950/70 px-1 py-1 font-mono text-[10px] text-slate-200 outline-none focus:border-cyan-400"
                        />
                        °
                      </label>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-9 shrink-0 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
                        Opacity
                      </span>
                      <input
                        aria-label={`Hatch opacity for ${calc.name}`}
                        type="range"
                        min={5}
                        max={100}
                        step={5}
                        value={Math.round((calc.hatchOpacity ?? CALC_HATCH_OPACITY) * 100)}
                        onChange={event => updateCalc(calc.id, { hatchOpacity: Number(event.target.value) / 100 })}
                        className="min-w-0 flex-1 accent-emerald-400"
                      />
                      <span className="w-8 shrink-0 text-right font-mono text-[9px] text-slate-500">
                        {Math.round((calc.hatchOpacity ?? CALC_HATCH_OPACITY) * 100)}%
                      </span>
                    </div>
                  </div>

                  <div className="mt-1.5 flex items-baseline justify-between gap-2 font-mono text-[10px]">
                    <span className="text-cyan-300">
                      {formatCalcNumber(calcTotal.totalSqFt, 0)} sq ft
                      <span className="text-slate-500"> · </span>
                      {formatCalcAcres(calcTotal.totalSqFt)}
                    </span>
                    <span className="text-slate-500">
                      {calc.areas.length} area{calc.areas.length === 1 ? '' : 's'} · {share.toFixed(1)}%
                    </span>
                  </div>

                  <input
                    aria-label={`Notes for ${calc.name}`}
                    value={calc.notes ?? ''}
                    onChange={event => updateCalc(calc.id, { notes: event.target.value })}
                    placeholder="Notes shown on the paper table"
                    className="mt-1.5 w-full rounded border border-white/10 bg-slate-950/70 px-2 py-1 text-[10px] text-slate-300 outline-none placeholder:text-slate-600 focus:border-cyan-400"
                  />

                  <div className="mt-1.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : calc.id)}
                      className="rounded border border-white/10 px-1.5 py-1 text-[10px] font-medium text-slate-300 hover:border-white/25 hover:text-white"
                    >
                      {isExpanded ? 'Hide areas' : `Areas (${calc.areas.length})`}
                    </button>
                    {onPushToSheet && (
                      <button
                        type="button"
                        aria-label={`Push ${calc.name} to sheet`}
                        onClick={() => push([calc])}
                        disabled={calc.areas.length === 0}
                        className="rounded border border-emerald-500/30 bg-emerald-600/15 px-1.5 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-600/30 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Push to sheet
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete ${calc.name}`}
                      onClick={() => calcStore.removeCalc(calc.id)}
                      className="ml-auto rounded border border-rose-500/25 p-1 text-rose-300/80 hover:bg-rose-500/15 hover:text-rose-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {isExpanded && (
                    <ul className="mt-1.5 space-y-1 border-t border-white/[0.07] pt-1.5">
                      {calc.areas.length === 0 ? (
                        <li className="text-[10px] text-slate-500">No areas left in this Calc.</li>
                      ) : (
                        calc.areas.map((area, index) => (
                          <li
                            key={area.id}
                            className="flex items-center gap-1.5 rounded bg-black/20 px-1.5 py-1 text-[10px]"
                          >
                            <span className="min-w-0 flex-1 truncate text-slate-300" title={area.label}>
                              {index + 1}. {area.label}
                            </span>
                            <span className="shrink-0 font-mono text-cyan-300">
                              {formatCalcNumber(area.areaSqFt, 0)} sf
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove ${area.label}`}
                              onClick={() => calcStore.removeArea(calc.id, area.id)}
                              className="shrink-0 rounded px-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                            >
                              ✕
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <footer className="space-y-1.5 border-t border-white/10 p-2">
        <div className="flex gap-1.5">
          <button
            type="button"
            aria-pressed={snapshot.showLabels}
            aria-label={`${snapshot.showLabels ? 'Hide' : 'Show'} canvas labels`}
            onClick={() => calcStore.setShowLabels(!snapshot.showLabels)}
            className={`flex flex-1 items-center justify-center gap-1 rounded border px-2 py-1 text-[10px] font-medium transition-colors ${
              snapshot.showLabels
                ? 'border-cyan-400/30 bg-cyan-400/10 text-cyan-200'
                : 'border-white/10 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Tag className="h-3 w-3" />
            {snapshot.showLabels ? 'Labels on' : 'Labels off'}
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={snapshot.calcs.length === 0}
            aria-label="Export Calc take-offs as CSV"
            className="flex flex-1 items-center justify-center gap-1 rounded border border-white/10 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-emerald-400/40 hover:text-emerald-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3 w-3" />
            Export CSV
          </button>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => calcStore.setAllVisible(true)}
            disabled={snapshot.calcs.length === 0}
            className="flex-1 rounded border border-white/10 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-white/25 hover:text-white disabled:opacity-40"
          >
            Show all
          </button>
          <button
            type="button"
            onClick={() => calcStore.setAllVisible(false)}
            disabled={snapshot.calcs.length === 0}
            className="flex-1 rounded border border-white/10 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-white/25 hover:text-white disabled:opacity-40"
          >
            Hide all
          </button>
        </div>
        <button
          type="button"
          onClick={() => push(pushableCalcs)}
          disabled={!onPushToSheet || pushableCalcs.length === 0}
          className="flex w-full items-center justify-center gap-1.5 rounded bg-emerald-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
        >
          <Send className="h-3.5 w-3.5" />
          Push visible to sheet ({pushableCalcs.length})
        </button>
        {onOpenSheetView && (
          <button
            type="button"
            onClick={onOpenSheetView}
            className="w-full rounded border border-white/10 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-white/25 hover:text-white"
          >
            Open Sheet View
          </button>
        )}
      </footer>
    </div>
  );
};

export interface OpenCalcSurfaceOptions {
  onPushToSheet?: A2UICalcManagerProps['onPushToSheet'];
  onOpenSheetView?: A2UICalcManagerProps['onOpenSheetView'];
}

/**
 * Open (or focus) the Calc manager as a floating A2UI window. The tool shelf
 * keeps its docked tab; this is the pop-out path used by the surface catalog.
 */
export function openCalcSurface(options: OpenCalcSurfaceOptions = {}): string {
  return openA2UISurface({
    key: 'calc',
    definitionId: 'workspace-calc',
    title: 'Calc',
    subtitle: 'Area take-offs — canvas visibility and paper tables',
    category: 'workspace',
    accent: 'emerald',
    size: 'wide',
    source: 'calc',
    content: (
      <A2UICalcManager
        onPushToSheet={options.onPushToSheet}
        onOpenSheetView={options.onOpenSheetView}
      />
    ),
  });
}

export default A2UICalcManager;
