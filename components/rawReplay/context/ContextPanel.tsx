/**
 * Raw Replay 3D context card.
 *
 * Context is explicitly fetched, badged and attributed. The panel never hides
 * that the geometry is third-party reference data, and it is the only place
 * that starts a context request.
 */

import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  Copy,
  Layers3,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { SceneContextAttribution } from '../../../utils/sceneContext';
import type { ContextLayerVisibility } from '../../../services/rawReplay/context/sceneGeometry';
import type { SceneContextController } from './useSceneContext';

interface ContextPanelProps {
  controller: SceneContextController;
  layers: ContextLayerVisibility;
  onLayersChange: (layers: ContextLayerVisibility) => void;
}

const LAYER_OPTIONS: Array<{ key: keyof ContextLayerVisibility; label: string }> = [
  { key: 'buildings', label: 'Buildings' },
  { key: 'roads', label: 'Roads' },
  { key: 'barriers', label: 'Barriers' },
  { key: 'water', label: 'Water' },
  { key: 'trees', label: 'Trees' },
  { key: 'terrain', label: 'Terrain' },
];

const attributionLine = (attribution: SceneContextAttribution[]): string =>
  attribution.map(entry => `${entry.label} (${entry.license})`).join(' · ');

const StatusDot = ({ tone }: { tone: 'ready' | 'loading' | 'error' | 'idle' }) => (
  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${
    tone === 'ready'
      ? 'bg-emerald-400'
      : tone === 'loading'
        ? 'animate-pulse bg-cyan-400'
        : tone === 'error'
          ? 'bg-rose-400'
          : 'bg-slate-500'
  }`} />
);

export default function ContextPanel({ controller, layers, onLayersChange }: ContextPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [copied, setCopied] = useState(false);
  const document = controller.document;
  const tone = controller.status === 'ready'
    ? 'ready'
    : controller.status === 'loading'
      ? 'loading'
      : controller.status === 'error'
        ? 'error'
        : 'idle';

  const copyAttribution = async () => {
    if (!document) return;
    try {
      await navigator.clipboard.writeText(attributionLine(document.attribution));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard access can be denied; the links remain visible.
    }
  };

  const toggleLayer = (key: keyof ContextLayerVisibility) => {
    onLayersChange({ ...layers, [key]: !layers[key] });
  };

  return (
    <div className="pointer-events-auto absolute bottom-2 left-14 z-30 w-[min(340px,calc(100%-4rem))] overflow-hidden rounded-xl border border-cyan-300/20 bg-[#07131d]/95 text-slate-200 shadow-[0_18px_50px_-18px_rgba(0,0,0,0.95)] backdrop-blur-xl">
      <div className="flex items-center gap-2 px-3 py-2">
        <StatusDot tone={tone} />
        <button
          type="button"
          onClick={() => setExpanded(value => !value)}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-100">3D Context</span>
          <span className="rounded border border-cyan-300/25 bg-cyan-300/10 px-1 py-px text-[7px] font-bold uppercase tracking-[0.14em] text-cyan-200">Beta</span>
          {document && (
            <span className="ml-auto truncate text-[9px] text-slate-500">
              {document.stats.buildingCount.toLocaleString()} bldg
            </span>
          )}
          {expanded
            ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            : <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-500" />}
        </button>
      </div>

      {document && (
        <>
          <div className="flex items-center gap-1 border-t border-white/[0.06] px-3 py-1.5 text-[8px] leading-3 text-slate-500">
            <span className="shrink-0 rounded bg-cyan-300/10 px-1 py-px font-semibold uppercase tracking-[0.1em] text-cyan-200/80">Reference</span>
            <span className="truncate">Not survey truth · excluded from area, volume and exports</span>
          </div>
          {!expanded && (
            <div className="truncate border-t border-white/[0.06] px-3 py-1 text-[8px] text-slate-500">
              {document.attribution.map((entry, index) => (
                <span key={`${entry.label}-collapsed-${index}`}>
                  {index > 0 && <span className="px-1 text-slate-600">·</span>}
                  <a
                    href={entry.url}
                    target="_blank"
                    rel="noreferrer"
                    title={entry.license}
                    className="underline decoration-slate-600 underline-offset-2 hover:text-slate-300"
                  >
                    {entry.label}
                  </a>
                </span>
              ))}
            </div>
          )}
        </>
      )}

      {expanded && (
        <div className="border-t border-white/[0.06] px-3 py-2.5">
          {controller.status === 'idle' && (
            <div>
              <p className="text-[10px] leading-4 text-slate-400">
                Buildings, roads, water, trees and USGS 3DEP terrain within a capped 1.5 km site envelope.
              </p>
              {controller.locationMessage && (
                <p className="mt-2 flex gap-1.5 rounded border border-amber-300/20 bg-amber-300/[0.05] px-2 py-1.5 text-[9px] leading-4 text-amber-100/85">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                  {controller.locationMessage}
                </p>
              )}
              <button
                type="button"
                onClick={() => { void controller.load(); }}
                disabled={!controller.site.ok}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-cyan-300/40 bg-cyan-400/10 px-2.5 py-1.5 text-[10px] font-semibold text-cyan-100 transition hover:bg-cyan-400/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <CloudDownload className="h-3 w-3" />
                Load 3D context
              </button>
              <p className="mt-1.5 text-center text-[8px] text-slate-600">
                OSM + USGS 3DEP · nothing loads automatically
              </p>
            </div>
          )}

          {controller.status === 'loading' && (
            <div>
              <div className="flex items-center gap-2 text-[10px] text-slate-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" />
                <span>Querying OpenStreetMap and USGS 3DEP…</span>
                <span className="ml-auto font-mono text-[9px] text-slate-500">
                  {Math.max(0, Math.round(controller.elapsedMs / 1000))}s
                </span>
              </div>
              <p className="mt-1.5 text-[9px] leading-4 text-slate-500">
                First loads can take 20–60 seconds while the proxy builds and caches the site.
              </p>
              <button
                type="button"
                onClick={controller.cancel}
                className="mt-2 w-full rounded-md border border-slate-600/60 px-2.5 py-1.5 text-[10px] text-slate-300 hover:border-slate-400/60 hover:text-white"
              >
                Cancel
              </button>
            </div>
          )}

          {controller.status === 'error' && (
            <div>
              <p className="flex gap-1.5 rounded border border-rose-400/25 bg-rose-500/[0.07] px-2 py-1.5 text-[9px] leading-4 text-rose-100/90">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                {controller.error ?? '3D context could not be loaded.'}
              </p>
              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => { void controller.refresh(); }}
                  disabled={!controller.site.ok}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-cyan-300/35 bg-cyan-400/10 px-2 py-1.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-400/20 disabled:opacity-40"
                >
                  <RefreshCw className="h-3 w-3" />
                  Try again
                </button>
                {document && (
                  <button
                    type="button"
                    onClick={controller.remove}
                    className="rounded-md border border-slate-600/60 px-2 py-1.5 text-[10px] text-slate-300 hover:border-rose-400/50 hover:text-rose-200"
                  >
                    Remove
                  </button>
                )}
              </div>
              {document && (
                <div className="mt-2 border-t border-white/[0.06] pt-2 text-[8px] leading-3 text-slate-500">
                  Previous context is still shown ·{' '}
                  {document.attribution.map((entry, index) => (
                    <span key={`${entry.label}-error-${index}`}>
                      {index > 0 && <span className="px-1 text-slate-600">·</span>}
                      <a
                        href={entry.url}
                        target="_blank"
                        rel="noreferrer"
                        title={entry.license}
                        className="underline decoration-slate-600 underline-offset-2 hover:text-slate-300"
                      >
                        {entry.label}
                      </a>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {controller.status === 'ready' && document && (
            <div>
              <div className="flex items-center gap-2 text-[9px] text-slate-400">
                <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5">
                  {document.stats.buildingCount.toLocaleString()} buildings
                </span>
                <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5">
                  {document.stats.roadCount.toLocaleString()} roads
                </span>
                <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5">
                  {document.stats.treeCount.toLocaleString()} trees
                </span>
              </div>

              {!controller.coversSurvey && (
                <p className="mt-2 flex gap-1.5 rounded border border-amber-300/20 bg-amber-300/[0.05] px-2 py-1.5 text-[9px] leading-4 text-amber-100/85">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                  This context was loaded for a different site footprint. Remove it and load again for the current raw file.
                </p>
              )}

              <div className="mt-2 flex flex-wrap gap-1">
                {LAYER_OPTIONS.map(option => (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={layers[option.key]}
                    onClick={() => toggleLayer(option.key)}
                    className={`rounded border px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.08em] transition ${
                      layers[option.key]
                        ? 'border-cyan-300/35 bg-cyan-300/10 text-cyan-100'
                        : 'border-white/10 bg-white/[0.02] text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              {document.warnings.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {document.warnings.slice(0, 3).map((warning, index) => (
                    <li key={`${warning.code}-${index}`} className="flex gap-1.5 text-[8px] leading-3.5 text-amber-200/75">
                      <AlertTriangle className="mt-0.5 h-2.5 w-2.5 shrink-0" />
                      <span>{warning.message}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-2 flex items-center gap-1.5 border-t border-white/[0.06] pt-2">
                <Layers3 className="h-3 w-3 shrink-0 text-slate-500" />
                <div className="min-w-0 flex-1 text-[8px] leading-3 text-slate-500">
                  {document.attribution.map((entry, index) => (
                    <span key={`${entry.label}-${index}`}>
                      {index > 0 && <span className="px-1 text-slate-600">·</span>}
                      <a
                        href={entry.url}
                        target="_blank"
                        rel="noreferrer"
                        title={entry.license}
                        className="underline decoration-slate-600 underline-offset-2 hover:text-slate-300"
                      >
                        {entry.label}
                      </a>
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => { void copyAttribution(); }}
                  title="Copy attribution"
                  aria-label="Copy context attribution"
                  className="rounded border border-white/10 p-1 text-slate-400 hover:border-white/25 hover:text-slate-100"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                </button>
              </div>

              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => { void controller.refresh(); }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-600/60 px-2 py-1.5 text-[10px] text-slate-300 hover:border-cyan-300/40 hover:text-cyan-100"
                >
                  <RefreshCw className="h-3 w-3" />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={controller.remove}
                  className="flex items-center justify-center gap-1.5 rounded-md border border-slate-600/60 px-2 py-1.5 text-[10px] text-slate-400 hover:border-rose-400/50 hover:text-rose-200"
                >
                  <Trash2 className="h-3 w-3" />
                  Remove
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
