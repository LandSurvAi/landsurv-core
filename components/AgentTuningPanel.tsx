/**
 * Agent Tuning — Visual QA and Civil Drafter.
 *
 * The same controls render in two places:
 *   • Settings → Developer / Testing (mode="local"): saved to this browser and
 *     applied on the next draw, for fast iteration against a loaded file.
 *   • DevOps → Global (mode="global"): pushed to the server-authoritative
 *     global_settings row so every browser inherits the same defaults.
 *
 * Local overrides always win over the world-wide defaults; clearing them falls
 * back to the published values.
 */

import React, { useEffect, useState } from 'react';
import { Gauge, RotateCcw, Upload } from 'lucide-react';
import {
  AI_REVIEW_MODE_LABELS,
  type AiReviewMode,
  CACP_AUTO_HANDOFF_LABELS,
  CACP_PROMPT_MODE_LABELS,
  type CacpAutoHandoffMode,
  type CacpPromptMode,
  type CivilDrafterContextConfig,
  DRAFTER_THINKING_LEVEL_LABELS,
  type DrafterThinkingLevel,
  VISUAL_QA_RESOLUTION_LABELS,
  type VisualQaResolution,
  VISION_TRIGGER_MODE_LABELS,
  type VisionTriggerMode,
  getCivilDrafterTuningSource,
  loadCivilDrafterContextConfig,
  normalizeCivilDrafterContextConfig,
  resetCivilDrafterLocalConfig,
  setCivilDrafterContextConfig,
} from '../services/civilDrafterContextConfig.ts';

export interface AgentTuningPanelProps {
  mode?: 'local' | 'global';
  /** Published world config when mode="global". */
  globalConfig?: Partial<CivilDrafterContextConfig> | null;
  onPushGlobal?: (config: CivilDrafterContextConfig) => void | Promise<void>;
  saving?: boolean;
  error?: string | null;
  flash?: string | null;
  className?: string;
}

const PRESETS: Record<'fast' | 'balanced' | 'max', Partial<CivilDrafterContextConfig>> = {
  fast: {
    deterministicPointDrafting: true,
    aiReviewMode: 'fast',
    aiReviewBudgetSec: 30,
    visionTriggerMode: 'road-only',
    visualQaResolution: 'compact',
    maxCorridorFrames: 2,
    maxZoneFrames: 0,
    maxDetailFrames: 0,
    attachPassBAerial: false,
    maxPassBFrames: 0,
    enableDraftInspection: false,
    maxRoadTurns: 1,
    enableRoadCritic: false,
    drafterThinkingLevel: 'low',
    compactPointContext: true,
    runSynthesisQa: false,
    useDraftingLessons: false,
    groundingTimeoutMs: 1500,
    cacpPromptMode: 'compact',
  },
  balanced: {
    deterministicPointDrafting: true,
    aiReviewMode: 'balanced',
    aiReviewBudgetSec: 120,
    visionTriggerMode: 'road-only',
    visualQaResolution: 'standard',
    maxCorridorFrames: 3,
    maxZoneFrames: 1,
    maxDetailFrames: 0,
    attachPassBAerial: true,
    maxPassBFrames: 1,
    enableDraftInspection: false,
    maxRoadTurns: 2,
    enableRoadCritic: false,
    drafterThinkingLevel: 'medium',
    compactPointContext: true,
    runSynthesisQa: false,
    useDraftingLessons: true,
    groundingTimeoutMs: 2500,
    cacpPromptMode: 'compact',
  },
  max: {
    deterministicPointDrafting: false,
    aiReviewMode: 'thorough',
    aiReviewBudgetSec: 300,
    visionTriggerMode: 'all-draws',
    visualQaResolution: 'high',
    maxCorridorFrames: 6,
    maxZoneFrames: 6,
    maxDetailFrames: 4,
    attachPassBAerial: true,
    maxPassBFrames: 6,
    enableDraftInspection: true,
    maxRoadTurns: 8,
    enableRoadCritic: true,
    drafterThinkingLevel: 'high',
    compactPointContext: false,
    runSynthesisQa: true,
    useDraftingLessons: true,
    groundingTimeoutMs: 4000,
    cacpPromptMode: 'full',
  },
};

