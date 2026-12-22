import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Settings2,
} from 'lucide-react';
import type { MapImageryStatus } from '../../utils/mapImageryStatus';
import type {
  BoundaryFile,
  CanvasHatch,
  CanvasTextAnnotation,
  Centerline,
  ContourGeneration,
  ContourLabel,
  RasterUnderlay,
  Settings,
  SurveyLine,
  SurveyPoint,
  TinSurface,
} from '../../types';
import {
  formatClock,
  REPLAY_SPEED_OPTIONS,
  type EquipmentScaleMode,
  type RawReplayController,
  type ReplayMotionMode,
  type ReplayTimingMode,
  type ScrubberMarker,
} from './useRawReplayController';
import { suspectedHeightIssue } from '../../services/rawReplay/heights';
import { SectionChip } from '../common/SectionChip';
import RawReplayLayersPanel from './RawReplayLayersPanel';
import SurfaceOutlierPrompt from './SurfaceOutlierPrompt';
import ContextPanel from './context/ContextPanel';
import { useSceneContext } from './context/useSceneContext';
import { DEFAULT_CONTEXT_LAYERS, type ContextLayerVisibility } from '../../services/rawReplay/context/sceneGeometry';
import {
  DEFAULT_SCENE_ENVIRONMENT,
  type RawReplaySceneEnvironmentSnapshot,
  type SceneContextDocument,
} from '../../utils/sceneContext';

const RawReplayScene = lazy(() => import('./RawReplayScene'));

const TransportPlayGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
    <path d="M4.3 2.7a.85.85 0 0 1 1.3-.72l7.6 5.3a.85.85 0 0 1 0 1.44l-7.6 5.3a.85.85 0 0 1-1.3-.72V2.7Z" />
  </svg>
);

const TransportPauseGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
    <rect x="3.5" y="2.8" width="3.2" height="10.4" rx="0.8" />
    <rect x="9.3" y="2.8" width="3.2" height="10.4" rx="0.8" />
  </svg>
);

const TransportStopGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
    <rect x="3.4" y="3.4" width="9.2" height="9.2" rx="1.4" />
  </svg>
);

const TransportSetupJumpGlyph = ({ direction, className }: { direction: 'prev' | 'next'; className?: string }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <g transform={direction === 'next' ? 'translate(16 0) scale(-1 1)' : undefined}>
      <path d="M3.5 3.5v9" />
      <path d="M12.2 3.6 6.4 8l5.8 4.4V3.6Z" fill="currentColor" stroke="none" />
    </g>
  </svg>
);

const TransportStepGlyph = ({ direction, className }: { direction: 'prev' | 'next'; className?: string }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    {direction === 'prev' ? <path d="M10 3.5 5.5 8l4.5 4.5" /> : <path d="M6 3.5 10.5 8 6 12.5" />}
  </svg>
);

const TransportLoopGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M11.5 3.2 13.5 5.2 11.5 7.2" />
    <path d="M2.8 7.5V6.4a1.2 1.2 0 0 1 1.2-1.2h9.5" />
    <path d="M4.5 12.8 2.5 10.8 4.5 8.8" />
    <path d="M13.2 8.5v1.1a1.2 1.2 0 0 1-1.2 1.2H2.5" />
  </svg>
);

const TRANSPORT_BUTTON_CLASS = 'black-hole-btn black-hole-btn--edge relative flex items-center justify-center rounded-md text-slate-100';

const TransportEdgeFlare = ({ color, index }: { color: string; index: number }) => (
  <span
    className="transport-edge-flare"
    aria-hidden="true"
    style={{ '--transport-flare': color, '--transport-index': index } as CSSProperties}
  >
    <span className="transport-edge-flare__trail" />
    <span className="transport-edge-flare__head" />
  </span>
);

const HeightRuleGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M4.5 2v10M2.5 2h4M2.5 12h4M8.5 4.5h3M8.5 7h2M8.5 9.5h3" />
  </svg>
);

const MARKER_PRIORITY: Record<ScrubberMarker['kind'], number> = {
  reflectorless: 6,
  warning: 5,
  setup: 4,
  traverse: 3,
  'instrument-height': 2,
  'rod-height': 1,
  'gnss-float': 2,
};

type RawReplayViewLayout = 'split' | '3d' | 'canvas';

