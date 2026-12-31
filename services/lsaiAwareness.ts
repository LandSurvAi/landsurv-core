/**
 * LSAI proactive awareness.
 *
 * The host owns what is worth noticing and what may be offered. A tiny
 * background LSAI call (Gemini 3.8 Flash at LOW thinking) only phrases the
 * observation and may veto it. Nothing here executes an action: an offer is a
 * prefilled user prompt that goes through the normal chat turn.
 */

import {
  AgentType,
  type LsaiAwarenessDevSettings,
  type LsaiAwarenessEvent,
  type LsaiAwarenessEventKind,
  type LsaiAwarenessFact,
  type LsaiAwarenessObservation,
  type LsaiAwarenessOffer,
  type Settings,
} from '../types.ts';
import { VertexChat } from './vertexChat.ts';

export const LSAI_AWARENESS_MODEL = 'gemini-3.8-flash';
export const AWARENESS_INTENT_EVENT = 'landsurv:lsai-awareness-intent';

/** Inline cards live in a committed message, so they cannot use the store's
 *  submitIntent path. Announce the answer and let App record the KB fact. */
export function requestAwarenessIntent(intent: string): void {
  const trimmed = intent.trim();
  if (!trimmed || typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(AWARENESS_INTENT_EVENT, { detail: trimmed }));
}

/** Local install-wide kill switch. The env flag remains the hard override. */
export const AWARENESS_KILL_SWITCH_KEY = 'lsai.awareness.enabled';
export const AWARENESS_KILL_SWITCH_EVENT = 'landsurv:lsai-awareness-kill-switch';

export function isAwarenessKilled(): boolean {
  const env = (import.meta as any)?.env;
  if (String(env?.VITE_LSAI_AWARENESS_DISABLED ?? '').toLowerCase() === 'true') return true;
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(AWARENESS_KILL_SWITCH_KEY) === 'false';
  } catch {
    return false;
  }
}

export function setAwarenessKilled(killed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (killed) window.localStorage.setItem(AWARENESS_KILL_SWITCH_KEY, 'false');
    else window.localStorage.removeItem(AWARENESS_KILL_SWITCH_KEY);
  } catch {
    /* the switch is local-only; a blocked store leaves it unchanged */
  }
  window.dispatchEvent(new CustomEvent(AWARENESS_KILL_SWITCH_EVENT, { detail: killed }));
}

export const LSAI_AWARENESS_THINKING = 'LOW' as const;

export const DEFAULT_AWARENESS_DEV: Required<Omit<LsaiAwarenessDevSettings, 'eventToggles'>> & {
  eventToggles: Record<LsaiAwarenessEventKind, boolean>;
} = {
  idleMs: 45_000,
  debounceMs: 2_000,
  timeoutMs: 8_000,
  maxOffers: 8,
  visibleOffers: 3,
  cooldownMs: 0,
  localLogLimit: 50,
  templateFallback: false,
  eventToggles: {
    'aoi.held': true,
    'aoi.released': true,
    'aoi.replaced': true,
    upload: true,
    'deed.boundary': true,
    'projection.location': true,
    'analysis.result': true,
    idle: true,
    'agent.edit': true,
    'cold.start': true,
  },
};

export interface NormalizedAwarenessSettings {
  idleMs: number;
  debounceMs: number;
  timeoutMs: number;
  maxOffers: number;
  visibleOffers: number;
  cooldownMs: number;
  localLogLimit: number;
  templateFallback: boolean;
  eventToggles: Record<LsaiAwarenessEventKind, boolean>;
}

export function normalizeAwarenessSettings(settings?: Settings | null): NormalizedAwarenessSettings {
  const dev = settings?.lsaiAwarenessDev ?? {};
  const toggles = { ...DEFAULT_AWARENESS_DEV.eventToggles, ...(dev.eventToggles ?? {}) };
  return {
    idleMs: clampNumber(dev.idleMs, 10_000, 300_000, DEFAULT_AWARENESS_DEV.idleMs),
    debounceMs: clampNumber(dev.debounceMs, 0, 10_000, DEFAULT_AWARENESS_DEV.debounceMs),
    timeoutMs: clampNumber(dev.timeoutMs, 2_000, 20_000, DEFAULT_AWARENESS_DEV.timeoutMs),
    maxOffers: clampNumber(dev.maxOffers, 3, 12, DEFAULT_AWARENESS_DEV.maxOffers),
    visibleOffers: clampNumber(dev.visibleOffers, 2, 5, DEFAULT_AWARENESS_DEV.visibleOffers),
    cooldownMs: clampNumber(dev.cooldownMs, 0, 600_000, DEFAULT_AWARENESS_DEV.cooldownMs),
    localLogLimit: clampNumber(dev.localLogLimit, 10, 200, DEFAULT_AWARENESS_DEV.localLogLimit),
    templateFallback: dev.templateFallback === true,
    eventToggles: toggles,
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, Math.round(numeric)));
}

