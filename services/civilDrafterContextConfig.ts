/**
 * Civil Drafter context-management configuration.
 *
 * The Civil Drafter chat re-sends its entire prior conversation on every turn
 * (the underlying SDK Chat objects retain history internally). With a large
 * point database and vision imagery attached to each draw request, that
 * history grows until a request exceeds the model's maximum *input* token
 * window and the API returns a 400. Back-to-back one-off requests
 * ("draw roads", then "draw treelines", then "draw driveway") should each be
 * able to run with a clean context instead of accumulating.
 *
 * This module holds the user-facing knobs (rendered by
 * components/CivilDrafterContextPanel.tsx) that let the host decide how much
 * context to carry between Civil Drafter turns, how large the Visual QA
 * captures are, and how much model self-review a drafting turn may spend.
 * The active config is published to `window.__civilDrafterContextConfig` and
 * mirrored to localStorage so it survives reloads.
 */

import { getGlobalSettings } from '../utils/globalSettings.ts';

export type VisualQaResolution = 'compact' | 'standard' | 'high';
export type VisionTriggerMode = 'road-only' | 'all-draws' | 'off';
export type DrafterThinkingLevel = 'low' | 'medium' | 'high' | 'auto';
export type AiReviewMode = 'fast' | 'balanced' | 'thorough';
export type CacpAutoHandoffMode = 'enforced' | 'advisory' | 'off';
export type CacpPromptMode = 'compact' | 'full' | 'off';

export interface CivilDrafterContextConfig {
  /** Master switch. When off, the host uses legacy behavior (full buildup). */
  enabled: boolean;
  /**
   * Rebuild the Civil Drafter chat (clearing conversation memory) before each
   * draw-intent message so every "draw X" request starts from a clean context:
   * system prompt + point database + imagery + this one instruction.
   */
  freshContextPerDraw: boolean;
  /**
   * Automatically clear conversation memory once this many Civil Drafter turns
   * have accumulated since the last reset. 0 disables the auto-reset.
   */
  autoResetTurns: number;
  /**
   * Embed the full point database block on every Civil Drafter turn. The loaded
   * file content is already baked into the system prompt, so turning this off
   * greatly reduces per-turn input size when the database is large.
   */
  includePointDatabase: boolean;
  /**
   * Serialize the per-turn point database compactly (no pretty-printed whitespace)
   * and skip duplicating it when the loaded raw file already supplies the same points.
   */
  compactPointContext: boolean;
  /**
   * Attach the multi-zoom Visual QA frames and NAIP aerial to draw-intent
   * messages. Images are token-expensive; turn off to keep requests small.
   */
  attachVisionImagery: boolean;

  // ── Drafting behaviour ────────────────────────────────────────────────────
  /**
   * Run the local deterministic Field-to-Finish (F2F) geometry engine first
   * when drawing standard coded features (roads, curbs, paint, driveways,
   * breaklines, fences) from survey points — instant, repeatable, zero-token.
   */
  deterministicPointDrafting: boolean;
  /** Query approved RAG lessons before a drafting turn. */
  useDraftingLessons: boolean;
  /** Pull county parcel frontage automatically when a draw turn has none. */
  autoParcelGrounding: boolean;
  /** Look up OSM road ways as grounding evidence for a road draw turn. */
  autoOsmGrounding: boolean;
  /** Deadline in ms for parallel pre-model grounding lookups (500–5000). */
  groundingTimeoutMs: number;
  /** Re-check the committed take against the background imagery raster. */
  runSynthesisQa: boolean;
  /**
   * Model redraw/confirmation budget for the road acceptance loop. The
   * deterministic review always runs; this only caps the expensive model turns.
   * 1 = draw once with no model redraws, 3 = first take + two checks.
   */
  maxRoadTurns: number;
  /** Run an independent critic model call on road acceptance retakes. */
  enableRoadCritic: boolean;
  /**
   * Depth of the AI pass that runs after the deterministic F2F draft:
   * fast = one short check (old behaviour), balanced = a few rounds with
   * close-up frames, thorough = deep multi-round review for complex sites.
   */
  aiReviewMode: AiReviewMode;
  /** Total time budget (seconds) for the post-draw AI review loop (10–600). */
  aiReviewBudgetSec: number;
  /** Reasoning effort for Civil Drafter / Roading turns on Gemini 3/4 models. */
  drafterThinkingLevel: DrafterThinkingLevel;

