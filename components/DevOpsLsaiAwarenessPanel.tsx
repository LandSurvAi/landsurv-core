import React, { useMemo, useState, useSyncExternalStore } from 'react';
import type { LsaiAwarenessEventKind } from '../types.ts';
import {
  AWARENESS_KILL_SWITCH_EVENT,
  DEFAULT_AWARENESS_DEV,
  clearAwarenessCounters,
  clearAwarenessLog,
  isAwarenessKilled,
  lsaiAwarenessCounterStore,
  lsaiAwarenessLogStore,
  setAwarenessKilled,
  type LsaiAwarenessLogEntry,
} from '../services/lsaiAwareness.ts';

const EVENT_LABELS: Record<LsaiAwarenessEventKind, string> = {
  'aoi.held': 'AOI held',
  'aoi.released': 'AOI released',
  'aoi.replaced': 'AOI replaced',
  upload: 'Points or files uploaded',
  'deed.boundary': 'Deed or boundary processed',
  'projection.location': 'Projection or location resolved',
  'analysis.result': 'Analysis result lands',
  idle: 'User goes idle',
  'agent.edit': 'Agent-authored canvas edit',
  'cold.start': 'Empty workspace',
};

const OUTCOMES: Array<'all' | LsaiAwarenessLogEntry['outcome']> = [
  'all',
  'spoken',
  'vetoed',
  'failed',
  'timeout',
  'aborted',
  'suppressed',
];

const OUTCOME_STYLES: Record<LsaiAwarenessLogEntry['outcome'], string> = {
  spoken: 'text-emerald-300',
  vetoed: 'text-amber-300',
  failed: 'text-rose-300',
  timeout: 'text-rose-300',
  aborted: 'text-slate-400',
  suppressed: 'text-slate-400',
};