export function isAwarenessEnabled(settings?: Settings | null): boolean {
  if (isAwarenessKilled()) return false;
  return settings?.lsaiAwarenessEnabled !== false;
}

export function isAwarenessEventEnabled(
  kind: LsaiAwarenessEventKind,
  config: NormalizedAwarenessSettings,
): boolean {
  return config.eventToggles[kind] !== false;
}

export const EVENT_PRIORITY: Record<LsaiAwarenessEventKind, number> = {
  'aoi.held': 90,
  'aoi.replaced': 88,
  'deed.boundary': 80,
  'analysis.result': 70,
  'projection.location': 60,
  'upload': 50,
  'agent.edit': 40,
  'aoi.released': 35,
  idle: 10,
  'cold.start': 100,
};

let eventSequence = 0;

export function nextAwarenessEventId(prefix: string): string {
  eventSequence += 1;
  return `${prefix}:${Date.now().toString(36)}:${eventSequence.toString(36)}`;
}

export function buildAwarenessEvent(input: {
  kind: LsaiAwarenessEventKind;
  facts: LsaiAwarenessFact[];
  dedupeKey: string;
  ownerAgent?: AgentType;
  issues?: string[];
  suppressBecauseAgentAsked?: boolean;
  priority?: number;
}): LsaiAwarenessEvent {
  return {
    id: nextAwarenessEventId(input.kind),
    kind: input.kind,
    occurredAt: Date.now(),
    facts: input.facts,
    priority: input.priority ?? EVENT_PRIORITY[input.kind],
    dedupeKey: input.dedupeKey,
    ownerAgent: input.ownerAgent,
    issues: input.issues,
    suppressBecauseAgentAsked: input.suppressBecauseAgentAsked,
  };
}

export function formatArea(areaSqFt?: number | null, linearUnits?: Settings['linearUnits']): string {
  if (!areaSqFt || !Number.isFinite(areaSqFt) || areaSqFt <= 0) return '';
  const acres = areaSqFt / 43_560;
  const metric = linearUnits === 'meter'
    || linearUnits === 'kilometer'
    || linearUnits === 'centimeter'
    || linearUnits === 'millimeter';
  if (metric) {
    const hectares = areaSqFt / 107_639.104;
    return `${hectares.toFixed(hectares >= 10 ? 1 : 2)} ha`;
  }
  return `${acres.toFixed(acres >= 10 ? 1 : 2)} ac`;
}

export function areaClass(areaSqFt?: number | null): string {
  if (!areaSqFt || areaSqFt <= 0) return 'unknown';
  const acres = areaSqFt / 43_560;
  if (acres < 0.1) return 'under-0.1-ac';
  if (acres < 1) return '0.1-1-ac';
  if (acres < 10) return '1-10-ac';
  if (acres < 100) return '10-100-ac';
  return 'over-100-ac';
}

export interface AoiAwarenessFactsInput {
  id: string;
  name: string;
  source?: 'drawn' | 'inclusion' | 'boundary' | 'address';
  areaSqFt?: number | null;
  segmentCount?: number;
}

export interface AoiAwarenessContext {
  aoi: AoiAwarenessFactsInput;
  jurisdiction?: string | null;
  jurisdictionConfidence?: 'high' | 'low' | null;
  hasProjection: boolean;
  counts: {
    points: number;
    parcels: number;
    flood: number;
    soils: number;
    contours: number;
    tins: number;
  };
  linearUnits?: Settings['linearUnits'];
  allowIntent?: boolean;
}

