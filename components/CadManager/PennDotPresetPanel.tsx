import React, { useState } from 'react';
import type { StandardDefinition } from '../../contexts/types/CadManager.types.ts';
import { USACE_AEC_STANDARD } from '../../utils/defaultUsaceStandard.ts';
import { getStoredUserApiKey } from '../../services/apiAuth.ts';
import {
  PENNDOT_PRESET_NAME,
  createPennDotPreset,
  duplicateStandard,
  fetchPennDotStandard,
  isPennDotStandard,
  isReadOnlyStandard,
} from '../../services/pennDotStandard.ts';
import PennDotImportDialog from './PennDotImportDialog.tsx';

export interface PennDotPresetPanelProps {
  standard: StandardDefinition | null | undefined;
  onSelectStandard: (standard: StandardDefinition) => void;
  fetchImpl?: typeof fetch;
  token?: string | null;
  apiBaseUrl?: string;
  /** Injectable clock for tests. */
  now?: () => string;
}

function resolveApiBase(): string {
  const env = (import.meta as any)?.env;
  const configured = typeof env?.VITE_API_URL === 'string' ? env.VITE_API_URL.trim() : '';
  return configured.replace(/\/+$/, '');
}

/**
 * CAD Manager standard preset picker (T05): USACE baseline and the PennDOT
 * preset side by side. The PennDOT preset is read-only, shows its source URL,
 * retrieval date, version and draft label, fetches from the backend endpoint,
 * falls back to the manual upload dialog, and can be duplicated to edit.
 */
