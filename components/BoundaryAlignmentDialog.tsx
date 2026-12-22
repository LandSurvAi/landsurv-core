import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useCanvasDragHistory } from '../hooks/useCanvasDragHistory.ts';
import type { BoundaryFile, BoundaryBearingLabelMode } from '../types.ts';
import {
  AdjustmentsHorizontalIcon,
  MapPinIcon,
  XMarkIcon,
} from './icons.tsx';

export interface BoundaryAlignmentDialogProps {
  file: BoundaryFile;
  boundaryFileCount: number;
  selectedPointNumber?: string;
  isDocked: boolean;
  /** Explicit floating position (defaults to the right edge of the viewport). */
  defaultX?: number;
  defaultY?: number;
  onDockChange: (docked: boolean) => void;
  onClose: () => void;
  onTransformChange?: (fileId: string, patch: { translationE?: number | null; translationN?: number | null; rotationDeg?: number | null }) => void;
  onPobChange?: (fileId: string, patch: { pointNumber?: string; pobOverride?: { easting: number; northing: number } | null }) => void;
  onAssociatePoints?: (fileId: string, pointIds: string[]) => void;
  onDisassociatePoint?: (fileId: string, pointId: string) => void;
  onBestFitToPoints?: (fileId: string) => void;
  onAlignToOtherBoundary?: (fileId: string) => void;
  onAlignCornersToPoints?: (fileId: string) => void;
  onAlignToGIS?: (fileId: string) => void;
  onBearingLabelModeChange?: (fileId: string, mode: BoundaryBearingLabelMode) => void;
}

const fieldClass =
  'h-8 w-full rounded-md border border-white/[0.14] bg-[#070d16] px-2 font-mono text-[12px] font-semibold tabular-nums text-white outline-none transition-colors placeholder:font-sans placeholder:font-normal placeholder:text-slate-600 focus:border-cyan-400/70 focus:ring-1 focus:ring-cyan-400/25';

const actionClass =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-md border px-2.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40';

const secondaryAction =
  'border-white/[0.14] bg-white/[0.04] text-slate-200 hover:border-white/25 hover:bg-white/[0.08]';

const primaryAction =
  'border-cyan-300/60 bg-cyan-400 text-slate-950 hover:bg-cyan-300';

const accentAction =
  'border-sky-400/40 bg-sky-400/10 text-sky-100 hover:bg-sky-400/20';

const sectionTitleClass =
  'text-[11px] font-semibold leading-none text-slate-100';

const fieldLabelClass =
  'mb-1 block text-[9.5px] font-medium leading-none text-slate-400';

/**
 * Boundary alignment/POB tools live outside the traverse panel so the panel can
 * stay narrow and focused on bearings & distances. This dialog defaults to
 * floating over the canvas and can be pinned into the tool shelf.
 */