  // ── Visual QA ─────────────────────────────────────────────────────────────
  /** When Visual QA captures frames: roads only (fastest), all draws, or off. */
  visionTriggerMode: VisionTriggerMode;
  /** Raster size of each vision frame. */
  visualQaResolution: VisualQaResolution;
  /** Maximum overlapping corridor sweep frames (2–6). */
  maxCorridorFrames: number;
  /** Maximum density-zone frames (0–6). 0 disables zone frames. */
  maxZoneFrames: number;
  /** Maximum tight detail frames (0–4). 0 disables detail frames. */
  maxDetailFrames: number;
  /** Attach Pass B background aerial frames alongside Pass A geometry. */
  attachPassBAerial: boolean;
  /** Maximum Pass B matched aerial frames (0–8) when Pass B is enabled. */
  maxPassBFrames: number;
  /** Capture a post-draw Pass 2 inspection survey of the drafted geometry. */
  enableDraftInspection: boolean;
  // ── Router & CACP ─────────────────────────────────────────────────────────
  /** How CACP handles domain mismatches: auto-switch, advise only, or off. */
  cacpAutoHandoff: CacpAutoHandoffMode;
  /** Size of the CACP peer-skill catalog injected into agent system prompts. */
  cacpPromptMode: CacpPromptMode;
}

export interface CivilDrafterContextVolume {
  /** Fixed loaded-file text that remains in the system prompt after resets. */
  fixedTextChars: number;
  /** User/model text retained by the underlying chat object. */
  retainedTextChars: number;
  /** Base64-decoded bytes of images retained in chat history. */
  retainedImageBytes: number;
  retainedImageCount: number;
  retainedTurns: number;
  lastRequestTextChars: number;
  lastRequestImageBytes: number;
  lastRequestImageCount: number;
  resetCount: number;
}

export const EMPTY_CIVIL_DRAFTER_CONTEXT_VOLUME: CivilDrafterContextVolume = {
  fixedTextChars: 0,
  retainedTextChars: 0,
  retainedImageBytes: 0,
  retainedImageCount: 0,
  retainedTurns: 0,
  lastRequestTextChars: 0,
  lastRequestImageBytes: 0,
  lastRequestImageCount: 0,
  resetCount: 0,
};

export const DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG: CivilDrafterContextConfig = {
  enabled: true,
  freshContextPerDraw: true,
  autoResetTurns: 0,
  includePointDatabase: true,
  compactPointContext: true,
  attachVisionImagery: true,
  deterministicPointDrafting: true,
  useDraftingLessons: false,
  autoParcelGrounding: true,
  autoOsmGrounding: true,
  groundingTimeoutMs: 2000,
  runSynthesisQa: false,
  maxRoadTurns: 1,
  enableRoadCritic: false,
  aiReviewMode: 'balanced',
  aiReviewBudgetSec: 120,
  drafterThinkingLevel: 'low',
  visionTriggerMode: 'off',
  visualQaResolution: 'compact',
  maxCorridorFrames: 2,
  maxZoneFrames: 0,
  maxDetailFrames: 0,
  attachPassBAerial: false,
  maxPassBFrames: 1,
  enableDraftInspection: false,
  cacpAutoHandoff: 'enforced',
  cacpPromptMode: 'compact',
};

export const VISUAL_QA_RESOLUTION_LABELS: Record<VisualQaResolution, string> = {
  compact: 'Compact · 960 × 720 (fastest)',
  standard: 'Standard · 1280 × 960 (balanced)',
  high: 'High · 1600 × 1200 (detailed)',
};

export const VISION_TRIGGER_MODE_LABELS: Record<VisionTriggerMode, string> = {
  'road-only': 'Roads & corridors only (fastest for point features)',
  'all-draws': 'All drawing turns',
  off: 'Off (default — turn on here when needed)',
};

export const DRAFTER_THINKING_LEVEL_LABELS: Record<DrafterThinkingLevel, string> = {
  low: 'Low (fastest draws)',
  medium: 'Medium (balanced)',
  high: 'High (deepest reasoning)',
  auto: 'Auto (follow model default)',
};

