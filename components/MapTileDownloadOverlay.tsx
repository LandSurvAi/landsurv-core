import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { displayedTileFraction, type TileLoadProgress } from '../utils/mapTileCache';

export type MapTileLoadStatus = TileLoadProgress['status'];
export type MapTileLoadState = TileLoadProgress;

interface MapTileDownloadOverlayProps {
  active: boolean;
  tilesRef: React.RefObject<Map<string, MapTileLoadState>>;
  project: (easting: number, northing: number) => { x: number; y: number };
  /** NAIP tiles can be paused and resumed individually. */
  interactive?: boolean;
  onStopTile?: (key: string) => void;
  onResumeTile?: (key: string) => void;
  /** Cached tile selected in the Map panel; outlined even when no download runs. */
  highlight?: { bbox: [number, number, number, number]; label?: string } | null;
  className?: string;
}

interface TileBadge {
  key: string;
  x: number;
  y: number;
  status: MapTileLoadStatus;
  percent: number;
}

interface BadgeSnapshot {
  key: string;
  status: MapTileLoadStatus;
  percent: number;
}

const BADGE_SIGNATURE_SEPARATOR = '\u0001';
const BADGE_BASE_CLASS =
  'absolute z-10 -translate-x-1/2 -translate-y-1/2 select-none whitespace-nowrap rounded-[5px] border px-2 py-[3px] text-center font-mono text-[10px] font-semibold leading-none tabular-nums shadow-[0_4px_14px_rgba(0,0,0,0.55)] backdrop-blur-sm transition-colors';
const BADGE_VIEWPORT_MARGIN_X = 26;
const BADGE_VIEWPORT_MARGIN_Y = 14;

/**
 * A tile can still be visible while its centroid has panned off screen. Keep
 * the badge fully inside the viewport so it slides to the nearest edge instead
 * of vanishing with the off-screen point.
 */
export function clampTileBadgePosition(
  x: number,
  y: number,
  width: number,
  height: number,
): { x: number; y: number } {
  const marginX = Math.min(BADGE_VIEWPORT_MARGIN_X, width / 2);
  const marginY = Math.min(BADGE_VIEWPORT_MARGIN_Y, height / 2);
  return {
    x: Math.min(width - marginX, Math.max(marginX, x)),
    y: Math.min(height - marginY, Math.max(marginY, y)),
  };
}

function tilePolygonPath(
  corners: Array<{ x: number; y: number }>,
): Path2D {
  const path = new Path2D();
  path.moveTo(corners[0].x, corners[0].y);
  for (let i = 1; i < corners.length; i++) path.lineTo(corners[i].x, corners[i].y);
  path.closePath();
  return path;
}

interface OverlayCanvasFrame {
  ctx: CanvasRenderingContext2D;
  cssWidth: number;
  cssHeight: number;
}

function prepareOverlayCanvas(canvas: HTMLCanvasElement): OverlayCanvasFrame | null {
  const cssWidth = Math.max(1, Math.round(canvas.clientWidth || canvas.parentElement?.clientWidth || 1));
  const cssHeight = Math.max(1, Math.round(canvas.clientHeight || canvas.parentElement?.clientHeight || 1));
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const backingWidth = Math.max(1, Math.round(cssWidth * dpr));
  const backingHeight = Math.max(1, Math.round(cssHeight * dpr));
  if (canvas.width !== backingWidth) canvas.width = backingWidth;
  if (canvas.height !== backingHeight) canvas.height = backingHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, cssWidth, cssHeight };
}

function clearOverlayCanvas(canvas: HTMLCanvasElement): void {
  const frame = prepareOverlayCanvas(canvas);
  if (!frame) return;
  frame.ctx.clearRect(0, 0, frame.cssWidth, frame.cssHeight);
}

/**
 * Outline the tile selected in the Map panel. Drawn on top of the download
 * halos (or alone when downloads are idle) so the chip and the canvas always
 * agree on which tile is selected.
 */