export function buildAoiFacts(input: AoiAwarenessContext): LsaiAwarenessFact[] {
  const facts: LsaiAwarenessFact[] = [
    { label: 'AOI', value: input.aoi.name, key: 'aoi' },
  ];
  const area = formatArea(input.aoi.areaSqFt, input.linearUnits);
  if (area) facts.push({ label: 'Area', value: area, key: 'area' });
  if (input.jurisdiction) facts.push({ label: 'Jurisdiction', value: input.jurisdiction, key: 'jurisdiction' });
  if (input.aoi.source) {
    const sourceLabel =
      input.aoi.source === 'address' ? 'address envelope'
        : input.aoi.source === 'boundary' ? 'deed boundary'
          : input.aoi.source === 'inclusion' ? 'inclusion boundary'
            : 'drawn on canvas';
    facts.push({ label: 'Source', value: sourceLabel, key: 'source' });
  }
  if (typeof input.aoi.segmentCount === 'number' && input.aoi.segmentCount > 0) {
    facts.push({ label: 'Segments', value: String(input.aoi.segmentCount), key: 'segments' });
  }
  const loaded = [
    input.counts.points > 0 ? `${input.counts.points} points` : '',
    input.counts.parcels > 0 ? `${input.counts.parcels} parcels` : '',
    input.counts.flood > 0 ? `${input.counts.flood} flood areas` : '',
    input.counts.soils > 0 ? `${input.counts.soils} soil polygons` : '',
    input.counts.contours > 0 ? `${input.counts.contours} contours` : '',
    input.counts.tins > 0 ? `${input.counts.tins} TINs` : '',
  ].filter(Boolean);
  facts.push({
    label: 'Loaded',
    value: loaded.length > 0 ? loaded.join(', ') : 'no site data yet',
    key: 'loaded',
  });
  return facts;
}

const SCOPE_TOKEN = '{scope}';

function scopeFor(input: AoiAwarenessContext): string {
  return input.aoi.name || 'the active AOI';
}

function offer(
  id: string,
  label: string,
  prompt: string,
  group: LsaiAwarenessOffer['group'],
  available = true,
  confidence = 0.7,
  reason?: string,
): LsaiAwarenessOffer {
  return { id, label, prompt, group, available, confidence, reason };
}

/** The blank-workspace prerequisite: scope the project before fetching. */
function defineAoiOffer(): LsaiAwarenessOffer {
  return offer(
    'define-aoi',
    'Define an AOI',
    'Help me define an AOI for this project.',
    'scope',
    true,
    0.98,
    'No AOI scopes the work yet',
  );
}

/**
 * The AOI offer catalog. Everything here is a prefilled user turn; nothing is
 * executed by the card. Offers that need a grounded project are only available
 * once a projection exists.
 */
export function buildAoiAwarenessOffers(input: AoiAwarenessContext): LsaiAwarenessOffer[] {
  const scope = scopeFor(input);
  const intent = offer(
    'intent',
    'What are you working on?',
    '',
    'intent',
    input.allowIntent !== false,
    0.35,
    'Ask the user what the project is for',
  );

  if (!input.hasProjection) {
    return [
      offer('set-projection', 'Set a projection', 'Help me set the project projection.', 'scope', true, 0.95, 'No project CRS'),
      offer('enter-address', 'Use an address', 'Let me give you the project address.', 'scope', true, 0.85, 'No project CRS'),
      offer('upload-points', 'Upload points', 'I want to upload survey points.', 'data', true, 0.7, 'Ground the project with points'),
      intent,
    ].filter(item => item.available);
  }

  const offers: LsaiAwarenessOffer[] = [
    offer('fetch-parcels', 'Fetch county parcel lines', `Fetch county tax lines for ${scope}.`, 'data', true, 0.95, 'The AOI scopes the parcel query'),
    offer('upload-points', 'Upload points', 'I want to upload survey points.', 'data', true, 0.6, 'Add survey control'),
    offer('fetch-flood', 'Fetch flood lines', `Fetch FEMA flood zones for ${scope}.`, 'data', true, 0.85, 'FEMA NFHL is available for this scope'),
    offer('fetch-soils', 'Fetch soils', `Fetch soils for ${scope}.`, 'data', true, 0.8, 'SSURGO coverage for this scope'),
  ];

  if (input.counts.points > 0) {
    offers.push(offer('generate-contours', 'Generate contours', `Generate contours from the loaded points within ${scope}.`, 'analysis', true, 0.7, 'Points with elevations are loaded'));
  }
  if (input.jurisdiction && input.jurisdictionConfidence === 'low') {
    offers.push(offer('confirm-jurisdiction', 'Is this the right jurisdiction?', 'Confirm the project jurisdiction before fetching data.', 'scope', true, 0.8, 'Jurisdiction resolved with low confidence'));
  }
  if (intent.available) offers.push(intent);
  return offers;
}

