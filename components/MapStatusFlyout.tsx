import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { DownloadIcon, ExclamationTriangleIcon, MapIcon, XMarkIcon } from './icons.tsx';
import type { MapImageryStatus, MapTileScopeKind } from '../utils/mapImageryStatus.ts';
import type { Basemap3DType } from './rawReplay/useRawReplayController.ts';
import { MapTileProgress } from './MapTileProgress';
import { MapDownloadedTilesPanel } from './MapDownloadedTilesPanel';
import type { CachedMapTile } from '../utils/mapTileCache';
import { ChipCard, type SectionChipColor } from './common/SectionChip';
import { MapBasemapProviderSelect } from './MapBasemapProviderSelect';
import type { Settings } from '../types';
import { STATE_GIS_DIRECTORY } from '../constants/stateGisDirectory';
import { getDefaultImageryForState } from '../utils/stateImagerySources';
import { MAP_IMAGERY_LOCKED_MESSAGE } from '../services/mapImageryAccess';

const MAP_3D_TYPE_OPTIONS: Array<{ value: Basemap3DType; label: string }> = [
  { value: 'naip', label: 'USGS NAIP Aerial' },
  { value: 'pasda', label: 'PASDA (Pennsylvania Ortho)' },
  { value: 'state-imagery', label: 'Active State GIS Clearinghouse' },
  { value: 'usgs-topo', label: 'USGS US Topo' },
  { value: 'usgs-3dep-hillshade', label: 'USGS 3DEP LiDAR Hillshade' },
  { value: 'hybrid', label: 'Google Hybrid' },
  { value: 'satellite', label: 'Satellite' },
  { value: 'terrain', label: 'Terrain' },
  { value: 'roadmap', label: 'Roadmap' },
];

/** Raw Replay 3D map settings folded into the one unified Map flyout. */
export interface MapStatusFlyout3DControls {
  enabled?: boolean;
  onToggleEnabled?: (enabled: boolean) => void;
  status?: MapImageryStatus | null;
  mapType: Basemap3DType;
  opacity: number;
  onMapTypeChange: (mapType: Basemap3DType) => void;
  onOpacityChange: (opacity: number) => void;
  /** Extra map-only controls (for example the AI ground upscale). */
  extraContent?: React.ReactNode;
}

