import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArcRotateCamera,
  Camera,
  Color3,
  Color4,
  Constants,
  CreateGreasedLine,
  GreasedLineMeshMaterialType,
  DirectionalLight,
  DynamicTexture,
  Engine,
  HemisphericLight,
  LinesMesh,
  Material,
  Matrix,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Plane,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexData,
} from '@babylonjs/core';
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
import type { ResolvedBase } from '../../services/rawReplay/baseStations';
import { formatBearing } from '../../services/rawReplay/baseStations';
import type { EquipmentKind, RawObservation, RawSurvey } from '../../services/rawReplay/types';
import { resolveHeight } from '../../services/rawReplay/heights';
import {
  analyzeSurfaceElevations,
  formatSurfaceElevation,
  neighborAverageElevation,
} from '../../services/rawReplay/surfaceQuality';
import { buildTinFromPoints } from '../../services/TinService';
import { fixedSkyClockMs, resolveSkyContext, wallClockToUtcMs } from '../../services/rawReplay/astronomy';
import {
  fetchHistoricalWeather,
  resolveHistoricalWeatherContext,
  type HistoricalWeather,
} from '../../services/rawReplay/historicalWeather';
import {
  aiUpscaleGroundImage,
  groundUpscaleKeyError,
  renderGroundUpscaleSourceDataUrl,
} from '../../services/rawReplay/groundUpscale';
import { createCelestialSky, createSatelliteSkyRig, type CelestialSkyRig, type SatelliteSkyRig, type SkyState } from './celestialSky';
import {
  DEFAULT_RAW_REPLAY_STYLE,
  RAW_REPLAY_FOLLOW_ZOOM_MAX,
  RAW_REPLAY_FOLLOW_ZOOM_MIN,
  traceEquipmentStyleFor,
  type RawReplayStyleSettings,
  type RawReplayTraceEquipmentStyle,
  type SimulationLineType,
} from './useRawReplayController';
import type {
  Basemap3DType,
  CameraFollowMode,
  EquipmentOverride,
  EquipmentScaleMode,
  PointLabelMode,
  ReplayMotionMode,
  Scene3DTool,
  SightRayMode,
  TraceColorMode,
  VegetationMode,
} from './useRawReplayController';
import {
  arcRotateEyeOffset,
  clampMouseLookDelta,
  clampOrbitBetaAboveSurface,
  DRAG_LOOK_SENSITIVITY,
  eyeLiftAboveSurface,
  FLY_ACCEL_TAU_MS,
  FLY_DECEL_TAU_MS,
  FLY_LOOK_DAMPING_TAU_MS,
  FREE_FLY_KEY_CODES,
  FREE_FLY_SURFACE_CLEARANCE,
  freeFlyVelocity,
  freeLookPivot,
  groundWalkVelocity,
  MOUSE_LOOK_SENSITIVITY,
  RAW_REPLAY_FLY_SPEED_MAX,
  RAW_REPLAY_FLY_SPEED_MIN,
  stepSmoothVelocity,
  WALK_HEIGHT_TAU_MS,
} from './freeFlyCamera';
import RawReplayFlyHud from './RawReplayFlyHud';
import {
  type BasemapCompositeResult,
  buildContourGenerationLines3D,
  buildGroundHuggingLoop,
  buildRawReplayApronGeometry,
  buildGroundXPaintGeometry,
  buildSurfaceHuggingSegment,
  clampPoleTipToSurface,
  createFastTinSampler,
  createGnssBaseRig,
  createGroundBumpTexture,
  createGnssRoverRig,
  createSurveyPoleRig,
  createTextureFromCanvas,
  createTotalStationRig,
  drapeSurveyPolyline,
  elevationToHypsometricColor,
  groundXMarkerLift,
  groundXMarkerScale,
  loadBasemapCompositeCanvas,
  rawReplayAverageElevation,
  rawReplayBasemapExtent,
  rawReplaySurveyFootprint,
  tessellateBoundaryFile3D,
  tessellateCenterline3D,
  tessellateSurveyLine3D,
  type ArticulatedGnssBaseRig,
  type ArticulatedGnssRoverRig,
  type ArticulatedPrismPoleRig,
  type ArticulatedTotalStationRig,
  type FastTinSampler,
  type WorldMapping3D,
} from './scene3dHelpers';
import { createSurveyEnvironmentCubeTexture, getSurveyMaterialKit, updateLandSurvTabletScreen } from './equipmentMaterials';
import { shotMarkerShape, type ShotMarkerShape } from './shotMarkers';
import { findTraceGapBreaks } from './traceGaps';
import { buildTraceDirectionArrows } from './traceArrows';
import { configureCinematicLighting } from './atmosphere3d';
import {
  createViewCube3D,
  detectAlignedViewCubeZone,
  HOME_VIEW_ZONE,
  isPrincipalViewCubeFace,
  resolveProjectionForZone,
  resolveViewCubeAngles,
  stepPrincipalFace,
  VIEW_CUBE_BOX_SIZE_PX,
  VIEW_CUBE_DOCK_GAP_PX,
  VIEW_CUBE_DOCK_HEIGHT_PX,
  VIEW_CUBE_DOCK_RIGHT_OFFSET_PX,
  VIEW_CUBE_DOCK_ROW_PX,
  VIEW_CUBE_DOCK_SIDE_RAIL_PX,
  VIEW_CUBE_DOCK_TOP_OFFSET_PX,
  VIEW_CUBE_DOCK_WIDTH_PX,
  VIEW_CUBE_POLAR_EPSILON,
  type ViewCube3DRig,
  type ViewCubeZone,
  type ViewProjectionMode,
} from './ViewCube3D';
import { MapTileProgress } from '../MapTileProgress';
import type { MapImageryStatus } from '../../utils/mapImageryStatus';
import { resolveRawReplayMapStatus } from './rawReplayMapStatus';
import { createVegetationLayer, type VegetationRenderStats } from './vegetation3d';
import {
  createAnimalSimulation,
  hashSurveySeed,
  type AnimalSimulationEngine,
} from '../../services/rawReplay/animals/simulation';
import type { HabitatPerchNode, Vec3Like } from '../../services/rawReplay/animals/types';
import {
  buildHabitatPerchesFromScene,
  createAnimalSceneRenderer,
  getRegisteredAnimalFamilies,
  type AnimalSceneRenderer,
} from './animals3d/animalRenderer';
import {
  clipVegetationToCoverage,
  createVegetationCoverageMask,
  sampleVegetationFromMap,
  sampleVegetationFromSurveyPoints,
  type VegetationMapSource,
  type VegetationSample,
} from '../../utils/vegetationSegmentation';
import {
  clearSurfaceOverview,
  publishSurfaceOverview,
  registerSurfaceOverviewActions,
} from './surfaceOverviewBridge';
import { openRawReplaySurfaceOverviewSurface } from './RawReplaySurfaceOverviewSurface';
import { getHolidayTheme, type HolidayTheme } from '../InitialAgentSelection';
import type { SceneContextDocument } from '../../utils/sceneContext';
import {
  DEFAULT_CONTEXT_LAYERS,
  type ContextLayerVisibility,
} from '../../services/rawReplay/context/sceneGeometry';
import {
  horizontalUnitsPerMeterForEpsg,
  surveyVerticalMetersPerUnit,
} from '../../services/rawReplay/context/site';
import { createContextSceneLayer, type ContextSceneLayer } from './context/context3d';

export interface RawReplaySceneProps {
  survey: RawSurvey;
  base: ResolvedBase | null;
  playhead: number;
  playheadProgress?: number;
  equipmentOverride: EquipmentOverride;
  showProjectLines: boolean;
  showSurveyLines?: boolean;
  showTraverse: boolean;
  showSightRays: boolean;
  showTower: boolean;
  showTin: boolean;
  showTinWireframe?: boolean;
  showContours?: boolean;
  /** Include parser-flagged zero/bozo heights in the review surface. */
  includeSurfaceOutliers?: boolean;
  showGrid?: boolean;
  gridSpacing?: number;
  gridOpacity?: number;
  showEquipment?: boolean;
  showPoints?: boolean;
  showBasemap?: boolean;
  /** Instanced grass sampled from the loaded aerial map. */
  showVegetation?: boolean;
  /** Deciduous and pine trees on the aerial vegetation layer (off by default). */
  showTrees?: boolean;
  /** Ambient AI-driven wildlife (diurnal birds & nocturnal bats). */
  showWildlife?: boolean;
  /** Aerial-imagery planting or plants placed from surveyed descriptions. */
  vegetationMode?: VegetationMode;
  onVegetationStats?: (stats: VegetationRenderStats | null) => void;
  basemapType?: Basemap3DType;
  basemapOpacity?: number;
  groundOpacity?: number;
  /** Experimental AI-regenerated ground texture data URL (visualization only). */
  aiGroundUpscaleEnabled?: boolean;
  aiGroundUpscaleDataUrl?: string | null;
  aiGroundUpscaleRequestId?: number;
  onAiGroundUpscaleComplete?: (dataUrl: string, message?: string) => void;
  onAiGroundUpscaleError?: (message: string) => void;
  instrumentOpacity?: number;
  verticalExaggeration?: number;
  equipmentScaleMode?: EquipmentScaleMode;
  /** Change the displayed instrument scale from the in-scene Setup quick control. */
  onEquipmentScaleModeChange?: (mode: EquipmentScaleMode) => void;
  motionMode?: ReplayMotionMode;
  pointLabelMode?: PointLabelMode;
  traceColorMode?: TraceColorMode;
  styleSettings?: RawReplayStyleSettings;
  /** Show the celestial atmosphere: sky dome, sun/moon/stars and clouds. */
  showAtmosphere?: boolean;
  /** Show the historical cloud deck and the precipitation it carries. */
  showClouds?: boolean;
  sightRayMode?: SightRayMode;
  cameraFollowMode?: CameraFollowMode;
  onCameraFollowModeChange?: (mode: CameraFollowMode) => void;
  /** Apply persisted style patches from the in-scene quick controls. */
  onStyleSettingsChange?: (patch: Partial<RawReplayStyleSettings>) => void;
  active3DTool?: Scene3DTool;
  onActive3DToolChange?: (tool: Scene3DTool) => void;
  focusShotSignal?: number;
  /** Center the camera on the active survey pole. */
  onFocusCurrentShot?: () => void;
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
  onRequestProjection?: () => void;
  /** Publish 3D map state to the header Map button instead of a floating readout. */
  onMapStatusChange?: (status: MapImageryStatus | null) => void;
  onAddPoint?: (point: SurveyPoint) => void;
  onAddLine?: (line: SurveyLine) => void;
  nextAvailablePointNumber?: number;
  /** Keeps scene overlays clear of the vertical tool rail on the left. */
  leftRail?: boolean;
  /** Verified OpenStreetMap + USGS 3DEP reference document. */
  sceneContext?: SceneContextDocument | null;
  /** Per-family visibility for the context layer. */
  contextLayers?: ContextLayerVisibility;
}

interface PointWorld {
  observation: RawObservation;
  position: Vector3;
}

interface SnapCandidate3D {
  kind: 'point' | 'raw-shot' | 'line-end' | 'setup';
  label: string;
  pointNumber?: string;
  description?: string;
  easting: number;
  northing: number;
  elevation: number;
  worldPos: Vector3;
  observationIndex?: number;
}

interface InspectedEntity3D {
  title: string;
  subtitle?: string;
  easting: number;
  northing: number;
  elevation: number;
  details: Array<{ label: string; value: string }>;
}

interface HoverQuickView {
  x: number;
  y: number;
  title: string;
  subtitle: string;
  pointNumber?: string;
  description?: string;
  easting: number;
  northing: number;
  elevation: number;
  reflectorless: boolean;
}

interface MeasureResult3D {
  from: { easting: number; northing: number; elevation: number; label: string; worldPos: Vector3 };
  to: { easting: number; northing: number; elevation: number; label: string; worldPos: Vector3 };
  horizDist: number;
  slopeDist: number;
  deltaZ: number;
  bearingText: string;
  gradePercent: number;
}

interface DragState {
  mode: 'orbit' | 'pan';
  x: number;
  y: number;
  pointerId: number;
  moved: boolean;
}

const EMPTY_CONTOUR_GENS: ContourGeneration[] = [];
const EMPTY_CONTOUR_LABELS: ContourLabel[] = [];
const EMPTY_CENTERLINES: Centerline[] = [];
const EMPTY_BOUNDARIES: BoundaryFile[] = [];
const EMPTY_HATCHES: CanvasHatch[] = [];
const EMPTY_UNDERLAYS: RasterUnderlay[] = [];
const EMPTY_TEXT_ANNOTS: CanvasTextAnnotation[] = [];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Baseline image-based lighting level, before the global illumination multiplier. */
const BASE_ENVIRONMENT_INTENSITY = 0.92;

/** Follow Pole's auto-follow zoom bounds, shared with the settings panel. */
const FOLLOW_MIN_ZOOM = RAW_REPLAY_FOLLOW_ZOOM_MIN;
const FOLLOW_MAX_ZOOM = RAW_REPLAY_FOLLOW_ZOOM_MAX;
const BASE_LOWER_BETA_LIMIT = VIEW_CUBE_POLAR_EPSILON;
const BASE_UPPER_BETA_LIMIT = Math.PI - VIEW_CUBE_POLAR_EPSILON;

type RawReplayViewFace = ViewCubeZone | 'iso';

const VIEW_PROJECTION_OPTIONS: Array<{ value: ViewProjectionMode; label: string; short: string; hint: string }> = [
  { value: 'perspective', label: 'Perspective', short: 'PERSP', hint: 'Natural depth' },
  { value: 'orthographic', label: 'Orthographic', short: 'ORTHO', hint: 'True scale on all views' },
  { value: 'perspective-ortho-faces', label: 'Perspective with Ortho Faces', short: 'HYBRID', hint: 'Ortho faces · 3D persp' },
];

const CAMERA_FOLLOW_OPTIONS: Array<{ value: CameraFollowMode; label: string; hint: string }> = [
  { value: 'free', label: 'Free fly', hint: 'WASD + drag' },
  { value: 'follow-shot', label: 'Follow pole', hint: 'Auto-fit' },
  { value: 'instrument-pov', label: 'Instrument POV', hint: 'Scope lens' },
];

/** Quick instrument-scale presets. Visual display only; recorded geometry is untouched. */
const SETUP_SCALE_OPTIONS: Array<{ value: EquipmentScaleMode; label: string; hint: string }> = [
  { value: 'auto', label: 'Auto', hint: 'Site fit' },
  { value: 'true', label: '1:1', hint: 'True size · ½ speed' },
  { value: '2x', label: '2×', hint: 'Enhanced' },
  { value: '4x', label: '4×', hint: 'Enhanced' },
  { value: '8x', label: '8×', hint: 'Wide site' },
  { value: '12x', label: '12×', hint: 'Wide site' },
];

/** Bold prism pole glyph for follow-pole camera mode. */
const PrismPoleGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M9 2.2 12.2 5.4 9 8.6 5.8 5.4Z" fill="currentColor" fillOpacity={0.25} />
    <path d="M9 8.6v7.2" />
    <path d="M6.8 13.8h4.4" />
  </svg>
);

/** Bold survey tripod glyph for instrument-POV camera mode. */
const TripodGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="6.2" y="2.6" width="5.6" height="3.6" rx="1" fill="currentColor" fillOpacity={0.25} />
    <path d="M9 6.2v9.4" />
    <path d="M7.2 6.2 3.6 15.6" />
    <path d="M10.8 6.2 14.4 15.6" />
  </svg>
);

/** Bold flying bird glyph for free-fly camera mode. */
const BirdGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M2.2 10.6c2.4-3.8 5.1-3.8 6.8-.8 1.7-3 4.4-3 6.8.8" />
    <path d="M9 9.8v3.4" />
  </svg>
);

/** Crisp 90° quarter-arc roll arrow for the ViewCube top-right corner. */
const ViewCubeRollGlyph = ({ direction, className }: { direction: 'ccw' | 'cw'; className?: string }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <g transform={direction === 'cw' ? 'translate(16 0) scale(-1 1)' : undefined}>
      <path d="M12.6 11.4A5.4 5.4 0 0 0 4.4 5.1" />
      <path d="M4.1 2.4v3.3h3.3" />
    </g>
  </svg>
);

/** Orthogonal face-step triangle flanking the 4 edges of the ViewCube. */
const ViewCubeStepGlyph = ({ direction, className }: { direction: 'up' | 'down' | 'left' | 'right'; className?: string }) => {
  const rotation = direction === 'up'
    ? 0
    : direction === 'right'
      ? 90
      : direction === 'down'
        ? 180
        : -90;
  return (
    <svg viewBox="0 0 12 12" fill="currentColor" className={className} aria-hidden="true">
      <g transform={`rotate(${rotation} 6 6)`}>
        <path d="M6 2.2 10.1 8.8H1.9Z" />
      </g>
    </svg>
  );
};

/** Concentric reticle glyph for the focus-camera action. */
const FocusShotGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="9" cy="9" r="4.1" />
    <circle cx="9" cy="9" r="1" fill="currentColor" stroke="none" />
    <path d="M9 2.6v2.1M9 13.3v2.1M2.6 9h2.1M13.3 9h2.1" />
  </svg>
);

/** Layered atmosphere glyph for the sky on/off quick toggle. */
const AtmosphereGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="9" cy="9" r="3.1" />
    <path d="M2.3 6.1c2.2-1.5 4.6-2.2 6.7-2.2s4.5.7 6.7 2.2" />
    <path d="M2.3 11.9c2.2 1.5 4.6 2.2 6.7 2.2s4.5-.7 6.7-2.2" opacity={0.55} />
  </svg>
);

/** Sun glyph for the quick day sky preset. */
const SkyDayGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" className={className} aria-hidden="true">
    <circle cx="9" cy="9" r="3.2" />
    <path d="M9 2.2v1.7M9 14.1v1.7M2.2 9h1.7M14.1 9h1.7M4.2 4.2l1.2 1.2M12.6 12.6l1.2 1.2M13.8 4.2l-1.2 1.2M5.4 12.6l-1.2 1.2" />
  </svg>
);

/** Crescent glyph for the quick night sky preset. */
const SkyNightGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M13.6 11.5A5.6 5.6 0 0 1 6.5 4.4a5.6 5.6 0 1 0 7.1 7.1Z" />
  </svg>
);

/** Recorded-clock glyph for the quick auto sky preset. */
const SkyAutoGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="9" cy="9" r="6" />
    <path d="M9 5.4V9l2.5 1.6" />
  </svg>
);

/** Isometric/orthographic wireframe cube glyph for the projection selector. */
const ProjectionCubeGlyph = ({ ortho, className }: { ortho: boolean; className?: string }) => (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    {ortho ? (
      <>
        <rect x="3" y="3" width="12" height="12" rx="1.4" />
        <path d="M9 3v12M3 9h12" opacity={0.65} />
      </>
    ) : (
      <>
        <path d="M9 2.2 15.2 5.6v6.8L9 15.8 2.8 12.4V5.6Z" />
        <path d="M2.8 5.6 9 9l6.2-3.4M9 9v6.8" />
      </>
    )}
  </svg>
);

/** Precision reticle-frame camera glyph for camera tracking & views. */
const CameraTrackGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M3 6V4.2A1.2 1.2 0 0 1 4.2 3H6M12 3h1.8A1.2 1.2 0 0 1 15 4.2V6M15 12v1.8a1.2 1.2 0 0 1-1.2 1.2H12M6 15H4.2A1.2 1.2 0 0 1 3 13.8V12" />
    <circle cx="9" cy="9" r="2.5" />
    <path d="M9 5.1v1.2M9 11.7v1.2M5.1 9h1.2M11.7 9h1.2" />
  </svg>
);

/** Survey total station on tripod — precision monochrome CAD glyph. */
const SetupRigIcon = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.65}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M6.5 8.8h11" />
    <rect x="8.5" y="5.8" width="7" height="5.8" rx="1.1" />
    <circle cx="12" cy="8.7" r="1.35" />
    <path d="M8.5 12.2h7" />
    <path d="M9.6 12.6 5.8 20.5" />
    <path d="M12 12.6v7.9" />
    <path d="M14.4 12.6l3.8 7.9" />
  </svg>
);

/** Unit-sized simulation marker used by the thin-instance shot buffers. */
const createShotMarkerMesh = (
  scene: Scene,
  name: string,
  shape: ShotMarkerShape = 'stake',
  lineWeight = 1,
): Mesh => {
  if (shape === 'x') {
    // Two flat crossed bars form a painted X lying directly on the ground.
    const paintWidth = 1.4;
    const paintHeight = 0.018;
    const strokeWidth = 0.16 * Math.min(3, Math.max(0.5, lineWeight));
    const bars = [1, -1].map((direction, index) => {
      const bar = MeshBuilder.CreateBox(`${name}-paint-${index}`, {
        width: paintWidth,
        height: paintHeight,
        depth: strokeWidth,
      }, scene);
      bar.rotation.y = direction * Math.PI / 4;
      bar.position.y = paintHeight / 2 + 0.004;
      bar.isPickable = false;
      return bar;
    });
    const merged = Mesh.MergeMeshes(bars, true, true, undefined, false, false);
    const paintedX = merged ?? MeshBuilder.CreateBox(name, {
      width: paintWidth,
      height: paintHeight,
      depth: strokeWidth,
    }, scene);
    paintedX.name = name;
    paintedX.isPickable = false;
    return paintedX;
  }

  const thickness = 0.11 * Math.min(3, Math.max(0.5, lineWeight));
  const width = thickness * 1.1;
  const tipHeight = width * 2.6;
  const shaftHeight = 1.85;
  const tip = MeshBuilder.CreateCylinder(`${name}-tip`, {
    height: tipHeight,
    diameterTop: width,
    diameterBottom: 0,
    tessellation: 4,
  }, scene);
  tip.position.y = tipHeight / 2;
  tip.rotation.y = Math.PI / 4;
  const shaft = MeshBuilder.CreateBox(`${name}-shaft`, {
    width,
    height: shaftHeight,
    depth: width,
  }, scene);
  shaft.position.y = tipHeight + shaftHeight / 2;
  const cap = MeshBuilder.CreateBox(`${name}-cap`, {
    width: width * 1.16,
    height: 0.035,
    depth: width * 1.16,
  }, scene);
  cap.position.y = tipHeight + shaftHeight + 0.0175;
  const merged = Mesh.MergeMeshes([tip, shaft, cap], true, true, undefined, false, false);
  const stake = merged ?? MeshBuilder.CreateBox(name, {
    width,
    height: tipHeight + shaftHeight,
    depth: width,
  }, scene);
  stake.name = name;
  stake.isPickable = false;
  return stake;
};

interface StyledLineSource {
  points: Vector3[];
  color: Color3;
  /** Shot-to-shot distance used by direction-arrow auto scaling. */
  pointSpacing?: number;
}

const LINE_DASH_PATTERN: Record<Exclude<SimulationLineType, 'solid'>, number[]> = {
  dashed: [2.6, 1.7],
  dotted: [0.45, 1.6],
  'dash-dot': [2.6, 1.1, 0.45, 1.1],
};

/** Split a polyline into simulation dash segments while preserving its phase. */
const splitStyledLine = (points: Vector3[], lineType: SimulationLineType, unit: number): Vector3[][] => {
  if (lineType === 'solid' || points.length < 2) return [points];
  const pattern = LINE_DASH_PATTERN[lineType];
  const scale = clamp(unit, 0.02, 200);
  const pieces: Vector3[][] = [];
  let patternIndex = 0;
  let remaining = pattern[0] * scale;
  let drawing = true;
  for (let i = 1; i < points.length; i += 1) {
    const start = points[i - 1];
    const end = points[i];
    const segmentLength = Vector3.Distance(start, end);
    if (segmentLength < 1e-6) continue;
    let travelled = 0;
    let currentStart = start;
    while (travelled < segmentLength - 1e-7 && pieces.length < 20000) {
      const step = Math.min(remaining, segmentLength - travelled);
      const nextTravelled = travelled + step;
      const nextPoint = nextTravelled >= segmentLength - 1e-7
        ? end
        : Vector3.Lerp(start, end, nextTravelled / segmentLength);
      if (drawing && step > 1e-7) pieces.push([currentStart, nextPoint]);
      travelled = nextTravelled;
      currentStart = nextPoint;
      remaining -= step;
      if (remaining <= 1e-7) {
        patternIndex = (patternIndex + 1) % pattern.length;
        drawing = patternIndex % 2 === 0;
        remaining = pattern[patternIndex] * scale;
      }
    }
  }
  return pieces.length > 0 ? pieces : [points];
};

/**
 * Agent-scoped line renderer. Default solid 1px lines keep the cheap
 * LineSystem path; styled simulation lines use GreasedLine for width and
 * per-segment colors.
 */
const createStyledLineMesh = (
  scene: Scene,
  name: string,
  sources: StyledLineSource[],
  options: {
    alpha: number;
    lineType: SimulationLineType;
    lineWeight: number;
    dashUnit: number;
    renderingGroupId?: number;
    /** Depth-buffer bias used by trace ribbons to stop TIN z-fighting. */
    zOffset?: number;
  },
): Mesh | null => {
  const lines: Vector3[][] = [];
  const lineColors: Color3[] = [];
  const vertexColors: Color4[][] = [];
  sources.forEach(source => {
    const pieces = splitStyledLine(source.points, options.lineType, options.dashUnit);
    pieces.forEach(piece => {
      if (piece.length < 2) return;
      lines.push(piece);
      const alphaColor = new Color4(source.color.r, source.color.g, source.color.b, options.alpha);
      vertexColors.push(piece.map(() => alphaColor));
      piece.forEach(() => lineColors.push(source.color));
    });
  });
  if (lines.length === 0) return null;

  const applyDepthBias = (mesh: Mesh) => {
    if (options.zOffset == null) return;
    const material = mesh.material;
    if (!material) return;
    material.zOffset = options.zOffset;
    material.zOffsetUnits = options.zOffset;
  };

  if (options.lineType === 'solid' && options.lineWeight <= 1.01) {
    const mesh = MeshBuilder.CreateLineSystem(name, {
      lines,
      colors: vertexColors,
      useVertexAlpha: true,
    }, scene);
    mesh.isPickable = false;
    mesh.renderingGroupId = options.renderingGroupId ?? 1;
    applyDepthBias(mesh as Mesh);
    return mesh;
  }

  const mesh = CreateGreasedLine(name, { points: lines }, {
    color: Color3.White(),
    colors: lineColors,
    useColors: true,
    width: clamp(options.lineWeight, 0.5, 6),
    sizeAttenuation: true,
    materialType: GreasedLineMeshMaterialType.MATERIAL_TYPE_STANDARD,
  }, scene);
  const material = mesh.material;
  if (material instanceof StandardMaterial) {
    material.alpha = clamp(options.alpha, 0, 1);
    material.disableLighting = true;
    material.backFaceCulling = false;
  }
  mesh.isPickable = false;
  mesh.renderingGroupId = options.renderingGroupId ?? 1;
  applyDepthBias(mesh as Mesh);
  return mesh as Mesh;
};

/**
 * Emissive 0/1 glyph used by the RTK correction stream. Drawn once into a
 * transparent dynamic texture so the digits stay crisp at every billboard
 * scale and read against both dark terrain and bright aerial imagery.
 */
const createBinaryDigitMaterial = (scene: Scene, digit: '0' | '1'): StandardMaterial => {
  const texture = new DynamicTexture(
    `raw-replay-rtk-digit-${digit}-tex`,
    { width: 128, height: 128 },
    scene,
  );
  texture.hasAlpha = true;
  const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 128, 128);
  ctx.font = 'bold 112px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e0f7ff';
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 16;
  ctx.fillText(digit, 64, 68);
  texture.update();
  const material = new StandardMaterial(`raw-replay-rtk-digit-${digit}-mat`, scene);
  material.emissiveTexture = texture;
  material.opacityTexture = texture;
  material.diffuseColor = Color3.Black();
  material.emissiveColor = Color3.White();
  material.specularColor = Color3.Black();
  material.disableLighting = true;
  material.backFaceCulling = false;
  material.alpha = 0.96;
  return material;
};

/** Replay-time age used by simulation TTLs; falls back to shot count when timestamps are absent. */
const observationAgeSeconds = (
  current: RawObservation | undefined,
  reference: RawObservation | undefined,
): number => {
  if (!current || !reference) return 0;
  if (current.fieldTimeMs != null && reference.fieldTimeMs != null) {
    return Math.max(0, (current.fieldTimeMs - reference.fieldTimeMs) / 1000);
  }
  return Math.max(0, current.sequence - reference.sequence);
};

const niceStep = (target: number): number => {
  const safe = Math.max(0.01, target);
  const power = 10 ** Math.floor(Math.log10(safe));
  const normalized = safe / power;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * power;
};

const toColor = (hex: string | undefined, fallback: string): Color3 => {
  if (!hex) return Color3.FromHexString(fallback);
  try {
    return Color3.FromHexString(hex.startsWith('#') ? hex : fallback);
  } catch {
    return Color3.FromHexString(fallback);
  }
};

const equipmentLabel = (equipment: EquipmentKind): string => {
  switch (equipment) {
    case 'total-station':
      return 'Total station';
    case 'gnss-rover':
      return 'GNSS RTK rover';
    case 'gnss-base':
      return 'GNSS base';
    case 'level':
      return 'Digital level';
    default:
      return 'Survey instrument';
  }
};

const setupPalette = [
  '#22d3ee',
  '#f59e0b',
  '#a3e635',
  '#f472b6',
  '#818cf8',
  '#34d399',
  '#fb7185',
  '#38bdf8',
];

/** Single source of truth for trace segment color in every trace color mode. */
const traceColorFor = (
  mode: TraceColorMode,
  observation: RawObservation,
  equipment: EquipmentKind,
  setupIndex: number,
  customColor: string,
  equipmentStyles: RawReplayStyleSettings['traceEquipmentStyles'],
  mapping: WorldMapping3D | null,
): Color3 => {
  if (mode === 'setup') {
    return Color3.FromHexString(setupPalette[setupIndex % setupPalette.length]);
  }
  if (mode === 'elevation') {
    const elevation = observation.elevation;
    const t = mapping && mapping.relief > 0 && elevation != null
      ? clamp((elevation - mapping.minZ) / mapping.relief, 0, 1)
      : 0.5;
    const hc = elevationToHypsometricColor(t);
    return new Color3(hc.r, hc.g, hc.b);
  }
  if (mode === 'custom') return toColor(customColor, '#22d3ee');
  return toColor(traceEquipmentStyleFor(equipmentStyles, equipment).color, '#22d3ee');
};

const defaultRodHeight = (survey: RawSurvey): number => (survey.job.units === 'meter' ? 2 : 6.56);
const defaultInstrumentHeight = (survey: RawSurvey): number => (survey.job.units === 'meter' ? 1.55 : 5.15);

const shortestAngle = (value: number): number => {
  const twoPi = Math.PI * 2;
  return ((value + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
};

const smoothStep = (edge0: number, edge1: number, value: number): number => {
  const t = clamp((value - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

const formatQuadrantBearing = (dE: number, dN: number): string => {
  if (Math.hypot(dE, dN) < 1e-6) return 'N 00°00\'00" E';
  const ns = dN >= 0 ? 'N' : 'S';
  const ew = dE >= 0 ? 'E' : 'W';
  const degTotal = (Math.atan2(Math.abs(dE), Math.abs(dN)) * 180) / Math.PI;
  const deg = Math.floor(degTotal);
  const minFloat = (degTotal - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = Math.round((minFloat - min) * 60);
  return `${ns} ${String(deg).padStart(2, '0')}°${String(min).padStart(2, '0')}'${String(sec).padStart(2, '0')}" ${ew}`;
};

const disposeNode = (node: TransformNode | null) => {
  node?.dispose(false, true);
};

const createMaterial = (
  scene: Scene,
  name: string,
  color: string,
  emissive = 0.12,
  alpha = 1,
): StandardMaterial => {
  const material = new StandardMaterial(name, scene);
  const base = Color3.FromHexString(color);
  material.diffuseColor = base;
  material.emissiveColor = base.scale(emissive);
  material.specularColor = new Color3(0.12, 0.16, 0.18);
  material.alpha = alpha;
  return material;
};

const addStrut = (
  scene: Scene,
  parent: TransformNode,
  name: string,
  from: Vector3,
  to: Vector3,
  radius: number,
  material: Material,
): Mesh => {
  const rail = MeshBuilder.CreateCylinder(name, {
    height: Vector3.Distance(from, to),
    diameter: radius * 2,
    tessellation: 8,
  }, scene);
  rail.parent = parent;
  rail.position = Vector3.Center(from, to);
  rail.rotationQuaternion = null;
  rail.alignWithNormal(to.subtract(from).normalize());
  rail.material = material;
  rail.isPickable = false;
  return rail;
};

const buildTower = (
  scene: Scene,
  parent: TransformNode,
  position: Vector3,
  span: number,
  height: number,
) => {
  const root = new TransformNode('raw-replay-base-tower', scene);
  root.parent = parent;
  root.position = position;

  const kit = getSurveyMaterialKit(scene);
  const steel = kit.hardenedSteel;
  const redSteel = new PBRMaterial('raw-replay-tower-red-pbr', scene);
  redSteel.albedoColor = Color3.FromHexString('#dc2626');
  redSteel.metallic = 0.25;
  redSteel.roughness = 0.36;
  redSteel.bumpTexture = kit.castGrainNormal;
  redSteel.bumpTexture.level = 0.28;
  redSteel.emissiveColor = Color3.FromHexString('#dc2626').scale(0.14);

  const whiteSteel = kit.radomeMatteWhite;
  const darkSteel = kit.castMagnesiumDark;
  const antenna = kit.machinedAluminum;
  const concrete = kit.castAnthracite;

  const baseRadius = Math.max(2.4, span * 0.012);
  const topRadius = Math.max(0.45, span * 0.0025);
  const mastRadius = Math.max(0.12, span * 0.0006);
  const pad = MeshBuilder.CreateCylinder('raw-replay-tower-pad', {
    height: 0.45,
    diameter: baseRadius * 2.8,
    tessellation: 12,
  }, scene);
  pad.parent = root;
  pad.position.y = 0.2;
  pad.material = concrete;
  pad.isPickable = false;

  const bases = [0, 1, 2].map(index => {
    const angle = (index / 3) * Math.PI * 2;
    return new Vector3(Math.cos(angle) * baseRadius, 0.35, Math.sin(angle) * baseRadius);
  });
  const tops = [0, 1, 2].map((_index, arrayIndex) => {
    const angle = (arrayIndex / 3) * Math.PI * 2;
    return new Vector3(Math.cos(angle) * topRadius, height, Math.sin(angle) * topRadius);
  });

  bases.forEach((foot, index) => {
    addStrut(scene, root, `raw-replay-tower-leg-${index}`, foot, tops[index], mastRadius * 1.6, steel);
  });

  const levels = 8;
  for (let level = 1; level <= levels; level += 1) {
    const t = level / levels;
    const radius = baseRadius + (topRadius - baseRadius) * t;
    const y = height * t;
    const bandMat = level >= 6 ? (level % 2 === 0 ? redSteel : whiteSteel) : steel;
    for (let side = 0; side < 3; side += 1) {
      const a = (side / 3) * Math.PI * 2;
      const b = ((side + 1) / 3) * Math.PI * 2;
      const from = new Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius);
      const to = new Vector3(Math.cos(b) * radius, y, Math.sin(b) * radius);
      addStrut(scene, root, `raw-replay-tower-brace-${level}-${side}`, from, to, mastRadius, bandMat);
      if (level < levels) {
        const nextA = new Vector3(
          Math.cos(a) * radius * 0.92,
          height * ((level + 1) / levels),
          Math.sin(a) * radius * 0.92,
        );
        addStrut(
          scene,
          root,
          `raw-replay-tower-diagonal-${level}-${side}`,
          from,
          nextA,
          mastRadius * 0.7,
          darkSteel,
        );
      }
    }
  }

  const head = new Vector3(0, height + 1.4, 0);
  addStrut(scene, root, 'raw-replay-tower-head', new Vector3(0, height, 0), head, mastRadius * 1.3, steel);
  const drum = MeshBuilder.CreateCylinder('raw-replay-tower-drum', {
    height: Math.max(1.2, height * 0.06),
    diameter: Math.max(2.2, span * 0.012),
    tessellation: 16,
  }, scene);
  drum.parent = root;
  drum.position = new Vector3(0, height * 0.78, 0);
  drum.rotation.z = Math.PI / 2;
  drum.material = antenna;
  drum.isPickable = false;

  for (let index = 0; index < 3; index += 1) {
    const angle = (index / 3) * Math.PI * 2;
    const panel = MeshBuilder.CreateBox(`raw-replay-tower-panel-${index}`, {
      width: Math.max(1.2, span * 0.006),
      height: Math.max(4, height * 0.17),
      depth: Math.max(0.3, span * 0.001),
    }, scene);
    panel.parent = root;
    panel.position = new Vector3(
      Math.cos(angle) * (topRadius + 0.75),
      height - Math.max(2, height * 0.1),
      Math.sin(angle) * (topRadius + 0.75),
    );
    panel.rotation.y = -angle;
    panel.material = antenna;
    panel.isPickable = false;
  }

  const beacon = MeshBuilder.CreateSphere('raw-replay-tower-beacon', { diameter: Math.max(0.7, span * 0.004), segments: 8 }, scene);
  beacon.parent = root;
  beacon.position = head.add(new Vector3(0, 0.7, 0));
  const beaconMaterial = new StandardMaterial('raw-replay-tower-beacon-mat', scene);
  beaconMaterial.emissiveColor = new Color3(0.96, 0.18, 0.14);
  beaconMaterial.disableLighting = true;
  beacon.material = beaconMaterial;
  beacon.isPickable = false;

  return {
    root,
    topPosition: position.add(head),
    anchor: new Vector3(position.x, position.y + height + Math.max(5, span * 0.025), position.z),
  };
};

export default function RawReplayScene({
  survey,
  base,
  playhead,
  playheadProgress = 1,
  equipmentOverride,
  showProjectLines,
  showSurveyLines = true,
  showTraverse,
  showSightRays,
  showTower,
  showTin,
  showTinWireframe = false,
  showContours = true,
  includeSurfaceOutliers = false,
  showGrid = true,
  gridSpacing = 1,
  gridOpacity = 1,
  showEquipment = true,
  showPoints = true,
  showBasemap = false,
  showVegetation = true,
  showTrees = false,
  showWildlife = true,
  vegetationMode = 'sam-geo',
  onVegetationStats,
  basemapType = 'naip',
  basemapOpacity = 0.82,
  groundOpacity = 1,
  aiGroundUpscaleEnabled = false,
  aiGroundUpscaleDataUrl = null,
  aiGroundUpscaleRequestId = 0,
  onAiGroundUpscaleComplete,
  onAiGroundUpscaleError,
  instrumentOpacity = 1,
  verticalExaggeration = 1,
  equipmentScaleMode = 'true',
  onEquipmentScaleModeChange,
  motionMode = 'glide',
  pointLabelMode = 'recent',
  traceColorMode = 'custom',
  styleSettings = DEFAULT_RAW_REPLAY_STYLE,
  showAtmosphere = true,
  showClouds = true,
  sightRayMode = 'live',
  cameraFollowMode = 'free',
  onCameraFollowModeChange,
  onStyleSettingsChange,
  active3DTool = 'select',
  onActive3DToolChange,
  focusShotSignal = 0,
  onFocusCurrentShot,
  projectPoints,
  projectLines,
  tinSurfaces,
  contourGenerations = EMPTY_CONTOUR_GENS,
  contourLabels = EMPTY_CONTOUR_LABELS,
  centerlines = EMPTY_CENTERLINES,
  boundaryFiles = EMPTY_BOUNDARIES,
  hatches = EMPTY_HATCHES,
  rasterUnderlays = EMPTY_UNDERLAYS,
  textAnnotations = EMPTY_TEXT_ANNOTS,
  settings,
  onRequestProjection,
  onMapStatusChange,
  onAddPoint,
  onAddLine,
  nextAvailablePointNumber = 1000,
  leftRail = false,
  sceneContext = null,
  contextLayers = DEFAULT_CONTEXT_LAYERS,
}: RawReplaySceneProps) {
  const leftOverlayClass = leftRail ? 'left-56' : 'left-3';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  const cameraRef = useRef<ArcRotateCamera | null>(null);

  // Persistent Scene Roots (never destroyed on playhead tick!)
  const staticRootRef = useRef<TransformNode | null>(null);
  const basemapRootRef = useRef<TransformNode | null>(null);
  const equipmentRootRef = useRef<TransformNode | null>(null);
  const authoringRootRef = useRef<TransformNode | null>(null);

  // Reusable Equipment Rigs (updated in-place at 60 FPS)
  const tsRigRef = useRef<ArticulatedTotalStationRig | null>(null);
  const prismPoleRigRef = useRef<ArticulatedPrismPoleRig | null>(null);
  const gnssRoverRigRef = useRef<ArticulatedGnssRoverRig | null>(null);
  const gnssBaseRigRef = useRef<ArticulatedGnssBaseRig | null>(null);
  const satelliteSkyRef = useRef<SatelliteSkyRig | null>(null);
  const celestialSkyRef = useRef<CelestialSkyRig | null>(null);
  const baseRigAnchorRef = useRef<Vector3 | null>(null);
  const sunLightRef = useRef<DirectionalLight | null>(null);
  const hemiLightRef = useRef<HemisphericLight | null>(null);
  const rimLightRef = useRef<DirectionalLight | null>(null);
  /** Unscaled indirect-light levels, rescaled live by the global illumination slider. */
  const indirectLightBaseRef = useRef({
    hemiIntensity: 0.86,
    ambientColor: new Color3(0.35, 0.42, 0.48),
  });
  /** Indirect light multiplier; the sun, rim and shadows stay direct. */
  const globalIlluminationRef = useRef(1);
  globalIlluminationRef.current = clamp(styleSettings.globalIllumination ?? 1, 0, 2);
  const shadowGeneratorRef = useRef<ShadowGenerator | null>(null);
  const contextLayerRef = useRef<ContextSceneLayer | null>(null);
  const [contextRenderError, setContextRenderError] = useState<string | null>(null);
  const activeSightRayMeshRef = useRef<Mesh | null>(null);
  const activeSightRayKeyRef = useRef<string>('');
  const activeSightRayStartedAtRef = useRef<number>(0);
  const activeTraceLeadMeshRef = useRef<Mesh | null>(null);
  const progressiveTraceMeshesRef = useRef<Mesh[]>([]);
  const progressiveTraceKeyRef = useRef<string>('');
  const rtkLinkMeshRef = useRef<LinesMesh | null>(null);
  const rtkDigitsRef = useRef<Array<{ mesh: Mesh; phase: number }>>([]);
  /** Static simulation layers that honor a post-shot TTL. */
  const timedLayersRef = useRef<Array<{
    mesh: Mesh;
    key: 'project' | 'contours' | 'grid' | 'traverse';
  }>>([]);
  const lastShotAtRef = useRef(0);
  const snapMarkerMeshRef = useRef<Mesh | null>(null);

  // Thin-instance point pools, split by recorded shot kind.
  const pastStakePointsRef = useRef<Mesh | null>(null);
  const futureStakePointsRef = useRef<Mesh | null>(null);
  const pastPaintPointsRef = useRef<Mesh | null>(null);
  const futurePaintPointsRef = useRef<Mesh | null>(null);
  const traverseGlowMaterialRef = useRef<StandardMaterial | null>(null);
  const traverseCoreMaterialRef = useRef<StandardMaterial | null>(null);
  const tinMeshesRef = useRef<Array<{ mesh: Mesh; minE: number; maxE: number; minN: number; maxN: number }>>([]);
  const basemapTextureRef = useRef<DynamicTexture | null>(null);
  /** Last successfully loaded tile composite, kept for texture swaps. */
  const basemapCompositeRef = useRef<BasemapCompositeResult | null>(null);
  /** Decoded AI texture canvas and the data URL it came from. */
  const aiGroundTextureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const aiGroundTextureDataUrlRef = useRef<string | null>(null);
  const aiGroundUpscaleEnabledRef = useRef(aiGroundUpscaleEnabled);
  aiGroundUpscaleEnabledRef.current = aiGroundUpscaleEnabled;
  const aiGroundUpscaleDataUrlRef = useRef(aiGroundUpscaleDataUrl);
  aiGroundUpscaleDataUrlRef.current = aiGroundUpscaleDataUrl;
  const aiGroundUpscaleCallbacksRef = useRef({ onComplete: onAiGroundUpscaleComplete, onError: onAiGroundUpscaleError });
  aiGroundUpscaleCallbacksRef.current = { onComplete: onAiGroundUpscaleComplete, onError: onAiGroundUpscaleError };
  /** Dark fallback ground. Hidden when imagery is draped on a TIN mesh. */
  const groundMeshRef = useRef<Mesh | null>(null);
  /** Latest opacity for async basemap/TIN builds that finish after a slider move. */
  const groundOpacityRef = useRef(groundOpacity);
  groundOpacityRef.current = groundOpacity;
  const vegetationRootRef = useRef<TransformNode | null>(null);
  const onVegetationStatsRef = useRef<RawReplaySceneProps['onVegetationStats']>(onVegetationStats);
  onVegetationStatsRef.current = onVegetationStats;
  const animalSimRef = useRef<AnimalSimulationEngine | null>(null);
  const animalRendererRef = useRef<AnimalSceneRenderer | null>(null);
  const animalPerchesRef = useRef<HabitatPerchNode[]>([]);
  const activePoleGroundPosRef = useRef<Vector3 | null>(null);
  const activeSetupGroundPosRef = useRef<Vector3 | null>(null);
  const skyPhaseRef = useRef<SkyState['skyPhase']>('day');
  const weatherPrecipRef = useRef(0);
  const holidayThemeRef = useRef<HolidayTheme>(getHolidayTheme());
  const showWildlifeRef = useRef(showWildlife);
  showWildlifeRef.current = showWildlife;

  useEffect(() => {
    const syncHolidayTheme = () => {
      holidayThemeRef.current = getHolidayTheme();
    };
    syncHolidayTheme();
    window.addEventListener('storage', syncHolidayTheme);
    return () => window.removeEventListener('storage', syncHolidayTheme);
  }, []);
  const dataCollectorFocusRef = useRef(false);
  const prismCollectorScreenRef = useRef<Mesh | null>(null);
  const gnssCollectorScreenRef = useRef<Mesh | null>(null);
  const activeCollectorScreenRef = useRef<Mesh | null>(null);
  const lastTabletRepaintRef = useRef(0);

  const pointWorldRef = useRef<PointWorld[]>([]);
  const traceGapSurveyRef = useRef<RawSurvey | null>(null);
  const traceGapBreaksRef = useRef<Set<number>>(new Set());
  const traceGapVersionRef = useRef(0);
  const snapCandidatesRef = useRef<SnapCandidate3D[]>([]);
  const worldRef = useRef<WorldMapping3D | null>(null);
  const samplerRef = useRef<FastTinSampler | null>(null);

  // Camera control refs
  const cameraViewRef = useRef<((target: Vector3, radius: number, alpha?: number, beta?: number) => void) | null>(null);
  /** Turn the free camera toward a sky body when its readout chip is clicked. */
  const lookAtSkyRef = useRef<((azimuthDeg: number, altitudeDeg: number) => void) | null>(null);
  const frameCameraRef = useRef<(() => void) | null>(null);
  const toggleOrthoRef = useRef<(() => void) | null>(null);
  const setProjectionModeActionRef = useRef<((mode: ViewProjectionMode) => void) | null>(null);
  const enterOverviewRef = useRef<(() => void) | null>(null);
  const faceViewRef = useRef<((face: RawReplayViewFace) => void) | null>(null);
  const stepViewFaceRef = useRef<((direction: 'up' | 'down' | 'left' | 'right') => void) | null>(null);
  const viewCube3DRef = useRef<ViewCube3DRig | null>(null);
  const viewCubeDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    zone: ViewCubeZone;
    moved: boolean;
  } | null>(null);
  const projectionModeRef = useRef<ViewProjectionMode>('perspective');
  const lastAlignedZoneRef = useRef<ViewCubeZone | null>(HOME_VIEW_ZONE);
  const spinOverviewRef = useRef<((radians: number) => void) | null>(null);
  const northUpRef = useRef<(() => void) | null>(null);
  /** True while the camera is locked to the orthographic plan overview. */
  const overviewModeRef = useRef(false);
  const dragRef = useRef<DragState | null>(null);
  /** Pointer Lock tracking for center-locked mouse look in Free Fly / Walk mode. */
  const pointerLockedRef = useRef(false);
  const ignoreNextLockedMoveRef = useRef(false);
  const lastPointerUnlockAtRef = useRef(0);
  const requestFlyPointerLockRef = useRef<(() => void) | null>(null);
  const exitFlyPointerLockRef = useRef<(() => void) | null>(null);
  const spacePressedRef = useRef(false);
  /** Keys held for free-fly (WASD + Q/E and their speed modifiers). */
  const flyKeysRef = useRef<Set<string>>(new Set());
  /**
   * Instrument POV travel, 0..1:
   *  0.0  = camera parked behind the tripod looking over the instrument at the prism pole.
   *  0.55 = camera has slid onto the telescope eyepiece, looking straight down the sight axis.
   *  1.0  = 30x optical magnification through the telescope with the illuminated reticle.
   */
  const instrumentScopeZoomRef = useRef<number>(0.16);
  const instrumentScopeSmoothRef = useRef<number>(0.16);
  /** User zoom multiplier applied to the auto-fit follow distance (0.85 = tight full-pole, unbounded wide). */
  const followZoomFactorRef = useRef(1);
  /** Persisted default auto-follow zoom, restored on every camera-mode change. */
  const followZoomDefaultRef = useRef(1);
  /** Persisted fly/walk speed multiplier, read inside the render loop. */
  const flySpeedRef = useRef(1);
  /** Persistent world-space pan offset from the auto-framed pole anchor. */
  const followPanOffsetRef = useRef(new Vector3(0, 0, 0));
  /** Leashed, softly damped follow focus so playback reads smoothly without drifting. */
  const followTargetSmoothRef = useRef(new Vector3(0, 0, 0));
  const followTargetReadyRef = useRef(false);
  const followRadiusClampRef = useRef({ min: 0.1, max: 150000 });
  const baseRadiusLimitsRef = useRef({ lower: 1, upper: 150000 });
  /** Projection mode to restore when the orthographic scope view is left. */
  const scopeProjectionRef = useRef<number | null>(null);
  const lastScopeHudSyncRef = useRef<number>(0);
  /** Camera mode actually applied this frame (GNSS POV falls back to Follow Pole). */
  const effectiveCameraModeRef = useRef<CameraFollowMode>('free');

  // Live animation refs read inside scene.onBeforeRenderObservable (zero React re-renders needed)
  const liveStateRef = useRef({
    survey,
    playhead,
    playheadProgress,
    equipmentOverride,
    showEquipment,
    showSurveyLines,
    showSightRays,
    sightRayMode,
    equipmentScaleMode,
    motionMode,
    cameraFollowMode,
    pointLabelMode,
    pointSize: styleSettings.pointSize,
    traceColorMode,
    traceGlow: styleSettings.traceGlow,
    traceTail: styleSettings.traceTail,
    traceColor: styleSettings.traceColor,
    traceLineType: styleSettings.traceLineType,
    traceLineWeight: styleSettings.traceLineWeight,
    traceTtl: styleSettings.traceTtl,
    traceEquipmentStyles: styleSettings.traceEquipmentStyles,
    traceArrows: styleSettings.traceArrows,
    traceArrowSpacing: styleSettings.traceArrowSpacing,
    traceArrowStyle: styleSettings.traceArrowStyle,
    traceArrowScale: styleSettings.traceArrowScale,
    traceArrowAutoScale: styleSettings.traceArrowAutoScale,
    rayColor: styleSettings.rayColor,
    rayLineType: styleSettings.rayLineType,
    rayLineWeight: styleSettings.rayLineWeight,
    rayTtl: styleSettings.rayTtl,
    projectTtl: styleSettings.projectTtl,
    contourTtl: styleSettings.contourTtl,
    gridTtl: styleSettings.gridTtl,
    traverseTtl: styleSettings.traverseTtl,
    labelTtl: styleSettings.labelTtl,
    active3DTool,
  });
  liveStateRef.current = {
    survey,
    playhead,
    playheadProgress,
    equipmentOverride,
    showEquipment,
    showSurveyLines,
    showSightRays,
    sightRayMode,
    equipmentScaleMode,
    motionMode,
    cameraFollowMode,
    pointLabelMode,
    pointSize: styleSettings.pointSize,
    traceColorMode,
    traceGlow: styleSettings.traceGlow,
    traceTail: styleSettings.traceTail,
    traceColor: styleSettings.traceColor,
    traceLineType: styleSettings.traceLineType,
    traceLineWeight: styleSettings.traceLineWeight,
    traceTtl: styleSettings.traceTtl,
    traceEquipmentStyles: styleSettings.traceEquipmentStyles,
    traceArrows: styleSettings.traceArrows,
    traceArrowSpacing: styleSettings.traceArrowSpacing,
    traceArrowStyle: styleSettings.traceArrowStyle,
    traceArrowScale: styleSettings.traceArrowScale,
    traceArrowAutoScale: styleSettings.traceArrowAutoScale,
    rayColor: styleSettings.rayColor,
    rayLineType: styleSettings.rayLineType,
    rayLineWeight: styleSettings.rayLineWeight,
    rayTtl: styleSettings.rayTtl,
    projectTtl: styleSettings.projectTtl,
    contourTtl: styleSettings.contourTtl,
    gridTtl: styleSettings.gridTtl,
    traverseTtl: styleSettings.traverseTtl,
    labelTtl: styleSettings.labelTtl,
    active3DTool,
  };

  // HTML Label Overlay refs
  const currentLabelRef = useRef<HTMLDivElement | null>(null);
  const setupLabelRef = useRef<HTMLDivElement | null>(null);
  const towerLabelRef = useRef<HTMLDivElement | null>(null);
  const currentPointRef = useRef<Vector3 | null>(null);
  const currentSetupRef = useRef<Vector3 | null>(null);
  const towerAnchorRef = useRef<Vector3 | null>(null);
  const towerTopPosRef = useRef<Vector3 | null>(null);
  const framedSurveyRef = useRef<string | null>(null);
  const lastInstanceKeyRef = useRef<string>('');

  const [fatalError, setFatalError] = useState<string | null>(null);
  const [vegetationSource, setVegetationSource] = useState<VegetationMapSource | null>(null);
  const [dataCollectorFocus, setDataCollectorFocus] = useState(false);
  /** Live auto-follow zoom multiplier (1 = auto-fit framing). */
  const [followZoom, setFollowZoom] = useState(1);
  /** Free-camera locomotion sub-mode: hover/fly or walk the TIN at eye height. */
  const [walkMode, setWalkMode] = useState(false);
  const walkModeRef = useRef(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [projectionMode, setProjectionMode] = useState<ViewProjectionMode>('perspective');
  const [isOrtho, setIsOrtho] = useState(false);
  const [overviewMode, setOverviewMode] = useState(false);
  const [activeViewFace, setActiveViewFace] = useState<ViewCubeZone | null>(HOME_VIEW_ZONE);
  const [projectionMenuOpen, setProjectionMenuOpen] = useState(false);
  const projectionMenuRef = useRef<HTMLDivElement | null>(null);
  const projectionMenuCloseTimerRef = useRef<number | null>(null);
  const [cameraToolsOpen, setCameraToolsOpen] = useState(false);
  const cameraToolsRef = useRef<HTMLDivElement | null>(null);
  const cameraToolsCloseTimerRef = useRef<number | null>(null);
  const [setupToolsOpen, setSetupToolsOpen] = useState(false);
  const setupToolsRef = useRef<HTMLDivElement | null>(null);
  const setupToolsCloseTimerRef = useRef<number | null>(null);
  const [surfaceReviewOpen, setSurfaceReviewOpen] = useState(false);
  const [surfaceReviewPlaneZ, setSurfaceReviewPlaneZ] = useState(0);
  const [surfaceReviewWeight, setSurfaceReviewWeight] = useState(0.35);
  const [surfaceReviewExcluded, setSurfaceReviewExcluded] = useState<Set<number>>(() => new Set());
  const [surfaceReviewRemoved, setSurfaceReviewRemoved] = useState(0);
  const surfaceReviewHullMeshRef = useRef<Mesh | null>(null);
  const surfaceReviewBandUpperMeshRef = useRef<Mesh | null>(null);
  const surfaceReviewBandLowerMeshRef = useRef<Mesh | null>(null);
  const surfaceReviewPoseRef = useRef<((planeZ: number) => void) | null>(null);
  const surfaceReviewPlaneZRef = useRef(0);
  const surfaceReviewOpenRef = useRef(false);
  const surfaceReviewExcludedRef = useRef<Set<number>>(new Set());
  const surfaceReviewUndoRef = useRef<Set<number> | null>(null);
  const surfaceReviewBandRef = useRef(1);
  const surfaceReviewDragRef = useRef<{ startY: number; startZ: number; moved: boolean } | null>(null);
  const surfaceReviewApplyRef = useRef<((low: number, high: number) => number) | null>(null);
  const surfaceReviewRangeRef = useRef<{ minZ: number; maxZ: number } | null>(null);

  // A locked plan belongs to the free camera; Follow Pole and POV take over.
  useEffect(() => {
    if (cameraFollowMode === 'free' || !overviewModeRef.current) return;
    overviewModeRef.current = false;
    setOverviewMode(false);
  }, [cameraFollowMode]);

  const [basemapStatus, setBasemapStatus] = useState<string | null>(null);
  const [basemapProgress, setBasemapProgress] = useState<{ completed: number; total: number; label: string } | null>(null);

  // The header Map button is the one map-status surface. Report the 3D loader
  // through it rather than drawing a second progress card over the viewport.
  const rawMapStatus = useMemo(
    () => resolveRawReplayMapStatus({
      showBasemap,
      basemapType,
      status: basemapStatus,
      progress: basemapProgress,
    }),
    [showBasemap, basemapType, basemapStatus, basemapProgress],
  );
  useEffect(() => {
    onMapStatusChange?.(rawMapStatus);
  }, [onMapStatusChange, rawMapStatus]);
  useEffect(() => () => {
    onMapStatusChange?.(null);
  }, [onMapStatusChange]);
  const [scopeHud, setScopeHud] = useState<{
    active: boolean;
    inScope: boolean;
    magnification: number;
    azDeg: number;
    zaDeg: number;
    slopeDist: number;
    horizDist: number;
    hi: number;
    hr: number;
    targetLabel: string;
    equipmentType: 'prism' | 'gnss';
  } | null>(null);
  const [cursorCoords, setCursorCoords] = useState<{ e: number; n: number; z: number; snapLabel?: string } | null>(null);

  const surfaceElevationReport = useMemo(
    () => analyzeSurfaceElevations(survey.observations, survey.job.units),
    [survey],
  );
  const flaggedSurfaceSequences = useMemo(
    () => new Set(surfaceElevationReport.issues.map(issue => issue.sequence)),
    [surfaceElevationReport],
  );

  // Shots deliberately omitted from the generated surface. They still replay:
  // the pole tip stays on the surface and the collector marks the shot as cut.
  const surfaceCutSequences = useMemo(() => {
    const cut = new Set<number>();
    survey.observations.forEach(observation => {
      if (surfaceReviewExcluded.has(observation.sequence)) {
        cut.add(observation.sequence);
      } else if (!includeSurfaceOutliers && flaggedSurfaceSequences.has(observation.sequence)) {
        cut.add(observation.sequence);
      }
    });
    return cut;
  }, [survey, surfaceReviewExcluded, flaggedSurfaceSequences, includeSurfaceOutliers]);
  const surfaceCutSequencesRef = useRef<Set<number>>(new Set());
  const surfaceRevisionRef = useRef(0);
  useEffect(() => {
    surfaceCutSequencesRef.current = surfaceCutSequences;
  }, [surfaceCutSequences]);

  // Excluded shots stay in the TIN footprint so the mesh always exists under
  // the pole tip. Their outlier height is replaced by an inverse-distance
  // average of the nearest kept shots, which keeps the patch continuous.
  const surfaceFootprintModel = useMemo(() => {
    const base: Array<{
      sequence: number;
      easting: number;
      northing: number;
      elevation: number;
      pointNumber?: string;
      description?: string;
    }> = [];
    const cuts: Array<{
      sequence: number;
      easting: number;
      northing: number;
      pointNumber?: string;
      description?: string;
    }> = [];
    const seen = new Set<string>();
    survey.observations.forEach(observation => {
      const easting = observation.easting;
      const northing = observation.northing;
      if (easting == null || northing == null || !Number.isFinite(easting) || !Number.isFinite(northing)) return;
      if (surfaceCutSequences.has(observation.sequence)) {
        cuts.push({
          sequence: observation.sequence,
          easting,
          northing,
          pointNumber: observation.pointNumber,
          description: observation.description,
        });
        return;
      }
      const elevation = includeSurfaceOutliers
        ? observation.rawElevation ?? observation.elevation
        : observation.elevation;
      if (elevation == null || !Number.isFinite(elevation) || elevation <= -9000) return;
      const key = `${easting.toFixed(4)}|${northing.toFixed(4)}`;
      if (seen.has(key)) return;
      seen.add(key);
      base.push({
        sequence: observation.sequence,
        easting,
        northing,
        elevation,
        pointNumber: observation.pointNumber,
        description: observation.description,
      });
    });

    const sortedElevations = base.map(point => point.elevation).sort((a, b) => a - b);
    const fallback = sortedElevations.length > 0
      ? sortedElevations[Math.floor(sortedElevations.length * 0.5)]
      : (survey.bounds?.minZ ?? 0);
    const cutElevations = new Map<number, number>();
    cuts.forEach(point => {
      cutElevations.set(point.sequence, neighborAverageElevation(point, base, fallback));
    });
    return { base, cuts, cutElevations, fallback };
  }, [survey, surfaceCutSequences, includeSurfaceOutliers]);

  const surfaceCutElevationsRef = useRef<Map<number, number>>(new Map());
  useEffect(() => {
    surfaceCutElevationsRef.current = surfaceFootprintModel.cutElevations;
  }, [surfaceFootprintModel]);

  // Footprint of the raw shots: the terrain apron carries the basemap from this
  // outline out to the padded map extent, and the dashed boundary traces it.
  // The boundary is draped onto the drawn ground, not the raw hull heights.
  const surveyFootprint = useMemo(
    () => rawReplaySurveyFootprint(survey.observations),
    [survey],
  );
  const surveyFootprintBounds = useMemo<[number, number, number, number] | null>(() => {
    if (surveyFootprint.length < 3) return null;
    let minE = Number.POSITIVE_INFINITY;
    let maxE = Number.NEGATIVE_INFINITY;
    let minN = Number.POSITIVE_INFINITY;
    let maxN = Number.NEGATIVE_INFINITY;
    for (const point of surveyFootprint) {
      minE = Math.min(minE, point.easting);
      maxE = Math.max(maxE, point.easting);
      minN = Math.min(minN, point.northing);
      maxN = Math.max(maxN, point.northing);
    }
    return [minE, minN, maxE, maxN];
  }, [surveyFootprint]);
  const surveyAverageElevation = useMemo(
    () => rawReplayAverageElevation(survey.observations),
    [survey],
  );

  // Review trimming is local to this survey. A new upload starts clean.
  useEffect(() => {
    surfaceReviewUndoRef.current = null;
    setSurfaceReviewExcluded(new Set());
    setSurfaceReviewRemoved(0);
    setSurfaceReviewOpen(false);
    overviewModeRef.current = false;
    setOverviewMode(false);
  }, [survey.parsedAt]);

  useEffect(() => {
    surfaceReviewOpenRef.current = surfaceReviewOpen;
  }, [surfaceReviewOpen]);
  useEffect(() => {
    surfaceReviewPlaneZRef.current = surfaceReviewPlaneZ;
  }, [surfaceReviewPlaneZ]);
  useEffect(() => {
    surfaceReviewExcludedRef.current = surfaceReviewExcluded;
  }, [surfaceReviewExcluded]);

  // Existing TINs win unless the review hull is open, in which case the raw
  // shot surface is deliberately rebuilt so height sweeps are visible.
  const surfaceTinSurfaces = useMemo<TinSurface[]>(() => {
    const projectSurfaces = tinSurfaces.filter(tin =>
      !tin.hidden && tin.vertices.length >= 3 && tin.triangles.length > 0,
    );
    if (!surfaceReviewOpen && projectSurfaces.length > 0) return projectSurfaces;

    const points: SurveyPoint[] = surfaceFootprintModel.base.map(point => ({
      pointNumber: point.pointNumber ?? `RR-${point.sequence}`,
      easting: point.easting,
      northing: point.northing,
      elevation: point.elevation,
      description: point.description,
    }));
    const seen = new Set(points.map(point => `${point.easting.toFixed(4)}|${point.northing.toFixed(4)}`));
    surfaceFootprintModel.cuts.forEach(point => {
      const elevation = surfaceFootprintModel.cutElevations.get(point.sequence);
      if (elevation == null) return;
      const key = `${point.easting.toFixed(4)}|${point.northing.toFixed(4)}`;
      if (seen.has(key)) return;
      seen.add(key);
      points.push({
        pointNumber: point.pointNumber ?? `RR-${point.sequence}`,
        easting: point.easting,
        northing: point.northing,
        elevation,
        description: point.description,
      });
    });

    if (points.length < 3) return [];
    try {
      const pointTin = buildTinFromPoints(points, {
        name: `${survey.job.name ?? survey.fileName} ${surfaceReviewOpen ? 'review' : 'point'} surface`,
        color: surfaceReviewOpen ? '#fbbf24' : '#22d3ee',
      });
      return pointTin ? [pointTin] : [];
    } catch (error) {
      console.warn('[RawReplay] Survey point surface could not be built.', error);
      return [];
    }
  }, [survey, tinSurfaces, surfaceReviewOpen, surfaceFootprintModel]);

  const surfaceReviewAllCandidates = useMemo(() => {
    const points: Array<{ sequence: number; elevation: number }> = [];
    survey.observations.forEach(observation => {
      if (!includeSurfaceOutliers && flaggedSurfaceSequences.has(observation.sequence)) return;
      const elevation = includeSurfaceOutliers
        ? observation.rawElevation ?? observation.elevation
        : observation.elevation;
      if (
        observation.easting == null || observation.northing == null
        || elevation == null || !Number.isFinite(elevation) || elevation <= -9000
      ) return;
      points.push({ sequence: observation.sequence, elevation });
    });
    return points;
  }, [survey, flaggedSurfaceSequences, includeSurfaceOutliers]);

  const surfaceReviewStats = useMemo(() => {
    if (surfaceReviewAllCandidates.length === 0) return null;
    const elevations = surfaceReviewAllCandidates
      .map(point => point.elevation)
      .sort((a, b) => a - b);
    return {
      minZ: elevations[0],
      maxZ: elevations[elevations.length - 1],
      medianZ: elevations[Math.floor(elevations.length / 2)],
    };
  }, [surfaceReviewAllCandidates]);
  const surfaceReviewPad = surfaceReviewStats
    ? Math.max(1, (surfaceReviewStats.maxZ - surfaceReviewStats.minZ) * 0.15)
    : 1;
  const surfaceReviewSliderStep = surfaceReviewStats
    ? Math.max(0.01, (surfaceReviewStats.maxZ - surfaceReviewStats.minZ + surfaceReviewPad * 2) / 500)
    : 0.01;

  const surfaceReviewCandidates = useMemo(
    () => surfaceReviewAllCandidates.filter(point => !surfaceReviewExcluded.has(point.sequence)),
    [surfaceReviewAllCandidates, surfaceReviewExcluded],
  );

  // Cheap stable fingerprint so the thin-instance point buffer rebuilds when a
  // sweep hides points, even if the set size stays the same after undo+retrim.
  const surfaceReviewExclusionKey = useMemo(
    () => Array.from(surfaceReviewExcluded).sort((a, b) => a - b).join(','),
    [surfaceReviewExcluded],
  );

  const surfaceReviewBandUnits = useMemo(() => {
    if (!surfaceReviewStats) return 1;
    const range = Math.max(0.01, surfaceReviewStats.maxZ - surfaceReviewStats.minZ);
    return Math.max(0.25, range * (0.012 + surfaceReviewWeight * 0.13));
  }, [surfaceReviewStats, surfaceReviewWeight]);
  useEffect(() => {
    surfaceReviewBandRef.current = surfaceReviewBandUnits;
  }, [surfaceReviewBandUnits]);

  useEffect(() => {
    surfaceReviewRangeRef.current = surfaceReviewStats
      ? { minZ: surfaceReviewStats.minZ, maxZ: surfaceReviewStats.maxZ }
      : null;
  }, [surfaceReviewStats]);

  useEffect(() => {
    if (!surfaceReviewOpen || !surfaceReviewStats) return;
    setSurfaceReviewPlaneZ(previous => (
      previous >= surfaceReviewStats.minZ && previous <= surfaceReviewStats.maxZ
        ? previous
        : surfaceReviewStats.medianZ
    ));
    onCameraFollowModeChange?.('free');
    const timer = window.setTimeout(() => {
      // A docked overview keeps its locked plan; never frame it back to the
      // isometric review angle.
      if (overviewModeRef.current) {
        enterOverviewRef.current?.();
        return;
      }
      const mapping = worldRef.current;
      const span = mapping?.span ?? 0;
      if (mapping && span > 0) {
        // Open wide enough that the whole review hull and its edges are
        // visible before the user starts dragging.
        cameraViewRef.current?.(
          new Vector3(0, mapping.relief * mapping.verticalExaggeration * 0.25, 0),
          Math.max(36, span * 1.7),
          -Math.PI / 4,
          0.96,
        );
      } else {
        frameCameraRef.current?.();
      }
    }, 90);
    return () => window.clearTimeout(timer);
  }, [surfaceReviewOpen, surfaceReviewStats, onCameraFollowModeChange]);

  // The review surface is a hull, not a flat plane: its vertices are the review
  // mesh, so at the survey's median elevation it sits exactly on the surface and
  // flattens linearly toward a horizontal sheet as it is pulled up or down.
  // The delete band is the same hull offset to the top and bottom of the band.
  const poseSurfaceReviewHull = useCallback((planeZ: number) => {
    const mapping = worldRef.current;
    if (!mapping || !surfaceReviewStats || !Number.isFinite(planeZ)) return;
    const vExag = mapping.verticalExaggeration;
    const pullUp = Math.max(0.001, surfaceReviewStats.maxZ + surfaceReviewPad - surfaceReviewStats.medianZ);
    const pullDown = Math.max(0.001, surfaceReviewStats.medianZ - (surfaceReviewStats.minZ - surfaceReviewPad));
    const pull = clamp(
      Math.abs(planeZ - surfaceReviewStats.medianZ)
        / (planeZ >= surfaceReviewStats.medianZ ? pullUp : pullDown),
      0,
      1,
    );
    // Never squash to a true zero scale: a singular world matrix breaks picking
    // exactly when the hull is flat and therefore the easiest thing to grab.
    const shape = Math.max(0.0015, 1 - pull);
    const baseY = -mapping.originZ * vExag * shape
      + (planeZ - mapping.originZ) * vExag * pull;
    const place = (mesh: Mesh | null, offsetY: number) => {
      if (!mesh) return;
      mesh.position.set(-mapping.originE, baseY + offsetY, -mapping.originN);
      mesh.scaling.set(1, vExag * shape, 1);
    };
    const bandY = Math.max(0.05, surfaceReviewBandRef.current) * vExag;
    place(surfaceReviewHullMeshRef.current, 0);
    place(surfaceReviewBandUpperMeshRef.current, bandY);
    place(surfaceReviewBandLowerMeshRef.current, -bandY);
  }, [surfaceReviewStats, surfaceReviewPad]);

  useEffect(() => {
    surfaceReviewPoseRef.current = poseSurfaceReviewHull;
  }, [poseSurfaceReviewHull]);

  useEffect(() => {
    surfaceReviewApplyRef.current = (low, high) => {
      const targets = surfaceReviewCandidates.filter(
        point => point.elevation >= low && point.elevation <= high,
      );
      if (targets.length === 0) return 0;
      surfaceReviewUndoRef.current = new Set(surfaceReviewExcludedRef.current);
      setSurfaceReviewExcluded(previous => {
        const next = new Set(previous);
        targets.forEach(point => next.add(point.sequence));
        return next;
      });
      setSurfaceReviewRemoved(targets.length);
      return targets.length;
    };
  }, [surfaceReviewCandidates]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!surfaceReviewOpen || !scene || !sceneReady) return;
    const tin = surfaceTinSurfaces.find(
      surface => !surface.hidden && surface.vertices.length >= 3 && surface.triangles.length > 0,
    );
    if (!tin) return;

    const positions: number[] = [];
    tin.vertices.forEach(vertex => {
      positions.push(vertex.easting, vertex.elevation, vertex.northing);
    });
    const indices: number[] = [];
    tin.triangles.forEach(([i0, i1, i2]) => {
      if (i0 < tin.vertices.length && i1 < tin.vertices.length && i2 < tin.vertices.length) {
        indices.push(i0, i1, i2);
      }
    });
    if (indices.length === 0) return;
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);

    // Hull vertices stay in survey coordinates (x = easting, y = elevation,
    // z = northing). Posing them is a mesh transform, so dragging only writes
    // scale/position and never rebuilds the vertex buffer.
    const buildHullMesh = (
      name: string,
      alpha: number,
      emissive: Color3,
      pickable: boolean,
    ) => {
      const mesh = new Mesh(name, scene);
      const data = new VertexData();
      data.positions = positions.slice();
      data.indices = indices.slice();
      data.normals = normals.slice();
      data.applyToMesh(mesh, false);
      mesh.isPickable = pickable;
      mesh.renderingGroupId = 2;
      const material = new StandardMaterial(`${name}-mat`, scene);
      material.diffuseColor = new Color3(1, 0.72, 0.2);
      material.emissiveColor = emissive;
      material.specularColor = Color3.Black();
      material.disableLighting = true;
      material.alpha = alpha;
      material.backFaceCulling = false;
      material.zOffset = -6;
      mesh.material = material;
      return mesh;
    };

    const hull = buildHullMesh(
      'raw-replay-surface-review-hull',
      0.22,
      new Color3(0.55, 0.32, 0.03),
      true,
    );
    hull.metadata = { rawReplaySurfaceReviewHull: true };
    surfaceReviewHullMeshRef.current = hull;
    surfaceReviewBandUpperMeshRef.current = buildHullMesh(
      'raw-replay-surface-review-band-upper',
      0.07,
      new Color3(0.3, 0.14, 0.01),
      false,
    );
    surfaceReviewBandLowerMeshRef.current = buildHullMesh(
      'raw-replay-surface-review-band-lower',
      0.07,
      new Color3(0.3, 0.14, 0.01),
      false,
    );
    surfaceReviewPoseRef.current?.(surfaceReviewPlaneZRef.current);

    return () => {
      surfaceReviewHullMeshRef.current?.dispose(false, true);
      surfaceReviewBandUpperMeshRef.current?.dispose(false, true);
      surfaceReviewBandLowerMeshRef.current?.dispose(false, true);
      surfaceReviewHullMeshRef.current = null;
      surfaceReviewBandUpperMeshRef.current = null;
      surfaceReviewBandLowerMeshRef.current = null;
    };
  }, [surfaceReviewOpen, sceneReady, surfaceTinSurfaces]);

  useEffect(() => {
    if (!surfaceReviewOpen) return;
    poseSurfaceReviewHull(surfaceReviewPlaneZ);
  }, [
    surfaceReviewOpen,
    surfaceReviewPlaneZ,
    surfaceReviewBandUnits,
    surfaceTinSurfaces,
    poseSurfaceReviewHull,
  ]);

  /** Apply the file's sun altitude/azimuth and historical weather to the scene. */
  const applySkyLighting = useCallback((
    sky: SkyState,
    scene: Scene,
    weather?: HistoricalWeather | null,
    weatherEffectsEnabled = true,
  ) => {
    const altitude = sky.sunAltitudeDeg;
    const globalIllumination = globalIlluminationRef.current;
    const daylight = clamp((altitude + 6) / 18, 0, 1);
    const overcast = clamp(weather?.overcast ?? 0, 0, 1);
    const precipitation = clamp(weather?.precipitationIntensity ?? 0, 0, 1);
    const horizon = sky.horizonColor;
    // The sky dome, sun and stars stay visible even when weather effects are
    // switched off; only fog/cloud/precipitation layers are affected.
    scene.clearColor = new Color4(horizon.r, horizon.g, horizon.b, 1);

    const az = sky.sunAzimuthDeg * (Math.PI / 180);
    const alt = altitude * (Math.PI / 180);
    const sunDirection = new Vector3(
      -Math.sin(az) * Math.cos(alt),
      -Math.sin(alt),
      -Math.cos(az) * Math.cos(alt),
    ).normalize();

    const sun = sunLightRef.current;
    if (sun) {
      sun.direction = sunDirection;
      sun.intensity = (0.06 + daylight * 1.55) * (1 - overcast * 0.55);
      // A below-horizon sun still has a direction and would keep rendering a
      // shadow map lit from underneath. At night that projects a large false
      // shadow across the ground; only cast when the sun is actually up.
      sun.shadowEnabled = altitude > 0.5;
      sun.diffuse = Color3.Lerp(new Color3(1, 0.55, 0.32), new Color3(1, 0.98, 0.93), daylight);
      sun.specular = sun.diffuse;
    }
    const hemi = hemiLightRef.current;
    if (hemi) {
      const hemiIntensity = (0.20 + daylight * 0.78) * (1 - overcast * 0.25);
      indirectLightBaseRef.current.hemiIntensity = hemiIntensity;
      hemi.intensity = hemiIntensity * globalIllumination;
      const dayHemi = Color3.Lerp(new Color3(0.36, 0.38, 0.48), new Color3(0.72, 0.84, 1), daylight);
      hemi.diffuse = Color3.Lerp(dayHemi, new Color3(0.55, 0.58, 0.62), overcast);
      hemi.groundColor = Color3.Lerp(new Color3(0.07, 0.08, 0.12), new Color3(0.22, 0.26, 0.30), daylight);
    }
    const rim = rimLightRef.current;
    if (rim) rim.intensity = (0.08 + daylight * 0.5) * (1 - overcast * 0.35);
    const shadow = shadowGeneratorRef.current;
    if (shadow) shadow.darkness = 0.16 + daylight * 0.24;
    const ambientColor = Color3.Lerp(new Color3(0.12, 0.14, 0.18), new Color3(0.35, 0.42, 0.48), daylight);
    indirectLightBaseRef.current.ambientColor = ambientColor;
    scene.ambientColor = ambientColor.scale(globalIllumination);
    scene.environmentIntensity = BASE_ENVIRONMENT_INTENSITY * globalIllumination;

    // Aerial perspective ties the terrain edge into the sky. The sky and cloud
    // materials opt out of fog so their gradients stay crisp. The atmosphere
    // toggle suppresses fog without hiding the sky itself.
    scene.fogEnabled = weatherEffectsEnabled;
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogColor = horizon;
    const visibilityFog = weather?.visibilityM != null
      ? clamp(1.8 / Math.max(120, weather.visibilityM), 0.00003, 0.0009)
      : 0;
    scene.fogDensity = clamp(
      Math.max(0.00008 + overcast * 0.00022 + precipitation * 0.0003, visibilityFog),
      0.00006,
      0.0014,
    );
  }, []);
  const [hoverQuickView, setHoverQuickView] = useState<HoverQuickView | null>(null);
  /** Screen-space tooltip anchor while the generated review boundary is hovered. */
  const [boundaryHover, setBoundaryHover] = useState<{ x: number; y: number } | null>(null);
  /** World-space polyline of the generated review boundary, for screen-space hit testing. */
  const surveyBoundaryPointsRef = useRef<Vector3[]>([]);
  const [skyState, setSkyState] = useState<SkyState | null>(null);
  const [weatherState, setWeatherState] = useState<HistoricalWeather | null>(null);
  skyPhaseRef.current = skyState?.skyPhase ?? 'day';
  weatherPrecipRef.current = showClouds ? (weatherState?.precipitationIntensity ?? 0) : 0;
  const [weatherStatus, setWeatherStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
  const [inspectedEntity, setInspectedEntity] = useState<InspectedEntity3D | null>(null);
  const [measureStart, setMeasureStart] = useState<MeasureResult3D['from'] | null>(null);
  const [measureResult, setMeasureResult] = useState<MeasureResult3D | null>(null);
  const [pendingPointDraft, setPendingPointDraft] = useState<{
    easting: number;
    northing: number;
    elevation: number;
    pointNumber: string;
    description: string;
  } | null>(null);
  const [polylineVertices, setPolylineVertices] = useState<Array<{
    easting: number;
    northing: number;
    elevation: number;
    pointNumber?: string;
    worldPos: Vector3;
  }>>([]);
  const hoveredSnapRef = useRef<SnapCandidate3D | null>(null);

  // ── 1. Boot Babylon WebGL2 Engine & Persistent Equipment Rigs ──────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let engine: Engine | null = null;

    try {
      engine = new Engine(canvas, true, {
        preserveDrawingBuffer: true,
        stencil: true,
        antialias: true,
        powerPreference: 'high-performance',
      }, true);
    } catch (error) {
      setFatalError(error instanceof Error ? error.message : 'WebGL 2 is not available in this browser.');
      return;
    }

    if (disposed) {
      engine.dispose();
      return;
    }

    const activeEngine = engine;
    const scene = new Scene(activeEngine);
    scene.clearColor = new Color4(0.024, 0.043, 0.067, 1);
    scene.ambientColor = new Color3(0.35, 0.42, 0.48);
    // Overlays live in rendering groups 1..3 so they draw after the scene.
    // Babylon clears the depth buffer between groups by default, which let
    // trace lines, rays, and markers show through terrain and instruments.
    // Keep one depth buffer across groups so opaque geometry still occludes them.
    [1, 2, 3].forEach(group => scene.setRenderingAutoClearDepthStencil(group, false));

    const camera = new ArcRotateCamera(
      'raw-replay-camera',
      -Math.PI / 4,
      0.96,
      140,
      new Vector3(0, 0, 0),
      scene,
    );
    camera.minZ = 0.5;
    camera.maxZ = 50000;
    camera.lowerBetaLimit = BASE_LOWER_BETA_LIMIT;
    camera.upperBetaLimit = BASE_UPPER_BETA_LIMIT;
    camera.lowerRadiusLimit = 1;
    camera.upperRadiusLimit = 150000;
    camera.inertia = 0;
    camera.inputs.clear();

    // A real mesh view cube, rendered above the scene in group 3 and anchored
    // each frame to the top-right of the view. It is not part of the world or
    // the terrain, so it remains legible at every zoom level.
    viewCube3DRef.current = createViewCube3D(scene);

    const hemi = new HemisphericLight('raw-replay-hemi', new Vector3(0.2, 1, 0.15), scene);
    hemi.intensity = 0.86;
    hemi.groundColor = new Color3(0.14, 0.19, 0.25);
    const sun = new DirectionalLight('raw-replay-sun', new Vector3(-0.48, -0.82, 0.36), scene);
    sun.intensity = 1.25;
    sun.diffuse = new Color3(1, 0.98, 0.93);
    sun.specular = new Color3(1, 0.99, 0.96);
    const rim = new DirectionalLight('raw-replay-rim', new Vector3(0.62, -0.42, -0.66), scene);
    rim.intensity = 0.58;
    rim.diffuse = new Color3(0.72, 0.88, 1.0);
    rim.specular = new Color3(0.78, 0.92, 1.0);
    sunLightRef.current = sun;
    hemiLightRef.current = hemi;
    rimLightRef.current = rim;

    // The sun's direction and shadow frustum are driven by the recorded field
    // time below. Use PCF instead of BlurESM so wide survey elevation ranges
    // can never overflow HalfFloat exp() into NaN whiteout/blackout on PBR rigs.
    const shadowGenerator = new ShadowGenerator(2048, sun);
    shadowGenerator.usePercentageCloserFiltering = true;
    shadowGenerator.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    shadowGenerator.transparencyShadow = true;
    shadowGenerator.darkness = 0.32;
    shadowGenerator.bias = 0.0015;
    shadowGenerator.normalBias = 0.02;
    shadowGeneratorRef.current = shadowGenerator;

    const envCube = createSurveyEnvironmentCubeTexture(scene);
    if (envCube) {
      scene.environmentTexture = envCube;
      scene.environmentIntensity = BASE_ENVIRONMENT_INTENSITY;
    }
    // Filmic exposure/contrast makes the sun shadow stage read instead of
    // washing out against the flat aerial imagery.
    configureCinematicLighting(scene);

    // Create persistent Equipment Root and Rigs ONCE
    const eqRoot = new TransformNode('raw-replay-equipment-root', scene);
    equipmentRootRef.current = eqRoot;
    tsRigRef.current = createTotalStationRig(scene, eqRoot);
    prismPoleRigRef.current = createSurveyPoleRig(scene, eqRoot);
    gnssRoverRigRef.current = createGnssRoverRig(scene, eqRoot);
    gnssBaseRigRef.current = createGnssBaseRig(scene, eqRoot);
    satelliteSkyRef.current = createSatelliteSkyRig(scene, survey.fileName);

    // Follow Pole can lock onto the LandSurv.ai data-collector screen.
    prismCollectorScreenRef.current = scene.getMeshByName('prism-tablet-landsurv-screen') as Mesh | null;
    gnssCollectorScreenRef.current = scene.getMeshByName('gnss-tablet-landsurv-screen') as Mesh | null;
    [prismCollectorScreenRef.current, gnssCollectorScreenRef.current].forEach(screen => {
      if (!screen) return;
      screen.isPickable = true;
      screen.metadata = { ...(screen.metadata ?? {}), rawReplayDataCollector: true };
    });

    // Equipment casts real sun shadows onto the terrain without self-shadowing
    // against a site-wide shadow map (1-3 ft/texel), and stays exempt from
    // sub-mesh frustum culling when jumping between shots or scaling non-uniformly.
    const registerEquipmentMeshes = (node: TransformNode) => {
      const generator = shadowGeneratorRef.current;
      node.getChildMeshes().forEach(mesh => {
        mesh.receiveShadows = false;
        mesh.alwaysSelectAsActiveMesh = true;
        generator?.addShadowCaster(mesh, true);
      });
    };
    registerEquipmentMeshes(eqRoot);

    // Binary-correction stream for the tower -> rover RTK link. The glyph pool
    // is created once and repositioned each frame; the link line itself is
    // updated in place so it cannot drop a frame and flicker.
    const digitMaterials = [
      createBinaryDigitMaterial(scene, '0'),
      createBinaryDigitMaterial(scene, '1'),
    ];
    const digitPattern = '10110100111010';
    rtkDigitsRef.current = digitPattern.split('').map((digit, index) => {
      const mesh = MeshBuilder.CreatePlane(`raw-replay-rtk-digit-${index}`, { size: 1 }, scene);
      mesh.parent = eqRoot;
      mesh.material = digitMaterials[digit === '1' ? 1 : 0];
      mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
      mesh.isPickable = false;
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.renderingGroupId = 2;
      mesh.setEnabled(false);
      return { mesh, phase: index / digitPattern.length };
    });

    const snapMarker = MeshBuilder.CreateTorus('raw-replay-snap-marker', {
      diameter: 1.0,
      thickness: 0.12,
      tessellation: 24,
    }, scene);
    snapMarker.parent = eqRoot;
    const snapMat = createMaterial(scene, 'raw-replay-snap-mat', '#10b981', 0.95);
    snapMat.disableLighting = true;
    snapMarker.material = snapMat;
    snapMarker.isPickable = false;
    snapMarker.setEnabled(false);
    snapMarkerMeshRef.current = snapMarker;

    sceneRef.current = scene;
    cameraRef.current = camera;

    let targetAlpha = camera.alpha;
    let targetBeta = camera.beta;
    let targetRadius = camera.radius;
    let targetTarget = camera.getTarget().clone();
    // Eye-anchored free-fly state: keeps the eye steady during mouse-look
    // damping and smoothly integrates WASD/QE velocity from rest to rest.
    let freeLookActive = false;
    const freeEye = camera.position.clone();
    const flyVelocity = Vector3.Zero();

    const syncFreeLookEye = () => {
      if (freeLookActive) return;
      freeLookActive = true;
      freeEye.copyFrom(camera.position);
    };

    const resetFreeLook = (clearVelocity = true) => {
      freeLookActive = false;
      if (clearVelocity) flyVelocity.setAll(0);
    };

    const requestFlyPointerLock = () => {
      if (disposed || overviewModeRef.current) return;
      const tool = liveStateRef.current.active3DTool;
      if (tool !== 'select' && tool !== 'orbit') return;
      if (typeof document !== 'undefined' && document.pointerLockElement === canvas) return;
      if (typeof canvas.requestPointerLock !== 'function') return;
      try {
        const maybePromise = canvas.requestPointerLock() as unknown;
        if (maybePromise && typeof (maybePromise as Promise<unknown>).catch === 'function') {
          (maybePromise as Promise<unknown>).catch(() => {});
        }
      } catch {
        // Environments that restrict Pointer Lock fall back cleanly to drag-look.
      }
    };

    const exitFlyPointerLock = () => {
      if (typeof document === 'undefined') return;
      if (document.pointerLockElement === canvas && typeof document.exitPointerLock === 'function') {
        try {
          document.exitPointerLock();
        } catch {
          // Ignore exit errors during teardown.
        }
      }
    };

    requestFlyPointerLockRef.current = requestFlyPointerLock;
    exitFlyPointerLockRef.current = exitFlyPointerLock;

    cameraViewRef.current = (nextTarget, radius, alpha, beta) => {
      resetFreeLook();
      targetTarget = nextTarget.clone();
      targetRadius = clamp(radius, camera.lowerRadiusLimit ?? 1, camera.upperRadiusLimit ?? 150000);
      followZoomFactorRef.current = 1;
      followPanOffsetRef.current.setAll(0);
      followTargetReadyRef.current = false;
      if (alpha != null) targetAlpha = alpha;
      if (beta != null) targetBeta = clamp(beta, BASE_LOWER_BETA_LIMIT, BASE_UPPER_BETA_LIMIT);
    };
    const leaveOverview = () => {
      if (!overviewModeRef.current) return;
      overviewModeRef.current = false;
      setOverviewMode(false);
    };

    const switchToFreeCamera = () => {
      if (liveStateRef.current.cameraFollowMode === 'free') return true;
      if (!onCameraFollowModeChange) return false;
      onCameraFollowModeChange('free');
      return true;
    };

    const ensureCenteredSitePivot = (forceRecenter = false) => {
      // Walking owns the eye position; recentering the orbital pivot here would
      // teleport the walker when a ViewCube face or named view is selected.
      if (walkModeRef.current) return;
      const mapping = worldRef.current;
      if (!mapping) return;
      const siteCenter = new Vector3(0, mapping.relief * mapping.verticalExaggeration * 0.25, 0);
      if (forceRecenter || Vector3.Distance(targetTarget, siteCenter) > Math.max(12, mapping.span * 0.72)) {
        targetTarget = siteCenter;
      }
    };

    const syncOrthoBounds = (inScopeLens = false) => {
      if (camera.mode !== Camera.ORTHOGRAPHIC_CAMERA) return;
      const w = Math.max(1, activeEngine.getRenderWidth());
      const h = Math.max(1, activeEngine.getRenderHeight());
      const aspect = w / h;
      const halfH = Math.max(0.25, camera.radius * Math.tan(camera.fov / 2));
      const halfW = halfH * aspect;
      camera.orthoTop = halfH;
      camera.orthoBottom = -halfH;
      camera.orthoLeft = -halfW;
      camera.orthoRight = halfW;
      if (!inScopeLens) {
        const span = Math.max(250, worldRef.current?.span ?? 500);
        // Scale orthographic depth bounds down when zoomed close to a 1:1 pole or
        // data collector so 24-bit depth resolution never collapses to ~5 mm quanta
        // and causes sub-millimetre chassis/bezel/button parts to Z-fight!
        const closeOrthoHalfDepth = Math.max(24, camera.radius * 24);
        const siteOrthoHalfDepth = Math.max(2500, span * 6);
        const halfDepth = camera.radius < span * 0.25
          ? Math.min(siteOrthoHalfDepth, closeOrthoHalfDepth)
          : siteOrthoHalfDepth;
        camera.minZ = -halfDepth;
        camera.maxZ = Math.max(halfDepth * 2, camera.radius * 32);
      }
    };

    const applyZoneProjection = (zoneOrOrbit: ViewCubeZone | 'orbit') => {
      if (overviewModeRef.current) {
        camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
        setIsOrtho(true);
        syncOrthoBounds(false);
        return;
      }
      const nextProj = resolveProjectionForZone(projectionModeRef.current, zoneOrOrbit);
      const wantOrtho = nextProj === 'orthographic';
      camera.mode = wantOrtho ? Camera.ORTHOGRAPHIC_CAMERA : Camera.PERSPECTIVE_CAMERA;
      setIsOrtho(wantOrtho);
      if (wantOrtho) {
        syncOrthoBounds(false);
      } else {
        const span = Math.max(10, worldRef.current?.span ?? 200);
        camera.minZ = Math.max(0.25, span * 0.0005);
      }
    };

    lookAtSkyRef.current = (azimuthDeg, altitudeDeg) => {
      const currentCamera = cameraRef.current;
      if (!currentCamera) return;
      if (!switchToFreeCamera()) return;
      leaveOverview();
      const az = azimuthDeg * (Math.PI / 180);
      const alt = altitudeDeg * (Math.PI / 180);
      const direction = new Vector3(
        Math.sin(az) * Math.cos(alt),
        Math.sin(alt),
        Math.cos(az) * Math.cos(alt),
      );
      // Keep the eye exactly where it is and put the orbit target on the body.
      const radius = Math.max(24, Math.min(targetRadius, currentCamera.upperRadiusLimit ?? targetRadius));
      const eye = currentCamera.position.clone();
      const target = eye.add(direction.scale(radius));
      const alpha = Math.atan2(-direction.z, -direction.x);
      const beta = Math.acos(clamp(-direction.y, -1, 1));
      applyZoneProjection('orbit');
      cameraViewRef.current?.(target, radius, alpha, beta);
    };

    faceViewRef.current = face => {
      const zone: ViewCubeZone = face === 'iso' ? HOME_VIEW_ZONE : face;
      const wasTracking = liveStateRef.current.cameraFollowMode !== 'free';
      if (!switchToFreeCamera()) return;
      leaveOverview();
      if (!walkModeRef.current) resetFreeLook();
      ensureCenteredSitePivot(wasTracking);
      const angles = resolveViewCubeAngles(zone, targetAlpha);
      targetAlpha = angles.alpha;
      targetBeta = clamp(angles.beta, BASE_LOWER_BETA_LIMIT, BASE_UPPER_BETA_LIMIT);
      applyZoneProjection(zone);
      lastAlignedZoneRef.current = zone;
      setActiveViewFace(zone);
      viewCube3DRef.current?.setActiveFace(zone);
    };

    stepViewFaceRef.current = direction => {
      const wasTracking = liveStateRef.current.cameraFollowMode !== 'free';
      if (!switchToFreeCamera()) return;
      leaveOverview();
      if (!walkModeRef.current) resetFreeLook();
      ensureCenteredSitePivot(wasTracking);
      const next = stepPrincipalFace(direction, targetAlpha, targetBeta);
      targetAlpha = next.alpha;
      targetBeta = clamp(next.beta, BASE_LOWER_BETA_LIMIT, BASE_UPPER_BETA_LIMIT);
      applyZoneProjection(next.zone);
      lastAlignedZoneRef.current = next.zone;
      setActiveViewFace(next.zone);
      viewCube3DRef.current?.setActiveFace(next.zone);
    };

    enterOverviewRef.current = () => {
      // Locked orthographic plan used by the Surface Review A2UI tool.
      if (!switchToFreeCamera()) return;
      exitFlyPointerLock();
      resetFreeLook();
      if (walkModeRef.current) {
        walkModeRef.current = false;
        setWalkMode(false);
      }
      camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
      setIsOrtho(true);
      overviewModeRef.current = true;
      setOverviewMode(true);
      lastAlignedZoneRef.current = 'top';
      setActiveViewFace('top');
      viewCube3DRef.current?.setActiveFace('top');
      frameCameraRef.current?.();
      targetAlpha = -Math.PI / 2;
      targetBeta = BASE_LOWER_BETA_LIMIT;
      syncOrthoBounds(false);
    };
    spinOverviewRef.current = (radians: number) => {
      if (!overviewModeRef.current && !walkModeRef.current) resetFreeLook();
      targetAlpha += radians;
    };
    northUpRef.current = () => {
      if (!overviewModeRef.current && !walkModeRef.current) resetFreeLook();
      targetAlpha = -Math.PI / 2;
    };
    setProjectionModeActionRef.current = (nextMode: ViewProjectionMode) => {
      projectionModeRef.current = nextMode;
      setProjectionMode(nextMode);
      if (nextMode !== 'orthographic') leaveOverview();
      const currentAligned = detectAlignedViewCubeZone(targetAlpha, targetBeta) ?? 'orbit';
      applyZoneProjection(currentAligned);
    };
    toggleOrthoRef.current = () => {
      const nextMode: ViewProjectionMode = projectionModeRef.current === 'orthographic'
        ? 'perspective'
        : 'orthographic';
      setProjectionModeActionRef.current?.(nextMode);
    };

    const setRtkStreamEnabled = (enabled: boolean) => {
      rtkLinkMeshRef.current?.setEnabled(enabled);
      rtkDigitsRef.current.forEach(entry => entry.mesh.setEnabled(enabled));
    };

    // 60 FPS Camera Damping, Equipment Animation, Follow Modes, Scope Lens & Label Projection
    scene.onBeforeRenderObservable.add(() => {
      const dt = Math.min(64, activeEngine.getDeltaTime());
      const ease = 1 - Math.exp(-dt / 42);
      const state = liveStateRef.current;
      const mapping = worldRef.current;

      // Post-shot TTLs for static simulation layers. Defaults are 0 (persist),
      // so this never changes the normal drawing view unless the user opts in.
      const secondsSinceShot = (performance.now() - lastShotAtRef.current) / 1000;
      const ttlByLayer: Record<'project' | 'contours' | 'grid' | 'traverse', number> = {
        project: state.projectTtl,
        contours: state.contourTtl,
        grid: state.gridTtl,
        traverse: state.traverseTtl,
      };
      timedLayersRef.current.forEach(({ mesh, key }) => {
        const ttl = ttlByLayer[key];
        const alive = ttl <= 0 || secondsSinceShot <= ttl;
        mesh.setEnabled(alive);
        mesh.visibility = alive && ttl > 0
          ? clamp(1 - (secondsSinceShot - ttl) / 0.35, 0, 1)
          : 1;
      });
      const sampler = samplerRef.current;
      const projectUnitsPerMeter = state.survey.job.units === 'meter' ? 1 : 3.28084;
      const walkEyeHeight = state.survey.job.units === 'meter' ? 1.7 : 5.6;
      const surfaceYAtWorld = (worldX: number, worldZ: number): number | null => {
        if (!mapping) return null;
        const elevation = sampler?.sample(
          worldX + mapping.originE,
          worldZ + mapping.originN,
        ) ?? mapping.minZ;
        return (elevation - mapping.originZ) * mapping.verticalExaggeration;
      };

      // The coarse horizon ring hides near eye level; the inner DEM stays.
      const contextLayer = contextLayerRef.current;
      const activeCamera = cameraRef.current;
      if (contextLayer && activeCamera && mapping) {
        const groundY = surfaceYAtWorld(activeCamera.position.x, activeCamera.position.z);
        if (groundY != null) {
          const unitsPerMeter = state.survey.job.units === 'meter' ? 1 : 3.28084;
          const aglMeters = (activeCamera.position.y - groundY)
            / Math.max(1e-6, mapping.verticalExaggeration * unitsPerMeter);
          contextLayer.updateCameraAgl(aglMeters);
        }
      }

      // Update Articulated Equipment Rigs in-place at 60 FPS
      const observations = state.survey.observations;
      const obsCount = observations.length;
      const idx = clamp(state.playhead, 0, Math.max(0, obsCount - 1));
      const obs = observations[idx];
      const prevObs = idx > 0 ? observations[idx - 1] : undefined;
      const setup = obs ? state.survey.setups.find(s => s.id === obs.setupId) : undefined;
      const equipment: EquipmentKind = state.equipmentOverride === 'auto'
        ? (setup?.equipment ?? 'unknown')
        : state.equipmentOverride;

      // Travel-gap breaks depend only on the survey. Cache them for this
      // 60 FPS loop and share the set with the live lead and glide logic.
      if (traceGapSurveyRef.current !== state.survey) {
        traceGapSurveyRef.current = state.survey;
        traceGapBreaksRef.current = findTraceGapBreaks(state.survey.observations);
        traceGapVersionRef.current += 1;
      }
      const traceGapBreaks = traceGapBreaksRef.current;

      // ── Live survey trace: strictly past shots, never pre-rendered ahead of the pole.
      const traceWorld = pointWorldRef.current;
      if (!state.showSurveyLines || traceWorld.length < 2 || !mapping || !obs) {
        progressiveTraceMeshesRef.current.forEach(mesh => mesh.setEnabled(false));
      } else {
        const traceKey = [
          state.survey.fileName,
          state.survey.parsedAt,
          idx,
          traceGapVersionRef.current,
          state.traceColorMode,
          state.traceColor,
          JSON.stringify(state.traceEquipmentStyles),
          state.traceArrows ? 'arrows' : 'none',
          state.traceArrowSpacing.toFixed(2),
          state.traceArrowStyle,
          state.traceArrowScale.toFixed(2),
          state.traceArrowAutoScale ? 'auto' : 'fixed',
          state.traceLineType,
          state.traceLineWeight.toFixed(2),
          state.traceTtl.toFixed(2),
          state.traceGlow.toFixed(2),
          state.traceTail,
          state.pointSize.toFixed(2),
          mapping.originE.toFixed(2),
          mapping.originN.toFixed(2),
          mapping.span.toFixed(2),
          mapping.verticalExaggeration,
          surfaceRevisionRef.current,
        ].join('|');
        if (progressiveTraceKeyRef.current !== traceKey) {
          progressiveTraceKeyRef.current = traceKey;
          progressiveTraceMeshesRef.current.forEach(mesh => mesh.dispose());
          progressiveTraceMeshesRef.current = [];

          const currentSequence = obs.sequence;
          const past = traceWorld.filter(point => point.observation.sequence < currentSequence);
          const maxTailSegments = Math.max(1, Math.round(state.traceTail));
          const start = Math.max(1, past.length - maxTailSegments);
          const traceGroups = new Map<string, { style: RawReplayTraceEquipmentStyle; sources: StyledLineSource[] }>();
          const setupOrder = new Map(state.survey.setups.map((setupItem, order) => [setupItem.id, order]));
          const setupMap = new Map(state.survey.setups.map(setupItem => [setupItem.id, setupItem]));
          const traceAlpha = clamp(0.18 + state.traceGlow * 0.72, 0.1, 1);
          // Same lift as the painted ground X: the trace terminates on the
          // marker's world anchor, not above it.
          const traceHover = groundXMarkerLift(mapping.span, state.pointSize);

          for (let i = start; i < past.length; i++) {
            const prevPoint = past[i - 1];
            const currPoint = past[i];
            if (!prevPoint || !currPoint) continue;
            if (state.traceTtl > 0 && observationAgeSeconds(obs, currPoint.observation) > state.traceTtl) continue;
            if (traceGapBreaks.has(currPoint.observation.sequence)) continue;
            if (Vector3.Distance(prevPoint.position, currPoint.position) < mapping.span * 0.00003) continue;

            const setupItem = setupMap.get(currPoint.observation.setupId);
            const equipment = setupItem?.equipment ?? 'unknown';
            const style = state.traceColorMode === 'equipment'
              ? traceEquipmentStyleFor(state.traceEquipmentStyles, equipment)
              : {
                  color: state.traceColor,
                  lineType: state.traceLineType,
                  lineWeight: state.traceLineWeight,
                };
            const groupKey = state.traceColorMode === 'equipment' ? equipment : 'all';
            const group = traceGroups.get(groupKey) ?? { style, sources: [] as StyledLineSource[] };
            const fromEasting = prevPoint.observation.easting;
            const fromNorthing = prevPoint.observation.northing;
            const toEasting = currPoint.observation.easting;
            const toNorthing = currPoint.observation.northing;
            if (fromEasting == null || fromNorthing == null || toEasting == null || toNorthing == null) continue;
            group.sources.push({
              points: buildSurfaceHuggingSegment(
                sampler,
                mapping,
                { easting: fromEasting, northing: fromNorthing, world: prevPoint.position },
                { easting: toEasting, northing: toNorthing, world: currPoint.position },
                traceHover,
              ),
              pointSpacing: Math.hypot(
                currPoint.position.x - prevPoint.position.x,
                currPoint.position.z - prevPoint.position.z,
              ),
              color: traceColorFor(
                state.traceColorMode,
                currPoint.observation,
                equipment,
                setupOrder.get(currPoint.observation.setupId) ?? 0,
                state.traceColor,
                state.traceEquipmentStyles,
                mapping,
              ),
            });
            traceGroups.set(groupKey, group);
          }

          const drapeArrowPoint = (point: Vector3): Vector3 => {
            if (!sampler?.hasTin) return point;
            const surveyPoint = mapping.toSurvey(point);
            const elevation = sampler.sample(surveyPoint.easting, surveyPoint.northing);
            if (elevation == null) return point;
            const normal = sampler.resolveNormal(
              surveyPoint.easting,
              surveyPoint.northing,
              mapping.verticalExaggeration,
            ) ?? Vector3.Up();
            return mapping.toWorld(surveyPoint.easting, surveyPoint.northing, elevation)
              .add(normal.scale(traceHover));
          };

          if (equipmentRootRef.current) {
            traceGroups.forEach((group, groupKey) => {
              if (group.sources.length === 0) return;
              const liveTrace = createStyledLineMesh(scene, `raw-replay-live-survey-trace-${groupKey}`, group.sources, {
                alpha: traceAlpha,
                lineType: group.style.lineType,
                lineWeight: group.style.lineWeight,
                dashUnit: Math.max(0.15, mapping.span * 0.0035),
                // The X markers are painted in group 2; drawing the trace in
                // group 3 keeps the line visible all the way to the centre
                // of the X instead of being covered by its orange arms.
                renderingGroupId: 3,
                zOffset: -3,
              });
              if (liveTrace) {
                liveTrace.parent = equipmentRootRef.current;
                progressiveTraceMeshesRef.current.push(liveTrace);
              }
              const arrowSources = state.traceArrows
                ? buildTraceDirectionArrows(group.sources, {
                    spacing: state.traceArrowSpacing,
                    armLength: clamp(
                      state.traceArrowSpacing * 0.3,
                      Math.max(0.35, mapping.span * 0.004),
                      mapping.span * 0.03,
                    ),
                    style: state.traceArrowStyle,
                    scale: state.traceArrowScale,
                    autoScale: state.traceArrowAutoScale,
                    drape: drapeArrowPoint,
                    drapeSegments: 6,
                  })
                : [];
              if (arrowSources.length > 0) {
                const directionArrows = createStyledLineMesh(
                  scene,
                  `raw-replay-live-survey-arrows-${groupKey}`,
                  arrowSources,
                  {
                    alpha: Math.min(1, traceAlpha + 0.08),
                    lineType: 'solid',
                    lineWeight: Math.max(group.style.lineWeight, 1.6),
                    dashUnit: 0.1,
                    renderingGroupId: 3,
                    zOffset: -4,
                  },
                );
                if (directionArrows) {
                  directionArrows.parent = equipmentRootRef.current;
                  progressiveTraceMeshesRef.current.push(directionArrows);
                }
              }
            });
          }
        }
        progressiveTraceMeshesRef.current.forEach(mesh => mesh.setEnabled(true));
      }

      const tsRig = tsRigRef.current;
      const prismRig = prismPoleRigRef.current;
      const gnssRig = gnssRoverRigRef.current;

      if (!mapping || !obs || obs.easting == null || obs.northing == null || !state.showEquipment) {
        tsRig?.root.setEnabled(false);
        prismRig?.root.setEnabled(false);
        gnssRig?.root.setEnabled(false);
        gnssBaseRigRef.current?.root.setEnabled(false);
        activeCollectorScreenRef.current = null;
        satelliteSkyRef.current?.setEnabled(false);
        activeSightRayMeshRef.current?.setEnabled(false);
        activeSightRayKeyRef.current = '';
        activeSightRayStartedAtRef.current = 0;
        activeTraceLeadMeshRef.current?.setEnabled(false);
        setRtkStreamEnabled(false);
        currentPointRef.current = null;
        currentSetupRef.current = null;
        activePoleGroundPosRef.current = null;
        activeSetupGroundPosRef.current = null;
        camera.fov = 0.8;
        if (performance.now() - lastScopeHudSyncRef.current > 180) {
          lastScopeHudSyncRef.current = performance.now();
          setScopeHud(prev => (prev ? null : prev));
        }
      } else {
        const obsSurfaceCut = surfaceCutSequencesRef.current.has(obs.sequence);
        const obsCutSurfaceZ = obsSurfaceCut && sampler?.hasTin
          ? sampler.sample(obs.easting, obs.northing)
          : null;
        const zCurr = obsCutSurfaceZ
          ?? (obsSurfaceCut ? surfaceCutElevationsRef.current.get(obs.sequence) : undefined)
          ?? (sampler
            ? sampler.resolveElevation(obs.elevation, obs.easting, obs.northing, 0)
            : (obs.rawElevation ?? obs.elevation ?? mapping.originZ));
        // Graphic-only clamp: when a recorded shot sits below the TIN, the pole
        // tip rests on the surface instead of sinking through it. The observation
        // elevation and every readout remain untouched.
        const surfaceAtShot = sampler?.sample(obs.easting, obs.northing);
        const targetShotPos = mapping.toWorld(
          obs.easting,
          obs.northing,
          clampPoleTipToSurface(zCurr, surfaceAtShot),
        );

        let interpShotPos = targetShotPos;
        let fromPos: Vector3 | null = null;
        // Survey-space position of the gliding pole tip. The live trace leg
        // must end here, never at the next shot, or the band runs ahead of
        // the pole instead of stretching behind it.
        let interpEasting: number | null = null;
        let interpNorthing: number | null = null;
        const t = clamp(state.playheadProgress, 0, 1);
        if (prevObs && prevObs.easting != null && prevObs.northing != null) {
          const prevSurfaceCut = surfaceCutSequencesRef.current.has(prevObs.sequence);
          const prevCutSurfaceZ = prevSurfaceCut && sampler?.hasTin
            ? sampler.sample(prevObs.easting, prevObs.northing)
            : null;
          const zPrev = prevCutSurfaceZ
            ?? (prevSurfaceCut ? surfaceCutElevationsRef.current.get(prevObs.sequence) : undefined)
            ?? (sampler
              ? sampler.resolveElevation(prevObs.elevation, prevObs.easting, prevObs.northing, 0)
              : (prevObs.rawElevation ?? prevObs.elevation ?? mapping.originZ));
          fromPos = mapping.toWorld(prevObs.easting, prevObs.northing, zPrev);
          if (state.motionMode === 'glide' && !traceGapBreaks.has(obs.sequence) && t < 0.999 && prevObs.setupId === obs.setupId) {
            // Walk the pole tip along the surface instead of chording through
            // terrain. A cut target therefore ends with its tip on the TIN.
            const smoothT = t * t * (3 - 2 * t);
            const easting = prevObs.easting + (obs.easting - prevObs.easting) * smoothT;
            const northing = prevObs.northing + (obs.northing - prevObs.northing) * smoothT;
            interpEasting = easting;
            interpNorthing = northing;
            const fromZFallback = mapping.toSurvey(fromPos).elevation;
            const toZFallback = mapping.toSurvey(targetShotPos).elevation;
            const surfaceZ = sampler?.sample(easting, northing)
              ?? (fromZFallback + (toZFallback - fromZFallback) * smoothT);
            interpShotPos = mapping.toWorld(easting, northing, surfaceZ);
          }
        }

        const rodHeight = resolveHeight(
          obs.rodHeight ?? setup?.rodHeight,
          state.survey.job.units,
          'rod',
          defaultRodHeight(state.survey),
        );
        const instrumentHeight = resolveHeight(
          setup?.instrumentHeight,
          state.survey.job.units,
          'instrument',
          defaultInstrumentHeight(state.survey),
        );

        const isReflectorless = obs.reflectorless === true;
        const isGnss = !isReflectorless && (equipment === 'gnss-rover' || equipment === 'gnss-base' || (equipment === 'unknown' && obs.kind === 'gps') || obs.gnss != null);
        activeCollectorScreenRef.current = isGnss
          ? gnssCollectorScreenRef.current
          : prismCollectorScreenRef.current;
        // GNSS is always a base + rover session. Instrument POV falls back to Follow
        // Pole so a total station is never drawn for a GNSS unit.
        const cameraMode = isGnss && state.cameraFollowMode === 'instrument-pov' ? 'follow-shot' : state.cameraFollowMode;
        effectiveCameraModeRef.current = cameraMode;

        // Instrument POV optical travel, smoothed so the wheel feels like a fluid dolly.
        const isInstrumentPov = cameraMode === 'instrument-pov';
        instrumentScopeSmoothRef.current += (clamp(instrumentScopeZoomRef.current, 0, 1) - instrumentScopeSmoothRef.current)
          * (1 - Math.exp(-dt / 90));
        const povZoom = clamp(instrumentScopeSmoothRef.current, 0, 1);
        const inScopeLens = isInstrumentPov && povZoom >= 0.55;
        // Through the eyepiece, hide the instrument so the view is just the
        // prism, pole, and data collector. In the world views the station stays.
        const hideInstrument = inScopeLens;

        // Equipment scale multiplier. Auto scale depends on the site extent only — never on
        // camera distance, which used to resize the rig (and move the orbit focus) mid-zoom.
        let scaleMult = 1;
        if (state.equipmentScaleMode === '2x') scaleMult = 2;
        else if (state.equipmentScaleMode === '4x') scaleMult = 4;
        else if (state.equipmentScaleMode === '8x') scaleMult = 8;
        else if (state.equipmentScaleMode === '12x') scaleMult = 12;
        else if (state.equipmentScaleMode === 'auto') {
          if (isInstrumentPov) {
            // Optical simulation is always modelled 1:1 so the tripod, telescope and reticle read true.
            scaleMult = 1;
          } else {
            const desiredPoleHeight = clamp(
              Math.max(rodHeight * 2.4, mapping.span * 0.045),
              rodHeight * 2.4,
              Math.max(rodHeight * 3.2, mapping.span * 0.16),
            );
            scaleMult = clamp(desiredPoleHeight / Math.max(1, rodHeight), 2.4, 24);
          }
        }

        // Resolve instrument setup position (with fallback station for point-dump or GNSS files so Instrument POV always works)
        let setupPos: Vector3 | null = null;
        if (setup?.easting != null && setup.northing != null) {
          setupPos = mapping.toWorld(
            setup.easting,
            setup.northing,
            sampler
              ? sampler.resolveElevation(setup.elevation, setup.easting, setup.northing, 0)
              : (setup.elevation ?? mapping.originZ),
          );
        } else if (isInstrumentPov || equipment === 'total-station') {
          const firstCoordObs = observations.find(o => o.easting != null && o.northing != null);
          // No recorded setup coordinates. Stand the fallback instrument off the
          // pole by at least a plumb sight: dropping it on the first observation
          // made the tripod look like it belonged to the prism pole, and put the
          // telescope camera inside the pole once the instrument was hidden.
          const standOff = Math.max(mapping.span * 0.12, Math.max(1, rodHeight) * 12);
          if (firstCoordObs) {
            const fZ = sampler
              ? sampler.resolveElevation(firstCoordObs.elevation, firstCoordObs.easting!, firstCoordObs.northing!, 0)
              : (firstCoordObs.elevation ?? mapping.originZ);
            const anchor = mapping.toWorld(firstCoordObs.easting!, firstCoordObs.northing!, fZ);
            setupPos = Vector3.Distance(anchor, interpShotPos) < standOff
              ? anchor.add(new Vector3(-standOff, 0, -standOff))
              : anchor;
          } else {
            setupPos = new Vector3(-mapping.span * 0.12, 0, -mapping.span * 0.12);
          }
        }

        // GNSS and reflectorless flags were resolved before camera-mode selection.
        const effRod = rodHeight * scaleMult;
        // Reflectorless shots hit the measured surface directly: no prism pole, and
        // the instrument aims at the hit point itself.
        let activeTargetHeadPos = isReflectorless
          ? interpShotPos.clone()
          : interpShotPos.add(new Vector3(0, effRod, 0));
        let instrumentOpticalCenter: Vector3 | null = null;

        if (isGnss) {
          tsRig?.root.setEnabled(false);
          prismRig?.root.setEnabled(false);
          if (gnssRig) {
            gnssRig.root.setEnabled(true);
            activeTargetHeadPos = gnssRig.updatePose(
              interpShotPos,
              rodHeight,
              scaleMult,
              obs.gnss?.quality ?? setup?.gnssQuality,
              projectUnitsPerMeter,
            );
          }
          currentSetupRef.current = null;
          activeSightRayMeshRef.current?.setEnabled(false);
          activeSightRayKeyRef.current = '';
          activeSightRayStartedAtRef.current = 0;

          const baseRig = gnssBaseRigRef.current;
          if (baseRig && baseRigAnchorRef.current) {
            const baseAnchor = baseRigAnchorRef.current;
            const sampleBaseCaseGroundY = sampler
              ? (dx: number, dz: number): number | null => {
                const srv = mapping.toSurvey(new Vector3(baseAnchor.x + dx, baseAnchor.y, baseAnchor.z + dz));
                const z = sampler.sample(srv.easting, srv.northing);
                return z != null ? mapping.toWorld(srv.easting, srv.northing, z).y : null;
              }
              : undefined;
            const baseTop = baseRig.updatePose(baseAnchor, scaleMult, projectUnitsPerMeter, sampleBaseCaseGroundY);
            baseRig.root.setEnabled(state.showEquipment);
            towerTopPosRef.current = baseTop;
            towerAnchorRef.current = baseTop;
          } else {
            baseRig?.root.setEnabled(false);
          }

          const satelliteCount = obs.gnss?.satellites ?? setup?.satellites ?? 0;
          satelliteSkyRef.current?.update(activeTargetHeadPos, satelliteCount, mapping.span, obs.id);
          satelliteSkyRef.current?.setEnabled(satelliteCount > 0);

          // Update RTK correction link from Base Tower to GNSS Rover dome — solid blue.
          // This is a correction data link, not an optical sight ray. Keep it
          // visible whenever the tower and rover are present; the Rays toggle
          // and Ray Mode only hide total-station/prism beams.
          if (towerTopPosRef.current) {
            const fromTower = towerTopPosRef.current;
            const mid = Vector3.Lerp(fromTower, activeTargetHeadPos, 0.5);
            mid.y += Math.max(14, Vector3.Distance(fromTower, activeTargetHeadPos) * 0.085);
            const curvePts: Vector3[] = [];
            const segs = 18;
            for (let i = 0; i <= segs; i++) {
              const u = i / segs;
              const omu = 1 - u;
              curvePts.push(new Vector3(
                omu * omu * fromTower.x + 2 * omu * u * mid.x + u * u * activeTargetHeadPos.x,
                omu * omu * fromTower.y + 2 * omu * u * mid.y + u * u * activeTargetHeadPos.y,
                omu * omu * fromTower.z + 2 * omu * u * mid.z + u * u * activeTargetHeadPos.z,
              ));
            }
            if (rtkLinkMeshRef.current) {
              // Reuse the existing vertex buffer. Disposing and recreating the
              // beam every frame dropped a render frame and made it flicker.
              MeshBuilder.CreateLines('raw-replay-rtk-link', {
                points: curvePts,
                instance: rtkLinkMeshRef.current,
              }, scene);
            } else {
              const rtkMesh = MeshBuilder.CreateLines('raw-replay-rtk-link', {
                points: curvePts,
                updatable: true,
              }, scene);
              rtkMesh.parent = equipmentRootRef.current;
              rtkMesh.color = Color3.FromHexString('#0000ff');
              rtkMesh.alpha = 1;
              rtkMesh.isPickable = false;
              // The beam follows the pole in world coordinates; keep it from
              // being camera-culled while the tower/rover remain in view.
              rtkMesh.alwaysSelectAsActiveMesh = true;
              rtkMesh.renderingGroupId = 2;
              rtkLinkMeshRef.current = rtkMesh;
            }
            setRtkStreamEnabled(true);

            // Fast binary correction stream riding the link. Each glyph is a
            // camera-facing 0/1 that wraps continuously from tower to rover.
            const streamSeconds = performance.now() / 1000;
            const glyphSize = clamp(mapping.span * 0.018, 1.2, 8);
            rtkDigitsRef.current.forEach(({ mesh, phase }) => {
              const u = (streamSeconds * 0.85 + phase) % 1;
              const omu = 1 - u;
              mesh.position.set(
                omu * omu * fromTower.x + 2 * omu * u * mid.x + u * u * activeTargetHeadPos.x,
                omu * omu * fromTower.y + 2 * omu * u * mid.y + u * u * activeTargetHeadPos.y,
                omu * omu * fromTower.z + 2 * omu * u * mid.z + u * u * activeTargetHeadPos.z,
              );
              mesh.scaling.setAll(glyphSize);
              // Fade at the endpoints so wrapped glyphs never pop in/out.
              mesh.visibility = clamp(Math.min(u, 1 - u) / 0.06, 0, 1);
              mesh.setEnabled(true);
            });
          } else {
            setRtkStreamEnabled(false);
          }
        } else {
          // Total station + prism pole. Never reached for a GNSS observation.
          gnssBaseRigRef.current?.root.setEnabled(false);
          satelliteSkyRef.current?.setEnabled(false);
          setRtkStreamEnabled(false);

          const sampleTsCaseGroundY = setupPos && sampler
            ? (dx: number, dz: number): number | null => {
              const srv = mapping.toSurvey(new Vector3(setupPos.x + dx, setupPos.y, setupPos.z + dz));
              const z = sampler.sample(srv.easting, srv.northing);
              return z != null ? mapping.toWorld(srv.easting, srv.northing, z).y : null;
            }
            : undefined;

          if (setupPos && tsRig) {
            tsRig.root.setEnabled(true);
            const pose = tsRig.updatePose(
              setupPos,
              instrumentHeight,
              scaleMult,
              activeTargetHeadPos,
              hideInstrument,
              projectUnitsPerMeter,
              sampleTsCaseGroundY,
            );
            instrumentOpticalCenter = pose.opticalCenter;
            currentSetupRef.current = instrumentOpticalCenter.add(
              new Vector3(0, 0.45 * scaleMult * projectUnitsPerMeter, 0),
            );
          } else {
            tsRig?.root.setEnabled(false);
            currentSetupRef.current = null;
          }

          if (isReflectorless) {
            prismRig?.root.setEnabled(false);
            gnssRig?.root.setEnabled(false);
          } else if (isGnss) {
            prismRig?.root.setEnabled(false);
            if (gnssRig) {
              gnssRig.root.setEnabled(true);
              activeTargetHeadPos = gnssRig.updatePose(
                interpShotPos,
                rodHeight,
                scaleMult,
                obs.gnss?.quality ?? setup?.gnssQuality,
                projectUnitsPerMeter,
              );
            }
          } else {
            gnssRig?.root.setEnabled(false);
            if (prismRig) {
              prismRig.root.setEnabled(true);
              activeTargetHeadPos = prismRig.updatePose(
                interpShotPos,
                rodHeight,
                scaleMult,
                instrumentOpticalCenter,
                projectUnitsPerMeter,
              );
            }
          }

          // Re-aim Total Station to exact updated target head center
          if (setupPos && tsRig && instrumentOpticalCenter) {
            const pose = tsRig.updatePose(
              setupPos,
              instrumentHeight,
              scaleMult,
              activeTargetHeadPos,
              hideInstrument,
              projectUnitsPerMeter,
              sampleTsCaseGroundY,
            );
            instrumentOpticalCenter = pose.opticalCenter;
          }

          // Sight rays are a live laser, never a historical fan. Each new shot
          // re-fires the beam, which fades out after the configured TTL.
          const rayEnabled = isReflectorless || (state.showSightRays && state.sightRayMode !== 'off');
          const rayKey = `${obs.id}:${isReflectorless ? 'reflectorless' : 'prism'}`;
          if (!rayEnabled) {
            activeSightRayKeyRef.current = '';
            activeSightRayStartedAtRef.current = 0;
            if (activeSightRayMeshRef.current) activeSightRayMeshRef.current.setEnabled(false);
          } else {
            if (activeSightRayKeyRef.current !== rayKey) {
              activeSightRayKeyRef.current = rayKey;
              activeSightRayStartedAtRef.current = performance.now();
            }
            const rayTtlMs = Math.max(200, state.rayTtl * 1000);
            const rayLife = clamp(1 - (performance.now() - activeSightRayStartedAtRef.current) / rayTtlMs, 0, 1);
            if (instrumentOpticalCenter && rayLife > 0.01) {
              if (activeSightRayMeshRef.current) {
                activeSightRayMeshRef.current.dispose();
              }
              const rayColor = isReflectorless ? new Color3(0.94, 0.27, 0.27) : toColor(state.rayColor, '#38bdf8');
              const ray = createStyledLineMesh(scene, 'raw-replay-active-sight-ray', [
                { points: [instrumentOpticalCenter, activeTargetHeadPos], color: rayColor },
              ], {
                alpha: (isReflectorless ? 1 : inScopeLens ? 0.35 : 0.92) * rayLife,
                lineType: state.rayLineType,
                lineWeight: state.rayLineWeight,
                dashUnit: Math.max(0.12, mapping.span * 0.003),
                renderingGroupId: 2,
              });
              if (ray) {
                ray.parent = equipmentRootRef.current;
                activeSightRayMeshRef.current = ray;
              }
            } else if (activeSightRayMeshRef.current) {
              activeSightRayMeshRef.current.setEnabled(false);
            }
          }
        }

        // Live rubber-band leg: last shot -> gliding pole tip. It stretches
        // with the pole and settles onto the X centre when the shot lands.
        if (fromPos && state.showSurveyLines && !traceGapBreaks.has(obs.sequence) && Vector3.Distance(fromPos, interpShotPos) > 1e-3) {
          if (activeTraceLeadMeshRef.current) {
            activeTraceLeadMeshRef.current.dispose();
          }
          const currentEquipment = setup?.equipment ?? 'unknown';
          const currentSetupIndex = setup
            ? Math.max(0, state.survey.setups.findIndex(item => item.id === setup.id))
            : 0;
          const leadStyle = state.traceColorMode === 'equipment'
            ? traceEquipmentStyleFor(state.traceEquipmentStyles, currentEquipment)
            : {
                color: state.traceColor,
                lineType: state.traceLineType,
                lineWeight: state.traceLineWeight,
              };
          const leadPoints = prevObs?.easting != null && prevObs?.northing != null
            ? buildSurfaceHuggingSegment(
                sampler,
                mapping,
                { easting: prevObs.easting, northing: prevObs.northing, world: fromPos },
                {
                  easting: interpEasting ?? obs.easting,
                  northing: interpNorthing ?? obs.northing,
                  world: interpShotPos,
                },
                groundXMarkerLift(mapping.span, state.pointSize),
              )
            : [fromPos, interpShotPos];
          const leadLine = createStyledLineMesh(scene, 'raw-replay-active-trace-lead', [
            {
              points: leadPoints,
              color: traceColorFor(
                state.traceColorMode,
                obs,
                currentEquipment,
                currentSetupIndex,
                state.traceColor,
                state.traceEquipmentStyles,
                mapping,
              ),
            },
          ], {
            alpha: 0.95,
            lineType: leadStyle.lineType,
            lineWeight: leadStyle.lineWeight,
            dashUnit: Math.max(0.12, mapping.span * 0.003),
            renderingGroupId: 3,
            zOffset: -3,
          });
          if (leadLine) {
            leadLine.parent = equipmentRootRef.current;
            activeTraceLeadMeshRef.current = leadLine;
          }
        } else if (activeTraceLeadMeshRef.current) {
          activeTraceLeadMeshRef.current.setEnabled(false);
        }

        currentPointRef.current = activeTargetHeadPos.add(
          new Vector3(0, 0.28 * scaleMult * projectUnitsPerMeter, 0),
        );
        activePoleGroundPosRef.current = interpShotPos;
        activeSetupGroundPosRef.current = setupPos ?? null;

        // ── Camera Follow, Orbit-Around-Pole & Instrument Scope Lens Logic ────
        // Follow Pole pivots on a tip-anchored framing point and auto-fits the whole pole.
        if (cameraMode === 'follow-shot') {
          camera.fov = 0.8;
          camera.minZ = 0.05;
          camera.lowerRadiusLimit = 0.05;
          camera.upperRadiusLimit = Number.POSITIVE_INFINITY;
          camera.lowerBetaLimit = BASE_LOWER_BETA_LIMIT;
          camera.upperBetaLimit = BASE_UPPER_BETA_LIMIT;

          // Distance follow rule: frame the whole pole, from the ground contact at the
          // tip to the prism / GNSS head, and keep that framing as the pole moves. The
          // radius is derived only from pole height so it cannot drift with setup height.
          const poleTip = interpShotPos;
          const poleHeight = Math.max(0.5, activeTargetHeadPos.y - poleTip.y);
          const fitRadius = Math.max(poleHeight * 2.15, 4);
          const zoomFactor = Math.max(FOLLOW_MIN_ZOOM, followZoomFactorRef.current);
          const minRadius = fitRadius * FOLLOW_MIN_ZOOM;
          const desiredRadius = Math.max(minRadius, fitRadius * zoomFactor);
          followRadiusClampRef.current.min = minRadius;
          followRadiusClampRef.current.max = Number.POSITIVE_INFINITY;
          // Keep a healthy near/far ratio (~1 : 100,000 max) at close proximity so
          // 24-bit hardware depth precision stays sub-0.1 mm on GNSS LEDs, ribs,
          // and tablet bezels while still reaching the full site & sky dome.
          const proxDist = Math.max(0.18, Math.min(camera.radius, desiredRadius));
          camera.maxZ = Math.max(12000, mapping.span * 8, desiredRadius * 16, targetRadius * 16);
          camera.minZ = clamp(proxDist * 0.035, 0.015, 0.5);

          targetRadius += (desiredRadius - targetRadius) * (1 - Math.exp(-dt / 110));
          targetRadius = Math.max(targetRadius, minRadius);

          // Aim low on the pole so the tip stays in the lower frame and the head sits
          // near the top, then add the user's persistent pan offset. Vertical pan is
          // bounded by the framing budget so the tip and head stay on screen.
          const pan = followPanOffsetRef.current;
          const frameHalf = desiredRadius * Math.tan(0.4) * 0.94;
          pan.x = clamp(pan.x, -poleHeight * 0.32, poleHeight * 0.32);
          pan.z = clamp(pan.z, -poleHeight * 0.32, poleHeight * 0.32);
          const lowerPan = Math.max(-poleHeight * 0.3, -(frameHalf - poleHeight * 0.68));
          const upperPan = Math.min(poleHeight * 0.35, frameHalf - poleHeight * 0.32);
          pan.y = lowerPan <= upperPan ? clamp(pan.y, lowerPan, upperPan) : 0;
          const poleFocus = poleTip
            .add(new Vector3(0, poleHeight * 0.32, 0))
            .add(pan);

          // Softly chase the pole with a hard leash so playback feels fluid but the
          // camera never lets the pole drift away.
          const followSmooth = followTargetSmoothRef.current;
          if (!followTargetReadyRef.current) {
            followSmooth.copyFrom(poleFocus);
            followTargetReadyRef.current = true;
          } else {
            Vector3.LerpToRef(followSmooth, poleFocus, 1 - Math.exp(-dt / 70), followSmooth);
            const lag = followSmooth.subtract(poleFocus);
            const lagDist = lag.length();
            const maxLag = Math.max(0.25, poleHeight * 0.12);
            if (lagDist > maxLag) {
              followSmooth.copyFrom(poleFocus.add(lag.scale(maxLag / lagDist)));
            }
          }
          const collectorScreen = activeCollectorScreenRef.current;
          if (dataCollectorFocusRef.current && collectorScreen) {
            // Lock the orbit on the tablet face: center on the LCD, stand off
            // along its front normal, and size the distance to the screen width.
            collectorScreen.computeWorldMatrix(true);
            const collectorMatrix = collectorScreen.getWorldMatrix();
            const collectorCenter = Vector3.TransformCoordinates(Vector3.Zero(), collectorMatrix);
            const collectorNormal = Vector3.TransformNormal(new Vector3(0, 0, -1), collectorMatrix).normalize();
            const collectorHalfWidth = Vector3.Distance(
              Vector3.TransformCoordinates(new Vector3(-0.107, 0, 0), collectorMatrix),
              Vector3.TransformCoordinates(new Vector3(0.107, 0, 0), collectorMatrix),
            );
            const collectorHalfHeight = Vector3.Distance(
              Vector3.TransformCoordinates(new Vector3(0, -0.071, 0), collectorMatrix),
              Vector3.TransformCoordinates(new Vector3(0, 0.071, 0), collectorMatrix),
            ) / 2;
            const viewportAspect = Math.max(
              0.5,
              activeEngine.getRenderWidth() / Math.max(1, activeEngine.getRenderHeight()),
            );
            const horizontalFov = 2 * Math.atan(Math.tan(camera.fov / 2) * viewportAspect);
            const fitDistance = Math.max(
              collectorHalfWidth / Math.max(0.1, Math.tan(horizontalFov / 2)),
              collectorHalfHeight / Math.max(0.1, Math.tan(camera.fov / 2)),
            );
            const focusDistance = Math.max(0.2, fitDistance) * 1.18
              * Math.max(FOLLOW_MIN_ZOOM, followZoomFactorRef.current);
            camera.maxZ = Math.max(8000, mapping.span * 6, focusDistance * 32);
            camera.minZ = clamp(focusDistance * 0.06, 0.012, 0.25);
            const collectorOffset = collectorNormal.scale(focusDistance);

            targetTarget.copyFrom(collectorCenter);
            targetRadius = focusDistance;
            targetAlpha = Math.atan2(collectorOffset.z, collectorOffset.x);
            targetBeta = clamp(
              Math.acos(clamp(collectorOffset.y / Math.max(1e-5, focusDistance), -1, 1)),
              0.02,
              Math.PI - 0.02,
            );
            followRadiusClampRef.current.min = focusDistance * 0.55;
            followRadiusClampRef.current.max = Number.POSITIVE_INFINITY;
            followSmooth.copyFrom(collectorCenter);
            followTargetReadyRef.current = true;
          } else {
            targetTarget.copyFrom(followSmooth);
          }

          if (performance.now() - lastScopeHudSyncRef.current > 180) {
            lastScopeHudSyncRef.current = performance.now();
            setScopeHud(prev => (prev ? null : prev));
          }
        } else if (cameraMode === 'instrument-pov' && instrumentOpticalCenter) {
          // The camera is mounted on the instrument: parked behind the tripod at wide
          // zoom, then sliding exactly onto the optical centre at the eyepiece.
          camera.lowerRadiusLimit = 0.05;
          camera.upperRadiusLimit = 1_000_000;
          camera.minZ = 0.05;
          // A scope must be able to look level or down at the prism, unlike the
          // above-ground orbit limits used by the free CAD camera.
          camera.lowerBetaLimit = 0.02;
          camera.upperBetaLimit = Math.PI - 0.02;

          const sightVec = activeTargetHeadPos.subtract(instrumentOpticalCenter);
          const sightDist = Math.max(1, sightVec.length());
          const sightDir = sightVec.scale(1 / sightDist);
          const horizDist = Math.hypot(sightVec.x, sightVec.z);
          const dolly = 1 - smoothStep(0, 0.55, povZoom);
          // Pull well back behind the tripod at full wide so the whole instrument
          // on its legs is framed, while the sight line still lands on the pole.
          // Stay on the gun's vertical sight plane and only lift a little to clear
          // the eyepiece: the lens, barrel, and prism read as one line. The lift
          // also fades to zero as the camera reaches the eyepiece.
          const behindDist = 2.75 * scaleMult * projectUnitsPerMeter;
          const behindLift = 0.14 * scaleMult * projectUnitsPerMeter;
          const povCameraPos = instrumentOpticalCenter
            .subtract(sightDir.scale(behindDist * Math.pow(dolly, 1.35)))
            .add(new Vector3(0, behindLift * dolly, 0));

          // Always look perfectly straight at the prism / GNSS head; orbit input is ignored.
          targetTarget.copyFrom(activeTargetHeadPos);
          const targetToCamera = povCameraPos.subtract(targetTarget);
          const cameraDist = Math.max(0.05, targetToCamera.length());
          targetRadius = cameraDist;
          targetAlpha = Math.atan2(targetToCamera.z, targetToCamera.x);
          targetBeta = clamp(
            Math.acos(clamp(targetToCamera.y / cameraDist, -0.999, 0.999)),
            0.02,
            Math.PI - 0.02,
          );

          // Optical magnification runs from 1x at the eyepiece to 30x at the stop.
          const mag = Math.exp(Math.log(30) * smoothStep(0.55, 1, povZoom));
          const scopeFov = 2 * Math.atan(Math.tan(0.52 / 2) / mag);
          const lensBlend = smoothStep(0.32, 0.55, povZoom);
          const desiredFov = 0.98 + (scopeFov - 0.98) * lensBlend;
          if (inScopeLens) {
            // Reticle mode is a true orthographic sight line down the barrel.
            camera.fov = desiredFov;
          } else {
            camera.fov += (desiredFov - camera.fov) * (1 - Math.exp(-dt / 55));
          }

          // Throttled update of Scope Reticle HUD telemetry
          const now = performance.now();
          if (now - lastScopeHudSyncRef.current > 90) {
            lastScopeHudSyncRef.current = now;
            const azDeg = ((Math.atan2(sightVec.x, sightVec.z) * 180) / Math.PI + 360) % 360;
            const zaDeg = 90 - (Math.atan2(sightVec.y, Math.max(1e-4, horizDist)) * 180) / Math.PI;
            const trueHorizDist = obs.horizontalDistance ?? (setup?.easting != null && setup.northing != null
              ? Math.hypot(obs.easting - setup.easting, obs.northing - setup.northing)
              : horizDist);
            const trueSlopeDist = obs.slopeDistance ?? trueHorizDist;
            const ptLabel = obs.pointNumber ? `PN ${obs.pointNumber}` : `Shot #${obs.sequence}`;
            setScopeHud({
              active: true,
              inScope: povZoom >= 0.55,
              magnification: Number(mag.toFixed(1)),
              azDeg,
              zaDeg,
              slopeDist: trueSlopeDist,
              horizDist: trueHorizDist,
              hi: instrumentHeight,
              hr: rodHeight,
              targetLabel: `${ptLabel}${obs.description ? ` · ${obs.description}` : ''}`,
              equipmentType: isGnss ? 'gnss' : 'prism',
            });
          }
        } else {
          camera.fov = 0.8;
          camera.lowerRadiusLimit = baseRadiusLimitsRef.current.lower;
          camera.upperRadiusLimit = baseRadiusLimitsRef.current.upper;
          // In Free Fly, WASD can fly the eye right up to a 1:1 pole or low
          // across the TIN while camera.radius reflects the distant look-pivot;
          // tighten minZ from whichever rig or terrain surface is closest.
          const eyeToPole = Vector3.Distance(camera.position, interpShotPos);
          const eyeToSetup = setupPos ? Vector3.Distance(camera.position, setupPos) : Number.POSITIVE_INFINITY;
          const surfaceUnderEye = surfaceYAtWorld(camera.position.x, camera.position.z);
          const eyeClearance = surfaceUnderEye != null
            ? Math.max(0.1, camera.position.y - surfaceUnderEye)
            : Number.POSITIVE_INFINITY;
          const nearestRigDist = Math.min(eyeToPole, eyeToSetup, camera.radius, eyeClearance * 0.25);
          camera.minZ = clamp(
            nearestRigDist * 0.015,
            0.05,
            Math.max(0.25, mapping.span * 0.0004),
          );
          camera.lowerBetaLimit = BASE_LOWER_BETA_LIMIT;
          camera.upperBetaLimit = BASE_UPPER_BETA_LIMIT;
          if (performance.now() - lastScopeHudSyncRef.current > 180) {
            lastScopeHudSyncRef.current = performance.now();
            setScopeHud(prev => (prev ? null : prev));
          }
        }
      }

      // Effective camera mode: GNSS POV requests were already mapped to Follow Pole.
      const tracking = effectiveCameraModeRef.current;
      const isFreePerspective = tracking === 'free'
        && !overviewModeRef.current
        && camera.mode !== Camera.ORTHOGRAPHIC_CAMERA;

      // Free fly / ground walk: integrate smoothed velocity from held WASD/QE
      // keys so takeoff and coming to rest feel fluid with zero abrupt stops.
      if (state.cameraFollowMode === 'free' && !overviewModeRef.current) {
        if (walkModeRef.current) {
          const boost = flyKeysRef.current.has('ShiftLeft') || flyKeysRef.current.has('ShiftRight')
            ? 2.2
            : 1;
          const precision = flyKeysRef.current.has('AltLeft')
            || flyKeysRef.current.has('AltRight')
            || flyKeysRef.current.has('ControlLeft')
            || flyKeysRef.current.has('ControlRight')
            ? 0.5
            : 1;
          const walkSpeed = (state.survey.job.units === 'meter' ? 1.65 : 5.4)
            * flySpeedRef.current
            * boost
            * precision;
          const desiredWalkVel = groundWalkVelocity(camera.alpha, flyKeysRef.current, walkSpeed);
          flyVelocity.copyFrom(
            stepSmoothVelocity(flyVelocity, desiredWalkVel, dt, FLY_ACCEL_TAU_MS, FLY_DECEL_TAU_MS),
          );
          if (isFreePerspective) syncFreeLookEye();
        } else {
          const desiredFlyVel = freeFlyVelocity(
            camera.alpha,
            camera.beta,
            camera.radius,
            flyKeysRef.current,
            flySpeedRef.current,
          );
          flyVelocity.copyFrom(
            stepSmoothVelocity(flyVelocity, desiredFlyVel, dt, FLY_ACCEL_TAU_MS, FLY_DECEL_TAU_MS),
          );
          if (isFreePerspective && (flyKeysRef.current.size > 0 || flyVelocity.lengthSquared() > 1e-8)) {
            syncFreeLookEye();
          }
        }
      } else {
        if (flyKeysRef.current.size > 0) flyKeysRef.current.clear();
        flyVelocity.setAll(0);
        if (tracking !== 'free') freeLookActive = false;
      }

      const lensActive = tracking === 'instrument-pov' && instrumentScopeSmoothRef.current >= 0.55;
      // Pole orbits can swing below horizontal. Pull the target angle back to
      // the steepest pose whose eye still clears the sampled ground.
      if (tracking === 'follow-shot' && mapping) {
        targetBeta = Math.min(
          targetBeta,
          clampOrbitBetaAboveSurface(
            targetTarget,
            targetAlpha,
            targetRadius,
            targetBeta,
            surfaceYAtWorld,
          ),
        );
      }
      const lookEase = isFreePerspective && freeLookActive
        ? 1 - Math.exp(-dt / FLY_LOOK_DAMPING_TAU_MS)
        : lensActive
          ? 1
          : tracking === 'instrument-pov'
            ? 1 - Math.exp(-dt / 22)
            : tracking === 'follow-shot'
              ? 1 - Math.exp(-dt / 40)
              : ease;
      const radiusEase = lensActive
        ? 1
        : tracking === 'instrument-pov'
          ? 1 - Math.exp(-dt / 22)
          : tracking === 'follow-shot'
            ? 1 - Math.exp(-dt / 40)
            : ease;
      camera.alpha += shortestAngle(targetAlpha - camera.alpha) * lookEase;
      camera.beta += (targetBeta - camera.beta) * lookEase;
      camera.radius += (targetRadius - camera.radius) * radiusEase;
      if (tracking === 'follow-shot') {
        camera.radius = clamp(
          camera.radius,
          followRadiusClampRef.current.min,
          followRadiusClampRef.current.max,
        );
        const safeBeta = clampOrbitBetaAboveSurface(
          targetTarget,
          camera.alpha,
          camera.radius,
          camera.beta,
          surfaceYAtWorld,
        );
        if (camera.beta > safeBeta) {
          camera.beta = safeBeta;
          targetBeta = Math.min(targetBeta, safeBeta);
        }
      }
      let nextTarget: Vector3;
      if (isFreePerspective && freeLookActive) {
        // Advance the eye by smoothed velocity, apply terrain clearance/walk
        // height, and then solve the orbit pivot AFTER alpha/beta/radius have
        // damped so the eye stays 100% locked with zero arc wobble.
        if (flyVelocity.lengthSquared() > 1e-10) {
          freeEye.addInPlace(flyVelocity.scale(dt / 1000));
        }
        if (mapping) {
          const surfaceY = surfaceYAtWorld(freeEye.x, freeEye.z);
          if (surfaceY != null) {
            if (walkModeRef.current) {
              const desiredEyeY = surfaceY + walkEyeHeight;
              const heightEase = 1 - Math.exp(-dt / WALK_HEIGHT_TAU_MS);
              freeEye.y += (desiredEyeY - freeEye.y) * heightEase;
              const minEyeY = surfaceY + FREE_FLY_SURFACE_CLEARANCE;
              if (freeEye.y < minEyeY) freeEye.y = minEyeY;
            } else {
              const lift = eyeLiftAboveSurface(freeEye.y, surfaceY, FREE_FLY_SURFACE_CLEARANCE);
              if (lift > 0) {
                freeEye.y += lift;
                if (flyVelocity.y < 0) flyVelocity.y = 0;
              }
            }
          }
        }
        targetTarget = freeLookPivot(freeEye, camera.alpha, camera.beta, camera.radius);
        nextTarget = targetTarget.clone();
      } else {
        if (tracking === 'free' && !overviewModeRef.current && flyVelocity.lengthSquared() > 1e-10) {
          targetTarget.addInPlace(flyVelocity.scale(dt / 1000));
        }
        nextTarget = tracking === 'instrument-pov' || tracking === 'follow-shot'
          ? targetTarget.clone()
          : Vector3.Lerp(camera.getTarget(), targetTarget, ease);
      }
      // Preserve the alpha/beta/radius we just computed. Without cloneAlphaBetaRadius,
      // Babylon rebuilds the orbit from the previous camera position on every target
      // move, which makes Follow Pole lose its distance and the scope pose drift.
      camera.setTarget(nextTarget, false, false, true);

      // Belt-and-braces terrain collision for non-free-eye modes (e.g. Follow Pole
      // or orbital transitions in free mode).
      if (mapping && tracking !== 'instrument-pov' && !overviewModeRef.current && !(isFreePerspective && freeLookActive)) {
        const surfaceY = surfaceYAtWorld(camera.position.x, camera.position.z);
        if (surfaceY != null) {
          const clearance = tracking === 'free' && walkModeRef.current
            ? walkEyeHeight
            : FREE_FLY_SURFACE_CLEARANCE;
          const lift = eyeLiftAboveSurface(camera.position.y, surfaceY, clearance);
          if (lift > 0) {
            targetTarget.y += lift;
            nextTarget.y += lift;
            camera.setTarget(nextTarget, false, false, true);
          }
        }
      }

      // Center the infinite sky on the eye this frame will render from. Force
      // the view matrix with the pose we just damped, then read the eye back
      // instead of re-deriving it: the real camera also applies its up vector
      // and target screen offset, and a one-frame mismatch leaves the dome
      // slightly off-centre so clipped facets flash across the sky as you pan.
      camera.getViewMatrix(true);
      const skyEye = camera.position.clone();
      celestialSkyRef.current?.syncCamera(skyEye);

      // Reticle mode forces an orthographic camera looking straight down the barrel;
      // leaving it restores whatever projection the user had before.
      if (lensActive) {
        if (scopeProjectionRef.current == null) scopeProjectionRef.current = camera.mode;
        if (camera.mode !== Camera.ORTHOGRAPHIC_CAMERA) {
          camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
          setIsOrtho(true);
        }
      } else if (scopeProjectionRef.current != null) {
        const restoreMode = scopeProjectionRef.current;
        scopeProjectionRef.current = null;
        camera.mode = restoreMode;
        setIsOrtho(restoreMode === Camera.ORTHOGRAPHIC_CAMERA);
      }
      syncOrthoBounds(lensActive);
      const alignedZone = detectAlignedViewCubeZone(camera.alpha, camera.beta);
      viewCube3DRef.current?.setActiveFace(alignedZone);
      if (alignedZone !== lastAlignedZoneRef.current) {
        lastAlignedZoneRef.current = alignedZone;
        setActiveViewFace(alignedZone);
      }
      viewCube3DRef.current?.update(
        camera,
        skyEye,
        canvas.clientWidth,
        canvas.clientHeight,
      );

      // Step headless Animal Platform AI & sync 3D rigs at 60 FPS
      const animalSim = animalSimRef.current;
      const animalRenderer = animalRendererRef.current;
      if (animalSim && animalRenderer && showWildlifeRef.current && mapping) {
        const disturbances: Vec3Like[] = [skyEye];
        if (activePoleGroundPosRef.current) disturbances.push(activePoleGroundPosRef.current);
        if (activeSetupGroundPosRef.current) disturbances.push(activeSetupGroundPosRef.current);

        const nearPositions: Vec3Like[] = [];
        if (tracking !== 'free' && activePoleGroundPosRef.current) {
          nearPositions.push(activePoleGroundPosRef.current);
        } else {
          const groundUnderEye = surfaceYAtWorld(skyEye.x, skyEye.z) ?? 0;
          if (skyEye.y - groundUnderEye < 25 * projectUnitsPerMeter) {
            nearPositions.push(skyEye);
          } else {
            nearPositions.push(camera.getTarget());
          }
        }
        if (activePoleGroundPosRef.current) nearPositions.push(activePoleGroundPosRef.current);
        if (activeSetupGroundPosRef.current) nearPositions.push(activeSetupGroundPosRef.current);

        const liveAgents = animalSim.step({
          dtSeconds: dt / 1000,
          skyPhase: skyPhaseRef.current,
          holidayTheme: holidayThemeRef.current,
          precipitationIntensity: weatherPrecipRef.current,
          disturbances,
          nearPositions,
        });
        animalRenderer.syncAgents(liveAgents, projectUnitsPerMeter);
      }

    });

    const updateLabels = () => {
      const renderWidth = Math.max(1, activeEngine.getRenderWidth());
      const renderHeight = Math.max(1, activeEngine.getRenderHeight());
      const scaleX = canvas.clientWidth / renderWidth;
      const scaleY = canvas.clientHeight / renderHeight;
      const project = (position: Vector3) => {
        const viewport = camera.viewport.toGlobal(renderWidth, renderHeight);
        return Vector3.Project(position, Matrix.Identity(), scene.getTransformMatrix(), viewport);
      };
      const inLens = liveStateRef.current.cameraFollowMode === 'instrument-pov' && instrumentScopeSmoothRef.current >= 0.55;
      const labelTtl = liveStateRef.current.labelTtl;
      const labelExpired = labelTtl > 0
        && (performance.now() - lastShotAtRef.current) / 1000 > labelTtl;
      const place = (element: HTMLDivElement | null, position: Vector3 | null, hideInScope = false) => {
        if (!element) return;
        if (!position || labelExpired || liveStateRef.current.pointLabelMode === 'off' || (hideInScope && inLens)) {
          element.style.display = 'none';
          return;
        }
        const point = project(position);
        const x = point.x * scaleX;
        const y = point.y * scaleY;
        const visible = point.z > 0 && point.z < 1
          && Number.isFinite(x) && Number.isFinite(y)
          && x > 48 && x < canvas.clientWidth - 48
          && y > 32 && y < canvas.clientHeight - 28;
        element.style.display = visible ? 'block' : 'none';
        element.style.transform = `translate(-50%, -135%) translate(${x}px, ${y}px)`;
      };
      place(currentLabelRef.current, currentPointRef.current, false);
      place(setupLabelRef.current, currentSetupRef.current, true);
      place(towerLabelRef.current, towerAnchorRef.current, false);
    };
    scene.onAfterRenderObservable.add(updateLabels);

    // Helper to raycast 3D world point or ground plane under screen coordinates
    const pickWorldPoint = (screenX: number, screenY: number): Vector3 | null => {
      const pick = scene.pick(screenX, screenY, mesh => mesh.isPickable && mesh.isVisible);
      if (pick?.hit && pick.pickedPoint) {
        return pick.pickedPoint.clone();
      }
      const ray = scene.createPickingRay(screenX, screenY, Matrix.Identity(), camera);
      const horizPlane = Plane.FromPositionAndNormal(new Vector3(0, targetTarget.y, 0), Vector3.Up());
      const dist = ray.intersectsPlane(horizPlane);
      if (dist != null && dist > 0 && dist < 500000) {
        return ray.origin.add(ray.direction.scale(dist));
      }
      return null;
    };

    /**
     * The generated footprint outline must never steal clicks from the survey,
     * so it stays non-pickable. Hit-test it in screen space instead and use the
     * hover to explain that the dashed amber line is review-only geometry.
     */
    const isBoundaryHovered = (screenX: number, screenY: number): boolean => {
      const points = surveyBoundaryPointsRef.current;
      if (points.length < 2) return false;
      const renderWidth = Math.max(1, activeEngine.getRenderWidth());
      const renderHeight = Math.max(1, activeEngine.getRenderHeight());
      const scaleX = canvas.clientWidth / renderWidth;
      const scaleY = canvas.clientHeight / renderHeight;
      const viewport = camera.viewport.toGlobal(renderWidth, renderHeight);
      const transformMatrix = scene.getTransformMatrix();
      const thresholdSq = 10 * 10;
      let previousX = 0;
      let previousY = 0;
      let hasPrevious = false;

      for (let index = 0; index < points.length; index += 1) {
        const projected = Vector3.Project(points[index], Matrix.Identity(), transformMatrix, viewport);
        if (projected.z <= 0 || projected.z >= 1) {
          hasPrevious = false;
          continue;
        }
        const x = projected.x * scaleX;
        const y = projected.y * scaleY;
        if (hasPrevious) {
          const dx = x - previousX;
          const dy = y - previousY;
          const lengthSq = dx * dx + dy * dy;
          const t = lengthSq > 0
            ? clamp(((screenX - previousX) * dx + (screenY - previousY) * dy) / lengthSq, 0, 1)
            : 0;
          const nearestX = previousX + dx * t;
          const nearestY = previousY + dy * t;
          const distanceSq = (screenX - nearestX) ** 2 + (screenY - nearestY) ** 2;
          if (distanceSq <= thresholdSq) return true;
        }
        previousX = x;
        previousY = y;
        hasPrevious = true;
      }
      return false;
    };

    // Helper to find nearest 3D snap candidate in screen space
    const findSnapCandidate = (screenX: number, screenY: number): SnapCandidate3D | null => {
      const candidates = snapCandidatesRef.current;
      if (candidates.length === 0) return null;
      const renderWidth = Math.max(1, activeEngine.getRenderWidth());
      const renderHeight = Math.max(1, activeEngine.getRenderHeight());
      const scaleX = canvas.clientWidth / renderWidth;
      const scaleY = canvas.clientHeight / renderHeight;
      const viewport = camera.viewport.toGlobal(renderWidth, renderHeight);
      const transformMatrix = scene.getTransformMatrix();

      let best: SnapCandidate3D | null = null;
      let bestDistSq = 18 * 18; // 18px snap radius
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        const proj = Vector3.Project(c.worldPos, Matrix.Identity(), transformMatrix, viewport);
        if (proj.z <= 0 || proj.z >= 1) continue;
        const sx = proj.x * scaleX;
        const sy = proj.y * scaleY;
        const dSq = (sx - screenX) * (sx - screenX) + (sy - screenY) * (sy - screenY);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = c;
        }
      }
      return best;
    };

    const pickViewCubeZone = (x: number, y: number): ViewCubeZone | undefined =>
      viewCube3DRef.current?.pickZone(x, y, canvas.clientWidth, canvas.clientHeight);

    const onPointerDown = (event: PointerEvent) => {
      setHoverQuickView(null);
      setBoundaryHover(null);

      // While pointer-locked, mouse movement already steers the view; do not
      // start a drag orbit or ViewCube drag on click.
      if (typeof document !== 'undefined' && document.pointerLockElement === canvas) {
        event.preventDefault();
        return;
      }

      // The 3D ViewCube is picked through its dedicated viewport camera. A click
      // aligns to the clicked face/edge/corner; a drag orbits the survey live.
      if (event.button === 0) {
        const rect = canvas.getBoundingClientRect();
        const cubeZone = pickViewCubeZone(event.clientX - rect.left, event.clientY - rect.top);
        if (cubeZone) {
          viewCubeDragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            lastX: event.clientX,
            lastY: event.clientY,
            zone: cubeZone,
            moved: false,
          };
          canvas.setPointerCapture(event.pointerId);
          event.preventDefault();
          event.stopPropagation();
          return;
        }
      }

      // Surface review: the amber hull is picked first so grabbing it never
      // starts an orbit or a selection, whatever sits under the pointer.
      // In the locked plan, dragging the hull would edit its height; let the
      // drag fall through to the orbit so a sideways drag spins the plan.
      if (event.button === 0 && surfaceReviewOpenRef.current && !overviewModeRef.current) {
        const rect = canvas.getBoundingClientRect();
        const planePick = scene.pick(
          event.clientX - rect.left,
          event.clientY - rect.top,
          mesh => mesh.isPickable && mesh.metadata?.rawReplaySurfaceReviewHull === true,
        );
        if (planePick?.hit) {
          surfaceReviewDragRef.current = {
            startY: event.clientY,
            startZ: surfaceReviewPlaneZRef.current,
            moved: false,
          };
          event.preventDefault();
          event.stopPropagation();
          canvas.setPointerCapture(event.pointerId);
          return;
        }
      }

      const tool = liveStateRef.current.active3DTool;
      const pan =
        (event.button === 1 && !event.shiftKey)
        || (event.button === 0 && event.altKey)
        || (event.button === 0 && spacePressedRef.current)
        || (event.button === 0 && tool === 'pan');
      const orbit =
        !pan && (
          (event.button === 1 && event.shiftKey)
          || (event.button === 0 && event.ctrlKey)
          || event.button === 2
          // Inspect is click-to-select, but a left drag should still orbit in
          // the free and Follow Pole camera modes. The drag is only committed
          // after the pointer moves; a click without movement falls through to
          // inspect. Instrument POV is camera-locked, so leave clicks alone.
          || (event.button === 0 && tool === 'orbit')
          || (
            event.button === 0
            && tool === 'select'
            && liveStateRef.current.cameraFollowMode !== 'instrument-pov'
          )
        );

      if (orbit || pan) {
        dragRef.current = {
          mode: orbit ? 'orbit' : 'pan',
          x: event.clientX,
          y: event.clientY,
          pointerId: event.pointerId,
          moved: false,
        };
        event.preventDefault();
        event.stopPropagation();
        canvas.setPointerCapture(event.pointerId);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      // Center-locked Free Fly / Walk mouse look: raw movementX/Y from the
      // locked center of view, so no screen offset is ever held between rests.
      if (typeof document !== 'undefined' && document.pointerLockElement === canvas) {
        if (ignoreNextLockedMoveRef.current) {
          ignoreNextLockedMoveRef.current = false;
          return;
        }
        if (liveStateRef.current.cameraFollowMode !== 'free' || overviewModeRef.current) return;
        const freeLookTool = liveStateRef.current.active3DTool;
        if (freeLookTool !== 'select' && freeLookTool !== 'orbit') return;
        const { dx, dy } = clampMouseLookDelta(event.movementX ?? 0, event.movementY ?? 0);
        if (dx === 0 && dy === 0) return;
        syncFreeLookEye();
        targetAlpha -= dx * MOUSE_LOOK_SENSITIVITY;
        targetBeta = clamp(
          targetBeta - dy * MOUSE_LOOK_SENSITIVITY,
          BASE_LOWER_BETA_LIMIT,
          BASE_UPPER_BETA_LIMIT,
        );
        return;
      }

      const cubeDrag = viewCubeDragRef.current;
      if (cubeDrag) {
        const totalDist = Math.hypot(event.clientX - cubeDrag.startX, event.clientY - cubeDrag.startY);
        const dx = event.clientX - cubeDrag.lastX;
        const dy = event.clientY - cubeDrag.lastY;
        cubeDrag.lastX = event.clientX;
        cubeDrag.lastY = event.clientY;
        if (!cubeDrag.moved && totalDist > 4) {
          cubeDrag.moved = true;
          const wasTracking = liveStateRef.current.cameraFollowMode !== 'free';
          switchToFreeCamera();
          leaveOverview();
          resetFreeLook();
          ensureCenteredSitePivot(wasTracking);
          applyZoneProjection('orbit');
          viewCube3DRef.current?.setHoveredZone(null);
          canvas.style.cursor = 'grabbing';
        }
        if (cubeDrag.moved) {
          targetAlpha -= dx * 0.0105;
          targetBeta = clamp(targetBeta - dy * 0.0105, BASE_LOWER_BETA_LIMIT, BASE_UPPER_BETA_LIMIT);
        }
        event.preventDefault();
        return;
      }

      const planeDrag = surfaceReviewDragRef.current;
      if (planeDrag) {
        const dy = event.clientY - planeDrag.startY;
        if (Math.abs(dy) > 2) planeDrag.moved = true;
        const mapping = worldRef.current;
        const worldPerPixel = (2 * Math.tan(camera.fov / 2) * Math.max(camera.radius, 1))
          / Math.max(1, activeEngine.getRenderHeight());
        const exaggeration = Math.max(0.25, mapping?.verticalExaggeration ?? 1);
        const range = surfaceReviewRangeRef.current;
        const padding = range ? Math.max(2, (range.maxZ - range.minZ) * 0.15) : 10;
        let nextZ = planeDrag.startZ - (dy * worldPerPixel) / exaggeration;
        if (range) nextZ = clamp(nextZ, range.minZ - padding, range.maxZ + padding);
        surfaceReviewPlaneZRef.current = nextZ;
        surfaceReviewPoseRef.current?.(nextZ);
        setSurfaceReviewPlaneZ(nextZ);
        event.preventDefault();
        return;
      }

      const drag = dragRef.current;
      if (drag) {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (Math.hypot(dx, dy) > 3) {
          if (!drag.moved && drag.mode === 'orbit') {
            const overview = overviewModeRef.current;
            if (!overview) {
              applyZoneProjection('orbit');
            }
          }
          drag.moved = true;
        }
        drag.x = event.clientX;
        drag.y = event.clientY;
        if (drag.mode === 'orbit') {
          const overview = overviewModeRef.current;
          const isCameraOrtho = camera.mode === Camera.ORTHOGRAPHIC_CAMERA;
          // Orthographic projection orbits around the target pivot so the parallel
          // frustum never translates off the survey site; perspective free mode
          // looks in place from the eye.
          const freeLook = !overview && !isCameraOrtho && liveStateRef.current.cameraFollowMode === 'free';
          if (freeLook) syncFreeLookEye();
          const dragSensitivity = freeLook ? DRAG_LOOK_SENSITIVITY : 0.0062;
          targetAlpha -= dx * dragSensitivity;
          targetBeta = clamp(
            targetBeta - dy * dragSensitivity,
            BASE_LOWER_BETA_LIMIT,
            BASE_UPPER_BETA_LIMIT,
          );
        } else {
          // Analytical screen-plane basis vectors from camera.alpha and camera.beta
          // (100% singularity-free even in Top view where beta -> 0)
          const sinA = Math.sin(camera.alpha);
          const cosA = Math.cos(camera.alpha);
          const sinB = Math.sin(camera.beta);
          const cosB = Math.cos(camera.beta);
          const right = new Vector3(-sinA, 0, cosA);
          const up = new Vector3(-cosA * cosB, sinB, -sinA * cosB);
          const worldPerPixel = (2 * Math.tan(camera.fov / 2) * targetRadius) / Math.max(1, activeEngine.getRenderHeight());
          const panDelta = right.scale(-dx * worldPerPixel).add(up.scale(dy * worldPerPixel));
          if (liveStateRef.current.cameraFollowMode === 'follow-shot') {
            followPanOffsetRef.current.addInPlace(panDelta);
          } else {
            resetFreeLook();
            targetTarget = targetTarget.add(panDelta);
          }
        }
        event.preventDefault();
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const hoveredCubeZone = pickViewCubeZone(sx, sy) ?? null;
      viewCube3DRef.current?.setHoveredZone(hoveredCubeZone);
      if (hoveredCubeZone) {
        canvas.style.cursor = 'pointer';
        setHoverQuickView(null);
        setBoundaryHover(null);
        hoveredSnapRef.current = null;
        if (snapMarkerMeshRef.current) snapMarkerMeshRef.current.setEnabled(false);
        return;
      }

      // Dashed generated footprint: explain its review-only purpose on hover.
      if (isBoundaryHovered(sx, sy)) {
        const cardWidth = 300;
        const cardHeight = 132;
        setBoundaryHover({
          x: Math.max(8, Math.min(canvas.clientWidth - cardWidth, sx + 18)),
          y: Math.max(8, Math.min(canvas.clientHeight - cardHeight, sy + 18)),
        });
        setHoverQuickView(null);
        hoveredSnapRef.current = null;
        if (snapMarkerMeshRef.current) snapMarkerMeshRef.current.setEnabled(false);
        canvas.style.cursor = 'help';
        return;
      }
      setBoundaryHover(null);
      if (
        canvas.style.cursor === 'pointer'
        || canvas.style.cursor === 'grabbing'
        || canvas.style.cursor === 'help'
      ) {
        canvas.style.cursor = '';
      }

      // Update live cursor coordinates and 3D snap indicator
      const mapping = worldRef.current;
      if (!mapping) return;
      const snap = findSnapCandidate(sx, sy);
      hoveredSnapRef.current = snap;

      if (snap) {
        const obs = snap.observationIndex != null
          ? liveStateRef.current.survey.observations[snap.observationIndex]
          : undefined;
        const cardWidth = 240;
        const cardHeight = 156;
        const maxLeft = Math.max(8, canvas.clientWidth - cardWidth);
        const maxTop = Math.max(8, canvas.clientHeight - cardHeight);
        setHoverQuickView({
          x: Math.max(8, Math.min(maxLeft, sx + 16)),
          y: Math.max(8, Math.min(maxTop, sy + 16)),
          title: snap.label,
          subtitle: snap.kind === 'raw-shot'
            ? 'Raw shot'
            : snap.kind === 'setup'
              ? 'Occupied setup'
              : snap.kind === 'line-end'
                ? 'Line end'
                : 'Project point',
          pointNumber: snap.pointNumber,
          description: snap.description ?? obs?.description,
          easting: snap.easting,
          northing: snap.northing,
          elevation: snap.elevation,
          reflectorless: obs?.reflectorless === true,
        });
        setCursorCoords({
          e: snap.easting,
          n: snap.northing,
          z: snap.elevation,
          snapLabel: snap.label,
        });
        if (snapMarkerMeshRef.current) {
          snapMarkerMeshRef.current.setEnabled(true);
          snapMarkerMeshRef.current.position.copyFrom(snap.worldPos);
          const s = clamp(targetRadius * 0.015, 0.35, mapping.span * 0.03);
          snapMarkerMeshRef.current.scaling.setAll(s);
        }
      } else {
        setHoverQuickView(null);
        if (snapMarkerMeshRef.current) snapMarkerMeshRef.current.setEnabled(false);
        const picked = pickWorldPoint(sx, sy);
        if (picked) {
          const srv = mapping.toSurvey(picked);
          setCursorCoords({ e: srv.easting, n: srv.northing, z: srv.elevation });
        }
      }
    };

    const onPointerLeave = () => {
      setHoverQuickView(null);
      setBoundaryHover(null);
      hoveredSnapRef.current = null;
      viewCube3DRef.current?.setHoveredZone(null);
      if (
        canvas.style.cursor === 'pointer'
        || canvas.style.cursor === 'grabbing'
        || canvas.style.cursor === 'help'
      ) {
        canvas.style.cursor = '';
      }
      if (snapMarkerMeshRef.current) snapMarkerMeshRef.current.setEnabled(false);
    };

    const onPointerUp = (event: PointerEvent) => {
      const cubeDrag = viewCubeDragRef.current;
      if (cubeDrag) {
        viewCubeDragRef.current = null;
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        if (!cubeDrag.moved) {
          faceViewRef.current?.(cubeDrag.zone);
        }
        const rect = canvas.getBoundingClientRect();
        const stillOver = pickViewCubeZone(event.clientX - rect.left, event.clientY - rect.top) ?? null;
        viewCube3DRef.current?.setHoveredZone(stillOver);
        canvas.style.cursor = stillOver ? 'pointer' : '';
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      const planeDrag = surfaceReviewDragRef.current;
      if (planeDrag) {
        surfaceReviewDragRef.current = null;
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        // A click without movement is just a grab; a drag sweeps the whole
        // traversed height range plus the configured influence band.
        if (planeDrag.moved) {
          const band = Math.max(0.05, surfaceReviewBandRef.current);
          const endZ = surfaceReviewPlaneZRef.current;
          surfaceReviewApplyRef.current?.(
            Math.min(planeDrag.startZ, endZ) - band,
            Math.max(planeDrag.startZ, endZ) + band,
          );
        }
        event.preventDefault();
        return;
      }

      if (dragRef.current) {
        const wasMoved = dragRef.current.moved;
        dragRef.current = null;
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        if (wasMoved) return;
      }

      // Handle left-click for 3D Select / Inspect, 3D Measure, 3D Place Point, and 3D Draw Polyline
      if (event.button !== 0) return;
      const mapping = worldRef.current;
      if (!mapping) return;
      const locked = typeof document !== 'undefined' && document.pointerLockElement === canvas;
      const rect = canvas.getBoundingClientRect();
      const sx = locked ? canvas.clientWidth / 2 : event.clientX - rect.left;
      const sy = locked ? canvas.clientHeight / 2 : event.clientY - rect.top;

      // Follow Pole: clicking the data collector snaps the camera onto the
      // LandSurv.ai live screen. Clicking anywhere else releases the lock.
      if (!locked) {
        const tabletPick = scene.pick(sx, sy, mesh => mesh.isPickable && mesh.isVisible);
        if (tabletPick?.hit && tabletPick.pickedMesh?.metadata?.rawReplayDataCollector) {
          if (liveStateRef.current.cameraFollowMode === 'follow-shot') {
            dataCollectorFocusRef.current = true;
            setDataCollectorFocus(true);
            followZoomFactorRef.current = 1;
            followTargetReadyRef.current = false;
            event.preventDefault();
            return;
          }
        }
      }
      if (dataCollectorFocusRef.current) {
        dataCollectorFocusRef.current = false;
        setDataCollectorFocus(false);
      }

      const snap = findSnapCandidate(sx, sy);
      const tool = liveStateRef.current.active3DTool;
      const pickedWorld = snap ? snap.worldPos.clone() : pickWorldPoint(sx, sy);
      if (!pickedWorld) return;
      const srv = snap
        ? { easting: snap.easting, northing: snap.northing, elevation: snap.elevation }
        : mapping.toSurvey(pickedWorld);
      const label = snap?.label ?? `N ${srv.northing.toFixed(2)}, E ${srv.easting.toFixed(2)}`;

      if (tool === 'measure') {
        setMeasureStart(prev => {
          if (!prev) {
            setMeasureResult(null);
            return { ...srv, label, worldPos: pickedWorld };
          }
          const dE = srv.easting - prev.easting;
          const dN = srv.northing - prev.northing;
          const dZ = srv.elevation - prev.elevation;
          const horizDist = Math.hypot(dE, dN);
          const slopeDist = Math.hypot(horizDist, dZ);
          const gradePercent = horizDist > 1e-4 ? (dZ / horizDist) * 100 : 0;
          setMeasureResult({
            from: prev,
            to: { ...srv, label, worldPos: pickedWorld },
            horizDist,
            slopeDist,
            deltaZ: dZ,
            bearingText: formatQuadrantBearing(dE, dN),
            gradePercent,
          });
          return null;
        });
      } else if (tool === 'point') {
        setPendingPointDraft({
          easting: Number(srv.easting.toFixed(3)),
          northing: Number(srv.northing.toFixed(3)),
          elevation: Number(srv.elevation.toFixed(3)),
          pointNumber: String(nextAvailablePointNumber),
          description: '3D PICK',
        });
      } else if (tool === 'polyline') {
        setPolylineVertices(prev => {
          const nextVertex = {
            easting: srv.easting,
            northing: srv.northing,
            elevation: srv.elevation,
            pointNumber: snap?.pointNumber,
            worldPos: pickedWorld,
          };
          return [...prev, nextVertex];
        });
      } else if (tool === 'select') {
        if (snap) {
          const details: Array<{ label: string; value: string }> = [
            { label: 'Northing', value: snap.northing.toFixed(3) },
            { label: 'Easting', value: snap.easting.toFixed(3) },
            { label: 'Elevation', value: snap.elevation.toFixed(3) },
          ];
          if (snap.description) details.push({ label: 'Description', value: snap.description });
          if (snap.observationIndex != null) {
            const obs = liveStateRef.current.survey.observations[snap.observationIndex];
            if (obs) {
              details.push({ label: 'Sequence', value: `Shot #${obs.sequence}` });
              if (obs.horizontalDistance != null) {
                details.push({ label: 'Horiz Dist', value: obs.horizontalDistance.toFixed(2) });
              }
            }
          }
          setInspectedEntity({
            title: snap.label,
            subtitle: snap.kind === 'raw-shot' ? 'Field Observation' : snap.kind === 'setup' ? 'Occupied Setup' : 'Project Point',
            easting: snap.easting,
            northing: snap.northing,
            elevation: snap.elevation,
            details,
          });
        } else {
          setInspectedEntity(null);
        }
      }
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      // Normalize line / page deltas to pixels so mice and trackpads share one feel.
      const delta = clamp(
        event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 100 : event.deltaY,
        -240,
        240,
      );
      const mode = liveStateRef.current.cameraFollowMode;

      // Walking is ground-locked; a wheel dolly would lift the eye off the TIN.
      if (mode === 'free' && walkModeRef.current) return;

      // Instrument POV: dolly from behind the tripod into the eyepiece, then zoom optically.
      if (mode === 'instrument-pov') {
        instrumentScopeZoomRef.current = clamp(
          instrumentScopeZoomRef.current - delta * 0.00115,
          0,
          1,
        );
        return;
      }

      const factor = Math.exp(delta * 0.00105);

      // Follow Pole: wheel adjusts the zoom multiplier on the auto-fit framing distance.
      if (mode === 'follow-shot') {
        followZoomFactorRef.current = clamp(
          followZoomFactorRef.current * factor,
          FOLLOW_MIN_ZOOM,
          FOLLOW_MAX_ZOOM,
        );
        setFollowZoom(followZoomFactorRef.current);
        return;
      }

      // Pure dolly along the camera sight axis toward the orbit pivot (never pans the pivot).
      if (mode === 'free') resetFreeLook(false);
      targetRadius = clamp(
        targetRadius * factor,
        camera.lowerRadiusLimit ?? 0.5,
        camera.upperRadiusLimit ?? 150000,
      );
    };

    const onDoubleClick = (event: MouseEvent) => {
      if (typeof document !== 'undefined' && document.pointerLockElement === canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (pickViewCubeZone(event.clientX - rect.left, event.clientY - rect.top)) {
        event.preventDefault();
        return;
      }
      // Walking never teleports: double-click would move the ground-locked eye.
      if (walkModeRef.current) return;
      const picked = pickWorldPoint(event.clientX - rect.left, event.clientY - rect.top);
      if (picked) {
        resetFreeLook();
        targetTarget = picked.clone();
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space') spacePressedRef.current = true;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      // Free fly: hold WASD to move through the site and Q/E to drop or lift.
      // Keyup always removes the code, so switching camera modes cannot stick.
      if (FREE_FLY_KEY_CODES.has(event.code)) {
        if (liveStateRef.current.cameraFollowMode === 'free') {
          flyKeysRef.current.add(event.code);
          if (event.code.startsWith('Key')) event.preventDefault();
        }
        return;
      }
      if (
        event.key === 't' || event.key === 'T'
        || event.key === 'o' || event.key === 'O'
      ) {
        faceViewRef.current?.('top');
      } else if (event.key === 'f' || event.key === 'F') {
        faceViewRef.current?.('front');
      } else if (event.key === 'i' || event.key === 'I') {
        faceViewRef.current?.('iso');
      } else if (event.key === 'p' || event.key === 'P') {
        toggleOrthoRef.current?.();
      } else if (event.key === 'm' || event.key === 'M') {
        const nextTool = liveStateRef.current.active3DTool === 'measure' ? 'select' : 'measure';
        if (nextTool === 'measure') exitFlyPointerLock();
        onActive3DToolChange?.(nextTool);
      } else if (event.key === 'Escape') {
        // First Escape frees the center-locked cursor so the user can adjust
        // HUD controls or inspect points; second Escape exits Free Fly mode.
        if (typeof document !== 'undefined' && document.pointerLockElement === canvas) {
          exitFlyPointerLock();
          return;
        }
        if (performance.now() - lastPointerUnlockAtRef.current < 250) {
          return;
        }
        setMeasureStart(null);
        setMeasureResult(null);
        setPendingPointDraft(null);
        setPolylineVertices([]);
        setInspectedEntity(null);
        dataCollectorFocusRef.current = false;
        setDataCollectorFocus(false);
        flyKeysRef.current.clear();
        resetFreeLook();
        if (walkModeRef.current) {
          walkModeRef.current = false;
          setWalkMode(false);
        }
        onActive3DToolChange?.('select');
        // Escape is the fast way out of the free-flight camera. Follow Pole is
        // the stable playback view; leaving it also clears walk mode above.
        if (liveStateRef.current.cameraFollowMode === 'free') {
          onCameraFollowModeChange?.('follow-shot');
        }
      } else if (event.key === 'Home' || event.key === '0') {
        frameCameraRef.current?.();
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') spacePressedRef.current = false;
      flyKeysRef.current.delete(event.code);
    };

    const onWindowBlur = () => {
      flyKeysRef.current.clear();
      flyVelocity.setAll(0);
      spacePressedRef.current = false;
      viewCubeDragRef.current = null;
      exitFlyPointerLock();
      setBoundaryHover(null);
    };

    const onPointerLockChange = () => {
      const locked = typeof document !== 'undefined' && document.pointerLockElement === canvas;
      pointerLockedRef.current = locked;
      setPointerLocked(locked);
      if (locked) {
        ignoreNextLockedMoveRef.current = true;
        dragRef.current = null;
        viewCubeDragRef.current = null;
        surfaceReviewDragRef.current = null;
        setHoverQuickView(null);
        setBoundaryHover(null);
        hoveredSnapRef.current = null;
        if (snapMarkerMeshRef.current) snapMarkerMeshRef.current.setEnabled(false);
        if (canvas.style.cursor) canvas.style.cursor = '';
      } else {
        ignoreNextLockedMoveRef.current = false;
        lastPointerUnlockAtRef.current = performance.now();
      }
    };

    const onPointerLockError = () => {
      ignoreNextLockedMoveRef.current = false;
      pointerLockedRef.current = false;
      setPointerLocked(false);
    };

    const preventAux = (event: Event) => event.preventDefault();
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', onDoubleClick);
    canvas.addEventListener('auxclick', preventAux);
    canvas.addEventListener('contextmenu', preventAux);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('pointerlockerror', onPointerLockError);

    const resizeObserver = new ResizeObserver(() => activeEngine.resize());
    if (containerRef.current) resizeObserver.observe(containerRef.current);
    activeEngine.runRenderLoop(() => scene.render());
    setSceneReady(true);

    return () => {
      disposed = true;
      setSceneReady(false);
      exitFlyPointerLock();
      requestFlyPointerLockRef.current = null;
      exitFlyPointerLockRef.current = null;
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onDoubleClick);
      canvas.removeEventListener('auxclick', preventAux);
      canvas.removeEventListener('contextmenu', preventAux);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('pointerlockerror', onPointerLockError);
      flyKeysRef.current.clear();
      disposeNode(staticRootRef.current);
      disposeNode(equipmentRootRef.current);
      disposeNode(authoringRootRef.current);
      animalRendererRef.current?.dispose();
      animalRendererRef.current = null;
      animalSimRef.current?.clear();
      animalSimRef.current = null;
      animalPerchesRef.current = [];
      vegetationRootRef.current = null;
      // Basemap root/texture are owned by the basemap effect. Static layer
      // rebuilds (grid/TIN toggles) must not destroy the loaded imagery.
      staticRootRef.current = null;
      groundMeshRef.current = null;
      equipmentRootRef.current = null;
      rtkLinkMeshRef.current = null;
      rtkDigitsRef.current = [];
      progressiveTraceMeshesRef.current = [];
      progressiveTraceKeyRef.current = '';
      authoringRootRef.current = null;
      pastStakePointsRef.current = null;
      futureStakePointsRef.current = null;
      pastPaintPointsRef.current = null;
      futurePaintPointsRef.current = null;
      traverseGlowMaterialRef.current = null;
      traverseCoreMaterialRef.current = null;
      viewCube3DRef.current?.dispose();
      viewCube3DRef.current = null;
      viewCubeDragRef.current = null;
      scene.dispose();
      activeEngine.dispose();
      sceneRef.current = null;
      cameraRef.current = null;
      cameraViewRef.current = null;
      lookAtSkyRef.current = null;
      faceViewRef.current = null;
      stepViewFaceRef.current = null;
      setProjectionModeActionRef.current = null;
      frameCameraRef.current = null;
      toggleOrthoRef.current = null;
      enterOverviewRef.current = null;
      spinOverviewRef.current = null;
      northUpRef.current = null;
      overviewModeRef.current = false;
    };
  }, []);

  // Auto-follow zoom: the persisted setting is the default framing multiplier;
  // the on-canvas control and the mouse wheel adjust the live level.
  useEffect(() => {
    const zoom = clamp(styleSettings.followZoom ?? 1, FOLLOW_MIN_ZOOM, FOLLOW_MAX_ZOOM);
    followZoomDefaultRef.current = zoom;
    followZoomFactorRef.current = zoom;
    setFollowZoom(zoom);
  }, [styleSettings.followZoom]);

  // Travel-speed multiplier shared by free flight and ground walking.
  useEffect(() => {
    flySpeedRef.current = clamp(
      styleSettings.flySpeed ?? 1,
      RAW_REPLAY_FLY_SPEED_MIN,
      RAW_REPLAY_FLY_SPEED_MAX,
    );
  }, [styleSettings.flySpeed]);

  // Keep follow / scope state contiguous whenever the camera mode changes.
  useEffect(() => {
    followZoomFactorRef.current = followZoomDefaultRef.current;
    setFollowZoom(followZoomDefaultRef.current);
    followPanOffsetRef.current.setAll(0);
    followTargetReadyRef.current = false;
    flyKeysRef.current.clear();
    if (cameraFollowMode !== 'follow-shot' && dataCollectorFocusRef.current) {
      dataCollectorFocusRef.current = false;
      setDataCollectorFocus(false);
    }
    if (cameraFollowMode === 'instrument-pov') {
      instrumentScopeZoomRef.current = 0.16;
      instrumentScopeSmoothRef.current = 0.16;
    }
  }, [cameraFollowMode]);

  // Walking only exists inside the free camera; leaving it returns to flight.
  useEffect(() => {
    if (cameraFollowMode === 'free') return;
    walkModeRef.current = false;
    setWalkMode(false);
  }, [cameraFollowMode]);

  // Release center-locked pointer whenever Free Fly exits, overview locks, or a
  // cursor-driven authoring tool (Measure / Point / Polyline / Pan) is active.
  useEffect(() => {
    if (
      cameraFollowMode === 'free'
      && !overviewMode
      && (active3DTool === 'select' || active3DTool === 'orbit')
    ) {
      return;
    }
    exitFlyPointerLockRef.current?.();
  }, [cameraFollowMode, overviewMode, active3DTool]);

  useEffect(() => {
    if (!showEquipment && dataCollectorFocusRef.current) {
      dataCollectorFocusRef.current = false;
      setDataCollectorFocus(false);
    }
  }, [showEquipment]);

  // ── 2. Build Static Scene Geometry (TIN, Contours, Lines, Grid, Tower) ──────
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !sceneReady) return;

    // TIN materials borrow the basemap DynamicTexture. Disposing the old
    // static root with material/texture disposal would take that shared
    // texture down with it and blank the map until the basemap effect reruns.
    // Detach it first so toggling grid/contours/linework only rebuilds
    // geometry, not the imagery.
    const sharedBasemapTexture = basemapTextureRef.current;
    if (sharedBasemapTexture) {
      tinMeshesRef.current.forEach(({ mesh }) => {
        if (mesh.material instanceof StandardMaterial && mesh.material.diffuseTexture === sharedBasemapTexture) {
          mesh.material.diffuseTexture = null;
        }
      });
    }

    disposeNode(staticRootRef.current);
    timedLayersRef.current = [];
    const root = new TransformNode('raw-replay-static', scene);
    staticRootRef.current = root;
    tinMeshesRef.current = [];
    groundMeshRef.current = null;
    lastInstanceKeyRef.current = '';

    const observationsWithCoordinates = survey.observations.filter(
      observation => observation.easting != null && observation.northing != null,
    );

    let minE = Number.POSITIVE_INFINITY;
    let maxE = Number.NEGATIVE_INFINITY;
    let minN = Number.POSITIVE_INFINITY;
    let maxN = Number.NEGATIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;

    const includeCoord = (e: number, n: number, z?: number) => {
      if (!Number.isFinite(e) || !Number.isFinite(n)) return;
      minE = Math.min(minE, e);
      maxE = Math.max(maxE, e);
      minN = Math.min(minN, n);
      maxN = Math.max(maxN, n);
      if (z != null && Number.isFinite(z) && z > -9000 && Math.abs(z) > 1e-4) {
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
      }
    };

    if (survey.bounds) {
      minE = Math.min(minE, survey.bounds.minE);
      maxE = Math.max(maxE, survey.bounds.maxE);
      minN = Math.min(minN, survey.bounds.minN);
      maxN = Math.max(maxN, survey.bounds.maxN);
      if (Number.isFinite(survey.bounds.minZ) && Math.abs(survey.bounds.minZ) > 1e-4) {
        minZ = Math.min(minZ, survey.bounds.minZ);
        maxZ = Math.max(maxZ, survey.bounds.maxZ);
      }
    } else {
      observationsWithCoordinates.forEach(obs => includeCoord(obs.easting!, obs.northing!, obs.elevation));
    }

    projectPoints.forEach(point => {
      if (!point.hidden) includeCoord(point.easting, point.northing, point.elevation);
    });

    if (showTin) {
      surfaceTinSurfaces.forEach(tin => {
        tin.vertices.forEach(v => includeCoord(v.easting, v.northing, v.elevation));
      });
    }

    if (showContours) {
      contourGenerations.filter(g => g.visible).forEach(gen => {
        gen.isoPaths.forEach(path => {
          path.vertices.forEach(v => includeCoord(v.x, v.y, path.elevation));
        });
      });
    }

    if (!Number.isFinite(minE) || !Number.isFinite(minN)) {
      minE = 0;
      maxE = 100;
      minN = 0;
      maxN = 100;
    }
    if (!Number.isFinite(minZ) || !Number.isFinite(maxZ)) {
      minZ = 0;
      maxZ = 0;
    }

    const spanE = Math.max(20, maxE - minE);
    const spanN = Math.max(20, maxN - minN);
    const relief = Math.max(0, maxZ - minZ);
    const span = Math.max(spanE, spanN, 25);
    const originE = (minE + maxE) / 2;
    const originN = (minN + maxN) / 2;
    const originZ = minZ;
    const vExag = clamp(verticalExaggeration, 0.25, 10);

    const mapping: WorldMapping3D = {
      originE,
      originN,
      originZ,
      minE,
      maxE,
      minN,
      maxN,
      minZ,
      maxZ,
      span,
      relief,
      verticalExaggeration: vExag,
      toWorld: (easting, northing, elevation) => new Vector3(
        easting - originE,
        ((elevation ?? originZ) - originZ) * vExag,
        northing - originN,
      ),
      toSurvey: (world) => ({
        easting: world.x + originE,
        northing: world.z + originN,
        elevation: world.y / vExag + originZ,
      }),
    };
    worldRef.current = mapping;

    // A height sweep rebuilds the TIN, its mapping, and the review hull. Pose
    // the hull again so it follows the new world origin and exaggeration.
    if (surfaceReviewOpen && surfaceReviewHullMeshRef.current) {
      surfaceReviewPoseRef.current?.(surfaceReviewPlaneZRef.current);
    }

    // Create fast spatial TIN sampler for draping 2D entities
    const sampler = createFastTinSampler(surfaceTinSurfaces, originZ, minZ);
    samplerRef.current = sampler;

    const cutSequences = surfaceCutSequencesRef.current;
    const cutElevations = surfaceFootprintModel.cutElevations;
    const pointWorld: PointWorld[] = observationsWithCoordinates.map(observation => {
      const isCut = cutSequences.has(observation.sequence);
      const cutSurfaceZ = isCut && sampler.hasTin
        ? sampler.sample(observation.easting!, observation.northing!)
        : null;
      const z = cutSurfaceZ
        ?? (isCut ? cutElevations.get(observation.sequence) : undefined)
        ?? sampler.resolveElevation(
          observation.elevation,
          observation.easting!,
          observation.northing!,
          0,
        );
      return {
        observation,
        position: mapping.toWorld(observation.easting!, observation.northing!, z),
      };
    });
    pointWorldRef.current = pointWorld;
    // Trace geometry is sampled from these display positions. Invalidate it
    // after the rebuild so a sweep can never leave a stale trace on screen.
    surfaceRevisionRef.current += 1;

    // Build Snap Candidates for 3D Osnap, Inspection & Measurement
    const snaps: SnapCandidate3D[] = [];
    // Iterate the unfiltered list so observationIndex stays aligned with
    // survey.observations for the hover quickview lookup.
    survey.observations.forEach((obs, index) => {
      if (obs.easting == null || obs.northing == null) return;
      const isCut = cutSequences.has(obs.sequence);
      const cutSurfaceZ = isCut && sampler.hasTin
        ? sampler.sample(obs.easting, obs.northing)
        : null;
      const z = cutSurfaceZ
        ?? (isCut ? cutElevations.get(obs.sequence) : undefined)
        ?? sampler.resolveElevation(
          obs.elevation,
          obs.easting,
          obs.northing,
          0,
        );
      snaps.push({
        kind: 'raw-shot',
        label: obs.pointNumber ? `PN ${obs.pointNumber}` : `Shot #${obs.sequence}`,
        pointNumber: obs.pointNumber,
        description: obs.description,
        easting: obs.easting,
        northing: obs.northing,
        elevation: z,
        worldPos: mapping.toWorld(obs.easting, obs.northing, z),
        observationIndex: index,
      });
    });
    projectPoints.forEach(pt => {
      if (pt.hidden) return;
      const z = sampler.resolveElevation(pt.elevation, pt.easting, pt.northing, 0);
      snaps.push({
        kind: 'point',
        label: `PT ${pt.pointNumber}`,
        pointNumber: pt.pointNumber,
        description: pt.description,
        easting: pt.easting,
        northing: pt.northing,
        elevation: z,
        worldPos: mapping.toWorld(pt.easting, pt.northing, z),
      });
    });
    snapCandidatesRef.current = snaps;

    // Ground Plane & Adaptive CAD Grid
    // A finite square backdrop shows its far corner as a huge triangular slab
    // once the map/grid are hidden. Use a wide disc so there are no corners to
    // read as terrain, and push the rim past the normal camera range.
    const groundRadius = Math.max(span * 25, 4000);
    const ground = MeshBuilder.CreateDisc('raw-replay-ground', {
      radius: groundRadius,
      tessellation: 96,
    }, scene);
    ground.parent = root;
    // Rotate the XY disc into the XZ plane with its normal facing up.
    ground.rotation.x = -Math.PI / 2;
    // Keep the backdrop clearly below the basemap and remove the polygon
    // offset: the 0.11-unit gap plus ground zOffset 4 made the dark plane
    // punch through the imagery in patches while orbiting.
    ground.position.y = -Math.max(0.9, span * 0.0025);
    ground.receiveShadows = true;
    ground.isPickable = true;
    const groundMat = createMaterial(
      scene,
      'raw-replay-ground-mat',
      '#08121b',
      0.02,
      clamp(groundOpacity, 0.15, 1),
    );
    groundMat.zOffset = 0;
    // The disc normal points down after rotating it into the XZ plane. Two-sided
    // lighting flips it for the face we orbit above, which both lights the
    // ground evenly and lets the bump map perturb a normal that points at the
    // sky instead of one pointing into the earth.
    groundMat.backFaceCulling = false;
    groundMat.twoSidedLighting = true;
    groundMat.bumpTexture = createGroundBumpTexture(scene);
    groundMat.bumpTexture.level = 0.55;
    ground.material = groundMat;
    groundMeshRef.current = ground;

    if (showGrid) {
      const gridExtent = Math.max(span * 1.6, 60);
      const minorStep = niceStep(span / 20) * clamp(gridSpacing, 0.25, 4);
      const majorStep = minorStep * 5;
      const minorLines: Vector3[][] = [];
      const majorLines: Vector3[][] = [];
      const gridY = -Math.max(0.06, span * 0.00025);
      for (let value = -Math.ceil(gridExtent / minorStep) * minorStep; value <= gridExtent; value += minorStep) {
        const target = Math.abs(value % majorStep) < minorStep * 0.01 ? majorLines : minorLines;
        target.push([new Vector3(value, gridY, -gridExtent), new Vector3(value, gridY, gridExtent)]);
        target.push([new Vector3(-gridExtent, gridY, value), new Vector3(gridExtent, gridY, value)]);
      }
      const gridColor = toColor(styleSettings.gridColor, '#38bdf8');
      const gridDashUnit = Math.max(0.2, span * 0.004);
      const minorGrid = createStyledLineMesh(
        scene,
        'raw-replay-grid-minor',
        minorLines.map(points => ({ points, color: gridColor.scale(0.68) })),
        {
          alpha: 0.22 * clamp(gridOpacity, 0.05, 1),
          lineType: styleSettings.gridLineType,
          lineWeight: styleSettings.gridLineWeight,
          dashUnit: gridDashUnit,
          renderingGroupId: 0,
        },
      );
      if (minorGrid) {
        minorGrid.parent = root;
        timedLayersRef.current.push({ mesh: minorGrid, key: 'grid' });
      }
      const majorGrid = createStyledLineMesh(
        scene,
        'raw-replay-grid-major',
        majorLines.map(points => ({ points, color: gridColor })),
        {
          alpha: 0.38 * clamp(gridOpacity, 0.05, 1),
          lineType: styleSettings.gridLineType,
          lineWeight: styleSettings.gridLineWeight,
          dashUnit: gridDashUnit,
          renderingGroupId: 0,
        },
      );
      if (majorGrid) {
        majorGrid.parent = root;
        timedLayersRef.current.push({ mesh: majorGrid, key: 'grid' });
      }
    }

    // 3D TIN Surfaces (with computed vertex normals, hypsometric colors, UV coordinates for basemap draping, and optional wireframe)
    // Review mode shows its mesh even when the terrain layer is normally off.
    if (showTin || surfaceReviewOpen) {
      // Must match the composite basemap extent exactly. A tighter pad samples
      // a magnified crop of the texture and shows the map as offset chunks.
      const uvExtent = rawReplayBasemapExtent(mapping);
      const uvMinE = uvExtent.minE;
      const uvMaxE = uvExtent.maxE;
      const uvMinN = uvExtent.minN;
      const uvMaxN = uvExtent.maxN;

      surfaceTinSurfaces.forEach((tin, tinIndex) => {
        if (tin.vertices.length === 0 || tin.triangles.length === 0) return;
        const positions: number[] = [];
        const colors: number[] = [];
        const uvs: number[] = [];
        const indices: number[] = [];
        const wireLines: Vector3[][] = [];

        tin.vertices.forEach(vertex => {
          const position = mapping.toWorld(vertex.easting, vertex.northing, vertex.elevation);
          positions.push(position.x, position.y, position.z);
          const t = relief > 0 ? clamp((vertex.elevation - minZ) / relief, 0, 1) : 0.5;
          const c = elevationToHypsometricColor(t);
          colors.push(c.r, c.g, c.b, 1);
          const u = (vertex.easting - uvMinE) / Math.max(1, uvMaxE - uvMinE);
          const v = (vertex.northing - uvMinN) / Math.max(1, uvMaxN - uvMinN);
          uvs.push(u, v);
        });

        tin.triangles.forEach(triangle => {
          const [i0, i1, i2] = triangle;
          if (i0 < tin.vertices.length && i1 < tin.vertices.length && i2 < tin.vertices.length) {
            indices.push(i0, i1, i2);
            if (showTinWireframe && wireLines.length < 18000) {
              const v0 = tin.vertices[i0];
              const v1 = tin.vertices[i1];
              const v2 = tin.vertices[i2];
              const p0 = mapping.toWorld(v0.easting, v0.northing, v0.elevation + 0.04);
              const p1 = mapping.toWorld(v1.easting, v1.northing, v1.elevation + 0.04);
              const p2 = mapping.toWorld(v2.easting, v2.northing, v2.elevation + 0.04);
              wireLines.push([p0, p1, p2, p0]);
            }
          }
        });
        if (indices.length === 0) return;

        const normals: number[] = [];
        VertexData.ComputeNormals(positions, indices, normals);

        const mesh = new Mesh(`raw-replay-tin-${tinIndex}`, scene);
        const data = new VertexData();
        data.positions = positions;
        data.indices = indices;
        data.normals = normals;
        data.colors = colors;
        data.uvs = uvs;
        data.applyToMesh(mesh, false);
        mesh.parent = root;
        mesh.receiveShadows = true;
        mesh.isPickable = true;
        // A draped TIN is the ground surface, not a veil over it. The
        // hypsometric vertex colors are for the no-imagery view; multiplying
        // them into the aerial texture is what produced the blue film. Keep
        // the draped mesh opaque and texture-only.
        const drapeTexture = showBasemap ? basemapTextureRef.current : null;
        mesh.hasVertexAlpha = false;
        mesh.useVertexColors = !drapeTexture;

        const material = new StandardMaterial(`raw-replay-tin-mat-${tinIndex}`, scene);
        material.diffuseColor = Color3.White();
        material.emissiveColor = drapeTexture
          ? new Color3(0.45, 0.45, 0.45)
          : new Color3(0.08, 0.14, 0.16);
        material.specularColor = new Color3(0.06, 0.08, 0.1);
        material.alpha = clamp(groundOpacity, 0.15, 1);
        material.backFaceCulling = false;
        material.zOffset = 1;
        if (drapeTexture) {
          material.diffuseTexture = drapeTexture;
        }
        mesh.material = material;
        tinMeshesRef.current.push({ mesh, minE: uvMinE, maxE: uvMaxE, minN: uvMinN, maxN: uvMaxN });

        if (wireLines.length > 0) {
          const wireMesh = MeshBuilder.CreateLineSystem(`raw-replay-tin-wire-${tinIndex}`, {
            lines: wireLines,
          }, scene);
          wireMesh.parent = root;
          wireMesh.color = toColor(tin.color, '#22d3ee');
          wireMesh.alpha = 0.45;
          wireMesh.isPickable = false;
          wireMesh.renderingGroupId = 1;
        }
      });

      // The basemap reaches past the shots, so the terrain must too. This apron
      // starts on the surveyed hull (sampling the TIN where it exists) and
      // blends outward to the mean shot elevation, giving the imagery ground
      // to drape over instead of a dark void beyond the point area.
      if (surveyFootprint.length >= 3) {
        const apron = buildRawReplayApronGeometry({
          footprint: surveyFootprint,
          extent: uvExtent,
          mapping,
          sampleElevation: (easting, northing) => sampler.sample(easting, northing),
          flatElevation: surveyAverageElevation ?? surfaceFootprintModel.fallback,
          ringCount: 14,
          outlineLift: Math.max(0.18, span * 0.0018),
        });
        if (apron) {
          const apronMesh = new Mesh('raw-replay-terrain-apron', scene);
          const apronNormals: number[] = [];
          VertexData.ComputeNormals(apron.positions, apron.indices, apronNormals);
          const apronData = new VertexData();
          apronData.positions = apron.positions;
          apronData.indices = apron.indices;
          apronData.normals = apronNormals;
          apronData.colors = apron.colors;
          apronData.uvs = apron.uvs;
          apronData.applyToMesh(apronMesh, false);
          apronMesh.parent = root;
          apronMesh.receiveShadows = true;
          apronMesh.isPickable = true;
          apronMesh.hasVertexAlpha = false;

          const apronDrape = showBasemap ? basemapTextureRef.current : null;
          apronMesh.useVertexColors = !apronDrape;
          const apronMaterial = new StandardMaterial('raw-replay-terrain-apron-mat', scene);
          apronMaterial.diffuseColor = Color3.White();
          apronMaterial.emissiveColor = apronDrape
            ? new Color3(0.45, 0.45, 0.45)
            : new Color3(0.08, 0.14, 0.16);
          apronMaterial.specularColor = new Color3(0.06, 0.08, 0.1);
          apronMaterial.alpha = clamp(groundOpacity, 0.15, 1);
          apronMaterial.backFaceCulling = false;
          // The TIN sits one bias step above so the shared inner ring never
          // z-fights; the apron is the ground under and around it.
          apronMaterial.zOffset = 0;
          if (apronDrape) apronMaterial.diffuseTexture = apronDrape;
          apronMesh.material = apronMaterial;
          // Register with the TIN meshes so the basemap effect drapes the
          // composite texture and the terrain opacity sliders include it.
          tinMeshesRef.current.push({ mesh: apronMesh, minE: uvMinE, maxE: uvMaxE, minN: uvMinN, maxN: uvMaxN });
        }
      }
    }

    // Whichever ground is actually drawn: the textured TIN/apron when terrain
    // is visible, otherwise the flat basemap quad just below the mapping
    // origin. Project linework is draped onto this surface so paint and
    // imagery share one plane.
    const terrainGroundVisible = (showTin || surfaceReviewOpen) && surfaceTinSurfaces.length > 0;
    const flatGroundElevation = mapping.originZ
      - Math.max(0.35, span * 0.001) / mapping.verticalExaggeration;
    const drawnGroundElevation = (easting: number, northing: number) => (terrainGroundVisible
      ? sampler.sample(easting, northing)
        ?? surveyAverageElevation
        ?? surfaceFootprintModel.fallback
      : flatGroundElevation);
    const groundPaintLift = Math.max(0.025, span * 0.00018);

    // Bold dashed outline of the surveyed area, painted onto the visible
    // ground. Resampling every hull edge keeps the dashes on TIN ridges and
    // dips instead of chording between corners. With the terrain layer off it
    // rests on the flat basemap instead of floating at surveyed heights that
    // are not being drawn.
    surveyBoundaryPointsRef.current = [];
    if (surveyFootprint.length >= 3) {
      const boundaryPoints = buildGroundHuggingLoop(
        surveyFootprint,
        terrainGroundVisible ? sampler : null,
        mapping,
        drawnGroundElevation,
        {
          maxSamples: 900,
          lift: groundPaintLift,
        },
      );
      if (boundaryPoints.length >= 4) {
        const boundaryMesh = createStyledLineMesh(
          scene,
          'raw-replay-survey-boundary',
          [{ points: boundaryPoints, color: Color3.FromHexString('#fbbf24') }],
          {
            alpha: 0.96,
            lineType: 'dashed',
            lineWeight: 3.6,
            dashUnit: Math.max(0.5, span * 0.018),
            renderingGroupId: 1,
            zOffset: -2,
          },
        );
        if (boundaryMesh) {
          boundaryMesh.parent = root;
          boundaryMesh.isPickable = false;
          surveyBoundaryPointsRef.current = boundaryPoints.map(point => point.clone());
        }
      }
    }

    // A draped TIN owns the ground imagery. Hide the fallback disc so the map
    // cannot appear on a second flat surface outside the mesh.
    if (groundMeshRef.current) {
      const hasDrapedTin = showBasemap && Boolean(basemapTextureRef.current) && tinMeshesRef.current.length > 0;
      groundMeshRef.current.setEnabled(!hasDrapedTin);
    }

    // 3D Contour Generations (IsoPaths)
    if (showContours && contourGenerations.length > 0) {
      const { majorLines, minorLines } = buildContourGenerationLines3D(contourGenerations, mapping);
      const contourDashUnit = Math.max(0.2, span * 0.004);
      const contourOpacity = clamp(styleSettings.contourOpacity, 0.05, 1);
      const minorMesh = createStyledLineMesh(
        scene,
        'raw-replay-contours-minor',
        minorLines.map(points => ({ points, color: toColor(styleSettings.contourMinorColor, '#38bdf8') })),
        {
          alpha: 0.65 * contourOpacity,
          lineType: styleSettings.contourLineType,
          lineWeight: styleSettings.contourLineWeight,
          dashUnit: contourDashUnit,
          renderingGroupId: 1,
        },
      );
      if (minorMesh) {
        minorMesh.parent = root;
        timedLayersRef.current.push({ mesh: minorMesh, key: 'contours' });
      }
      const majorMesh = createStyledLineMesh(
        scene,
        'raw-replay-contours-major',
        majorLines.map(points => ({ points, color: toColor(styleSettings.contourMajorColor, '#fbbf24') })),
        {
          alpha: 0.96 * contourOpacity,
          lineType: styleSettings.contourLineType,
          lineWeight: styleSettings.contourLineWeight,
          dashUnit: contourDashUnit,
          renderingGroupId: 1,
        },
      );
      if (majorMesh) {
        majorMesh.parent = root;
        timedLayersRef.current.push({ mesh: majorMesh, key: 'contours' });
      }
    }

    // 3D Project Lines (including tessellated curves, circles, contour lines, breaklines), Centerlines & Boundaries
    if (showProjectLines) {
      const pointMap = new Map(projectPoints.map(point => [point.pointNumber, point]));
      const sources: StyledLineSource[] = [];
      const projectOverride = styleSettings.projectColorMode === 'custom'
        ? toColor(styleSettings.projectColor, '#22d3ee')
        : null;
      const projectOpacity = clamp(styleSettings.projectOpacity, 0.05, 1);

      projectLines.slice(0, 24000).forEach(line => {
        const isContourLine = line.type === 'contour-major' || line.type === 'contour-minor';
        if (isContourLine && !showContours) return;
        const pts = tessellateSurveyLine3D(line, pointMap, sampler, mapping);
        if (!pts || pts.length < 2) return;
        const fallbackHex = line.type === 'contour-major'
          ? '#fbbf24'
          : line.type === 'contour-minor'
            ? '#38bdf8'
            : line.type === 'breakline'
              ? '#f472b6'
              : '#22d3ee';
        sources.push({ points: pts, color: projectOverride ?? toColor(line.color, fallbackHex) });
      });

      centerlines.forEach(cl => {
        const pts = tessellateCenterline3D(cl, sampler, mapping);
        if (pts.length >= 2) {
          sources.push({ points: pts, color: projectOverride ?? new Color3(0.98, 0.38, 0.48) });
        }
      });

      boundaryFiles.forEach(bf => {
        const segs = tessellateBoundaryFile3D(bf, pointMap, sampler, mapping, {
          groundElevationAt: drawnGroundElevation,
          lift: groundPaintLift,
          step: Math.max(0.5, span * 0.01),
          maxSamples: 48,
          subdivide: terrainGroundVisible,
        });
        segs.forEach(seg => {
          sources.push({ points: seg, color: projectOverride ?? new Color3(0.98, 0.78, 0.16) });
        });
      });

      hatches.forEach(hatch => {
        if (hatch.hidden || !hatch.loops) return;
        const hatchColor = projectOverride ?? toColor(hatch.color, '#34d399');
        hatch.loops.forEach(loop => {
          if (!loop.vertices || loop.vertices.length < 3) return;
          const pts = drapeSurveyPolyline(
            loop.vertices.map(vertex => ({ easting: vertex.x, northing: vertex.y })),
            terrainGroundVisible ? sampler : null,
            mapping,
            drawnGroundElevation,
            {
              closed: true,
              lift: groundPaintLift,
              step: Math.max(0.5, span * 0.01),
              maxSamples: 1500,
              subdivide: terrainGroundVisible,
            },
          );
          if (pts.length >= 2) sources.push({ points: pts, color: hatchColor });
        });
      });

      const projectMesh = createStyledLineMesh(scene, 'raw-replay-project-lines', sources, {
        alpha: projectOpacity,
        lineType: styleSettings.projectLineType,
        lineWeight: styleSettings.projectLineWeight,
        dashUnit: Math.max(0.2, span * 0.005),
        renderingGroupId: 1,
        zOffset: -2,
      });
      if (projectMesh) {
        projectMesh.parent = root;
        timedLayersRef.current.push({ mesh: projectMesh, key: 'project' });
      }
    }

    // Survey trace is drawn live in the render loop (past shots only, never pre-rendered).

    // Traverse Path connecting occupied setups — thin neon glow, not a heavy gold ribbon.
    traverseGlowMaterialRef.current = null;
    traverseCoreMaterialRef.current = null;
    if (showTraverse) {
      const setupEndpoints = survey.setups
        .filter(setup => setup.easting != null && setup.northing != null)
        .map(setup => {
          const z = sampler.resolveElevation(setup.elevation, setup.easting!, setup.northing!, 0.22);
          return {
            easting: setup.easting!,
            northing: setup.northing!,
            world: mapping.toWorld(setup.easting!, setup.northing!, z),
          };
        });
      const setupPoints: Vector3[] = [];
      setupEndpoints.forEach((endpoint, index) => {
        if (index === 0) {
          setupPoints.push(endpoint.world);
          return;
        }
        setupPoints.push(...buildSurfaceHuggingSegment(
          sampler,
          mapping,
          setupEndpoints[index - 1],
          endpoint,
          clamp(span * 0.00022, 0.04, 0.28),
        ).slice(1));
      });
      if (setupPoints.length > 1) {
        // The traverse already has a 1px line; keep the glow tube slim so it
        // cannot become a giant cyan pipe in a close orbit.
        const coreRadius = clamp(span * 0.00012, 0.02, 0.12);
        const glowRadius = coreRadius * 2.8;

        const traverseColor = toColor(styleSettings.traverseColor, '#7dd3fc');
        const glowMaterial = new StandardMaterial('raw-replay-traverse-glow-mat', scene);
        glowMaterial.diffuseColor = Color3.Black();
        glowMaterial.emissiveColor = traverseColor;
        glowMaterial.disableLighting = true;
        glowMaterial.alpha = clamp(0.05 + styleSettings.traverseGlow * 0.2, 0.03, 0.4);
        glowMaterial.alphaMode = Constants.ALPHA_ADD;
        glowMaterial.backFaceCulling = false;
        traverseGlowMaterialRef.current = glowMaterial;
        const glow = MeshBuilder.CreateTube('raw-replay-traverse-glow', {
          path: setupPoints,
          radius: glowRadius,
          tessellation: 8,
        }, scene);
        glow.parent = root;
        glow.material = glowMaterial;
        glow.isPickable = false;
        glow.renderingGroupId = 2;
        timedLayersRef.current.push({ mesh: glow, key: 'traverse' });

        const coreMaterial = new StandardMaterial('raw-replay-traverse-core-mat', scene);
        coreMaterial.diffuseColor = Color3.Black();
        coreMaterial.emissiveColor = traverseColor.scale(1.15);
        coreMaterial.disableLighting = true;
        coreMaterial.alpha = clamp(0.55 + styleSettings.traverseGlow * 0.45, 0.35, 1);
        coreMaterial.alphaMode = Constants.ALPHA_ADD;
        coreMaterial.backFaceCulling = false;
        traverseCoreMaterialRef.current = coreMaterial;
        const core = MeshBuilder.CreateTube('raw-replay-traverse-core', {
          path: setupPoints,
          radius: coreRadius,
          tessellation: 8,
        }, scene);
        core.parent = root;
        core.material = coreMaterial;
        core.isPickable = false;
        core.renderingGroupId = 2;
        timedLayersRef.current.push({ mesh: core, key: 'traverse' });

        const traverseLine = createStyledLineMesh(scene, 'raw-replay-traverse-path', [
          { points: setupPoints, color: traverseColor },
        ], {
          alpha: 0.9,
          lineType: styleSettings.traverseLineType,
          lineWeight: styleSettings.traverseLineWeight,
          dashUnit: Math.max(0.2, span * 0.004),
          renderingGroupId: 2,
          zOffset: -2,
        });
        if (traverseLine) {
          traverseLine.parent = root;
          timedLayersRef.current.push({ mesh: traverseLine, key: 'traverse' });
        }
      }
    }

    // Setup Monument Ground Rings
    survey.setups.forEach(setup => {
      if (setup.easting == null || setup.northing == null) return;
      const z = sampler.resolveElevation(setup.elevation, setup.easting, setup.northing, 0.08);
      // Monument rings are scene dressing, not site-scaled linework. Scaling
      // the diameter with span produced enormous yellow hoops at close zoom.
      const ring = MeshBuilder.CreateTorus(`raw-replay-setup-ring-${setup.id}`, {
        diameter: clamp(span * 0.0035, 1.2, 6),
        thickness: clamp(span * 0.00035, 0.04, 0.2),
        tessellation: 32,
      }, scene);
      ring.parent = root;
      ring.position = mapping.toWorld(setup.easting, setup.northing, z);
      const material = new StandardMaterial(`raw-replay-ring-mat-${setup.id}`, scene);
      material.emissiveColor = new Color3(0.95, 0.62, 0.12);
      material.disableLighting = true;
      material.alpha = 0.65;
      ring.material = material;
      ring.isPickable = false;
    });

    // Past & future shot markers — stakeout shots stand as wooden stakes; the
    // point-marker effect paints every other shot directly onto the TIN.
    const stakeGrain = new DynamicTexture('raw-replay-stake-grain', { width: 64, height: 256 }, scene, false);
    const ctx = stakeGrain.getContext();
    if (ctx) {
      ctx.fillStyle = '#9c6b3f';
      ctx.fillRect(0, 0, 64, 256);
      for (let i = 0; i < 24; i += 1) {
        const x = (i * 19) % 64;
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(58, 34, 17, 0.32)' : 'rgba(224, 175, 118, 0.16)';
        ctx.lineWidth = i % 3 === 0 ? 1.5 : 0.8;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 1.5, 82);
        ctx.lineTo(x - 1, 174);
        ctx.lineTo(x + 0.5, 256);
        ctx.stroke();
      }
      stakeGrain.update();
    }

    const makeStakeMaterial = (name: string, future: boolean) => {
      const material = new StandardMaterial(name, scene);
      material.diffuseColor = Color3.White();
      material.diffuseTexture = stakeGrain;
      material.specularColor = Color3.FromHexString('#3b2413').scale(0.12);
      material.emissiveColor = Color3.FromHexString('#2c190c').scale(0.18 + styleSettings.pointGlow * 0.12);
      material.alpha = future ? 0.58 : 1;
      material.alphaMode = Constants.ALPHA_COMBINE;
      material.backFaceCulling = true;
      return material;
    };
    const createMarkerPair = (
      shape: ShotMarkerShape,
      label: string,
      materialFor: (future: boolean) => StandardMaterial,
      pastRef: { current: Mesh | null },
      futureRef: { current: Mesh | null },
    ) => {
      const past = createShotMarkerMesh(scene, `raw-replay-past-${label}`, shape, styleSettings.pointLineWeight);
      past.parent = root;
      past.material = materialFor(false);
      past.renderingGroupId = 2;
      past.setEnabled(false); // Enabled only when thinInstanceCount > 0 so (0,0,0) never flashes!
      pastRef.current = past;

      const future = createShotMarkerMesh(scene, `raw-replay-future-${label}`, shape, styleSettings.pointLineWeight);
      future.parent = root;
      future.material = materialFor(true);
      future.renderingGroupId = 2;
      future.setEnabled(false);
      futureRef.current = future;
    };

    createMarkerPair(
      'stake',
      'stake-points',
      future => makeStakeMaterial(`raw-replay-stake-${future ? 'future' : 'past'}-mat`, future),
      pastStakePointsRef,
      futureStakePointsRef,
    );
    // GNSS reference: a local tripod base or a distant network/NTRIP tower.
    const localBaseSetup = survey.setups.find(
      item => item.equipment === 'gnss-base' && item.easting != null && item.northing != null,
    );
    const isLocalBase = base?.reference === 'local-base';
    baseRigAnchorRef.current = null;
    gnssBaseRigRef.current?.root.setEnabled(false);

    if (isLocalBase && base && showTower) {
      const bearing = (base.bearingDeg * Math.PI) / 180;
      let baseWorld: Vector3;
      if (localBaseSetup?.easting != null && localBaseSetup.northing != null) {
        baseWorld = mapping.toWorld(
          localBaseSetup.easting,
          localBaseSetup.northing,
          sampler.resolveElevation(localBaseSetup.elevation, localBaseSetup.easting, localBaseSetup.northing, 0),
        );
      } else if (base.easting != null && base.northing != null) {
        baseWorld = mapping.toWorld(
          base.easting,
          base.northing,
          sampler.resolveElevation(base.elevation, base.easting, base.northing, 0),
        );
      } else {
        const localDistance = base.distanceM * (survey.job.units === 'meter' ? 1 : 3.28084);
        const visualDistance = clamp(localDistance, span * 0.42, span * 1.05);
        baseWorld = new Vector3(Math.sin(bearing) * visualDistance, 0, Math.cos(bearing) * visualDistance);
      }
      baseRigAnchorRef.current = baseWorld;
      towerAnchorRef.current = baseWorld;
      towerTopPosRef.current = null;
      gnssBaseRigRef.current?.updatePose(baseWorld, 1, 1);
      if (towerLabelRef.current) {
        towerLabelRef.current.style.display = 'block';
        towerLabelRef.current.textContent = `${base.label} · Local base · ${formatBearing(base.bearingDeg)} · ${(base.distanceM / 1000).toFixed(base.distanceM >= 10000 ? 0 : 1)} km${base.approximate ? ' · approx' : ''}`;
      }
    } else {
      const towerVisualDistance = base && showTower && base.reference !== 'local-base'
        ? (() => {
          const distanceInSceneUnits = base.visualDistanceM * (survey.job.units === 'meter' ? 1 : 3.28084);
          return clamp(distanceInSceneUnits, span * 1.35, span * 2.8);
        })()
        : 0;
      let towerHeight = 0;
      if (showTower && base && base.reference !== 'local-base') {
        const bearing = (base.bearingDeg * Math.PI) / 180;
        towerHeight = clamp(span * 0.11, 38, 210);
        const tower = buildTower(
          scene,
          root,
          new Vector3(Math.sin(bearing) * towerVisualDistance, 0, Math.cos(bearing) * towerVisualDistance),
          span,
          towerHeight,
        );
        towerAnchorRef.current = tower.anchor;
        towerTopPosRef.current = tower.topPosition;
        const towerShadow = shadowGeneratorRef.current;
        if (towerShadow) {
          tower.root.getChildMeshes().forEach(mesh => {
            mesh.receiveShadows = true;
            towerShadow.addShadowCaster(mesh, true);
          });
        }
        if (towerLabelRef.current) {
          towerLabelRef.current.textContent = `${base.label} · ${formatBearing(base.bearingDeg)} · ${(base.distanceM / 1000).toFixed(base.distanceM >= 10000 ? 0 : 1)} km${base.approximate ? ' · approx' : ''}`;
        }
      } else {
        towerAnchorRef.current = null;
        towerTopPosRef.current = null;
        if (towerLabelRef.current) towerLabelRef.current.style.display = 'none';
      }
    }

    // Celestial sky: real positions for the recorded field time and GNSS location.
    const skyContext = resolveSkyContext(survey);
    const skyRadius = clamp(span * 6, 3200, 45000);
    // The celestial horizon disc is a huge depth-writing plane. Drop it below
    // both ground layers with a real gap; otherwise it sits between the map
    // quad and the dark backdrop and flashes through the imagery at grazing
    // angles (even when the CAD grid is off). The added drop is a fraction of
    // a degree at the sky radius, so the visible horizon does not move.
    const groundBackdropY = -Math.max(0.9, span * 0.0025);
    const basemapQuadY = -Math.max(0.35, span * 0.001);
    const horizonFloorY = Math.min(groundBackdropY, basemapQuadY) - Math.max(4, span * 0.003);
    const celestial = createCelestialSky(
      scene,
      skyRadius,
      `${survey.fileName}|${survey.parsedAt}|${skyContext.dateMs}`,
      horizonFloorY,
    );
    celestial.root.parent = root;
    celestialSkyRef.current = celestial;
    const weatherEffectsEnabled = showAtmosphere && showClouds;
    celestial.setCloudsEnabled(weatherEffectsEnabled);
    // A forced sky time keeps the file date but replaces the clock, so the
    // sun, gradient, stars and scene lighting all evaluate at that hour.
    const recordedSkyClockMs = styleSettings.skyTimeMode === 'fixed'
      ? fixedSkyClockMs(skyContext.fieldClockMs, styleSettings.skyTime) ?? skyContext.fieldClockMs
      : skyContext.fieldClockMs;
    const skyDateMs = recordedSkyClockMs != null
      ? wallClockToUtcMs(recordedSkyClockMs, skyContext.longitudeDeg)
      : skyContext.dateMs;
    // A hidden weather layer also clears the overcast lighting and
    // precipitation that the historical weather would otherwise apply. The
    // sky itself remains visible and lit by the same sun.
    const skyWeather = weatherEffectsEnabled
      ? weatherState
      : weatherState
        ? {
            ...weatherState,
            cloudCover: 0,
            overcast: 0,
            haze: 0,
            precipitation: 'none' as const,
            precipitationIntensity: 0,
          }
        : null;
    const resolvedSky = celestial.update(
      skyDateMs,
      skyContext.latitudeDeg,
      skyContext.longitudeDeg,
      recordedSkyClockMs,
      skyWeather,
    );
    applySkyLighting(resolvedSky, scene, skyWeather, weatherEffectsEnabled);
    setSkyState({
      ...resolvedSky,
      approximateLocation: skyContext.approximateLocation,
      approximateTime: skyContext.approximateTime,
    });

    const camera = cameraRef.current;
    if (camera) {
      camera.minZ = Math.max(0.25, span * 0.0005);
      camera.maxZ = Math.max(20000, span * 32);
      const fitRadius = Math.max(
        36,
        Math.max(spanE, spanN) * 1.35,
        relief * vExag * 2.2,
      );
      const baseLowerRadiusLimit = Math.max(0.8, span * 0.006);
      const baseUpperRadiusLimit = Math.max(8000, span * 25);
      baseRadiusLimitsRef.current = { lower: baseLowerRadiusLimit, upper: baseUpperRadiusLimit };
      camera.lowerRadiusLimit = baseLowerRadiusLimit;
      camera.upperRadiusLimit = baseUpperRadiusLimit;
      frameCameraRef.current = () => {
        const plan = overviewModeRef.current;
        const zone: ViewCubeZone = plan ? 'top' : HOME_VIEW_ZONE;
        const homeAngles = resolveViewCubeAngles(zone, -Math.PI / 2);
        lastAlignedZoneRef.current = zone;
        setActiveViewFace(zone);
        viewCube3DRef.current?.setActiveFace(zone);
        cameraViewRef.current?.(
          new Vector3(0, (relief * vExag) * 0.25, 0),
          fitRadius,
          plan ? -Math.PI / 2 : homeAngles.alpha,
          plan ? BASE_LOWER_BETA_LIMIT : homeAngles.beta,
        );
      };
      const frameKey = `${survey.fileName}|${survey.parsedAt}`;
      if (framedSurveyRef.current !== frameKey) {
        framedSurveyRef.current = frameKey;
        frameCameraRef.current();
      }
    }
  }, [
    survey,
    base,
    showProjectLines,
    showTraverse,
    showTower,
    showTin,
    showTinWireframe,
    showContours,
    showGrid,
    gridSpacing,
    gridOpacity,
    verticalExaggeration,
    projectPoints,
    projectLines,
    surfaceTinSurfaces,
    surfaceFootprintModel,
    surveyFootprint,
    surveyAverageElevation,
    contourGenerations,
    centerlines,
    boundaryFiles,
    hatches,
    applySkyLighting,
    styleSettings.pointLineWeight,
    styleSettings.gridColor,
    styleSettings.gridLineType,
    styleSettings.gridLineWeight,
    styleSettings.contourMinorColor,
    styleSettings.contourMajorColor,
    styleSettings.contourLineType,
    styleSettings.contourLineWeight,
    styleSettings.contourOpacity,
    styleSettings.projectColorMode,
    styleSettings.projectColor,
    styleSettings.projectLineType,
    styleSettings.projectLineWeight,
    styleSettings.projectOpacity,
    styleSettings.traverseColor,
    styleSettings.traverseLineType,
    styleSettings.traverseLineWeight,
    sceneReady,
  ]);

  // ── 2b. Third-party context layer (OSM + USGS 3DEP) ───────────────────────
  // Kept separate from the survey static root: toggling context must never
  // rebuild the TIN, contours or linework, and context must never be disposed
  // as if it were survey geometry.
  useEffect(() => {
    if (!sceneReady) return;
    const scene = sceneRef.current;
    const mapping = worldRef.current;
    if (!scene || !mapping) return;

    let cancelled = false;
    let layer: ContextSceneLayer | null = null;
    setContextRenderError(null);

    if (sceneContext) {
      const fallbackElevation = surveyAverageElevation ?? survey.bounds?.minZ ?? 0;
      const latitude = (sceneContext.boundsWgs84[1] + sceneContext.boundsWgs84[3]) / 2;

      void createContextSceneLayer({
        scene,
        document: sceneContext,
        mapping,
        layers: contextLayers,
        verticalMetersPerUnit: surveyVerticalMetersPerUnit(survey.job.units),
        horizontalUnitsPerMeter: horizontalUnitsPerMeterForEpsg(sceneContext.crs.epsg, latitude),
        fallbackElevation,
        shadowGenerator: shadowGeneratorRef.current,
      }).then(nextLayer => {
        if (cancelled) {
          nextLayer?.dispose();
          return;
        }
        layer = nextLayer;
        contextLayerRef.current = nextLayer;
        if (!nextLayer) {
          setContextRenderError('The context CRS could not be projected into this scene.');
        }
      }).catch(error => {
        if (cancelled) return;
        setContextRenderError(error instanceof Error ? error.message : '3D context could not be drawn.');
      });
    }

    return () => {
      cancelled = true;
      layer?.dispose();
      if (contextLayerRef.current === layer) contextLayerRef.current = null;
    };
  }, [sceneReady, sceneContext, contextLayers, verticalExaggeration, survey.parsedAt, surveyAverageElevation]);

  // Re-evaluate the sky as the playhead advances through recorded field time.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!sceneReady || !scene) return;
    const context = resolveSkyContext(survey);
    const index = clamp(playhead, 0, Math.max(0, survey.observations.length - 1));
    const observation = survey.observations[index];
    // Observation timestamps are the recorded local clock, not UTC. A forced
    // sky time keeps the observation date and replaces only the clock.
    const fileClockMs = observation?.fieldTimeMs ?? context.fieldClockMs;
    const recordedClockMs = styleSettings.skyTimeMode === 'fixed'
      ? fixedSkyClockMs(fileClockMs, styleSettings.skyTime) ?? fileClockMs
      : fileClockMs;
    const dateMs = recordedClockMs != null
      ? wallClockToUtcMs(recordedClockMs, context.longitudeDeg)
      : Date.now();
    const weatherEffectsEnabled = showAtmosphere && showClouds;
    const skyWeather = weatherEffectsEnabled
      ? weatherState
      : weatherState
        ? {
            ...weatherState,
            cloudCover: 0,
            overcast: 0,
            haze: 0,
            precipitation: 'none' as const,
            precipitationIntensity: 0,
          }
        : null;
    // Keep the celestial rig enabled; only the weather layers follow the
    // atmosphere toggle. The sky, sun, moon and stars remain visible.
    celestialSkyRef.current?.setCloudsEnabled(weatherEffectsEnabled);
    const sky = celestialSkyRef.current?.update(
      dateMs,
      context.latitudeDeg,
      context.longitudeDeg,
      recordedClockMs,
      skyWeather,
    );
    if (!sky) return;
    applySkyLighting(sky, scene, skyWeather, weatherEffectsEnabled);
    setSkyState({
      ...sky,
      approximateLocation: context.approximateLocation,
      approximateTime: context.approximateTime,
    });
  }, [
    playhead,
    sceneReady,
    survey,
    applySkyLighting,
    styleSettings.skyTimeMode,
    styleSettings.skyTime,
    weatherState,
    showClouds,
    showAtmosphere,
  ]);

  // Global illumination scales the indirect fill live. The sun, rim and
  // shadow stage stay direct so recorded-time shading is unchanged.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!sceneReady || !scene) return;
    const globalIllumination = clamp(styleSettings.globalIllumination ?? 1, 0, 2);
    const base = indirectLightBaseRef.current;
    if (hemiLightRef.current) {
      hemiLightRef.current.intensity = base.hemiIntensity * globalIllumination;
    }
    scene.ambientColor = base.ambientColor.scale(globalIllumination);
    if (scene.environmentTexture) {
      scene.environmentIntensity = BASE_ENVIRONMENT_INTENSITY * globalIllumination;
    }
  }, [styleSettings.globalIllumination, sceneReady]);

  // Keep clouds, fog and precipitation in sync when either weather toggle
  // changes after scene setup. The sky dome remains enabled.
  useEffect(() => {
    celestialSkyRef.current?.setCloudsEnabled(showAtmosphere && showClouds);
  }, [showAtmosphere, showClouds, sceneReady]);

  // Historical weather for the recorded hour and place. Open-Meteo's ERA5
  // archive supplies cloud cover, visibility and precipitation; failures leave
  // the sky on its clear-sky fallback instead of blocking the replay.
  useEffect(() => {
    if (!sceneReady || !survey) return;
    const skyContext = resolveSkyContext(survey);
    const forcedClockMs = styleSettings.skyTimeMode === 'fixed'
      ? fixedSkyClockMs(skyContext.fieldClockMs, styleSettings.skyTime) ?? undefined
      : undefined;
    const context = resolveHistoricalWeatherContext(survey, forcedClockMs);
    const controller = new AbortController();
    let cancelled = false;
    setWeatherState(null);
    setWeatherStatus('loading');
    fetchHistoricalWeather(context, controller.signal).then(weather => {
      if (cancelled) return;
      setWeatherState(weather);
      setWeatherStatus(weather ? 'ready' : 'unavailable');
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [survey, sceneReady, styleSettings.skyTimeMode, styleSettings.skyTime]);

  /** Swap the live basemap/TIN texture without re-fetching map tiles. */
  const applyBasemapTextureCanvas = useCallback((sourceCanvas: HTMLCanvasElement) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const texture = createTextureFromCanvas(scene, 'raw-replay-basemap-tex', sourceCanvas);
    const previous = basemapTextureRef.current;
    basemapTextureRef.current = texture;
    basemapRootRef.current?.getChildMeshes().forEach(mesh => {
      if (mesh.material instanceof StandardMaterial) mesh.material.diffuseTexture = texture;
    });
    tinMeshesRef.current.forEach(({ mesh }) => {
      if (mesh.material instanceof StandardMaterial) {
        mesh.material.diffuseTexture = texture;
        mesh.material.emissiveColor = new Color3(0.45, 0.45, 0.45);
        mesh.useVertexColors = false;
        mesh.hasVertexAlpha = false;
      }
    });
    if (previous && previous !== texture) previous.dispose();
  }, []);

  // ── 3. Asynchronous 3D Background Map & TIN Texture Draping ─────────────────
  useEffect(() => {
    const scene = sceneRef.current;
    const mapping = worldRef.current;
    if (!scene || !sceneReady || !mapping) return;

    disposeNode(basemapRootRef.current);
    basemapRootRef.current = null;
    basemapTextureRef.current?.dispose();
    basemapTextureRef.current = null;
    basemapCompositeRef.current = null;

    // Clear draped texture on TIN meshes if basemap is off. Restore the
    // hypsometric vertex colors, opaque by default.
    tinMeshesRef.current.forEach(({ mesh }) => {
      if (mesh.material && mesh.material instanceof StandardMaterial) {
        mesh.material.diffuseTexture = null;
        mesh.material.emissiveColor = new Color3(0.08, 0.14, 0.16);
        mesh.material.alpha = clamp(groundOpacityRef.current, 0.15, 1);
        mesh.useVertexColors = true;
        mesh.hasVertexAlpha = false;
      }
    });

    if (!showBasemap) {
      groundMeshRef.current?.setEnabled(true);
      setBasemapStatus(null);
      setBasemapProgress(null);
      return;
    }

    const hasEpsg = Boolean(settings?.projection?.epsg);
    const hasUnderlays = rasterUnderlays.some(u => u.visible && u.opacity > 0);
    if (!hasEpsg && !hasUnderlays) {
      groundMeshRef.current?.setEnabled(true);
      setVegetationSource(null);
      setBasemapStatus('Select a project EPSG coordinate system to load aerial/satellite map tiles in 3D.');
      setBasemapProgress(null);
      return;
    }

    let cancelled = false;
    setBasemapStatus(`Loading ${basemapType.toUpperCase()} 3D imagery…`);
    setBasemapProgress({
      completed: 0,
      total: 0,
      label: `Preparing ${basemapType.toUpperCase()} 3D imagery`,
    });

    void loadBasemapCompositeCanvas({
      mapping,
      mapType: basemapType,
      settings,
      rasterUnderlays,
      priorityBounds: surveyFootprintBounds,
      isCancelled: () => cancelled,
      onProgress: progress => {
        if (!cancelled) setBasemapProgress(progress);
      },
    }).then(result => {
      if (cancelled || !sceneRef.current || !worldRef.current) return;
      if (!result) {
        groundMeshRef.current?.setEnabled(true);
        setVegetationSource(null);
        setBasemapStatus('Map imagery unavailable for this extent.');
        return;
      }

      const activeScene = sceneRef.current;
      const mapRoot = new TransformNode('raw-replay-basemap-root', activeScene);
      basemapRootRef.current = mapRoot;

      basemapCompositeRef.current = result;
      const activeAiCanvas = aiGroundUpscaleEnabledRef.current
        && aiGroundUpscaleDataUrlRef.current
        && aiGroundTextureDataUrlRef.current === aiGroundUpscaleDataUrlRef.current
        ? aiGroundTextureCanvasRef.current
        : null;
      const tex = createTextureFromCanvas(
        activeScene,
        'raw-replay-basemap-tex',
        activeAiCanvas ?? result.canvas,
      );
      basemapTextureRef.current = tex;
      // Hand the exact raster extent to the vegetation sampler. New imagery
      // (or a new extent) rebuilds the 3D planting; hiding the map does not.
      setVegetationSource({
        canvas: result.canvas,
        minE: result.minE,
        maxE: result.maxE,
        minN: result.minN,
        maxN: result.maxN,
        label: result.sourceLabel,
      });

      const hasDrapedTin = tinMeshesRef.current.length > 0;

      // When a TIN can receive the imagery, it is the only map surface. Do not
      // build the old flat basemap quad underneath it.
      if (!hasDrapedTin) {
        const widthWorld = result.maxE - result.minE;
        const heightWorld = result.maxN - result.minN;
        const centerE = (result.minE + result.maxE) / 2;
        const centerN = (result.minN + result.maxN) / 2;
        const quadPos = mapping.toWorld(centerE, centerN, mapping.originZ);

        const groundQuad = MeshBuilder.CreateGround('raw-replay-basemap-quad', {
          width: widthWorld,
          height: heightWorld,
          subdivisions: 2,
        }, activeScene);
        groundQuad.parent = mapRoot;
        groundQuad.receiveShadows = true;
        // Keep a real vertical gap from both the grid and the dark backdrop;
        // a 0.1-unit gap depth-fights at the far edge of the grid.
        groundQuad.position = new Vector3(quadPos.x, -Math.max(0.35, mapping.span * 0.001), quadPos.z);
        groundQuad.isPickable = true;

        const mat = new StandardMaterial('raw-replay-basemap-mat', activeScene);
        mat.diffuseTexture = tex;
        mat.emissiveColor = new Color3(0.72, 0.72, 0.72);
        mat.specularColor = Color3.Black();
        mat.alpha = clamp(basemapOpacity * groundOpacityRef.current, 0.1, 1);
        mat.zOffset = 0;
        groundQuad.material = mat;
      }

      // Drape the composite imagery directly onto visible 3D TIN terrain surfaces!
      tinMeshesRef.current.forEach(({ mesh }) => {
        if (mesh.material && mesh.material instanceof StandardMaterial) {
          mesh.material.diffuseTexture = tex;
          mesh.material.emissiveColor = new Color3(0.45, 0.45, 0.45);
          // Opaque by default so the TIN cannot double-expose the map beneath it.
          mesh.material.alpha = clamp(groundOpacityRef.current, 0.15, 1);
          mesh.useVertexColors = false;
          mesh.hasVertexAlpha = false;
        }
      });

      // With a draped TIN there is no flat map surface and no fallback ground
      // under it; the terrain mesh is the only thing carrying the imagery.
      groundMeshRef.current?.setEnabled(!hasDrapedTin);

      setBasemapStatus(`${result.sourceLabel} · ${result.tileCount} tile${result.tileCount === 1 ? '' : 's'} ${hasDrapedTin ? 'draped' : 'loaded'}`);
    }).finally(() => {
      if (!cancelled) setBasemapProgress(null);
    });

    return () => {
      cancelled = true;
    };
  }, [
    sceneReady,
    showBasemap,
    basemapType,
    basemapOpacity,
    settings,
    rasterUnderlays,
    survey,
    verticalExaggeration,
    showTin,
    surfaceTinSurfaces,
    surveyFootprintBounds,
  ]);

  // ── 3a. Experimental AI ground texture (visualization only) ────────────────
  useEffect(() => {
    if (!sceneReady) return;
    const composite = basemapCompositeRef.current;
    if (!composite || !showBasemap) return;

    if (!aiGroundUpscaleEnabled) {
      if (aiGroundTextureCanvasRef.current) {
        applyBasemapTextureCanvas(composite.canvas);
      }
      return;
    }
    if (!aiGroundUpscaleDataUrl) return;

    if (
      aiGroundTextureCanvasRef.current
      && aiGroundTextureDataUrlRef.current === aiGroundUpscaleDataUrl
    ) {
      applyBasemapTextureCanvas(aiGroundTextureCanvasRef.current);
      return;
    }

    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      const canvas = document.createElement('canvas');
      canvas.width = composite.canvas.width;
      canvas.height = composite.canvas.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        aiGroundUpscaleCallbacksRef.current.onError?.('The AI ground texture could not be applied.');
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      // The composite extent is square, and the request pins a 1:1 output.
      // Stretch into the original texture bounds so the geology and the
      // draped survey linework stay co-registered.
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      aiGroundTextureCanvasRef.current = canvas;
      aiGroundTextureDataUrlRef.current = aiGroundUpscaleDataUrl;
      applyBasemapTextureCanvas(canvas);
    };
    image.onerror = () => {
      if (cancelled) return;
      aiGroundUpscaleCallbacksRef.current.onError?.('The AI ground texture could not be decoded.');
    };
    image.src = aiGroundUpscaleDataUrl;
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [aiGroundUpscaleEnabled, aiGroundUpscaleDataUrl, showBasemap, sceneReady, applyBasemapTextureCanvas]);

  // The controller bumps the request id; the scene owns the live composite, so
  // it is the only place that can hand the real ground raster to the model.
  useEffect(() => {
    if (!aiGroundUpscaleRequestId) return;
    const composite = basemapCompositeRef.current;
    const callbacks = aiGroundUpscaleCallbacksRef.current;
    if (!composite) {
      callbacks.onError?.('Wait for the 3D background map to finish loading, then AI-upscale the ground image.');
      return;
    }
    const keyError = groundUpscaleKeyError(settings?.userApiKey);
    if (keyError) {
      callbacks.onError?.(keyError);
      return;
    }
    const sourceDataUrl = renderGroundUpscaleSourceDataUrl(composite.canvas);
    if (!sourceDataUrl) {
      callbacks.onError?.('The ground image could not be prepared for AI upscaling.');
      return;
    }

    let cancelled = false;
    void aiUpscaleGroundImage(
      { imageDataUrl: sourceDataUrl, mapLabel: composite.sourceLabel },
      settings?.userApiKey,
    )
      .then(result => {
        if (cancelled) return;
        aiGroundUpscaleCallbacksRef.current.onComplete?.(
          result.dataUrl,
          `AI ground texture ready (${result.model}). Experimental visualization only.`,
        );
      })
      .catch(error => {
        if (cancelled) return;
        aiGroundUpscaleCallbacksRef.current.onError?.(
          error instanceof Error ? error.message : 'The AI ground upscale failed.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [aiGroundUpscaleRequestId, settings?.userApiKey]);

  // Apply live basemapOpacity adjustments without re-fetching tiles
  useEffect(() => {
    const mapRoot = basemapRootRef.current;
    if (mapRoot) {
      mapRoot.getChildMeshes().forEach(m => {
        if (m.material && m.material instanceof StandardMaterial) {
          m.material.alpha = clamp(basemapOpacity * groundOpacity, 0.1, 1);
        }
      });
    }
    if (showBasemap && basemapTextureRef.current) {
      tinMeshesRef.current.forEach(({ mesh }) => {
        if (mesh.material && mesh.material instanceof StandardMaterial) {
          // Ground opacity governs the draped terrain; the map slider only
          // governs the flat map surface.
          mesh.material.alpha = clamp(groundOpacity, 0.15, 1);
        }
      });
    }
  }, [basemapOpacity, groundOpacity, showBasemap]);

  // Live opacity for the fallback ground and every terrain surface.
  useEffect(() => {
    const groundAlpha = clamp(groundOpacity, 0.15, 1);
    const groundMat = groundMeshRef.current?.material;
    if (groundMat instanceof StandardMaterial) groundMat.alpha = groundAlpha;
    basemapRootRef.current?.getChildMeshes().forEach(mesh => {
      if (mesh.material instanceof StandardMaterial) {
        mesh.material.alpha = clamp(groundAlpha * basemapOpacity, 0.1, 1);
      }
    });
    tinMeshesRef.current.forEach(({ mesh }) => {
      if (mesh.material instanceof StandardMaterial) mesh.material.alpha = groundAlpha;
    });
  }, [groundOpacity, basemapOpacity, sceneReady]);

  // Fade the articulated instrument rigs while preserving intentionally
  // transparent optics such as lenses, prism glass, and spirit vials.
  useEffect(() => {
    if (!sceneReady) return;
    const visibility = clamp(instrumentOpacity, 0.15, 1);
    [
      tsRigRef.current?.root,
      prismPoleRigRef.current?.root,
      gnssRoverRigRef.current?.root,
      gnssBaseRigRef.current?.root,
    ].forEach(root => {
      root?.getChildMeshes(false).forEach(mesh => {
        mesh.visibility = visibility;
      });
    });
  }, [instrumentOpacity, sceneReady]);

  // ── 3b. Vegetation: aerial imagery or plants placed on surveyed points ────
  useEffect(() => {
    const scene = sceneRef.current;
    const mapping = worldRef.current;
    if (!scene || !sceneReady || !mapping) return;

    disposeNode(vegetationRootRef.current);
    vegetationRootRef.current = null;

    if (!showVegetation) {
      animalPerchesRef.current = buildHabitatPerchesFromScene(
        mapping,
        samplerRef.current,
        [],
        showTower ? towerTopPosRef.current : null,
      );
      animalSimRef.current?.setPerches(animalPerchesRef.current);
      onVegetationStatsRef.current?.(null);
      return;
    }

    const unitsPerMeter = survey.job.units === 'meter' ? 1 : 3.28084;
    let sample: VegetationSample;
    let sourceLabel: string;
    let emptyNote: string;

    if (vegetationMode === 'survey-points') {
      const points: Array<{ easting: number; northing: number; pointNumber?: string; description?: string }> = [];
      survey.observations.forEach(observation => {
        const easting = observation.easting;
        const northing = observation.northing;
        if (easting == null || northing == null) return;
        points.push({
          easting,
          northing,
          pointNumber: observation.pointNumber,
          description: observation.description,
        });
      });
      sample = sampleVegetationFromSurveyPoints(points, { unitsPerMeter });
      sourceLabel = 'Surveyed vegetation points';
      emptyNote = 'No tree or vegetation descriptions were found in this survey.';
    } else {
      if (!vegetationSource) {
        onVegetationStatsRef.current?.(null);
        return;
      }
      const coverage = createVegetationCoverageMask(surfaceTinSurfaces);
      if (!coverage) {
        onVegetationStatsRef.current?.({
          trees: 0,
          grass: 0,
          canopyCoverage: 0,
          grassCoverage: 0,
          sourceLabel: vegetationSource.label,
          note: 'No surveyed points or surface are available to anchor aerial vegetation.',
        });
        return;
      }
      const sampled = sampleVegetationFromMap(vegetationSource, {
        unitsPerMeter,
        gridSize: 320,
        maxTrees: 420,
        maxGrass: 120000,
      });
      sample = clipVegetationToCoverage(sampled, coverage);
      sourceLabel = vegetationSource.label;
      emptyNote = 'No vegetation was found on the surveyed points or surface.';
    }

    if (!sample.available) {
      onVegetationStatsRef.current?.({
        trees: 0,
        grass: 0,
        canopyCoverage: 0,
        grassCoverage: 0,
        sourceLabel,
        note: sample.reason,
      });
      return;
    }

    const renderSample = showTrees ? sample : { ...sample, trees: [] };
    animalPerchesRef.current = buildHabitatPerchesFromScene(
      mapping,
      samplerRef.current,
      renderSample.trees,
      showTower ? towerTopPosRef.current : null,
    );
    animalSimRef.current?.setPerches(animalPerchesRef.current);

    if (renderSample.trees.length === 0 && renderSample.grass.length === 0) {
      const hiddenCanopyTrees = !showTrees && sample.trees.length > 0;
      onVegetationStatsRef.current?.({
        trees: 0,
        grass: 0,
        canopyCoverage: sample.canopyCoverage,
        grassCoverage: sample.grassCoverage,
        sourceLabel,
        note: hiddenCanopyTrees
          ? 'Tree layer is off. Enable Trees to plant tree canopies.'
          : emptyNote,
      });
      return;
    }

    let cancelled = false;
    let layer: Awaited<ReturnType<typeof createVegetationLayer>> | null = null;

    void createVegetationLayer(scene, mapping, samplerRef.current, renderSample, shadowGeneratorRef.current)
      .then(nextLayer => {
        if (cancelled) {
          if (sceneRef.current) nextLayer.dispose();
          return;
        }
        layer = nextLayer;
        vegetationRootRef.current = nextLayer.root;
        onVegetationStatsRef.current?.({ ...nextLayer.stats, sourceLabel });
      })
      .catch(error => {
        console.warn('[RawReplay] Vegetation layer could not be built.', error);
        onVegetationStatsRef.current?.({
          trees: 0,
          grass: 0,
          canopyCoverage: sample.canopyCoverage,
          grassCoverage: sample.grassCoverage,
          sourceLabel,
          note: 'Vegetation could not be built.',
        });
      });

    return () => {
      cancelled = true;
      if (layer) {
        if (vegetationRootRef.current === layer.root) vegetationRootRef.current = null;
        // The scene may already be torn down when the component unmounts.
        if (sceneRef.current) layer.dispose();
      }
    };
  }, [sceneReady, showVegetation, showTrees, showTower, vegetationSource, survey, verticalExaggeration, vegetationMode, surfaceTinSurfaces]);

  // ── 3c. Headless Animal Platform: diurnal birds & nocturnal bats ──────────
  useEffect(() => {
    const scene = sceneRef.current;
    const mapping = worldRef.current;
    if (!scene || !sceneReady || !mapping) return;

    animalRendererRef.current?.dispose();
    animalRendererRef.current = null;
    animalSimRef.current?.clear();
    animalSimRef.current = null;

    if (!showWildlife) return;

    const unitsPerMeter = survey.job.units === 'meter' ? 1 : 3.28084;
    const sampleGroundWorldY = (worldX: number, worldZ: number): number => {
      const currentSampler = samplerRef.current;
      const currentMapping = worldRef.current ?? mapping;
      if (!currentSampler?.hasTin) return 0;
      const srv = currentMapping.toSurvey(new Vector3(worldX, 0, worldZ));
      const z = currentSampler.sample(srv.easting, srv.northing);
      return z != null ? currentMapping.toWorld(srv.easting, srv.northing, z).y : 0;
    };

    if (animalPerchesRef.current.length === 0 && showTower && towerTopPosRef.current) {
      animalPerchesRef.current = buildHabitatPerchesFromScene(
        mapping,
        samplerRef.current,
        [],
        towerTopPosRef.current,
      );
    }

    const sim = createAnimalSimulation(
      {
        unitsPerMeter,
        centerX: 0,
        centerZ: 0,
        siteRadiusWorld: Math.max(25 * unitsPerMeter, mapping.span * 0.62),
        verticalExaggeration: mapping.verticalExaggeration,
        sampleGroundWorldY,
        perches: animalPerchesRef.current,
      },
      {
        seed: hashSurveySeed(`${survey.fileName}|${survey.parsedAt}`),
        maxAgents: 22,
        supportedFamilies: getRegisteredAnimalFamilies(),
        holidayTheme: holidayThemeRef.current,
      },
    );
    const renderer = createAnimalSceneRenderer(scene, shadowGeneratorRef.current);
    animalSimRef.current = sim;
    animalRendererRef.current = renderer;

    return () => {
      if (animalRendererRef.current === renderer) animalRendererRef.current = null;
      if (animalSimRef.current === sim) animalSimRef.current = null;
      sim.clear();
      if (sceneRef.current) renderer.dispose();
    };
  }, [sceneReady, showWildlife, showTower, survey, verticalExaggeration, surfaceTinSurfaces]);

  // Stream the current field observation onto the shared LandSurv.ai tablet screen.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !sceneReady || survey.observations.length === 0) return;
    const now = performance.now();
    if (now - lastTabletRepaintRef.current < 90) return;
    lastTabletRepaintRef.current = now;

    const index = clamp(playhead, 0, Math.max(0, survey.observations.length - 1));
    const observation = survey.observations[index];
    if (!observation) return;
    const setup = survey.setups.find(item => item.id === observation.setupId);
    const unitLabel = survey.job.units === 'meter' ? 'm' : 'ft';
    const rodHeight = resolveHeight(
      observation.rodHeight ?? setup?.rodHeight,
      survey.job.units,
      'rod',
      defaultRodHeight(survey),
    );
    const cut = surfaceCutSequences.has(observation.sequence);
    const surfaceCutElevation = cut && observation.easting != null && observation.northing != null
      ? (samplerRef.current?.sample(observation.easting, observation.northing)
          ?? surfaceFootprintModel.cutElevations.get(observation.sequence)
          ?? null)
      : null;
    const telemetry = {
      northing: observation.northing,
      easting: observation.easting,
      elevation: observation.elevation,
      rodHeight,
      horizontalDistance: observation.horizontalDistance,
      pointLabel: observation.pointNumber ? `PN ${observation.pointNumber}` : `SHOT ${observation.sequence}`,
      unitLabel,
      streaming: true,
      surfaceCut: cut,
      surfaceElevation: surfaceCutElevation,
    };
    const fullTelemetry = {
      ...telemetry,
      gnssQuality: observation.gnss?.quality ?? setup?.gnssQuality,
      satellites: observation.gnss?.satellites ?? setup?.satellites,
    };
    updateLandSurvTabletScreen(scene, 'field', fullTelemetry);
    updateLandSurvTabletScreen(scene, 'gnss', fullTelemetry);
  }, [playhead, sceneReady, survey, surfaceCutSequences, surfaceTinSurfaces, surfaceFootprintModel]);

  // Apply agent-scoped style changes without rebuilding the static scene.
  useEffect(() => {
    lastShotAtRef.current = performance.now();
  }, [playhead]);

  useEffect(() => {
    if (!sceneReady) return;
    const applyStakeMaterial = (mesh: Mesh | null, future: boolean) => {
      const material = mesh?.material;
      if (!(material instanceof StandardMaterial)) return;
      material.diffuseColor = Color3.White();
      material.emissiveColor = Color3.FromHexString('#2c190c').scale(0.18 + styleSettings.pointGlow * 0.12);
      material.alpha = future ? 0.58 : 1;
      material.alphaMode = Constants.ALPHA_COMBINE;
    };
    applyStakeMaterial(pastStakePointsRef.current, false);
    applyStakeMaterial(futureStakePointsRef.current, true);

    const glowMaterial = traverseGlowMaterialRef.current;
    if (glowMaterial) {
      glowMaterial.alpha = clamp(0.05 + styleSettings.traverseGlow * 0.2, 0.03, 0.4);
    }
    const coreMaterial = traverseCoreMaterialRef.current;
    if (coreMaterial) {
      coreMaterial.alpha = clamp(0.55 + styleSettings.traverseGlow * 0.45, 0.35, 1);
    }
  }, [sceneReady, styleSettings.pointGlow, styleSettings.traverseGlow]);

  // ── 4. Update Thin-Instance Point Buffers & Floating Callouts (Zero Flicker)
  useEffect(() => {
    const scene = sceneRef.current;
    const mapping = worldRef.current;
    if (!scene || !sceneReady || !mapping) return;
    const sampler = samplerRef.current;

    const observations = survey.observations;
    const index = clamp(playhead, 0, Math.max(0, observations.length - 1));
    const observation = observations[index];
    const setup = observation ? survey.setups.find(item => item.id === observation.setupId) : undefined;
    const equipment: EquipmentKind = equipmentOverride === 'auto'
      ? (setup?.equipment ?? 'unknown')
      : equipmentOverride;

    const currentSequence = observation?.sequence ?? 0;
    const baseMarkerScale = groundXMarkerScale(mapping.span, styleSettings.pointSize);
    const instanceKey = `${survey.fileName}|${survey.parsedAt}|${currentSequence}|${showPoints}|${verticalExaggeration}|${styleSettings.pointSize}|${styleSettings.pointColor}|${styleSettings.pointLineWeight}|${styleSettings.pointTtl}|${styleSettings.showFuturePoints}|${surfaceReviewExclusionKey}`;
    if (lastInstanceKeyRef.current !== instanceKey) {
      lastInstanceKeyRef.current = instanceKey;
      const pastStakeMatrices: number[] = [];
      const futureStakeMatrices: number[] = [];
      const pastPaint = { positions: [] as number[], indices: [] as number[] };
      const futurePaint = { positions: [] as number[], indices: [] as number[] };
      pointWorldRef.current.forEach(point => {
        const isPast = point.observation.sequence <= currentSequence;
        if (isPast && styleSettings.pointTtl > 0
          && observationAgeSeconds(observation, point.observation) > styleSettings.pointTtl) return;
        if (!isPast && !styleSettings.showFuturePoints) return;
        const shape = shotMarkerShape(point.observation);
        const scale = baseMarkerScale * (shape === 'stake' ? 1.15 : 1) * (isPast ? 1 : 0.78);
        if (shape === 'x') {
          const easting = point.observation.easting;
          const northing = point.observation.northing;
          if (easting == null || northing == null) return;
          // Display position, not the raw shot elevation: cut shots are pinned
          // to the surface so their painted X stays on the mesh.
          const fallbackElevation = mapping.toSurvey(point.position).elevation;
          const geometry = buildGroundXPaintGeometry(sampler, mapping, {
            easting,
            northing,
            elevation: fallbackElevation,
            width: 1.4 * scale,
            strokeWidth: 0.16 * clamp(styleSettings.pointLineWeight, 0.5, 3) * scale,
            lift: Math.max(0.02, 0.03 * scale),
          });
          const destination = isPast ? pastPaint : futurePaint;
          const base = destination.positions.length / 3;
          destination.positions.push(...geometry.positions);
          geometry.indices.forEach(index => destination.indices.push(base + index));
          return;
        }

        const matrix = Matrix.Scaling(scale, scale, scale);
        matrix.setTranslationFromFloats(point.position.x, point.position.y, point.position.z);
        const destination = isPast ? pastStakeMatrices : futureStakeMatrices;
        for (let element = 0; element < 16; element += 1) destination.push(matrix.m[element]);
      });

      const setInstances = (mesh: Mesh | null, values: number[], visible: boolean) => {
        if (!mesh) return;
        const count = values.length / 16;
        if (!showPoints || !visible || count === 0) {
          mesh.thinInstanceCount = 0;
          mesh.setEnabled(false);
          return;
        }
        mesh.setEnabled(true);
        mesh.thinInstanceSetBuffer('matrix', new Float32Array(values), 16, false);
        mesh.thinInstanceCount = count;
      };
      const setPaintMesh = (
        ref: { current: Mesh | null },
        name: string,
        geometry: { positions: number[]; indices: number[] },
        future: boolean,
      ) => {
        if (ref.current && !ref.current.isDisposed()) ref.current.dispose(false, true);
        ref.current = null;
        if (!showPoints || geometry.positions.length === 0) return;
        const mesh = new Mesh(name, scene);
        const data = new VertexData();
        data.positions = geometry.positions;
        data.indices = geometry.indices;
        const normals: number[] = [];
        VertexData.ComputeNormals(geometry.positions, geometry.indices, normals);
        data.normals = normals;
        data.applyToMesh(mesh, false);
        const material = new StandardMaterial(`${name}-mat`, scene);
        material.diffuseColor = Color3.Black();
        material.emissiveColor = Color3.FromHexString(styleSettings.pointColor || '#ff0000');
        material.specularColor = Color3.Black();
        material.disableLighting = true;
        material.alpha = future ? 0.58 : 1;
        material.alphaMode = Constants.ALPHA_COMBINE;
        material.backFaceCulling = false;
        material.zOffset = -8;
        material.zOffsetUnits = -8;
        mesh.material = material;
        mesh.renderingGroupId = 2;
        mesh.isPickable = false;
        ref.current = mesh;
      };
      setInstances(pastStakePointsRef.current, pastStakeMatrices, true);
      setInstances(futureStakePointsRef.current, futureStakeMatrices, styleSettings.showFuturePoints);
      setPaintMesh(pastPaintPointsRef, 'raw-replay-past-ground-x', pastPaint, false);
      setPaintMesh(futurePaintPointsRef, 'raw-replay-future-ground-x', futurePaint, true);
    }

    // Update Floating HTML Callout Label Text
    if (currentLabelRef.current && observation) {
      const pointLabel = observation.pointNumber ? `PN ${observation.pointNumber}` : `Shot #${observation.sequence}`;
      const elevText = observation.elevation != null ? ` · EL ${observation.elevation.toFixed(2)}` : '';
      const cutText = surfaceCutSequencesRef.current.has(observation.sequence) ? ' · CUT' : '';
      currentLabelRef.current.textContent = `${pointLabel}${observation.description ? ` · ${observation.description}` : ''}${elevText}${cutText}`;
    }
    if (setupLabelRef.current) {
      if (setup) {
        const hiVal = resolveHeight(setup.instrumentHeight, survey.job.units, 'instrument', defaultInstrumentHeight(survey));
        const hiUnit = survey.job.units === 'meter' ? 'm' : 'ft';
        setupLabelRef.current.textContent = `Setup ${setup.sequence + 1} · ${equipmentLabel(equipment)}${setup.occupyPoint ? ` (${setup.occupyPoint})` : ''} · HI ${hiVal.toFixed(2)} ${hiUnit}`;
      } else {
        setupLabelRef.current.textContent = equipmentLabel(equipment);
      }
    }

  }, [
    survey,
    playhead,
    equipmentOverride,
    showPoints,
    verticalExaggeration,
    styleSettings.pointSize,
    styleSettings.pointColor,
    styleSettings.pointLineWeight,
    styleSettings.pointTtl,
    styleSettings.showFuturePoints,
    showTin,
    surfaceTinSurfaces,
    surfaceReviewExcluded,
    surfaceReviewExclusionKey,
    sceneReady,
  ]);

  // ── 5. Focus Camera on Current Shot When Requested ──────────────────────────
  useEffect(() => {
    if (focusShotSignal <= 0) return;
    const mapping = worldRef.current;
    const sampler = samplerRef.current;
    const camera = cameraRef.current;
    if (!mapping || !camera) return;
    const obs = survey.observations[clamp(playhead, 0, Math.max(0, survey.observations.length - 1))];
    if (!obs || obs.easting == null || obs.northing == null) return;
    const z = sampler
      ? sampler.resolveElevation(obs.elevation, obs.easting, obs.northing, 0)
      : (obs.elevation ?? mapping.originZ);
    const pos = mapping.toWorld(obs.easting, obs.northing, z);
    const focusRadius = clamp(mapping.span * 0.28, 28, Math.max(80, camera.radius * 0.65));
    cameraViewRef.current?.(pos, focusRadius);
  }, [focusShotSignal]);

  // ── 6. Render 3D Measurement & Polyline Authoring Overlays ──────────────────
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !sceneReady) return;
    disposeNode(authoringRootRef.current);
    const root = new TransformNode('raw-replay-authoring-root', scene);
    authoringRootRef.current = root;

    if (measureStart && !measureResult) {
      const m = MeshBuilder.CreateSphere('measure-start-pt', { diameter: 1.1, segments: 10 }, scene);
      m.parent = root;
      m.position.copyFrom(measureStart.worldPos);
      const mat = createMaterial(scene, 'measure-start-mat', '#fbbf24', 0.9);
      mat.disableLighting = true;
      m.material = mat;
      m.isPickable = false;
    }

    if (measureResult) {
      const p1 = measureResult.from.worldPos;
      const p2 = measureResult.to.worldPos;
      const corner = new Vector3(p2.x, p1.y, p2.z);

      // Direct slope line (amber) + horizontal/vertical components (cyan dashed feel)
      const slopeLine = MeshBuilder.CreateLines('measure-slope-line', {
        points: [p1, p2],
      }, scene);
      slopeLine.parent = root;
      slopeLine.color = Color3.FromHexString('#fbbf24');
      slopeLine.isPickable = false;
      slopeLine.renderingGroupId = 2;

      const legsLine = MeshBuilder.CreateLines('measure-legs-line', {
        points: [p1, corner, p2],
      }, scene);
      legsLine.parent = root;
      legsLine.color = Color3.FromHexString('#38bdf8');
      legsLine.alpha = 0.75;
      legsLine.isPickable = false;
      legsLine.renderingGroupId = 2;
    }

    if (polylineVertices.length >= 2) {
      const polyLine = MeshBuilder.CreateLines('author-polyline-preview', {
        points: polylineVertices.map(v => v.worldPos.add(new Vector3(0, 0.15, 0))),
      }, scene);
      polyLine.parent = root;
      polyLine.color = Color3.FromHexString('#10b981');
      polyLine.isPickable = false;
      polyLine.renderingGroupId = 2;
    }
  }, [sceneReady, measureStart, measureResult, polylineVertices]);

  const handleCommitPointDraft = useCallback(() => {
    if (!pendingPointDraft || !onAddPoint) return;
    onAddPoint({
      pointNumber: pendingPointDraft.pointNumber.trim() || String(nextAvailablePointNumber),
      easting: pendingPointDraft.easting,
      northing: pendingPointDraft.northing,
      elevation: pendingPointDraft.elevation,
      description: pendingPointDraft.description.trim() || '3D POINT',
    });
    setPendingPointDraft(null);
  }, [pendingPointDraft, onAddPoint, nextAvailablePointNumber]);

  const handleCommitPolyline = useCallback(() => {
    if (polylineVertices.length < 2 || !onAddLine) {
      setPolylineVertices([]);
      return;
    }
    const polyId = `poly3d-${Date.now()}`;
    for (let i = 1; i < polylineVertices.length; i++) {
      const a = polylineVertices[i - 1];
      const b = polylineVertices[i];
      onAddLine({
        id: `${polyId}-${i}`,
        from: a.pointNumber ?? `3D-${i}`,
        to: b.pointNumber ?? `3D-${i + 1}`,
        fromPt: { x: a.easting, y: a.northing, z: a.elevation },
        toPt: { x: b.easting, y: b.northing, z: b.elevation },
        color: '#22d3ee',
        polylineId: polyId,
      });
    }
    setPolylineVertices([]);
  }, [polylineVertices, onAddLine]);

  // Projected HTML Contour & Text Labels (capped for 60 FPS)
  const visibleContourLabels = useMemo(
    () => (showContours ? contourLabels.slice(0, 40) : []),
    [showContours, contourLabels],
  );
  const visibleTextAnnotations = useMemo(
    () => textAnnotations.slice(0, 30),
    [textAnnotations],
  );

  const gnssHud = useMemo(() => {
    if (!survey) return null;
    const observation = survey.observations[clamp(playhead, 0, Math.max(0, survey.observations.length - 1))];
    if (!observation) return null;
    const setup = survey.setups.find(item => item.id === observation.setupId);
    const equipment = equipmentOverride === 'auto' ? setup?.equipment : equipmentOverride;
    const isGnss = observation.kind === 'gps' || observation.gnss != null || equipment === 'gnss-rover' || equipment === 'gnss-base';
    if (!isGnss) return null;
    return {
      quality: observation.gnss?.quality ?? setup?.gnssQuality ?? 'unknown',
      satellites: observation.gnss?.satellites ?? setup?.satellites,
      reference: base?.reference ?? null,
    };
  }, [survey, playhead, equipmentOverride, base]);

  const dataCollectorHud = useMemo(() => {
    if (!survey) return null;
    const observation = survey.observations[clamp(playhead, 0, Math.max(0, survey.observations.length - 1))];
    if (!observation) return null;
    const setup = survey.setups.find(item => item.id === observation.setupId);
    const cut = surfaceCutSequences.has(observation.sequence);
    const surfaceElevation = cut && observation.easting != null && observation.northing != null
      ? (samplerRef.current?.sample(observation.easting, observation.northing)
          ?? surfaceFootprintModel.cutElevations.get(observation.sequence)
          ?? null)
      : null;
    return {
      label: observation.pointNumber ? `PN ${observation.pointNumber}` : `SHOT #${observation.sequence}`,
      northing: observation.northing,
      easting: observation.easting,
      elevation: observation.elevation,
      cut,
      surfaceElevation,
      rodHeight: resolveHeight(
        observation.rodHeight ?? setup?.rodHeight,
        survey.job.units,
        'rod',
        defaultRodHeight(survey),
      ),
      unitLabel: survey.job.units === 'meter' ? 'm' : 'ft',
      description: observation.description ?? '',
      gnssQuality: observation.gnss?.quality ?? setup?.gnssQuality,
      satellites: observation.gnss?.satellites ?? setup?.satellites,
    };
  }, [survey, playhead, surfaceCutSequences, surfaceTinSurfaces, surfaceFootprintModel]);

  const cameraFollowLabel = CAMERA_FOLLOW_OPTIONS.find(option => option.value === cameraFollowMode)?.label ?? 'Free fly';
  const setupScaleLabel = SETUP_SCALE_OPTIONS.find(option => option.value === equipmentScaleMode)?.label ?? 'True 1:1';
  const projectionModeOption = VIEW_PROJECTION_OPTIONS.find(option => option.value === projectionMode) ?? VIEW_PROJECTION_OPTIONS[0];

  const clearProjectionMenuClose = () => {
    if (projectionMenuCloseTimerRef.current == null) return;
    window.clearTimeout(projectionMenuCloseTimerRef.current);
    projectionMenuCloseTimerRef.current = null;
  };
  const clearCameraToolsClose = () => {
    if (cameraToolsCloseTimerRef.current == null) return;
    window.clearTimeout(cameraToolsCloseTimerRef.current);
    cameraToolsCloseTimerRef.current = null;
  };
  const clearSetupToolsClose = () => {
    if (setupToolsCloseTimerRef.current == null) return;
    window.clearTimeout(setupToolsCloseTimerRef.current);
    setupToolsCloseTimerRef.current = null;
  };
  const openProjectionMenu = () => {
    clearProjectionMenuClose();
    clearCameraToolsClose();
    clearSetupToolsClose();
    setCameraToolsOpen(false);
    setSetupToolsOpen(false);
    setProjectionMenuOpen(true);
  };
  const closeProjectionMenuSoon = () => {
    clearProjectionMenuClose();
    projectionMenuCloseTimerRef.current = window.setTimeout(() => {
      projectionMenuCloseTimerRef.current = null;
      setProjectionMenuOpen(false);
    }, 160);
  };
  const closeProjectionMenu = () => {
    clearProjectionMenuClose();
    setProjectionMenuOpen(false);
  };
  const openCameraTools = () => {
    clearCameraToolsClose();
    clearProjectionMenuClose();
    clearSetupToolsClose();
    setProjectionMenuOpen(false);
    setSetupToolsOpen(false);
    setCameraToolsOpen(true);
  };
  const closeCameraToolsSoon = () => {
    clearCameraToolsClose();
    cameraToolsCloseTimerRef.current = window.setTimeout(() => {
      cameraToolsCloseTimerRef.current = null;
      setCameraToolsOpen(false);
    }, 160);
  };
  const closeCameraTools = () => {
    clearCameraToolsClose();
    setCameraToolsOpen(false);
  };
  const openSetupTools = () => {
    clearSetupToolsClose();
    clearProjectionMenuClose();
    clearCameraToolsClose();
    setProjectionMenuOpen(false);
    setCameraToolsOpen(false);
    setSetupToolsOpen(true);
  };
  const closeSetupToolsSoon = () => {
    clearSetupToolsClose();
    setupToolsCloseTimerRef.current = window.setTimeout(() => {
      setupToolsCloseTimerRef.current = null;
      setSetupToolsOpen(false);
    }, 160);
  };
  const closeSetupTools = () => {
    clearSetupToolsClose();
    setSetupToolsOpen(false);
  };
  const selectViewFace = (face: RawReplayViewFace) => {
    faceViewRef.current?.(face);
    closeCameraTools();
  };
  const alignedPrincipalFace = isPrincipalViewCubeFace(activeViewFace) && cameraFollowMode === 'free';

  // Quick sky clock state: recorded file time, forced day, or forced night.
  const fixedSkyHour = Number.parseInt(styleSettings.skyTime.slice(0, 2), 10);
  const quickSkyMode: 'auto' | 'day' | 'night' = styleSettings.skyTimeMode !== 'fixed'
    ? 'auto'
    : Number.isFinite(fixedSkyHour) && fixedSkyHour >= 6 && fixedSkyHour < 19
      ? 'day'
      : 'night';
  const patchStyleSettings = onStyleSettingsChange;

  const setFollowZoomLevel = (value: number) => {
    const next = clamp(value, FOLLOW_MIN_ZOOM, FOLLOW_MAX_ZOOM);
    followZoomFactorRef.current = next;
    setFollowZoom(next);
    patchStyleSettings?.({ followZoom: next });
  };

  const setFlySpeed = (value: number) => {
    patchStyleSettings?.({
      flySpeed: clamp(value, RAW_REPLAY_FLY_SPEED_MIN, RAW_REPLAY_FLY_SPEED_MAX),
    });
  };

  const toggleWalkMode = () => {
    const next = !walkModeRef.current;
    walkModeRef.current = next;
    setWalkMode(next);
    flyKeysRef.current.clear();
  };

  const enterFreeFly = () => {
    onCameraFollowModeChange?.('free');
  };

  useEffect(() => {
    if (!projectionMenuOpen && !cameraToolsOpen && !setupToolsOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (projectionMenuOpen && !projectionMenuRef.current?.contains(event.target)) {
        setProjectionMenuOpen(false);
      }
      if (cameraToolsOpen && !cameraToolsRef.current?.contains(event.target)) {
        setCameraToolsOpen(false);
      }
      if (setupToolsOpen && !setupToolsRef.current?.contains(event.target)) {
        setSetupToolsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setProjectionMenuOpen(false);
      setCameraToolsOpen(false);
      setSetupToolsOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [projectionMenuOpen, cameraToolsOpen, setupToolsOpen]);

  useEffect(() => () => {
    if (projectionMenuCloseTimerRef.current != null) {
      window.clearTimeout(projectionMenuCloseTimerRef.current);
    }
    if (cameraToolsCloseTimerRef.current != null) {
      window.clearTimeout(cameraToolsCloseTimerRef.current);
    }
    if (setupToolsCloseTimerRef.current != null) {
      window.clearTimeout(setupToolsCloseTimerRef.current);
    }
  }, []);

  useEffect(() => {
    viewCube3DRef.current?.setActiveFace(activeViewFace);
  }, [activeViewFace]);

  const surfaceReviewUnitLabel = survey.job.units === 'meter' ? 'm' : 'ft';
  const applySurfaceReviewBand = () => {
    const band = Math.max(0.05, surfaceReviewBandRef.current);
    const z = surfaceReviewPlaneZRef.current;
    surfaceReviewApplyRef.current?.(z - band, z + band);
  };
  const undoSurfaceReview = () => {
    const previous = surfaceReviewUndoRef.current;
    if (!previous) return;
    surfaceReviewUndoRef.current = null;
    setSurfaceReviewExcluded(previous);
    setSurfaceReviewRemoved(0);
  };
  const resetSurfaceReview = () => {
    surfaceReviewUndoRef.current = null;
    setSurfaceReviewExcluded(new Set());
    setSurfaceReviewRemoved(0);
  };

  // Publish live review + camera state to the docked A2UI surface overview.
  useEffect(() => {
    publishSurfaceOverview({
      active: sceneReady,
      fileName: survey.fileName,
      unitLabel: surfaceReviewUnitLabel,
      reviewOpen: surfaceReviewOpen,
      inSurface: Math.max(0, surfaceReviewAllCandidates.length - surfaceReviewExcluded.size),
      cuts: surfaceReviewExcluded.size,
      minZ: surfaceReviewStats?.minZ ?? null,
      maxZ: surfaceReviewStats?.maxZ ?? null,
      planeZ: surfaceReviewPlaneZ,
      weight: surfaceReviewWeight,
      bandUnits: surfaceReviewBandUnits,
      pad: surfaceReviewPad,
      step: surfaceReviewSliderStep,
      removed: surfaceReviewRemoved,
      isOrtho,
      overviewMode,
    });
  }, [
    sceneReady,
    survey.fileName,
    surfaceReviewUnitLabel,
    surfaceReviewOpen,
    surfaceReviewAllCandidates.length,
    surfaceReviewExcluded,
    surfaceReviewStats,
    surfaceReviewPlaneZ,
    surfaceReviewWeight,
    surfaceReviewBandUnits,
    surfaceReviewPad,
    surfaceReviewSliderStep,
    surfaceReviewRemoved,
    isOrtho,
    overviewMode,
  ]);

  useEffect(() => {
    registerSurfaceOverviewActions({
      setPlaneZ: elevation => setSurfaceReviewPlaneZ(elevation),
      setWeight: weight => setSurfaceReviewWeight(weight),
      cutBand: () => applySurfaceReviewBand(),
      undo: () => undoSurfaceReview(),
      reset: () => resetSurfaceReview(),
      openReview: () => setSurfaceReviewOpen(true),
      closeReview: () => setSurfaceReviewOpen(false),
      enterOverview: () => enterOverviewRef.current?.(),
      spinBy: radians => spinOverviewRef.current?.(radians),
      northUp: () => northUpRef.current?.(),
    });
  }, []);

  useEffect(() => () => clearSurfaceOverview(), []);

  return (
    <div ref={containerRef} className="relative h-full w-full select-none overflow-hidden bg-[#061019] [container-type:inline-size]">
      <style>{`
        .raw-replay-label {
          position: absolute;
          top: 0;
          left: 0;
          pointer-events: none;
          white-space: nowrap;
          border-radius: 6px;
          padding: 3px 8px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: calc(10px * var(--raw-label-scale, 1));
          color: var(--raw-label-color, #f1f5f9) !important;
          font-weight: 600;
          letter-spacing: 0.02em;
          box-shadow: 0 8px 20px rgba(0, 0, 0, 0.55);
          backdrop-filter: blur(6px);
          transition: opacity 120ms ease;
        }
        .raw-replay-label-current {
          background: rgba(10, 16, 24, 0.92);
          border: 1px solid rgba(148, 163, 184, 0.32);
          border-left: 3px solid #38bdf8;
          color: #f8fafc;
        }
        .raw-replay-label-setup {
          background: rgba(10, 16, 24, 0.9);
          border: 1px solid rgba(148, 163, 184, 0.28);
          border-left: 3px solid #f59e0b;
          color: #f1f5f9;
        }
        .raw-replay-label-tower {
          background: rgba(10, 16, 24, 0.88);
          border: 1px solid rgba(148, 163, 184, 0.28);
          border-left: 3px solid #34d399;
          color: #f1f5f9;
        }
        @keyframes rawReplayFlyHudDrop {
          from { opacity: 0; transform: translateY(-22px) scaleY(0.92); }
          to { opacity: 1; transform: translateY(0) scaleY(1); }
        }
        .raw-replay-fly-hud-panel {
          animation: rawReplayFlyHudDrop 220ms cubic-bezier(0.16, 1, 0.3, 1) both;
          transform-origin: top center;
        }
        @media (prefers-reduced-motion: reduce) {
          .raw-replay-fly-hud-panel { animation: none; }
        }
        @container (max-width: 560px) {
          .raw-replay-cursor-readout { display: none; }
          .raw-replay-weather-line { display: none; }
        }
        @container (max-width: 440px) {
          .raw-replay-sky-readout { display: none; }
        }
      `}</style>

      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none outline-none" />

      {/* Projected 3D Callout Badges */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{
          '--raw-label-color': styleSettings.labelColor,
          '--raw-label-scale': String(styleSettings.labelScale),
        } as React.CSSProperties}
      >
        <div ref={currentLabelRef} className="raw-replay-label raw-replay-label-current" style={{ display: 'none' }} />
        <div ref={setupLabelRef} className="raw-replay-label raw-replay-label-setup" style={{ display: 'none' }} />
        <div ref={towerLabelRef} className="raw-replay-label raw-replay-label-tower" style={{ display: 'none' }} />
      </div>

      {cameraFollowMode === 'free' && pointerLocked && !overviewMode && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2"
        >
          <div className="relative h-5 w-5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            <span className="absolute left-0 top-1/2 h-px w-1.5 -translate-y-1/2 rounded bg-cyan-200/80" />
            <span className="absolute right-0 top-1/2 h-px w-1.5 -translate-y-1/2 rounded bg-cyan-200/80" />
            <span className="absolute left-1/2 top-0 h-1.5 w-px -translate-x-1/2 rounded bg-cyan-200/80" />
            <span className="absolute bottom-0 left-1/2 h-1.5 w-px -translate-x-1/2 rounded bg-cyan-200/80" />
            <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-300/90" />
          </div>
        </div>
      )}

      {cameraFollowMode === 'free' && (
        <RawReplayFlyHud
          walkMode={walkMode}
          speed={clamp(styleSettings.flySpeed ?? 1, RAW_REPLAY_FLY_SPEED_MIN, RAW_REPLAY_FLY_SPEED_MAX)}
          onSpeedChange={setFlySpeed}
          onToggleWalkMode={toggleWalkMode}
        />
      )}

      {cameraFollowMode === 'follow-shot' && !dataCollectorFocus && showEquipment && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-white/10 bg-[#0a1018]/88 px-3 py-1 text-[9px] font-medium tracking-wide text-slate-400 shadow-lg backdrop-blur">
          Click the data collector tablet to lock the LandSurv.ai live screen
        </div>
      )}

      {dataCollectorFocus && dataCollectorHud && (
        <div className="pointer-events-auto absolute bottom-12 left-1/2 z-20 w-[min(440px,calc(100%-1.5rem))] -translate-x-1/2 rounded-xl border border-white/15 bg-[#0a1018]/95 px-3.5 py-2.5 shadow-2xl backdrop-blur">
          <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            Data Collector <span className="text-slate-100">LandSurv.ai</span>
            <span className="rounded border border-emerald-400/25 bg-emerald-500/10 px-1 py-px text-[8px] tracking-normal text-emerald-300">
              LIVE
            </span>
            <button
              type="button"
              onClick={() => {
                dataCollectorFocusRef.current = false;
                setDataCollectorFocus(false);
              }}
              className="ml-auto flex h-6 w-6 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-[10px] text-slate-400 transition-colors hover:border-white/20 hover:bg-white/[0.08] hover:text-white"
              aria-label="Exit data collector focus"
            >
              ✕
            </button>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[10px] text-slate-300">
            <span className="font-semibold text-slate-100">{dataCollectorHud.label}</span>
            <span><span className="text-slate-500">N</span> {dataCollectorHud.northing?.toFixed(3) ?? '—'}</span>
            <span><span className="text-slate-500">E</span> {dataCollectorHud.easting?.toFixed(3) ?? '—'}</span>
            <span><span className="text-slate-500">EL</span> {dataCollectorHud.elevation?.toFixed(3) ?? '—'}</span>
            {dataCollectorHud.cut && (
              <span className="rounded border border-rose-400/35 bg-rose-500/15 px-1 py-px text-[8px] font-bold uppercase tracking-wider text-rose-300">
                Cut · surface excluded
              </span>
            )}
            {dataCollectorHud.cut && dataCollectorHud.surfaceElevation != null && (
              <span className="text-slate-300"><span className="text-slate-500">SURF EL</span> {dataCollectorHud.surfaceElevation.toFixed(3)}</span>
            )}
            <span><span className="text-slate-500">HR</span> {dataCollectorHud.rodHeight.toFixed(2)} {dataCollectorHud.unitLabel}</span>
            {dataCollectorHud.gnssQuality && (
              <span className={`uppercase ${dataCollectorHud.gnssQuality === 'fixed' ? 'text-emerald-300' : 'text-amber-300'}`}>
                {dataCollectorHud.gnssQuality}
              </span>
            )}
            {dataCollectorHud.satellites != null && <span>{dataCollectorHud.satellites} SAT</span>}
          </div>
          {dataCollectorHud.description && (
            <div className="mt-0.5 truncate text-[9px] text-slate-500">{dataCollectorHud.description}</div>
          )}
        </div>
      )}

      {/* Total Station Optical Scope Overlay */}
      {cameraFollowMode === 'instrument-pov' && scopeHud && (
        <div className="pointer-events-none absolute inset-0 z-10">
          {scopeHud.inScope && (
            <>
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 50%, rgba(2,6,12,0) 0%, rgba(2,6,12,0) 30%, rgba(2,6,12,0.25) 33%, rgba(2,6,12,0.96) 35%, #02060c 46%)',
                }}
              />
              <div
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-rose-200/15"
                style={{ width: 'min(72vmin, 620px)', height: 'min(72vmin, 620px)' }}
              >
                <div className="absolute left-[8%] right-[50.4%] top-1/2 h-px bg-rose-300/75" />
                <div className="absolute left-[50.4%] right-[8%] top-1/2 h-px bg-rose-300/75" />
                <div className="absolute bottom-[50.4%] left-1/2 top-[8%] w-px bg-rose-300/75" />
                <div className="absolute bottom-[8%] left-1/2 top-[50.4%] w-px bg-rose-300/75" />
                {[-0.26, -0.18, -0.1, 0.1, 0.18, 0.26].map(offset => (
                  <div
                    key={`reticle-x-${offset}`}
                    className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-rose-300/60"
                    style={{ left: `${50 + offset * 100}%` }}
                  />
                ))}
                {[-0.2, -0.12, 0.12, 0.2].map(offset => (
                  <div
                    key={`reticle-y-${offset}`}
                    className="absolute left-1/2 h-px w-2 -translate-x-1/2 bg-rose-300/60"
                    style={{ top: `${50 + offset * 100}%` }}
                  />
                ))}
                <div className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-rose-300/35" />
                <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-200" />
              </div>
            </>
          )}

          <div className={`absolute ${leftOverlayClass} top-3 rounded-lg border border-white/15 bg-[#0a1018]/90 px-3 py-2 shadow-xl backdrop-blur`}>
            <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-200">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
              Total Station · Optical
              <span className="rounded border border-white/15 bg-white/[0.04] px-1 py-px text-[8px] tracking-normal text-slate-300">
                {scopeHud.magnification.toFixed(1)}×
              </span>
              {scopeHud.inScope && (
                <span className="rounded border border-white/15 bg-white/[0.04] px-1 py-px text-[8px] tracking-normal text-slate-300">
                  ORTHO
                </span>
              )}
            </div>
            <div className="mt-1 font-mono text-[10px] text-slate-300">{scopeHud.targetLabel}</div>
          </div>

          <div className="absolute bottom-3 right-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-md border border-white/10 bg-[#0a1018]/90 px-3 py-2 font-mono text-[10px] text-slate-400 shadow-lg backdrop-blur">
            <span>AZ <b className="float-right font-semibold text-slate-100">{scopeHud.azDeg.toFixed(3)}°</b></span>
            <span>ZA <b className="float-right font-semibold text-slate-100">{scopeHud.zaDeg.toFixed(3)}°</b></span>
            <span>SD <b className="float-right font-semibold text-slate-100">{scopeHud.slopeDist.toFixed(3)}</b></span>
            <span>HD <b className="float-right font-semibold text-slate-100">{scopeHud.horizDist.toFixed(3)}</b></span>
            <span>HI <b className="float-right font-semibold text-slate-100">{scopeHud.hi.toFixed(3)}</b></span>
            <span>HR <b className="float-right font-semibold text-slate-100">{scopeHud.hr.toFixed(3)}</b></span>
          </div>

          {!scopeHud.inScope && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-white/15 bg-[#0a1018]/90 px-3 py-1 text-[10px] text-slate-300 shadow-lg backdrop-blur">
              Scroll up to move from behind the tripod into the eyepiece and reticle.
            </div>
          )}
        </div>
      )}


      {/* Scene status stack in the top-left corner: surface review, GNSS,
          sky/weather and basemap. The cursor coordinate pill keeps the bottom
          edge, and the view angle picker stays clear on the right. */}
      {!(cameraFollowMode === 'instrument-pov' && scopeHud) && (
        <div className={`pointer-events-none absolute top-3 ${leftOverlayClass} z-10 flex max-w-[min(340px,calc(100%-1.5rem))] flex-col items-start gap-1`}>
          {surfaceReviewStats && (
            <button
              type="button"
              onClick={() => {
                setSurfaceReviewOpen(true);
                openRawReplaySurfaceOverviewSurface('floating');
              }}
              className="pointer-events-auto flex items-center gap-2 rounded-md border border-white/15 bg-[#0a1018]/90 px-2.5 py-1.5 text-[10px] font-medium text-slate-200 shadow-lg backdrop-blur transition-colors hover:border-white/25 hover:bg-[#111a26] hover:text-white"
              title="Open the survey-review surface and trim points with a height plane"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              Review surface
              {surfaceReviewExcluded.size > 0 && (
                <span className="rounded border border-white/10 bg-white/[0.05] px-1.5 py-px font-mono text-[8px] text-slate-300">
                  {surfaceReviewExcluded.size} trimmed
                </span>
              )}
            </button>
          )}

          {gnssHud && (
            <div className="flex items-center gap-2 rounded-md border border-white/10 bg-[#0a1018]/90 px-2.5 py-1 font-mono text-[9px] text-slate-300 shadow-lg backdrop-blur">
              <span className={`h-1.5 w-1.5 rounded-full ${gnssHud.quality === 'fixed' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              <span className="font-semibold uppercase tracking-wide text-slate-200">GNSS {gnssHud.quality}</span>
              {gnssHud.satellites != null && <span className="text-slate-300">{gnssHud.satellites} SV</span>}
              <span className="hidden text-slate-500 sm:inline" title="The raw file supplies the satellite count; per-satellite azimuth/elevation are representative sky geometry.">base + rover</span>
              <span className="rounded border border-white/10 px-1 py-px text-[8px] uppercase text-slate-400">
                {gnssHud.reference === 'local-base' ? 'local base' : gnssHud.reference === 'network-base' ? 'network/VRS' : 'approx ref'}
              </span>
            </div>
          )}

          {skyState && (
            <div className="raw-replay-sky-readout pointer-events-auto rounded-md border border-white/10 bg-[#0a1018]/88 px-2.5 py-1.5 font-mono text-[9px] text-slate-400 shadow-lg backdrop-blur">
              <div className="flex items-center gap-2 text-[8px] uppercase tracking-[0.14em] text-slate-500">
                <span className="font-semibold text-slate-300">Sky</span>
                <span>{skyState.timeLabel}</span>
                <span className="uppercase text-slate-400">{skyState.skyPhase}</span>
                {(skyState.approximateLocation || skyState.approximateTime) && <span className="text-slate-500">approx</span>}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <button
                  type="button"
                  onClick={() => lookAtSkyRef.current?.(skyState.sunAzimuthDeg, skyState.sunAltitudeDeg)}
                  disabled={!skyState.sunVisible}
                  title={skyState.sunVisible
                    ? `Aim the free camera at the sun · azimuth ${skyState.sunAzimuthDeg.toFixed(0)}°`
                    : 'Sun is below the horizon'}
                  aria-label="Aim the camera at the sun"
                  className="inline-flex items-center gap-1 rounded px-0.5 text-slate-400 transition-colors enabled:cursor-pointer enabled:hover:bg-white/[0.06] enabled:hover:text-amber-200 disabled:cursor-default disabled:opacity-40"
                >
                  SUN <b className="font-normal text-slate-200">{skyState.sunAltitudeDeg.toFixed(0)}°</b>
                  {skyState.sunVisible && (
                    <span className="text-[7px] uppercase tracking-[0.1em] text-slate-600">aim</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => lookAtSkyRef.current?.(skyState.moonAzimuthDeg, skyState.moonAltitudeDeg)}
                  disabled={!skyState.moonVisible}
                  title={skyState.moonVisible
                    ? `Aim the free camera at the moon · azimuth ${skyState.moonAzimuthDeg.toFixed(0)}°`
                    : 'Moon is below the horizon'}
                  aria-label="Aim the camera at the moon"
                  className="inline-flex items-center gap-1 rounded px-0.5 text-slate-400 transition-colors enabled:cursor-pointer enabled:hover:bg-white/[0.06] enabled:hover:text-sky-200 disabled:cursor-default disabled:opacity-40"
                >
                  MOON <b className="font-normal text-slate-200">{skyState.moonAltitudeDeg.toFixed(0)}° · {(skyState.moonIllumination * 100).toFixed(0)}%</b>
                  {skyState.moonVisible && (
                    <span className="text-[7px] uppercase tracking-[0.1em] text-slate-600">aim</span>
                  )}
                </button>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[8px]">
                <span className={showAtmosphere && showClouds ? 'text-emerald-300/90' : 'text-amber-300'}>
                  Weather effects {showAtmosphere && showClouds ? 'on' : 'off'}
                </span>
                <span className="text-slate-600">·</span>
                <span className={showAtmosphere && showClouds ? 'text-cyan-200/90' : 'text-amber-300'}>
                  Clouds {showAtmosphere && showClouds ? 'on' : 'off'}
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-slate-400">
                  {showAtmosphere && showClouds
                    ? weatherState
                      ? `${Math.round(weatherState.cloudCover * 100)}% cloud`
                      : `${Math.round(skyState.cloudCover * 100)}% fair-sky deck`
                    : 'weather layers off'}
                </span>
                {(!showAtmosphere || !showClouds) && patchStyleSettings && (
                  <button
                    type="button"
                    onClick={() => patchStyleSettings({ showAtmosphere: true, showClouds: true })}
                    className="rounded border border-amber-300/30 bg-amber-400/10 px-1 py-px text-[7px] font-semibold uppercase tracking-[0.1em] text-amber-200 transition-colors hover:border-amber-300/50 hover:bg-amber-400/20"
                  >
                    Restore
                  </button>
                )}
              </div>
              <div className="mt-0.5 text-[8px] text-slate-500">
                {skyState.visiblePlanets.length > 0 ? skyState.visiblePlanets.join(' · ') : 'No planets above the horizon'}
              </div>
              <div
                className="raw-replay-weather-line mt-0.5 max-w-[260px] truncate text-[8px] text-slate-500"
                title={weatherState?.sourceLabel ?? 'Open-Meteo ERA5 historical reanalysis'}
              >
                {weatherStatus === 'loading'
                  ? 'Historical weather: loading…'
                  : weatherState
                    ? `${weatherState.conditionLabel}${weatherState.temperatureC != null ? ` · ${Math.round(weatherState.temperatureC)}°C` : ''} · ${Math.round(weatherState.windSpeedKph)} km/h · Open-Meteo`
                    : 'Historical weather unavailable · fair-sky fallback'}
              </div>
            </div>
          )}

          {/* Project 3D has no header Map integration; retain its readout. Raw
              Replay passes onMapStatusChange, so its viewport stays clean. */}
          {!onMapStatusChange && basemapProgress && settings?.googleMaps?.showDownloadOverlay !== false && (
            <MapTileProgress
              className="pointer-events-none"
              label={basemapProgress.label}
              completed={basemapProgress.completed}
              total={basemapProgress.total}
            />
          )}

          {!onMapStatusChange && basemapStatus && !basemapProgress && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-md border border-white/10 bg-[#0a1018]/90 px-2.5 py-1 text-[10px] text-slate-300 shadow-lg backdrop-blur">
              <span>{basemapStatus}</span>
              {!settings?.projection?.epsg && onRequestProjection && (
                <button
                  type="button"
                  onClick={onRequestProjection}
                  className="rounded border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[9px] font-semibold text-slate-100 transition-colors hover:border-white/25 hover:bg-white/[0.12]"
                >
                  Set EPSG
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Fusion 360 ViewCube dock: every viewport control rings the cube with breathing room */}
      <div
        className="pointer-events-none absolute z-20"
        style={{
          right: VIEW_CUBE_DOCK_RIGHT_OFFSET_PX,
          top: VIEW_CUBE_DOCK_TOP_OFFSET_PX,
          width: VIEW_CUBE_DOCK_WIDTH_PX,
          height: VIEW_CUBE_DOCK_HEIGHT_PX,
        }}
      >
        {/* Top row: camera modes and atmosphere, evenly spaced above the cube */}
        <div className="pointer-events-auto absolute inset-x-0 top-0 flex items-center justify-center gap-2.5">
          {onCameraFollowModeChange && (
            <>
              <button
                type="button"
                onClick={enterFreeFly}
                aria-pressed={cameraFollowMode === 'free'}
                title="Free fly (WASD + left-drag look)"
                aria-label="Free fly camera mode"
                className={`flex h-7 w-7 items-center justify-center rounded-md border shadow backdrop-blur transition-colors ${
                  cameraFollowMode === 'free'
                    ? 'border-sky-400/70 bg-[#07131d] text-sky-200 shadow-[inset_0_0_0_1px_rgba(56,189,248,0.16)]'
                    : 'border-white/15 bg-[#071019] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-white/35 hover:bg-[#0f1b29] hover:text-white'
                }`}
              >
                <BirdGlyph className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onCameraFollowModeChange('follow-shot')}
                aria-pressed={cameraFollowMode === 'follow-shot'}
                title="Follow prism pole"
                aria-label="Follow prism pole camera mode"
                className={`flex h-7 w-7 items-center justify-center rounded-md border shadow backdrop-blur transition-colors ${
                  cameraFollowMode === 'follow-shot'
                    ? 'border-emerald-400/70 bg-[#071a15] text-emerald-200 shadow-[inset_0_0_0_1px_rgba(52,211,153,0.16)]'
                    : 'border-white/15 bg-[#071019] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-white/35 hover:bg-[#0f1b29] hover:text-white'
                }`}
              >
                <PrismPoleGlyph className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onCameraFollowModeChange('instrument-pov')}
                aria-pressed={cameraFollowMode === 'instrument-pov'}
                title="Follow behind instrument (Tripod POV)"
                aria-label="Follow behind instrument camera mode"
                className={`flex h-7 w-7 items-center justify-center rounded-md border shadow backdrop-blur transition-colors ${
                  cameraFollowMode === 'instrument-pov'
                    ? 'border-amber-400/70 bg-[#1a1408] text-amber-200 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.16)]'
                    : 'border-white/15 bg-[#071019] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-white/35 hover:bg-[#0f1b29] hover:text-white'
                }`}
              >
                <TripodGlyph className="h-4 w-4" />
              </button>
            </>
          )}

          {patchStyleSettings && (
            <button
              type="button"
              onClick={() => patchStyleSettings({ showAtmosphere: !showAtmosphere })}
              aria-pressed={showAtmosphere}
              title={showAtmosphere
                ? 'Atmosphere on · click to hide clouds, fog and precipitation; sky stays visible'
                : 'Atmosphere off · click to restore clouds, fog and precipitation; sky stays visible'}
              aria-label="Toggle atmospheric weather effects"
              className={`flex h-7 w-7 items-center justify-center rounded-md border shadow backdrop-blur transition-colors ${
                showAtmosphere
                  ? 'border-white/35 bg-[#0d1a28] text-slate-100 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] hover:border-white/50 hover:text-white'
                  : 'border-white/15 bg-[#071019] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-white/35 hover:text-white'
              }`}
            >
              <AtmosphereGlyph className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Left rail: projection, camera tracking and instrument scale menus */}
        <div className="pointer-events-auto absolute bottom-10 left-0 top-10 flex w-12 flex-col items-center justify-center gap-2.5">
          <div
            ref={projectionMenuRef}
            className="relative"
            onPointerEnter={openProjectionMenu}
            onPointerLeave={closeProjectionMenuSoon}
          >
            <button
              type="button"
              onClick={() => setProjectionMenuOpen(prev => !prev)}
              aria-haspopup="menu"
              aria-expanded={projectionMenuOpen}
              aria-controls="raw-replay-projection-menu"
              title={`ViewCube projection · ${projectionModeOption.label} (P to toggle Ortho)`}
              aria-label={`Projection mode · ${projectionModeOption.label}`}
              className={`flex h-7 w-12 items-center justify-center gap-1 rounded-md border shadow backdrop-blur transition-colors ${
                projectionMenuOpen || isOrtho
                  ? 'border-white/40 bg-[#0d1a28] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
                  : 'border-white/15 bg-[#071019] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-white/35 hover:bg-[#0f1b29] hover:text-white'
              }`}
            >
              <ProjectionCubeGlyph ortho={isOrtho} className="h-3.5 w-3.5 shrink-0" />
              <span className="text-[7px] font-bold tracking-[0.08em]">
                {isOrtho && projectionMode === 'perspective' ? 'ORTHO' : projectionModeOption.short}
              </span>
            </button>

            {projectionMenuOpen && (
              <div
                id="raw-replay-projection-menu"
                role="menu"
                aria-label="ViewCube projection mode"
                onPointerEnter={openProjectionMenu}
                className="absolute right-full top-0 z-30 mr-2 w-60"
              >
                <div className="rounded-xl border border-white/[0.12] bg-[#0b121b]/98 p-2 shadow-[0_18px_48px_-12px_rgba(0,0,0,0.95)] backdrop-blur-xl">
                  <div className="mb-1.5 px-1 text-[8px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    Camera Projection
                  </div>
                  <div className="space-y-0.5">
                    {VIEW_PROJECTION_OPTIONS.map(option => {
                      const active = projectionMode === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            setProjectionModeActionRef.current?.(option.value);
                            closeProjectionMenu();
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                            active
                              ? 'bg-white/[0.10] text-white'
                              : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                          }`}
                        >
                          <span className="text-[10px] font-medium">{option.label}</span>
                          <span className="text-[8px] text-slate-500">{option.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-1.5 border-t border-white/[0.07] pt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        frameCameraRef.current?.();
                        closeProjectionMenu();
                      }}
                      className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[10px] font-medium text-slate-300 transition-colors hover:bg-white/[0.05] hover:text-white"
                    >
                      <span>Zoom to Fit</span>
                      <span className="font-mono text-[8px] text-slate-500">Home</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div
            ref={cameraToolsRef}
            className="relative"
            onPointerEnter={openCameraTools}
            onPointerLeave={closeCameraToolsSoon}
          >
            <button
              type="button"
              onClick={() => setCameraToolsOpen(prev => !prev)}
              aria-haspopup="menu"
              aria-expanded={cameraToolsOpen}
              aria-controls="raw-replay-camera-tools"
              aria-label={`Camera follow and framing · ${cameraFollowLabel}`}
              title={`Camera tracking & views · ${cameraFollowLabel}`}
              className={`relative flex h-7 w-7 items-center justify-center rounded-md border shadow backdrop-blur transition-colors ${
                cameraToolsOpen
                  ? 'border-white/40 bg-[#0d1a28] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
                  : 'border-white/15 bg-[#071019] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-white/35 hover:bg-[#0f1b29] hover:text-white'
              }`}
            >
              <CameraTrackGlyph className="h-3.5 w-3.5" />
              {cameraFollowMode !== 'free' && (
                <span className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${
                  cameraFollowMode === 'instrument-pov' ? 'bg-amber-400' : 'bg-emerald-400'
                }`} />
              )}
            </button>

            {cameraToolsOpen && (
              <div
                id="raw-replay-camera-tools"
                role="menu"
                aria-label="Camera follow and view orientation"
                onPointerEnter={openCameraTools}
                className="absolute right-full top-0 z-30 mr-2 w-60"
              >
                <div className="rounded-xl border border-white/[0.12] bg-[#0b121b]/98 p-2.5 shadow-[0_18px_48px_-12px_rgba(0,0,0,0.95)] backdrop-blur-xl">
                  {onCameraFollowModeChange && (
                    <>
                      <div className="mb-1.5 text-[8px] font-bold uppercase tracking-[0.16em] text-slate-400">
                        Camera Tracking
                      </div>
                      <div className="space-y-0.5">
                        {CAMERA_FOLLOW_OPTIONS.map(option => {
                          const active = cameraFollowMode === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              role="menuitemradio"
                              aria-checked={active}
                              onClick={() => {
                                if (option.value === 'free') {
                                  enterFreeFly();
                                } else {
                                  onCameraFollowModeChange(option.value);
                                }
                                closeCameraTools();
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                                active
                                  ? 'bg-white/[0.10] text-white'
                                  : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                              }`}
                            >
                              <span className="text-[10px] font-medium">{option.label}</span>
                              <span className="text-[8px] text-slate-500">{option.hint}</span>
                            </button>
                          );
                        })}
                      </div>
                      {cameraFollowMode === 'free' && (
                        <p className="mt-1.5 rounded-md border border-white/[0.07] bg-white/[0.025] px-2 py-1 text-[8px] leading-relaxed text-slate-400">
                          WASD fly · Q/E down/up · left-drag to steer · Esc exits · Shift fast · wheel zoom
                        </p>
                      )}
                      {cameraFollowMode === 'follow-shot' && (
                        <label className="mt-1.5 block rounded-md border border-white/[0.07] bg-white/[0.025] px-2 py-1.5">
                          <span className="flex items-center justify-between gap-2 text-[8px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                            <span className="flex items-center gap-1.5">
                              <span className="relative flex h-2 w-2" aria-hidden="true">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400/70" />
                                <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-300" />
                              </span>
                              Auto-follow zoom
                            </span>
                            <span className="font-mono text-[9px] normal-case tracking-normal text-slate-200">{followZoom.toFixed(2)}×</span>
                          </span>
                          <input
                            type="range"
                            min={FOLLOW_MIN_ZOOM}
                            max={FOLLOW_MAX_ZOOM}
                            step={0.05}
                            value={followZoom}
                            onChange={event => setFollowZoomLevel(Number(event.target.value))}
                            className="mt-1.5 h-1 w-full cursor-pointer accent-cyan-400"
                            aria-label="Auto-follow zoom level"
                          />
                        </label>
                      )}
                    </>
                  )}

                  <div className={`mb-1.5 text-[8px] font-bold uppercase tracking-[0.16em] text-slate-400 ${
                    onCameraFollowModeChange ? 'mt-2.5 border-t border-white/[0.07] pt-2' : ''
                  }`}>
                    Named Views
                  </div>
                  <div className="grid grid-cols-4 gap-1 text-[9px] font-semibold">
                    {([
                      ['top', 'TOP', 'Top view (T)'],
                      ['bottom', 'BTM', 'Bottom view'],
                      ['front', 'FRT', 'Front South view (F)'],
                      ['back', 'BCK', 'Back North view'],
                      ['left', 'LFT', 'Left West view'],
                      ['right', 'RGT', 'Right East view'],
                      [HOME_VIEW_ZONE, 'ISO', 'Home Isometric view (I)'],
                    ] as Array<[ViewCubeZone, string, string]>).map(([zone, label, hint]) => {
                      const active = activeViewFace === zone;
                      return (
                        <button
                          key={zone}
                          type="button"
                          onClick={() => selectViewFace(zone)}
                          aria-pressed={active}
                          title={hint}
                          className={`rounded border px-1.5 py-1 transition-colors ${
                            active
                              ? 'border-white/25 bg-white/[0.12] text-white'
                              : 'border-white/[0.07] bg-white/[0.02] text-slate-300 hover:border-white/20 hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        frameCameraRef.current?.();
                        closeCameraTools();
                      }}
                      title="Zoom Extents (Home)"
                      className="rounded border border-white/[0.07] bg-white/[0.02] px-1.5 py-1 text-slate-300 transition-colors hover:border-white/20 hover:text-white"
                    >
                      FIT
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {onEquipmentScaleModeChange && (
            <div
              ref={setupToolsRef}
              className="relative"
              onPointerEnter={openSetupTools}
              onPointerLeave={closeSetupToolsSoon}
            >
              <button
                type="button"
                onClick={() => setSetupToolsOpen(prev => !prev)}
                aria-haspopup="menu"
                aria-expanded={setupToolsOpen}
                aria-controls="raw-replay-viewcube-instrument-scale"
                title={`Instrument scale (${setupScaleLabel})`}
                aria-label={`Instrument scale · ${setupScaleLabel}`}
                className={`flex h-7 w-7 items-center justify-center rounded-md border shadow backdrop-blur transition-colors ${
                  setupToolsOpen
                    ? 'border-white/40 bg-[#0d1a28] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
                    : 'border-white/15 bg-[#071019] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-white/35 hover:bg-[#0f1b29] hover:text-white'
                }`}
              >
                <SetupRigIcon className="h-4 w-4" />
              </button>

              {setupToolsOpen && (
                <div
                  id="raw-replay-viewcube-instrument-scale"
                  role="menu"
                  aria-label="Instrument display scale"
                  onPointerEnter={openSetupTools}
                  className="absolute right-full top-0 z-30 mr-2 w-60"
                >
                  <div className="rounded-xl border border-white/[0.14] bg-[#0b121b]/95 p-2.5 shadow-[0_18px_48px_-12px_rgba(0,0,0,0.95)] backdrop-blur-xl">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[8px] font-bold uppercase tracking-[0.16em] text-slate-400">
                      <SetupRigIcon className="h-3 w-3" />
                      Instrument Display Scale
                      <span className="ml-auto font-mono normal-case tracking-normal text-slate-300">{setupScaleLabel}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {SETUP_SCALE_OPTIONS.map(option => {
                        const active = equipmentScaleMode === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            onClick={() => {
                              onEquipmentScaleModeChange(option.value);
                              closeSetupTools();
                            }}
                            title={option.hint}
                            className={`rounded-md border px-2 py-1.5 text-left transition-colors ${
                              active
                                ? 'border-white/25 bg-white/[0.12] text-white'
                                : 'border-white/[0.07] bg-white/[0.02] text-slate-300 hover:border-white/20 hover:text-white'
                            }`}
                          >
                            <span className="block text-[10px] font-semibold">{option.label}</span>
                            <span className="block text-[8px] text-slate-500">{option.hint}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 border-t border-white/[0.07] pt-2 text-[8px] leading-4 text-slate-500">
                      Scales the 3D instrument model for visibility only. Recorded HI/HR, coordinates and shot geometry are unchanged.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Cube slot: transparent click-through frame matching the gizmo camera viewport */}
        <div
          className="pointer-events-none absolute"
          style={{
            right: VIEW_CUBE_DOCK_SIDE_RAIL_PX + VIEW_CUBE_DOCK_GAP_PX,
            top: VIEW_CUBE_DOCK_ROW_PX + VIEW_CUBE_DOCK_GAP_PX,
            width: VIEW_CUBE_BOX_SIZE_PX,
            height: VIEW_CUBE_BOX_SIZE_PX,
          }}
        >
          {/* 4 Orthogonal Neighbor Face-Step Triangles when aligned to a principal face */}
          {alignedPrincipalFace && (
            <>
              <button
                type="button"
                onClick={() => stepViewFaceRef.current?.('up')}
                title="Step to upper adjacent face"
                aria-label="Step view up 90 degrees"
                className="pointer-events-auto absolute -top-1 left-1/2 flex h-4 w-5 -translate-x-1/2 items-center justify-center rounded text-slate-400/85 transition-colors hover:bg-white/10 hover:text-white"
              >
                <ViewCubeStepGlyph direction="up" className="h-2.5 w-2.5" />
              </button>
              <button
                type="button"
                onClick={() => stepViewFaceRef.current?.('down')}
                title="Step to lower adjacent face"
                aria-label="Step view down 90 degrees"
                className="pointer-events-auto absolute -bottom-1 left-1/2 flex h-4 w-5 -translate-x-1/2 items-center justify-center rounded text-slate-400/85 transition-colors hover:bg-white/10 hover:text-white"
              >
                <ViewCubeStepGlyph direction="down" className="h-2.5 w-2.5" />
              </button>
              <button
                type="button"
                onClick={() => stepViewFaceRef.current?.('left')}
                title="Step to left adjacent face"
                aria-label="Step view left 90 degrees"
                className="pointer-events-auto absolute -left-1.5 top-1/2 flex h-5 w-4 -translate-y-1/2 items-center justify-center rounded text-slate-400/85 transition-colors hover:bg-white/10 hover:text-white"
              >
                <ViewCubeStepGlyph direction="left" className="h-2.5 w-2.5" />
              </button>
              <button
                type="button"
                onClick={() => stepViewFaceRef.current?.('right')}
                title="Step to right adjacent face"
                aria-label="Step view right 90 degrees"
                className="pointer-events-auto absolute -right-1.5 top-1/2 flex h-5 w-4 -translate-y-1/2 items-center justify-center rounded text-slate-400/85 transition-colors hover:bg-white/10 hover:text-white"
              >
                <ViewCubeStepGlyph direction="right" className="h-2.5 w-2.5" />
              </button>
            </>
          )}
        </div>

        {/* Right rail: sky time presets */}
        {patchStyleSettings && (
          <div
            role="group"
            aria-label="Sky time quick setting"
            className="pointer-events-auto absolute bottom-10 right-0 top-10 flex w-12 flex-col items-center justify-center gap-2.5"
          >
            {([
              ['auto', 'Recorded sky time', SkyAutoGlyph],
              ['day', 'Force a midday sky', SkyDayGlyph],
              ['night', 'Force a night sky', SkyNightGlyph],
            ] as const).map(([mode, title, Glyph]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={quickSkyMode === mode}
                title={title}
                aria-label={title}
                onClick={() => patchStyleSettings(
                  mode === 'auto'
                    ? { skyTimeMode: 'recorded' }
                    : { skyTimeMode: 'fixed', skyTime: mode === 'day' ? '12:00' : '22:00' },
                )}
                className={`flex h-7 w-7 items-center justify-center rounded-md border shadow backdrop-blur transition-colors ${
                  quickSkyMode === mode
                    ? 'border-cyan-300/50 bg-[#0a1a24] text-cyan-100 shadow-[inset_0_0_0_1px_rgba(103,232,249,0.14)]'
                    : 'border-white/15 bg-[#071019] text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-white/35 hover:bg-[#0f1b29] hover:text-white'
                }`}
              >
                <Glyph className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
        )}

        {/* Bottom row: roll left, focus, roll right, aligned to the cube edges */}
        <div
          className="pointer-events-auto absolute bottom-0 flex items-center justify-between"
          style={{
            left: VIEW_CUBE_DOCK_SIDE_RAIL_PX + VIEW_CUBE_DOCK_GAP_PX,
            right: VIEW_CUBE_DOCK_SIDE_RAIL_PX + VIEW_CUBE_DOCK_GAP_PX,
          }}
        >
          <button
            type="button"
            onClick={event => {
              if (cameraFollowMode !== 'free') onCameraFollowModeChange?.('free');
              spinOverviewRef.current?.(event.shiftKey ? -Math.PI / 12 : -Math.PI / 2);
            }}
            title="Rotate view 90° counter-clockwise (Shift+click for 15°)"
            aria-label="Rotate view counter-clockwise"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-[#071019] text-slate-300 shadow-[0_2px_10px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.05)] transition-colors hover:border-white/35 hover:bg-[#0f1b29] hover:text-white"
          >
            <ViewCubeRollGlyph direction="ccw" className="h-3.5 w-3.5" />
          </button>

          {onFocusCurrentShot && (
            <button
              type="button"
              onClick={onFocusCurrentShot}
              title="Center the 3D camera on the active survey pole"
              aria-label="Center camera on the active survey pole"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-[#071019] text-slate-300 shadow-[0_2px_10px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.05)] transition-colors hover:border-white/35 hover:bg-[#0f1b29] hover:text-white"
            >
              <FocusShotGlyph className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={event => {
              if (cameraFollowMode !== 'free') onCameraFollowModeChange?.('free');
              spinOverviewRef.current?.(event.shiftKey ? Math.PI / 12 : Math.PI / 2);
            }}
            title="Rotate view 90° clockwise (Shift+click for 15°)"
            aria-label="Rotate view clockwise"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-[#071019] text-slate-300 shadow-[0_2px_10px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.05)] transition-colors hover:border-white/35 hover:bg-[#0f1b29] hover:text-white"
          >
            <ViewCubeRollGlyph direction="cw" className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {/* 3D Measurement Callout Card */}
      {(measureStart || measureResult) && (
        <div className={`pointer-events-auto absolute ${leftOverlayClass} top-14 z-20 w-72 rounded-lg border border-white/15 bg-[#0a1018]/95 p-3 text-xs text-slate-100 shadow-2xl backdrop-blur`}>
          <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-200">3D Inverse / Measure</span>
            <button
              type="button"
              onClick={() => { setMeasureStart(null); setMeasureResult(null); }}
              className="text-[10px] text-slate-400 hover:text-slate-200"
            >
              Clear
            </button>
          </div>
          {measureStart && !measureResult && (
            <div className="mt-2 text-[11px] text-slate-300">
              <div>Start: <span className="font-mono font-semibold text-slate-100">{measureStart.label}</span></div>
              <div className="mt-1 text-[10px] text-slate-400">Click a second 3D point or surface location to measure.</div>
            </div>
          )}
          {measureResult && (
            <div className="mt-2 space-y-1 text-[11px]">
              <div className="flex justify-between text-slate-400">
                <span>From → To</span>
                <span className="font-mono text-slate-200">{measureResult.from.label} → {measureResult.to.label}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Slope Distance</span>
                <span className="font-mono font-semibold text-white">{measureResult.slopeDist.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Horiz Distance</span>
                <span className="font-mono text-slate-200">{measureResult.horizDist.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Elevation ΔZ</span>
                <span className="font-mono text-slate-200">{measureResult.deltaZ >= 0 ? '+' : ''}{measureResult.deltaZ.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Bearing</span>
                <span className="font-mono text-slate-200">{measureResult.bearingText}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Slope / Grade</span>
                <span className="font-mono text-slate-200">{measureResult.gradePercent >= 0 ? '+' : ''}{measureResult.gradePercent.toFixed(2)}%</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3D Point Placement Popover */}
      {pendingPointDraft && onAddPoint && (
        <div className={`pointer-events-auto absolute ${leftOverlayClass} top-14 z-20 w-72 rounded-lg border border-white/15 bg-[#0a1018]/95 p-3 text-xs text-slate-100 shadow-2xl backdrop-blur`}>
          <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-200">Place 3D Survey Point</span>
            <button type="button" onClick={() => setPendingPointDraft(null)} className="text-[10px] text-slate-400 hover:text-slate-200">Cancel</button>
          </div>
          <div className="mt-2 space-y-2 text-[11px]">
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] text-slate-400">
                Point #
                <input
                  type="text"
                  value={pendingPointDraft.pointNumber}
                  onChange={e => setPendingPointDraft(d => d ? { ...d, pointNumber: e.target.value } : null)}
                  className="mt-0.5 w-full rounded border border-white/15 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100"
                />
              </label>
              <label className="text-[10px] text-slate-400">
                Elevation (Z)
                <input
                  type="number"
                  step="0.01"
                  value={pendingPointDraft.elevation}
                  onChange={e => setPendingPointDraft(d => d ? { ...d, elevation: Number(e.target.value) } : null)}
                  className="mt-0.5 w-full rounded border border-white/15 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100"
                />
              </label>
            </div>
            <label className="block text-[10px] text-slate-400">
              Description
              <input
                type="text"
                value={pendingPointDraft.description}
                onChange={e => setPendingPointDraft(d => d ? { ...d, description: e.target.value } : null)}
                className="mt-0.5 w-full rounded border border-white/15 bg-slate-900 px-2 py-1 text-xs text-slate-100"
              />
            </label>
            <div className="font-mono text-[10px] text-slate-400">
              N {pendingPointDraft.northing.toFixed(2)} · E {pendingPointDraft.easting.toFixed(2)}
            </div>
            <button
              type="button"
              onClick={handleCommitPointDraft}
              className="w-full rounded bg-slate-100 py-1.5 text-[11px] font-semibold text-slate-950 transition-colors hover:bg-white"
            >
              Commit Point to Project
            </button>
          </div>
        </div>
      )}

      {/* 3D Polyline Authoring Bar */}
      {active3DTool === 'polyline' && (
        <div className={`pointer-events-auto absolute ${leftOverlayClass} top-14 z-20 flex items-center gap-2 rounded-lg border border-white/15 bg-[#0a1018]/95 px-3 py-2 text-xs text-slate-100 shadow-2xl backdrop-blur`}>
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-200">
            3D Polyline ({polylineVertices.length} pts)
          </span>
          <button
            type="button"
            disabled={polylineVertices.length < 2}
            onClick={handleCommitPolyline}
            className="rounded bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-950 transition-colors hover:bg-white disabled:opacity-40"
          >
            Finish Linework
          </button>
          <button
            type="button"
            onClick={() => setPolylineVertices([])}
            className="rounded border border-white/15 px-2 py-1 text-[10px] text-slate-300 hover:bg-white/5"
          >
            Clear
          </button>
        </div>
      )}

      {/* 3D Entity Inspection Card */}
      {inspectedEntity && (
        <div className={`pointer-events-auto absolute ${leftOverlayClass} top-14 z-20 w-64 rounded-lg border border-white/15 bg-[#0a1018]/95 p-3 text-xs text-slate-100 shadow-2xl backdrop-blur`}>
          <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-1.5">
            <div>
              <div className="font-mono text-xs font-semibold text-slate-100">{inspectedEntity.title}</div>
              {inspectedEntity.subtitle && <div className="text-[9px] uppercase tracking-wider text-slate-400">{inspectedEntity.subtitle}</div>}
            </div>
            <button type="button" onClick={() => setInspectedEntity(null)} className="text-[10px] text-slate-400 hover:text-slate-200">✕</button>
          </div>
          <dl className="mt-2 space-y-1 text-[11px]">
            {inspectedEntity.details.map(item => (
              <div key={item.label} className="flex justify-between gap-2">
                <dt className="text-slate-400">{item.label}</dt>
                <dd className="truncate font-mono text-slate-200">{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {/* Floating Hover Quickview */}
      {hoverQuickView && (
        <div
          className="pointer-events-none absolute z-30 w-60 overflow-hidden rounded-lg border border-white/15 bg-[#0a1018]/95 text-[10px] text-slate-200 shadow-2xl backdrop-blur"
          style={{ left: hoverQuickView.x, top: hoverQuickView.y }}
        >
          <div className="flex items-start justify-between gap-2 border-b border-white/10 px-2.5 py-1.5">
            <div className="min-w-0">
              <div className="truncate font-mono text-[11px] font-semibold text-slate-100">{hoverQuickView.title}</div>
              <div className="text-[8px] uppercase tracking-[0.14em] text-slate-500">{hoverQuickView.subtitle}</div>
            </div>
            {hoverQuickView.reflectorless && (
              <span className="shrink-0 rounded border border-red-400/40 bg-red-500/15 px-1 py-0.5 text-[7px] font-bold uppercase tracking-wider text-red-300">
                Reflectorless
              </span>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 px-2.5 py-1.5 font-mono text-[10px]">
            <dt className="text-slate-500">N</dt>
            <dd className="text-right text-slate-200">{hoverQuickView.northing.toFixed(2)}</dd>
            <dt className="text-slate-500">E</dt>
            <dd className="text-right text-slate-200">{hoverQuickView.easting.toFixed(2)}</dd>
            <dt className="text-slate-500">EL</dt>
            <dd className="text-right font-semibold text-slate-100">{hoverQuickView.elevation.toFixed(2)}</dd>
            {hoverQuickView.pointNumber && (
              <>
                <dt className="text-slate-500">PN</dt>
                <dd className="text-right text-slate-200">{hoverQuickView.pointNumber}</dd>
              </>
            )}
          </dl>
          {hoverQuickView.description && (
            <div className="border-t border-white/10 px-2.5 py-1.5 text-[9px] leading-4 text-slate-400">
              {hoverQuickView.description}
            </div>
          )}
        </div>
      )}

      {/* Generated footprint hover disclaimer — review geometry, not a legal boundary */}
      {boundaryHover && (
        <div
          className="pointer-events-none absolute z-30 w-[300px] overflow-hidden rounded-lg border border-amber-300/25 bg-[#0a1018]/96 text-[10px] text-slate-200 shadow-2xl backdrop-blur"
          style={{ left: boundaryHover.x, top: boundaryHover.y }}
        >
          <div className="flex items-center gap-2 border-b border-amber-300/15 bg-amber-300/[0.06] px-2.5 py-1.5">
            <span className="w-5 border-t-2 border-dashed border-amber-300" aria-hidden="true" />
            <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-amber-200">
              Auto-generated boundary
            </span>
          </div>
          <p className="px-2.5 py-2 text-[9.5px] leading-4 text-slate-300">
            This dashed outline is generated from the survey shot footprint for{' '}
            <span className="font-semibold text-amber-200">visual review only</span>. It does not represent a legal
            boundary, deed line, or record of survey.
          </p>
        </div>
      )}

      {/* Live 3D Cursor Coordinate & Snap Readout Pill (Bottom-Left) */}
      {cursorCoords && (
        <div className={`raw-replay-cursor-readout pointer-events-none absolute bottom-3 ${leftOverlayClass} z-10 flex items-center gap-2.5 rounded-md border border-white/10 bg-[#0a1018]/88 px-2.5 py-1 font-mono text-[10px] text-slate-200 shadow-lg backdrop-blur`}>
          {cursorCoords.snapLabel && (
            <span className="rounded border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
              SNAP · {cursorCoords.snapLabel}
            </span>
          )}
          <span><span className="text-slate-500">N</span> {cursorCoords.n.toFixed(2)}</span>
          <span><span className="text-slate-500">E</span> {cursorCoords.e.toFixed(2)}</span>
          <span><span className="text-slate-500">EL</span> {cursorCoords.z.toFixed(2)}</span>
          {verticalExaggeration !== 1 && (
            <span className="rounded border border-white/15 bg-white/[0.05] px-1 text-[9px] text-slate-300">
              Z×{verticalExaggeration.toFixed(1)}
            </span>
          )}
          <span className="hidden text-[9px] text-slate-500 xl:inline">
            {visibleContourLabels.length > 0 ? `${visibleContourLabels.length} contour lbls · ` : ''}
            {visibleTextAnnotations.length > 0 ? `${visibleTextAnnotations.length} notes` : ''}
          </span>
        </div>
      )}

      {contextRenderError && !fatalError && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2 rounded-md border border-amber-400/30 bg-amber-950/85 px-3 py-1.5 text-[10px] text-amber-100 shadow-xl">
          3D context: {contextRenderError}
        </div>
      )}

      {fatalError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#071018]/95 p-6">
          <div className="max-w-md rounded-lg border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
            <div className="mb-2 font-semibold">3D view could not start</div>
            <p className="text-amber-100/80">{fatalError}</p>
            <p className="mt-3 text-xs text-amber-100/60">The drawing, Summary and field record remain available. Enable WebGL 2 to use the 3D scene.</p>
          </div>
        </div>
      )}    </div>
  );
}