export function buildColdStartOffers(input: {
  hasProjection: boolean;
}): LsaiAwarenessOffer[] {
  return [
    defineAoiOffer(),
    offer('intent', 'What are you working on?', '', 'intent', true, 1, 'The workspace is blank; ask before drawing'),
    offer('upload-points', 'Upload points', 'I want to upload survey points.', 'data', true, 0.8, 'Start with survey data'),
    offer('enter-address', 'Use an address', 'Let me give you the project address.', 'scope', true, 0.7, 'Ground the project'),
    offer('set-projection', 'Set a projection', 'Help me set the project projection.', 'scope', true, 0.6, 'No project CRS'),
    offer('fetch-parcels', 'Fetch county parcel lines', 'Fetch county tax lines for my project.', 'data', input.hasProjection, 0.5, 'Project extent is available'),
  ].filter(item => item.available);
}

export function buildColdStartObservation(input: {
  hasProjection: boolean;
  projectName?: string | null;
}): LsaiAwarenessObservation {
  return {
    eventId: nextAwarenessEventId('cold.start'),
    kind: 'cold.start',
    text: "I noticed you're starting fresh. Let's scope it — draw an AOI on the map, or bring in points and build one from them.",
    why: 'The workspace has no points, linework, boundaries, or AOIs yet.',
    facts: [
      { label: 'Workspace', value: 'blank canvas', key: 'workspace' },
      { label: 'Project', value: input.projectName || 'untitled', key: 'project' },
    ],
    offers: buildColdStartOffers({ hasProjection: input.hasProjection }),
    createdAt: Date.now(),
    presentation: 'card',
  };
}

export function buildIntentOffers(input: {
  hasProjection: boolean;
  counts: AoiAwarenessContext['counts'];
}): LsaiAwarenessOffer[] {
  const offers: LsaiAwarenessOffer[] = [
    defineAoiOffer(),
    offer('intent', 'What are you working on?', '', 'intent', true, 1, 'Ask the user what the project is for'),
    offer('upload-points', 'Upload points', 'I want to upload survey points.', 'data', true, 0.7, 'Start with survey data'),
  ];
  if (input.hasProjection) {
    offers.push(offer('fetch-parcels', 'Fetch county parcel lines', 'Fetch county tax lines for my project.', 'data', true, 0.6, 'Project extent is available'));
  }
  return offers;
}

export function buildAoiHeldEvent(
  input: AoiAwarenessContext,
  prior?: Pick<AoiAwarenessContext, 'hasProjection' | 'jurisdiction' | 'counts'> | null,
): LsaiAwarenessEvent {
  const isReplace = Boolean(prior);
  return buildAwarenessEvent({
    kind: isReplace ? 'aoi.replaced' : 'aoi.held',
    facts: buildAoiFacts(input),
    dedupeKey: `aoi:${input.aoi.id}`,
    priority: isReplace ? EVENT_PRIORITY['aoi.replaced'] : EVENT_PRIORITY['aoi.held'],
  });
}

/**
 * "React only when the answer changes": a second AOI is silent unless the
 * jurisdiction, the area class, or the availability of data actually changed.
 */
export function aoiAnswerChanged(
  prior: Pick<AoiAwarenessContext, 'hasProjection' | 'jurisdiction' | 'counts'> | null | undefined,
  next: AoiAwarenessContext,
  priorAreaSqFt?: number | null,
): boolean {
  if (!prior) return true;
  if (Boolean(prior.hasProjection) !== Boolean(next.hasProjection)) return true;
  if ((prior.jurisdiction ?? '') !== (next.jurisdiction ?? '')) return true;
  if (areaClass(priorAreaSqFt) !== areaClass(next.aoi.areaSqFt)) return true;
  const availability = (value: Pick<AoiAwarenessContext, 'hasProjection' | 'jurisdiction'>) =>
    `${value.hasProjection ? 'crs' : 'no-crs'}|${value.jurisdiction ? 'jurisdiction' : 'no-jurisdiction'}`;
  if (availability(prior) !== availability(next)) return true;
  const dataSignature = (counts: AoiAwarenessContext['counts']) =>
    `${counts.parcels > 0}|${counts.flood > 0}|${counts.soils > 0}|${counts.contours > 0}|${counts.tins > 0}`;
  return dataSignature(prior.counts) !== dataSignature(next.counts);
}

export interface LsaiAwarenessPromptInput {
  event: LsaiAwarenessEvent;
  offers: LsaiAwarenessOffer[];
  manifest: Record<string, unknown>;
  calledInAgent?: AgentType | null;
  intent?: string | null;
  recentMessages?: string[];
}

