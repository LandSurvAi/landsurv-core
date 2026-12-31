import React, { useSyncExternalStore } from 'react';
import type {
  LsaiAwarenessEventKind,
  Settings,
} from '../types.ts';
import {
  DEFAULT_AWARENESS_DEV,
  clearAwarenessLog,
  lsaiAwarenessLogStore,
  lsaiAwarenessStore,
  normalizeAwarenessSettings,
  setAwarenessLogLimit,
} from '../services/lsaiAwareness.ts';

interface LsaiAwarenessSettingsProps {
  settings: Settings;
  onSettingChange: (key: keyof Settings, value: unknown) => void;
  developer?: boolean;
}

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

const numberKeys = [
  ['idleMs', 'Idle threshold (ms)', 10_000, 300_000],
  ['debounceMs', 'Debounce (ms)', 0, 10_000],
  ['timeoutMs', 'Background call timeout (ms)', 2_000, 20_000],
  ['maxOffers', 'Max offers', 3, 12],
  ['visibleOffers', 'Visible offers', 2, 5],
  ['cooldownMs', 'Optional cooldown (ms)', 0, 600_000],
] as const;

export const LsaiAwarenessSettings: React.FC<LsaiAwarenessSettingsProps> = ({
  settings,
  onSettingChange,
  developer = false,
}) => {
  const store = useSyncExternalStore(
    lsaiAwarenessStore.subscribe,
    lsaiAwarenessStore.getSnapshot,
    lsaiAwarenessStore.getSnapshot,
  );
  const logs = useSyncExternalStore(
    lsaiAwarenessLogStore.subscribe,
    lsaiAwarenessLogStore.getSnapshot,
    lsaiAwarenessLogStore.getSnapshot,
  );
  const config = normalizeAwarenessSettings(settings);
  const dev = settings.lsaiAwarenessDev ?? {};

  const updateDev = (patch: Partial<typeof dev>) => {
    onSettingChange('lsaiAwarenessDev', { ...dev, ...patch });
  };

  if (!developer) {
    return (
      <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-3 light-theme:bg-gray-100 light-theme:border-gray-300">
        <div>
          <h4 className="text-sm font-semibold text-gray-100 light-theme:text-gray-800">LSAI Awareness</h4>
          <p className="mt-0.5 text-xs text-gray-500">
            LSAI can notice what you just did — an AOI, an upload, a finished analysis — and offer the next useful step in Quick Thought.
          </p>
        </div>
        <label className="flex items-center gap-3 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={settings.lsaiAwarenessEnabled !== false}
            onChange={event => onSettingChange('lsaiAwarenessEnabled', event.target.checked)}
            className="w-4 h-4"
          />
          <span className="text-sm font-medium text-gray-300 light-theme:text-gray-700">Let LSAI notice what I'm doing</span>
        </label>
        <label className="flex items-center gap-3 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={settings.lsaiAwarenessIntentPrompt !== false}
            onChange={event => onSettingChange('lsaiAwarenessIntentPrompt', event.target.checked)}
            className="w-4 h-4"
          />
          <span className="text-sm font-medium text-gray-300 light-theme:text-gray-700">Ask what I'm working on</span>
        </label>
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <span className={`h-2 w-2 rounded-full ${store.muted ? 'bg-amber-400' : 'bg-emerald-400'}`} />
          <span>{store.muted ? 'Quiet in this project' : 'On in this project'}</span>
          {store.muted && (
            <button
              type="button"
              onClick={() => lsaiAwarenessStore.unmute()}
              className="ml-auto rounded border border-white/15 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-white/70 hover:bg-white/[0.08]"
            >
              Start noticing again
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-3 light-theme:bg-gray-100 light-theme:border-gray-300">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-gray-100 light-theme:text-gray-800">LSAI Awareness</h4>
          <p className="mt-0.5 text-xs text-gray-500">
            Background pass: {`Gemini 3.8 Flash · LOW`}. Host proposes, the model may veto. Local logs only.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            lsaiAwarenessStore.hide();
          }}
          className="rounded border border-white/15 bg-white/[0.04] px-2 py-1 text-[10px] font-semibold text-white/65 hover:bg-white/[0.08]"
        >
          Clear current card
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(EVENT_LABELS) as LsaiAwarenessEventKind[]).map(kind => (
          <label key={kind} className="flex items-center gap-2 text-[11px] text-gray-300 light-theme:text-gray-700">
            <input
              type="checkbox"
              checked={config.eventToggles[kind] !== false}
              onChange={event => updateDev({
                eventToggles: { ...(dev.eventToggles ?? {}), [kind]: event.target.checked },
              })}
              className="h-3.5 w-3.5"
            />
            {EVENT_LABELS[kind]}
          </label>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {numberKeys.map(([key, label, min, max]) => (
          <label key={key} className="text-[11px] text-gray-400 light-theme:text-gray-600">
            <span className="block">{label}</span>
            <input
              type="number"
              min={min}
              max={max}
              value={config[key] as number}
              onChange={event => updateDev({ [key]: Number(event.target.value) } as Partial<typeof dev>)}
              className="mt-0.5 w-full rounded border border-gray-600 bg-gray-800 px-2 py-1 text-[11px] text-gray-200 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
            />
          </label>
        ))}
        <label className="text-[11px] text-gray-400 light-theme:text-gray-600">
          <span className="block">Local log size</span>
          <input
            type="number"
            min={10}
            max={200}
            value={config.localLogLimit}
            onChange={event => {
              const next = Number(event.target.value);
              updateDev({ localLogLimit: next });
              setAwarenessLogLimit(next);
            }}
            className="mt-0.5 w-full rounded border border-gray-600 bg-gray-800 px-2 py-1 text-[11px] text-gray-200 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
          />
        </label>
      </div>

      <label className="flex items-center gap-2 text-[11px] text-gray-300 light-theme:text-gray-700">
        <input
          type="checkbox"
          checked={dev.templateFallback === true}
          onChange={event => updateDev({ templateFallback: event.target.checked })}
          className="h-3.5 w-3.5"
        />
        Render a deterministic template if the background call fails (debug only)
      </label>

      <div className="rounded border border-gray-600 bg-gray-800/50 p-2 light-theme:border-gray-300 light-theme:bg-white">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-gray-400">Local call log · {logs.length}</span>
          <button
            type="button"
            onClick={() => clearAwarenessLog()}
            className="rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[9px] font-semibold text-white/60 hover:bg-white/[0.08]"
          >
            Clear
          </button>
        </div>
        <div className="mt-1 max-h-40 space-y-1 overflow-y-auto font-mono text-[9px] leading-snug text-gray-400">
          {logs.length === 0 && <div className="text-gray-500">No calls yet.</div>}
          {logs.map((entry, index) => (
            <div key={`${entry.at}-${index}`} className="border-b border-white/[0.05] pb-1 last:border-0">
              <div className="flex items-center gap-2">
                <span className={
                  entry.outcome === 'spoken' ? 'text-emerald-300'
                    : entry.outcome === 'vetoed' ? 'text-amber-300'
                      : entry.outcome === 'failed' || entry.outcome === 'timeout' ? 'text-rose-300'
                        : 'text-gray-400'
                }>
                  {entry.outcome}
                </span>
                <span>{entry.event.kind}</span>
                <span className="ml-auto">{entry.latencyMs} ms</span>
              </div>
              {entry.text && <div className="text-gray-300">“{entry.text}”</div>}
              {entry.error && <div className="text-rose-300">{entry.error}</div>}
            </div>
          ))}
        </div>
        <p className="mt-1 text-[9px] text-gray-500">Local only — never uploaded. This buffer is not saved in .lsvz.</p>
      </div>

      <div className="text-[10px] text-gray-500">
        Defaults: idle {DEFAULT_AWARENESS_DEV.idleMs} ms · debounce {DEFAULT_AWARENESS_DEV.debounceMs} ms · timeout{' '}
        {DEFAULT_AWARENESS_DEV.timeoutMs} ms. Model and thinking are pinned; changing the user model does not change this pass.
      </div>
    </div>
  );
};

export default LsaiAwarenessSettings;
