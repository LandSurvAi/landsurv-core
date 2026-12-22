import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { MarkupStroke, MarkupWorldPoint } from '../types.ts';
import { markupPenStore } from '../services/markupPenStore.ts';
import { MARKUP_SEMANTICS, simplifyMarkupPoints } from '../utils/markupPen.ts';

export interface MarkupInkLayerProps {
  worldToScreen: (easting: number, northing: number) => { x: number; y: number };
  screenToWorld: (screenX: number, screenY: number) => { easting: number; northing: number };
  /** Current canvas scale (screen px per world unit). */
  scale: number;
  /** Optional OSNAP resolver used by line/arrow anchors. */
  resolveSnap?: (screenX: number, screenY: number) => MarkupWorldPoint | null;
}

interface ScreenPoint {
  x: number;
  y: number;
}

function strokePath(points: ScreenPoint[]): string {
  if (points.length === 0) return '';
  const parts = [`M ${points[0].x} ${points[0].y}`];
  for (let index = 1; index < points.length; index += 1) {
    parts.push(`L ${points[index].x} ${points[index].y}`);
  }
  return parts.join(' ');
}

function arrowHead(points: ScreenPoint[], size = 12): string {
  if (points.length < 2) return '';
  const tip = points[points.length - 1];
  const previous = points[points.length - 2];
  const angle = Math.atan2(tip.y - previous.y, tip.x - previous.x);
  const wing = 0.45;
  const left = {
    x: tip.x - size * Math.cos(angle - wing),
    y: tip.y - size * Math.sin(angle - wing),
  };
  const right = {
    x: tip.x - size * Math.cos(angle + wing),
    y: tip.y - size * Math.sin(angle + wing),
  };
  return `M ${tip.x} ${tip.y} L ${left.x} ${left.y} L ${right.x} ${right.y} Z`;
}

