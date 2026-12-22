/**
 * Raw Replay — Headless Procedural Animal Platform (Core Contracts).
 *
 * Designed as a family-agnostic wildlife platform. Phase 1 ships `avian` (base
 * bird rig + declarative plumage/morph variants) and `chiroptera` (nocturnal
 * bats). Future families (`quadruped`, `critter`, `amphibian`, etc.) plug into
 * the same species registry, ecological spawner, and 60 FPS simulation loop
 * without touching existing rigs or brains.
 */

export type AnimalFamilyId = 'avian' | 'chiroptera' | 'quadruped' | 'critter';

export type LocomotionDomain = 'aerial' | 'arboreal' | 'terrestrial';

export type ActivityCycle = 'diurnal' | 'crepuscular' | 'nocturnal';

export type AnimalSkyPhase = 'day' | 'twilight' | 'night';

export type AnimalSeasonalTheme = 'halloween' | 'thanksgiving' | 'christmas' | 'nye';

export type LocomotionBrainKind =
  | 'boids-flock'
  | 'thermal-soar'
  | 'erratic-forage'
  | 'ground-graze'
  | 'dart-scurry';

export type CoatPatternKind =
  | 'solid'
  | 'robin-breast'
  | 'jay-barred'
  | 'capped'
  | 'raptor-mottle'
  | 'swallow-bib'
  | 'turkey-bronze'
  | 'membrane-translucent';

/**
 * Declarative procedural plumage / pelt color recipe. Adding a new species to
 * an existing family (e.g. a Blue Jay or Cardinal after a Robin) only requires
 * supplying a new CoatRecipe and optional morph overrides.
 */
export interface CoatRecipe {
  pattern: CoatPatternKind;
  /** Primary upper-body / back / upper-wing color (#rrggbb). */
  dorsal: string;
  /** Underbody / belly / under-wing color (#rrggbb). */
  ventral: string;
  /** Head crown / cap color (defaults to dorsal). */
  crown?: string;
  /** Throat / chin / bib color (defaults to ventral). */
  throat?: string;
  /** Distinct chest/breast patch color (e.g. Robin rufous breast, Jay collar). */
  breastPatch?: string;
  /** Secondary wing coverts / bar accent (e.g. white/black bars on Blue Jay). */
  wingBar?: string;
  /** Primary wingtip color (defaults to darkened dorsal). */
  wingTip?: string;
  /** Tail feather / uropatagium color (defaults to dorsal). */
  tail?: string;
  /** Beak / nose-leaf / muzzle tint. */
  beak?: string;
  /** Subtle collar, mask, or eye-ring marking. */
  collar?: string;
  /** 0..1 translucency for patagium wing membranes (bats). */
  membraneAlpha?: number;
  /** Subtle feather/fur micro-grain contrast (0..0.35). */
  grainStrength?: number;
}

/**
 * Parametric proportions for the shared base bird rig (in metres / ratios).
 * Every bird species is generated from the same procedural rig using these
 * static creation-time dimensions — birds never morph at runtime.
 */