function drawTileHighlight(
  canvas: HTMLCanvasElement,
  highlight: { bbox: [number, number, number, number]; label?: string },
  project: (easting: number, northing: number) => { x: number; y: number },
  now: number,
): void {
  const frame = prepareOverlayCanvas(canvas);
  if (!frame) return;
  const { ctx, cssWidth, cssHeight } = frame;
  const [minE, minN, maxE, maxN] = highlight.bbox;
  if (!(maxE > minE) || !(maxN > minN)) return;

  const corners = [
    project(minE, maxN),
    project(maxE, maxN),
    project(maxE, minN),
    project(minE, minN),
  ];
  if (corners.some(c => !Number.isFinite(c.x) || !Number.isFinite(c.y))) return;

  const xs = corners.map(c => c.x);
  const ys = corners.map(c => c.y);
  const path = tilePolygonPath(corners);
  const pulse = 0.55 + 0.45 * Math.sin(now / 320);

  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = `rgba(52, 211, 153, ${0.07 + 0.06 * pulse})`;
  ctx.fillRect(0, 0, cssWidth, cssHeight);
  ctx.restore();

  ctx.save();
  ctx.shadowColor = 'rgba(52, 211, 153, 0.9)';
  ctx.shadowBlur = 18;
  ctx.strokeStyle = `rgba(110, 231, 183, ${0.6 + 0.35 * pulse})`;
  ctx.lineWidth = 2.5;
  ctx.stroke(path);
  ctx.restore();

  // Marching-ants inner edge so the selection reads as deliberate, not a halo.
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([8, 6]);
  ctx.lineDashOffset = -((now / 40) % 14);
  ctx.stroke(path);
  ctx.restore();

  const label = highlight.label ?? 'Selected tile';
  ctx.save();
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  const textWidth = ctx.measureText(label).width;
  const padX = 6;
  const boxHeight = 18;
  const boxX = Math.min(Math.max(4, Math.min(...xs)), Math.max(4, cssWidth - textWidth - padX * 2 - 4));
  const boxY = Math.min(Math.max(4, Math.min(...ys) - boxHeight - 4), Math.max(4, cssHeight - boxHeight - 4));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(boxX, boxY, textWidth + padX * 2, boxHeight, 5);
  else ctx.rect(boxX, boxY, textWidth + padX * 2, boxHeight);
  ctx.fillStyle = 'rgba(6, 20, 16, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.7)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#a7f3d0';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, boxX + padX, boxY + boxHeight / 2);
  ctx.restore();
}