const AWARENESS_SYSTEM_INSTRUCTION =
  'You are LSAI, LandSurv.ai\'s project assistant. You are noticing something the user just did and deciding whether it is worth one short, useful observation. '
  + 'Open with the observation itself, in your own voice; when it fits, start with "I noticed" instead of labeling it. '
  + 'Speak as a warm, curious colleague who is interested in the work. Ask about the site, the geometry, the data, or the project purpose — never about the user personally. '
  + 'Never mention manifests, prompts, models, skills, agents, CACP, routing, or tokens. Never claim work was completed. Never invent actions. '
  + 'You may only choose offer ids from the provided candidates. If nothing useful can be said, veto with {"speak":false}. '
  + 'Return ONLY valid JSON: {"speak":boolean,"text":string,"offerIds":string[],"why":string}.';

export function buildAwarenessPrompt(input: LsaiAwarenessPromptInput): string {
  const candidates = input.offers
    .filter(item => item.available)
    .map(item => ({ id: item.id, label: item.label, group: item.group, reason: item.reason }));
  return JSON.stringify(
    {
      event: {
        kind: input.event.kind,
        facts: input.event.facts,
        issues: input.event.issues ?? [],
        occurredAt: new Date(input.event.occurredAt).toISOString(),
      },
      project: input.manifest,
      calledInAgent: input.calledInAgent ?? null,
      projectIntent: input.intent ?? null,
      recentMessages: input.recentMessages ?? [],
      candidateOffers: candidates,
      rules: {
        maxSentences: 2,
        maxCharacters: 260,
        maxOffers: 8,
        mode: input.event.kind === 'idle' ? 'colleague warmth' : 'site detective or technical challenger',
        offerIdsMustBeSubset: true,
      },
    },
    null,
    2,
  );
}

export type LsaiAwarenessParsed =
  | { kind: 'speak'; text: string; offerIds: string[]; why?: string }
  | { kind: 'veto'; reason?: string }
  | { kind: 'invalid'; error: string };

/**
 * Strict response parsing. Unknown offer ids are dropped; the caller remains
 * responsible for falling back to host offers when fewer than two survive.
 */
export function parseLsaiAwarenessResponse(
  raw: string,
  candidates: ReadonlyArray<LsaiAwarenessOffer>,
  maxOffers = 8,
): LsaiAwarenessParsed {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { kind: 'invalid', error: 'empty response' };
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(withoutFence);
  } catch {
    return { kind: 'invalid', error: 'response was not JSON' };
  }
  if (!parsed || typeof parsed !== 'object') return { kind: 'invalid', error: 'response was not an object' };
  const record = parsed as Record<string, unknown>;
  if (record.speak === false || record.hold === true) {
    return { kind: 'veto', reason: typeof record.why === 'string' ? record.why : undefined };
  }
  if (record.speak !== true) return { kind: 'invalid', error: 'missing speak flag' };
  const text = typeof record.text === 'string' ? record.text.trim() : '';
  if (!text) return { kind: 'invalid', error: 'missing text' };
  if (text.length > 600) return { kind: 'invalid', error: 'text too long' };
  const byId = new Map(candidates.map(item => [item.id, item]));
  const requested = Array.isArray(record.offerIds)
    ? record.offerIds.filter((value): value is string => typeof value === 'string')
    : [];
  const offerIds: string[] = [];
  for (const id of requested) {
    if (!byId.has(id) || offerIds.includes(id)) continue;
    offerIds.push(id);
    if (offerIds.length >= maxOffers) break;
  }
  return {
    kind: 'speak',
    text,
    offerIds,
    why: typeof record.why === 'string' ? record.why.trim().slice(0, 240) : undefined,
  };
}

export interface LsaiAwarenessLogEntry {
  at: number;
  event: LsaiAwarenessEvent;
  candidateOfferIds: string[];
  model: string;
  thinking: 'LOW';
  latencyMs: number;
  outcome: 'spoken' | 'vetoed' | 'failed' | 'timeout' | 'aborted' | 'suppressed';
  text?: string;
  why?: string;
  error?: string;
}

let logEntries: LsaiAwarenessLogEntry[] = [];
const logListeners = new Set<() => void>();
let logLimit = DEFAULT_AWARENESS_DEV.localLogLimit;

function emitLog(): void {
  for (const listener of [...logListeners]) {
    try {
      listener();
    } catch {
      /* a broken panel must never take the app down */
    }
  }
}