const PennDotPresetPanel: React.FC<PennDotPresetPanelProps> = ({
  standard,
  onSelectStandard,
  fetchImpl,
  token,
  apiBaseUrl,
  now,
}) => {
  const active = standard ?? null;
  const pennDotActive = isPennDotStandard(active);
  const readOnly = isReadOnlyStandard(active);
  const meta = active?.pennDotMeta;
  const hasData = pennDotActive && (active?.codes?.length ?? 0) > 0;

  const [cachedPennDot, setCachedPennDot] = useState<StandardDefinition | null>(
    pennDotActive && active ? active : null,
  );
  const [fetching, setFetching] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectPennDot = () => {
    if (pennDotActive) return;
    setError(null);
    setNotice(null);
    onSelectStandard(cachedPennDot ?? createPennDotPreset());
  };

  const selectUsace = () => {
    setError(null);
    setNotice(null);
    onSelectStandard(USACE_AEC_STANDARD);
  };

  const handleFetch = async (force: boolean) => {
    setFetching(true);
    setError(null);
    setNotice(null);
    try {
      const result = await fetchPennDotStandard({
        sourceId: 'modeling-standards',
        force,
        token: token ?? getStoredUserApiKey(),
        apiBaseUrl: apiBaseUrl ?? resolveApiBase(),
        fetchImpl,
      });
      if (result.ok) {
        setCachedPennDot(result.standard);
        onSelectStandard(result.standard);
        setNotice(
          `Loaded ${result.standard.codes.length} PennDOT codes.` +
            (result.response.draft ? ' This is a draft publication.' : ''),
        );
      } else {
        const failure = result as { message: string; manualUploadRequired: boolean };
        setError(failure.message);
        if (failure.manualUploadRequired) setIsImportOpen(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach PennDOT.');
    } finally {
      setFetching(false);
    }
  };

  const handleUploaded = (uploaded: StandardDefinition) => {
    setCachedPennDot(uploaded);
    onSelectStandard(uploaded);
    setIsImportOpen(false);
    setError(null);
    setNotice(`Uploaded ${uploaded.codes.length} PennDOT codes.`);
  };

  const handleDuplicate = () => {
    if (!active) return;
    const copy = duplicateStandard(active, { now: now ? now() : undefined });
    onSelectStandard(copy);
    setError(null);
    setNotice(`Created editable copy "${copy.name}".`);
  };

  const warnings = meta?.warnings ?? [];
  const sourceLabel = meta?.sourceUrl || meta?.sourceTitle || (active?.source?.startsWith('uploaded') ? 'Manual upload' : '');

  return (
    <section
      aria-label="CAD standard preset"
      data-testid="penn-dot-preset-panel"
      className="rounded-xl border border-white/[0.08] bg-[#0a111c] p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-[11.5px] font-semibold text-white">Standard preset</h2>
        <button
          type="button"
          aria-pressed={!pennDotActive}
          onClick={selectUsace}
          className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold transition-colors ${
            !pennDotActive
              ? 'border-cyan-400/40 bg-cyan-400/10 text-cyan-200'
              : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-slate-200'
          }`}
        >
          USACE A/E/C baseline
        </button>
        <button
          type="button"
          aria-pressed={pennDotActive}
          onClick={selectPennDot}
          className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold transition-colors ${
            pennDotActive
              ? 'border-cyan-400/40 bg-cyan-400/10 text-cyan-200'
              : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-slate-200'
          }`}
        >
          {PENNDOT_PRESET_NAME}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-2 rounded border border-rose-500/30 bg-rose-500/[0.08] px-2.5 py-1.5 text-[10.5px] text-rose-200">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-2 rounded border border-emerald-500/25 bg-emerald-500/[0.07] px-2.5 py-1.5 text-[10.5px] text-emerald-200">
          {notice}
        </p>
      )}

      {!pennDotActive && (
        <p className="mt-2 text-[10.5px] text-slate-500">
          USACE A/E/C baseline active. Select {PENNDOT_PRESET_NAME} to fetch or upload the official PennDOT tables.
        </p>
      )}

      {pennDotActive && !hasData && (
        <div
          data-testid="penn-dot-onboarding"
          className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-cyan-400/25 bg-cyan-400/[0.04] px-3 py-2.5"
        >
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-cyan-100">PennDOT data is not loaded yet</p>
            <p className="text-[10.5px] leading-relaxed text-slate-400">
              Fetch the official tables from PennDOT or upload a CSV or markdown table. The preset is read-only;
              duplicate it to edit.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleFetch(false)}
              disabled={fetching}
              data-testid="penn-dot-fetch"
              className="rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-2.5 py-1 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-400/20 disabled:opacity-50"
            >
              {fetching ? 'Fetching…' : 'Fetch from PennDOT'}
            </button>
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              data-testid="penn-dot-upload"
              className="rounded-lg border border-white/[0.12] bg-white/[0.03] px-2.5 py-1 text-[10px] font-semibold text-slate-200 hover:bg-white/[0.08]"
            >
              Upload table
            </button>
          </div>
        </div>
      )}

      {pennDotActive && hasData && active && (
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-100">{active.name}</span>
            {meta?.draft && (
              <span
                data-testid="penn-dot-draft"
                className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-200"
              >
                Draft publication
              </span>
            )}
            <span
              data-testid="penn-dot-readonly"
              className="rounded border border-white/[0.1] bg-white/[0.03] px-1.5 py-0.5 text-[9px] font-semibold text-slate-300"
            >
              {readOnly ? 'Read-only preset' : 'Editable copy'}
            </span>
            <span className="rounded border border-white/[0.08] bg-white/[0.02] px-1.5 py-0.5 text-[9px] text-slate-400">
              {active.codes.length} codes
            </span>
          </div>

          <dl className="grid grid-cols-1 gap-1 text-[10px] text-slate-400 sm:grid-cols-2">
            <div className="flex gap-1.5">
              <dt className="text-slate-500">Version:</dt>
              <dd className="font-mono text-slate-300">{meta?.version ?? active.version}</dd>
            </div>
            <div className="flex min-w-0 gap-1.5">
              <dt className="shrink-0 text-slate-500">Retrieved:</dt>
              <dd className="truncate font-mono text-slate-300" title={meta?.retrievedAt ?? active.lastUpdated}>
                {meta?.retrievedAt ?? active.lastUpdated}
              </dd>
            </div>
            {sourceLabel && (
              <div className="flex min-w-0 gap-1.5 sm:col-span-2">
                <dt className="shrink-0 text-slate-500">Source:</dt>
                <dd className="min-w-0 truncate">
                  {meta?.sourceUrl ? (
                    <a
                      href={meta.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-cyan-300 underline decoration-cyan-500/40 hover:text-cyan-200"
                    >
                      {meta.sourceUrl}
                    </a>
                  ) : (
                    <span className="text-slate-300">{sourceLabel}</span>
                  )}
                </dd>
              </div>
            )}
          </dl>

          {warnings.includes('linetype_defaulted') && (
            <p className="text-[10px] text-slate-500">
              Linetype is not published in the survey tables; rows default to CONTINUOUS.
            </p>
          )}
          {warnings.includes('manual_upload') && (
            <p className="text-[10px] text-slate-500">Uploaded manually by the user.</p>
          )}
          <p className="text-[10px] text-slate-500">
            {readOnly
              ? 'This preset is read-only. Duplicate it to edit; exports stay read-only.'
              : 'Editable copy of the PennDOT preset. Export mapping stays active.'}
          </p>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleFetch(true)}
              disabled={fetching}
              data-testid="penn-dot-update"
              className="rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-2.5 py-1 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-400/20 disabled:opacity-50"
            >
              {fetching ? 'Fetching…' : 'Update from PennDOT'}
            </button>
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="rounded-lg border border-white/[0.12] bg-white/[0.03] px-2.5 py-1 text-[10px] font-semibold text-slate-200 hover:bg-white/[0.08]"
            >
              Upload table
            </button>
            {readOnly && (
              <button
                type="button"
                onClick={handleDuplicate}
                data-testid="penn-dot-duplicate"
                className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/20"
              >
                Duplicate to edit
              </button>
            )}
          </div>
        </div>
      )}

      {isImportOpen && (
        <PennDotImportDialog
          onClose={() => setIsImportOpen(false)}
          onSave={handleUploaded}
          fetchError={error}
          now={now}
        />
      )}
    </section>
  );
};

export default PennDotPresetPanel;