function drawTiles(
  canvas: HTMLCanvasElement,
  tiles: Map<string, MapTileLoadState> | undefined,
  project: (easting: number, northing: number) => { x: number; y: number },
  now: number,
): TileBadge[] {
  const frame = prepareOverlayCanvas(canvas);
  if (!frame) return [];
  const { ctx, cssWidth, cssHeight } = frame;
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  if (!tiles || tiles.size === 0) return [];

  const badges: TileBadge[] = [];
  const pulse = 0.5 + 0.5 * Math.sin(now / 420);
  const nowMs = Date.now();

  for (const [key, tile] of tiles) {
    if (tile.status === 'ready') continue;
    const [minE, minN, maxE, maxN] = tile.bbox;
    if (!(maxE > minE) || !(maxN > minN)) continue;

    const corners = [
      project(minE, maxN),
      project(maxE, maxN),
      project(maxE, minN),
      project(minE, minN),
    ];
    if (corners.some(c => !Number.isFinite(c.x) || !Number.isFinite(c.y))) continue;
    const xs = corners.map(c => c.x);
    const ys = corners.map(c => c.y);
    if (Math.max(...xs) < -24 || Math.min(...xs) > cssWidth + 24) continue;
    if (Math.max(...ys) < -24 || Math.min(...ys) > cssHeight + 24) continue;

    const isError = tile.status === 'error';
    const isPaused = tile.status === 'paused';
    const fraction = displayedTileFraction(tile, nowMs);
    const percent = Math.max(0, Math.min(99, Math.round(fraction * 100)));

    const path = tilePolygonPath(corners);

    // Soft body tint + progress fill, kept inside the tile quad.
    ctx.save();
    ctx.clip(path);
    ctx.fillStyle = isError
      ? 'rgba(244, 63, 94, 0.08)'
      : isPaused
        ? 'rgba(251, 191, 36, 0.06)'
        : `rgba(34, 211, 238, ${0.03 + pulse * 0.025})`;
    ctx.fillRect(0, 0, cssWidth, cssHeight);
    if (!isError && fraction > 0) {
      const top = Math.min(...ys);
      const bottom = Math.max(...ys);
      const fillHeight = (bottom - top) * fraction;
      ctx.fillStyle = isPaused ? 'rgba(251, 191, 36, 0.13)' : 'rgba(34, 211, 238, 0.11)';
      ctx.fillRect(Math.min(...xs), bottom - fillHeight, Math.max(...xs) - Math.min(...xs), fillHeight);
    }
    ctx.restore();

    // Glowing edge — a light halo rather than a hard box.
    ctx.save();
    ctx.shadowColor = isError
      ? 'rgba(251, 113, 133, 0.85)'
      : isPaused
        ? 'rgba(251, 191, 36, 0.75)'
        : 'rgba(103, 232, 249, 0.85)';
    ctx.shadowBlur = 16;
    ctx.strokeStyle = isError
      ? 'rgba(251, 113, 133, 0.95)'
      : isPaused
        ? 'rgba(251, 191, 36, 0.85)'
        : 'rgba(103, 232, 249, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.stroke(path);
    ctx.restore();

    ctx.strokeStyle = isError
      ? 'rgba(254, 205, 211, 0.7)'
      : isPaused
        ? 'rgba(253, 230, 138, 0.65)'
        : 'rgba(207, 250, 254, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke(path);

    const badgePosition = clampTileBadgePosition(
      (xs[0] + xs[1] + xs[2] + xs[3]) / 4,
      (ys[0] + ys[1] + ys[2] + ys[3]) / 4,
      cssWidth,
      cssHeight,
    );
    badges.push({
      key,
      x: badgePosition.x,
      y: badgePosition.y,
      status: tile.status,
      percent,
    });
  }

  return badges;
}

/**
 * Draws live per-tile download feedback over the drawing canvas: a light halo
 * around each in-flight tile, a fill from the bottom showing progress, and a
 * badge that can stop or resume that single tile. The halo/fill stays on the
 * canvas; the badges are real buttons so they can be hovered, clicked and
 * announced without re-rendering the canvas tree on every progress tick.
 */
