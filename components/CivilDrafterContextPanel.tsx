/**
 * Civil Drafter context management — A2UI surface.
 *
 * Shows the live context-window budget meter and embeds the unified
 * AgentTuningPanel so Settings, DevOps Global, and this A2UI surface all
 * share one authoritative set of Router, Visual QA, and Civil Drafter
 * controls.
 */

import React, { useId } from 'react';
import { Gauge } from 'lucide-react';
import {
  type CivilDrafterContextVolume,
  EMPTY_CIVIL_DRAFTER_CONTEXT_VOLUME,
} from '../services/civilDrafterContextConfig.ts';
import AgentTuningPanel from './AgentTuningPanel.tsx';

interface Props {
  volume?: CivilDrafterContextVolume;
  modelName?: string;
}

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const estimateTextTokens = (chars: number): number => Math.ceil(chars / 4);

const estimateModelWindow = (modelName?: string): number => {
  const normalized = modelName?.toLowerCase() ?? '';
  if (normalized.includes('claude')) return 200_000;
  return 1_000_000;
};

export const CivilDrafterContextPanel: React.FC<Props> = ({
  volume = EMPTY_CIVIL_DRAFTER_CONTEXT_VOLUME,
  modelName,
}) => {
  const idPrefix = useId();
  const fixedTokens = estimateTextTokens(volume.fixedTextChars);
  const retainedTokens = estimateTextTokens(volume.retainedTextChars);
  const estimatedTextTokens = fixedTokens + retainedTokens;
  const modelWindow = estimateModelWindow(modelName);
  const windowPercent = Math.min(100, (estimatedTextTokens / modelWindow) * 100);
  const growthPercent = Math.min(
    100,
    Math.max(
      windowPercent,
      (Math.log10(Math.max(retainedTokens, 1)) / Math.log10(modelWindow)) * 100,
    ),
  );
  const meterTone =
    windowPercent >= 85
      ? 'bg-rose-400'
      : windowPercent >= 60
        ? 'bg-amber-400'
        : 'bg-fuchsia-400';

  return (
    <div data-testid="civil-drafter-context-surface" className="space-y-3 text-slate-200">
      <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] pb-3">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/25 bg-fuchsia-400/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-fuchsia-300">
            <Gauge className="h-3 w-3" />
            Civil Drafter
          </span>
          <h2 className="mt-1.5 text-sm font-semibold text-white">Context budget &amp; tuning</h2>
          <p className="mt-1 text-[11px] leading-snug text-slate-400">
            Keep each drafting request fast and inside the model window by controlling
            conversation history, point payloads, Visual QA frames, and router behavior.
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-emerald-400/20 bg-emerald-400/[0.08] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-emerald-300">
          Applies next request
        </span>
      </div>

      <section
        aria-labelledby={`${idPrefix}-budget-heading`}
        className="rounded-xl border border-fuchsia-400/20 bg-fuchsia-400/[0.04] p-3"
      >
        <div className="flex items-center justify-between gap-3">
          <h3
            id={`${idPrefix}-budget-heading`}
            className="text-[10px] font-bold uppercase tracking-[0.14em] text-fuchsia-200"
          >
            Tracked context volume
          </h3>
          <span className="font-mono text-[11px] text-fuchsia-300">
            ~{estimatedTextTokens.toLocaleString()} text tokens
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Estimated context window usage"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(windowPercent)}
          className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.08]"
          title={`Estimated usage: ${windowPercent.toFixed(1)}% of the model text window`}
        >
          <div
            className={`h-full rounded-full transition-all duration-500 ${meterTone}`}
            style={{ width: `${growthPercent}%` }}
          />
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-slate-500">
          <span>
            {windowPercent.toFixed(windowPercent < 1 ? 2 : 1)}% of ~
            {(modelWindow / 1000).toLocaleString()}k
          </span>
          <span>
            {volume.retainedTurns} retained turn{volume.retainedTurns === 1 ? '' : 's'}
          </span>
        </div>

        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[10.5px]">
          <dt className="text-slate-500">Fixed file baseline</dt>
          <dd className="text-right font-mono text-slate-200">
            ~{fixedTokens.toLocaleString()} tok
          </dd>
          <dt className="text-slate-500">Conversation growth</dt>
          <dd className="text-right font-mono text-fuchsia-300">
            +~{retainedTokens.toLocaleString()} tok
          </dd>
          <dt className="text-slate-500">Retained imagery</dt>
          <dd className="text-right font-mono text-slate-200">
            {volume.retainedImageCount} / {formatBytes(volume.retainedImageBytes)}
          </dd>
          <dt className="text-slate-500">Last request</dt>
          <dd className="text-right font-mono text-slate-200">
            ~{estimateTextTokens(volume.lastRequestTextChars).toLocaleString()} tok
            {volume.lastRequestImageCount > 0
              ? ` + ${volume.lastRequestImageCount} img`
              : ''}
          </dd>
        </dl>

        {volume.resetCount > 0 && (
          <p className="mt-2 text-[10px] text-emerald-300">
            Context dropped {volume.resetCount} time
            {volume.resetCount === 1 ? '' : 's'} this session.
          </p>
        )}
        <p className="mt-2 text-[10px] leading-snug text-slate-500">
          Estimate only: text uses ~4 characters per token. The bar is log-scaled so early
          growth stays visible. Image bytes are separate because vision tokenization varies
          by model and resolution.
        </p>
      </section>

      <AgentTuningPanel mode="local" />
    </div>
  );
};

export default CivilDrafterContextPanel;
