/**
 * Deed processing speed controls.
 *
 * A full deed parse is bounded transcription: read the legal description and
 * return points/lines JSON. Gemini Helium at LOW thinking is the fastest
 * configuration Vertex accepts for that work (both Helium and Neon reject
 * MINIMAL with `400: Thinking level is unsupported: THINKING_LEVEL_MINIMAL`),
 * so LOW is the default for the heavy DEED_READER parse. The Deed Summary panel
 * exposes both the model and the thinking level so a difficult or messy deed
 * can be escalated without leaving the panel.
 *
 * Saved settings and panel changes are clamped through `clampDeedThinkingLevel`,
 * and `geminiService` clamps again for the actually resolved model (for example
 * when the panel is on Auto and the app model is Neon).
 *
 * Saved per browser; geminiService reads it when it builds the DEED_READER
 * chat, and the panel writes it through the A2UI host.
 */

import {
  clampThinkingLevelForModel,
  getSupportedThinkingLevels,
  type ThinkingLevel,
} from './gemini3Config.ts';

/** MINIMAL is excluded because neither selectable deed model accepts it. */
export type DeedThinkingLevel = Exclude<ThinkingLevel, 'MINIMAL'>;

export type DeedProcessingModel = 'auto' | 'gemini-helium' | 'gemini-4-neon';

export interface DeedProcessingTuning {
  /** Model for the heavy deed parse. `auto` follows the app / agent model. */
  model: DeedProcessingModel;
  /** Reasoning depth for the heavy deed parse. */
  thinkingLevel: DeedThinkingLevel;
}

export const DEED_FAST_MODEL: DeedProcessingModel = 'gemini-helium';
export const DEED_DEEP_MODEL: DeedProcessingModel = 'gemini-4-neon';

export const DEED_THINKING_LEVEL_ORDER: readonly DeedThinkingLevel[] = [
  'LOW',
  'MEDIUM',
  'HIGH',
];

// Follow the app model by default so a fresh install lands on Gemini 3.8 Flash
// while the Gemini 4 family and Gemini Helium are blocked by the billing account.
export const DEFAULT_DEED_PROCESSING_TUNING: DeedProcessingTuning = {
  model: 'auto',
  thinkingLevel: 'LOW',
};

export const DEED_PROCESSING_MODEL_OPTIONS: ReadonlyArray<{ value: DeedProcessingModel; label: string }> = [
  { value: DEED_FAST_MODEL, label: 'Gemini Helium' },
  { value: DEED_DEEP_MODEL, label: 'Gemini 4 Neon' },
  { value: 'auto', label: 'Auto (app model)' },
];

export const DEED_THINKING_LEVEL_LABELS: Record<DeedThinkingLevel, string> = {
  LOW: 'Low · fastest',
  MEDIUM: 'Medium',
  HIGH: 'High · deepest',
};

const STORAGE_KEY = 'landsurv_deed_processing_tuning';

const isModel = (value: unknown): value is DeedProcessingModel =>
  value === 'auto' || value === DEED_FAST_MODEL || value === DEED_DEEP_MODEL;

const isThinkingLevel = (value: unknown): value is DeedThinkingLevel =>
  DEED_THINKING_LEVEL_ORDER.includes(value as DeedThinkingLevel);

/** Levels the panel should offer for the selected deed model. Auto cannot be
 *  resolved until chat creation, so it offers every accepted level and the
 *  request clamps against the model it actually lands on. */
export function getDeedThinkingLevels(model: DeedProcessingModel): readonly DeedThinkingLevel[] {
  const supported = getSupportedThinkingLevels(model);
  if (!supported) return DEED_THINKING_LEVEL_ORDER;
  return DEED_THINKING_LEVEL_ORDER.filter(level => supported.includes(level));
}

/** Clamp a thinking level to what the selected deed model accepts. */
export function clampDeedThinkingLevel(
  model: DeedProcessingModel,
  level: DeedThinkingLevel,
): DeedThinkingLevel {
  if (model === 'auto') return level;
  return clampThinkingLevelForModel(model, level) as DeedThinkingLevel;
}

/** Clamp persisted values so a stale or hand-edited setting cannot break a parse. */
export function normalizeDeedProcessingTuning(
  partial: Partial<DeedProcessingTuning> | null | undefined,
): DeedProcessingTuning {
  const merged = { ...DEFAULT_DEED_PROCESSING_TUNING, ...(partial ?? {}) };
  // Saved browsers may still hold the old model ID from before the rename.
  const rawModel = merged.model === ('gemini-4-hydrogen' as DeedProcessingModel)
    ? DEED_FAST_MODEL
    : merged.model;
  const model = isModel(rawModel) ? rawModel : DEFAULT_DEED_PROCESSING_TUNING.model;
  const thinkingLevel = isThinkingLevel(merged.thinkingLevel)
    ? merged.thinkingLevel
    : DEFAULT_DEED_PROCESSING_TUNING.thinkingLevel;
  return {
    model,
    thinkingLevel: clampDeedThinkingLevel(model, thinkingLevel),
  };
}

function readLocalDeedProcessingTuning(): Partial<DeedProcessingTuning> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeedProcessingTuning>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Effective deed speed settings (saved local override → factory default). */
export function getEffectiveDeedProcessingTuning(): DeedProcessingTuning {
  if (typeof window === 'undefined') return DEFAULT_DEED_PROCESSING_TUNING;
  return normalizeDeedProcessingTuning(readLocalDeedProcessingTuning());
}

/** Persist a change, publish it for the current page, and return the result. */
export function setDeedProcessingTuning(
  patch: Partial<DeedProcessingTuning>,
): DeedProcessingTuning {
  const next = normalizeDeedProcessingTuning({
    ...getEffectiveDeedProcessingTuning(),
    ...patch,
  });
  if (typeof window === 'undefined') return next;
  (window as unknown as { __deedProcessingTuning?: DeedProcessingTuning }).__deedProcessingTuning = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch { /* ignore quota errors */ }
  return next;
}

/** Drop the saved override and return to Helium at LOW. */
export function resetDeedProcessingTuning(): DeedProcessingTuning {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch { /* ignore */ }
    (window as unknown as { __deedProcessingTuning?: DeedProcessingTuning }).__deedProcessingTuning =
      DEFAULT_DEED_PROCESSING_TUNING;
  }
  return DEFAULT_DEED_PROCESSING_TUNING;
}