interface RawReplayCanvasProps {
  controller: RawReplayController;
  projectPoints: SurveyPoint[];
  projectLines: SurveyLine[];
  tinSurfaces: TinSurface[];
  contourGenerations?: ContourGeneration[];
  contourLabels?: ContourLabel[];
  centerlines?: Centerline[];
  boundaryFiles?: BoundaryFile[];
  hatches?: CanvasHatch[];
  rasterUnderlays?: RasterUnderlay[];
  textAnnotations?: CanvasTextAnnotation[];
  settings?: Settings;
  /** Report the 3D basemap state to the header Map button. */
  onMapStatusChange?: (status: MapImageryStatus | null) => void;
  /** Open the 3D Layers rail as a docked tab in the agent tool shelf. */
  onOpenLayersPanel?: () => void;
  /** True while the layer controls live in the tool shelf instead of the floating rail. */
  layersPanelDocked?: boolean;
  /** Keep the live 2D canvas centered on the active replay shot. */
  canvasFollow?: boolean;
  onCanvasFollowChange?: (value: boolean) => void;
  /** Show the project TIN surface in the live 2D canvas while replaying. */
  canvasShowSurface?: boolean;
  onCanvasShowSurfaceChange?: (value: boolean) => void;
  /** Show contour / surface lines in the live 2D canvas while replaying. */
  canvasShowSurfaceLines?: boolean;
  onCanvasShowSurfaceLinesChange?: (value: boolean) => void;
  /** Reports the horizontal center (0-1) of the visible 2D pane. */
  onCanvasViewportChange?: (centerFraction: number) => void;
  onAddPoint?: (point: SurveyPoint) => void;
  onAddLine?: (line: SurveyLine) => void;
  nextAvailablePointNumber?: number;
  bottomInset?: number;
  /** Verified context document restored from a .lsvz. */
  sceneContext?: SceneContextDocument | null;
  /** Persist a loaded, refreshed or removed context document. */
  onSceneContextChange?: (document: SceneContextDocument | null) => void;
  /** Persisted quality, context layer and audio preferences. */
  sceneEnvironment?: RawReplaySceneEnvironmentSnapshot | null;
  onSceneEnvironmentChange?: (environment: RawReplaySceneEnvironmentSnapshot) => void;
}