export const MarkupInkLayer: React.FC<MarkupInkLayerProps> = ({
  worldToScreen,
  screenToWorld,
  scale,
  resolveSnap,
}) => {
  const snapshot = useSyncExternalStore(
    markupPenStore.subscribe,
    markupPenStore.getSnapshot,
    markupPenStore.getSnapshot,
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const drawingRef = useRef(false);
  const erasingRef = useRef(false);
  const lastScreenRef = useRef<ScreenPoint | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [eraseCursor, setEraseCursor] = useState<ScreenPoint | null>(null);
  const [snapMarker, setSnapMarker] = useState<ScreenPoint | null>(null);

  const armed = snapshot.armed && !snapshot.isSubmitting;

  // Successful sends clear the store synchronously. Keep the last visible
  // stroke set just long enough to fade it out over 220 ms instead of blinking
  // the ink off between the agent's response and the idle toolbar.
  const lastSettledAtRef = useRef(snapshot.settledAt);
  const lastStrokesRef = useRef<MarkupStroke[]>([]);
  if (snapshot.strokes.length > 0) lastStrokesRef.current = snapshot.strokes;
  const [fadingStrokes, setFadingStrokes] = useState<MarkupStroke[]>([]);
  const [fadeOpacity, setFadeOpacity] = useState(1);

  useLayoutEffect(() => {
    if (snapshot.settledAt === lastSettledAtRef.current) return;
    lastSettledAtRef.current = snapshot.settledAt;
    const previous = lastStrokesRef.current;
    lastStrokesRef.current = [];
    if (previous.length === 0) {
      setFadingStrokes([]);
      return;
    }
    setFadingStrokes(previous);
    setFadeOpacity(1);
    const frame = requestAnimationFrame(() => setFadeOpacity(0));
    const timer = window.setTimeout(() => setFadingStrokes([]), 260);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [snapshot.settledAt]);

  const pointFromEvent = useCallback((event: React.PointerEvent): { screen: ScreenPoint; world: MarkupWorldPoint } | null => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const screen = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const world = screenToWorld(screen.x, screen.y);
    if (!Number.isFinite(world.easting) || !Number.isFinite(world.northing)) return null;
    return { screen, world };
  }, [screenToWorld]);

  const applySnap = useCallback((screen: ScreenPoint, world: MarkupWorldPoint): MarkupWorldPoint => {
    if (!resolveSnap) {
      setSnapMarker(null);
      return world;
    }
    const snapped = resolveSnap(screen.x, screen.y);
    if (!snapped || !Number.isFinite(snapped.easting) || !Number.isFinite(snapped.northing)) {
      setSnapMarker(null);
      return world;
    }
    const snappedScreen = worldToScreen(snapped.easting, snapped.northing);
    setSnapMarker(snappedScreen);
    return snapped;
  }, [resolveSnap, worldToScreen]);

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!armed) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const hit = pointFromEvent(event);
    if (!hit) return;
    event.preventDefault();
    event.stopPropagation();
    containerRef.current?.setPointerCapture?.(event.pointerId);
    pointerIdRef.current = event.pointerId;

    if (snapshot.tool === 'eraser') {
      erasingRef.current = true;
      lastScreenRef.current = hit.screen;
      markupPenStore.eraseAt(hit.world, 10 / Math.max(1e-9, Math.abs(scale)));
      return;
    }

    const kind = snapshot.tool === 'line' ? 'line' : snapshot.tool === 'arrow' ? 'arrow' : 'freehand';
    const anchor = kind === 'freehand' ? hit.world : applySnap(hit.screen, hit.world);
    drawingRef.current = true;
    lastScreenRef.current = hit.screen;
    markupPenStore.beginDraft(kind, anchor);
  }, [applySnap, armed, pointFromEvent, scale, snapshot.tool]);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!armed) return;
    const hit = pointFromEvent(event);
    if (!hit) return;

    if (erasingRef.current) {
      event.stopPropagation();
      lastScreenRef.current = hit.screen;
      markupPenStore.eraseAt(hit.world, 10 / Math.max(1e-9, Math.abs(scale)));
      setEraseCursor(hit.screen);
      return;
    }
    if (!drawingRef.current) return;
    event.stopPropagation();

    const kind = markupPenStore.getSnapshot().draftKind;
    if (!kind) return;
    if (kind === 'freehand') {
      const minDistance = 1.5 / Math.max(1e-9, Math.abs(scale));
      markupPenStore.appendDraftPoint(hit.world, minDistance);
      lastScreenRef.current = hit.screen;
    } else {
      const snapped = applySnap(hit.screen, hit.world);
      markupPenStore.updateDraftEndpoint(snapped);
      lastScreenRef.current = hit.screen;
    }
  }, [applySnap, armed, pointFromEvent, scale]);

  const finishStroke = useCallback(() => {
    const draft = markupPenStore.getSnapshot();
    erasingRef.current = false;
    if (!drawingRef.current) return;
    drawingRef.current = false;
    setSnapMarker(null);
    if (draft.draftKind === 'line' || draft.draftKind === 'arrow') {
      if (draft.draftPoints.length < 2) {
        markupPenStore.cancelDraft();
        return;
      }
      markupPenStore.commitDraft(draft.draftPoints, scale);
      return;
    }
    const tolerance = 1.2 / Math.max(1e-9, Math.abs(scale));
    const simplified = simplifyMarkupPoints(draft.draftPoints, tolerance);
    markupPenStore.commitDraft(simplified, scale);
  }, [scale]);

  const handlePointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== null) {
      containerRef.current?.releasePointerCapture?.(pointerIdRef.current);
      pointerIdRef.current = null;
    }
    event.stopPropagation();
    finishStroke();
  }, [finishStroke]);

  const handlePointerCancel = useCallback(() => {
    erasingRef.current = false;
    drawingRef.current = false;
    setSnapMarker(null);
    markupPenStore.cancelDraft();
  }, []);

  // Keyboard: Esc disarms, Ctrl/Cmd+Z undoes ink only. Never hijack typing.
  useEffect(() => {
    if (!snapshot.armed) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target && (
        target.tagName === 'INPUT'
        || target.tagName === 'TEXTAREA'
        || target.isContentEditable
      ));
      if (event.key === 'Escape') {
        if (typing) return;
        event.preventDefault();
        event.stopPropagation();
        markupPenStore.disarm();
        return;
      }
      if (typing) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        event.stopPropagation();
        markupPenStore.undo();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'p') markupPenStore.setTool('pen');
      else if (key === 'l') markupPenStore.setTool('line');
      else if (key === 'a') markupPenStore.setTool('arrow');
      else if (key === 'e') markupPenStore.setTool('eraser');
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [snapshot.armed]);

  const renderStroke = useCallback((stroke: MarkupStroke, opacity: number) => {
    const screen = stroke.points.map(point => worldToScreen(point.easting, point.northing));
    const width = Math.max(1, stroke.widthWorld * Math.abs(scale));
    const path = strokePath(screen);
    return (
      <g key={stroke.id} opacity={opacity}>
        <path
          d={path}
          fill="none"
          stroke="rgba(2,6,23,0.55)"
          strokeWidth={width + 2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={path}
          fill="none"
          stroke={stroke.color}
          strokeWidth={width}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {stroke.kind === 'arrow' && (
          <path d={arrowHead(screen)} fill={stroke.color} stroke="none" />
        )}
      </g>
    );
  }, [scale, worldToScreen]);

  const draftScreen = useMemo(
    () => snapshot.draftPoints.map(point => worldToScreen(point.easting, point.northing)),
    [snapshot.draftPoints, worldToScreen],
  );
  const draftColor = MARKUP_SEMANTICS[snapshot.semantic]?.color ?? MARKUP_SEMANTICS.change.color;

  return (
    <div
      ref={containerRef}
      data-testid="markup-ink-layer"
      data-markup-armed={armed ? 'true' : 'false'}
      className="absolute inset-0 z-20"
      style={{
        pointerEvents: armed ? 'auto' : 'none',
        touchAction: armed ? 'none' : 'auto',
        cursor: armed ? (snapshot.tool === 'eraser' ? 'cell' : 'crosshair') : 'default',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={() => {
        if (!drawingRef.current && !erasingRef.current) {
          setEraseCursor(null);
          setSnapMarker(null);
        }
      }}
    >
      <svg aria-hidden="true" className="h-full w-full overflow-visible">
        {snapshot.strokes.map(stroke => renderStroke(stroke, armed ? 1 : 0.55))}
        {fadingStrokes.length > 0 && (
          <g
            data-testid="markup-fading-ink"
            style={{ opacity: fadeOpacity, transition: 'opacity 220ms linear' }}
          >
            {fadingStrokes.map(stroke => renderStroke(stroke, 1))}
          </g>
        )}
        {draftScreen.length > 0 && (
          <g opacity={0.9}>
            <path
              d={strokePath(draftScreen)}
              fill="none"
              stroke={draftColor}
              strokeWidth={Math.max(1, 2.5)}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={snapshot.draftKind === 'freehand' ? undefined : '6 3'}
            />
            {snapshot.draftKind === 'arrow' && (
              <path d={arrowHead(draftScreen)} fill={draftColor} />
            )}
          </g>
        )}
        {snapMarker && (
          <g>
            <circle cx={snapMarker.x} cy={snapMarker.y} r={4} fill="none" stroke="#f8fafc" strokeWidth={1.5} />
            <circle cx={snapMarker.x} cy={snapMarker.y} r={1.5} fill="#f8fafc" />
          </g>
        )}
        {snapshot.tool === 'eraser' && eraseCursor && armed && (
          <circle
            cx={eraseCursor.x}
            cy={eraseCursor.y}
            r={10}
            fill="none"
            stroke="rgba(248,250,252,0.8)"
            strokeWidth={1}
            strokeDasharray="3 2"
          />
        )}
      </svg>
    </div>
  );
};

export default MarkupInkLayer;