export const DevOpsLsaiAwarenessPanel: React.FC = () => {
  const counters = useSyncExternalStore(
    lsaiAwarenessCounterStore.subscribe,
    lsaiAwarenessCounterStore.getSnapshot,
    lsaiAwarenessCounterStore.getSnapshot,
  );
  const logs = useSyncExternalStore(
    lsaiAwarenessLogStore.subscribe,
    lsaiAwarenessLogStore.getSnapshot,
    lsaiAwarenessLogStore.getSnapshot,
  );
  const [killed, setKilled] = useState(() => isAwarenessKilled());
  const [kindFilter, setKindFilter] = useState<'all' | LsaiAwarenessEventKind>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | LsaiAwarenessLogEntry['outcome']>('all');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');

  React.useEffect(() => {
    const sync = () => setKilled(isAwarenessKilled());
    window.addEventListener(AWARENESS_KILL_SWITCH_EVENT, sync);
    return () => window.removeEventListener(AWARENESS_KILL_SWITCH_EVENT, sync);
  }, []);

  const totals = useMemo(
    () =>
      Object.values(counters).reduce(
        (sum, bucket) => ({
          shown: sum.shown + bucket.shown,
          dismissed: sum.dismissed + bucket.dismissed,
          accepted: sum.accepted + bucket.accepted,
          vetoed: sum.vetoed + bucket.vetoed,
          failed: sum.failed + bucket.failed,
          suppressed: sum.suppressed + bucket.suppressed,
        }),
        { shown: 0, dismissed: 0, accepted: 0, vetoed: 0, failed: 0, suppressed: 0 },
      ),
    [counters],
  );

  const filteredLogs = useMemo(
    () =>
      logs.filter(entry => {
        if (kindFilter !== 'all' && entry.event.kind !== kindFilter) return false;
        if (outcomeFilter !== 'all' && entry.outcome !== outcomeFilter) return false;
        return true;
      }),
    [kindFilter, logs, outcomeFilter],
  );

  const copyDiagnostics = async () => {
    const text = [
      'LSAI awareness diagnostics — facts stripped',
      `generated ${new Date().toISOString()}`,
      ...logs.map(
        entry =>
          `${new Date(entry.at).toISOString()} ${entry.event.kind} ${entry.outcome} ${entry.latencyMs}ms`,
      ),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
    window.setTimeout(() => setCopyState('idle'), 1800);
  };

  return (
    <div data-testid="devops-lsai-awareness-panel" className="space-y-6">
      <div>
        <h2 className="mb-2 text-xl font-bold text-white">LSAI Awareness</h2>
        <p className="max-w-4xl text-slate-400">
          Read-only operational view of the proactive LSAI pass. The local buffer never leaves this
          browser; diagnostics strip project facts by default.
        </p>
      </div>

      <section className="max-w-3xl rounded-lg border border-slate-700 bg-slate-800 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-white">Global kill switch</div>
            <div className="text-sm text-slate-400">
              <code className="font-mono text-cyan-200">lsai.awareness.enabled</code> is checked before
              every other gate. The env flag{' '}
              <code className="font-mono text-slate-300">VITE_LSAI_AWARENESS_DISABLED</code> still wins.
            </div>
          </div>
          <button
            type="button"
            data-testid="lsai-awareness-kill-switch"
            aria-pressed={!killed}
            onClick={() => {
              setAwarenessKilled(!killed);
              setKilled(!killed);
            }}
            className={`rounded-md px-4 py-2 text-sm font-semibold transition-colors ${
              killed
                ? 'bg-rose-600 text-white hover:bg-rose-500'
                : 'bg-emerald-600 text-white hover:bg-emerald-500'
            }`}
          >
            {killed ? 'Awareness disabled' : 'Awareness enabled'}
          </button>
        </div>
        <p className="mt-3 border-t border-slate-700 pt-3 text-xs text-slate-500">
          Turning the switch off removes pending observations, timers and badges in this browser.
          Already-engaged messages stay in the transcript.
        </p>
      </section>

      <section className="rounded-lg border border-slate-700 bg-slate-800 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-white">Live counters</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={clearAwarenessCounters}
              className="rounded border border-slate-600 px-2 py-1 text-xs text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
            >
              Reset counters
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700 text-[10px] uppercase tracking-[0.12em] text-slate-500">
                <th className="py-2 pr-3 font-semibold">Event family</th>
                <th className="px-2 py-2 text-right font-semibold">Shown</th>
                <th className="px-2 py-2 text-right font-semibold">Dismissed</th>
                <th className="px-2 py-2 text-right font-semibold">Accepted</th>
                <th className="px-2 py-2 text-right font-semibold">Vetoed</th>
                <th className="px-2 py-2 text-right font-semibold">Failed</th>
                <th className="px-2 py-2 text-right font-semibold">Suppressed</th>
              </tr>
            </thead>
            <tbody>
              {(Object.keys(EVENT_LABELS) as LsaiAwarenessEventKind[]).map(kind => {
                const bucket = counters[kind];
                return (
                  <tr key={kind} className="border-b border-slate-700/60 text-slate-300">
                    <td className="py-1.5 pr-3">{EVENT_LABELS[kind]}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{bucket.shown}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{bucket.dismissed}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-emerald-300">{bucket.accepted}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-amber-300">{bucket.vetoed}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-rose-300">{bucket.failed}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{bucket.suppressed}</td>
                  </tr>
                );
              })}
              <tr className="text-white">
                <td className="py-2 pr-3 font-semibold">Total</td>
                <td className="px-2 py-2 text-right font-semibold tabular-nums">{totals.shown}</td>
                <td className="px-2 py-2 text-right font-semibold tabular-nums">{totals.dismissed}</td>
                <td className="px-2 py-2 text-right font-semibold tabular-nums text-emerald-300">{totals.accepted}</td>
                <td className="px-2 py-2 text-right font-semibold tabular-nums text-amber-300">{totals.vetoed}</td>
                <td className="px-2 py-2 text-right font-semibold tabular-nums text-rose-300">{totals.failed}</td>
                <td className="px-2 py-2 text-right font-semibold tabular-nums text-slate-500">{totals.suppressed}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-slate-700 bg-slate-800 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-white">Install defaults</h3>
            <p className="text-xs text-slate-500">Developer Settings can override these locally per browser.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(DEFAULT_AWARENESS_DEV.eventToggles) as LsaiAwarenessEventKind[]).map(kind => {
            const on = DEFAULT_AWARENESS_DEV.eventToggles[kind] !== false;
            return (
              <span
                key={kind}
                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                  on
                    ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                    : 'border-slate-600 bg-slate-900 text-slate-500'
                }`}
              >
                {EVENT_LABELS[kind]} · {on ? 'on' : 'off'}
              </span>
            );
          })}
        </div>
      </section>

      <section className="rounded-lg border border-slate-700 bg-slate-800 p-4">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-semibold text-white">Local awareness log</h3>
            <p className="text-xs text-amber-200/80">
              Local only — do not share. Facts and text are not included when you copy diagnostics.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-slate-400">
              Event
              <select
                value={kindFilter}
                onChange={event => setKindFilter(event.target.value as 'all' | LsaiAwarenessEventKind)}
                className="ml-1 rounded border border-slate-600 bg-slate-900 px-1.5 py-1 text-xs text-slate-200"
              >
                <option value="all">All</option>
                {(Object.keys(EVENT_LABELS) as LsaiAwarenessEventKind[]).map(kind => (
                  <option key={kind} value={kind}>
                    {EVENT_LABELS[kind]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Outcome
              <select
                value={outcomeFilter}
                onChange={event =>
                  setOutcomeFilter(event.target.value as 'all' | LsaiAwarenessLogEntry['outcome'])
                }
                className="ml-1 rounded border border-slate-600 bg-slate-900 px-1.5 py-1 text-xs text-slate-200"
              >
                {OUTCOMES.map(outcome => (
                  <option key={outcome} value={outcome}>
                    {outcome === 'all' ? 'All' : outcome}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              data-testid="lsai-awareness-copy-diagnostics"
              onClick={() => void copyDiagnostics()}
              className="rounded border border-cyan-400/30 bg-cyan-400/10 px-2 py-1 text-xs font-semibold text-cyan-100 transition-colors hover:bg-cyan-400/20"
            >
              {copyState === 'copied' ? 'Copied' : copyState === 'error' ? 'Copy failed' : 'Copy diagnostics'}
            </button>
            <button
              type="button"
              data-testid="lsai-awareness-clear-log"
              onClick={clearAwarenessLog}
              className="rounded border border-slate-600 px-2 py-1 text-xs text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
            >
              Clear log
            </button>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <p className="text-sm text-slate-500">No local entries match this filter.</p>
        ) : (
          <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
            {filteredLogs.map((entry, index) => (
              <div
                key={`${entry.at}:${entry.event.id}:${index}`}
                className="rounded border border-slate-700/70 bg-slate-900/60 px-2.5 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-mono text-[10px] text-slate-500">
                    {new Date(entry.at).toLocaleTimeString([], { hour12: false })}
                  </span>
                  <span className="font-semibold text-slate-200">{EVENT_LABELS[entry.event.kind]}</span>
                  <span className={`font-semibold uppercase tracking-wide ${OUTCOME_STYLES[entry.outcome]}`}>
                    {entry.outcome}
                  </span>
                  <span className="text-slate-500">{entry.latencyMs} ms</span>
                  <span className="ml-auto font-mono text-[10px] text-slate-600">
                    {entry.model} · {entry.thinking}
                  </span>
                </div>
                {entry.text && <p className="mt-1 text-slate-300">{entry.text}</p>}
                {entry.why && <p className="mt-0.5 text-slate-500">why: {entry.why}</p>}
                {entry.error && <p className="mt-0.5 text-rose-300/80">error: {entry.error}</p>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default DevOpsLsaiAwarenessPanel;
