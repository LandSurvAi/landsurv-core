import { Sparkles } from 'lucide-react';
import {
  RAW_REPLAY_GROUND_UPSCALE_WARNING,
  groundUpscaleKeyError,
} from '../../services/rawReplay/groundUpscale';
import { SectionChip } from '../common/SectionChip';
import type { RawReplayController } from './useRawReplayController';

interface RawReplayGroundUpscaleControlProps {
  controller: RawReplayController;
  /** Optional personal Gemini key; missing/demo keys disable the action. */
  apiKey?: string;
}

/**
 * Experimental opt-in for regenerating the draped ground raster with Gemini.
 * Nothing is sent until the user presses the button, and the original texture
 * stays one toggle click away.
 */
export default function RawReplayGroundUpscaleControl({
  controller,
  apiKey,
}: RawReplayGroundUpscaleControlProps) {
  const {
    showBasemap,
    aiGroundUpscaleStatus,
    aiGroundUpscaleEnabled,
    setAiGroundUpscaleEnabled,
    aiGroundUpscaleMessage,
    aiGroundUpscaleDataUrl,
    requestAiGroundUpscale,
  } = controller;

  const running = aiGroundUpscaleStatus === 'running';
  const keyError = groundUpscaleKeyError(apiKey);
  const unavailable = !showBasemap || Boolean(keyError);

  return (
    <div className="relative overflow-hidden rounded-lg border border-white/[0.08] bg-[#060b12] py-2.5 pl-3.5 pr-2.5">
      <SectionChip color="#a78bfa" />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[9px] font-bold uppercase tracking-[0.13em] text-slate-200">
          AI Ground Upscale
        </span>
        <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[7px] font-semibold uppercase tracking-[0.12em] text-slate-400">
          Experimental
        </span>
      </div>
      <p className="mt-1 text-[8.5px] leading-4 text-slate-500">
        {RAW_REPLAY_GROUND_UPSCALE_WARNING}
      </p>

      <button
        type="button"
        onClick={requestAiGroundUpscale}
        disabled={running || unavailable}
        title={
          keyError
            ?? (!showBasemap
              ? 'Enable the background map before upscaling its ground image.'
              : 'Regenerate the draped ground raster with AI detail restoration')
        }
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-white/15 bg-white/[0.05] px-2 py-1.5 text-[9.5px] font-semibold text-slate-200 transition hover:border-white/25 hover:bg-white/[0.10] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Sparkles className={`h-3 w-3 text-slate-300 ${running ? 'animate-pulse' : ''}`} />
        {running
          ? 'Upscaling ground image…'
          : aiGroundUpscaleStatus === 'ready'
            ? 'Regenerate AI ground image'
            : 'Upscale ground image'}
      </button>

      {aiGroundUpscaleDataUrl && (
        <label className="mt-2 flex cursor-pointer items-center justify-between gap-2 text-[9.5px] text-slate-400">
          <span>Use AI ground texture</span>
          <input
            type="checkbox"
            checked={aiGroundUpscaleEnabled}
            onChange={event => setAiGroundUpscaleEnabled(event.target.checked)}
            className="h-4 w-4 accent-slate-200"
            aria-label="Use AI ground texture"
          />
        </label>
      )}

      {aiGroundUpscaleMessage && (
        <p
          className={`mt-2 text-[8.5px] leading-4 ${
            aiGroundUpscaleStatus === 'error'
              ? 'text-rose-300/90'
              : aiGroundUpscaleStatus === 'ready'
                ? 'text-emerald-300/85'
                : 'text-slate-400'
          }`}
          role={aiGroundUpscaleStatus === 'error' ? 'alert' : undefined}
        >
          {aiGroundUpscaleMessage}
        </p>
      )}

      {keyError && aiGroundUpscaleStatus !== 'running' && (
        <p className="mt-1.5 text-[8.5px] leading-4 text-slate-500">{keyError}</p>
      )}
    </div>
  );
}
