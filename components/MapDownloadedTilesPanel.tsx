import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DownloadIcon, TrashIcon } from './icons';
import { ChipCard } from './common/SectionChip';
import { MapTileProgress } from './MapTileProgress';
import { clearStaticMapsCache } from '../services/staticMapsService';
import {
  clearMapCache,
  deleteCachedMapTile,
  formatTileBytes,
  listCachedMapTiles,
  subscribeMapCache,
  type CachedMapTile,
  type CachedMapTileSummary,
} from '../utils/mapTileCache';
import {
  saveGeoreferencedMosaic,
  saveGeoreferencedTileArchive,
  type MapTileExportFormat,
} from '../utils/mapTileExport';
import { resolveExportCrs } from '../utils/mapTileWarp';

export interface MapTileAreaDownloadProgress {
  completed: number;
  total: number;
  label?: string;
}

export interface MapDownloadedTilesPanelProps {
  /** Cache every tile covering the project area for offline use. */
  onDownloadArea?: () => void;
  /** Live progress while the area download runs. */
  downloadProgress?: MapTileAreaDownloadProgress | null;
  /** Explains why the download action is unavailable (for example no projection). */
  downloadDisabledReason?: string | null;
  /** Key of the tile currently highlighted on the canvas. */
  selectedTileKey?: string | null;
  /** Select a tile to highlight it on the canvas; null clears the highlight. */
  onSelectTile?: (tile: CachedMapTile | null) => void;
  /** Project EPSG that exports are warped into (null exports in the tile CRS). */
  exportEpsg?: number | null;
  /** Human label for the export CRS, e.g. "PA South · EPSG:2272". */
  exportCrsLabel?: string | null;
}

const EMPTY_SUMMARY: CachedMapTileSummary = { tiles: [], total: 0, totalBytes: 0 };