export interface MapStatusFlyoutProps {
  /**
   * 'flyout' portals a window under the Map button; 'panel' renders the same
   * controls inline so a docked A2UI panel can own them.
   */
  presentation?: 'flyout' | 'panel';
  /** Optional 3D terrain map controls; enables the 2D / 3D tab switcher when Raw Replay is active. */
  mode3d?: MapStatusFlyout3DControls;
  /** Initial tab when `mode3d` is present (defaults to `'3d'`, or `'2d'` during ephemeral halo hint). */
  defaultTab?: '2d' | '3d';
  status: MapImageryStatus | null;
  enabled: boolean;
  /** Whether fetching new tiles on pan/zoom is active (drawn tiles remain visible when off). */
  tileDownloadsEnabled?: boolean;
  /** Whether per-tile download progress halos & % badges are visible on the canvas. */
  showDownloadOverlay?: boolean;
  /** Highlight the progress-halos control when the flyout auto-opens on download start. */
  ephemeralHaloHint?: boolean;
  position?: { top: number; right: number };
  onClose?: () => void;
  /** Keep the flyout open while the pointer moves from the button into it. */
  onPointerEnter?: () => void;
  /** Close after the pointer leaves the button and the flyout. */
  onPointerLeave?: () => void;
  onToggleEnabled: (enabled: boolean) => void;
  onToggleTileDownloads?: (enabled: boolean) => void;
  onToggleDownloadOverlay?: (show: boolean) => void;
  onSelectScope?: (scope: MapTileScopeKind) => void;
  /** Confirm downloading the held-back surrounding area at the current zoom level. */
  onLoadArea?: () => void;
  /** Arm the independent 2-point (opposite-corner) Define Area box picker on the canvas. */
  onStartDefineArea?: () => void;
  /** Cancel an in-progress Define Area pick. */
  onCancelDefineArea?: () => void;
  /** Clear the user-defined area box ceiling so downloads return to automatic scope. */
  onClearDefinedArea?: () => void;
  /** Cache every tile covering the project area; enables the downloaded-tiles card in the docked panel. */
  onDownloadTiles?: () => void;
  /** Live progress for the project-area tile download. */
  tileDownloadProgress?: { completed: number; total: number; label?: string } | null;
  /** Explains why tile downloading is unavailable (for example no projection). */
  tileDownloadDisabledReason?: string | null;
  /** Cached tile selected in the downloaded-tiles card, highlighted on the canvas. */
  selectedMapTileKey?: string | null;
  /** Select a cached tile for canvas highlighting; null clears it. */
  onSelectMapTile?: (tile: CachedMapTile | null) => void;
  /** Project EPSG for georeferenced exports (world files / GeoTIFFs). */
  exportEpsg?: number | null;
  /** Human label for the export CRS, e.g. "PA South · EPSG:2272". */
  exportCrsLabel?: string | null;
  onSelectProjection: () => void;
  onOpenSettings?: () => void;
  /** Current 2D/global map imagery settings so users can pick any state provider right in the flyout. */
  googleMaps?: Settings['googleMaps'];
  onUpdateGoogleMaps?: (patch: Partial<NonNullable<Settings['googleMaps']>>) => void;
  detectedStateAbbr?: string | null;
}

const sourceLabel = (source?: string): string => {
  switch (source) {
    case 'naip-proxy': return 'NAIP';
    case 'pasda-proxy': return 'PASDA';
    case 'state-imagery-proxy': return 'State GIS';
    case 'user-maps': return 'Google Maps key';
    case 'user-gemini': return 'Google AI key';
    case 'proxy': return 'LandSurv proxy';
    default: return 'Map service';
  }
};

const mapTypeLabel = (mapType?: string): string => {
  switch (mapType) {
    case 'naip': return 'NAIP aerial';
    case 'pasda': return 'PASDA aerial';
    case 'state-imagery': return 'State GIS aerial';
    case 'usgs-topo': return 'USGS Topo';
    case 'usgs-3dep-hillshade': return '3DEP Hillshade';
    case 'hybrid': return 'Hybrid';
    case 'satellite': return 'Satellite';
    case 'terrain': return 'Terrain';
    case 'roadmap': return 'Roadmap';
    default: return 'Aerial';
  }
};

const statusLabel = (kind: MapImageryStatus['kind'], tileDownloadsEnabled: boolean, mode: '2d' | '3d'): string => {
  if (mode === '3d') {
    switch (kind) {
      case 'disabled': return 'Off';
      case 'no-projection': return 'Projection required';
      case 'locked': return 'Business CAD imagery';
      case 'loading': return 'Loading 3D imagery';
      case 'ready': return '3D imagery ready';
      case 'error': return 'Load failed';
      default: return 'On · waiting for a view';
    }
  }
  if (kind !== 'disabled' && !tileDownloadsEnabled) return 'Tiles paused · drawn imagery kept';
  switch (kind) {
    case 'disabled': return 'Off';
    case 'no-projection': return 'Projection required';
    case 'locked': return 'Business CAD imagery';
    case 'loading': return 'Loading imagery';
    case 'ready': return 'Imagery ready';
    case 'error': return 'Load failed';
    default: return 'On · waiting for a view';
  }
};

