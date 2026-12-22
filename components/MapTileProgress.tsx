import React from 'react';

export interface MapTileProgressProps {
  label: string;
  completed: number;
  total: number;
  compact?: boolean;
  className?: string;
}

/**
 * Map imagery has two independent loaders (the 2D canvas and the Raw Replay
 * basemap). Both use this same instrument so a slow tile looks like a deliberate
 * download instead of a frozen screen.
 */
export const MapTileProgress: React.FC<MapTileProgressProps> = ({
  label,
  completed,
  total,
  compact = false,
  className = '',
}) => {
  const safeTotal = Math.max(0, total);
  const safeCompleted = safeTotal > 0 ? Math.max(0, Math.min(completed, safeTotal)) : 0;
  const indeterminate = safeTotal === 0;
  const percent = indeterminate
    ? null
    : Math.max(0, Math.min(100, Math.round((safeCompleted / safeTotal) * 100)));
  const valueText = indeterminate
    ? 'Preparing map tiles'
    : `${safeCompleted} of ${safeTotal} map tiles downloaded`;

  return (
    <div
      data-testid="map-tile-progress"
      role="progressbar"
      aria-label="Map tile download progress"
      aria-valuemin={0}
      aria-valuemax={safeTotal || undefined}
      aria-valuenow={indeterminate ? undefined : safeCompleted}
      aria-valuetext={valueText}
      className={`relative isolate overflow-hidden rounded-lg border border-cyan-300/25 bg-[#050b12]/95 px-3 py-2 text-slate-200 shadow-[0_16px_40px_-18px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md ${
        compact ? 'w-full' : 'w-[340px] max-w-[calc(100vw-24px)]'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-200/70 to-transparent"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-px bg-cyan-300/60"
      />

      <div className="flex items-center gap-2">
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-300/60 motion-reduce:animate-none" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.9)]" />
        </span>
        <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-cyan-100">Map tiles</span>
        <span className="rounded border border-cyan-300/20 bg-cyan-300/[0.06] px-1 py-px font-mono text-[7px] uppercase tracking-[0.1em] text-cyan-200/75">
          {indeterminate ? 'sync' : 'live'}
        </span>
        <span className="ml-auto font-mono text-[10px] font-bold tabular-nums text-cyan-200">
          {percent !== null ? `${percent}%` : '···'}
        </span>
      </div>

      <div className="mt-1 flex min-w-0 items-center gap-2">
        <span className="min-w-0 truncate text-[10.5px] font-medium text-white/85">{label}</span>
        <span className="ml-auto shrink-0 font-mono text-[8.5px] uppercase tracking-[0.08em] text-slate-500">
          {indeterminate ? 'preparing' : `${safeCompleted}/${safeTotal}`}
        </span>
      </div>

      <div className="mt-1.5 h-2 overflow-hidden rounded-full border border-white/10 bg-black/60 shadow-[inset_0_1px_2px_rgba(0,0,0,0.85)]">
        <div
          className={`relative h-full overflow-hidden rounded-full bg-gradient-to-r from-cyan-500 via-cyan-300 to-emerald-300 shadow-[0_0_10px_rgba(34,211,238,0.7)] transition-[width] duration-300 ease-out ${
            indeterminate ? 'animate-pulse' : ''
          }`}
          style={{ width: indeterminate ? '38%' : `${percent ?? 0}%` }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-55 [background:repeating-linear-gradient(90deg,transparent_0px,transparent_9px,rgba(5,11,18,0.55)_9px,rgba(5,11,18,0.55)_11px)]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 animate-shimmer bg-gradient-to-r from-transparent via-white/55 to-transparent"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-px bg-white/90 shadow-[0_0_8px_rgba(255,255,255,0.9)]"
          />
        </div>
      </div>

      {!compact && (
        <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[8px] uppercase tracking-[0.12em] text-slate-500">
          <span>Downloading map imagery</span>
          <span>{indeterminate ? 'checking the cache' : `${safeCompleted} of ${safeTotal} tiles`}</span>
        </div>
      )}
    </div>
  );
};

export default MapTileProgress;
