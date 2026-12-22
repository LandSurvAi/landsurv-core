import type {
  A2UIScoutActivityEvent,
  ScoutCandidateAudit,
  ScoutCredentialRequest,
  ScoutCredentialRequestStatus,
  ScoutJurisdictionResolution,
  ScoutNarration,
  ScoutRun,
  ScoutRunStats,
} from '../types.ts';

type Listener = () => void;

const NARRATION_TTL_MS = 9_000;
const MAX_RUNS = 40;
const MAX_EVENTS = 120;
const MAX_CANDIDATES = 30;

interface ScoutStoreState {
  runs: Record<string, ScoutRun>;
  order: string[];
  primaryRunId: string | null;
  narration: ScoutNarration | null;
  credentialRequest: ScoutCredentialRequest | null;
  stopHandler: (() => void) | null;
}

const listeners = new Set<Listener>();

let state: ScoutStoreState = {
  runs: {},
  order: [],
  primaryRunId: null,
  narration: null,
  credentialRequest: null,
  stopHandler: null,
};

function emit(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      /* a broken surface must not break a live Scout run */
    }
  }
}

function emptyStats(): ScoutRunStats {
  return {
    found: 0,
    accepted: 0,
    rejected: 0,
    verified: 0,
    cacheHit: false,
    indexHit: false,
    browserHops: 0,
  };
}

function activeRunIds(): string[] {
  return state.order.filter(id => state.runs[id]?.status === 'running');
}

function choosePrimary(preferred?: string | null): string | null {
  if (preferred && state.runs[preferred]) return preferred;
  const running = activeRunIds();
  if (running.length > 0) return running[running.length - 1];
  return state.order[state.order.length - 1] ?? null;
}

function pruneRuns(): void {
  if (state.order.length <= MAX_RUNS) return;
  const removable = state.order.filter(id => state.runs[id]?.status !== 'running');
  while (state.order.length > MAX_RUNS && removable.length > 0) {
    const id = removable.shift()!;
    delete state.runs[id];
    state.order = state.order.filter(runId => runId !== id);
    if (state.primaryRunId === id) state.primaryRunId = choosePrimary();
  }
}