const Slider: React.FC<{
  id: string;
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}> = ({ id, label, hint, value, min, max, step = 1, suffix, disabled, onChange }) => (
  <div>
    <div className="flex items-center justify-between gap-2">
      <label htmlFor={id} className="text-[11.5px] font-medium text-gray-200 light-theme:text-gray-800">
        {label}
      </label>
      <output htmlFor={id} className="font-mono text-[11px] text-fuchsia-500">
        {value}{suffix ? ` ${suffix}` : ''}
      </output>
    </div>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={event => onChange(parseInt(event.target.value, 10))}
      className="mt-1 w-full accent-fuchsia-500 disabled:opacity-40"
    />
    <p className="mt-0.5 text-[10px] leading-snug text-gray-400 light-theme:text-gray-600">{hint}</p>
  </div>
);

const Toggle: React.FC<{
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}> = ({ id, label, hint, checked, disabled, onChange }) => (
  <label htmlFor={id} className="flex cursor-pointer items-start gap-2.5 select-none">
    <input
      id={id}
      type="checkbox"
      role="switch"
      aria-checked={checked}
      checked={checked}
      disabled={disabled}
      onChange={event => onChange(event.target.checked)}
      className="mt-0.5 h-4 w-4 rounded accent-fuchsia-500 disabled:opacity-40"
    />
    <span className="min-w-0">
      <span className="block text-[11.5px] font-medium text-gray-200 light-theme:text-gray-800">{label}</span>
      {hint ? (
        <span className="mt-0.5 block text-[10px] leading-snug text-gray-400 light-theme:text-gray-600">{hint}</span>
      ) : null}
    </span>
  </label>
);