export const AI_REVIEW_MODE_LABELS: Record<AiReviewMode, string> = {
  fast: 'Fast · one short check (seconds)',
  balanced: 'Balanced · multi-round, up to ~2 min (recommended)',
  thorough: 'Thorough · deep review, up to ~5 min (complex sites)',
};

export const CACP_AUTO_HANDOFF_LABELS: Record<CacpAutoHandoffMode, string> = {
  enforced: 'Enforced (auto-route mismatched domain actions)',
  advisory: 'Advisory only (log & suggest, keep active agent)',
  off: 'Off (never auto-switch agents)',
};

export const CACP_PROMPT_MODE_LABELS: Record<CacpPromptMode, string> = {
  compact: 'Compact (skill IDs + short summaries, lowest tokens)',
  full: 'Full (complete schemas & examples)',
  off: 'Off (minimal prompt, no peer catalog)',
};

const VISUAL_QA_FRAME_SIZES: Record<VisualQaResolution, { width: number; height: number }> = {
  compact: { width: 960, height: 720 },
  standard: { width: 1280, height: 960 },
  high: { width: 1600, height: 1200 },
};

export function resolveVisualQaFrameSize(
  config: Pick<CivilDrafterContextConfig, 'visualQaResolution'> | null | undefined,
): { width: number; height: number } {
  const resolution = config?.visualQaResolution;
  const key: VisualQaResolution =
    resolution === 'compact' || resolution === 'standard' || resolution === 'high'
      ? resolution
      : DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.visualQaResolution;
  return VISUAL_QA_FRAME_SIZES[key];
}

const STORAGE_KEY = 'landsurv_civil_drafter_context_config';

type StoredConfig = Partial<CivilDrafterContextConfig> & {
  /** Legacy key persisted before the Visual QA rename; migrated on read. */
  surveyorsEyeResolution?: VisualQaResolution;
};

declare global {
  // eslint-disable-next-line no-var
  var __civilDrafterContextConfig: CivilDrafterContextConfig | undefined;
}

const clampTurns = (n: unknown): number => {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v) || v < 0) return 0;
  return Math.min(v, 50);
};

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
};

const isResolution = (value: unknown): value is VisualQaResolution =>
  value === 'compact' || value === 'standard' || value === 'high';

const isVisionTriggerMode = (value: unknown): value is VisionTriggerMode =>
  value === 'road-only' || value === 'all-draws' || value === 'off';

const isThinkingLevel = (value: unknown): value is DrafterThinkingLevel =>
  value === 'low' || value === 'medium' || value === 'high' || value === 'auto';

const isAiReviewMode = (value: unknown): value is AiReviewMode =>
  value === 'fast' || value === 'balanced' || value === 'thorough';

const isCacpAutoHandoff = (value: unknown): value is CacpAutoHandoffMode =>
  value === 'enforced' || value === 'advisory' || value === 'off';

const isCacpPromptMode = (value: unknown): value is CacpPromptMode =>
  value === 'compact' || value === 'full' || value === 'off';