/** Module-level live state so an A2UI surface keeps updating across re-renders. */
export const scoutActivityStore = {
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  getSnapshot: (): ScoutRun | null => {
    const id = state.primaryRunId;
    return id ? state.runs[id] ?? null : null;
  },

  getActiveRunCount: (): number => activeRunIds().length,

  getRun: (id: string | null | undefined): ScoutRun | null =>
    id ? state.runs[id] ?? null : null,

  getRuns: (): ScoutRun[] => state.order.map(id => state.runs[id]).filter(Boolean),

  getActiveRuns: (): ScoutRun[] =>
    activeRunIds().map(id => state.runs[id]).filter(Boolean),

  getNarration: (): ScoutNarration | null => state.narration,

  getCredentialRequest: (): ScoutCredentialRequest | null => state.credentialRequest,

  begin(input: { id: string; title: string; subtitle?: string; sessionId?: string }): ScoutRun {
    const now = Date.now();
    // A resolved sign-in belongs to the run that asked for it. Keep a pending
    // request alive across runs; the user may still be typing.
    if (
      state.credentialRequest
      && state.credentialRequest.status !== 'pending'
      && state.credentialRequest.status !== 'authenticating'
    ) {
      state.credentialRequest = null;
    }
    const run: ScoutRun = {
      id: input.id,
      sessionId: input.sessionId,
      title: input.title,
      subtitle: input.subtitle,
      status: 'running',
      startedAt: now,
      events: [
        {
          at: now,
          phase: 'start',
          kind: 'start',
          message: 'Scout is grounding the run to the project footprint.',
          level: 'info',
          runId: input.id,
        },
      ],
      candidates: [],
      warnings: [],
      stats: emptyStats(),
    };
    state.runs[input.id] = run;
    state.order = [...state.order.filter(id => id !== input.id), input.id];
    state.primaryRunId = input.id;
    pruneRuns();
    emit();
    return run;
  },

  push(id: string, event: A2UIScoutActivityEvent): void {
    const run = state.runs[id];
    if (!run || run.status !== 'running') return;
    state.runs[id] = {
      ...run,
      events: [...run.events, { ...event, runId: id }].slice(-MAX_EVENTS),
    };
    emit();
  },

  finish(
    id: string,
    status: Exclude<ScoutRun['status'], 'running'>,
    summary?: string,
  ): void {
    const run = state.runs[id];
    if (!run || run.status !== 'running') return;
    state.runs[id] = {
      ...run,
      status,
      summary,
      finishedAt: Date.now(),
    };
    state.primaryRunId = choosePrimary(state.primaryRunId === id ? null : state.primaryRunId);
    emit();
  },

  cancelCurrent(summary = 'Stopped by the user.'): void {
    const id = state.primaryRunId;
    if (!id) return;
    const run = state.runs[id];
    if (!run || run.status !== 'running') return;
    state.runs[id] = {
      ...run,
      status: 'cancelled',
      summary,
      finishedAt: Date.now(),
    };
    emit();
  },

  cancelRun(id: string, summary = 'Stopped by the user.'): void {
    const run = state.runs[id];
    if (!run || run.status !== 'running') return;
    state.runs[id] = {
      ...run,
      status: 'cancelled',
      summary,
      finishedAt: Date.now(),
    };
    if (state.primaryRunId === id) state.primaryRunId = choosePrimary();
    emit();
  },

  setCandidates(id: string, candidates: ScoutCandidateAudit[]): void {
    const run = state.runs[id];
    if (!run) return;
    const capped = candidates.slice(0, MAX_CANDIDATES);
    state.runs[id] = {
      ...run,
      candidates: capped,
      stats: {
        ...run.stats,
        found: capped.length,
        accepted: capped.filter(candidate => candidate.decision !== 'rejected').length,
        rejected: capped.filter(candidate => candidate.decision === 'rejected').length,
        verified: capped.filter(candidate => candidate.verified).length,
      },
    };
    emit();
  },

  setJurisdiction(id: string, jurisdiction: ScoutJurisdictionResolution): void {
    const run = state.runs[id];
    if (!run) return;
    state.runs[id] = { ...run, jurisdiction };
    emit();
  },

  setWarnings(id: string, warnings: string[]): void {
    const run = state.runs[id];
    if (!run) return;
    state.runs[id] = { ...run, warnings: [...warnings].slice(0, 12) };
    emit();
  },

  setCacheHit(id: string, cacheHit: boolean): void {
    const run = state.runs[id];
    if (!run) return;
    state.runs[id] = { ...run, stats: { ...run.stats, cacheHit } };
    emit();
  },

  setIndexHit(id: string, indexHit: boolean, indexLatencyMs?: number): void {
    const run = state.runs[id];
    if (!run) return;
    state.runs[id] = {
      ...run,
      stats: {
        ...run.stats,
        indexHit,
        ...(typeof indexLatencyMs === 'number' ? { indexLatencyMs } : {}),
      },
    };
    emit();
  },

  /**
   * Open a sign-in card. One request at a time: a repeat for the same portal
   * returns the request already on screen instead of stacking another card.
   */
  requestCredentials(
    input: Omit<ScoutCredentialRequest, 'id' | 'status' | 'requestedAt'> & { id?: string },
  ): ScoutCredentialRequest {
    const open = state.credentialRequest;
    if (open && open.portalId === input.portalId && open.status === 'pending') return open;

    const now = Date.now();
    const request: ScoutCredentialRequest = {
      ...input,
      id: input.id ?? `scout-cred-${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      status: 'pending',
      requestedAt: now,
    };
    state.credentialRequest = request;

    if (input.runId) {
      const run = state.runs[input.runId];
      if (run && run.status === 'running') {
        const event: A2UIScoutActivityEvent = {
          at: now,
          phase: 'credentials',
          kind: 'credentials',
          message: `${input.label} requires a sign-in; the card is open in Quick Thought.`,
          url: input.loginUrl,
          level: 'warn',
          runId: input.runId,
        };
        state.runs[input.runId] = {
          ...run,
          events: [...run.events, event].slice(-MAX_EVENTS),
        };
      }
    }
    emit();
    return request;
  },

  /**
   * Change what the open card is asking for without replacing it — used when
   * the portal moves the user to a verification step ("check your email").
   * An empty notice clears the previous instruction.
   */
  setCredentialRequestPrompt(
    id: string,
    prompt: { fields?: ScoutCredentialRequest['fields']; notice?: string },
  ): void {
    const request = state.credentialRequest;
    if (!request || request.id !== id) return;
    state.credentialRequest = {
      ...request,
      ...(prompt.fields?.length ? { fields: prompt.fields } : {}),
      ...(prompt.notice !== undefined ? { notice: prompt.notice } : {}),
    };
    emit();
  },

  setCredentialRequestStatus(
    id: string,
    status: ScoutCredentialRequestStatus,
    message?: string,
  ): void {
    const request = state.credentialRequest;
    if (!request || request.id !== id) return;
    const terminal = status !== 'pending' && status !== 'authenticating';
    state.credentialRequest = {
      ...request,
      status,
      message: message ?? request.message,
      resolvedAt: terminal ? Date.now() : undefined,
    };
    emit();
  },

  dismissCredentialRequest(id?: string): void {
    const request = state.credentialRequest;
    if (!request || (id && request.id !== id)) return;
    state.credentialRequest = null;
    emit();
  },

  narrate(
    runId: string,
    text: string,
    tone: ScoutNarration['tone'] = 'info',
  ): void {
    const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const at = Date.now();
    state.narration = {
      runId,
      text: clean.slice(0, 180),
      at,
      expiresAt: at + NARRATION_TTL_MS,
      tone,
    };
    emit();
  },

  clearNarration(): void {
    if (!state.narration) return;
    state.narration = null;
    emit();
  },

  setStopHandler(handler: (() => void) | null): void {
    state.stopHandler = handler;
  },

  requestStop(): void {
    try {
      state.stopHandler?.();
    } catch {
      /* stopping is best-effort; the run also has its own signal */
    }
  },

  reset(): void {
    state = {
      runs: {},
      order: [],
      primaryRunId: null,
      narration: null,
      credentialRequest: null,
      stopHandler: state.stopHandler,
    };
    emit();
  },
};

export const SCOUT_NARRATION_TTL_MS = NARRATION_TTL_MS;

export default scoutActivityStore;