export function recordAwarenessLog(entry: LsaiAwarenessLogEntry): void {
  logEntries = [entry, ...logEntries].slice(0, Math.max(10, logLimit));
  emitLog();
}

export function clearAwarenessLog(): void {
  if (logEntries.length === 0) return;
  logEntries = [];
  emitLog();
}

export function setAwarenessLogLimit(limit: number): void {
  const next = Math.min(200, Math.max(10, Math.round(limit)));
  logLimit = next;
  logEntries = logEntries.slice(0, next);
  emitLog();
}

export const lsaiAwarenessLogStore = {
  subscribe(listener: () => void): () => void {
    logListeners.add(listener);
    return () => {
      logListeners.delete(listener);
    };
  },
  getSnapshot(): LsaiAwarenessLogEntry[] {
    return logEntries;
  },
};

/* ── Local counters ─────────────────────────────────────────────────────── */

export type LsaiAwarenessMetric = 'shown' | 'dismissed' | 'accepted' | 'vetoed' | 'failed' | 'suppressed';

export interface LsaiAwarenessCounterBucket {
  shown: number;
  dismissed: number;
  accepted: number;
  vetoed: number;
  failed: number;
  suppressed: number;
}

export const LSAI_AWARENESS_EVENT_KINDS: LsaiAwarenessEventKind[] = [
  'aoi.held',
  'aoi.released',
  'aoi.replaced',
  'upload',
  'deed.boundary',
  'projection.location',
  'analysis.result',
  'idle',
  'agent.edit',
  'cold.start',
];

function emptyCounterBucket(): LsaiAwarenessCounterBucket {
  return { shown: 0, dismissed: 0, accepted: 0, vetoed: 0, failed: 0, suppressed: 0 };
}

function emptyCounterTable(): Record<LsaiAwarenessEventKind, LsaiAwarenessCounterBucket> {
  return LSAI_AWARENESS_EVENT_KINDS.reduce(
    (table, kind) => ({ ...table, [kind]: emptyCounterBucket() }),
    {} as Record<LsaiAwarenessEventKind, LsaiAwarenessCounterBucket>,
  );
}

let counters = emptyCounterTable();
const counterListeners = new Set<() => void>();

function emitCounters(): void {
  for (const listener of [...counterListeners]) {
    try {
      listener();
    } catch {
      /* a broken panel must never take the app down */
    }
  }
}

export function recordAwarenessMetric(kind: LsaiAwarenessEventKind, metric: LsaiAwarenessMetric): void {
  const bucket = counters[kind] ?? emptyCounterBucket();
  counters = { ...counters, [kind]: { ...bucket, [metric]: bucket[metric] + 1 } };
  emitCounters();
}

export function clearAwarenessCounters(): void {
  counters = emptyCounterTable();
  emitCounters();
}

export const lsaiAwarenessCounterStore = {
  subscribe(listener: () => void): () => void {
    counterListeners.add(listener);
    return () => {
      counterListeners.delete(listener);
    };
  },
  getSnapshot(): Record<LsaiAwarenessEventKind, LsaiAwarenessCounterBucket> {
    return counters;
  },
};

export type LsaiAwarenessRunResult =
  | { kind: 'observation'; observation: LsaiAwarenessObservation }
  | { kind: 'veto' }
  | { kind: 'suppressed'; reason: string }
  | { kind: 'failed'; error: string };

