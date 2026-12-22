import React, { useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  FileText,
  Globe,
  Layers,
  MapPin,
  PencilRuler,
  Search,
  Target,
  Trash2,
} from 'lucide-react';
import { SettingsContext, type AoiBoundary, type ProjectionSetting } from '../types.ts';
import type { GeocodedSuggestion } from '../utils/arcgisServerClient.ts';
import { formatCalcAcres, formatCalcNumber } from '../utils/calc.ts';
import { projectionDisplayCode } from '../utils/projections.ts';
import ProjectionSelectionModal from './ProjectionSelectionModal.tsx';
import { A2UIHostContext } from './A2UISurface.tsx';
import { SectionChip } from './common/SectionChip.tsx';
import { SurfaceHelpButton } from './help/SurfaceHelpButton.tsx';

type AoiActionOutcome = { ok: boolean; message?: string } | void;

const SECTION_TONES = {
  cyan: {
    icon: 'text-cyan-300',
    iconLight: 'surface-light:text-cyan-700',
    count: 'border-cyan-400/25 bg-cyan-400/[0.08] text-cyan-200',
    countLight: 'surface-light:border-cyan-600/25 surface-light:bg-cyan-50 surface-light:text-cyan-700',
  },
  amber: {
    icon: 'text-amber-300',
    iconLight: 'surface-light:text-amber-700',
    count: 'border-amber-400/25 bg-amber-400/[0.08] text-amber-200',
    countLight: 'surface-light:border-amber-600/25 surface-light:bg-amber-50 surface-light:text-amber-700',
  },
  violet: {
    icon: 'text-violet-300',
    iconLight: 'surface-light:text-violet-700',
    count: 'border-violet-400/25 bg-violet-400/[0.08] text-violet-200',
    countLight: 'surface-light:border-violet-600/25 surface-light:bg-violet-50 surface-light:text-violet-700',
  },
} as const;

const rowClass =
  'group flex w-full items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2 py-1.5 text-left transition-colors hover:border-cyan-400/30 hover:bg-cyan-400/[0.06] disabled:cursor-not-allowed disabled:opacity-50 surface-light:border-gray-200 surface-light:bg-gray-50 surface-light:hover:border-cyan-600/40 surface-light:hover:bg-cyan-50';

const iconTileClass =
  'flex h-6 w-6 shrink-0 items-center justify-center rounded-md border bg-black/20 surface-light:bg-white';

const sourceLabel = (source: AoiBoundary['source']): string => {
  switch (source) {
    case 'address':
      return 'address envelope';
    case 'boundary':
      return 'deed boundary copy';
    case 'inclusion':
      return 'inclusion copy';
    case 'drawn':
      return 'drawn on canvas';
    default:
      return 'held boundary';
  }
};

const Section: React.FC<{
  title: string;
  count: number;
  tone: keyof typeof SECTION_TONES;
  icon: React.ReactNode;
  testId: string;
  children: React.ReactNode;
}> = ({ title, count, tone, icon, testId, children }) => {
  const colors = SECTION_TONES[tone];
  return (
    <section
      data-testid={testId}
      className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#071019]/85 surface-light:border-gray-300 surface-light:bg-white"
    >
      <div className="flex items-center gap-1.5 border-b border-white/[0.06] bg-white/[0.025] px-2.5 py-1.5 surface-light:border-gray-200 surface-light:bg-gray-50">
        <span className={`${colors.icon} ${colors.iconLight} flex h-3 w-3 items-center justify-center`}>{icon}</span>
        <h3 className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400 surface-light:text-gray-500">
          {title}
        </h3>
        <span
          className={`ml-auto rounded-full border px-1.5 py-0.5 font-mono text-[8.5px] font-semibold tabular-nums ${colors.count} ${colors.countLight}`}
        >
          {count}
        </span>
      </div>
      <div className="space-y-1 p-1.5">{children}</div>
    </section>
  );
};