export const AgentTuningPanel: React.FC<AgentTuningPanelProps> = ({
  mode = 'local',
  globalConfig,
  onPushGlobal,
  saving = false,
  error,
  flash,
  className = '',
}) => {
  const isGlobal = mode === 'global';
  const [config, setConfig] = useState<CivilDrafterContextConfig>(() =>
    isGlobal
      ? normalizeCivilDrafterContextConfig(globalConfig ?? {})
      : loadCivilDrafterContextConfig(),
  );
  const [source, setSource] = useState(() => getCivilDrafterTuningSource());
  const [pushing, setPushing] = useState(false);
  const [applied, setApplied] = useState(false);

  // A pull or a push from another admin changes the published object; reload
  // the draft so the console never edits a stale world config.
  useEffect(() => {
    if (isGlobal) {
      setConfig(normalizeCivilDrafterContextConfig(globalConfig ?? {}));
    }
  }, [isGlobal, globalConfig]);

  const update = (patch: Partial<CivilDrafterContextConfig>) => {
    const next = normalizeCivilDrafterContextConfig({ ...config, ...patch });
    setConfig(next);
    if (!isGlobal) {
      setCivilDrafterContextConfig(next);
      setSource('local');
    }
  };

  const applyPreset = (preset: keyof typeof PRESETS) => update(PRESETS[preset]);

  const resetLocal = () => {
    const next = resetCivilDrafterLocalConfig();
    setConfig(next);
    setSource(getCivilDrafterTuningSource());
  };

  const applyLocally = () => {
    setCivilDrafterContextConfig(config);
    setSource('local');
    setApplied(true);
    window.setTimeout(() => setApplied(false), 2000);
  };

  const push = async () => {
    if (!onPushGlobal) return;
    setPushing(true);
    try {
      await onPushGlobal(config);
    } finally {
      setPushing(false);
    }
  };

  const busy = saving || pushing;
  const sourceLabel = isGlobal
    ? 'World-wide default'
    : source === 'local'
      ? 'Local override'
      : source === 'global'
        ? 'World default'
        : 'Factory default';

  return (
    <section
      data-testid="agent-tuning-panel"
      className={`rounded-xl border border-gray-600 bg-gray-800/60 p-4 text-gray-200 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-800 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-500/30 bg-fuchsia-500/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-fuchsia-400">
            <Gauge className="h-3 w-3" />
            Agent tuning
          </span>
          <h3 className="mt-1.5 text-sm font-semibold text-gray-100 light-theme:text-gray-900">
            Router, Visual QA &amp; Civil Drafter
          </h3>
          <p className="mt-1 text-[11px] leading-snug text-gray-400 light-theme:text-gray-600">
            Tune speed vs. depth: when Visual QA fires, Pass B aerial frames, model thinking
            effort, road acceptance/critic turns, grounding timeouts, and CACP handoff rules.
            Changes apply on the next turn.
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-gray-300 light-theme:border-gray-300 light-theme:bg-gray-100 light-theme:text-gray-600">
          {sourceLabel}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-gray-500">Presets</span>
        {([
          ['fast', 'Fast'],
          ['balanced', 'Balanced'],
          ['max', 'Max accuracy'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => applyPreset(id)}
            className="rounded-full border border-gray-600 bg-gray-700/60 px-2.5 py-1 text-[10px] font-semibold text-gray-200 transition-colors hover:border-fuchsia-400/50 hover:text-white light-theme:border-gray-300 light-theme:bg-gray-100 light-theme:text-gray-700"
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-gray-600/80 bg-gray-900/30 p-3 light-theme:border-gray-300 light-theme:bg-gray-50">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-400">Visual QA</h4>
            <span className="text-[9px] text-gray-500">Capture cost</span>
          </div>

          <div>
            <label htmlFor="agent-tuning-vision-trigger" className="text-[11.5px] font-medium text-gray-200 light-theme:text-gray-800">
              Vision trigger mode
            </label>
            <select
              id="agent-tuning-vision-trigger"
              value={config.visionTriggerMode}
              onChange={event =>
                update({ visionTriggerMode: event.target.value as VisionTriggerMode })
              }
              className="mt-1 w-full rounded-md border border-gray-600 bg-gray-900 px-2 py-1.5 text-[11px] text-gray-100 focus:border-fuchsia-400 focus:outline-none light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
            >
              {(Object.keys(VISION_TRIGGER_MODE_LABELS) as VisionTriggerMode[]).map(trigger => (
                <option key={trigger} value={trigger}>
                  {VISION_TRIGGER_MODE_LABELS[trigger]}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10px] leading-snug text-gray-400 light-theme:text-gray-600">
              Off by default. Choose Roads &amp; corridors or All drawing turns to turn Visual QA on;
              roads-only still skips image renders for point-to-feature draws so they finish quickly.
            </p>
          </div>

          <div>
            <label htmlFor="agent-tuning-resolution" className="text-[11.5px] font-medium text-gray-200 light-theme:text-gray-800">
              Frame resolution
            </label>
            <select
              id="agent-tuning-resolution"
              value={config.visualQaResolution}
              onChange={event =>
                update({ visualQaResolution: event.target.value as VisualQaResolution })
              }
              className="mt-1 w-full rounded-md border border-gray-600 bg-gray-900 px-2 py-1.5 text-[11px] text-gray-100 focus:border-fuchsia-400 focus:outline-none light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
            >
              {(Object.keys(VISUAL_QA_RESOLUTION_LABELS) as VisualQaResolution[]).map(resolution => (
                <option key={resolution} value={resolution}>
                  {VISUAL_QA_RESOLUTION_LABELS[resolution]}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10px] leading-snug text-gray-400 light-theme:text-gray-600">
              Higher resolution reads pavement edges better but multiplies capture time and image tokens.
            </p>
          </div>

          <Slider
            id="agent-tuning-corridor"
            label="Corridor sweep frames"
            hint="Overlapping road-run frames. 2 is fast; 4–6 covers long corridors in detail."
            value={config.maxCorridorFrames}
            min={2}
            max={6}
            onChange={value => update({ maxCorridorFrames: value })}
          />
          <Slider
            id="agent-tuning-zone"
            label="Density zone frames"
            hint="Close-ups of the busiest grid cells. 0 relies on the overview and corridor sweep only."
            value={config.maxZoneFrames}
            min={0}
            max={6}
            onChange={value => update({ maxZoneFrames: value })}
          />
          <Slider
            id="agent-tuning-detail"
            label="Detail frames"
            hint="Tight zooms on the busiest clusters. 0 keeps point and road draws lean."
            value={config.maxDetailFrames}
            min={0}
            max={4}
            onChange={value => update({ maxDetailFrames: value })}
          />

          <div className="space-y-2 border-t border-gray-700/70 pt-2.5 light-theme:border-gray-200">
            <Toggle
              id="agent-tuning-pass-b"
              label="Attach Google Maps sanity-check frame"
              hint="Fetches a fast Google Maps hybrid image strictly for visual sanity checking (never synthesizes or traces from imagery)."
              checked={config.attachPassBAerial}
              onChange={value => update({ attachPassBAerial: value })}
            />
            <Slider
              id="agent-tuning-pass-b-frames"
              label="Max Pass B aerial frames"
              hint="Caps matched background frames when Pass B is enabled (1 = overview only)."
              value={config.maxPassBFrames}
              min={0}
              max={8}
              disabled={!config.attachPassBAerial}
              onChange={value => update({ maxPassBFrames: value })}
            />
            <div>
              <label htmlFor="agent-tuning-ai-review" className="text-[11.5px] font-medium text-gray-200 light-theme:text-gray-800">
                Post-draw AI review
              </label>
              <select
                id="agent-tuning-ai-review"
                value={config.aiReviewMode}
                onChange={event =>
                  update({ aiReviewMode: event.target.value as AiReviewMode })
                }
                className="mt-1 w-full rounded-md border border-gray-600 bg-gray-900 px-2 py-1.5 text-[11px] text-gray-100 focus:border-fuchsia-400 focus:outline-none light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
              >
                {(Object.keys(AI_REVIEW_MODE_LABELS) as AiReviewMode[]).map(mode => (
                  <option key={mode} value={mode}>
                    {AI_REVIEW_MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] leading-snug text-gray-400 light-theme:text-gray-600">
                Every deterministic F2F draw is reviewed by Gemini 3.8 Flash (tiny system prompt, fast model).
                Fast is one short check; Balanced runs a few rounds with close-up frames; Thorough reviews
                complex sites deeply. The review is separate from the drafter chat model and thinking level.
              </p>
            </div>
            <Slider
              id="agent-tuning-ai-review-budget"
              label="AI review time budget"
              hint="Total time allowed for the post-draw AI review. Stops early when the drawing is clean."
              value={config.aiReviewBudgetSec}
              min={10}
              max={600}
              step={10}
              suffix="s"
              disabled={config.aiReviewMode === 'fast'}
              onChange={value => update({ aiReviewBudgetSec: value })}
            />
            <Toggle
              id="agent-tuning-draft-inspection"
              label="Post-draw draft inspection capture"
              hint="Renders a second geometry survey after drawing roads for HUD review."
              checked={config.enableDraftInspection}
              onChange={value => update({ enableDraftInspection: value })}
            />
          </div>
        </div>

        <div className="space-y-3 rounded-lg border border-gray-600/80 bg-gray-900/30 p-3 light-theme:border-gray-300 light-theme:bg-gray-50">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[10px] font-bold uppercase tracking-[0.14em] text-fuchsia-400">Civil Drafter &amp; Speed</h4>
            <span className="text-[9px] text-gray-500">Per draw</span>
          </div>

          <div>
            <label htmlFor="agent-tuning-thinking" className="text-[11.5px] font-medium text-gray-200 light-theme:text-gray-800">
              Drafter thinking level
            </label>
            <select
              id="agent-tuning-thinking"
              value={config.drafterThinkingLevel}
              onChange={event =>
                update({ drafterThinkingLevel: event.target.value as DrafterThinkingLevel })
              }
              className="mt-1 w-full rounded-md border border-gray-600 bg-gray-900 px-2 py-1.5 text-[11px] text-gray-100 focus:border-fuchsia-400 focus:outline-none light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
            >
              {(Object.keys(DRAFTER_THINKING_LEVEL_LABELS) as DrafterThinkingLevel[]).map(level => (
                <option key={level} value={level}>
                  {DRAFTER_THINKING_LEVEL_LABELS[level]}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10px] leading-snug text-gray-400 light-theme:text-gray-600">
              Controls reasoning depth on Gemini 3/4 drafter turns. Low eliminates long thinking pauses.
            </p>
          </div>

          <Toggle
            id="agent-tuning-enabled"
            label="Manage conversation context"
            hint="When off, every request keeps the full prior conversation and can exceed the model input limit."
            checked={config.enabled}
            onChange={value => update({ enabled: value })}
          />

          <Slider
            id="agent-tuning-road-turns"
            label="Road acceptance runs"
            hint="1 draws once (fastest). 2–3 adds a redraw check. 8 is the exhaustive road audit."
            value={config.maxRoadTurns}
            min={1}
            max={8}
            suffix="runs"
            disabled={!config.enabled}
            onChange={value => update({ maxRoadTurns: value })}
          />
          <Slider
            id="agent-tuning-grounding-timeout"
            label="Grounding timeout"
            hint="Max wait for parallel parcel, OSM, and RAG preflight calls before drafting proceeds."
            value={config.groundingTimeoutMs}
            min={500}
            max={5000}
            step={250}
            suffix="ms"
            onChange={value => update({ groundingTimeoutMs: value })}
          />
          <Slider
            id="agent-tuning-auto-reset"
            label="Auto-reset after"
            hint="Clears conversation memory once this many turns accumulate. 0 keeps memory until a draw resets it."
            value={config.autoResetTurns}
            min={0}
            max={20}
            suffix="turns"
            disabled={!config.enabled}
            onChange={value => update({ autoResetTurns: value })}
          />

          <div className="grid gap-2 sm:grid-cols-2">
            <Toggle
              id="agent-tuning-deterministic-f2f"
              label="Deterministic point engine (F2F)"
              checked={config.deterministicPointDrafting}
              onChange={value => update({ deterministicPointDrafting: value })}
            />
            <Toggle
              id="agent-tuning-fresh-context"
              label="Fresh context per draw"
              checked={config.freshContextPerDraw}
              disabled={!config.enabled}
              onChange={value => update({ freshContextPerDraw: value })}
            />
            <Toggle
              id="agent-tuning-point-db"
              label="Send point database"
              checked={config.includePointDatabase}
              disabled={!config.enabled}
              onChange={value => update({ includePointDatabase: value })}
            />
            <Toggle
              id="agent-tuning-compact-points"
              label="Compact point format"
              checked={config.compactPointContext}
              disabled={!config.enabled || !config.includePointDatabase}
              onChange={value => update({ compactPointContext: value })}
            />
            <Toggle
              id="agent-tuning-vision"
              label="Attach vision imagery"
              checked={config.attachVisionImagery}
              disabled={!config.enabled}
              onChange={value => update({ attachVisionImagery: value })}
            />
            <Toggle
              id="agent-tuning-lessons"
              label="Use RAG lessons"
              checked={config.useDraftingLessons}
              disabled={!config.enabled}
              onChange={value => update({ useDraftingLessons: value })}
            />
            <Toggle
              id="agent-tuning-parcel"
              label="Auto parcel grounding"
              checked={config.autoParcelGrounding}
              disabled={!config.enabled}
              onChange={value => update({ autoParcelGrounding: value })}
            />
            <Toggle
              id="agent-tuning-osm"
              label="Auto OSM grounding"
              checked={config.autoOsmGrounding}
              disabled={!config.enabled}
              onChange={value => update({ autoOsmGrounding: value })}
            />
            <Toggle
              id="agent-tuning-critic"
              label="Road critic model"
              checked={config.enableRoadCritic}
              disabled={!config.enabled || config.maxRoadTurns <= 1}
              onChange={value => update({ enableRoadCritic: value })}
            />
            <Toggle
              id="agent-tuning-qa"
              label="Imagery synthesis QA"
              checked={config.runSynthesisQa}
              disabled={!config.enabled}
              onChange={value => update({ runSynthesisQa: value })}
            />
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-gray-600/80 bg-gray-900/30 p-3 light-theme:border-gray-300 light-theme:bg-gray-50">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-400">Router &amp; CACP</h4>
          <span className="text-[9px] text-gray-500">Orchestration &amp; prompt size</span>
        </div>
        <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="agent-tuning-cacp-handoff" className="text-[11.5px] font-medium text-gray-200 light-theme:text-gray-800">
              CACP auto-handoff
            </label>
            <select
              id="agent-tuning-cacp-handoff"
              value={config.cacpAutoHandoff}
              onChange={event =>
                update({ cacpAutoHandoff: event.target.value as CacpAutoHandoffMode })
              }
              className="mt-1 w-full rounded-md border border-gray-600 bg-gray-900 px-2 py-1.5 text-[11px] text-gray-100 focus:border-fuchsia-400 focus:outline-none light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
            >
              {(Object.keys(CACP_AUTO_HANDOFF_LABELS) as CacpAutoHandoffMode[]).map(handoffMode => (
                <option key={handoffMode} value={handoffMode}>
                  {CACP_AUTO_HANDOFF_LABELS[handoffMode]}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10px] leading-snug text-gray-400 light-theme:text-gray-600">
              Controls whether mismatched specialist requests automatically hand off or stay on the active agent.
            </p>
          </div>
          <div>
            <label htmlFor="agent-tuning-cacp-prompt" className="text-[11.5px] font-medium text-gray-200 light-theme:text-gray-800">
              CACP peer catalog prompt
            </label>
            <select
              id="agent-tuning-cacp-prompt"
              value={config.cacpPromptMode}
              onChange={event =>
                update({ cacpPromptMode: event.target.value as CacpPromptMode })
              }
              className="mt-1 w-full rounded-md border border-gray-600 bg-gray-900 px-2 py-1.5 text-[11px] text-gray-100 focus:border-fuchsia-400 focus:outline-none light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
            >
              {(Object.keys(CACP_PROMPT_MODE_LABELS) as CacpPromptMode[]).map(promptMode => (
                <option key={promptMode} value={promptMode}>
                  {CACP_PROMPT_MODE_LABELS[promptMode]}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10px] leading-snug text-gray-400 light-theme:text-gray-600">
              Compact trims ~70% of peer-manifest prompt tokens on specialist agents; Off drops it completely.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-600/70 pt-3 light-theme:border-gray-300">
        <p className="text-[10px] leading-snug text-gray-400 light-theme:text-gray-600">
          {isGlobal
            ? 'Published defaults. A local override in Settings still wins on that browser.'
            : 'Saved to this browser. Publish world-wide defaults from DevOps → Global.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {isGlobal ? (
            <>
              <button
                type="button"
                onClick={applyLocally}
                className="rounded-md border border-gray-600 bg-gray-700/60 px-2.5 py-1.5 text-[10.5px] font-semibold text-gray-200 transition-colors hover:border-fuchsia-400/50 hover:text-white light-theme:border-gray-300 light-theme:bg-gray-100 light-theme:text-gray-700"
              >
                {applied ? 'Applied locally' : 'Apply to this browser'}
              </button>
              <button
                type="button"
                onClick={() => { void push(); }}
                disabled={busy || !onPushGlobal}
                className="inline-flex items-center gap-1.5 rounded-md border border-fuchsia-400/30 bg-fuchsia-500/15 px-2.5 py-1.5 text-[10.5px] font-semibold text-fuchsia-200 transition-colors hover:bg-fuchsia-500/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Upload className="h-3.5 w-3.5" />
                {pushing ? 'Pushing…' : 'Push to world'}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={resetLocal}
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-600 bg-gray-700/60 px-2.5 py-1.5 text-[10.5px] font-semibold text-gray-200 transition-colors hover:border-fuchsia-400/50 hover:text-white light-theme:border-gray-300 light-theme:bg-gray-100 light-theme:text-gray-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset local overrides
            </button>
          )}
        </div>
      </div>

      {error ? (
        <p className="mt-2 rounded-md border border-rose-400/25 bg-rose-500/10 px-2 py-1.5 text-[10px] text-rose-300">
          {error}
        </p>
      ) : null}
      {flash ? (
        <p className="mt-2 rounded-md border border-emerald-400/25 bg-emerald-500/10 px-2 py-1.5 text-[10px] text-emerald-300">
          {flash}
        </p>
      ) : null}
    </section>
  );
};

export default AgentTuningPanel;