export const BoundaryAlignmentDialog: React.FC<BoundaryAlignmentDialogProps> = ({
  file,
  boundaryFileCount,
  selectedPointNumber,
  isDocked,
  defaultX,
  defaultY,
  onDockChange,
  onClose,
  onTransformChange,
  onPobChange,
  onAssociatePoints,
  onDisassociatePoint,
  onBestFitToPoints,
  onAlignToOtherBoundary,
  onAlignCornersToPoints,
  onAlignToGIS,
  onBearingLabelModeChange,
}) => {
  const { beginDragHistory, endDragHistory } = useCanvasDragHistory();
  const [associateInput, setAssociateInput] = useState('');
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragState = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const associated = file.associatedPointIds ?? [];
  const bearingLabelMode = file.bearingLabelMode ?? 'both';
  const pobPointNumber = file.calls[0]?.from?.trim() ?? '';
  const hasTransform = Boolean(file.translationE || file.translationN || file.rotationDeg);
  const hasCalls = file.calls.some(call => Boolean(call.bearing && call.distance));

  const suggestedStep = useMemo(() => {
    if (!hasCalls) return 0;
    if (!hasTransform) return 1;
    return 2;
  }, [hasCalls, hasTransform]);

  const defaultPos = useCallback(() => ({
    x: Math.max(12, Math.round(defaultX ?? ((typeof window !== 'undefined' ? window.innerWidth : 1200) - 414))),
    y: Math.max(12, Math.round(defaultY ?? 96)),
  }), [defaultX, defaultY]);
  const current = pos ?? defaultPos();

  const handleDragStart = useCallback((event: React.MouseEvent) => {
    if (isDocked) return;
    if ((event.target as HTMLElement).closest('button, input, select')) return;
    event.preventDefault();
    dragState.current = {
      startX: event.clientX,
      startY: event.clientY,
      origX: current.x,
      origY: current.y,
    };
    const onMove = (moveEvent: MouseEvent) => {
      if (!dragState.current) return;
      setPos({
        x: Math.max(8, Math.min(window.innerWidth - 120, dragState.current.origX + moveEvent.clientX - dragState.current.startX)),
        y: Math.max(8, Math.min(window.innerHeight - 80, dragState.current.origY + moveEvent.clientY - dragState.current.startY)),
      });
    };
    const onUp = () => {
      dragState.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [current.x, current.y, isDocked]);

  const addPoints = () => {
    if (!onAssociatePoints) return;
    const pointIds = associateInput.split(/[,\s]+/).map(value => value.trim()).filter(Boolean);
    if (pointIds.length === 0) return;
    onAssociatePoints(file.id, pointIds);
    setAssociateInput('');
  };

  const stepItem = (step: number, label: string) => {
    const active = suggestedStep === step;
    return (
      <span key={label} className="inline-flex items-center gap-1.5">
        <span
          className={`flex h-4 w-4 items-center justify-center rounded-[4px] text-[9px] font-bold tabular-nums ${
            active ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.06] text-slate-500'
          }`}
        >
          {step + 1}
        </span>
        <span className={`text-[10px] leading-none ${active ? 'font-semibold text-white' : 'text-slate-500'}`}>
          {label}
        </span>
      </span>
    );
  };

  return (
    <div
      data-testid="boundary-alignment-dialog"
      style={isDocked ? undefined : { left: current.x, top: current.y }}
      className={
        isDocked
          ? 'flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#0a0f16] text-xs text-slate-200'
          // Above the agent tool shelf (md:z-[9986]) and the quick-thought dock
          // (z-9985): this dialog was rendered but landed underneath both, so
          // opening it from the boundary panel looked like nothing happened.
          : 'fixed z-[9990] flex max-h-[calc(100vh-2rem)] w-[400px] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border border-white/[0.12] bg-[#0a0f16]/98 text-xs text-slate-200 shadow-2xl shadow-black/60 backdrop-blur-md'
      }
    >
      <div
        onMouseDown={handleDragStart}
        className={`flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0b1420] px-3.5 py-2.5 ${
          isDocked ? '' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-cyan-400/10">
            <AdjustmentsHorizontalIcon className="h-4 w-4 text-cyan-300" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-[12px] font-semibold leading-tight text-white">Alignment tools</h3>
            <p className="mt-0.5 truncate text-[10px] font-medium leading-tight text-slate-400">
              {file.name}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5" data-no-drag>
          <div className="inline-flex items-center gap-0.5 rounded-md border border-white/[0.12] bg-black/30 p-0.5">
            <button
              type="button"
              onClick={() => onDockChange(false)}
              className={`rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                !isDocked ? 'bg-cyan-400/15 text-cyan-100' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Float this dialog over the canvas"
            >
              Float
            </button>
            <button
              type="button"
              onClick={() => onDockChange(true)}
              className={`rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                isDocked ? 'bg-cyan-400/15 text-cyan-100' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Dock this dialog in the tool shelf"
            >
              Dock
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
            title="Close alignment tools"
            aria-label="Close alignment tools"
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-b border-white/[0.06] px-3.5 py-2">
        {stepItem(0, 'POB')}
        <span className={`h-px flex-1 ${suggestedStep > 0 ? 'bg-cyan-400/40' : 'bg-white/10'}`} />
        {stepItem(1, 'Shift')}
        <span className={`h-px flex-1 ${suggestedStep > 1 ? 'bg-cyan-400/40' : 'bg-white/10'}`} />
        {stepItem(2, 'Align')}
      </div>

      <div className="flex shrink-0 items-center gap-2 border-b border-white/[0.06] px-3.5 py-2 text-[10px]">
        <span className="inline-flex items-center gap-1">
          <MapPinIcon className={`h-3 w-3 ${pobPointNumber ? 'text-emerald-400' : 'text-slate-500'}`} />
          <span className={`font-semibold ${pobPointNumber ? 'text-slate-100' : 'text-slate-500'}`}>
            {pobPointNumber ? `POB #${pobPointNumber}` : 'POB unset'}
          </span>
        </span>
        <span className="text-slate-600">·</span>
        <span className="text-slate-300">{`${associated.length} pt${associated.length === 1 ? '' : 's'}`}</span>
        <span className="text-slate-600">·</span>
        <span className="text-slate-300">{`${file.calls.length} call${file.calls.length === 1 ? '' : 's'}`}</span>
        <span className="ml-auto inline-flex items-center gap-1.5 text-slate-400">
          <span className={`h-1.5 w-1.5 rounded-full ${isDocked ? 'bg-emerald-400' : 'bg-cyan-400'}`} />
          {isDocked ? 'Docked' : 'Floating'}
        </span>
      </div>

      <div className={`min-h-0 flex-1 space-y-3.5 overflow-y-auto px-3.5 py-3 ${isDocked ? '' : 'max-h-[calc(100vh-10rem)]'}`}>
        {onPobChange && (
          <section className="space-y-2">
            <div className="flex items-center gap-1.5">
              <MapPinIcon className="h-3.5 w-3.5 text-emerald-400" />
              <span className={sectionTitleClass}>
                Point of beginning
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label>
                <span className={fieldLabelClass}>Point no.</span>
                <input
                  key={`pob-pn-${file.id}-${file.calls[0]?.from ?? ''}`}
                  type="text"
                  defaultValue={file.calls[0]?.from ?? ''}
                  onBlur={event => {
                    const value = event.currentTarget.value.trim();
                    const currentValue = file.calls[0]?.from ?? '';
                    if (value !== currentValue) onPobChange(file.id, { pointNumber: value });
                  }}
                  onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                  className={fieldClass}
                  placeholder="1"
                />
              </label>
              <label>
                <span className={fieldLabelClass}>Northing</span>
                <input
                  key={`pob-n-${file.id}-${file.pobOverride?.northing ?? 'none'}`}
                  type="number"
                  step="0.01"
                  defaultValue={file.pobOverride?.northing ?? ''}
                  onBlur={event => {
                    const value = event.currentTarget.value.trim();
                    const easting = file.pobOverride?.easting;
                    if (value === '') {
                      if (file.pobOverride) onPobChange(file.id, { pobOverride: null });
                      return;
                    }
                    const northing = parseFloat(value);
                    if (!Number.isFinite(northing)) return;
                    onPobChange(file.id, {
                      pobOverride: {
                        northing,
                        easting: typeof easting === 'number' && Number.isFinite(easting) ? easting : 0,
                      },
                    });
                  }}
                  onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                  className={fieldClass}
                  placeholder="0.00"
                />
              </label>
              <label>
                <span className={fieldLabelClass}>Easting</span>
                <input
                  key={`pob-e-${file.id}-${file.pobOverride?.easting ?? 'none'}`}
                  type="number"
                  step="0.01"
                  defaultValue={file.pobOverride?.easting ?? ''}
                  onBlur={event => {
                    const value = event.currentTarget.value.trim();
                    const northing = file.pobOverride?.northing;
                    if (value === '') {
                      if (file.pobOverride) onPobChange(file.id, { pobOverride: null });
                      return;
                    }
                    const easting = parseFloat(value);
                    if (!Number.isFinite(easting)) return;
                    onPobChange(file.id, {
                      pobOverride: {
                        easting,
                        northing: typeof northing === 'number' && Number.isFinite(northing) ? northing : 0,
                      },
                    });
                  }}
                  onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                  className={fieldClass}
                  placeholder="0.00"
                />
              </label>
            </div>
          </section>
        )}

        {onTransformChange && (
          <section className="space-y-2 border-t border-white/[0.07] pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <AdjustmentsHorizontalIcon className="h-3.5 w-3.5 text-sky-400" />
                <span className={sectionTitleClass}>
                  Shift &amp; rotation
                </span>
              </div>
              {hasTransform && (
                <button
                  type="button"
                  onClick={() => onTransformChange(file.id, { translationE: null, translationN: null, rotationDeg: null })}
                  className="text-[10px] font-semibold text-cyan-300 underline-offset-2 hover:text-cyan-200 hover:underline"
                >
                  Reset
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label>
                <span className={fieldLabelClass}>ΔE</span>
                <input
                  onFocus={() => beginDragHistory('Edited boundary transform')}
                  onBlur={() => endDragHistory()}
                  type="number"
                  step="0.01"
                  value={file.translationE ?? ''}
                  onChange={event => {
                    const value = event.target.value.trim();
                    onTransformChange(file.id, { translationE: value === '' ? null : parseFloat(value) });
                  }}
                  className={fieldClass}
                  placeholder="0.00"
                />
              </label>
              <label>
                <span className={fieldLabelClass}>ΔN</span>
                <input
                  onFocus={() => beginDragHistory('Edited boundary transform')}
                  onBlur={() => endDragHistory()}
                  type="number"
                  step="0.01"
                  value={file.translationN ?? ''}
                  onChange={event => {
                    const value = event.target.value.trim();
                    onTransformChange(file.id, { translationN: value === '' ? null : parseFloat(value) });
                  }}
                  className={fieldClass}
                  placeholder="0.00"
                />
              </label>
              <label>
                <span className={fieldLabelClass}>Rotation°</span>
                <input
                  onFocus={() => beginDragHistory('Edited boundary transform')}
                  onBlur={() => endDragHistory()}
                  type="number"
                  step="0.001"
                  value={file.rotationDeg ?? ''}
                  onChange={event => {
                    const value = event.target.value.trim();
                    onTransformChange(file.id, { rotationDeg: value === '' ? null : parseFloat(value) });
                  }}
                  className={fieldClass}
                  placeholder="0.00"
                />
              </label>
            </div>
            {Boolean(file.rotationDeg) && onBearingLabelModeChange && (
              <div>
                <span className={fieldLabelClass}>Canvas bearing labels</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    { mode: 'deed', label: 'Deed', title: 'Show the original bearing written in the deed' },
                    { mode: 'rotated', label: 'Rotated', title: 'Show the bearing as drawn after rotation' },
                    { mode: 'both', label: 'Both', title: 'Stack the rotated bearing above the deed bearing' },
                  ] as const).map(option => (
                    <button
                      key={option.mode}
                      type="button"
                      onClick={() => onBearingLabelModeChange(file.id, option.mode)}
                      title={option.title}
                      aria-pressed={bearingLabelMode === option.mode}
                      className={`h-8 rounded-md border text-[10.5px] font-semibold transition-colors ${
                        bearingLabelMode === option.mode
                          ? 'border-cyan-400/50 bg-cyan-400/[0.12] text-white'
                          : 'border-white/[0.12] bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-slate-200'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        <section className="space-y-2 border-t border-white/[0.07] pt-3.5">
          <div className="flex items-center gap-1.5">
            <span className={sectionTitleClass}>
              Field points &amp; alignment
            </span>
          </div>
          <p className="text-[10px] leading-snug text-slate-400">
            Tie deed corners to found points, then best-fit to move the deed onto them.
          </p>

          <div className="grid grid-cols-2 gap-1.5">
            {onAlignCornersToPoints && (
              <button
                type="button"
                onClick={() => onAlignCornersToPoints(file.id)}
                className={`${actionClass} ${primaryAction}`}
                title="Pick a deed corner on canvas, then the found point it belongs on"
              >
                ⌖ Align corners
              </button>
            )}
            {onAlignToOtherBoundary && boundaryFileCount >= 2 && (
              <button
                type="button"
                onClick={() => onAlignToOtherBoundary(file.id)}
                className={`${actionClass} ${secondaryAction}`}
                title="Align this deed to another boundary on the canvas"
              >
                ↔ Align to deed
              </button>
            )}
            {onAlignToGIS && hasCalls && (
              <button
                type="button"
                onClick={() => onAlignToGIS(file.id)}
                className={`${actionClass} ${secondaryAction}`}
                title="Match the deed to a county GIS parcel"
              >
                Align to GIS
              </button>
            )}
          </div>

          {onAssociatePoints && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <input
                  value={associateInput}
                  onChange={event => setAssociateInput(event.target.value)}
                  onKeyDown={event => { if (event.key === 'Enter') addPoints(); }}
                  placeholder="Point #s (101, 102)"
                  className={`${fieldClass} flex-1`}
                />
                {selectedPointNumber && (
                  <button
                    type="button"
                    onClick={() => onAssociatePoints(file.id, [selectedPointNumber])}
                    className={`${actionClass} ${accentAction}`}
                    title={`Associate selected canvas point #${selectedPointNumber}`}
                  >
                    + #{selectedPointNumber}
                  </button>
                )}
                <button
                  type="button"
                  onClick={addPoints}
                  disabled={!associateInput.trim()}
                  className={`${actionClass} ${secondaryAction}`}
                >
                  Add
                </button>
              </div>

              {associated.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {associated.map(pointNumber => (
                    <span
                      key={pointNumber}
                      className="inline-flex items-center gap-1 rounded border border-white/[0.14] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-200"
                    >
                      #{pointNumber}
                      {onDisassociatePoint && (
                        <button
                          type="button"
                          onClick={() => onDisassociatePoint(file.id, pointNumber)}
                          className="text-slate-400 transition-colors hover:text-rose-300"
                          title={`Disassociate point #${pointNumber}`}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {onBestFitToPoints && associated.length >= 1 && (
                <button
                  type="button"
                  onClick={() => onBestFitToPoints(file.id)}
                  className={`${actionClass} ${accentAction} w-full`}
                  title="Run a Helmert best-fit from deed vertices to associated field points"
                >
                  Best fit using {associated.length} point{associated.length === 1 ? '' : 's'}
                </button>
              )}
            </div>
          )}
        </section>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-white/[0.07] bg-[#0b1420]/60 px-3.5 py-2">
        <span className="text-[10px] leading-snug text-slate-400">
          {hasCalls
            ? 'POB anchors the deed. Shift/rotate or best-fit to found evidence.'
            : 'Add bearing & distance calls in the panel to enable alignment.'}
        </span>
      </div>
    </div>
  );
};

export default BoundaryAlignmentDialog;