export interface AvianMorphParams {
  /** Nose-to-tail-base torso length in metres. */
  bodyLengthM: number;
  /** Ratio of body width/depth to bodyLengthM (0.28 = sleek swallow, 0.48 = plump robin). */
  bodyPlumpness: number;
  /** Tip-to-tip full wingspan in metres. */
  wingspanM: number;
  /** Root wing chord relative to single-wing length (0.22 = narrow, 0.46 = broad soaring). */
  wingChordRatio: number;
  /** Backward sweep of outer primaries (-0.1..0.55). */
  wingSweep: number;
  /** 0.15 = pointed falcon/swallow tip, 0.85 = rounded/fingered hawk or crow tip. */
  wingTipRoundness: number;
  /** Tail length relative to bodyLengthM (0.35..1.1). */
  tailLengthRatio: number;
  /** Tail spread width relative to body width (0.6..2.2 for fanned hawk tail). */
  tailFanRatio: number;
  /** Tail notch depth (-0.35 = wedge/rounded, 0 = square, +0.55 = deeply forked swallow). */
  tailFork: number;
  /** Head radius relative to bodyLengthM (0.14..0.26). */
  headScale: number;
  /** Neck forward/upward offset ratio (0.08..0.35). */
  neckLengthRatio: number;
  /** Beak length relative to head radius (0.55..1.8). */
  beakLengthRatio: number;
  /** Downward raptor hook on beak tip (0 = straight songbird, 0.45 = hooked raptor). */
  beakHook: number;
  /** Optional crown crest height relative to head radius (0 = none, 0.65 = jay/cardinal crest). */
  crestHeightRatio: number;
  /** Optional terrestrial galliform (e.g. wild turkey) anatomy overrides. */
  galliform?: {
    legLengthRatio: number;
    tailFanSpreadRad: number;
    wattleScale: number;
    snoodScale: number;
    beardLengthRatio: number;
  };
}

/**
 * Parametric proportions for the shared base chiroptera (bat) rig in metres.
 */
export interface ChiropteraMorphParams {
  /** Head-and-torso length in metres. */
  bodyLengthM: number;
  /** Body width ratio relative to bodyLengthM. */
  bodyPlumpness: number;
  /** Tip-to-tip wingspan in metres. */
  wingspanM: number;
  /** Root chord ratio of the patagium membrane. */
  wingChordRatio: number;
  /** Scallop arch depth between digits along trailing edge (0.1..0.45). */
  scallopDepth: number;
  /** Ear height relative to head radius (0.6..1.8). */
  earHeightRatio: number;
  /** Tail membrane (uropatagium) length ratio relative to bodyLengthM. */
  tailMembraneRatio: number;
}

/** Placeholder morph bag for future quadruped/critter families. */
export interface GenericMorphParams {
  bodyLengthM: number;
  heightM: number;
  limbLengthRatio: number;
}

export type SpeciesMorphConfig =
  | { family: 'avian'; params: AvianMorphParams }
  | { family: 'chiroptera'; params: ChiropteraMorphParams }
  | { family: 'quadruped' | 'critter'; params: GenericMorphParams };

/**
 * Metric AI steering & kinematic parameters per species.
 */
export interface LocomotionBrainConfig {
  kind: LocomotionBrainKind;
  domain: LocomotionDomain;
  /** Typical cruising groundspeed in m/s. */
  cruiseSpeedMps: number;
  /** Min/max speed clamp in m/s. */
  minSpeedMps: number;
  maxSpeedMps: number;
  /** Wingbeat frequency in Hz during powered flight. */
  flapHz: number;
  /** Fraction of flight spent gliding with wings held open (0 = continuous flutter, 0.85 = thermal soar). */
  glideFraction: number;
  /** Dihedral V-angle in radians while gliding (e.g. +0.14 for soaring hawks). */
  glideDihedralRad: number;
  /** Maximum yaw turn rate in rad/s. */
  maxTurnRateRad: number;
  /** Preferred altitude band above local ground/TIN in metres. */
  minAltitudeM: number;
  maxAltitudeM: number;
  /** 0..1 tendency to land on available tree canopies / towers. */
  perchAffinity: number;
  /** Typical perched rest duration range in seconds. */
  perchDurationSec: [number, number];
  /** Distance in metres at which an approaching survey pole/camera flushes the animal. */
  flushRadiusM: number;
  /** Typical cohort / flock group size when spawned. */
  flockSizeRange: [number, number];
}

export interface AnimalSpeciesDefinition {
  id: string;
  commonName: string;
  scientificName?: string;
  family: AnimalFamilyId;
  activity: ActivityCycle;
  /** Optional seasonal holiday restriction (e.g. `'thanksgiving'` for roaming turkeys). */
  seasonalTheme?: AnimalSeasonalTheme;
  /** Relative ecological spawn weight when active (default 1). */
  spawnWeight: number;
  /** Visual visibility scale multiplier for survey-scale readability (1 = true metric, ~1.8..2.6 = crisp in 3D). */
  visualScale: number;
  morph: SpeciesMorphConfig;
  coat: CoatRecipe;
  brain: LocomotionBrainConfig;
}

