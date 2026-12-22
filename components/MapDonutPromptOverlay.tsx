import React, { useLayoutEffect, useRef } from 'react';
import type { DonutRingGroup } from '../utils/mapDonutPlanner.ts';
import type { DefinedMapAreaBox } from '../utils/mapImageryStatus.ts';

export interface MapAreaPickPreview {
  firstE: number;
  firstN: number;
  cursorE?: number;
  cursorN?: number;
}

export interface MapDonutPromptOverlayProps {
  /** Whether map imagery & tile downloads are active. */
  active: boolean;
  /** Held-back outside area groups at the current locked zoom level. */
  rings: readonly DonutRingGroup[];
  /** Committed user-defined 2-point box boundary (final word across all zoom levels). */
  definedBox?: DefinedMapAreaBox | null;
  /** Live rubberband preview while picking the 2-point Define Area box. */
  pickPreview?: MapAreaPickPreview | null;
  /** Project world coordinates to canvas screen CSS pixels. */
  project: (easting: number, northing: number) => { x: number; y: number };
  unitAbbr?: string;
  className?: string;
}

export function formatAreaScaleLabel(cellSize: number, unitAbbr: string): string {
  if (!Number.isFinite(cellSize) || cellSize <= 0) return '';
  if ((unitAbbr === 'ft' || unitAbbr === 'us ft') && cellSize >= 5280) {
    const miles = cellSize / 5280;
    return `${miles >= 10 ? Math.round(miles) : miles.toFixed(1)} mi`;
  }
  if (unitAbbr === 'm' && cellSize >= 1000) {
    const km = cellSize / 1000;
    return `${km >= 10 ? Math.round(km) : km.toFixed(1)} km`;
  }
  return `${Math.round(cellSize).toLocaleString()} ${unitAbbr}`;
}

/** Format a box as width × height, for the map flyout badge and canvas readout. */
export function formatMapAreaBoxLabel(box: DefinedMapAreaBox, unitAbbr: string): string {
  const width = box.maxE - box.minE;
  const height = box.maxN - box.minN;
  if (!(width > 0) || !(height > 0)) return '';
  return `${formatAreaScaleLabel(width, unitAbbr)} × ${formatAreaScaleLabel(height, unitAbbr)}`;
}

function appendQuadSubpath(
  path: Path2D,
  bbox: [number, number, number, number],
  project: (e: number, n: number) => { x: number; y: number },
): boolean {
  const [minE, minN, maxE, maxN] = bbox;
  const corners = [
    project(minE, maxN),
    project(maxE, maxN),
    project(maxE, minN),
    project(minE, minN),
  ];
  if (corners.some(corner => !Number.isFinite(corner.x) || !Number.isFinite(corner.y))) {
    return false;
  }
  path.moveTo(corners[0].x, corners[0].y);
  path.lineTo(corners[1].x, corners[1].y);
  path.lineTo(corners[2].x, corners[2].y);
  path.lineTo(corners[3].x, corners[3].y);
  path.closePath();
  return true;
}

/**
 * Pure, clutter-free passive shading hints on the canvas for areas outside the
 * active tight bubble that were intelligently held back at the current zoom
 * level, plus the 2-point Define Area box guide & rubberband preview.
 */
