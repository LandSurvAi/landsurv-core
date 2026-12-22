import React, { useEffect, useSyncExternalStore } from 'react';
import { SectionChip } from '../common/SectionChip';
import { TwistIcon } from './TwistIcon';
import {
  getSurfaceOverviewActions,
  getSurfaceOverviewSnapshot,
  subscribeSurfaceOverview,
} from './surfaceOverviewBridge';

const CHIP_CARD = 'relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#070d16]/95 py-2.5 pl-4 pr-3';
const LABEL = 'block text-[9px] font-bold uppercase tracking-[0.13em] text-slate-300';
const BUTTON = 'rounded-md border border-white/12 bg-white/[0.03] px-2 py-1 text-[9.5px] font-medium text-slate-300 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-40';
const modeButton = (active: boolean): string =>
  `rounded-md border px-2.5 py-1 text-[9.5px] font-semibold transition-colors ${
    active
      ? 'border-white/25 bg-white/[0.12] text-white'
      : 'border-white/12 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:bg-white/[0.08] hover:text-white'
  }`;

export type RawReplaySurfaceOverviewOpenMode = 'floating' | 'chat' | 'toolshelf';

/**
 * Request the standard standalone A2UI placement from a Raw Replay scene.
 * App owns the Floating / Chat / Toolshelf state, so this stays a request
 * rather than a second, scene-local docking implementation.
 */
export const RAW_REPLAY_SURFACE_OVERVIEW_OPEN_EVENT = 'landsurv:raw-replay-surface-overview-open';

export function openRawReplaySurfaceOverviewSurface(
  mode: RawReplaySurfaceOverviewOpenMode = 'floating',
): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ mode: RawReplaySurfaceOverviewOpenMode }>(
      RAW_REPLAY_SURFACE_OVERVIEW_OPEN_EVENT,
      { detail: { mode } },
    ),
  );
}