/** Clamp persisted values so a stale or hand-edited config cannot break a draw. */
export function normalizeCivilDrafterContextConfig(
  partial: StoredConfig = {},
): CivilDrafterContextConfig {
  const { surveyorsEyeResolution: legacyResolution, ...current } = partial;
  const merged = {
    ...DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG,
    ...current,
    visualQaResolution:
      current.visualQaResolution
      ?? legacyResolution
      ?? DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.visualQaResolution,
  };
  return {
    ...merged,
    autoResetTurns: clampTurns(merged.autoResetTurns),
    maxRoadTurns: clampInt(merged.maxRoadTurns, 1, 8, DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.maxRoadTurns),
    maxCorridorFrames: clampInt(merged.maxCorridorFrames, 2, 6, DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.maxCorridorFrames),
    maxZoneFrames: clampInt(merged.maxZoneFrames, 0, 6, DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.maxZoneFrames),
    maxDetailFrames: clampInt(merged.maxDetailFrames, 0, 4, DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.maxDetailFrames),
    maxPassBFrames: clampInt(merged.maxPassBFrames, 0, 8, DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.maxPassBFrames),
    groundingTimeoutMs: clampInt(merged.groundingTimeoutMs, 500, 5000, DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.groundingTimeoutMs),
    aiReviewBudgetSec: clampInt(merged.aiReviewBudgetSec, 10, 600, DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.aiReviewBudgetSec),
    aiReviewMode: isAiReviewMode(merged.aiReviewMode)
      ? merged.aiReviewMode
      : DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.aiReviewMode,
    visualQaResolution: isResolution(merged.visualQaResolution)
      ? merged.visualQaResolution
      : DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.visualQaResolution,
    visionTriggerMode: isVisionTriggerMode(merged.visionTriggerMode)
      ? merged.visionTriggerMode
      : DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.visionTriggerMode,
    drafterThinkingLevel: isThinkingLevel(merged.drafterThinkingLevel)
      ? merged.drafterThinkingLevel
      : DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.drafterThinkingLevel,
    cacpAutoHandoff: isCacpAutoHandoff(merged.cacpAutoHandoff)
      ? merged.cacpAutoHandoff
      : DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.cacpAutoHandoff,
    cacpPromptMode: isCacpPromptMode(merged.cacpPromptMode)
      ? merged.cacpPromptMode
      : DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG.cacpPromptMode,
  };
}

/** Local browser override, if one has been saved. */
function readLocalCivilDrafterConfig(): StoredConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredConfig;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    // Rewrite a pre-rename browser override so the legacy key stops recurring.
    if (parsed.surveyorsEyeResolution !== undefined) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeCivilDrafterContextConfig(parsed)));
      } catch { /* ignore quota errors */ }
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * World-wide defaults published from DevOps. Read through the global-settings
 * cache on every call, so a push applies on the next draw without a reload.
 */
export function getGlobalCivilDrafterTuning(): StoredConfig {
  try {
    const tuning = getGlobalSettings().agentTuning?.civilDrafter;
    return tuning && typeof tuning === 'object' && !Array.isArray(tuning) ? tuning : {};
  } catch {
    return {};
  }
}

export interface AiReviewBudget {
  mode: AiReviewMode;
  /** Hard ceiling (ms) for the whole post-draw AI review loop. */
  totalBudgetMs: number;
  /** Timeout (ms) for one AI review call. */
  perCallTimeoutMs: number;
  /** Model reasoning effort for the review calls (not the chat model). */
  thinkingLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  /** Maximum review rounds (one draft → review → patch cycle counts as one). */
  maxRounds: number;
  /** Maximum frames sent per review call (overview + close-ups). */
  maxFrames: number;
  maxFailureWindows: number;
  maxGaps: number;
  maxContinuations: number;
  maxRails: number;
  maxRailLines: number;
  /** Complete unlinked coded point chains listed per round for new rails. */
  maxUnlinkedChains: number;
  /** Aerial reference frames sent per round (0 when no map imagery is loaded). */
  maxAerialFrames: number;
  /** Do not start a new round with less time than this left in the budget. */
  minRoundReserveMs: number;
}

/**
 * Translate the user-facing AI review mode + budget into concrete limits.
 * `fast` keeps the old 12 s, one-call check; `balanced` and `thorough` get
 * more frames, wider gap context, and several rounds inside one time budget.
 */