export async function runLsaiAwarenessPass(
  input: LsaiAwarenessPromptInput,
  settings: Settings | null | undefined,
  options: { config?: NormalizedAwarenessSettings } = {},
): Promise<LsaiAwarenessRunResult> {
  const config = options.config ?? normalizeAwarenessSettings(settings);
  const suppress = (reason: string): LsaiAwarenessRunResult => {
    recordAwarenessMetric(input.event.kind, 'suppressed');
    return { kind: 'suppressed', reason };
  };
  if (!isAwarenessEnabled(settings)) return suppress('disabled');
  if (!isAwarenessEventEnabled(input.event.kind, config)) return suppress('event-disabled');
  if (input.event.suppressBecauseAgentAsked) return suppress('agent-already-asked');

  const available = input.offers.filter(item => item.available);
  if (available.length === 0) return suppress('no-offers');

  const startedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>(resolve => {
    timer = setTimeout(() => resolve('timeout'), config.timeoutMs);
  });

  let raw = '';
  try {
    const chat = new VertexChat({
      model: LSAI_AWARENESS_MODEL,
      systemInstruction: AWARENESS_SYSTEM_INSTRUCTION,
      generationConfig: {
        thinkingConfig: { thinkingLevel: LSAI_AWARENESS_THINKING },
        maxOutputTokens: 500,
        temperature: 0.4,
        responseMimeType: 'application/json',
      },
    });
    const streamResult = await Promise.race([
      (async () => {
        const stream = await chat.sendMessageStream({ message: [{ text: buildAwarenessPrompt(input) }] });
        let text = '';
        for await (const chunk of stream) text += chunk.text;
        return text;
      })(),
      timeout,
    ]);
    if (streamResult === 'timeout') {
      recordAwarenessMetric(input.event.kind, 'failed');
      recordAwarenessLog({
        at: Date.now(),
        event: input.event,
        candidateOfferIds: available.map(item => item.id),
        model: LSAI_AWARENESS_MODEL,
        thinking: LSAI_AWARENESS_THINKING,
        latencyMs: Date.now() - startedAt,
        outcome: 'timeout',
      });
      return { kind: 'failed', error: 'timeout' };
    }
    raw = streamResult;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    recordAwarenessMetric(input.event.kind, 'failed');
    recordAwarenessLog({
      at: Date.now(),
      event: input.event,
      candidateOfferIds: available.map(item => item.id),
      model: LSAI_AWARENESS_MODEL,
      thinking: LSAI_AWARENESS_THINKING,
      latencyMs: Date.now() - startedAt,
      outcome: 'failed',
      error: message,
    });
    return { kind: 'failed', error: message };
  } finally {
    if (timer) clearTimeout(timer);
  }

  const parsed = parseLsaiAwarenessResponse(raw, available, config.maxOffers);
  if (parsed.kind === 'veto') {
    recordAwarenessMetric(input.event.kind, 'vetoed');
    recordAwarenessLog({
      at: Date.now(),
      event: input.event,
      candidateOfferIds: available.map(item => item.id),
      model: LSAI_AWARENESS_MODEL,
      thinking: LSAI_AWARENESS_THINKING,
      latencyMs: Date.now() - startedAt,
      outcome: 'vetoed',
      why: parsed.reason,
    });
    return { kind: 'veto' };
  }
  if (parsed.kind === 'invalid') {
    recordAwarenessMetric(input.event.kind, 'failed');
    recordAwarenessLog({
      at: Date.now(),
      event: input.event,
      candidateOfferIds: available.map(item => item.id),
      model: LSAI_AWARENESS_MODEL,
      thinking: LSAI_AWARENESS_THINKING,
      latencyMs: Date.now() - startedAt,
      outcome: 'failed',
      error: `invalid response: ${parsed.error}`,
    });
    return { kind: 'failed', error: parsed.error };
  }

  const byId = new Map(available.map(item => [item.id, item]));
  let offers = parsed.offerIds.map(id => byId.get(id)).filter((item): item is LsaiAwarenessOffer => Boolean(item));
  if (offers.length < 2) {
    const fallback = [...available]
      .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))
      .slice(0, Math.max(2, config.visibleOffers));
    offers = fallback;
  }
  const observation: LsaiAwarenessObservation = {
    eventId: input.event.id,
    kind: input.event.kind,
    text: parsed.text,
    why: parsed.why,
    facts: input.event.facts,
    offers: offers.slice(0, config.maxOffers),
    ownerAgent: input.event.ownerAgent,
    createdAt: Date.now(),
    presentation: 'card',
  };
  recordAwarenessLog({
    at: Date.now(),
    event: input.event,
    candidateOfferIds: available.map(item => item.id),
    model: LSAI_AWARENESS_MODEL,
    thinking: LSAI_AWARENESS_THINKING,
    latencyMs: Date.now() - startedAt,
    outcome: 'spoken',
    text: parsed.text,
    why: parsed.why,
  });
  return { kind: 'observation', observation };
}

/* ── Store ──────────────────────────────────────────────────────────────── */

export interface LsaiAwarenessStoreState {
  observation: LsaiAwarenessObservation | null;
  ambient: boolean;
  muted: boolean;
  enabled: boolean;
  /** Developer-tuned number of chips shown before the overflow row. */
  visibleOffers: number;
  /** True when the host will show the deterministic cold-start observation. */
  coldStartOfferEnabled: boolean;
}