const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  hint: string;
  tone?: keyof typeof SECTION_TONES;
}> = ({ icon, title, hint, tone = 'cyan' }) => (
  <div className="flex items-start gap-2 rounded-lg border border-dashed border-white/10 bg-white/[0.012] px-2.5 py-2 surface-light:border-gray-300 surface-light:bg-gray-50">
    <span className={`${SECTION_TONES[tone].icon} ${SECTION_TONES[tone].iconLight} mt-0.5 shrink-0`}>{icon}</span>
    <div className="min-w-0">
      <p className="text-[10.5px] font-medium leading-snug text-slate-300 surface-light:text-gray-700">{title}</p>
      <p className="mt-0.5 text-[9.5px] leading-snug text-slate-500 surface-light:text-gray-500">{hint}</p>
    </div>
  </div>
);

interface A2UIAoiSurfaceProps {
  /** Placement supplied by the standard A2UI surface chrome. */
  presentation?: 'inline' | 'floating' | 'docked';
}

/**
 * Area-of-Interest chips. This is deliberately a small A2UI surface rather
 * than another canvas panel: an AOI is a scope decision, so it belongs beside
 * the request that will consume it (parcels, soils, contours, Visual QA).
 */
export const A2UIAoiSurface: React.FC<A2UIAoiSurfaceProps> = ({ presentation = 'inline' }) => {
  const host = useContext(A2UIHostContext);
  const settingsContext = useContext(SettingsContext);
  const projection = settingsContext?.settings.projection ?? null;
  const [projectionPickerOpen, setProjectionPickerOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<GeocodedSuggestion[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [suggestionIndex, setSuggestionIndex] = useState(-1);
  const [suggesting, setSuggesting] = useState(false);
  const suggestRequestRef = useRef(0);
  const rawGridId = useId();
  const footprintGridId = `aoi-footprint-grid-${rawGridId.replace(/:/g, '')}`;

  const aois = host.aoiBoundaries ?? [];
  const inclusions = host.inclusionBoundaries ?? [];
  const boundaryFiles = host.boundaryDeedFiles ?? [];
  const activeAoi = useMemo(
    () => aois.find(boundary => boundary.id === host.activeAoiBoundaryId) ?? null,
    [aois, host.activeAoiBoundaryId],
  );
  const footprint = activeAoi ? host.aoiFootprints?.[activeAoi.id] : undefined;
  const footprintArea = activeAoi ? host.aoiAreas?.[activeAoi.id] : undefined;
  const showTitle = presentation === 'inline';
  const suggestionsEnabled = Boolean(host.onCreateAoiFromAddress || host.onLookupAddress);
  const showSuggestions = suggestionsEnabled && suggestionsOpen && suggestions.length > 0;

  // Typeahead first, precise geocode on submit: suggestions are a convenience
  // and never block the address form.
  useEffect(() => {
    const query = address.trim();
    if (!suggestionsEnabled || query.length < 3) {
      setSuggestions([]);
      setSuggestionIndex(-1);
      setSuggesting(false);
      return;
    }
    const requestId = ++suggestRequestRef.current;
    setSuggesting(true);
    const timer = window.setTimeout(() => {
      void import('../utils/arcgisServerClient.ts')
        .then(({ suggestPlaces }) => suggestPlaces(query, { limit: 6 }))
        .then(results => {
          if (suggestRequestRef.current !== requestId) return;
          setSuggestions(results);
          setSuggestionIndex(-1);
          setSuggestionsOpen(results.length > 0);
        })
        .catch(() => {
          if (suggestRequestRef.current !== requestId) return;
          setSuggestions([]);
        })
        .finally(() => {
          if (suggestRequestRef.current === requestId) setSuggesting(false);
        });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [address, suggestionsEnabled]);

  const run = async (key: string, action: () => AoiActionOutcome | Promise<AoiActionOutcome>) => {
    if (busy) return;
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const outcome = await action() as { ok?: boolean; message?: string } | undefined;
      if (outcome && outcome.ok === false) {
        setError(outcome.message || 'Could not create that AOI.');
        return;
      }
      setNotice(outcome?.message || 'AOI updated.');
      setAddress('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  // One click: a chosen suggestion fills the field and, when the host can hold
  // an AOI, submits it immediately. Zoom-only hosts keep the address for the
  // separate Zoom action.
  const pickSuggestion = (suggestion: GeocodedSuggestion) => {
    setAddress(suggestion.label);
    setSuggestions([]);
    setSuggestionsOpen(false);
    setSuggestionIndex(-1);
    setError(null);
    setNotice(null);
    const createAoiFromAddress = host.onCreateAoiFromAddress;
    if (!createAoiFromAddress) return;
    void run('address', async () => {
      const outcome = await createAoiFromAddress(suggestion.label);
      if (!outcome) return { ok: false, message: 'Address lookup is not available.' };
      return outcome;
    });
  };

  const drawAoi = () => {
    host.onStartAoiDraw?.();
    setNotice('AOI draw armed — click the canvas to start the boundary. Close the loop to hold it.');
    setError(null);
  };

  const applyProjection = (next: ProjectionSetting) => {
    settingsContext?.setSettings(prev => ({ ...prev, projection: next }));
    setProjectionPickerOpen(false);
    setError(null);
    setNotice(
      `Projection set to ${next.zoneName ?? 'custom CRS'} (${projectionDisplayCode(next.epsg)}).`,
    );
  };

  const projectionLabel = projection?.epsg
    ? `${projection.zoneName ? `${projection.zoneName} · ` : ''}${projectionDisplayCode(projection.epsg)}`
    : 'Not set';

  return (
    <div
      data-testid="a2ui-aoi-surface"
      className="space-y-2.5 p-3 text-slate-200 surface-light:text-gray-800"
    >
      <header className="flex items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-gradient-to-br from-cyan-400/25 via-cyan-400/10 to-transparent text-cyan-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_18px_-8px_rgba(34,211,238,0.55)] surface-light:border-cyan-600/30 surface-light:from-cyan-500/15 surface-light:via-cyan-400/5 surface-light:text-cyan-700 surface-light:shadow-none">
          <Target className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          {showTitle && (
            <h2 className="text-[13px] font-semibold tracking-tight text-white surface-light:text-gray-900">
              Area of Interest
            </h2>
          )}
          <p className="text-[10px] leading-snug text-slate-400 surface-light:text-gray-600">
            A held AOI clips parcels, soils, contours and other imports just like an inclusion boundary, or jump straight to an address.
          </p>
        </div>
        <SurfaceHelpButton
          topicId="aoi-overview"
          source="aoi_header"
          label="Open Area of Interest guide"
          title="Area of Interest guide"
          testId="aoi-help"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.1] bg-white/[0.03] text-slate-400 transition-colors hover:border-cyan-400/35 hover:bg-cyan-400/[0.08] hover:text-cyan-200 surface-light:border-gray-300 surface-light:bg-white surface-light:text-gray-500 surface-light:hover:border-cyan-600/40 surface-light:hover:bg-cyan-50 surface-light:hover:text-cyan-700"
        />
        <span
          className={`shrink-0 rounded-full border px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.12em] ${
            activeAoi
              ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200 surface-light:border-emerald-600/30 surface-light:bg-emerald-50 surface-light:text-emerald-700'
              : 'border-white/10 bg-white/[0.03] text-slate-400 surface-light:border-gray-300 surface-light:bg-gray-100 surface-light:text-gray-600'
          }`}
        >
          {activeAoi ? 'Held' : 'None'}
        </span>
      </header>

      <div className="panel-surface relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#070e18]/90 py-2.5 pl-4 pr-2.5 surface-light:border-gray-300 surface-light:bg-white">
        <SectionChip color="location" />
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  activeAoi ? 'animate-pulse bg-emerald-400' : 'bg-slate-600 surface-light:bg-gray-400'
                }`}
              />
              <span className="text-[8.5px] font-bold uppercase tracking-[0.16em] text-slate-400 surface-light:text-gray-500">
                Active AOI
              </span>
            </div>
            <p
              className={`mt-1 truncate text-[14px] font-semibold tracking-tight ${
                activeAoi ? 'text-white surface-light:text-gray-900' : 'text-slate-300 surface-light:text-gray-700'
              }`}
              title={activeAoi?.name}
            >
              {activeAoi?.name ?? 'No area held'}
            </p>
            <p className="mt-0.5 text-[9.5px] leading-snug text-slate-500 surface-light:text-gray-500">
              {activeAoi
                ? 'Held · clips imports and sets Visual QA extent'
                : 'Draw a boundary or enter an address to hold one.'}
            </p>
          </div>
          {activeAoi && (
            <button
              type="button"
              data-no-drag
              data-testid="aoi-release-active"
              onClick={() => host.onSetActiveAoi?.(null)}
              className="black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex h-6 shrink-0 items-center rounded-md px-2 text-[9.5px] font-semibold text-slate-200 transition-colors"
              title="Release the active AOI"
            >
              Release
            </button>
          )}
        </div>
        {(activeAoi || host.activeAddressLabel) && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            {activeAoi && (
              <span className="rounded-full border border-cyan-400/20 bg-cyan-400/[0.07] px-1.5 py-0.5 text-[8.5px] font-semibold text-cyan-200/90 surface-light:border-cyan-600/25 surface-light:bg-cyan-50 surface-light:text-cyan-800">
                {sourceLabel(activeAoi.source)}
              </span>
            )}
            {host.activeAddressLabel && (
              <span
                className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border border-white/10 bg-black/20 px-1.5 py-0.5 text-[9px] text-slate-300 surface-light:border-gray-300 surface-light:bg-gray-100 surface-light:text-gray-700"
                title={host.activeAddressLabel}
              >
                <MapPin className="h-2.5 w-2.5 shrink-0 text-cyan-300/80 surface-light:text-cyan-700" />
                <span className="truncate">{host.activeAddressLabel}</span>
              </span>
            )}
          </div>
        )}

        {activeAoi && footprint && footprint.length > 0 && (
          <div
            data-testid="aoi-footprint"
            className="mt-2 flex items-center gap-2 rounded-lg border border-cyan-400/15 bg-black/25 p-1.5 surface-light:border-cyan-600/20 surface-light:bg-slate-50"
          >
            <svg
              viewBox="0 0 120 72"
              className="h-11 w-[70px] shrink-0 overflow-hidden rounded border border-white/[0.06] surface-light:border-gray-300"
              role="img"
              aria-label={`${activeAoi.name} footprint preview`}
            >
              <defs>
                <pattern id={footprintGridId} width="12" height="12" patternUnits="userSpaceOnUse">
                  <path
                    d="M12 0H0V12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="0.5"
                    className="text-cyan-400/15 surface-light:text-cyan-700/15"
                  />
                </pattern>
              </defs>
              <rect width="120" height="72" fill={`url(#${footprintGridId})`} />
              {footprint.map(([[x1, y1], [x2, y2]], index) => (
                <line
                  key={index}
                  x1={x1 * 120}
                  y1={(1 - y1) * 72}
                  x2={x2 * 120}
                  y2={(1 - y2) * 72}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  className="stroke-cyan-300 surface-light:stroke-cyan-700"
                />
              ))}
            </svg>
            <div className="min-w-0">
              <p className="text-[8.5px] font-bold uppercase tracking-[0.14em] text-slate-400 surface-light:text-gray-500">
                Footprint
              </p>
              <p className="truncate text-[10px] font-medium text-slate-300 surface-light:text-gray-700">
                {footprint.length} segments · plan view
              </p>
              {typeof footprintArea === 'number' && footprintArea > 0 && (
                <p
                  data-testid="aoi-footprint-area"
                  className="truncate text-[9.5px] font-semibold tabular-nums text-cyan-200/90 surface-light:text-cyan-800"
                >
                  {formatCalcNumber(footprintArea, 0)} sq ft · {formatCalcAcres(footprintArea)}
                </p>
              )}
              <p className="text-[9px] text-slate-500 surface-light:text-gray-500">North up</p>
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        data-no-drag
        data-testid="aoi-draw-chip"
        onClick={drawAoi}
        className="black-hole-btn black-hole-btn--cyan group flex w-full items-center gap-2.5 overflow-hidden rounded-xl px-3 py-2 text-left transition-colors"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-400/10 text-cyan-200">
          <PencilRuler className="h-3.5 w-3.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11.5px] font-semibold text-white">Draw AOI</span>
          <span className="block text-[9.5px] text-slate-400 transition-colors group-hover:text-cyan-100/75">
            Trace a boundary on the canvas
          </span>
        </span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-cyan-300/70 transition-transform group-hover:translate-x-0.5" />
      </button>

      <form
        data-no-drag
        className="relative rounded-xl border border-cyan-400/20 bg-gradient-to-br from-cyan-400/[0.09] via-[#071019] to-[#071019] p-2.5 surface-light:border-cyan-600/25 surface-light:from-cyan-50 surface-light:via-white surface-light:to-white"
        onSubmit={event => {
          event.preventDefault();
          if (!address.trim()) {
            setError('Enter a street address or place.');
            return;
          }
          setSuggestionsOpen(false);
          void run('address', async () => {
            const outcome = await host.onCreateAoiFromAddress?.(address.trim());
            if (!outcome) return { ok: false, message: 'Address lookup is not available.' };
            return outcome;
          });
        }}
      >
        {settingsContext && (
          <div
            data-testid="aoi-projection"
            className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-black/20 px-2 py-1.5 surface-light:border-gray-300 surface-light:bg-gray-50"
          >
            <Globe className="h-3 w-3 shrink-0 text-cyan-300 surface-light:text-cyan-700" />
            <span className="shrink-0 text-[8.5px] font-bold uppercase tracking-[0.12em] text-slate-400 surface-light:text-gray-500">
              Projection
            </span>
            <span
              data-testid="aoi-projection-value"
              className="min-w-0 flex-1 truncate font-mono text-[9.5px] text-slate-300 surface-light:text-gray-700"
              title={projection?.epsg ? projectionLabel : 'Required for address AOIs'}
            >
              {projectionLabel}
            </span>
            <button
              type="button"
              data-no-drag
              data-testid="aoi-projection-open"
              onClick={() => setProjectionPickerOpen(true)}
              className="black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex h-6 shrink-0 items-center rounded-md px-2 text-[9.5px] font-semibold text-slate-200 transition-colors"
              title={projection?.epsg ? 'Change the project projection' : 'Choose the project projection'}
            >
              {projection?.epsg ? 'Change' : 'Set'}
            </button>
          </div>
        )}

        <div className="mb-1.5 flex items-center gap-1.5">
          <MapPin className="h-3 w-3 text-cyan-300 surface-light:text-cyan-700" />
          <label
            htmlFor="aoi-address-input"
            className="text-[9px] font-bold uppercase tracking-[0.14em] text-cyan-200/80 surface-light:text-cyan-800"
          >
            Address or place
          </label>
          <span className="ml-auto font-mono text-[8.5px] text-slate-500 surface-light:text-gray-500">Census / OSM</span>
        </div>
        <div className="flex items-stretch gap-1.5">
          <div className="relative min-w-0 flex-1">
            <MapPin className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500 surface-light:text-gray-400" />
            <input
              id="aoi-address-input"
              data-no-drag
              value={address}
              role="combobox"
              aria-expanded={showSuggestions}
              aria-controls="aoi-address-suggestions"
              aria-autocomplete="list"
              aria-activedescendant={
                showSuggestions && suggestionIndex >= 0
                  ? `aoi-address-suggestion-${suggestionIndex}`
                  : undefined
              }
              onChange={event => {
                setAddress(event.target.value);
                setSuggestionsOpen(true);
                setSuggestionIndex(-1);
              }}
              onFocus={() => setSuggestionsOpen(true)}
              onKeyDown={event => {
                if (event.key === 'Escape') {
                  setSuggestionsOpen(false);
                  setSuggestionIndex(-1);
                  return;
                }
                if (!showSuggestions) return;
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setSuggestionIndex(index => Math.min(index + 1, suggestions.length - 1));
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setSuggestionIndex(index => Math.max(index - 1, -1));
                } else if (event.key === 'Enter' && suggestionIndex >= 0) {
                  event.preventDefault();
                  const suggestion = suggestions[suggestionIndex];
                  if (suggestion) pickSuggestion(suggestion);
                }
              }}
              placeholder="123 Main St, Norristown, PA"
              autoComplete="off"
              className="h-8 w-full rounded-lg border border-white/[0.12] bg-[#040a12] pl-7 pr-2 text-[11px] text-white placeholder:text-white/25 outline-none transition-colors focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/10 surface-light:border-gray-300 surface-light:bg-white surface-light:text-gray-900 surface-light:placeholder:text-gray-400 surface-light:focus:border-cyan-600"
            />
          </div>
          {host.onLookupAddress && (
            <button
              type="button"
              data-no-drag
              data-testid="aoi-address-zoom"
              aria-label="Zoom to address"
              disabled={Boolean(busy)}
              onClick={() => {
                const trimmed = address.trim();
                if (!trimmed) {
                  setError('Enter a street address or place.');
                  return;
                }
                setSuggestionsOpen(false);
                void run('address-zoom', async () => {
                  const res = await host.onLookupAddress?.(trimmed);
                  if (!res) return { ok: false, message: 'Address lookup is not available.' };
                  if (!res.ok) return { ok: false, message: res.error || 'Address lookup failed.' };
                  return { ok: true, message: `Zoomed to "${trimmed}".` };
                });
              }}
              className="black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[10px] font-semibold text-slate-300 transition-colors"
              title="Zoom the map to this address without holding an AOI"
            >
              <Search className="h-3 w-3" />
              <span className="hidden sm:inline">Zoom</span>
            </button>
          )}
          <button
            type="submit"
            data-no-drag
            data-testid="aoi-address-submit"
            disabled={Boolean(busy)}
            className="black-hole-btn black-hole-btn--cyan inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[10px] font-semibold text-white transition-colors"
          >
            {busy === 'address' ? 'Creating…' : 'Create AOI'}
          </button>
        </div>

        {showSuggestions && (
          <div
            id="aoi-address-suggestions"
            data-testid="aoi-address-suggestions"
            role="listbox"
            aria-label="Address suggestions"
            className="mt-1.5 max-h-40 overflow-y-auto rounded-lg border border-white/10 bg-[#0b1119]/95 p-0.5 text-slate-200 surface-light:border-gray-300 surface-light:bg-white surface-light:text-gray-800"
          >
            {suggestions.map((suggestion, index) => (
              <button
                key={`${suggestion.label}-${index}`}
                id={`aoi-address-suggestion-${index}`}
                data-testid={`aoi-address-suggestion-${index}`}
                data-no-drag
                type="button"
                role="option"
                aria-selected={index === suggestionIndex}
                onMouseDown={event => event.preventDefault()}
                onClick={() => pickSuggestion(suggestion)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10.5px] transition-colors ${
                  index === suggestionIndex
                    ? 'bg-cyan-400/10 text-white surface-light:bg-cyan-50 surface-light:text-gray-900'
                    : 'text-slate-300 hover:bg-white/[0.05] surface-light:text-gray-700 surface-light:hover:bg-gray-100'
                }`}
              >
                <MapPin className="h-3 w-3 shrink-0 text-cyan-300/80 surface-light:text-cyan-700" />
                <span className="min-w-0 flex-1 truncate">{suggestion.label}</span>
                {suggestion.countryCode && (
                  <span className="shrink-0 rounded border border-white/10 px-1 font-mono text-[8px] uppercase text-slate-500 surface-light:border-gray-300 surface-light:text-gray-500">
                    {suggestion.countryCode}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        {suggesting && address.trim().length >= 3 && suggestions.length === 0 && (
          <p className="mt-1 text-[9px] text-slate-500 surface-light:text-gray-500">Searching addresses…</p>
        )}

        <p className="mt-1 text-[9px] leading-snug text-slate-500 surface-light:text-gray-500">
          Press Enter to hold this address as the AOI.
        </p>
      </form>

      {(notice || error) && (
        <p
          role={error ? 'alert' : 'status'}
          className={`rounded-lg border px-2.5 py-1.5 text-[10px] leading-snug ${
            error
              ? 'border-rose-400/25 bg-rose-400/[0.07] text-rose-200 surface-light:border-rose-300 surface-light:bg-rose-50 surface-light:text-rose-700'
              : 'border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200 surface-light:border-emerald-300 surface-light:bg-emerald-50 surface-light:text-emerald-700'
          }`}
        >
          {error || notice}
        </p>
      )}

      <Section title="Inclusions" count={inclusions.length} tone="cyan" icon={<Layers className="h-3 w-3" />} testId="aoi-inclusions">
        {inclusions.length === 0 ? (
          <EmptyState
            icon={<Layers className="h-3.5 w-3.5" />}
            title="No inclusion boundaries yet"
            hint="Draw one on the canvas or enter an address above."
          />
        ) : (
          inclusions.map(boundary => (
            <button
              key={boundary.id}
              type="button"
              data-no-drag
              data-testid={`aoi-use-inclusion-${boundary.id}`}
              disabled={Boolean(busy)}
              className={rowClass}
              onClick={() => void run(`inclusion:${boundary.id}`, () => host.onCreateAoiFromInclusion?.(boundary.id) ?? { ok: false, message: 'AOI service unavailable.' })}
            >
              <span className={`${iconTileClass} border-cyan-400/20 text-cyan-300 surface-light:border-cyan-600/30 surface-light:text-cyan-700`}>
                <Layers className="h-3 w-3" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px] font-semibold text-slate-100 surface-light:text-gray-900">{boundary.name}</span>
                <span className="block text-[9px] text-slate-500 surface-light:text-gray-500">Copy this inclusion into a held AOI</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-0.5 text-[9px] font-semibold text-slate-500 transition-colors group-hover:text-cyan-200 surface-light:text-gray-500 surface-light:group-hover:text-cyan-700">
                Use
                <ChevronRight className="h-3 w-3" />
              </span>
            </button>
          ))
        )}
      </Section>

      <Section title="Deed boundaries" count={boundaryFiles.length} tone="amber" icon={<FileText className="h-3 w-3" />} testId="aoi-boundaries">
        {boundaryFiles.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-3.5 w-3.5" />}
            title="No boundary files loaded"
            hint="A recorded deed boundary can become the AOI."
            tone="amber"
          />
        ) : (
          boundaryFiles.map(file => (
            <button
              key={file.id}
              type="button"
              data-no-drag
              data-testid={`aoi-use-boundary-${file.id}`}
              disabled={Boolean(busy)}
              className={rowClass}
              onClick={() => void run(`boundary:${file.id}`, () => host.onCreateAoiFromBoundaryFile?.(file.id) ?? { ok: false, message: 'AOI service unavailable.' })}
            >
              <span className={`${iconTileClass} border-amber-400/20 text-amber-300 surface-light:border-amber-600/30 surface-light:text-amber-700`}>
                <FileText className="h-3 w-3" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px] font-semibold text-slate-100 surface-light:text-gray-900">{file.name}</span>
                <span className="block text-[9px] text-slate-500 surface-light:text-gray-500">Use the parcel boundary as the held AOI</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-0.5 text-[9px] font-semibold text-slate-500 transition-colors group-hover:text-amber-200 surface-light:text-gray-500 surface-light:group-hover:text-amber-700">
                Use
                <ChevronRight className="h-3 w-3" />
              </span>
            </button>
          ))
        )}
      </Section>

      <Section title="Held AOIs" count={aois.length} tone="violet" icon={<Target className="h-3 w-3" />} testId="aoi-held">
        {aois.length === 0 ? (
          <EmptyState
            icon={<Target className="h-3.5 w-3.5" />}
            title="No AOI held"
            hint="Draw one, copy an inclusion, or use an address."
            tone="violet"
          />
        ) : (
          aois.map((boundary: AoiBoundary) => {
            const isActive = boundary.id === host.activeAoiBoundaryId;
            return (
              <div
                key={boundary.id}
                className={`flex items-center gap-1.5 rounded-lg border px-1.5 py-1.5 transition-colors ${
                  isActive
                    ? 'border-cyan-400/40 bg-gradient-to-r from-cyan-400/[0.12] to-transparent surface-light:border-cyan-600/40 surface-light:from-cyan-100 surface-light:to-transparent'
                    : 'border-white/[0.06] bg-white/[0.02] surface-light:border-gray-200 surface-light:bg-gray-50'
                }`}
              >
                <button
                  type="button"
                  data-no-drag
                  data-testid={`aoi-activate-${boundary.id}`}
                  onClick={() => host.onSetActiveAoi?.(isActive ? null : boundary.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  title={isActive ? 'Release the active AOI' : 'Hold this AOI for clipping and Visual QA'}
                >
                  <span
                    className={`${iconTileClass} ${
                      isActive
                        ? 'border-cyan-400/30 text-cyan-200 surface-light:border-cyan-600/30 surface-light:text-cyan-700'
                        : 'border-violet-400/20 text-violet-300 surface-light:border-violet-600/30 surface-light:text-violet-700'
                    }`}
                  >
                    <Target className="h-3 w-3" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1">
                      <span
                        className={`min-w-0 truncate text-[11px] font-semibold ${
                          isActive ? 'text-cyan-100 surface-light:text-cyan-800' : 'text-slate-200 surface-light:text-gray-900'
                        }`}
                      >
                        {boundary.name}
                      </span>
                      {isActive && (
                        <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-1.5 py-px text-[7.5px] font-bold uppercase tracking-[0.1em] text-emerald-200 surface-light:border-emerald-600/30 surface-light:bg-emerald-50 surface-light:text-emerald-700">
                          Held
                        </span>
                      )}
                    </span>
                    <span className="block text-[9px] text-slate-500 surface-light:text-gray-500">
                      {isActive ? 'Clipping imports · Visual QA extent' : 'Click to hold'}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  data-no-drag
                  data-testid={`aoi-delete-${boundary.id}`}
                  onClick={() => host.onDeleteAoi?.(boundary.id)}
                  aria-label={`Remove ${boundary.name}`}
                  title={`Remove ${boundary.name}`}
                  className="shrink-0 rounded-md border border-rose-400/20 p-1 text-rose-300/80 transition-colors hover:border-rose-400/45 hover:bg-rose-400/10 hover:text-rose-200 surface-light:border-rose-500/30 surface-light:text-rose-600 surface-light:hover:bg-rose-50"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })
        )}
      </Section>

      <p className="flex items-start gap-1.5 border-t border-white/[0.06] pt-2 text-[9px] leading-snug text-slate-500 surface-light:border-gray-200 surface-light:text-gray-500">
        <span className="mt-[3px] h-1 w-1 shrink-0 rounded-full bg-cyan-400/60 surface-light:bg-cyan-600/60" aria-hidden="true" />
        <span>An active AOI takes precedence over the inclusion boundary. Release it to return to normal inclusion clipping.</span>
      </p>

      {projectionPickerOpen && settingsContext && (
        <ProjectionSelectionModal
          onConfirm={applyProjection}
          onClose={() => setProjectionPickerOpen(false)}
          reason="Choose the project coordinate system so address AOIs, clipping, and GIS imports land in the right place."
          gpsPosition={host.gpsPosition ?? null}
        />
      )}
    </div>
  );
};

export default A2UIAoiSurface;