export const RawReplaySurfaceOverviewSurface: React.FC = () => {
  const snapshot = useSyncExternalStore(
    subscribeSurfaceOverview,
    getSurfaceOverviewSnapshot,
    getSurfaceOverviewSnapshot,
  );
  const actions = getSurfaceOverviewActions();
  const statsReady = snapshot.active && snapshot.minZ != null && snapshot.maxZ != null;
  const minZ = snapshot.minZ ?? 0;
  const maxZ = snapshot.maxZ ?? 0;

  // Opening the overview means inspecting it orthographically; enter the
  // locked plan once the Raw Replay scene is available.
  useEffect(() => {
    if (!snapshot.active) return;
    getSurfaceOverviewActions()?.enterOverview();
  }, [snapshot.active]);

  return (
    <div data-testid="a2ui-raw-replay-surface-overview" className="space-y-2.5 p-2.5 text-slate-200">
      <div className="flex items-start justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.15em] text-slate-100">
            Surface Review
            <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-px text-[7.5px] font-semibold tracking-normal text-slate-400">
              Review only
            </span>
          </div>
          <div className="mt-0.5 truncate text-[9.5px] text-slate-400">
            {snapshot.active ? snapshot.fileName ?? 'Raw field record' : 'No Raw Replay session'}
          </div>
        </div>
        <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-px text-[7.5px] font-semibold tracking-normal text-slate-400">
          A2UI
        </span>
      </div>

      {!snapshot.active ? (
        <div className={CHIP_CARD}>
          <SectionChip color="summary" />
          <p className="text-[10px] leading-4 text-slate-400">
            Open a Raw Replay field record to inspect its review surface. This overview docks in the tool shelf, keeps live stats, and controls orthographic plan inspection without covering the 3D view.
          </p>
        </div>
      ) : !statsReady ? (
        <div className={CHIP_CARD}>
          <SectionChip color="summary" />
          <p className="text-[10px] leading-4 text-slate-400">
            This field record has no review surface yet. Replay at least three located shots, then reopen the overview.
          </p>
        </div>
      ) : (
        <>
          <div className={`${CHIP_CARD} space-y-2`}>
            <SectionChip color="summary" />
            <div className={LABEL}>Surface Statistics</div>
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-md border border-white/[0.08] bg-black/25 px-1.5 py-1.5">
                <div className="font-mono text-[12px] font-semibold text-slate-100">
                  {snapshot.inSurface.toLocaleString()}
                </div>
                <div className="text-[7.5px] uppercase tracking-wide text-slate-500">In surface</div>
              </div>
              <div className="rounded-md border border-white/[0.08] bg-black/25 px-1.5 py-1.5">
                <div className="font-mono text-[12px] font-semibold text-slate-100">{snapshot.cuts.toLocaleString()}</div>
                <div className="text-[7.5px] uppercase tracking-wide text-slate-500">Trimmed</div>
              </div>
              <div className="rounded-md border border-white/[0.08] bg-black/25 px-1.5 py-1.5">
                <div className="font-mono text-[11px] font-semibold text-slate-100">
                  {minZ.toFixed(1)}–{maxZ.toFixed(1)}
                </div>
                <div className="text-[7.5px] uppercase tracking-wide text-slate-500">
                  Z ({snapshot.unitLabel})
                </div>
              </div>
            </div>
            <p className="text-[8.5px] leading-4 text-slate-500">
              For checking the field record only. Build design or machine-control surfaces from contours and surveyed breaklines.
            </p>
          </div>

          <div className={CHIP_CARD}>
            <SectionChip color="table" />
            <div className={LABEL}>Plan Camera</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => actions?.enterOverview()}
                className={modeButton(snapshot.overviewMode)}
                aria-pressed={snapshot.overviewMode}
                title="Lock the camera to the orthographic top view"
              >
                Top Ortho
              </button>
              <button type="button" onClick={() => actions?.northUp()} className={BUTTON}>
                North Up
              </button>
              <button
                type="button"
                onClick={() => actions?.spinBy(-Math.PI / 12)}
                className={`${BUTTON} inline-flex items-center gap-1`}
                title="Twist the orthographic view left by 15 degrees"
              >
                <TwistIcon direction="left" className="h-3 w-3" />
                Twist 15°
              </button>
              <button
                type="button"
                onClick={() => actions?.spinBy(Math.PI / 12)}
                className={`${BUTTON} inline-flex items-center gap-1`}
                title="Twist the orthographic view right by 15 degrees"
              >
                <TwistIcon direction="right" className="h-3 w-3" />
                Twist 15°
              </button>
            </div>
            <p className="mt-1.5 text-[8.5px] leading-4 text-slate-500">
              {snapshot.overviewMode
                ? 'Orthographic plan locked. Drag horizontally or vertically to orbit.'
                : snapshot.isOrtho
                  ? 'Orthographic projection, free tilt. Press Top Ortho to lock the plan.'
                  : 'Perspective view. Press Top Ortho to lock the plan.'}
            </p>
          </div>

          <div className={`${CHIP_CARD} space-y-2`}>
            <SectionChip color="brand" />
            <div className={LABEL}>Elevation Hull Trim</div>
            {!snapshot.reviewOpen ? (
              <button
                type="button"
                onClick={() => actions?.openReview()}
                className="w-full rounded-md bg-slate-100 px-2.5 py-1.5 text-[10px] font-semibold text-slate-950 transition-colors hover:bg-white"
              >
                Start Surface Review
              </button>
            ) : (
              <div className="space-y-2">
                <label className="block text-[9.5px] text-slate-400">
                  <span className="flex items-center justify-between">
                    <span>Hull elevation</span>
                    <span className="font-mono text-slate-100">
                      {snapshot.planeZ.toFixed(2)} {snapshot.unitLabel}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={minZ - snapshot.pad}
                    max={maxZ + snapshot.pad}
                    step={snapshot.step}
                    value={snapshot.planeZ}
                    onChange={event => actions?.setPlaneZ(Number(event.target.value))}
                    className="mt-1 h-1 w-full cursor-pointer accent-slate-200"
                    aria-label="Review hull elevation"
                  />
                </label>

                <label className="block text-[9.5px] text-slate-400">
                  <span className="flex items-center justify-between">
                    <span>Pull influence</span>
                    <span className="font-mono text-slate-100">
                      {Math.round(snapshot.weight * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={snapshot.weight}
                    onChange={event => actions?.setWeight(Number(event.target.value))}
                    className="mt-1 h-1 w-full cursor-pointer accent-slate-200"
                    aria-label="Hull pull influence weight"
                  />
                </label>

                <div className="flex items-center justify-between rounded-md border border-white/[0.08] bg-black/25 px-2.5 py-1 font-mono text-[9px] text-slate-400">
                  <span>Trim band</span>
                  <span className="text-slate-200">
                    ±{snapshot.bandUnits.toFixed(2)} {snapshot.unitLabel}
                  </span>
                </div>

                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => actions?.cutBand()}
                    disabled={snapshot.inSurface === 0}
                    className="flex-1 rounded-md bg-slate-100 px-2 py-1.5 text-[10px] font-semibold text-slate-950 transition-colors hover:bg-white disabled:opacity-40"
                  >
                    Cut Band Points
                  </button>
                  <button
                    type="button"
                    onClick={() => actions?.undo()}
                    disabled={snapshot.removed === 0}
                    className={BUTTON}
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => actions?.reset()}
                    disabled={snapshot.cuts === 0}
                    className={BUTTON}
                  >
                    Reset
                  </button>
                </div>

                {snapshot.removed > 0 && (
                  <div className="text-[9px] text-slate-400">
                    Last sweep cut {snapshot.removed} shot{snapshot.removed === 1 ? '' : 's'}.
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => actions?.closeReview()}
                  className="w-full rounded-md border border-white/12 bg-white/[0.02] px-2 py-1 text-[9.5px] text-slate-300 transition-colors hover:border-white/25 hover:bg-white/[0.06] hover:text-white"
                >
                  Close Surface Review
                </button>
              </div>
            )}

            <p className="text-[8.5px] leading-4 text-slate-500">
              Drag the hull in the 3D scene through a height band, or adjust the slider and cut the band. Trimmed shots still replay with the pole resting on the interpolated surface.
            </p>
          </div>
        </>
      )}
    </div>
  );
};

export default RawReplaySurfaceOverviewSurface;
