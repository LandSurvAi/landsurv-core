import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileUp,
  Hand,
  MousePointer,
  Pencil,
  Plus,
  Printer,
  Rotate3d,
  Ruler,
  Search,
  X,
} from 'lucide-react';
import type { SurveyLine, SurveyPoint } from '../../types';
import type { RawSummaryRow } from '../../services/rawReplay/summary';
import { RAW_REPLAY_ACCEPT, type EquipmentKind } from '../../services/rawReplay/types';
import { gnssReferenceLabel } from '../../services/rawReplay/baseStations';
import { analyzeStackedShots } from '../../services/rawReplay/stackedShots';
import {
  fetchHistoricalWeather,
  resolveHistoricalWeatherContext,
  type HistoricalWeather,
} from '../../services/rawReplay/historicalWeather';
import { SectionChip, type SectionChipColor } from '../common/SectionChip';
import { openRawReplaySurfaceOverviewSurface } from './RawReplaySurfaceOverviewSurface';
import {
  formatDuration,
  type CameraFollowMode,
  type EquipmentScaleMode,
  equipmentKindLabel,
  type PointLabelMode,
  type RawReplayController,
  type RawReplayStyleSettings,
  type ReplayMotionMode,
  RAW_REPLAY_EQUIPMENT_KINDS,
  RAW_REPLAY_FOLLOW_ZOOM_MAX,
  RAW_REPLAY_FOLLOW_ZOOM_MIN,
  RAW_REPLAY_LINE_TYPES,
  type Scene3DTool,
  type SightRayMode,
  traceEquipmentStyleFor,
} from './useRawReplayController';

export type RawReplayToolTab = 'summary' | 'shots' | 'settings' | 'style' | 'qa';

interface RawReplayToolPanelProps {
  controller: RawReplayController;
  /** External request to focus a specific sub-tab (e.g. from the canvas bar). */
  requestedTab?: { tab: RawReplayToolTab; nonce: number } | null;
  onAddPoint?: (point: SurveyPoint) => void;
  onAddLine?: (line: SurveyLine) => void;
  canvasFollow?: boolean;
  onCanvasFollowChange?: (value: boolean) => void;
  canvasShowSurface?: boolean;
  onCanvasShowSurfaceChange?: (value: boolean) => void;
  canvasShowSurfaceLines?: boolean;
  onCanvasShowSurfaceLinesChange?: (value: boolean) => void;
  onRawFileChange: (file: { name: string; content: string }) => void;
  onClose: () => void;
}

const ReplayChipCard = ({
  chipColor,
  title,
  aside,
  collapsible = false,
  defaultOpen = true,
  children,
  className = '',
}: {
  chipColor: SectionChipColor | string;
  title: string;
  aside?: ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: ReactNode;
  className?: string;
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section
      data-replay-chip={String(chipColor)}
      className={`panel-surface relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#070d16]/95 py-2.5 pl-4 pr-3 shadow-sm ${className}`}
    >
      <SectionChip color={chipColor} />
      {collapsible ? (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setOpen(v => !v)}
            aria-expanded={open}
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[9.5px] font-bold uppercase tracking-[0.14em] text-slate-200 transition-colors hover:text-white"
          >
            {open ? <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" /> : <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />}
            <span className="truncate">{title}</span>
          </button>
          {aside}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <h3 className="truncate text-[9.5px] font-bold uppercase tracking-[0.14em] text-slate-200">
            {title}
          </h3>
          {aside}
        </div>
      )}
      {(!collapsible || open) && <div className="mt-2 space-y-2">{children}</div>}
    </section>
  );
};

const FadeTimingDisclosure = ({ children }: { children: ReactNode }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-white/[0.06] pt-1.5">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between text-[9px] font-medium text-slate-500 transition-colors hover:text-slate-300"
      >
        <span>Auto-fade timing (TTL)</span>
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
      </button>
      {open && <div className="mt-2 space-y-2">{children}</div>}
    </div>
  );
};

