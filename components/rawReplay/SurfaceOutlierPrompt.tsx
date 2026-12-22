import type { RawUnit } from '../../services/rawReplay/types';
import {
  formatSurfaceElevation,
  surfaceElevationIssueLabel,
  type SurfaceElevationReport,
} from '../../services/rawReplay/surfaceQuality';
import { SectionChip } from '../common/SectionChip';

interface SurfaceOutlierPromptProps {
  report: SurfaceElevationReport | null;
  units: RawUnit;
  open: boolean;
  onIgnore: () => void;
  onInclude: () => void;
  onClose: () => void;
}

const unitLabel = (units: RawUnit): string => (units === 'meter' ? 'm' : 'ft');

export default function SurfaceOutlierPrompt({
  report,
  units,
  open,
  onIgnore,
  onInclude,
  onClose,
}: SurfaceOutlierPromptProps) {
  if (!open || !report || report.total === 0) return null;

  const preview = report.issues.slice(0, 5);
  const median = report.medianElevation;
  const margin = median != null && report.lowerLimit != null && report.upperLimit != null
    ? Math.abs(median - report.lowerLimit)
    : null;

  return (
    <div className="pointer-events-auto absolute inset-0 z-[95] flex items-center justify-center bg-slate-950/78 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="surface-height-check-title"
        className="w-full max-w-lg overflow-hidden rounded-xl border border-white/[0.14] bg-[#080e17] text-slate-100 shadow-2xl"
      >
        <div className="border-b border-white/[0.08] bg-white/[0.02] px-5 py-4">
          <div className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-[0.18em] text-slate-400">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            Surface Height Check
          </div>
          <h2 id="surface-height-check-title" className="mt-1 text-base font-semibold text-slate-100">
            {report.total} elevation{report.total === 1 ? '' : 's'} look out of place
          </h2>
          <p className="mt-1 text-[11px] leading-5 text-slate-400">
            The review surface is only for checking the field record. For a design or machine-control
            surface, build a TIN from contours or surveyed breaklines using the project surface tools.
          </p>
        </div>

        <div className="space-y-3.5 p-5">
          <div className="relative overflow-hidden rounded-lg border border-white/[0.08] bg-black/25 py-2.5 pl-4 pr-3">
            <SectionChip color="#fbbf24" />
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded border border-white/[0.07] bg-white/[0.02] px-2 py-1.5">
                <div className="font-mono text-base font-semibold text-slate-100">{report.zeroCount}</div>
                <div className="text-[8px] uppercase tracking-[0.12em] text-slate-500">At zero</div>
              </div>
              <div className="rounded border border-white/[0.07] bg-white/[0.02] px-2 py-1.5">
                <div className="font-mono text-base font-semibold text-slate-100">{report.highCount}</div>
                <div className="text-[8px] uppercase tracking-[0.12em] text-slate-500">Above band</div>
              </div>
              <div className="rounded border border-white/[0.07] bg-white/[0.02] px-2 py-1.5">
                <div className="font-mono text-base font-semibold text-slate-100">{report.lowCount}</div>
                <div className="text-[8px] uppercase tracking-[0.12em] text-slate-500">Below band</div>
              </div>
            </div>
            {median != null && margin != null && (
              <p className="mt-2 text-[10px] leading-4 text-slate-400">
                Site median <span className="font-mono text-slate-200">{formatSurfaceElevation(median, units)}</span>
                {' · '}flagged outside <span className="font-mono text-slate-200">±{margin.toFixed(1)} {unitLabel(units)}</span>
                {' '}or at zero on an elevated site.
              </p>
            )}
          </div>

          {preview.length > 0 && (
            <div className="relative overflow-hidden rounded-lg border border-white/[0.08] bg-black/25 pl-1.5">
              <SectionChip color="table" />
              <div className="border-b border-white/[0.06] px-3 py-1.5 text-[8.5px] font-bold uppercase tracking-[0.14em] text-slate-400">
                Flagged Shots
              </div>
              <div className="divide-y divide-white/[0.05]">
                {preview.map(issue => (
                  <div key={issue.observationId} className="flex items-center justify-between gap-3 px-3 py-1.5 text-[10px]">
                    <span className="truncate text-slate-200">
                      {issue.pointNumber ? `PN ${issue.pointNumber}` : `Shot ${issue.sequence}`}
                      <span className="ml-2 rounded border border-white/10 bg-white/[0.04] px-1.5 py-px text-[8px] uppercase tracking-wide text-slate-400">
                        {surfaceElevationIssueLabel(issue.kind)}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-slate-300">
                      EL {formatSurfaceElevation(issue.elevation, units)}
                      {issue.deviation !== 0 && (
                        <span className="ml-1 text-[8.5px] text-slate-500">
                          ({issue.deviation > 0 ? '+' : ''}{issue.deviation.toFixed(1)})
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
              {report.total > preview.length && (
                <div className="border-t border-white/[0.05] px-3 py-1 text-[8.5px] text-slate-500">
                  + {report.total - preview.length} more
                </div>
              )}
            </div>
          )}

          <p className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[10px] leading-4 text-slate-400">
            Omitting these only affects the generated review surface. Their shots remain in the raw record
            and point list, and you can toggle this anytime under <span className="text-slate-200">Scene</span> or <span className="text-slate-200">QA</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.08] bg-black/25 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="mr-auto rounded-md border border-white/10 px-3 py-1.5 text-[10px] font-medium text-slate-400 transition-colors hover:border-white/20 hover:text-slate-200"
          >
            Review later
          </button>
          <button
            type="button"
            onClick={onInclude}
            className="rounded-md border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[10px] font-semibold text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
          >
            Include all
          </button>
          <button
            type="button"
            onClick={onIgnore}
            className="rounded-md bg-slate-100 px-3.5 py-1.5 text-[10px] font-semibold text-slate-950 transition-colors hover:bg-white"
          >
            Leave them out of surface
          </button>
        </div>
      </div>
    </div>
  );
}