export function resolveAiReviewBudget(
  config: Partial<CivilDrafterContextConfig> | null | undefined,
): AiReviewBudget {
  const normalized = normalizeCivilDrafterContextConfig(config ?? {});
  const mode = normalized.aiReviewMode;
  const budgetMs = normalized.aiReviewBudgetSec * 1000;
  if (mode === 'fast') {
    return {
      mode,
      totalBudgetMs: Math.min(budgetMs, 15_000),
      perCallTimeoutMs: Math.min(budgetMs, 12_000),
      thinkingLevel: 'LOW',
      maxRounds: 1,
      maxFrames: 2,
      maxFailureWindows: 1,
      maxGaps: 6,
      maxContinuations: 8,
      maxRails: 40,
      maxRailLines: 28,
      maxUnlinkedChains: 4,
      maxAerialFrames: 1,
      minRoundReserveMs: 4_000,
    };
  }
  if (mode === 'thorough') {
    return {
      mode,
      totalBudgetMs: budgetMs,
      perCallTimeoutMs: Math.min(budgetMs, 150_000),
      thinkingLevel: 'HIGH',
      maxRounds: 8,
      maxFrames: 8,
      maxFailureWindows: 5,
      maxGaps: 12,
      maxContinuations: 16,
      maxRails: 80,
      maxRailLines: 60,
      maxUnlinkedChains: 20,
      maxAerialFrames: 4,
      minRoundReserveMs: 15_000,
    };
  }
  return {
    mode: 'balanced',
    totalBudgetMs: budgetMs,
    perCallTimeoutMs: Math.min(budgetMs, 60_000),
    thinkingLevel: 'MEDIUM',
    maxRounds: 4,
    maxFrames: 4,
    maxFailureWindows: 3,
    maxGaps: 10,
    maxContinuations: 12,
    maxRails: 60,
    maxRailLines: 40,
    maxUnlinkedChains: 12,
    maxAerialFrames: 2,
    minRoundReserveMs: 10_000,
  };
}

/**
 * Local overrides win over world-wide defaults; unspecified keys fall back to
 * the factory config. Exported so the precedence is testable without storage.
 */
export function mergeCivilDrafterContextConfig(
  local: StoredConfig | null | undefined,
  global: StoredConfig | null | undefined,
): CivilDrafterContextConfig {
  return normalizeCivilDrafterContextConfig({ ...(global ?? {}), ...(local ?? {}) });
}

/** Where the active values came from, for the tuning panel badge. */
export function getCivilDrafterTuningSource(): 'local' | 'global' | 'default' {
  const local = readLocalCivilDrafterConfig();
  if (local && Object.keys(local).length > 0) return 'local';
  return Object.keys(getGlobalCivilDrafterTuning()).length > 0 ? 'global' : 'default';
}

function publishCivilDrafterContextConfig(cfg: CivilDrafterContextConfig): void {
  if (typeof window === 'undefined') return;
  (window as unknown as { __civilDrafterContextConfig?: CivilDrafterContextConfig }).__civilDrafterContextConfig = cfg;
}

/** Returns the active config, or null when context management is disabled. */
export function getCivilDrafterContextConfig(): CivilDrafterContextConfig | null {
  if (typeof window === 'undefined') return null;
  const merged = mergeCivilDrafterContextConfig(
    readLocalCivilDrafterConfig(),
    getGlobalCivilDrafterTuning(),
  );
  return merged.enabled ? merged : null;
}

/**
 * Always returns the normalized effective tuning config (local → world →
 * factory), even when legacy context-retention management is toggled off.
 */
export function getEffectiveCivilDrafterTuning(): CivilDrafterContextConfig {
  if (typeof window === 'undefined') return DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG;
  return mergeCivilDrafterContextConfig(
    readLocalCivilDrafterConfig(),
    getGlobalCivilDrafterTuning(),
  );
}

/** Persist + publish a local override. */
export function setCivilDrafterContextConfig(cfg: CivilDrafterContextConfig): void {
  if (typeof window === 'undefined') return;
  const normalized = normalizeCivilDrafterContextConfig(cfg);
  publishCivilDrafterContextConfig(normalized);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch { /* ignore quota errors */ }
}

/** Hydrate the effective config (local override → world default → factory). */
export function loadCivilDrafterContextConfig(): CivilDrafterContextConfig {
  if (typeof window === 'undefined') return DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG;
  const merged = mergeCivilDrafterContextConfig(
    readLocalCivilDrafterConfig(),
    getGlobalCivilDrafterTuning(),
  );
  publishCivilDrafterContextConfig(merged);
  return merged;
}

/** Drop this browser's override and return to the world/factory values. */
export function resetCivilDrafterLocalConfig(): CivilDrafterContextConfig {
  if (typeof window === 'undefined') return DEFAULT_CIVIL_DRAFTER_CONTEXT_CONFIG;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch { /* ignore */ }
  const merged = mergeCivilDrafterContextConfig(null, getGlobalCivilDrafterTuning());
  publishCivilDrafterContextConfig(merged);
  return merged;
}