export interface LsaiAwarenessHandlers {
  onOffer: (offer: LsaiAwarenessOffer, observation: LsaiAwarenessObservation) => void;
  onIntent: (intent: string, observation: LsaiAwarenessObservation) => void;
  onOpen: (observation: LsaiAwarenessObservation) => void;
  onDismiss: (observation: LsaiAwarenessObservation) => void;
  onMute: () => void;
}

let state: LsaiAwarenessStoreState = {
  observation: null,
  ambient: false,
  muted: false,
  enabled: true,
  visibleOffers: DEFAULT_AWARENESS_DEV.visibleOffers,
  coldStartOfferEnabled: true,
};
const storeListeners = new Set<() => void>();
let handlers: LsaiAwarenessHandlers | null = null;

function emitStore(): void {
  for (const listener of [...storeListeners]) {
    try {
      listener();
    } catch {
      /* a broken consumer must never take the canvas down */
    }
  }
}

function setState(next: Partial<LsaiAwarenessStoreState>): void {
  const merged = { ...state, ...next };
  if (
    merged.observation === state.observation
    && merged.ambient === state.ambient
    && merged.muted === state.muted
    && merged.enabled === state.enabled
    && merged.visibleOffers === state.visibleOffers
    && merged.coldStartOfferEnabled === state.coldStartOfferEnabled
  ) {
    return;
  }
  state = merged;
  emitStore();
}

export function registerLsaiAwarenessHandlers(next: LsaiAwarenessHandlers): () => void {
  handlers = next;
  return () => {
    if (handlers === next) handlers = null;
  };
}

export const lsaiAwarenessStore = {
  subscribe(listener: () => void): () => void {
    storeListeners.add(listener);
    return () => {
      storeListeners.delete(listener);
    };
  },
  getSnapshot(): LsaiAwarenessStoreState {
    return state;
  },
  show(observation: LsaiAwarenessObservation, options: { ambient?: boolean } = {}): void {
    if (!state.enabled || state.muted) return;
    setState({
      observation: { ...observation, presentation: options.ambient ? 'badge' : 'card' },
      ambient: Boolean(options.ambient),
    });
  },
  setAmbient(ambient: boolean): void {
    if (!state.observation) return;
    if (state.ambient === ambient) return;
    setState({
      ambient,
      observation: { ...state.observation, presentation: ambient ? 'badge' : 'card' },
    });
  },
  hide(): void {
    if (!state.observation) return;
    setState({ observation: null, ambient: false });
  },
  dismiss(): void {
    if (!state.observation) return;
    const observation = state.observation;
    setState({ observation: null, ambient: false });
    handlers?.onDismiss(observation);
  },
  open(): void {
    const observation = state.observation;
    if (!observation) return;
    setState({ observation: null, ambient: false });
    handlers?.onOpen(observation);
  },
  engageOffer(offerId: string): void {
    const observation = state.observation;
    if (!observation) return;
    const offer = observation.offers.find(item => item.id === offerId);
    if (!offer || !offer.available) return;
    setState({ observation: null, ambient: false });
    handlers?.onOffer(offer, observation);
  },
  submitIntent(intent: string): void {
    const observation = state.observation;
    const trimmed = intent.trim();
    if (!observation || !trimmed) return;
    setState({ observation: null, ambient: false });
    handlers?.onIntent(trimmed, observation);
  },
  mute(): void {
    setState({ muted: true, observation: null, ambient: false });
    handlers?.onMute();
  },
  unmute(): void {
    setState({ muted: false });
  },
  setMuted(muted: boolean): void {
    setState({ muted, observation: muted ? null : state.observation, ambient: muted ? false : state.ambient });
  },
  setEnabled(enabled: boolean): void {
    setState({ enabled, observation: enabled ? state.observation : null, ambient: enabled ? state.ambient : false });
  },
  setVisibleOffers(visibleOffers: number): void {
    const next = Math.min(5, Math.max(2, Math.round(visibleOffers)));
    if (next === state.visibleOffers) return;
    setState({ visibleOffers: next });
  },
  setColdStartOfferEnabled(coldStartOfferEnabled: boolean): void {
    if (state.coldStartOfferEnabled === coldStartOfferEnabled) return;
    setState({ coldStartOfferEnabled });
  },
};

/** Test/teardown reset. */
export function resetLsaiAwarenessStore(): void {
  state = {
    observation: null,
    ambient: false,
    muted: false,
    enabled: true,
    visibleOffers: DEFAULT_AWARENESS_DEV.visibleOffers,
    coldStartOfferEnabled: true,
  };
  handlers = null;
  emitStore();
}