const IconButton = ({
  label,
  onClick,
  children,
  disabled = false,
  active = false,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  active?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={label}
    aria-label={label}
    className={`flex h-7 w-7 items-center justify-center rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
      active
        ? 'border-white/25 bg-white/[0.10] text-white'
        : 'border-white/[0.09] bg-white/[0.025] text-slate-300 hover:border-white/20 hover:bg-white/[0.07] hover:text-white'
    }`}
  >
    {children}
  </button>
);

const ToggleChip = ({
  active,
  label,
  onClick,
  title,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  title?: string;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    title={title}
    className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-[10px] font-medium transition-colors ${
      active
        ? 'border-white/[0.18] bg-white/[0.08] text-slate-100'
        : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:border-white/[0.14] hover:text-slate-200'
    }`}
  >
    <span className="truncate">{label}</span>
    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${active ? 'bg-emerald-400' : 'bg-slate-600'}`} />
  </button>
);

const StyleRange = ({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
  ariaLabel,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  ariaLabel: string;
}) => (
  <label className="block text-[10px] text-slate-400">
    <div className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <span className="font-mono text-slate-200">{display}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={event => onChange(Number(event.target.value))}
      className="mt-1 h-1 w-full cursor-pointer accent-slate-300"
      aria-label={ariaLabel}
    />
  </label>
);

const StyleSelect = <T extends string>({
  label,
  value,
  options,
  onChange,
  ariaLabel,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  ariaLabel: string;
}) => (
  <label className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
    <span>{label}</span>
    <select
      value={value}
      onChange={event => onChange(event.target.value as T)}
      className="max-w-[58%] rounded-md border border-white/10 bg-[#050910] px-2 py-1 text-[10px] text-slate-200 outline-none transition-colors focus:border-white/25"
      aria-label={ariaLabel}
    >
      {options.map(option => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  </label>
);

const StyleColor = ({
  label,
  value,
  onChange,
  ariaLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
}) => (
  <label className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
    <span>{label}</span>
    <span className="flex items-center gap-1.5">
      <span className="font-mono text-[9px] uppercase text-slate-500">{value}</span>
      <input
        type="color"
        value={value}
        onChange={event => onChange(event.target.value)}
        className="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent p-0.5"
        aria-label={ariaLabel}
      />
    </span>
  </label>
);

const LINE_TYPE_OPTIONS = RAW_REPLAY_LINE_TYPES.map(value => ({
  value,
  label: value === 'dash-dot' ? 'Dash-dot' : value.charAt(0).toUpperCase() + value.slice(1),
}));

const ARROW_STYLE_OPTIONS: Array<{
  value: RawReplayStyleSettings['traceArrowStyle'];
  label: string;
}> = [
  { value: 'chevron', label: 'Chevron' },
  { value: 'arrow', label: 'Arrow' },
  { value: 'triangle', label: 'Triangle' },
];

const equipmentDotClass = (equipment: EquipmentKind): string => {
  switch (equipment) {
    case 'gnss-rover':
    case 'gnss-base':
      return 'bg-emerald-400';
    case 'level':
      return 'bg-sky-400';
    case 'total-station':
      return 'bg-cyan-400';
    default:
      return 'bg-slate-500';
  }
};

const SummaryRowsList = ({ rows, live = false }: { rows: RawSummaryRow[]; live?: boolean }) => (
  <dl className="space-y-1.5">
    {rows.map(row => (
      <div
        key={`${row.label}-${row.value}`}
        className={`summary-live-row grid grid-cols-[1fr_auto] gap-3 rounded text-[10px] leading-4 ${live ? '-mx-1 px-1' : ''}`}
      >
        <dt className="text-slate-400">{row.label}</dt>
        <dd className="text-right font-medium text-slate-200">
          {row.value}
          {row.note && <span className="block text-[8.5px] font-normal text-slate-500">{row.note}</span>}
        </dd>
      </div>
    ))}
  </dl>
);

const LiveBadge = () => (
  <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-px text-[7.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
    Live
  </span>
);

export default function RawReplayToolPanel({
  controller,
  requestedTab = null,
  onAddPoint,
  onAddLine,
  canvasFollow = false,
  onCanvasFollowChange,
  canvasShowSurface = false,
  onCanvasShowSurfaceChange,
  canvasShowSurfaceLines = false,
  onCanvasShowSurfaceLinesChange,
  onRawFileChange,
  onClose,
}: RawReplayToolPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const shotsScrollRef = useRef<HTMLDivElement | null>(null);
  const activeShotRef = useRef<HTMLButtonElement | null>(null);
  const [activeTab, setActiveTab] = useState<RawReplayToolTab>('summary');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const styleSettings = controller.styleSettings;
  const updateStyleSettings = controller.updateStyleSettings;
  const resetStyleSettings = controller.resetStyleSettings;
  const updateTraceEquipmentStyle = controller.updateTraceEquipmentStyle;

  useEffect(() => {
    if (!requestedTab) return;
    setActiveTab(requestedTab.tab);
  }, [requestedTab?.nonce, requestedTab?.tab]);

  const {
    rawFile,
    survey,
    surfaceElevationReport,
    includeSurfaceOutliers,
    setIncludeSurfaceOutliers,
    parseError,
    loading,
    playhead,
    currentSetup,
    observations,
    cameraFollowMode,
    setCameraFollowMode,
    verticalExaggeration,
    setVerticalExaggeration,
    equipmentScaleMode,
    setEquipmentScaleMode,
    motionMode,
    setMotionMode,
    pointLabelMode,
    setPointLabelMode,
    traceColorMode,
    setTraceColorMode,
    sightRayMode,
    setSightRayMode,
    active3DTool,
    setActive3DTool,
    seek,
    jumpToSetup,
    equipmentOverride,
    setEquipmentOverride,
    showSurveyLines,
    setShowSurveyLines,
    showProjectLines,
    setShowProjectLines,
    showTraverse,
    setShowTraverse,
    showTin,
    setShowTin,
    showTinWireframe,
    setShowTinWireframe,
    showContours,
    setShowContours,
    showSightRays,
    setShowSightRays,
    showTower,
    setShowTower,
    showGrid,
    setShowGrid,
    gridSpacing,
    setGridSpacing,
    gridOpacity,
    setGridOpacity,
    showBasemap,
    groundOpacity,
    setGroundOpacity,
    instrumentOpacity,
    setInstrumentOpacity,
    showVegetation,
    setShowVegetation,
    showTrees,
    setShowTrees,
    showWildlife,
    setShowWildlife,
    vegetationMode,
    setVegetationMode,
    vegetationStats,
    searchQuery,
    setSearchQuery,
    selectedSetupFilter,
    setSelectedSetupFilter,
    filteredObservations,
    setupSummaries,
    importOpen,
    setImportOpen,
    importOptions,
    setImportOptions,
    confirmImport,
    flash,
    base,
    summary,
    finalSummary,
    liveObservationCount,
    liveSetups,
    livePoints,
    requestFocusCurrentShot,
  } = controller;

  const stackedShotReport = useMemo(
    () => (survey ? analyzeStackedShots(survey.observations, survey.job.units, survey.setups) : null),
    [survey],
  );
  const firstStackedShot = stackedShotReport?.clusters[0] ?? null;

  const [weather, setWeather] = useState<HistoricalWeather | null>(null);
  const [weatherStatus, setWeatherStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');

  useEffect(() => {
    if (!survey) {
      setWeather(null);
      setWeatherStatus('idle');
      return;
    }
    const abortController = new AbortController();
    let cancelled = false;
    setWeather(null);
    setWeatherStatus('loading');
    fetchHistoricalWeather(resolveHistoricalWeatherContext(survey), abortController.signal).then(result => {
      if (cancelled) return;
      setWeather(result);
      setWeatherStatus(result ? 'ready' : 'unavailable');
    });
    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [survey]);

  const equipmentInFile = useMemo(() => {
    if (!survey) return [] as Array<{ kind: EquipmentKind; count: number }>;
    const counts = new Map<EquipmentKind, number>();
    survey.setups.forEach(setup => {
      counts.set(setup.equipment, (counts.get(setup.equipment) ?? 0) + 1);
    });
    return RAW_REPLAY_EQUIPMENT_KINDS
      .filter(kind => counts.has(kind))
      .map(kind => ({ kind, count: counts.get(kind) ?? 0 }));
  }, [survey]);

  // Playback advances the shot list; pin the current shot to the top of the
  // scroll viewport instead of letting it drift below the fold.
  useEffect(() => {
    if (activeTab !== 'shots') return;
    const container = shotsScrollRef.current;
    const row = activeShotRef.current;
    if (!container || !row) return;
    const containerTop = container.getBoundingClientRect().top + container.clientTop;
    const rowTop = row.getBoundingClientRect().top;
    container.scrollTop = Math.max(0, container.scrollTop + rowTop - containerTop - 2);
  }, [activeTab, playhead, filteredObservations]);

  const handleFileInput = async (file: File | undefined) => {
    if (!file) return;
    const content = await file.text();
    if (!content.trim()) return;
    onRawFileChange({ name: file.name, content });
  };

  if (!rawFile) {
    return (
      <div className="flex h-full flex-col justify-center overflow-y-auto bg-[#070b11] p-4">
        <ReplayChipCard chipColor="file" title="Field Record Intake">
          <h2 className="text-sm font-semibold text-slate-100">Load a field survey record</h2>
          <p className="text-[10.5px] leading-5 text-slate-400">
            Reconstruct Total Station and GNSS RTK surveys in 3D with articulated instruments, sight rays, terrain draping, and deterministic QA checks.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept={RAW_REPLAY_ACCEPT}
            className="hidden"
            onChange={async event => {
              await handleFileInput(event.target.files?.[0]);
              event.currentTarget.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-1 w-full rounded-md bg-slate-100 px-3 py-2 text-[10.5px] font-semibold text-slate-950 transition hover:bg-white"
          >
            Choose Raw File (.rw5, .raw, .fbk, .gsi)
          </button>

          <button
            type="button"
            onClick={() => setPasteOpen(v => !v)}
            className="w-full rounded-md border border-white/10 bg-white/[0.02] px-2.5 py-1.5 text-[9.5px] font-medium text-slate-300 transition-colors hover:border-white/20 hover:text-white"
          >
            {pasteOpen ? 'Hide Paste Text' : 'Paste Raw Field Records…'}
          </button>

          {pasteOpen && (
            <div className="space-y-1.5 pt-1">
              <textarea
                rows={5}
                value={pasteText}
                onChange={e => setPasteText(e.target.value)}
                placeholder="Paste RW5, TDS, GSI, or SP,PN... records here"
                className="w-full rounded-md border border-white/15 bg-[#04070d] p-2 font-mono text-[9.5px] text-slate-200 outline-none focus:border-white/30"
              />
              <button
                type="button"
                disabled={!pasteText.trim()}
                onClick={() => {
                  onRawFileChange({ name: 'pasted_survey.rw5', content: pasteText });
                  setPasteOpen(false);
                }}
                className="w-full rounded-md bg-emerald-500 py-1.5 text-[10px] font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-40"
              >
                Parse Pasted Records
              </button>
            </div>
          )}

          <p className="pt-1 text-center text-[8.5px] text-slate-500">
            Read-only until you explicitly add data to the project
          </p>
        </ReplayChipCard>
        <button type="button" onClick={onClose} className="mt-3 text-center text-[9.5px] text-slate-500 transition-colors hover:text-slate-300">
          Close Raw Replay
        </button>
      </div>
    );
  }

  const sceneToolButton = (tool: Scene3DTool, label: string, icon: ReactNode, hint: string) => {
    const active = active3DTool === tool;
    return (
      <button
        key={tool}
        type="button"
        onClick={() => setActive3DTool(active && tool !== 'select' ? 'select' : tool)}
        aria-pressed={active}
        title={hint}
        className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-[10px] font-medium transition-colors ${
          active
            ? 'border-white/25 bg-white/[0.11] text-white'
            : 'border-white/[0.07] bg-white/[0.02] text-slate-300 hover:border-white/[0.15] hover:text-white'
        }`}
      >
        <span className={active ? 'text-white' : 'text-slate-400'}>{icon}</span>
        <span className="truncate">{label}</span>
      </button>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#070b11] text-slate-200">
      <style>{`
        @keyframes rawSummaryPulse {
          0% { background-color: rgba(148, 163, 184, 0.12); }
          100% { background-color: transparent; }
        }
        .summary-live-row { animation: rawSummaryPulse 700ms ease-out; }
      `}</style>

      <input
        ref={fileInputRef}
        type="file"
        accept={RAW_REPLAY_ACCEPT}
        className="hidden"
        onChange={async event => {
          await handleFileInput(event.target.files?.[0]);
          event.currentTarget.value = '';
        }}
      />

      {/* Panel Header */}
      <div className="flex shrink-0 items-start justify-between gap-2 border-b border-white/[0.07] px-3 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.15em] text-slate-100">Raw Replay</span>
            <span className="rounded border border-white/15 bg-white/[0.04] px-1.5 py-px text-[8px] font-semibold uppercase tracking-wide text-slate-300">
              {summary?.formatLabel ?? '3D'}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[10px] text-slate-400" title={rawFile.name}>{rawFile.name}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <IconButton label="Load another raw file" onClick={() => fileInputRef.current?.click()}>
            <FileUp className="h-3.5 w-3.5" />
          </IconButton>
          <IconButton label="Print field summary report" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
          </IconButton>
          <IconButton label="Close replay" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
          </IconButton>
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2 text-[10px] text-slate-400">
          <span className="h-3 w-3 animate-spin rounded-full border border-slate-300 border-t-transparent" />
          Reading field record…
        </div>
      )}
      {parseError && (
        <div className="border-b border-rose-300/15 bg-rose-300/[0.04] px-3 py-2 text-[10px] leading-4 text-rose-100/75">
          {parseError}
        </div>
      )}
      {flash && (
        <div className="border-b border-emerald-300/15 bg-emerald-300/[0.05] px-3 py-2 text-[10px] leading-4 text-emerald-100/80">
          {flash}
        </div>
      )}

      {survey && summary && (
        <>
          {/* Clean Segmented Sub-Navigation Tabs */}
          <div className="flex shrink-0 gap-1 border-b border-white/[0.07] bg-[#04070c] p-1.5 text-[9px] font-semibold uppercase tracking-[0.07em]">
            {([
              ['summary', 'Summary'],
              ['shots', `Shots (${observations.length})`],
              ['settings', 'Scene'],
              ['style', 'Style'],
              ['qa', `QA (${summary.qualityScore})`],
            ] as Array<[RawReplayToolTab, string]>).map(([id, label]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  aria-pressed={active}
                  className={`min-w-0 flex-1 rounded-md border px-1 py-1.5 text-center transition-colors ${
                    active
                      ? 'border-white/20 bg-white/[0.10] text-white'
                      : 'border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                  }`}
                >
                  <span className="block truncate">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab Content Body */}
          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-2.5">
            {activeTab === 'summary' && (
              <>
                <ReplayChipCard
                  chipColor="summary"
                  title="Field Overview"
                  aside={(
                    <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                      summary.qualityTone === 'good'
                        ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
                        : summary.qualityTone === 'caution'
                          ? 'border-amber-400/30 bg-amber-500/10 text-amber-300'
                          : 'border-rose-400/30 bg-rose-500/10 text-rose-300'
                    }`}>
                      {summary.qualityScore} · {summary.qualityLabel}
                    </span>
                  )}
                >
                  <p className="text-[9.5px] text-slate-400">{summary.generatedFrom}</p>

                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-white/[0.06] bg-black/25 p-2 text-[9.5px] text-slate-400">
                    <div className="flex items-center justify-between gap-2">
                      <span>Observed</span>
                      <span className="font-mono text-slate-200">
                        {liveObservationCount} <span className="text-slate-500">/ {observations.length}</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Setups</span>
                      <span className="font-mono text-slate-200">
                        {liveSetups} <span className="text-slate-500">/ {survey.setups.length}</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Points</span>
                      <span className="font-mono text-slate-200">
                        {livePoints} <span className="text-slate-500">/ {survey.stats.uniquePointCount}</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Span</span>
                      <span className="font-mono text-slate-200">{formatDuration(survey.stats.fieldSpanMs)}</span>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-[10px] leading-4 text-slate-300">
                    {summary.narrative.map((paragraph, index) => (
                      <p key={index}>{paragraph}</p>
                    ))}
                  </div>
                </ReplayChipCard>

                <ReplayChipCard chipColor="file" title="Job Metadata">
                  <SummaryRowsList rows={summary.jobRows} />
                </ReplayChipCard>

                <ReplayChipCard chipColor="brand" title="Equipment & Setups" aside={<LiveBadge />}>
                  <SummaryRowsList rows={summary.equipmentRows} live />
                </ReplayChipCard>

                <ReplayChipCard chipColor="confidence" title="Field Production" aside={<LiveBadge />}>
                  <SummaryRowsList rows={summary.productionRows} live />
                </ReplayChipCard>

                <ReplayChipCard chipColor="typography" title="Weather at Field Time">
                  <SummaryRowsList
                    rows={weatherStatus === 'ready' && weather
                      ? [
                        { label: 'Conditions', value: weather.conditionLabel },
                        {
                          label: 'Temperature',
                          value: weather.temperatureC != null ? `${Math.round(weather.temperatureC)} °C` : '—',
                        },
                        {
                          label: 'Wind',
                          value: `${Math.round(weather.windSpeedKph)} km/h`,
                          note: `From ${Math.round(weather.windDirectionDeg)}°`,
                        },
                        { label: 'Cloud cover', value: `${Math.round(weather.cloudCover * 100)}%` },
                        {
                          label: 'Source',
                          value: 'Open-Meteo ERA5',
                          note: 'Historical reanalysis · CC BY 4.0',
                        },
                      ]
                      : [
                        {
                          label: 'Conditions',
                          value: weatherStatus === 'unavailable' ? 'Unavailable' : 'Loading…',
                          note: weatherStatus === 'unavailable' ? 'Fair-sky fallback' : undefined,
                        },
                        {
                          label: 'Source',
                          value: 'Open-Meteo ERA5',
                          note: 'Historical reanalysis · CC BY 4.0',
                        },
                      ]}
                  />
                </ReplayChipCard>

                {base && (
                  <ReplayChipCard
                    chipColor="labels"
                    title="Base Station / NTRIP"
                    aside={(
                      <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-px text-[7.5px] font-semibold uppercase tracking-wide text-slate-300">
                        {base.approximate ? 'Approx' : 'Recorded'}
                      </span>
                    )}
                  >
                    <div className="space-y-1 text-[10px]">
                      <div className="font-medium text-slate-200">{base.label}</div>
                      <div className="text-[9px] text-slate-400">{gnssReferenceLabel(base.reference)}</div>
                      <div className="flex gap-3 font-mono text-[9.5px] text-slate-300">
                        <span>Azimuth {base.bearingDeg.toFixed(0)}°</span>
                        <span>Dist {(base.distanceM / 1000).toFixed(base.distanceM >= 10000 ? 0 : 1)} km</span>
                      </div>
                      <p className="text-[8.5px] leading-4 text-slate-500">{base.note}</p>
                    </div>
                  </ReplayChipCard>
                )}
              </>
            )}

            {activeTab === 'shots' && (
              <>
                <ReplayChipCard
                  chipColor="brand"
                  title="Instrument Setups"
                  aside={(
                    <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-px font-mono text-[8.5px] text-slate-400">
                      {setupSummaries.length}
                    </span>
                  )}
                >
                  <div className="space-y-1">
                    {setupSummaries.map(item => {
                      const isCurrent = currentSetup?.id === item.setup.id;
                      return (
                        <button
                          key={item.setup.id}
                          type="button"
                          onClick={() => jumpToSetup(item.setup.id)}
                          aria-current={isCurrent ? 'true' : undefined}
                          className={`group relative flex w-full items-center justify-between gap-2 overflow-hidden rounded-md border px-2.5 py-1.5 text-left text-[10px] transition ${
                            isCurrent
                              ? 'border-white/25 bg-white/[0.09] text-white'
                              : 'border-white/[0.07] bg-white/[0.02] text-slate-300 hover:border-white/[0.15] hover:bg-white/[0.04]'
                          }`}
                        >
                          <span className={`absolute inset-y-1 left-0 w-0.5 rounded-full ${isCurrent ? 'bg-white' : equipmentDotClass(item.equipment)}`} />
                          <div className="min-w-0 pl-1.5">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-semibold">
                                Setup {item.setup.sequence + 1}
                                {item.setup.occupyPoint ? ` · OP ${item.setup.occupyPoint}` : ''}
                              </span>
                              {isCurrent && (
                                <span className="rounded border border-emerald-400/30 bg-emerald-500/12 px-1 py-px text-[7px] font-semibold uppercase tracking-[0.12em] text-emerald-300">
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[8.5px] uppercase tracking-wider text-slate-500">
                              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${equipmentDotClass(item.equipment)}`} />
                              <span className="truncate">{equipmentKindLabel(item.equipment)}</span>
                              {item.setup.backsightPoint ? (
                                <span className="shrink-0 text-slate-500">· BS {item.setup.backsightPoint}</span>
                              ) : null}
                            </div>
                          </div>
                          <div className="shrink-0 text-right font-mono text-[9px] text-slate-400">
                            <div className="rounded border border-white/[0.08] bg-black/25 px-1.5 py-0.5 text-slate-200">
                              {item.shotCount} shots
                            </div>
                            <div className="mt-0.5 text-[8px] text-slate-500">#{item.firstIndex + 1}–{item.lastIndex + 1}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </ReplayChipCard>

                <ReplayChipCard
                  chipColor="table"
                  title="Field Observations"
                  aside={(
                    <span className="font-mono text-[8.5px] text-slate-400">
                      {filteredObservations.length} matched
                    </span>
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        placeholder="Search PN or description…"
                        className="h-8 w-full rounded-md border border-white/[0.09] bg-[#050910] pl-7 pr-2 text-[10px] text-slate-200 outline-none transition focus:border-white/25"
                      />
                    </div>
                    <select
                      value={selectedSetupFilter}
                      onChange={e => setSelectedSetupFilter(e.target.value)}
                      className="h-8 rounded-md border border-white/[0.09] bg-[#050910] px-2 text-[10px] text-slate-200 outline-none transition focus:border-white/25"
                    >
                      <option value="all">All setups</option>
                      {survey.setups.map(s => (
                        <option key={s.id} value={s.id}>Setup {s.sequence + 1}</option>
                      ))}
                    </select>
                  </div>

                  <div
                    ref={shotsScrollRef}
                    className="max-h-72 space-y-0.5 overflow-y-auto rounded-md border border-white/[0.06] bg-black/20 p-1"
                  >
                    {filteredObservations.map(({ observation: obs, index }) => {
                      const active = index === playhead;
                      return (
                        <button
                          key={obs.id}
                          ref={active ? activeShotRef : undefined}
                          type="button"
                          aria-current={active ? 'true' : undefined}
                          onClick={() => {
                            seek(index);
                            requestFocusCurrentShot();
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-[9.5px] transition ${
                            active
                              ? 'border-white/20 bg-white/[0.09] text-white'
                              : 'border-transparent text-slate-400 hover:border-white/10 hover:bg-white/[0.03] hover:text-slate-200'
                          }`}
                        >
                          <div className="min-w-0 truncate">
                            <span className={`font-mono font-semibold ${active ? 'text-white' : 'text-slate-200'}`}>
                              {obs.pointNumber ? `PN ${obs.pointNumber}` : `#${obs.sequence}`}
                            </span>
                            {obs.description ? <span className="text-slate-500"> · {obs.description}</span> : null}
                          </div>
                          <span className={`ml-2 shrink-0 rounded border px-1.5 py-0.5 font-mono text-[8px] ${
                            active
                              ? 'border-white/20 bg-white/10 text-slate-100'
                              : 'border-white/[0.06] bg-black/25 text-slate-400'
                          }`}>
                            {obs.elevation != null ? `EL ${obs.elevation.toFixed(1)}` : '2D'}
                          </span>
                        </button>
                      );
                    })}
                    {filteredObservations.length === 0 && (
                      <div className="px-2 py-6 text-center text-[10px] text-slate-500">
                        No shots match this filter.
                      </div>
                    )}
                  </div>
                </ReplayChipCard>
              </>
            )}

            {activeTab === 'settings' && (
              <>
                <ReplayChipCard chipColor="brand" title="3D Scene Tools">
                  <div className="grid grid-cols-2 gap-1.5">
                    {sceneToolButton('select', 'Select / Inspect', <MousePointer className="h-3.5 w-3.5" />, 'Click to inspect points & setups · drag to orbit')}
                    {sceneToolButton('orbit', 'Orbit', <Rotate3d className="h-3.5 w-3.5" />, 'Left-drag turntable orbit')}
                    {sceneToolButton('pan', 'Pan', <Hand className="h-3.5 w-3.5" />, 'Left-drag screen-plane pan')}
                    {sceneToolButton('measure', 'Measure', <Ruler className="h-3.5 w-3.5" />, '3D point-to-point inverse & slope measure (M)')}
                    {onAddPoint && sceneToolButton('point', 'Place Point', <Plus className="h-3.5 w-3.5" />, 'Place 3D survey point on TIN or ground')}
                    {onAddLine && sceneToolButton('polyline', '3D Line', <Pencil className="h-3.5 w-3.5" />, 'Draw 3D polyline across points or surface')}
                  </div>
                </ReplayChipCard>

                <ReplayChipCard chipColor="summary" title="3D Scene Layers">
                  <div className="grid grid-cols-2 gap-1.5">
                    <ToggleChip active={showSurveyLines} onClick={() => setShowSurveyLines(!showSurveyLines)} label="Survey trace" />
                    <ToggleChip active={showProjectLines} onClick={() => setShowProjectLines(!showProjectLines)} label="Project linework" />
                    <ToggleChip active={showTin} onClick={() => setShowTin(!showTin)} label="TIN terrain" />
                    <ToggleChip active={showTinWireframe} onClick={() => setShowTinWireframe(!showTinWireframe)} label="TIN wireframe" />
                    <ToggleChip active={showContours} onClick={() => setShowContours(!showContours)} label="Contour lines" />
                    <ToggleChip active={showSightRays} onClick={() => setShowSightRays(!showSightRays)} label="Sight rays" />
                    <ToggleChip active={showTraverse} onClick={() => setShowTraverse(!showTraverse)} label="Traverse path" />
                    <ToggleChip active={showTower} onClick={() => setShowTower(!showTower)} label="Base tower" />
                    <ToggleChip active={showGrid} onClick={() => setShowGrid(!showGrid)} label="CAD grid" />
                    <ToggleChip active={showVegetation} onClick={() => setShowVegetation(!showVegetation)} label="Vegetation" />
                    <ToggleChip active={showTrees} onClick={() => setShowTrees(!showTrees)} label="Tree canopies" />
                    <ToggleChip active={showWildlife} onClick={() => setShowWildlife(!showWildlife)} label="Wildlife" title="Show AI-driven birds by day and nocturnal bats at night" />
                  </div>
                </ReplayChipCard>

                {(onCanvasFollowChange || onCanvasShowSurfaceChange || onCanvasShowSurfaceLinesChange) && (
                  <ReplayChipCard chipColor="table" title="Live 2D Canvas">
                    <div className="grid grid-cols-2 gap-1.5">
                      {onCanvasFollowChange && (
                        <ToggleChip
                          active={canvasFollow}
                          onClick={() => onCanvasFollowChange(!canvasFollow)}
                          label="Follow active shot"
                          title="Keep the live 2D canvas centered on the active replay shot"
                        />
                      )}
                      {onCanvasShowSurfaceChange && (
                        <ToggleChip
                          active={canvasShowSurface}
                          onClick={() => onCanvasShowSurfaceChange(!canvasShowSurface)}
                          label="TIN surface"
                          title="Show the TIN surface in the live 2D canvas"
                        />
                      )}
                      {onCanvasShowSurfaceLinesChange && (
                        <ToggleChip
                          active={canvasShowSurfaceLines}
                          onClick={() => onCanvasShowSurfaceLinesChange(!canvasShowSurfaceLines)}
                          label="Surface lines"
                          title="Show contour and surface lines in the live 2D canvas"
                        />
                      )}
                    </div>
                  </ReplayChipCard>
                )}

                <ReplayChipCard chipColor="confidence" title="Terrain & Vegetation">
                  <div className="space-y-2.5 text-[10px]" data-testid="raw-replay-terrain-vegetation">
                    <p className="text-[8.5px] leading-4 text-slate-500">
                      Map imagery, opacity, projection, and AI ground upscale live in the header Map flyout.
                    </p>

                    {showVegetation && (
                      <div className="space-y-1.5 rounded-lg border border-white/[0.06] bg-black/20 p-2.5">
                        <StyleSelect
                          label="Vegetation source"
                          value={vegetationMode}
                          options={[
                            { value: 'sam-geo', label: 'Aerial imagery' },
                            { value: 'survey-points', label: 'Surveyed tree points' },
                          ]}
                          onChange={nextMode => {
                            setVegetationMode(nextMode);
                            if (nextMode === 'survey-points') setShowTrees(true);
                          }}
                          ariaLabel="Raw Replay vegetation source"
                        />
                        <div className="text-[9px] text-slate-400">
                          {vegetationStats ? (
                            vegetationStats.note ? (
                              <span>{vegetationStats.note}</span>
                            ) : (
                              <span className="font-mono text-slate-300">
                                {vegetationStats.trees.toLocaleString()} trees · {vegetationStats.grass.toLocaleString()} grass clumps
                                {vegetationStats.treeMix && vegetationStats.trees > 0 && (
                                  <span className="block text-slate-500">
                                    {vegetationStats.treeMix.deciduous.toLocaleString()} deciduous · {vegetationStats.treeMix.pine.toLocaleString()} pine
                                  </span>
                                )}
                              </span>
                            )
                          ) : (
                            <span className="text-slate-500">
                              {vegetationMode === 'survey-points'
                                ? 'Planting surveyed tree and vegetation points…'
                                : showBasemap
                                  ? 'Waiting for map imagery to segment…'
                                  : 'Enable the background map from the header Map button to sample aerial vegetation.'}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="space-y-2 border-t border-white/[0.06] pt-2">
                      <label className="flex items-center justify-between text-slate-400">
                        <span>Vertical exaggeration (Z-Scale)</span>
                        <select
                          value={verticalExaggeration}
                          onChange={e => setVerticalExaggeration(Number(e.target.value))}
                          className="rounded-md border border-white/10 bg-[#050910] px-2 py-1 text-[10px] font-semibold text-slate-200 outline-none focus:border-white/25"
                          aria-label="Raw Replay vertical exaggeration"
                        >
                          {[0.5, 1, 1.5, 2, 3, 5, 10].map(v => (
                            <option key={v} value={v}>{v}× Vertical</option>
                          ))}
                        </select>
                      </label>

                      {surfaceElevationReport && surfaceElevationReport.total > 0 && (
                        <label className="flex cursor-pointer items-center justify-between gap-2 text-slate-400">
                          <span>Include {surfaceElevationReport.total} flagged surface height{surfaceElevationReport.total === 1 ? '' : 's'}</span>
                          <input
                            type="checkbox"
                            checked={includeSurfaceOutliers}
                            onChange={e => setIncludeSurfaceOutliers(e.target.checked)}
                            className="h-4 w-4 accent-slate-200"
                            aria-label="Include flagged surface outlier elevations"
                          />
                        </label>
                      )}

                      <button
                        type="button"
                        onClick={() => openRawReplaySurfaceOverviewSurface('floating')}
                        className="w-full rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[9.5px] font-medium text-slate-300 transition-colors hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
                      >
                        Open Surface Review &amp; Elevation Trim…
                      </button>
                    </div>
                  </div>
                </ReplayChipCard>

                <ReplayChipCard chipColor="file" title="Camera, Instrument & Transparency">
                  <div className="space-y-2.5 text-[10px]">
                    <StyleSelect
                      label="Camera tracking"
                      value={cameraFollowMode}
                      options={[
                        { value: 'free', label: 'Free Fly (WASD + drag look)' },
                        { value: 'follow-shot', label: 'Follow Active Pole' },
                        { value: 'instrument-pov', label: 'Total Station POV' },
                      ]}
                      onChange={value => setCameraFollowMode(value as CameraFollowMode)}
                      ariaLabel="Raw Replay camera tracking mode"
                    />

                    <StyleRange
                      label="Auto-follow zoom"
                      value={styleSettings.followZoom}
                      display={`${styleSettings.followZoom.toFixed(2)}×`}
                      min={RAW_REPLAY_FOLLOW_ZOOM_MIN}
                      max={RAW_REPLAY_FOLLOW_ZOOM_MAX}
                      step={0.05}
                      onChange={value => updateStyleSettings({ followZoom: value })}
                      ariaLabel="Raw Replay auto-follow zoom level"
                    />

                    <StyleSelect
                      label="Instrument model"
                      value={equipmentOverride}
                      options={[
                        { value: 'auto', label: 'Auto per setup' },
                        { value: 'total-station', label: 'Total Station + Prism' },
                        { value: 'gnss-rover', label: 'GNSS Base + Rover' },
                      ]}
                      onChange={value => setEquipmentOverride(value as RawReplayController['equipmentOverride'])}
                      ariaLabel="Raw Replay instrument model override"
                    />
                    <p className="text-[8.5px] leading-4 text-slate-500">
                      GNSS sessions use base + rover only; a total station is never rendered on GNSS epochs.
                    </p>

                    <StyleSelect
                      label="3D instrument scale"
                      value={equipmentScaleMode}
                      options={[
                        { value: 'auto', label: 'Auto-Readable' },
                        { value: 'true', label: 'True 1:1 (½ speed)' },
                        { value: '2x', label: '2× Enhanced' },
                        { value: '4x', label: '4× Enhanced' },
                        { value: '8x', label: '8× Wide Site' },
                        { value: '12x', label: '12× Wide Site' },
                      ]}
                      onChange={value => setEquipmentScaleMode(value as EquipmentScaleMode)}
                      ariaLabel="Raw Replay 3D instrument scale"
                    />

                    <StyleSelect
                      label="Pole motion"
                      value={motionMode}
                      options={[
                        { value: 'glide', label: 'Smooth Glide + Arc' },
                        { value: 'step', label: 'Instant Step' },
                      ]}
                      onChange={value => setMotionMode(value as ReplayMotionMode)}
                      ariaLabel="Raw Replay pole motion mode"
                    />

                    <StyleSelect
                      label="Callout badges"
                      value={pointLabelMode}
                      options={[
                        { value: 'recent', label: 'Active Pole + Setup + Tower' },
                        { value: 'active', label: 'Active Pole Only' },
                        { value: 'all-past', label: 'All Recorded Shots' },
                        { value: 'off', label: 'Hidden' },
                      ]}
                      onChange={value => setPointLabelMode(value as PointLabelMode)}
                      ariaLabel="Raw Replay 3D callout badges"
                    />

                    <StyleSelect
                      label="Sight ray mode"
                      value={sightRayMode}
                      options={[
                        { value: 'live', label: 'Live laser beam' },
                        { value: 'off', label: 'Hidden' },
                      ]}
                      onChange={value => setSightRayMode(value as SightRayMode)}
                      ariaLabel="Raw Replay sight ray mode"
                    />

                    <div className="space-y-2 border-t border-white/[0.06] pt-2">
                      <StyleRange
                        label="Ground & terrain opacity"
                        value={groundOpacity}
                        display={`${Math.round(groundOpacity * 100)}%`}
                        min={0.15}
                        max={1}
                        step={0.05}
                        onChange={setGroundOpacity}
                        ariaLabel="Raw Replay ground and terrain opacity"
                      />
                      <StyleRange
                        label="Instrumentation opacity"
                        value={instrumentOpacity}
                        display={`${Math.round(instrumentOpacity * 100)}%`}
                        min={0.15}
                        max={1}
                        step={0.05}
                        onChange={setInstrumentOpacity}
                        ariaLabel="Raw Replay instrument opacity"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveTab('style')}
                      className="flex w-full items-center justify-between rounded-md border border-white/[0.08] bg-white/[0.025] px-2.5 py-1.5 text-[9.5px] font-medium text-slate-300 transition-colors hover:border-white/20 hover:text-white"
                    >
                      <span>Trace, marker &amp; linework styling</span>
                      <span className="text-slate-500">Style →</span>
                    </button>
                  </div>
                </ReplayChipCard>

                <ReplayChipCard chipColor="typography" title="Sky, Lighting & CAD Grid">
                  <div className="space-y-2.5 text-[10px]">
                    <StyleSelect
                      label="Sky time"
                      value={styleSettings.skyTimeMode}
                      options={[
                        { value: 'recorded', label: 'Recorded file time' },
                        { value: 'fixed', label: 'Force time of day' },
                      ]}
                      onChange={value => updateStyleSettings({ skyTimeMode: value as 'recorded' | 'fixed' })}
                      ariaLabel="Raw Replay sky time mode"
                    />

                    {styleSettings.skyTimeMode === 'fixed' && (
                      <>
                        <label className="flex items-center justify-between text-slate-400">
                          <span>Sky clock</span>
                          <input
                            type="time"
                            value={styleSettings.skyTime}
                            onChange={e => updateStyleSettings({ skyTime: e.target.value })}
                            className="rounded-md border border-white/10 bg-[#050910] px-2 py-1 text-[10px] text-slate-200 outline-none focus:border-white/25"
                            aria-label="Raw Replay forced sky time"
                          />
                        </label>
                        <p className="text-[8.5px] leading-4 text-slate-500">
                          Preserves the recorded survey date while positioning sun, stars, and shadows at this local time.
                        </p>
                      </>
                    )}

                    <div className="space-y-1 border-t border-white/[0.06] pt-2">
                      <StyleRange
                        label="Global illumination"
                        value={styleSettings.globalIllumination}
                        display={`${Math.round(styleSettings.globalIllumination * 100)}%`}
                        min={0}
                        max={2}
                        step={0.05}
                        onChange={value => updateStyleSettings({ globalIllumination: value })}
                        ariaLabel="Raw Replay global illumination"
                      />
                      <p className="text-[8.5px] leading-4 text-slate-500">
                        Scales indirect sky fill, ground bounce and environment reflections. Direct sun and shadows stay as recorded.
                      </p>
                    </div>

                    <label
                      className="flex cursor-pointer items-center justify-between text-slate-400"
                      title="Show clouds, fog and precipitation. The sky, sun and stars stay visible when this is off."
                    >
                      <span>Atmosphere effects</span>
                      <input
                        type="checkbox"
                        checked={styleSettings.showAtmosphere}
                        onChange={e => updateStyleSettings({ showAtmosphere: e.target.checked })}
                        className="h-4 w-4 accent-slate-200"
                        aria-label="Raw Replay atmosphere effects"
                      />
                    </label>
                    <p className="text-[8.5px] leading-4 text-slate-500">
                      Clouds, fog and precipitation. The sky, sun and stars stay on.
                    </p>

                    <label className="flex cursor-pointer items-center justify-between text-slate-400">
                      <span>Cloud deck &amp; weather</span>
                      <input
                        type="checkbox"
                        checked={styleSettings.showClouds}
                        onChange={e => updateStyleSettings({ showClouds: e.target.checked })}
                        className="h-4 w-4 accent-slate-200"
                        aria-label="Raw Replay cloud deck"
                      />
                    </label>

                    <div className="space-y-2 border-t border-white/[0.06] pt-2">
                      <label className="flex cursor-pointer items-center justify-between text-slate-400">
                        <span>Show CAD grid</span>
                        <input
                          type="checkbox"
                          checked={showGrid}
                          onChange={e => setShowGrid(e.target.checked)}
                          className="h-4 w-4 accent-slate-200"
                          aria-label="Show Raw Replay CAD grid"
                        />
                      </label>
                      {showGrid && (
                        <>
                          <StyleRange
                            label="Grid spacing"
                            value={gridSpacing}
                            display={`${gridSpacing.toFixed(2)}×`}
                            min={0.25}
                            max={4}
                            step={0.25}
                            onChange={setGridSpacing}
                            ariaLabel="Raw Replay CAD grid spacing"
                          />
                          <StyleRange
                            label="Grid opacity"
                            value={gridOpacity}
                            display={`${Math.round(gridOpacity * 100)}%`}
                            min={0.05}
                            max={1}
                            step={0.05}
                            onChange={setGridOpacity}
                            ariaLabel="Raw Replay CAD grid opacity"
                          />
                        </>
                      )}
                    </div>
                  </div>
                </ReplayChipCard>
              </>
            )}

            {activeTab === 'style' && (
              <div
                className="space-y-2.5"
                data-testid="raw-replay-style-settings"
                data-settings-schema="raw-replay-style/v1"
                data-settings-scope="agent"
              >
                <ReplayChipCard
                  chipColor="brand"
                  title="Point Markers"
                  collapsible
                  aside={(
                    <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[7.5px] font-semibold uppercase tracking-[0.1em] text-slate-300">
                      Agent only
                    </span>
                  )}
                >
                  <p className="text-[9px] leading-4 text-slate-500">
                    Stakeout shots stand as wooden stakes; topo, traverse and other recorded shots draw a painted X on the ground. Scoped to Raw Replay only.
                  </p>

                  <div className="flex items-center gap-2.5 rounded-md border border-white/[0.06] bg-black/20 p-2">
                    <span className="flex h-9 w-12 shrink-0 items-center justify-center gap-1 rounded border border-white/[0.06] bg-[#04080f]">
                      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" style={{ color: '#b07a42' }}>
                        <g fill="currentColor">
                          <path d="M9.7 3.5 H14.3 L13.3 18.7 L12 21.5 L10.7 18.7 Z" />
                          <path d="M9.7 3.5 L12 2 L14.3 3.5 Z" opacity="0.55" />
                          <path d="M12 5 V18" stroke="#3b2413" strokeWidth="0.7" opacity="0.45" />
                        </g>
                      </svg>
                      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" style={{ color: styleSettings.pointColor }}>
                        <ellipse cx="12" cy="17.5" rx="8.5" ry="3.1" fill="rgba(148,163,184,0.14)" />
                        <path
                          d="M6.8 8.8 L17.2 19.2 M17.2 8.8 L6.8 19.2"
                          stroke="currentColor"
                          strokeWidth={1.9 * styleSettings.pointLineWeight}
                          strokeLinecap="round"
                          fill="none"
                        />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold text-slate-200">Auto marker by shot type</p>
                      <p className="text-[8.5px] text-slate-500">Stakeout → wood stake · Topo → painted X</p>
                    </div>
                  </div>

                  <StyleColor
                    label="Painted X color"
                    value={styleSettings.pointColor}
                    onChange={value => updateStyleSettings({ pointColor: value })}
                    ariaLabel="Raw Replay painted X color"
                  />
                  <StyleRange
                    label="Marker size"
                    value={styleSettings.pointSize}
                    display={`${styleSettings.pointSize.toFixed(1)}×`}
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    onChange={value => updateStyleSettings({ pointSize: value })}
                    ariaLabel="Raw Replay point marker size"
                  />
                  <StyleRange
                    label="Marker weight"
                    value={styleSettings.pointLineWeight}
                    display={`${styleSettings.pointLineWeight.toFixed(1)}×`}
                    min={0.5}
                    max={3}
                    step={0.1}
                    onChange={value => updateStyleSettings({ pointLineWeight: value })}
                    ariaLabel="Raw Replay point marker weight"
                  />
                  <StyleRange
                    label="Stake glow"
                    value={styleSettings.pointGlow}
                    display={`${Math.round(styleSettings.pointGlow * 100)}%`}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={value => updateStyleSettings({ pointGlow: value })}
                    ariaLabel="Raw Replay stake marker glow"
                  />
                  <label className="flex cursor-pointer items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span>Show future markers</span>
                    <input
                      type="checkbox"
                      checked={styleSettings.showFuturePoints}
                      onChange={e => updateStyleSettings({ showFuturePoints: e.target.checked })}
                      className="h-4 w-4 accent-slate-200"
                      aria-label="Show future Raw Replay shot markers"
                    />
                  </label>
                  <StyleRange
                    label="Marker fade (TTL)"
                    value={styleSettings.pointTtl}
                    display={styleSettings.pointTtl > 0 ? `${styleSettings.pointTtl.toFixed(0)}s` : 'Persist'}
                    min={0}
                    max={120}
                    step={1}
                    onChange={value => updateStyleSettings({ pointTtl: value })}
                    ariaLabel="Raw Replay point marker time to live in seconds"
                  />
                </ReplayChipCard>

                <ReplayChipCard chipColor="summary" title="Survey Trace" collapsible>
                  <StyleSelect
                    label="Coloring"
                    value={traceColorMode}
                    options={[
                      { value: 'equipment', label: 'By equipment' },
                      { value: 'setup', label: 'By setup' },
                      { value: 'elevation', label: 'By elevation' },
                      { value: 'custom', label: 'Custom color' },
                    ]}
                    onChange={value => setTraceColorMode(value)}
                    ariaLabel="Raw Replay trace color mode"
                  />
                  {traceColorMode === 'custom' && (
                    <StyleColor
                      label="Custom color"
                      value={styleSettings.traceColor}
                      onChange={value => updateStyleSettings({ traceColor: value })}
                      ariaLabel="Raw Replay trace color"
                    />
                  )}
                  {traceColorMode === 'equipment' && (
                    <div className="space-y-2">
                      <p className="text-[9px] leading-4 text-slate-500">
                        Equipment found in this file. Each row controls that instrument&apos;s trace color and line style.
                      </p>
                      {equipmentInFile.map(({ kind, count }) => {
                        const equipmentStyle = traceEquipmentStyleFor(styleSettings.traceEquipmentStyles, kind);
                        const label = equipmentKindLabel(kind);
                        return (
                          <div
                            key={kind}
                            className="space-y-1.5 rounded-md border border-white/[0.07] bg-black/20 p-2"
                            data-testid={`raw-replay-trace-equipment-${kind}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-medium text-slate-200">{label}</span>
                              <span className="text-[8px] uppercase tracking-wide text-slate-500">
                                {count} setup{count === 1 ? '' : 's'}
                              </span>
                            </div>
                            <StyleColor
                              label="Color"
                              value={equipmentStyle.color}
                              onChange={color => updateTraceEquipmentStyle(kind, { color })}
                              ariaLabel={`Raw Replay ${label} trace color`}
                            />
                            <StyleSelect
                              label="Line type"
                              value={equipmentStyle.lineType}
                              options={LINE_TYPE_OPTIONS}
                              onChange={lineType => updateTraceEquipmentStyle(kind, { lineType })}
                              ariaLabel={`Raw Replay ${label} trace line type`}
                            />
                            <StyleRange
                              label="Line weight"
                              value={equipmentStyle.lineWeight}
                              display={`${equipmentStyle.lineWeight.toFixed(1)} px`}
                              min={0.5}
                              max={6}
                              step={0.5}
                              onChange={lineWeight => updateTraceEquipmentStyle(kind, { lineWeight })}
                              ariaLabel={`Raw Replay ${label} trace line weight`}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {(traceColorMode === 'setup' || traceColorMode === 'elevation') && (
                    <p className="text-[9px] leading-4 text-slate-500">
                      {traceColorMode === 'setup'
                        ? 'Segment colors cycle by setup. Line type and weight below apply to every setup.'
                        : 'Segment colors follow the elevation ramp. Line type and weight below apply to the whole trace.'}
                    </p>
                  )}
                  {traceColorMode !== 'equipment' && (
                    <>
                      <StyleSelect
                        label="Line type"
                        value={styleSettings.traceLineType}
                        options={LINE_TYPE_OPTIONS}
                        onChange={value => updateStyleSettings({ traceLineType: value })}
                        ariaLabel="Raw Replay trace line type"
                      />
                      <StyleRange
                        label="Line weight"
                        value={styleSettings.traceLineWeight}
                        display={`${styleSettings.traceLineWeight.toFixed(1)} px`}
                        min={0.5}
                        max={6}
                        step={0.5}
                        onChange={value => updateStyleSettings({ traceLineWeight: value })}
                        ariaLabel="Raw Replay trace line weight"
                      />
                    </>
                  )}
                  <StyleRange
                    label="Trace glow"
                    value={styleSettings.traceGlow}
                    display={`${Math.round(styleSettings.traceGlow * 100)}%`}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={value => updateStyleSettings({ traceGlow: value })}
                    ariaLabel="Raw Replay live survey trace glow"
                  />
                  <StyleRange
                    label="Trace tail"
                    value={styleSettings.traceTail}
                    display={`${styleSettings.traceTail} shots`}
                    min={10}
                    max={600}
                    step={10}
                    onChange={value => updateStyleSettings({ traceTail: value })}
                    ariaLabel="Raw Replay trace tail length in shots"
                  />
                  <StyleRange
                    label="Trace fade (TTL)"
                    value={styleSettings.traceTtl}
                    display={styleSettings.traceTtl > 0 ? `${styleSettings.traceTtl.toFixed(0)}s` : 'Tail only'}
                    min={0}
                    max={120}
                    step={1}
                    onChange={value => updateStyleSettings({ traceTtl: value })}
                    ariaLabel="Raw Replay trace time to live in seconds"
                  />
                  <label className="flex cursor-pointer items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span>Direction arrows</span>
                    <input
                      type="checkbox"
                      checked={styleSettings.traceArrows}
                      onChange={e => updateStyleSettings({ traceArrows: e.target.checked })}
                      className="h-4 w-4 accent-slate-200"
                      aria-label="Show walking-direction arrows on the Raw Replay survey trace"
                    />
                  </label>
                  {styleSettings.traceArrows && (
                    <>
                      <StyleRange
                        label="Arrow spacing"
                        value={styleSettings.traceArrowSpacing}
                        display={`${Math.round(styleSettings.traceArrowSpacing)} ${survey?.job.units === 'meter' ? 'm' : 'ft'}`}
                        min={5}
                        max={250}
                        step={5}
                        onChange={value => updateStyleSettings({ traceArrowSpacing: Math.round(value) })}
                        ariaLabel="Raw Replay direction arrow spacing"
                      />
                      <StyleSelect
                        label="Arrow style"
                        value={styleSettings.traceArrowStyle}
                        options={ARROW_STYLE_OPTIONS}
                        onChange={value => updateStyleSettings({ traceArrowStyle: value })}
                        ariaLabel="Raw Replay direction arrow style"
                      />
                      <StyleRange
                        label="Arrow scale"
                        value={styleSettings.traceArrowScale}
                        display={`${styleSettings.traceArrowScale.toFixed(1)}×`}
                        min={0.1}
                        max={2.5}
                        step={0.1}
                        onChange={value => updateStyleSettings({ traceArrowScale: value })}
                        ariaLabel="Raw Replay direction arrow scale"
                      />
                      <label className="flex cursor-pointer items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span>Auto scale</span>
                        <input
                          type="checkbox"
                          checked={styleSettings.traceArrowAutoScale}
                          onChange={e => updateStyleSettings({ traceArrowAutoScale: e.target.checked })}
                          className="h-4 w-4 accent-slate-200"
                          aria-label="Auto scale Raw Replay direction arrows from inverse shot spacing"
                        />
                      </label>
                      <p className="text-[9px] leading-4 text-slate-500">
                        Arrows sample the TIN so their arms follow the ground. Auto scale uses the inverse of local shot spacing: tighter shots draw larger arrows.
                      </p>
                    </>
                  )}
                </ReplayChipCard>

                <ReplayChipCard chipColor="typography" title="Sight Rays" collapsible>
                  <StyleColor
                    label="Ray color"
                    value={styleSettings.rayColor}
                    onChange={value => updateStyleSettings({ rayColor: value })}
                    ariaLabel="Raw Replay sight ray color"
                  />
                  <StyleSelect
                    label="Line type"
                    value={styleSettings.rayLineType}
                    options={LINE_TYPE_OPTIONS}
                    onChange={value => updateStyleSettings({ rayLineType: value })}
                    ariaLabel="Raw Replay sight ray line type"
                  />
                  <StyleRange
                    label="Line weight"
                    value={styleSettings.rayLineWeight}
                    display={`${styleSettings.rayLineWeight.toFixed(1)} px`}
                    min={0.5}
                    max={6}
                    step={0.5}
                    onChange={value => updateStyleSettings({ rayLineWeight: value })}
                    ariaLabel="Raw Replay sight ray line weight"
                  />
                  <StyleRange
                    label="Beam hold (TTL)"
                    value={styleSettings.rayTtl}
                    display={`${styleSettings.rayTtl.toFixed(1)}s`}
                    min={0.2}
                    max={30}
                    step={0.1}
                    onChange={value => updateStyleSettings({ rayTtl: value })}
                    ariaLabel="Raw Replay live ray time to live in seconds"
                  />
                </ReplayChipCard>

                <ReplayChipCard chipColor="area" title="Traverse Path" collapsible>
                  <StyleColor
                    label="Traverse color"
                    value={styleSettings.traverseColor}
                    onChange={value => updateStyleSettings({ traverseColor: value })}
                    ariaLabel="Raw Replay traverse color"
                  />
                  <StyleSelect
                    label="Line type"
                    value={styleSettings.traverseLineType}
                    options={LINE_TYPE_OPTIONS}
                    onChange={value => updateStyleSettings({ traverseLineType: value })}
                    ariaLabel="Raw Replay traverse line type"
                  />
                  <StyleRange
                    label="Line weight"
                    value={styleSettings.traverseLineWeight}
                    display={`${styleSettings.traverseLineWeight.toFixed(1)} px`}
                    min={0.5}
                    max={6}
                    step={0.5}
                    onChange={value => updateStyleSettings({ traverseLineWeight: value })}
                    ariaLabel="Raw Replay traverse line weight"
                  />
                  <StyleRange
                    label="Traverse glow"
                    value={styleSettings.traverseGlow}
                    display={`${Math.round(styleSettings.traverseGlow * 100)}%`}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={value => updateStyleSettings({ traverseGlow: value })}
                    ariaLabel="Raw Replay traverse glow"
                  />
                  <FadeTimingDisclosure>
                    <StyleRange
                      label="Traverse fade (TTL)"
                      value={styleSettings.traverseTtl}
                      display={styleSettings.traverseTtl > 0 ? `${styleSettings.traverseTtl.toFixed(0)}s` : 'Persist'}
                      min={0}
                      max={120}
                      step={1}
                      onChange={value => updateStyleSettings({ traverseTtl: value })}
                      ariaLabel="Raw Replay traverse time to live in seconds"
                    />
                  </FadeTimingDisclosure>
                </ReplayChipCard>

                <ReplayChipCard chipColor="table" title="Project Linework" collapsible>
                  <StyleSelect
                    label="Color mode"
                    value={styleSettings.projectColorMode}
                    options={[
                      { value: 'source', label: 'Source colors' },
                      { value: 'custom', label: 'Single simulation color' },
                    ]}
                    onChange={value => updateStyleSettings({ projectColorMode: value })}
                    ariaLabel="Raw Replay project linework color mode"
                  />
                  <StyleColor
                    label="Override color"
                    value={styleSettings.projectColor}
                    onChange={value => updateStyleSettings({ projectColor: value })}
                    ariaLabel="Raw Replay project linework color"
                  />
                  <StyleSelect
                    label="Line type"
                    value={styleSettings.projectLineType}
                    options={LINE_TYPE_OPTIONS}
                    onChange={value => updateStyleSettings({ projectLineType: value })}
                    ariaLabel="Raw Replay project linework line type"
                  />
                  <StyleRange
                    label="Line weight"
                    value={styleSettings.projectLineWeight}
                    display={`${styleSettings.projectLineWeight.toFixed(1)} px`}
                    min={0.5}
                    max={6}
                    step={0.5}
                    onChange={value => updateStyleSettings({ projectLineWeight: value })}
                    ariaLabel="Raw Replay project linework line weight"
                  />
                  <StyleRange
                    label="Opacity"
                    value={styleSettings.projectOpacity}
                    display={`${Math.round(styleSettings.projectOpacity * 100)}%`}
                    min={0.05}
                    max={1}
                    step={0.05}
                    onChange={value => updateStyleSettings({ projectOpacity: value })}
                    ariaLabel="Raw Replay project linework opacity"
                  />
                  <FadeTimingDisclosure>
                    <StyleRange
                      label="Linework fade (TTL)"
                      value={styleSettings.projectTtl}
                      display={styleSettings.projectTtl > 0 ? `${styleSettings.projectTtl.toFixed(0)}s` : 'Persist'}
                      min={0}
                      max={120}
                      step={1}
                      onChange={value => updateStyleSettings({ projectTtl: value })}
                      ariaLabel="Raw Replay project linework time to live in seconds"
                    />
                  </FadeTimingDisclosure>
                </ReplayChipCard>

                <ReplayChipCard chipColor="confidence" title="Contours" collapsible>
                  <StyleColor
                    label="Minor color"
                    value={styleSettings.contourMinorColor}
                    onChange={value => updateStyleSettings({ contourMinorColor: value })}
                    ariaLabel="Raw Replay minor contour color"
                  />
                  <StyleColor
                    label="Major color"
                    value={styleSettings.contourMajorColor}
                    onChange={value => updateStyleSettings({ contourMajorColor: value })}
                    ariaLabel="Raw Replay major contour color"
                  />
                  <StyleSelect
                    label="Line type"
                    value={styleSettings.contourLineType}
                    options={LINE_TYPE_OPTIONS}
                    onChange={value => updateStyleSettings({ contourLineType: value })}
                    ariaLabel="Raw Replay contour line type"
                  />
                  <StyleRange
                    label="Line weight"
                    value={styleSettings.contourLineWeight}
                    display={`${styleSettings.contourLineWeight.toFixed(1)} px`}
                    min={0.5}
                    max={6}
                    step={0.5}
                    onChange={value => updateStyleSettings({ contourLineWeight: value })}
                    ariaLabel="Raw Replay contour line weight"
                  />
                  <StyleRange
                    label="Opacity"
                    value={styleSettings.contourOpacity}
                    display={`${Math.round(styleSettings.contourOpacity * 100)}%`}
                    min={0.05}
                    max={1}
                    step={0.05}
                    onChange={value => updateStyleSettings({ contourOpacity: value })}
                    ariaLabel="Raw Replay contour opacity"
                  />
                  <FadeTimingDisclosure>
                    <StyleRange
                      label="Contour fade (TTL)"
                      value={styleSettings.contourTtl}
                      display={styleSettings.contourTtl > 0 ? `${styleSettings.contourTtl.toFixed(0)}s` : 'Persist'}
                      min={0}
                      max={120}
                      step={1}
                      onChange={value => updateStyleSettings({ contourTtl: value })}
                      ariaLabel="Raw Replay contour time to live in seconds"
                    />
                  </FadeTimingDisclosure>
                </ReplayChipCard>

                <ReplayChipCard chipColor="file" title="CAD Grid & Callouts" collapsible>
                  <StyleColor
                    label="Grid color"
                    value={styleSettings.gridColor}
                    onChange={value => updateStyleSettings({ gridColor: value })}
                    ariaLabel="Raw Replay CAD grid color"
                  />
                  <StyleSelect
                    label="Grid line type"
                    value={styleSettings.gridLineType}
                    options={LINE_TYPE_OPTIONS}
                    onChange={value => updateStyleSettings({ gridLineType: value })}
                    ariaLabel="Raw Replay CAD grid line type"
                  />
                  <StyleRange
                    label="Grid line weight"
                    value={styleSettings.gridLineWeight}
                    display={`${styleSettings.gridLineWeight.toFixed(1)} px`}
                    min={0.5}
                    max={6}
                    step={0.5}
                    onChange={value => updateStyleSettings({ gridLineWeight: value })}
                    ariaLabel="Raw Replay CAD grid line weight"
                  />
                  <StyleColor
                    label="Callout text"
                    value={styleSettings.labelColor}
                    onChange={value => updateStyleSettings({ labelColor: value })}
                    ariaLabel="Raw Replay callout text color"
                  />
                  <StyleRange
                    label="Callout scale"
                    value={styleSettings.labelScale}
                    display={`${styleSettings.labelScale.toFixed(1)}×`}
                    min={0.6}
                    max={2.5}
                    step={0.1}
                    onChange={value => updateStyleSettings({ labelScale: value })}
                    ariaLabel="Raw Replay callout scale"
                  />
                  <FadeTimingDisclosure>
                    <StyleRange
                      label="Grid fade (TTL)"
                      value={styleSettings.gridTtl}
                      display={styleSettings.gridTtl > 0 ? `${styleSettings.gridTtl.toFixed(0)}s` : 'Persist'}
                      min={0}
                      max={120}
                      step={1}
                      onChange={value => updateStyleSettings({ gridTtl: value })}
                      ariaLabel="Raw Replay CAD grid time to live in seconds"
                    />
                    <StyleRange
                      label="Callout fade (TTL)"
                      value={styleSettings.labelTtl}
                      display={styleSettings.labelTtl > 0 ? `${styleSettings.labelTtl.toFixed(0)}s` : 'Persist'}
                      min={0}
                      max={120}
                      step={1}
                      onChange={value => updateStyleSettings({ labelTtl: value })}
                      ariaLabel="Raw Replay callout time to live in seconds"
                    />
                  </FadeTimingDisclosure>
                </ReplayChipCard>

                <button
                  type="button"
                  onClick={resetStyleSettings}
                  className="w-full rounded-md border border-white/10 bg-white/[0.03] px-3 py-2 text-[9.5px] font-semibold text-slate-300 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
                >
                  Reset Style to Defaults
                </button>
              </div>
            )}

            {activeTab === 'qa' && (
              <>
                <ReplayChipCard
                  chipColor={summary.qualityTone === 'good' ? 'closureOk' : '#fbbf24'}
                  title="Quality Control Checks"
                  aside={<LiveBadge />}
                >
                  <SummaryRowsList rows={summary.qaRows} live />
                </ReplayChipCard>

                <ReplayChipCard
                  chipColor={surfaceElevationReport && surfaceElevationReport.total > 0 ? '#fbbf24' : 'typography'}
                  title="Surface Height Check"
                  aside={surfaceElevationReport ? (
                    <span className="font-mono text-[8.5px] text-slate-400">
                      {surfaceElevationReport.total} flagged
                    </span>
                  ) : undefined}
                >
                  {surfaceElevationReport && surfaceElevationReport.total > 0 ? (
                    <>
                      <p className="text-[9.5px] leading-4 text-slate-400">
                        {surfaceElevationReport.total} shot elevation{surfaceElevationReport.total === 1 ? '' : 's'} sit outside the site vertical band or at zero elevation.
                      </p>
                      <label className="flex cursor-pointer items-center justify-between gap-2 text-[10px] text-slate-300">
                        <span>Include flagged heights in review surface</span>
                        <input
                          type="checkbox"
                          checked={includeSurfaceOutliers}
                          onChange={e => setIncludeSurfaceOutliers(e.target.checked)}
                          className="h-4 w-4 accent-slate-200"
                        />
                      </label>
                    </>
                  ) : (
                    <p className="text-[9.5px] text-slate-400">
                      No zero or statistical elevation outliers detected across recorded shots.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => openRawReplaySurfaceOverviewSurface('floating')}
                    className="w-full rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[9.5px] font-medium text-slate-300 transition-colors hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
                  >
                    Open Interactive Surface Review…
                  </button>
                </ReplayChipCard>

                {firstStackedShot && stackedShotReport && (
                  <ReplayChipCard chipColor="brand" title="Stacked Shots Detected">
                    <p className="text-[9.5px] leading-4 text-slate-400">
                      {stackedShotReport.totalShots} shots are stacked within {stackedShotReport.threshold.toFixed(2)} {stackedShotReport.unitLabel}
                      {' '}(first cluster: {firstStackedShot.count} at setup {firstStackedShot.setupLabel}). Possible reflective-sign or mirror lock.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        seek(firstStackedShot.firstObservationIndex);
                        requestFocusCurrentShot();
                      }}
                      className="rounded-md border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[9px] font-semibold text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                    >
                      Jump to First Cluster
                    </button>
                  </ReplayChipCard>
                )}

                {survey.warnings.length > 0 && (
                  <ReplayChipCard
                    chipColor="closureWarn"
                    title="Field Notes & Warnings"
                    aside={(
                      <span className="font-mono text-[8.5px] text-slate-400">
                        {survey.warnings.length}
                      </span>
                    )}
                  >
                    <ul className="space-y-1.5">
                      {survey.warnings.map((warning, index) => {
                        const targetObsIdx = warning.recordIndex != null
                          ? observations.findIndex(o => o.sourceRecordIndex === warning.recordIndex)
                          : -1;
                        return (
                          <li key={`${warning.code}-${index}`} className="flex items-start gap-2 rounded-md border border-white/[0.06] bg-black/20 p-2 text-[9.5px] leading-4 text-slate-300">
                            <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                              warning.severity === 'error' ? 'bg-rose-400' : warning.severity === 'warning' ? 'bg-amber-400' : 'bg-slate-400'
                            }`} />
                            <div className="min-w-0 flex-1">
                              <span>{warning.message}</span>
                              {targetObsIdx >= 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    seek(targetObsIdx);
                                    requestFocusCurrentShot();
                                  }}
                                  className="ml-2 text-[9px] font-medium text-slate-200 underline decoration-white/30 hover:text-white"
                                >
                                  Jump to shot
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </ReplayChipCard>
                )}
              </>
            )}

            {/* Add to Project Card */}
            <ReplayChipCard
              chipColor="parcels"
              title="Project Import"
              aside={importOpen ? (
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="text-[9px] text-slate-400 hover:text-slate-200"
                >
                  Cancel
                </button>
              ) : undefined}
            >
              {!importOpen ? (
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  disabled={!survey.usable}
                  className="w-full rounded-md bg-slate-100 px-3 py-2 text-[10px] font-semibold text-slate-950 transition hover:bg-white disabled:opacity-40"
                >
                  Add Replay Data to Project…
                </button>
              ) : (
                <div className="space-y-2">
                  <div className="space-y-1.5">
                    {([
                      ['pointList', 'Shot points', `${survey.stats.coordinateCount} coordinates`],
                      ['traverse', 'Traverse linework', `${survey.stats.traverseLegCount} legs`],
                      ['tin', 'Build 3D TIN Surface', 'Delaunay terrain mesh'],
                      ['attachRaw', 'Attach raw file', rawFile.name],
                    ] as Array<[keyof typeof importOptions, string, string]>).map(([key, label, detail]) => (
                      <label key={key} className="flex cursor-pointer items-start gap-2 rounded-md border border-white/[0.07] bg-black/20 px-2.5 py-1.5 text-[9.5px] text-slate-400 hover:border-white/[0.15]">
                        <input
                          type="checkbox"
                          checked={importOptions[key]}
                          onChange={() => setImportOptions(value => ({ ...value, [key]: !value[key] }))}
                          className="mt-0.5 accent-slate-200"
                        />
                        <span>
                          <span className="block font-medium text-slate-200">{label}</span>
                          <span className="block text-[8.5px] text-slate-500">{detail}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  {surfaceElevationReport && surfaceElevationReport.total > 0 && (
                    <label className="flex cursor-pointer items-start gap-2 rounded-md border border-amber-400/20 bg-amber-500/[0.04] px-2.5 py-1.5 text-[9.5px] text-slate-400">
                      <input
                        type="checkbox"
                        checked={includeSurfaceOutliers}
                        onChange={event => setIncludeSurfaceOutliers(event.target.checked)}
                        className="mt-0.5 accent-slate-200"
                      />
                      <span>
                        <span className="block font-medium text-slate-200">Include {surfaceElevationReport.total} flagged height{surfaceElevationReport.total === 1 ? '' : 's'}</span>
                        <span className="block text-[8.5px] leading-4 text-slate-500">Off by default; zero or outlier heights can fold the review mesh.</span>
                      </span>
                    </label>
                  )}
                  <p className="text-[8.5px] leading-4 text-slate-500">
                    Review surface only. For design-grade terrain, build a TIN from contours, breaklines, and surveyed control.
                  </p>
                  <button
                    type="button"
                    onClick={confirmImport}
                    disabled={!importOptions.pointList && !importOptions.traverse && !importOptions.tin && !importOptions.attachRaw}
                    className="w-full rounded-md bg-slate-100 px-3 py-1.5 text-[10px] font-semibold text-slate-950 transition hover:bg-white disabled:opacity-40"
                  >
                    Add Selected Data
                  </button>
                </div>
              )}
              {finalSummary && (
                <p className="text-center text-[8.5px] text-slate-500">
                  Final QA {finalSummary.qualityScore}/100 · Deterministic summary
                </p>
              )}
            </ReplayChipCard>
          </div>
        </>
      )}
    </div>
  );
}