export type HabitatPerchKind = 'tree-canopy' | 'tower' | 'ground';

export interface HabitatPerchNode {
  id: string;
  kind: HabitatPerchKind;
  /** Local world-space coordinates (Babylon X = east, Y = up, Z = north). */
  x: number;
  y: number;
  z: number;
  /** Radius in world units for slight branch offset variation. */
  spreadRadius: number;
}

export type AnimalBehaviorState =
  | 'flying'
  | 'approaching-perch'
  | 'perched'
  | 'roaming'
  | 'grazing'
  | 'flushing'
  | 'departing';

/**
 * Snapshot of one live simulated animal read by the 3D renderer each frame.
 * Updated in-place by the simulation engine to avoid GC churn at 60 FPS.
 */
export interface SimulatedAnimalAgent {
  readonly id: number;
  species: AnimalSpeciesDefinition;
  cohortId: number;
  state: AnimalBehaviorState;
  /** World-space position (scene units). */
  x: number;
  y: number;
  z: number;
  /** World-space velocity (scene units / sec). */
  vx: number;
  vy: number;
  vz: number;
  /** Heading yaw in radians (atan2(vx, vz), 0 = +Z north, +pi/2 = +X east). */
  yaw: number;
  /** Nose pitch in radians (+ = climbing, - = diving). */
  pitch: number;
  /** Bank roll angle in radians (+ = banking right). */
  bank: number;
  /** Continuous wingbeat phase in radians. */
  wingPhase: number;
  /** Continuous terrestrial stride/waddle phase in radians. */
  gaitPhase: number;
  /** 0..1 ground-pecking head-dip progress when grazing. */
  peckProgress: number;
  /** 0 = full gliding wings-level, 1 = full-amplitude flapping stroke. */
  flapEffort: number;
  /** 0 = wings open in flight, 1 = wings neatly folded against body (perched). */
  perchFold: number;
  /** Opacity / scale fade for smooth spawn-in and day/night departure (0..1). */
  presence: number;
  /** Assigned perch target id when approaching or perched. */
  perchId: string | null;
  /** Target world point for perch landing or thermal center. */
  targetX: number;
  targetY: number;
  targetZ: number;
  /** Remaining seconds in current timed sub-state (perch rest, glide burst, flush boost). */
  stateTimerSec: number;
  /** Individual scale variation (0.9..1.12). */
  individualScale: number;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface AnimalWorldContext {
  /** Scene units per metre (1 for metric jobs, ~3.28084 for US/intl feet). */
  unitsPerMeter: number;
  /** Center and horizontal radius of the active survey site in world coordinates. */
  centerX: number;
  centerZ: number;
  siteRadiusWorld: number;
  /** Vertical exaggeration applied to terrain Y in the scene. */
  verticalExaggeration: number;
  /** Returns world-space ground Y at world (x, z). */
  sampleGroundWorldY: (worldX: number, worldZ: number) => number;
  /** Available tree / tower perches in world space. */
  perches: ReadonlyArray<HabitatPerchNode>;
}

export interface AnimalFrameInput {
  dtSeconds: number;
  skyPhase: AnimalSkyPhase;
  /** Active holiday theme override or calendar season (e.g. `'thanksgiving'`). */
  holidayTheme?: AnimalSeasonalTheme | null;
  /** 0..1 precipitation intensity from historical weather (animals shelter in heavy rain/snow). */
  precipitationIntensity?: number;
  /** Active surveyor rod / rover / instrument world positions that can flush nearby animals. */
  disturbances?: ReadonlyArray<Vec3Like>;
  /** User focus/camera/equipment world positions that ground-roaming animals stay near. */
  nearPositions?: ReadonlyArray<Vec3Like>;
}
