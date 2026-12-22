import type { MapImageryStatus } from '../../utils/mapImageryStatus';
import type { Basemap3DType } from './useRawReplayController';

export interface RawReplayMapProgress {
  label: string;
  completed: number;
  total: number;
}

/**
 * The header Map button is the single surface for map state. Raw Replay owns
 * its own 3D loader, so translate that local status into the same lightweight
 * shape the 2D canvas reports instead of keeping a second floating readout.
 */
export const resolveRawReplayMapStatus = (params: {
  showBasemap: boolean;
  basemapType: Basemap3DType;
  status: string | null;
  progress: RawReplayMapProgress | null;
}): MapImageryStatus => {
  const { showBasemap, basemapType, status, progress } = params;
  const text = status ?? '';
  const lower = text.toLowerCase();
  const tileMatch = text.match(/·\s*(\d+)\s+tiles?\s+(?:draped|loaded)/i);

  const kind: MapImageryStatus['kind'] = !showBasemap
    ? 'disabled'
    : progress
      ? 'loading'
      : lower.includes('unavailable') || lower.includes('failed')
        ? 'error'
        : lower.includes('epsg')
          ? 'no-projection'
          : lower.includes('draped') || lower.includes('loaded')
            ? 'ready'
            : lower.includes('loading')
              ? 'loading'
              : 'idle';

  return {
    kind,
    message: !showBasemap
      ? '3D background map is off.'
      : text || '3D map imagery is on. Waiting for the current view.',
    completed: progress?.completed,
    total: progress?.total,
    mapType: basemapType,
    source: kind === 'ready' ? text.split(' · ')[0] : undefined,
    tileCount: tileMatch ? Number(tileMatch[1]) : undefined,
  };
};
