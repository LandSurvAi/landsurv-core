import React, { useEffect } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { TinBoundaryChoice } from '../utils/tinClip.ts';

export interface TinBoundaryPickerDialogProps {
  /** Closed inclusion boundaries and AOIs that can contain the surface. */
  choices: TinBoundaryChoice[];
  selectedId: string;
  generationName: string;
  onSelect: (id: string) => void;
  /** Called only when the user confirms a boundary. */
  onCreate: () => void;
  onCancel: () => void;
}

const formatArea = (area: number): string =>
  area.toLocaleString(undefined, { maximumFractionDigits: 0 });

/**
 * Mandatory boundary choice for a contour-built surface.
 *
 * A TIN surface is never published unbounded. When the drawing has more than
 * one closed inclusion boundary or AOI, creation pauses here and the user
 * picks the ring the mesh must stay inside (or outside, matching the contour
 * generation's inclusion mode).
 */
export const TinBoundaryPickerDialog: React.FC<TinBoundaryPickerDialogProps> = ({
  choices,
  selectedId,
  generationName,
  onSelect,
  onCreate,
  onCancel,
}) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const selected = choices.find(choice => choice.id === selectedId) ?? choices[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tin-boundary-picker-title"
        data-testid="tin-boundary-picker"
        className="flex max-h-[92vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-cyan-400/25 bg-[#070e18] shadow-[0_25px_90px_rgba(0,0,0,0.65)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-cyan-200">
                Boundary required
              </span>
              <h2 id="tin-boundary-picker-title" className="text-[14px] font-bold text-slate-100">
                Contain the surface
              </h2>
            </div>
            <p className="mt-1 truncate text-[10.5px] text-slate-400">{generationName}</p>
            <p className="mt-0.5 text-[9.5px] leading-snug text-slate-500">
              A TIN surface is only created inside a closed inclusion boundary or AOI. Pick the
              boundary that scopes this surface.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel surface boundary selection"
            className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-slate-400 transition-colors hover:border-white/25 hover:text-white"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <div role="radiogroup" aria-label="Surface boundary" className="space-y-1.5">
            {choices.map(choice => {
              const active = choice.id === selected?.id;
              return (
                <label
                  key={choice.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-2.5 py-2 transition-colors ${
                    active
                      ? 'border-cyan-400/40 bg-cyan-400/[0.08]'
                      : 'border-white/[0.07] bg-white/[0.02] hover:border-white/20'
                  }`}
                >
                  <input
                    type="radio"
                    name="tin-surface-boundary"
                    value={choice.id}
                    checked={active}
                    onChange={() => onSelect(choice.id)}
                    className="mt-0.5 h-3.5 w-3.5 accent-cyan-400"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[11.5px] font-semibold text-slate-100">
                        {choice.name}
                      </span>
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-wider ${
                          choice.kind === 'aoi'
                            ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                            : 'border-cyan-400/25 bg-cyan-400/10 text-cyan-200'
                        }`}
                      >
                        {choice.kind === 'aoi' ? 'AOI' : 'Inclusion'}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[9.5px] text-slate-500">
                      {formatArea(choice.area)} sq project units enclosed
                    </span>
                  </span>
                </label>
              );
            })}
          </div>

          <p className="mt-2 flex items-start gap-1.5 text-[9.5px] leading-snug text-slate-500">
            <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-cyan-400/70" />
            The boundary is applied before the surface is saved. A generation set to{' '}
            <strong className="text-slate-300">outside</strong> keeps the complement of the
            boundary instead of its interior.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] px-4 py-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition-colors hover:border-white/25 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onCreate}
            disabled={!selected}
            className="rounded-md border border-cyan-400/40 bg-cyan-400/15 px-3 py-1.5 text-[11px] font-semibold text-cyan-100 transition-colors hover:border-cyan-300/70 hover:bg-cyan-400/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Create bounded surface
          </button>
        </div>
      </div>
    </div>
  );
};

export default TinBoundaryPickerDialog;