export const MapDonutPromptOverlay: React.FC<MapDonutPromptOverlayProps> = ({
  active,
  rings,
  definedBox = null,
  pickPreview = null,
  project,
  unitAbbr = 'ft',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hasVisuals =
    (active && rings.length > 0) ||
    Boolean(active && definedBox && definedBox.maxE > definedBox.minE && definedBox.maxN > definedBox.minN) ||
    Boolean(pickPreview);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const cssWidth = Math.max(1, Math.round(canvas.clientWidth || canvas.parentElement?.clientWidth || 1));
    const cssHeight = Math.max(1, Math.round(canvas.clientHeight || canvas.parentElement?.clientHeight || 1));
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const backingW = Math.max(1, Math.round(cssWidth * dpr));
    const backingH = Math.max(1, Math.round(cssHeight * dpr));
    if (canvas.width !== backingW) canvas.width = backingW;
    if (canvas.height !== backingH) canvas.height = backingH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    if (active && rings.length > 0) {
      for (const ring of rings) {
        if (ring.tiles.length === 0) continue;
        const isPrimary = ring.ringIndex === 1;

        const fillPath = new Path2D();
        let validTileCount = 0;

        for (const tile of ring.tiles) {
          const [tMinE, tMinN, tMaxE, tMaxN] = tile.bbox;
          const probe = [
            project(tMinE, tMaxN),
            project(tMaxE, tMaxN),
            project(tMaxE, tMinN),
            project(tMinE, tMinN),
          ];
          if (probe.some(c => !Number.isFinite(c.x) || !Number.isFinite(c.y))) continue;
          validTileCount++;
          appendQuadSubpath(fillPath, tile.bbox, project);
        }

        if (validTileCount === 0) continue;

        ctx.save();
        ctx.fillStyle = isPrimary
          ? 'rgba(56, 189, 248, 0.036)'
          : 'rgba(56, 189, 248, 0.018)';
        ctx.fill(fillPath);

        if (isPrimary) {
          ctx.save();
          ctx.clip(fillPath);
          ctx.strokeStyle = 'rgba(103, 232, 249, 0.048)';
          ctx.lineWidth = 1;
          const step = 36;
          ctx.beginPath();
          for (let x = -cssHeight; x < cssWidth + cssHeight; x += step) {
            ctx.moveTo(x, 0);
            ctx.lineTo(x + cssHeight, cssHeight);
          }
          ctx.stroke();
          ctx.restore();
        }

        const rimPath = new Path2D();
        appendQuadSubpath(rimPath, ring.outerBbox, project);
        if (ring.innerHoleBbox) {
          appendQuadSubpath(rimPath, ring.innerHoleBbox, project);
        }
        ctx.setLineDash(isPrimary ? [6, 6] : [3, 7]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = isPrimary
          ? 'rgba(56, 189, 248, 0.22)'
          : 'rgba(56, 189, 248, 0.12)';
        ctx.stroke(rimPath);
        ctx.restore();
      }
    }

    // Committed user-defined 2-point box boundary. A dark casing, cyan glow and
    // white dashed centerline keep the limit legible over bright aerial imagery.
    if (active && definedBox && !pickPreview) {
      const boxPath = new Path2D();
      if (
        appendQuadSubpath(
          boxPath,
          [definedBox.minE, definedBox.minN, definedBox.maxE, definedBox.maxN],
          project,
        )
      ) {
        ctx.save();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.075)';
        ctx.fill(boxPath);
        ctx.lineJoin = 'round';

        // Dark casing for contrast against pale imagery.
        ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
        ctx.lineWidth = 5.5;
        ctx.stroke(boxPath);

        // Cyan halo and bright rim.
        ctx.shadowColor = 'rgba(34, 211, 238, 0.95)';
        ctx.shadowBlur = 18;
        ctx.strokeStyle = 'rgba(103, 232, 249, 1)';
        ctx.lineWidth = 2.4;
        ctx.stroke(boxPath);
        ctx.shadowBlur = 0;

        // White dashed centerline reads clearly against both light and dark maps.
        ctx.setLineDash([9, 5]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.lineWidth = 1.1;
        ctx.stroke(boxPath);
        ctx.restore();
      }
    }

    // Live 2-point Define Area box preview (first corner + opposite corner,
    // rubberband rectangle, glowing rim and dimensions readout).
    if (pickPreview && Number.isFinite(pickPreview.firstE) && Number.isFinite(pickPreview.firstN)) {
      const firstScreen = project(pickPreview.firstE, pickPreview.firstN);
      if (Number.isFinite(firstScreen.x) && Number.isFinite(firstScreen.y)) {
        ctx.save();

        // First-corner anchor with a dark under-stroke and emerald glow.
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(2, 6, 23, 0.95)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(firstScreen.x - 6, firstScreen.y);
        ctx.lineTo(firstScreen.x + 6, firstScreen.y);
        ctx.moveTo(firstScreen.x, firstScreen.y - 6);
        ctx.lineTo(firstScreen.x, firstScreen.y + 6);
        ctx.stroke();
        ctx.shadowColor = 'rgba(52, 211, 153, 0.95)';
        ctx.shadowBlur = 12;
        ctx.strokeStyle = 'rgba(236, 253, 245, 1)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(firstScreen.x - 6, firstScreen.y);
        ctx.lineTo(firstScreen.x + 6, firstScreen.y);
        ctx.moveTo(firstScreen.x, firstScreen.y - 6);
        ctx.lineTo(firstScreen.x, firstScreen.y + 6);
        ctx.stroke();
        ctx.shadowBlur = 0;

        if (
          pickPreview.cursorE != null &&
          pickPreview.cursorN != null &&
          Number.isFinite(pickPreview.cursorE) &&
          Number.isFinite(pickPreview.cursorN)
        ) {
          const minE = Math.min(pickPreview.firstE, pickPreview.cursorE);
          const minN = Math.min(pickPreview.firstN, pickPreview.cursorN);
          const maxE = Math.max(pickPreview.firstE, pickPreview.cursorE);
          const maxN = Math.max(pickPreview.firstN, pickPreview.cursorN);
          const widthWorld = maxE - minE;
          const heightWorld = maxN - minN;
          const cursorScreen = project(pickPreview.cursorE, pickPreview.cursorN);
          if (
            widthWorld > 0 &&
            heightWorld > 0 &&
            Number.isFinite(cursorScreen.x) &&
            Number.isFinite(cursorScreen.y)
          ) {
            const previewPath = new Path2D();
            if (appendQuadSubpath(previewPath, [minE, minN, maxE, maxN], project)) {
              ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
              ctx.fill(previewPath);
              ctx.lineJoin = 'round';

              // Dark casing then a glowing emerald rim.
              ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
              ctx.lineWidth = 5.5;
              ctx.stroke(previewPath);
              ctx.shadowColor = 'rgba(52, 211, 153, 0.95)';
              ctx.shadowBlur = 18;
              ctx.strokeStyle = 'rgba(110, 231, 183, 1)';
              ctx.lineWidth = 2.4;
              ctx.stroke(previewPath);
              ctx.shadowBlur = 0;

              ctx.setLineDash([7, 4]);
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
              ctx.lineWidth = 1.1;
              ctx.stroke(previewPath);
              ctx.setLineDash([]);

              // Diagonal guide from the first corner to the opposite corner.
              ctx.setLineDash([4, 3]);
              ctx.strokeStyle = 'rgba(209, 250, 229, 0.9)';
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.moveTo(firstScreen.x, firstScreen.y);
              ctx.lineTo(cursorScreen.x, cursorScreen.y);
              ctx.stroke();
              ctx.setLineDash([]);

              // Opposite-corner handle, drawn with a dark outline for contrast.
              ctx.fillStyle = 'rgba(2, 6, 23, 0.95)';
              ctx.fillRect(cursorScreen.x - 5, cursorScreen.y - 5, 10, 10);
              ctx.fillStyle = 'rgba(236, 253, 245, 1)';
              ctx.fillRect(cursorScreen.x - 2.5, cursorScreen.y - 2.5, 5, 5);

              // Width × height readout pill near the cursor.
              const label = formatMapAreaBoxLabel({ minE, minN, maxE, maxN }, unitAbbr);
              ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
              const textW = ctx.measureText(label).width;
              const bx = Math.min(cssWidth - textW - 20, Math.max(8, cursorScreen.x + 12));
              const by = Math.min(cssHeight - 28, Math.max(8, cursorScreen.y - 24));
              ctx.fillStyle = 'rgba(4, 18, 16, 0.92)';
              ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.roundRect(bx, by, textW + 14, 20, 5);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = '#ecfdf5';
              ctx.textBaseline = 'middle';
              ctx.fillText(label, bx + 7, by + 10);
            }
          }
        }
        ctx.restore();
      }
    }
  }, [active, rings, definedBox, pickPreview, project, unitAbbr]);

  if (!hasVisuals) {
    return null;
  }

  return (
    <div
      data-testid="map-donut-prompt-overlay"
      className={`pointer-events-none ${className}`}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none h-full w-full"
      />
    </div>
  );
};

export default MapDonutPromptOverlay;