export const MapTileDownloadOverlay: React.FC<MapTileDownloadOverlayProps> = ({
  active,
  tilesRef,
  project,
  interactive = false,
  onStopTile,
  onResumeTile,
  highlight = null,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;
  const activeRef = useRef(active);
  activeRef.current = active;
  const highlightRef = useRef(highlight);
  highlightRef.current = highlight;
  const badgeElsRef = useRef<Map<string, HTMLElement>>(new Map());
  const signatureRef = useRef('');
  const [badges, setBadges] = useState<BadgeSnapshot[]>([]);

  const paintFrame = useCallback((now: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const highlightTile = highlightRef.current;
    if (!activeRef.current) {
      clearOverlayCanvas(canvas);
      if (highlightTile) drawTileHighlight(canvas, highlightTile, projectRef.current, now);
      for (const [, el] of badgeElsRef.current) {
        el.style.display = 'none';
      }
      return;
    }

    const layout = drawTiles(canvas, tilesRef.current, projectRef.current, now);
    if (highlightTile) drawTileHighlight(canvas, highlightTile, projectRef.current, now);
    const visible = new Set<string>();
    for (const item of layout) {
      const el = badgeElsRef.current.get(item.key);
      if (!el) continue;
      visible.add(item.key);
      el.style.display = '';
      el.style.left = `${item.x}px`;
      el.style.top = `${item.y}px`;
      const label = el.querySelector<HTMLElement>('[data-badge-percent]');
      if (label) {
        label.textContent = item.status === 'error'
          ? '—'
          : item.status === 'paused'
            ? `⏸ ${item.percent}%`
            : `${item.percent}%`;
      }
    }
    for (const [key, el] of badgeElsRef.current) {
      if (!visible.has(key)) el.style.display = 'none';
    }

    // Re-render only when a tile appears, disappears or changes state;
    // percentages keep updating imperatively at animation speed.
    const signature = layout
      .map(item => `${item.key}:${item.status}`)
      .join(BADGE_SIGNATURE_SEPARATOR);
    if (signature !== signatureRef.current) {
      signatureRef.current = signature;
      setBadges(layout.map(({ key, status, percent }) => ({ key, status, percent })));
    }
  }, [tilesRef]);

  // Repaint synchronously on every viewport zoom/pan (`project` change) or
  // newly mounted badge set so halos and percentage pills never lag or lose
  // lock with the scene behind them, and clear immediately when inactive.
  useLayoutEffect(() => {
    paintFrame(typeof performance !== 'undefined' ? performance.now() : Date.now());
  }, [active, project, badges, highlight, paintFrame]);

  useEffect(() => {
    if (!active && !highlight) {
      const canvas = canvasRef.current;
      if (canvas) clearOverlayCanvas(canvas);
      signatureRef.current = '';
      setBadges([]);
      return;
    }

    let stopped = false;
    let frame: number | null = null;
    let lastPaint = 0;

    const tick = (now: number) => {
      if (stopped || (!activeRef.current && !highlightRef.current)) return;
      if (now - lastPaint >= 40) {
        paintFrame(now);
        lastPaint = now;
      }
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [active, highlight, paintFrame]);

  return (
    <div className={className} style={{ pointerEvents: 'none' }}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none"
        style={{ width: '100%', height: '100%' }}
      />
      {active && badges.map(badge => {
        const paused = badge.status === 'paused';
        const error = badge.status === 'error';
        const defaultLabel = error ? '—' : paused ? `⏸ ${badge.percent}%` : `${badge.percent}%`;
        const toneClass = error
          ? 'border-rose-400/45 bg-[#140507]/85 text-rose-200'
          : paused
            ? 'border-amber-300/55 bg-[#140f03]/90 text-amber-100'
            : 'border-cyan-300/40 bg-[#030c14]/85 text-cyan-100';

        if (!interactive || error) {
          return (
            <span
              key={badge.key}
              ref={el => {
                if (el) badgeElsRef.current.set(badge.key, el);
                else badgeElsRef.current.delete(badge.key);
              }}
              className={`${BADGE_BASE_CLASS} ${toneClass}`}
              style={{ left: -9999, top: -9999 }}
              aria-hidden={error ? 'true' : undefined}
            >
              <span data-badge-percent>{defaultLabel}</span>
            </span>
          );
        }

        return (
          <button
            key={badge.key}
            ref={el => {
              if (el) badgeElsRef.current.set(badge.key, el);
              else badgeElsRef.current.delete(badge.key);
            }}
            type="button"
            title={paused ? 'Resume this tile download' : 'Stop this tile download'}
            aria-label={paused ? 'Resume this map tile download' : 'Stop this map tile download'}
            onClick={() => {
              if (paused) onResumeTile?.(badge.key);
              else onStopTile?.(badge.key);
            }}
            className={`${BADGE_BASE_CLASS} group pointer-events-auto cursor-pointer ${toneClass} ${
              paused
                ? 'hover:border-emerald-300/70 hover:bg-emerald-500/90 hover:text-white'
                : 'hover:border-rose-400/70 hover:bg-rose-500/90 hover:text-white'
            }`}
            style={{ left: -9999, top: -9999 }}
          >
            <span data-badge-percent className="group-hover:hidden">{defaultLabel}</span>
            <span className="hidden group-hover:inline">{paused ? 'Resume' : 'Stop'}</span>
          </button>
        );
      })}
    </div>
  );
};

export default MapTileDownloadOverlay;