const tileAgeLabel = (at: number, now = Date.now()): string => {
  const minutes = Math.floor(Math.max(0, now - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

/**
 * Downloaded tiles for the docked Map panel.
 *
 * The same IndexedDB cache that the canvas reads from is listed here, so users
 * can see what imagery is actually held on the device, save an individual tile
 * to disk, drop one, or cache the whole project area in one action.
 */
export const MapDownloadedTilesPanel: React.FC<MapDownloadedTilesPanelProps> = ({
  onDownloadArea,
  downloadProgress = null,
  downloadDisabledReason = null,
  selectedTileKey = null,
  onSelectTile,
  exportEpsg = null,
  exportCrsLabel = null,
}) => {
  const [summary, setSummary] = useState<CachedMapTileSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);
  const [exportFormat, setExportFormat] = useState<MapTileExportFormat>('jpeg');
  const [mosaicProgress, setMosaicProgress] = useState<{ completed: number; total: number } | null>(null);
  const refreshTimer = useRef<number | null>(null);
  const exportTarget = useMemo(() => resolveExportCrs(exportEpsg), [exportEpsg]);

  // A bulk download notifies once per tile; debounce so the inventory is read
  // from IndexedDB after the burst instead of for every write.
  const refresh = useCallback(() => {
    if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(() => {
      refreshTimer.current = null;
      void listCachedMapTiles()
        .then(next => setSummary(next))
        .catch(() => setSummary(EMPTY_SUMMARY))
        .finally(() => setLoading(false));
    }, 180);
  }, []);

  useEffect(() => {
    refresh();
    const unsubscribe = subscribeMapCache(refresh);
    return () => {
      unsubscribe();
      if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current);
    };
  }, [refresh]);

  const handleDelete = useCallback((key: string) => {
    void deleteCachedMapTile(key).then(() => {
      // Drop the decoded copy too, otherwise the next view serves it from the
      // static-map memory cache while the tile browser says it is gone.
      clearStaticMapsCache();
      refresh();
    }, refresh);
  }, [refresh]);

  const handleClear = useCallback(() => {
    setClearing(true);
    void clearMapCache().finally(() => {
      clearStaticMapsCache();
      setClearing(false);
      refresh();
    });
  }, [refresh]);

  const handleExportMosaic = useCallback(async () => {
    if (mosaicProgress) return;
    setMosaicProgress({ completed: 0, total: 0 });
    try {
      const all = await listCachedMapTiles(300).catch(() => EMPTY_SUMMARY);
      if (all.tiles.length === 0) return;
      setMosaicProgress({ completed: 0, total: all.tiles.length });
      await saveGeoreferencedMosaic(all.tiles, exportTarget, (completed, total) => {
        setMosaicProgress({ completed, total });
      });
    } finally {
      setMosaicProgress(null);
    }
  }, [mosaicProgress, exportTarget]);

  const busy = Boolean(downloadProgress) || Boolean(mosaicProgress);
  const canDownload = Boolean(onDownloadArea) && !busy && !downloadDisabledReason;
  const tileWord = summary.total === 1 ? 'tile' : 'tiles';

  return (
    <ChipCard
      color="preview"
      title="Downloaded tiles"
      aside={(
        <span
          data-testid="map-tile-cache-summary"
          className="font-mono text-[9px] uppercase tracking-[0.08em] text-slate-500 light-theme:text-gray-500"
        >
          {loading ? 'reading cache' : `${summary.total} ${tileWord} · ${formatTileBytes(summary.totalBytes)}`}
        </span>
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[10px] leading-snug text-slate-400 light-theme:text-gray-500">
          {downloadDisabledReason
            ?? 'Imagery cached on this device. Click a tile to highlight it on the canvas; exports are georeferenced, and Mosaic stitches the cache into one GeoTIFF.'}
        </p>
        {onDownloadArea && (
          <button
            type="button"
            data-testid="map-download-area-tiles"
            onClick={onDownloadArea}
            disabled={!canDownload}
            title={downloadDisabledReason ?? 'Download every map tile covering the project area'}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-cyan-400/45 bg-cyan-500/15 px-2 py-1 text-[10.5px] font-bold text-cyan-100 transition-colors hover:border-cyan-300 hover:bg-cyan-500/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 light-theme:border-cyan-600 light-theme:bg-cyan-100 light-theme:text-cyan-900"
          >
            <DownloadIcon className={`h-3 w-3 ${busy ? 'animate-pulse' : ''}`} />
            <span>{busy ? 'Downloading' : 'Download area'}</span>
          </button>
        )}
      </div>

      <p
        data-testid="map-tile-export-crs"
        className={`text-[10px] leading-snug ${
          exportTarget
            ? 'text-slate-500 light-theme:text-gray-500'
            : 'text-amber-300 light-theme:text-amber-700'
        }`}
      >
        {exportTarget
          ? `Exports are warped into ${exportCrsLabel ?? (exportTarget.epsg != null ? `EPSG:${exportTarget.epsg}` : 'the project CRS')} — world files and GeoTIFFs use drawing coordinates.`
          : 'Set a project projection so exports use drawing coordinates instead of Web Mercator.'}
      </p>

      {downloadProgress && (
        <MapTileProgress
          compact
          label={downloadProgress.label ?? 'Downloading map tiles'}
          completed={downloadProgress.completed}
          total={downloadProgress.total}
        />
      )}

      {mosaicProgress && (
        <MapTileProgress
          compact
          label="Building georeferenced mosaic"
          completed={mosaicProgress.completed}
          total={mosaicProgress.total}
        />
      )}

      {summary.tiles.length === 0 ? (
        <p
          data-testid="map-tile-cache-empty"
          className="rounded-md border border-dashed border-white/10 px-2 py-3 text-center text-[10px] text-slate-500 light-theme:border-gray-300 light-theme:text-gray-500"
        >
          {loading ? 'Reading the tile cache…' : 'No tiles downloaded yet.'}
        </p>
      ) : (
        <ul
          data-testid="map-tile-cache-grid"
          className="grid max-h-44 grid-cols-4 gap-1.5 overflow-y-auto pr-0.5"
        >
          {summary.tiles.map(tile => {
            const selected = Boolean(selectedTileKey && selectedTileKey === tile.key);
            const georeferenced = Boolean(tile.bbox && tile.epsg != null);
            const selectable = Boolean(onSelectTile && georeferenced);
            return (
              <li
                key={tile.key}
                data-testid="map-tile-cache-item"
                data-selected={selected ? 'true' : undefined}
                className={`group relative overflow-hidden rounded-md border bg-slate-950 light-theme:bg-gray-100 ${
                  selected
                    ? 'border-emerald-400/80 ring-1 ring-emerald-400/70'
                    : 'border-white/10 light-theme:border-gray-300'
                }`}
              >
                {selectable ? (
                  <button
                    type="button"
                    onClick={() => onSelectTile!(selected ? null : tile)}
                    aria-pressed={selected}
                    aria-label={`Highlight ${tile.provider} map tile on the canvas`}
                    title={selected ? 'Clear the canvas highlight' : 'Highlight this tile on the canvas'}
                    className="block w-full cursor-pointer"
                  >
                    <img
                      src={tile.previewUrl}
                      alt={`${tile.provider} map tile`}
                      loading="lazy"
                      className="h-14 w-full object-cover"
                    />
                  </button>
                ) : (
                  <img
                    src={tile.previewUrl}
                    alt={`${tile.provider} map tile`}
                    loading="lazy"
                    className="h-14 w-full object-cover"
                  />
                )}
                {selected && (
                  <span className="pointer-events-none absolute left-1 top-1 rounded bg-emerald-400 px-1 py-px font-mono text-[7px] font-bold uppercase tracking-[0.08em] text-emerald-950">
                    On map
                  </span>
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/90 to-black/10 px-1 pb-0.5 pt-2 font-mono text-[7.5px] font-semibold uppercase tracking-[0.06em] text-slate-200">
                  <span className="truncate">{tile.provider}</span>
                  <span className="shrink-0 tabular-nums text-slate-400">{formatTileBytes(tile.bytes)}</span>
                </div>
                <div className="absolute inset-x-0 top-0 flex justify-end gap-0.5 p-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => { void saveGeoreferencedTileArchive(tile, exportFormat, exportTarget); }}
                    disabled={!georeferenced}
                    aria-label={`Save georeferenced ${tile.provider} map tile`}
                    title={georeferenced
                      ? `Save georeferenced ${
                        exportFormat === 'geotiff'
                          ? 'GeoTIFF (.tif)'
                          : exportFormat === 'png'
                            ? 'PNG + world file (.zip)'
                            : 'JPEG + world file (.zip)'
                      } (${tileAgeLabel(tile.at)})`
                      : 'This tile has no recorded georeferencing'}
                    className="rounded bg-black/70 p-0.5 text-cyan-200 transition-colors hover:bg-cyan-400 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <DownloadIcon className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(tile.key)}
                    aria-label={`Remove ${tile.provider} map tile from cache`}
                    title="Remove this tile from the cache"
                    className="rounded bg-black/70 p-0.5 text-rose-200 transition-colors hover:bg-rose-500 hover:text-white"
                  >
                    <TrashIcon className="h-2.5 w-2.5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-1.5 light-theme:border-gray-200">
        <label className="flex min-w-0 items-center gap-1.5 text-[10px] font-semibold text-slate-400 light-theme:text-gray-600">
          <span className="uppercase tracking-[0.08em]">Export</span>
          <select
            data-testid="map-tile-export-format"
            aria-label="Tile export format"
            value={exportFormat}
            onChange={event => setExportFormat(event.target.value as MapTileExportFormat)}
            className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-100 outline-none transition-colors focus:border-cyan-500 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
          >
            <option value="jpeg">JPG + world file</option>
            <option value="png">PNG + world file</option>
            <option value="geotiff">GeoTIFF</option>
          </select>
        </label>
        <button
          type="button"
          data-testid="map-tile-mosaic-export"
          onClick={() => { void handleExportMosaic(); }}
          disabled={summary.total === 0 || Boolean(mosaicProgress)}
          title="Stitch the cached tiles into one georeferenced GeoTIFF"
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-400/45 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 transition-colors hover:border-emerald-300 hover:bg-emerald-500/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 light-theme:border-emerald-600 light-theme:text-emerald-800"
        >
          <DownloadIcon className={`h-2.5 w-2.5 ${mosaicProgress ? 'animate-pulse' : ''}`} />
          <span>{mosaicProgress ? 'Building' : 'Save mosaic'}</span>
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-1.5 light-theme:border-gray-200">
        <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-slate-500">
          {loading
            ? 'reading cache'
            : summary.total > summary.tiles.length
              ? `Newest ${summary.tiles.length} of ${summary.total}`
              : `${summary.total} ${tileWord} ready offline`}
        </span>
        <button
          type="button"
          data-testid="map-tile-cache-clear"
          onClick={handleClear}
          disabled={clearing || summary.total === 0}
          title="Delete every downloaded map tile"
          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300 transition-colors hover:border-rose-400/50 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-40 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-700"
        >
          <TrashIcon className="h-2.5 w-2.5" />
          <span>{clearing ? 'Clearing' : 'Clear'}</span>
        </button>
      </div>
    </ChipCard>
  );
};

export default MapDownloadedTilesPanel;