const statusTone = (kind: MapImageryStatus['kind'], tileDownloadsEnabled: boolean): string => {
  if (kind !== 'disabled' && !tileDownloadsEnabled) return 'text-amber-300';
  switch (kind) {
    case 'ready': return 'text-emerald-300';
    case 'loading': return 'text-cyan-300';
    case 'no-projection': return 'text-amber-300';
    case 'locked': return 'text-amber-300';
    case 'error': return 'text-rose-300';
    case 'disabled': return 'text-slate-400';
    default: return 'text-slate-300';
  }
};

const statusDot = (kind: MapImageryStatus['kind'], tileDownloadsEnabled: boolean): string => {
  if (kind !== 'disabled' && !tileDownloadsEnabled) return 'bg-amber-400';
  switch (kind) {
    case 'ready': return 'bg-emerald-400';
    case 'loading': return 'bg-cyan-400 animate-pulse';
    case 'no-projection': return 'bg-amber-400';
    case 'locked': return 'bg-amber-400';
    case 'error': return 'bg-rose-400';
    case 'disabled': return 'bg-slate-500';
    default: return 'bg-slate-400';
  }
};

const statusChipColor = (kind: MapImageryStatus['kind'], tileDownloadsEnabled: boolean): SectionChipColor => {
  if (kind !== 'disabled' && !tileDownloadsEnabled) return 'brand';
  switch (kind) {
    case 'ready': return 'confidence';
    case 'loading': return 'summary';
    case 'no-projection': return 'brand';
    case 'locked': return 'brand';
    case 'error': return 'closureWarn';
    default: return 'status';
  }
};