export default function RawReplayCanvas({
  controller,
  projectPoints,
  projectLines,
  tinSurfaces,
  contourGenerations,
  contourLabels,
  centerlines,
  boundaryFiles,
  hatches,
  rasterUnderlays,
  textAnnotations,
  settings,
  onMapStatusChange,
  onOpenLayersPanel,
  layersPanelDocked = false,
  canvasFollow = false,
  onCanvasFollowChange,
  canvasShowSurface = false,
  onCanvasShowSurfaceChange,
  canvasShowSurfaceLines = false,
  onCanvasShowSurfaceLinesChange,
  onCanvasViewportChange,
  onAddPoint,
  onAddLine,
  nextAvailablePointNumber,
  bottomInset = 0,
  sceneContext = null,
  onSceneContextChange,
  sceneEnvironment = null,
  onSceneEnvironmentChange,
}: RawReplayCanvasProps) {
  const [hudExpanded, setHudExpanded] = useState(true);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [viewLayout, setViewLayout] = useState<RawReplayViewLayout>('split');
  const [splitRatio, setSplitRatio] = useState(0.58);
  const [draggingDivider, setDraggingDivider] = useState(false);
  const [surfacePromptOpen, setSurfacePromptOpen] = useState(false);
  const [contextLayers, setContextLayers] = useState<ContextLayerVisibility>(
    () => sceneEnvironment?.contextLayers ?? DEFAULT_CONTEXT_LAYERS,
  );
  const splitStageRef = useRef<HTMLDivElement | null>(null);
  const {
    survey,
    surfaceElevationReport,
    includeSurfaceOutliers,
    setIncludeSurfaceOutliers,
    playhead,
    playheadProgress,
    playing,
    loop,
    setLoop,
    speed,
    setSpeed,
    timingMode,
    setTimingMode,
    cameraFollowMode,
    setCameraFollowMode,
    verticalExaggeration,
    setVerticalExaggeration,
    equipmentScaleMode,
    setEquipmentScaleMode,
    motionMode,
    setMotionMode,
    pointLabelMode,
    traceColorMode,
    sightRayMode,
    active3DTool,
    setActive3DTool,
    togglePlay,
    stop,
    seek,
    stepBack,
    stepForward,
    prevSetup,
    nextSetup,
    equipmentOverride,
    showProjectLines,
    showSurveyLines,
    showTraverse,
    showSightRays,
    showTower,
    showGrid,
    gridSpacing,
    gridOpacity,
    showTin,
    showTinWireframe,
    showContours,
    showBasemap,
    showVegetation,
    showTrees,
    showWildlife,
    vegetationMode,
    vegetationStats,
    setVegetationStats,
    basemapType,
    basemapOpacity,
    groundOpacity,
    instrumentOpacity,
    scrubberMarkers,
    heightChanges,
    liveHeightChanges,
    observations,
    lastIndex,
    current,
    currentSetup,
    base,
    progressPercent,
    focusShotSignal,
    requestFocusCurrentShot,
  } = controller;

  useEffect(() => {
    if (sceneEnvironment?.contextLayers) setContextLayers(sceneEnvironment.contextLayers);
  }, [sceneEnvironment]);

  const handleContextLayersChange = (nextLayers: ContextLayerVisibility) => {
    setContextLayers(nextLayers);
    onSceneEnvironmentChange?.({
      ...(sceneEnvironment ?? DEFAULT_SCENE_ENVIRONMENT),
      contextLayers: nextLayers,
    });
  };

  const sceneContextController = useSceneContext({
    survey,
    projection: settings?.projection ?? null,
    initialDocument: sceneContext,
    onChange: onSceneContextChange,
  });

  // Surface QA is a load-time decision: show it once per parsed file, then let
  // the replay and the import both use the selected outlier policy.
  useEffect(() => {
    if (!survey) {
      setSurfacePromptOpen(false);
      return;
    }
    if ((surfaceElevationReport?.total ?? 0) > 0) setSurfacePromptOpen(true);
  }, [survey?.parsedAt, surfaceElevationReport?.total]);

  // Keyboard playback shortcuts when canvas is active
  useEffect(() => {
    if (viewLayout === 'canvas') return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (event.key === ' ' && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (event.shiftKey) nextSetup();
        else stepForward();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (event.shiftKey) prevSetup();
        else stepBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, stepForward, stepBack, nextSetup, prevSetup, viewLayout]);

  // Drag the divider to rebalance the 3D replay and the live 2D canvas.
  useEffect(() => {
    if (!draggingDivider) return;
    const onPointerMove = (event: PointerEvent) => {
      const rect = splitStageRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const ratio = (event.clientX - rect.left) / rect.width;
      setSplitRatio(Math.min(0.8, Math.max(0.3, ratio)));
    };
    const stopDragging = () => setDraggingDivider(false);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopDragging);
    window.addEventListener('pointercancel', stopDragging);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', stopDragging);
      window.removeEventListener('pointercancel', stopDragging);
    };
  }, [draggingDivider]);

  // The 2D canvas lives beneath the overlay, so tell it the center of the
  // actually visible pane as the split or layout changes.
  useEffect(() => {
    onCanvasViewportChange?.(viewLayout === 'split' ? (1 + splitRatio) / 2 : 0.5);
  }, [onCanvasViewportChange, splitRatio, viewLayout]);

  // Bin timeline markers into ~140 horizontal buckets across 0..100% so dense
  // surveys with hundreds of height changes stay crisp instead of overdrawing.
  const binnedScrubberMarkers = useMemo(() => {
    if (scrubberMarkers.length <= 90) return scrubberMarkers;
    const buckets = new Map<number, ScrubberMarker>();
    for (const marker of scrubberMarkers) {
      const bucket = Math.round(marker.percent * 1.4);
      const existing = buckets.get(bucket);
      if (!existing || MARKER_PRIORITY[marker.kind] > MARKER_PRIORITY[existing.kind]) {
        buckets.set(bucket, marker);
      }
    }
    return Array.from(buckets.values());
  }, [scrubberMarkers]);

  if (!survey) return null;

  const unitLabel = survey.job.units === 'meter' ? 'm' : 'ft';
  const currentRodHeight = current?.rodHeight ?? currentSetup?.rodHeight ?? null;
  const currentInstrumentHeight = currentSetup?.instrumentHeight ?? null;
  const rodHeightIssue = currentRodHeight != null
    ? suspectedHeightIssue(currentRodHeight, survey.job.units, 'rod')
    : undefined;
  const instrumentHeightIssue = currentInstrumentHeight != null
    ? suspectedHeightIssue(currentInstrumentHeight, survey.job.units, 'instrument')
    : undefined;

  const handleDividerPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    setDraggingDivider(true);
  };

  const splitStageStyle = viewLayout === 'split'
    ? ({ '--raw-replay-split-width': `${splitRatio * 100}%` } as CSSProperties)
    : undefined;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-[60] flex flex-col overflow-hidden"
      style={{ bottom: bottomInset }}
    >
      {/* 3D replay and live 2D canvas share the upper stage. In split view the
          left pane holds the 3D replay and the live CAD canvas shows through on
          the right. */}
      <div
        ref={splitStageRef}
        className={`relative flex min-h-0 flex-1 ${draggingDivider ? 'cursor-col-resize select-none' : ''}`}
      >
        <div
          style={splitStageStyle}
          className={`relative flex h-full min-w-0 flex-col overflow-hidden bg-[#061019] transition-opacity duration-150 ${
            viewLayout === 'canvas' ? 'pointer-events-none opacity-0' : 'pointer-events-auto'
          } ${viewLayout === 'split' ? 'w-full md:w-[var(--raw-replay-split-width)]' : 'w-full'}`}
        >
          <div className="relative min-h-0 flex-1">
            <Suspense
              fallback={(
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  <span className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
                  Preparing 3D field replay…
                </div>
              )}
            >
              <RawReplayScene
                survey={survey}
                base={base}
                playhead={playhead}
                playheadProgress={playheadProgress}
                equipmentOverride={equipmentOverride}
                showProjectLines={showProjectLines}
                showSurveyLines={showSurveyLines}
                showTraverse={showTraverse}
                showSightRays={showSightRays}
                showTower={showTower}
                showGrid={showGrid}
                gridSpacing={gridSpacing}
                gridOpacity={gridOpacity}
                showTin={showTin}
                showTinWireframe={showTinWireframe}
                showContours={showContours}
                includeSurfaceOutliers={includeSurfaceOutliers}
                showBasemap={showBasemap}
                showVegetation={showVegetation}
                showTrees={showTrees}
                showWildlife={showWildlife}
                vegetationMode={vegetationMode}
                onVegetationStats={setVegetationStats}
                basemapType={basemapType}
                basemapOpacity={basemapOpacity}
                groundOpacity={groundOpacity}
                aiGroundUpscaleEnabled={controller.aiGroundUpscaleEnabled}
                aiGroundUpscaleDataUrl={controller.aiGroundUpscaleDataUrl}
                aiGroundUpscaleRequestId={controller.aiGroundUpscaleRequestId}
                onAiGroundUpscaleComplete={controller.completeAiGroundUpscale}
                onAiGroundUpscaleError={controller.failAiGroundUpscale}
                instrumentOpacity={instrumentOpacity}
                verticalExaggeration={verticalExaggeration}
                equipmentScaleMode={equipmentScaleMode}
                onEquipmentScaleModeChange={setEquipmentScaleMode}
                motionMode={motionMode}
                pointLabelMode={pointLabelMode}
                traceColorMode={traceColorMode}
                styleSettings={controller.styleSettings}
                showAtmosphere={controller.styleSettings.showAtmosphere}
                showClouds={controller.styleSettings.showClouds}
                onStyleSettingsChange={controller.updateStyleSettings}
                sightRayMode={sightRayMode}
                cameraFollowMode={cameraFollowMode}
                onCameraFollowModeChange={setCameraFollowMode}
                active3DTool={active3DTool}
                onActive3DToolChange={setActive3DTool}
                focusShotSignal={focusShotSignal}
                onFocusCurrentShot={requestFocusCurrentShot}
                projectPoints={projectPoints}
                projectLines={projectLines}
                tinSurfaces={tinSurfaces}
                contourGenerations={contourGenerations}
                contourLabels={contourLabels}
                centerlines={centerlines}
                boundaryFiles={boundaryFiles}
                hatches={hatches}
                rasterUnderlays={rasterUnderlays}
                textAnnotations={textAnnotations}
                settings={settings}
                onMapStatusChange={onMapStatusChange}
                onAddPoint={onAddPoint}
                onAddLine={onAddLine}
                nextAvailablePointNumber={nextAvailablePointNumber}
                leftRail={false}
                sceneContext={sceneContextController.document}
                contextLayers={contextLayers}
              />
            </Suspense>

            <ContextPanel
              controller={sceneContextController}
              layers={contextLayers}
              onLayersChange={handleContextLayersChange}
            />
          </div>
        </div>

        {/* In split view the live 2D canvas shows through on the right. The
            divider and badge are pointer-transparent so the canvas stays usable. */}
        {viewLayout === 'split' && (
          <div className="pointer-events-none relative hidden min-w-0 flex-1 md:block">
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Drag to resize the 3D replay and live canvas"
              aria-valuemin={30}
              aria-valuemax={80}
              aria-valuenow={Math.round(splitRatio * 100)}
              title="Drag to resize · double-click to reset"
              onPointerDown={handleDividerPointerDown}
              onDoubleClick={() => setSplitRatio(0.58)}
              style={{ touchAction: 'none' }}
              className="pointer-events-auto absolute inset-y-0 left-0 z-20 flex w-3 -translate-x-1/2 cursor-col-resize items-center justify-center"
            >
              <div className={`h-full w-px transition-colors ${
                draggingDivider
                  ? 'bg-slate-200/80'
                  : 'bg-gradient-to-b from-transparent via-white/25 to-transparent'
              }`} />
              <div className={`pointer-events-none absolute top-1/2 flex h-11 w-1.5 -translate-y-1/2 flex-col items-center justify-center gap-0.5 rounded-full border shadow-md ${
                draggingDivider ? 'border-white/45 bg-[#121c29]' : 'border-white/15 bg-[#090f17]'
              }`}>
                <span className={`h-1 w-1 rounded-full ${draggingDivider ? 'bg-white' : 'bg-slate-400'}`} />
                <span className={`h-1 w-1 rounded-full ${draggingDivider ? 'bg-white' : 'bg-slate-500'}`} />
                <span className={`h-1 w-1 rounded-full ${draggingDivider ? 'bg-white' : 'bg-slate-600'}`} />
              </div>
            </div>
            <div className="absolute right-3 top-3 flex items-center gap-2 rounded-md border border-white/10 bg-[#070b11]/85 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-300 shadow-lg backdrop-blur">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Live canvas
              <span className="text-slate-500">2D plan</span>
            </div>
          </div>
        )}
        {viewLayout !== '3d' && !canvasFollow && onCanvasFollowChange && (
          <button
            type="button"
            onClick={() => onCanvasFollowChange(true)}
            className={`pointer-events-auto absolute top-12 z-30 flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0a1018]/94 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-200 shadow-xl backdrop-blur transition hover:border-white/30 hover:bg-[#111a26] hover:text-white ${
              viewLayout === 'split' ? 'right-3' : 'left-3'
            }`}
            title="Resume centering the 2D canvas on the active shot"
          >
            <Crosshair className="h-3 w-3 text-slate-300" />
            Resume auto-follow
          </button>
        )}
      </div>

      {/* Utilities and transport span the full canvas width in every layout. */}
      <RawReplayLayersPanel
        controller={controller}
        vegetationStats={vegetationStats}
        onAddPoint={onAddPoint}
        onAddLine={onAddLine}
        onDock={layersPanelDocked ? undefined : onOpenLayersPanel}
        canvasFollow={canvasFollow}
        onCanvasFollowChange={onCanvasFollowChange}
        canvasShowSurface={canvasShowSurface}
        onCanvasShowSurfaceChange={onCanvasShowSurfaceChange}
        canvasShowSurfaceLines={canvasShowSurfaceLines}
        onCanvasShowSurfaceLinesChange={onCanvasShowSurfaceLinesChange}
        variant="bar"
      />

      {/* Bottom CAD Transport Dock */}
      <div className="pointer-events-auto relative z-40 w-full shrink-0 border-t border-white/[0.08] bg-[#060a10]/96 px-3 py-2 text-slate-200 shadow-[0_-18px_50px_-24px_rgba(0,0,0,0.9)] backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-2">
          {/* Black-hole transport buttons: neutral icons, action color only in the orbiting edge flare */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={stop}
              title="Stop and rewind to shot 1"
              aria-label="Stop replay"
              data-testid="raw-replay-stop-button"
              className={`${TRANSPORT_BUTTON_CLASS} h-7 w-7 hover:text-white`}
            >
              <TransportEdgeFlare color="#f87171" index={0} />
              <TransportStopGlyph className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={prevSetup}
              title="Previous instrument setup (Shift + ←)"
              aria-label="Previous setup"
              className={`${TRANSPORT_BUTTON_CLASS} h-7 w-7 hover:text-white`}
            >
              <TransportEdgeFlare color="#f472b6" index={1} />
              <TransportSetupJumpGlyph direction="prev" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={stepBack}
              title="Previous observation (←)"
              aria-label="Previous observation"
              className={`${TRANSPORT_BUTTON_CLASS} h-7 w-7 hover:text-white`}
            >
              <TransportEdgeFlare color="#22d3ee" index={2} />
              <TransportStepGlyph direction="prev" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              title={playing ? 'Pause replay (Space)' : 'Play replay (Space)'}
              aria-label={playing ? 'Pause replay' : 'Play replay'}
              data-testid="raw-replay-play-button"
              className={`${TRANSPORT_BUTTON_CLASS} mx-0.5 h-8 w-9 text-white`}
            >
              <TransportEdgeFlare color={playing ? '#fbbf24' : '#34d399'} index={3} />
              {playing
                ? <TransportPauseGlyph className="h-3.5 w-3.5" />
                : <TransportPlayGlyph className="ml-0.5 h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={stepForward}
              title="Next observation (→)"
              aria-label="Next observation"
              className={`${TRANSPORT_BUTTON_CLASS} h-7 w-7 hover:text-white`}
            >
              <TransportEdgeFlare color="#22d3ee" index={4} />
              <TransportStepGlyph direction="next" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={nextSetup}
              title="Next instrument setup (Shift + →)"
              aria-label="Next setup"
              className={`${TRANSPORT_BUTTON_CLASS} h-7 w-7 hover:text-white`}
            >
              <TransportEdgeFlare color="#f472b6" index={5} />
              <TransportSetupJumpGlyph direction="next" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLoop(!loop)}
              aria-pressed={loop}
              title="Loop playback"
              aria-label="Loop playback"
              className={`${TRANSPORT_BUTTON_CLASS} h-7 w-7 ${loop ? 'text-white' : 'text-slate-400 hover:text-slate-200'}`}
            >
              <TransportEdgeFlare color={loop ? '#e2e8f0' : '#64748b'} index={6} />
              <TransportLoopGlyph className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Precision Scrubber with Deduplicated Tick Markers */}
          <div className="relative min-w-[160px] flex-1 px-1.5">
            <div className="relative flex h-7 items-center">
              <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-white/[0.09]">
                <div
                  className="h-full bg-slate-300/80 transition-[width] duration-75"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              {binnedScrubberMarkers.map((m, idx) => (
                m.kind === 'reflectorless' ? (
                  <button
                    key={`${m.kind}-${m.index}-${idx}`}
                    type="button"
                    onClick={() => seek(m.index)}
                    title={m.label}
                    aria-label={m.label}
                    style={{ left: `${m.percent}%` }}
                    className="absolute top-0.5 z-20 h-2.5 w-1 -translate-x-1/2 rounded-full bg-red-400/90 transition hover:scale-y-125"
                  />
                ) : m.kind === 'rod-height' || m.kind === 'instrument-height' ? (
                  <button
                    key={`${m.kind}-${m.index}-${idx}`}
                    type="button"
                    onClick={() => seek(m.index)}
                    title={m.label}
                    aria-label={m.label}
                    style={{ left: `${m.percent}%` }}
                    className={`absolute top-1 z-20 h-1.5 w-[1.5px] -translate-x-1/2 rounded-full transition hover:scale-y-150 ${
                      m.kind === 'rod-height' ? 'bg-slate-400/70 hover:bg-slate-200' : 'bg-sky-400/75 hover:bg-sky-300'
                    }`}
                  />
                ) : (
                  <button
                    key={`${m.kind}-${m.index}-${idx}`}
                    type="button"
                    onClick={() => seek(m.index)}
                    title={m.label}
                    style={{ left: `${m.percent}%` }}
                    className={`absolute top-1.5 h-4 w-[2px] -translate-x-1/2 rounded-full transition hover:scale-y-125 ${
                      m.kind === 'setup'
                        ? 'bg-amber-400/85'
                        : m.kind === 'traverse'
                          ? 'bg-sky-400/75'
                          : 'bg-rose-400/85'
                    }`}
                  />
                )
              ))}
              <input
                type="range"
                min={0}
                max={lastIndex}
                value={Math.min(playhead, lastIndex)}
                onChange={event => seek(Number(event.target.value))}
                className="relative z-10 h-1.5 w-full cursor-pointer appearance-none bg-transparent accent-white"
                aria-label="Replay observation scrubber"
              />
            </div>
          </div>

          {/* Quick playback controls */}
          <div className="flex items-center gap-1.5 text-[10px]">
            <select
              value={viewLayout}
              onChange={e => setViewLayout(e.target.value as RawReplayViewLayout)}
              className="h-7 rounded-md border border-white/[0.10] bg-[#0a1018] px-2 text-[10px] font-medium text-slate-200 outline-none transition-colors hover:border-white/20 focus:border-white/30"
              title="3D replay / live canvas layout"
              aria-label="Raw Replay view layout"
            >
              <option value="split">View: Split</option>
              <option value="3d">View: 3D</option>
              <option value="canvas">View: Canvas</option>
            </select>

            <select
              value={speed}
              onChange={e => setSpeed(Number(e.target.value))}
              className="h-7 rounded-md border border-white/[0.10] bg-[#0a1018] px-2 font-mono text-[10px] text-slate-200 outline-none transition-colors hover:border-white/20 focus:border-white/30"
              title="Playback speed"
            >
              {REPLAY_SPEED_OPTIONS.map(s => (
                <option key={s} value={s}>{s}×</option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setOptionsOpen(value => !value)}
              aria-expanded={optionsOpen}
              className={`flex h-7 items-center gap-1 rounded-md border px-2 text-[10px] font-medium transition-colors ${
                optionsOpen
                  ? 'border-white/25 bg-white/[0.10] text-white'
                  : 'border-white/[0.10] bg-white/[0.025] text-slate-300 hover:border-white/[0.20] hover:bg-white/[0.07] hover:text-white'
              }`}
              title="Playback, instrument and display options"
            >
              <Settings2 className="h-3 w-3 text-slate-400" />
              <span className="hidden sm:inline">Options</span>
            </button>

            <button
              type="button"
              onClick={() => setHudExpanded(v => !v)}
              aria-label={hudExpanded ? 'Hide live telemetry strip' : 'Show live telemetry strip'}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.10] bg-white/[0.025] text-slate-300 transition-colors hover:border-white/[0.20] hover:bg-white/[0.07] hover:text-white"
              title="Show or hide the live telemetry and height-change strips"
            >
              {hudExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {optionsOpen && (
          <div className="absolute bottom-full right-2 z-40 mb-2 w-[min(320px,calc(100%-1.5rem))] overflow-hidden rounded-xl border border-white/[0.12] bg-[#080e17]/98 py-2.5 pl-4 pr-3 shadow-[0_-18px_48px_-12px_rgba(0,0,0,0.95)] backdrop-blur-xl">
            <SectionChip color="#38bdf8" />
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[9px] font-bold uppercase tracking-[0.15em] text-slate-200">Playback &amp; Instruments</span>
              <button
                type="button"
                onClick={() => setOptionsOpen(false)}
                className="text-[10px] text-slate-500 transition-colors hover:text-slate-200"
                aria-label="Close playback options"
              >
                ✕
              </button>
            </div>
            <div className="space-y-2">
              <label className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                <span>Clock timing</span>
                <select
                  value={timingMode}
                  onChange={e => setTimingMode(e.target.value as ReplayTimingMode)}
                  className="rounded-md border border-white/10 bg-[#050910] px-2 py-1 text-[10px] text-slate-200 outline-none focus:border-white/25"
                >
                  <option value="steady">Steady Cadence</option>
                  <option value="field-clock">Field Clock</option>
                  <option value="pause-on-setup">Pause on Setup</option>
                </select>
              </label>
              <label className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                <span>Instrument scale</span>
                <select
                  value={equipmentScaleMode}
                  onChange={e => setEquipmentScaleMode(e.target.value as EquipmentScaleMode)}
                  className="rounded-md border border-white/10 bg-[#050910] px-2 py-1 text-[10px] text-slate-200 outline-none focus:border-white/25"
                >
                  <option value="auto">Auto-Readable</option>
                  <option value="true">True 1:1 (½ speed)</option>
                  <option value="2x">2× Enhanced</option>
                  <option value="4x">4× Enhanced</option>
                  <option value="8x">8× Wide Site</option>
                  <option value="12x">12× Wide Site</option>
                </select>
              </label>
              <label className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                <span>Pole motion</span>
                <select
                  value={motionMode}
                  onChange={e => setMotionMode(e.target.value as ReplayMotionMode)}
                  className="rounded-md border border-white/10 bg-[#050910] px-2 py-1 text-[10px] text-slate-200 outline-none focus:border-white/25"
                >
                  <option value="glide">Smooth Glide</option>
                  <option value="step">Instant Step</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {/* Live Telemetry Readout Strip */}
        {hudExpanded && current && (
          <div className="mt-1.5 flex items-center gap-3 overflow-x-auto border-t border-white/[0.06] pt-1.5 font-mono text-[10px] text-slate-400 whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <span className="shrink-0 font-semibold text-slate-100">
              Shot {Math.min(playhead, lastIndex) + 1}/{observations.length}
            </span>
            <span className="shrink-0 text-slate-200">
              {current.pointNumber ? `PN ${current.pointNumber}` : `#${current.sequence}`}
              {current.description ? <span className="font-sans text-slate-400"> · {current.description}</span> : null}
            </span>
            <span className="shrink-0 text-slate-300">
              {currentSetup
                ? `Setup ${currentSetup.sequence + 1} (${currentSetup.equipment.replace('-', ' ')}${currentSetup.occupyPoint ? ` @ ${currentSetup.occupyPoint}` : ''})`
                : 'Unassigned setup'}
            </span>
            {current.northing != null && current.easting != null && (
              <span className="shrink-0 text-slate-300">
                <span className="text-slate-500">N</span> {current.northing.toFixed(2)}
                {' · '}
                <span className="text-slate-500">E</span> {current.easting.toFixed(2)}
                {' · '}
                <span className="text-slate-500">EL</span> {current.elevation != null ? current.elevation.toFixed(2) : '—'}
              </span>
            )}
            {current.horizontalDistance != null && (
              <span className="shrink-0 text-slate-300">
                <span className="text-slate-500">HD</span> {current.horizontalDistance.toFixed(2)}
                {current.azimuthDeg != null ? (
                  <>
                    {' · '}
                    <span className="text-slate-500">AZ</span> {current.azimuthDeg.toFixed(1)}°
                  </>
                ) : null}
              </span>
            )}
            {current.gnss && (
              <span className={`shrink-0 rounded border px-1.5 py-px text-[9px] uppercase ${
                current.gnss.quality === 'fixed'
                  ? 'border-emerald-400/30 bg-emerald-500/12 text-emerald-300'
                  : current.gnss.quality === 'float' || current.gnss.quality === 'autonomous'
                    ? 'border-amber-400/30 bg-amber-500/12 text-amber-300'
                    : 'border-white/10 bg-white/[0.04] text-slate-300'
              }`}>
                GNSS {current.gnss.quality ?? 'RTK'}{current.gnss.satellites != null ? ` · ${current.gnss.satellites} SV` : ''}
              </span>
            )}
            <span className="ml-auto shrink-0 pl-2 text-slate-400">
              Clock <span className="text-slate-200">{formatClock(current.fieldTimeMs)}</span>
            </span>
          </div>
        )}

        {(rodHeightIssue || instrumentHeightIssue) && (
          <div className="mt-1.5 flex items-start gap-2 rounded-md border border-amber-400/25 bg-amber-500/[0.06] px-2.5 py-1 text-[9px] leading-4 text-slate-300">
            <span className="shrink-0 font-semibold uppercase tracking-[0.12em] text-amber-300">Height check</span>
            <span>{[rodHeightIssue, instrumentHeightIssue].filter(Boolean).join(' ')}</span>
          </div>
        )}

        {/* Live Rod & Instrument Height Ledger */}
        {hudExpanded && heightChanges.length > 0 && (
          <div className="mt-1.5 flex items-center gap-2 overflow-hidden border-t border-white/[0.06] pt-1.5">
            <div className="flex shrink-0 items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.13em] text-slate-400">
              <HeightRuleGlyph className="h-3 w-3 text-slate-400" />
              <span>Height changes</span>
              <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-px font-mono text-[8px] tracking-normal text-slate-300">
                {liveHeightChanges.length}/{heightChanges.length}
              </span>
              <span className="hidden font-mono text-[9px] font-normal normal-case tracking-normal text-slate-400 sm:inline">
                <span className={rodHeightIssue ? 'text-amber-300' : 'text-slate-300'} title={rodHeightIssue ?? undefined}>
                  <span className="text-slate-500">HR</span> {currentRodHeight != null ? `${currentRodHeight.toFixed(2)} ${unitLabel}` : '—'}
                  {rodHeightIssue ? ' ⚠' : ''}
                </span>
                <span className="mx-1 text-slate-600">·</span>
                <span className={instrumentHeightIssue ? 'text-amber-300' : 'text-slate-300'} title={instrumentHeightIssue ?? undefined}>
                  <span className="text-slate-500">HI</span> {currentInstrumentHeight != null ? `${currentInstrumentHeight.toFixed(2)} ${unitLabel}` : '—'}
                  {instrumentHeightIssue ? ' ⚠' : ''}
                </span>
              </span>
            </div>
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {heightChanges.map(change => {
                const reached = change.index <= playhead;
                return (
                  <button
                    key={`height-change-${change.kind}-${change.index}`}
                    type="button"
                    onClick={() => seek(change.index)}
                    title={`${change.label}${change.fieldTimeMs != null ? ` · ${formatClock(change.fieldTimeMs)}` : ''}`}
                    className={`flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[9px] transition-colors ${
                      reached
                        ? 'border-white/[0.14] bg-white/[0.06] text-slate-200 hover:border-white/25 hover:text-white'
                        : 'border-white/[0.06] bg-white/[0.015] text-slate-500 hover:border-white/15 hover:text-slate-300'
                    }`}
                  >
                    <span className={`rounded px-1 text-[7px] font-bold uppercase ${
                      reached ? 'bg-white/[0.09] text-slate-200' : 'bg-white/[0.04] text-slate-500'
                    }`}>
                      {change.kind === 'rod' ? 'HR' : 'HI'}
                    </span>
                    <span>{change.fromHeight.toFixed(2)} → {change.toHeight.toFixed(2)} {unitLabel}</span>
                    <span className="text-slate-500">· #{change.sequence}</span>
                    {change.pointNumber && <span className="text-slate-500">PN {change.pointNumber}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <SurfaceOutlierPrompt
        report={surfaceElevationReport}
        units={survey?.job.units ?? 'us-survey-feet'}
        open={surfacePromptOpen}
        onIgnore={() => { setIncludeSurfaceOutliers(false); setSurfacePromptOpen(false); }}
        onInclude={() => { setIncludeSurfaceOutliers(true); setSurfacePromptOpen(false); }}
        onClose={() => setSurfacePromptOpen(false)}
      />
    </div>
  );
}