export const MapStatusFlyout: React.FC<MapStatusFlyoutProps> = ({
  presentation = 'flyout',
  mode3d,
  defaultTab,
  status,
  enabled,
  tileDownloadsEnabled = true,
  showDownloadOverlay = true,
  ephemeralHaloHint = false,
  position,
  onClose,
  onPointerEnter,
  onPointerLeave,
  onToggleEnabled,
  onToggleTileDownloads,
  onToggleDownloadOverlay,
  onSelectScope,
  onLoadArea,
  onStartDefineArea,
  onCancelDefineArea,
  onClearDefinedArea,
  onDownloadTiles,
  tileDownloadProgress,
  tileDownloadDisabledReason,
  selectedMapTileKey,
  onSelectMapTile,
  exportEpsg,
  exportCrsLabel,
  onSelectProjection,
  onOpenSettings,
  googleMaps,
  onUpdateGoogleMaps,
  detectedStateAbbr,
}) => {
  const [activeTab, setActiveTab] = useState<'2d' | '3d'>(() => {
    if (!mode3d) return '2d';
    if (ephemeralHaloHint) return '2d';
    return defaultTab ?? '3d';
  });

  useEffect(() => {
    if (!mode3d && activeTab === '3d') setActiveTab('2d');
  }, [mode3d, activeTab]);

  useEffect(() => {
    if (ephemeralHaloHint) setActiveTab('2d');
  }, [ephemeralHaloHint]);

  const isPanel = presentation === 'panel';

  useEffect(() => {
    if (isPanel) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (target?.closest('[data-map-flyout], [data-map-button]')) return;
      onClose?.();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isPanel, onClose]);

  if (typeof document === 'undefined') return null;

  const kind2d = status?.kind ?? 'idle';
  const total = status?.total ?? 0;
  const completed = status?.completed ?? 0;
  const availableAreaTiles = status?.availableAreaTiles ?? 0;
  const availableAreaScaleLabel = status?.availableAreaScaleLabel;

  const status3d = mode3d ? (mode3d.status ?? status) : null;
  const kind3d = status3d?.kind ?? 'idle';
  const enabled3d = mode3d?.enabled ?? enabled;
  const toggle3d = mode3d?.onToggleEnabled ?? onToggleEnabled;

  const tab: '2d' | '3d' = mode3d && activeTab === '3d' ? '3d' : '2d';
  const activeStatus = tab === '3d' ? status3d : status;
  const activeKind = tab === '3d' ? kind3d : kind2d;
  const activeEnabled = tab === '3d' ? enabled3d : enabled;
  const activeToggle = tab === '3d' ? toggle3d : onToggleEnabled;
  const activeTileDownloads = tab === '3d' ? true : tileDownloadsEnabled;
  const activeCompleted = activeStatus?.completed ?? (tab === '2d' ? completed : 0);
  const activeTotal = activeStatus?.total ?? (tab === '2d' ? total : 0);
  const has2dScopeCard = Boolean(
    (enabled && tileDownloadsEnabled && availableAreaTiles > 0 && onLoadArea)
    || onStartDefineArea
    || (onSelectScope && status?.availableScopes && status.availableScopes.length > 1),
  );

  const panel = (
    <div
      data-map-flyout={isPanel ? undefined : true}
      role="dialog"
      aria-label="Map imagery status"
      onMouseEnter={isPanel ? undefined : onPointerEnter}
      onMouseLeave={isPanel ? undefined : onPointerLeave}
      style={
        isPanel
          ? undefined
          : {
              position: 'fixed',
              top: position?.top ?? 0,
              right: position?.right ?? 0,
              zIndex: 10050,
            }
      }
      className={
        isPanel
          ? 'flex w-full flex-col bg-transparent text-slate-100 light-theme:text-gray-800'
          : 'flex max-h-[calc(100vh-5rem)] w-[364px] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-800'
      }
    >
      <div className="shrink-0 border-b border-slate-800 px-4 py-3 light-theme:border-gray-200">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
              <MapIcon className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold">Map imagery</h3>
              <p className={`flex items-center gap-1.5 text-[11px] ${statusTone(activeKind, activeTileDownloads)}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${statusDot(activeKind, activeTileDownloads)}`} />
                {statusLabel(activeKind, activeTileDownloads, tab)}
              </p>
            </div>
          </div>
          {!isPanel && (
            <button
              type="button"
              onClick={() => onClose?.()}
              aria-label="Close map status"
              className="rounded-md p-1 text-slate-500 transition-colors hover:bg-slate-800 hover:text-white light-theme:hover:bg-gray-100 light-theme:hover:text-gray-900"
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          )}
        </div>

        {mode3d && (
          <div
            role="tablist"
            aria-label="Map view mode"
            className="mt-2.5 grid grid-cols-2 gap-1 rounded-lg border border-white/[0.08] bg-slate-950/80 p-1 light-theme:border-gray-200 light-theme:bg-gray-100"
          >
            <button
              type="button"
              role="tab"
              data-testid="flyout-tab-2d"
              aria-selected={tab === '2d'}
              onClick={() => setActiveTab('2d')}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                tab === '2d'
                  ? 'border border-cyan-400/40 bg-cyan-500/15 text-cyan-100 shadow-sm light-theme:border-cyan-600/40 light-theme:bg-white light-theme:text-cyan-900'
                  : 'border border-transparent text-slate-400 hover:text-slate-200 light-theme:text-gray-600 light-theme:hover:text-gray-900'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusDot(kind2d, tileDownloadsEnabled)}`} />
              <span>2D Canvas</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="flyout-tab-3d"
              aria-selected={tab === '3d'}
              onClick={() => setActiveTab('3d')}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                tab === '3d'
                  ? 'border border-violet-400/40 bg-violet-500/15 text-violet-100 shadow-sm light-theme:border-violet-600/40 light-theme:bg-white light-theme:text-violet-900'
                  : 'border border-transparent text-slate-400 hover:text-slate-200 light-theme:text-gray-600 light-theme:hover:text-gray-900'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusDot(kind3d, true)}`} />
              <span>3D Terrain</span>
            </button>
          </div>
        )}
      </div>

      <div
        className={
          isPanel
            ? 'space-y-2.5 px-3.5 py-3 text-xs'
            : 'min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3 text-xs'
        }
      >
        {/* Ephemeral quick action shown when 2D downloads are running & halos are on */}
        {tab === '2d' && onToggleDownloadOverlay && showDownloadOverlay && (kind2d === 'loading' || ephemeralHaloHint) && (
          <div
            data-testid="flyout-ephemeral-halo-banner"
            className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-all ${
              ephemeralHaloHint
                ? 'border-cyan-400/60 bg-cyan-500/15 ring-1 ring-cyan-400/40'
                : 'border-cyan-500/30 bg-cyan-500/10'
            }`}
          >
            <span className="text-[11px] leading-snug text-cyan-100 light-theme:text-cyan-900">
              Progress halos are visible on canvas (downloads continue if hidden)
            </span>
            <button
              type="button"
              data-testid="flyout-quick-hide-halos-btn"
              onClick={() => onToggleDownloadOverlay(false)}
              className="shrink-0 rounded-md border border-cyan-300/50 bg-slate-950/80 px-2.5 py-1 text-[10.5px] font-bold text-cyan-200 transition-colors hover:border-cyan-200 hover:bg-cyan-400/20 hover:text-white"
            >
              Turn off map progress halos
            </button>
          </div>
        )}

        {/* Shared Status / Progress / Projection Card */}
        <ChipCard
          color={statusChipColor(activeKind, activeTileDownloads)}
          title={tab === '3d' ? '3D Terrain Status' : '2D Map Status'}
        >
          {activeKind === 'no-projection' ? (
            <div className="space-y-2">
              <div className="flex items-start gap-2">
                <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-300" />
                <div>
                  <p className="font-semibold text-amber-200">Projection required</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-amber-100/80">
                    {activeStatus?.message || 'Map imagery needs a project coordinate system (EPSG).'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onSelectProjection}
                className="w-full rounded-md bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300"
              >
                Select projection
              </button>
            </div>
          ) : activeKind === 'loading' ? (
            <MapTileProgress
              compact
              label={activeStatus?.message || (tab === '3d' ? 'Loading 3D map imagery…' : 'Loading map imagery…')}
              completed={activeCompleted}
              total={activeTotal}
            />
          ) : activeKind === 'locked' ? (
            <div data-testid="map-imagery-locked" className="space-y-2">
              <div className="flex items-start gap-2">
                <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-300" />
                <div>
                  <p className="font-semibold text-amber-200 light-theme:text-amber-800">Map imagery is a Business CAD perk</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-amber-100/80 light-theme:text-amber-900/80">
                    {activeStatus?.message || MAP_IMAGERY_LOCKED_MESSAGE}
                  </p>
                </div>
              </div>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="w-full rounded-md bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300"
                >
                  Add my own Google key
                </button>
              )}
            </div>
          ) : activeKind === 'error' ? (
            <div>
              <p className="font-semibold text-rose-200 light-theme:text-rose-700">Map service is catching up</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400 light-theme:text-gray-600">
                {(activeStatus?.message ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() ||
                  'Tiles are taking a moment upstream and will finish as the view updates.'}
              </p>
            </div>
          ) : activeKind === 'ready' ? (
            <div>
              <p className="font-semibold text-emerald-200 light-theme:text-emerald-800">
                {tab === '3d' ? 'Imagery is draped on the 3D terrain' : 'Aerial imagery is on the canvas'}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-emerald-100/75 light-theme:text-emerald-700">
                <span>{mapTypeLabel(activeStatus?.mapType ?? (tab === '3d' ? mode3d?.mapType : undefined))}</span>
                <span className="opacity-50">·</span>
                <span>{sourceLabel(activeStatus?.source)}</span>
                {activeStatus?.tileCount ? (
                  <>
                    <span className="opacity-50">·</span>
                    <span>{activeStatus.tileCount} tile{activeStatus.tileCount === 1 ? '' : 's'}</span>
                  </>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="text-[11px] leading-relaxed text-slate-400 light-theme:text-gray-600">
              {!activeStatus
                ? 'Waiting for the view to report its map status…'
                : activeKind === 'disabled'
                  ? 'Map imagery is off. Use the button below to turn it on.'
                  : 'Map imagery is on. Pan or zoom to load tiles for the current view.'}
            </p>
          )}
        </ChipCard>

        {tab === '3d' && mode3d && (
          <>
            <ChipCard color="labels" title="Terrain Imagery">
              <label className="block text-[10px] text-slate-400 light-theme:text-gray-600">
                <span className="mb-1 block text-[11px] font-semibold text-slate-200 light-theme:text-gray-800">
                  Imagery source
                </span>
                <select
                  data-testid="raw-replay-map-type"
                  value={mode3d.mapType}
                  onChange={event => {
                    const val = event.target.value;
                    if (val.startsWith('state:')) {
                      const abbr = val.slice('state:'.length);
                      const def = getDefaultImageryForState(abbr);
                      onUpdateGoogleMaps?.({
                        mapType: abbr === 'PA' ? 'pasda' : 'state-imagery',
                        stateImagerySourceId: def.id,
                        stateAbbr: abbr,
                      });
                      mode3d.onMapTypeChange(abbr === 'PA' ? 'pasda' : 'state-imagery');
                      return;
                    }
                    mode3d.onMapTypeChange(val as Basemap3DType);
                  }}
                  aria-label="3D map imagery source"
                  className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-100 outline-none transition-colors focus:border-cyan-500 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
                >
                  {MAP_3D_TYPE_OPTIONS.map(option => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                  <optgroup label="State GIS Clearinghouses (All 50 States + DC)">
                    {STATE_GIS_DIRECTORY.map(portal => (
                      <option key={portal.abbr} value={`state:${portal.abbr}`}>
                        {portal.abbr} — {portal.shortName} ({portal.state})
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>

              <label className="block text-[10px] text-slate-400 light-theme:text-gray-600">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-200 light-theme:text-gray-800">Map opacity</span>
                  <span className="font-mono text-slate-200 light-theme:text-gray-800">{Math.round(mode3d.opacity * 100)}%</span>
                </span>
                <input
                  data-testid="raw-replay-map-opacity"
                  type="range"
                  min={0.15}
                  max={1}
                  step={0.05}
                  value={mode3d.opacity}
                  onChange={event => mode3d.onOpacityChange(Number(event.target.value))}
                  className="mt-1.5 h-1 w-full cursor-pointer accent-teal-300"
                  aria-label="3D map opacity"
                />
              </label>
            </ChipCard>

            {mode3d.extraContent}
          </>
        )}

        {tab === '2d' && (
          <>
            {onUpdateGoogleMaps && (
              <ChipCard color="labels" title="Map Provider & Clearinghouse">
                <MapBasemapProviderSelect
                  variant="compact"
                  testId="flyout-basemap-provider-select"
                  googleMaps={googleMaps}
                  detectedStateAbbr={detectedStateAbbr}
                  onChange={patch => onUpdateGoogleMaps(patch)}
                />
              </ChipCard>
            )}

            {has2dScopeCard && (
              <ChipCard color="area" title="Download Scope & Area">
                {/* Bandwidth guard / Load area confirmation */}
                {enabled && tileDownloadsEnabled && availableAreaTiles > 0 && onLoadArea && (
                  <div
                    data-testid="flyout-load-area-card"
                    className="flex items-center justify-between gap-2.5 rounded-lg border border-cyan-500/30 bg-cyan-950/35 p-2 light-theme:border-cyan-300 light-theme:bg-cyan-50"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-cyan-100 light-theme:text-cyan-900">
                        Surrounding area held back
                      </p>
                      <p className="mt-0.5 text-[10px] leading-snug text-cyan-200/75 light-theme:text-cyan-800">
                        {availableAreaTiles} {availableAreaTiles === 1 ? 'tile' : 'tiles'} outside bubble
                        {availableAreaScaleLabel ? ` (${availableAreaScaleLabel})` : ''}.
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="flyout-load-area-btn"
                      onClick={onLoadArea}
                      className="shrink-0 rounded-md bg-cyan-500 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 transition-colors hover:bg-cyan-400"
                    >
                      Load area
                    </button>
                  </div>
                )}

                {/* Independent 2-point Define Area box ceiling */}
                {onStartDefineArea && (
                  <div data-testid="flyout-define-area-card" className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-slate-200 light-theme:text-gray-800">
                          Area limit
                        </span>
                        {status?.definedAreaLabel && (
                          <span
                            data-testid="flyout-defined-area-badge"
                            className="rounded border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-200 light-theme:border-emerald-500 light-theme:bg-emerald-100 light-theme:text-emerald-900"
                          >
                            {status.definedAreaLabel}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] leading-snug text-slate-400 light-theme:text-gray-500">
                        {status?.isDefiningArea
                          ? status.defineAreaStep === 'opposite-corner'
                            ? 'First corner picked — click the opposite corner on canvas.'
                            : 'Click the first corner on canvas, then the opposite corner.'
                          : status?.definedAreaLabel
                            ? 'Locked to your 2-point box across all zoom levels.'
                            : 'Pick two opposite corners to cap downloads at every zoom level.'}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {status?.isDefiningArea ? (
                        <button
                          type="button"
                          data-testid="flyout-cancel-define-area-btn"
                          onClick={() => onCancelDefineArea?.()}
                          className="rounded-md border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[10.5px] font-bold text-amber-200 transition-colors hover:bg-amber-500/25 light-theme:border-amber-500 light-theme:bg-amber-100 light-theme:text-amber-900"
                        >
                          Cancel
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            data-testid="flyout-define-area-btn"
                            onClick={() => {
                              onStartDefineArea();
                              // A docked panel stays open while the two-point
                              // picker runs; only the flyout must clear the canvas.
                              if (!isPanel) onClose?.();
                            }}
                            className="rounded-md border border-pink-400/45 bg-pink-500/15 px-2.5 py-1 text-[10.5px] font-bold text-pink-200 transition-colors hover:border-pink-300 hover:bg-pink-500/25 hover:text-white light-theme:border-pink-600 light-theme:bg-pink-100 light-theme:text-pink-900"
                          >
                            {status?.definedAreaLabel ? 'Redefine' : 'Define area'}
                          </button>
                          {status?.definedAreaLabel && onClearDefinedArea && (
                            <button
                              type="button"
                              data-testid="flyout-clear-defined-area-btn"
                              onClick={onClearDefinedArea}
                              title="Remove defined area limit"
                              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[10.5px] font-semibold text-slate-300 transition-colors hover:border-rose-400/50 hover:text-rose-200 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-700"
                            >
                              Clear
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Auto-download bubble scope selector */}
                {onSelectScope && status?.availableScopes && status.availableScopes.length > 1 && (
                  <div
                    data-testid="flyout-tile-scope-picker"
                    className={onStartDefineArea ? 'border-t border-white/[0.06] pt-2 light-theme:border-gray-200' : ''}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-semibold text-slate-300 light-theme:text-gray-700">
                        Auto-download bubble
                      </span>
                      <span className="text-[10px] text-pink-300/80 light-theme:text-pink-700">
                        Tight scope
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {status.availableScopes.map(opt => {
                        const isActive = (status.activeScope ?? 'points') === opt.kind;
                        return (
                          <button
                            key={opt.kind}
                            type="button"
                            onClick={() => onSelectScope(opt.kind)}
                            title={opt.detail || opt.label}
                            className={`rounded-md border px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                              isActive
                                ? 'border-pink-400/60 bg-pink-500/20 text-pink-100 light-theme:border-pink-600 light-theme:bg-pink-100 light-theme:text-pink-900'
                                : 'border-slate-700/80 bg-slate-900 text-slate-300 hover:border-pink-400/40 hover:text-white light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-700'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </ChipCard>
            )}

            {isPanel && onDownloadTiles && (
              <MapDownloadedTilesPanel
                onDownloadArea={onDownloadTiles}
                downloadProgress={tileDownloadProgress}
                downloadDisabledReason={tileDownloadDisabledReason}
                selectedTileKey={selectedMapTileKey}
                onSelectTile={onSelectMapTile}
                exportEpsg={exportEpsg}
                exportCrsLabel={exportCrsLabel}
              />
            )}

            {(onToggleTileDownloads || onToggleDownloadOverlay) && (
              <ChipCard color="table" title="Tile Fetching & Overlays">
                {onToggleTileDownloads && (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="block text-[11px] font-semibold text-slate-200 light-theme:text-gray-800">
                        Tile downloads
                      </span>
                      <span className="block text-[10px] text-slate-400 light-theme:text-gray-500">
                        Fetch new tiles on pan/zoom (drawn tiles stay visible)
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="map-tile-download-toggle"
                      aria-pressed={tileDownloadsEnabled}
                      onClick={() => onToggleTileDownloads(!tileDownloadsEnabled)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
                        tileDownloadsEnabled
                          ? 'border-blue-400/45 bg-blue-500/15 text-blue-100 hover:bg-blue-500/25 light-theme:border-blue-600 light-theme:bg-blue-100 light-theme:text-blue-900'
                          : 'border-amber-400/55 bg-amber-500/15 text-amber-200 hover:bg-emerald-500/20 light-theme:border-amber-500 light-theme:bg-amber-100 light-theme:text-amber-900'
                      }`}
                    >
                      <DownloadIcon className="h-3 w-3" />
                      <span>{tileDownloadsEnabled ? 'Tiles on' : 'Tiles off'}</span>
                    </button>
                  </div>
                )}

                {onToggleDownloadOverlay && (
                  <label
                    data-testid="flyout-download-overlay-toggle"
                    className={`flex cursor-pointer items-center justify-between gap-3 ${
                      onToggleTileDownloads ? 'border-t border-white/[0.06] pt-2 light-theme:border-gray-200' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="block text-[11px] font-semibold text-slate-200 light-theme:text-gray-800">
                        Map progress halos
                      </span>
                      <span className="block text-[10px] text-slate-400 light-theme:text-gray-500">
                        Show per-tile % halos on canvas (does not stop downloads)
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={showDownloadOverlay}
                      onChange={e => onToggleDownloadOverlay(e.target.checked)}
                      aria-label="Show download percentage overlay on canvas"
                      className="h-4 w-4 shrink-0 rounded border-slate-600 bg-slate-800 accent-blue-400"
                    />
                  </label>
                )}
              </ChipCard>
            )}

          </>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-800 px-4 py-3 light-theme:border-gray-200">
        <button
          type="button"
          data-testid={tab === '3d' ? 'raw-replay-map-toggle' : 'map-enable-toggle'}
          aria-pressed={activeEnabled}
          onClick={() => activeToggle(!activeEnabled)}
          className={`rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
            activeEnabled
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20 hover:text-white light-theme:border-rose-400 light-theme:text-rose-700'
              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 hover:text-white light-theme:border-emerald-600 light-theme:text-emerald-800'
          }`}
        >
          {activeEnabled ? 'Turn map off' : 'Turn map on'}
        </button>
        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-md border border-cyan-500/30 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-300 transition-colors hover:bg-cyan-500/10 light-theme:border-cyan-600/30 light-theme:text-cyan-700"
          >
            {isPanel ? 'Open app settings' : 'Map settings'}
          </button>
        )}
      </div>
    </div>
  );

  return isPanel ? panel : createPortal(panel, document.body);
};
