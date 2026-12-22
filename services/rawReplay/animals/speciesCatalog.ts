/**
 * Raw Replay — Extensible Animal Species Registry & Phase 1 Catalog.
 *
 * All Phase 1 birds share a single parametric `avian` rig; adding a species
 * like `blue-jay` after `american-robin` is purely a declarative coat + slight
 * morph entry (`SONGBIRD_BASE_MORPH` + crest + `jay-barred` coat).
 *
 * Nocturnal / crepuscular bats (`chiroptera`) automatically replace diurnal
 * birds when the sky clock enters twilight and night.
 */

import type {
  ActivityCycle,
  AnimalFamilyId,
  AnimalSeasonalTheme,
  AnimalSkyPhase,
  AnimalSpeciesDefinition,
  AvianMorphParams,
  ChiropteraMorphParams,
} from './types';

/** Shared base songbird morph — reused across Robin, Blue Jay, and future passerines. */
export const SONGBIRD_BASE_MORPH: AvianMorphParams = {
  bodyLengthM: 0.24,
  bodyPlumpness: 0.44,
  wingspanM: 0.39,
  wingChordRatio: 0.33,
  wingSweep: 0.14,
  wingTipRoundness: 0.52,
  tailLengthRatio: 0.56,
  tailFanRatio: 0.85,
  tailFork: 0.04,
  headScale: 0.22,
  neckLengthRatio: 0.12,
  beakLengthRatio: 0.72,
  beakHook: 0.02,
  crestHeightRatio: 0,
};

/** Shared base bat morph — reused across vesper bat species. */
export const VESPER_BAT_BASE_MORPH: ChiropteraMorphParams = {
  bodyLengthM: 0.095,
  bodyPlumpness: 0.42,
  wingspanM: 0.27,
  wingChordRatio: 0.38,
  scallopDepth: 0.28,
  earHeightRatio: 1.15,
  tailMembraneRatio: 0.42,
};

const BUILTIN_SPECIES: AnimalSpeciesDefinition[] = [
  {
    id: 'american-robin',
    commonName: 'American Robin',
    scientificName: 'Turdus migratorius',
    family: 'avian',
    activity: 'diurnal',
    spawnWeight: 1.35,
    visualScale: 2.35,
    morph: {
      family: 'avian',
      params: { ...SONGBIRD_BASE_MORPH },
    },
    coat: {
      pattern: 'robin-breast',
      dorsal: '#4a4e54',
      ventral: '#f1ede6',
      crown: '#2a2d32',
      throat: '#3b3e44',
      breastPatch: '#c85a28',
      wingTip: '#34373c',
      tail: '#2f3237',
      beak: '#e5b52b',
      collar: '#f4f1ea',
      grainStrength: 0.14,
    },
    brain: {
      kind: 'boids-flock',
      domain: 'aerial',
      cruiseSpeedMps: 8.5,
      minSpeedMps: 5.5,
      maxSpeedMps: 12.5,
      flapHz: 7.4,
      glideFraction: 0.28,
      glideDihedralRad: 0.05,
      maxTurnRateRad: 2.8,
      minAltitudeM: 3.5,
      maxAltitudeM: 18,
      perchAffinity: 0.72,
      perchDurationSec: [5, 14],
      flushRadiusM: 11,
      flockSizeRange: [2, 5],
    },
  },
  {
    id: 'blue-jay',
    commonName: 'Blue Jay',
    scientificName: 'Cyanocitta cristata',
    family: 'avian',
    activity: 'diurnal',
    spawnWeight: 1.05,
    visualScale: 2.35,
    morph: {
      family: 'avian',
      params: {
        ...SONGBIRD_BASE_MORPH,
        bodyLengthM: 0.27,
        bodyPlumpness: 0.4,
        wingspanM: 0.41,
        tailLengthRatio: 0.68,
        tailFanRatio: 0.92,
        tailFork: -0.12,
        beakLengthRatio: 0.85,
        crestHeightRatio: 0.58,
      },
    },
    coat: {
      pattern: 'jay-barred',
      dorsal: '#2b66c3',
      ventral: '#e9edf2',
      crown: '#3374d9',
      throat: '#eef2f7',
      breastPatch: '#dfe5ec',
      wingBar: '#f7f9fc',
      wingTip: '#16284c',
      tail: '#255bb3',
      beak: '#1e2229',
      collar: '#14181f',
      grainStrength: 0.16,
    },
    brain: {
      kind: 'boids-flock',
      domain: 'aerial',
      cruiseSpeedMps: 9.2,
      minSpeedMps: 6.0,
      maxSpeedMps: 13.5,
      flapHz: 6.6,
      glideFraction: 0.36,
      glideDihedralRad: 0.06,
      maxTurnRateRad: 2.6,
      minAltitudeM: 4.5,
      maxAltitudeM: 22,
      perchAffinity: 0.78,
      perchDurationSec: [4, 12],
      flushRadiusM: 13,
      flockSizeRange: [2, 4],
    },
  },
  {
    id: 'red-tailed-hawk',
    commonName: 'Red-tailed Hawk',
    scientificName: 'Buteo jamaicensis',
    family: 'avian',
    activity: 'diurnal',
    spawnWeight: 0.65,
    visualScale: 1.85,
    morph: {
      family: 'avian',
      params: {
        bodyLengthM: 0.52,
        bodyPlumpness: 0.38,
        wingspanM: 1.24,
        wingChordRatio: 0.42,
        wingSweep: 0.06,
        wingTipRoundness: 0.82,
        tailLengthRatio: 0.48,
        tailFanRatio: 1.65,
        tailFork: -0.22,
        headScale: 0.17,
        neckLengthRatio: 0.1,
        beakLengthRatio: 0.78,
        beakHook: 0.42,
        crestHeightRatio: 0,
      },
    },
    coat: {
      pattern: 'raptor-mottle',
      dorsal: '#5a402c',
      ventral: '#e6dac6',
      crown: '#4a3322',
      throat: '#efe5d4',
      breastPatch: '#7a583d',
      wingBar: '#8c694b',
      wingTip: '#2b1e15',
      tail: '#b64a26',
      beak: '#38342e',
      collar: '#d8cbb4',
      grainStrength: 0.22,
    },
    brain: {
      kind: 'thermal-soar',
      domain: 'aerial',
      cruiseSpeedMps: 11.5,
      minSpeedMps: 8.5,
      maxSpeedMps: 16.5,
      flapHz: 3.1,
      glideFraction: 0.86,
      glideDihedralRad: 0.15,
      maxTurnRateRad: 0.85,
      minAltitudeM: 24,
      maxAltitudeM: 58,
      perchAffinity: 0.18,
      perchDurationSec: [10, 26],
      flushRadiusM: 18,
      flockSizeRange: [1, 2],
    },
  },
  {
    id: 'american-crow',
    commonName: 'American Crow',
    scientificName: 'Corvus brachyrhynchos',
    family: 'avian',
    activity: 'diurnal',
    spawnWeight: 0.9,
    visualScale: 2.0,
    morph: {
      family: 'avian',
      params: {
        bodyLengthM: 0.43,
        bodyPlumpness: 0.39,
        wingspanM: 0.92,
        wingChordRatio: 0.36,
        wingSweep: 0.1,
        wingTipRoundness: 0.76,
        tailLengthRatio: 0.52,
        tailFanRatio: 1.15,
        tailFork: -0.14,
        headScale: 0.19,
        neckLengthRatio: 0.14,
        beakLengthRatio: 1.05,
        beakHook: 0.08,
        crestHeightRatio: 0,
      },
    },
    coat: {
      pattern: 'solid',
      dorsal: '#1b1d24',
      ventral: '#22252e',
      crown: '#15171d',
      wingTip: '#111318',
      tail: '#171920',
      beak: '#2a2d35',
      grainStrength: 0.12,
    },
    brain: {
      kind: 'boids-flock',
      domain: 'aerial',
      cruiseSpeedMps: 10.8,
      minSpeedMps: 7.5,
      maxSpeedMps: 15.0,
      flapHz: 4.4,
      glideFraction: 0.42,
      glideDihedralRad: 0.05,
      maxTurnRateRad: 1.9,
      minAltitudeM: 9,
      maxAltitudeM: 34,
      perchAffinity: 0.58,
      perchDurationSec: [7, 18],
      flushRadiusM: 16,
      flockSizeRange: [2, 5],
    },
  },
  {
    id: 'barn-swallow',
    commonName: 'Barn Swallow',
    scientificName: 'Hirundo rustica',
    family: 'avian',
    activity: 'crepuscular',
    spawnWeight: 1.0,
    visualScale: 2.5,
    morph: {
      family: 'avian',
      params: {
        bodyLengthM: 0.18,
        bodyPlumpness: 0.31,
        wingspanM: 0.33,
        wingChordRatio: 0.25,
        wingSweep: 0.42,
        wingTipRoundness: 0.16,
        tailLengthRatio: 0.82,
        tailFanRatio: 0.95,
        tailFork: 0.52,
        headScale: 0.21,
        neckLengthRatio: 0.08,
        beakLengthRatio: 0.52,
        beakHook: 0,
        crestHeightRatio: 0,
      },
    },
    coat: {
      pattern: 'swallow-bib',
      dorsal: '#1d3668',
      ventral: '#f0d5b8',
      crown: '#192f5c',
      throat: '#b64926',
      breastPatch: '#1c2c4c',
      wingTip: '#122142',
      tail: '#182d57',
      beak: '#1f2228',
      grainStrength: 0.1,
    },
    brain: {
      kind: 'erratic-forage',
      domain: 'aerial',
      cruiseSpeedMps: 11.2,
      minSpeedMps: 7.8,
      maxSpeedMps: 15.8,
      flapHz: 8.8,
      glideFraction: 0.32,
      glideDihedralRad: -0.04,
      maxTurnRateRad: 4.8,
      minAltitudeM: 2.2,
      maxAltitudeM: 14,
      perchAffinity: 0.2,
      perchDurationSec: [3, 8],
      flushRadiusM: 9,
      flockSizeRange: [2, 5],
    },
  },
  {
    id: 'little-brown-bat',
    commonName: 'Little Brown Bat',
    scientificName: 'Myotis lucifugus',
    family: 'chiroptera',
    activity: 'nocturnal',
    spawnWeight: 1.5,
    visualScale: 2.75,
    morph: {
      family: 'chiroptera',
      params: { ...VESPER_BAT_BASE_MORPH },
    },
    coat: {
      pattern: 'membrane-translucent',
      dorsal: '#4b3628',
      ventral: '#684e3c',
      crown: '#3f2d21',
      wingBar: '#2b201c',
      wingTip: '#1e1614',
      tail: '#2b201c',
      beak: '#32241f',
      membraneAlpha: 0.88,
      grainStrength: 0.18,
    },
    brain: {
      kind: 'erratic-forage',
      domain: 'aerial',
      cruiseSpeedMps: 7.6,
      minSpeedMps: 4.8,
      maxSpeedMps: 11.8,
      flapHz: 11.2,
      glideFraction: 0.08,
      glideDihedralRad: -0.06,
      maxTurnRateRad: 5.6,
      minAltitudeM: 2.0,
      maxAltitudeM: 15,
      perchAffinity: 0.14,
      perchDurationSec: [4, 11],
      flushRadiusM: 8.5,
      flockSizeRange: [3, 6],
    },
  },
  {
    id: 'big-brown-bat',
    commonName: 'Big Brown Bat',
    scientificName: 'Eptesicus fuscus',
    family: 'chiroptera',
    activity: 'nocturnal',
    spawnWeight: 1.1,
    visualScale: 2.55,
    morph: {
      family: 'chiroptera',
      params: {
        ...VESPER_BAT_BASE_MORPH,
        bodyLengthM: 0.12,
        bodyPlumpness: 0.45,
        wingspanM: 0.34,
        wingChordRatio: 0.4,
        scallopDepth: 0.31,
        earHeightRatio: 0.98,
        tailMembraneRatio: 0.46,
      },
    },
    coat: {
      pattern: 'membrane-translucent',
      dorsal: '#3a271c',
      ventral: '#573e2e',
      crown: '#2e1e15',
      wingBar: '#211815',
      wingTip: '#16100e',
      tail: '#211815',
      beak: '#241915',
      membraneAlpha: 0.9,
      grainStrength: 0.2,
    },
    brain: {
      kind: 'erratic-forage',
      domain: 'aerial',
      cruiseSpeedMps: 8.8,
      minSpeedMps: 5.5,
      maxSpeedMps: 13.2,
      flapHz: 9.6,
      glideFraction: 0.12,
      glideDihedralRad: -0.04,
      maxTurnRateRad: 4.9,
      minAltitudeM: 3.5,
      maxAltitudeM: 21,
      perchAffinity: 0.12,
      perchDurationSec: [5, 12],
      flushRadiusM: 9.5,
      flockSizeRange: [2, 4],
    },
  },
  {
    id: 'wild-turkey',
    commonName: 'Wild Turkey',
    scientificName: 'Meleagris gallopavo',
    family: 'avian',
    activity: 'diurnal',
    seasonalTheme: 'thanksgiving',
    spawnWeight: 2.4,
    visualScale: 1.85,
    morph: {
      family: 'avian',
      params: {
        bodyLengthM: 0.68,
        bodyPlumpness: 0.62,
        wingspanM: 1.05,
        wingChordRatio: 0.42,
        wingSweep: 0.16,
        wingTipRoundness: 0.85,
        tailLengthRatio: 0.54,
        tailFanRatio: 1.85,
        tailFork: -0.35,
        headScale: 0.13,
        neckLengthRatio: 0.42,
        beakLengthRatio: 0.82,
        beakHook: 0.14,
        crestHeightRatio: 0,
        galliform: {
          legLengthRatio: 0.42,
          tailFanSpreadRad: 2.15,
          wattleScale: 1.0,
          snoodScale: 1.0,
          beardLengthRatio: 0.24,
        },
      },
    },
    coat: {
      pattern: 'turkey-bronze',
      dorsal: '#4e331f',
      ventral: '#382518',
      crown: '#4a6e8c',
      throat: '#c92a2a',
      breastPatch: '#6e4526',
      wingBar: '#d9ccb8',
      wingTip: '#261a12',
      tail: '#5b3922',
      beak: '#d9b46c',
      collar: '#9c6631',
      grainStrength: 0.24,
    },
    brain: {
      kind: 'ground-graze',
      domain: 'terrestrial',
      cruiseSpeedMps: 1.35,
      minSpeedMps: 0.0,
      maxSpeedMps: 3.9,
      flapHz: 5.5,
      glideFraction: 0,
      glideDihedralRad: 0,
      maxTurnRateRad: 2.35,
      minAltitudeM: 0,
      maxAltitudeM: 0,
      perchAffinity: 0,
      perchDurationSec: [1.6, 4.0],
      flushRadiusM: 2.8,
      flockSizeRange: [3, 5],
    },
  },
];

const speciesRegistry = new Map<string, AnimalSpeciesDefinition>();
for (const entry of BUILTIN_SPECIES) {
  speciesRegistry.set(entry.id, entry);
}

/**
 * Register or override an animal species definition on the headless platform.
 * Enables new birds, bats, or future terrestrial animals to be added purely as
 * data without modifying simulation or rig code.
 */
export function registerAnimalSpecies(definition: AnimalSpeciesDefinition): void {
  speciesRegistry.set(definition.id, definition);
}

/** Remove a dynamically registered species (primarily for unit test isolation). */
export function unregisterAnimalSpecies(speciesId: string): boolean {
  return speciesRegistry.delete(speciesId);
}

export function getAnimalSpecies(speciesId: string): AnimalSpeciesDefinition | undefined {
  return speciesRegistry.get(speciesId);
}

export function listAllAnimalSpecies(family?: AnimalFamilyId): AnimalSpeciesDefinition[] {
  const all = Array.from(speciesRegistry.values());
  return family ? all.filter(item => item.family === family) : all;
}

/**
 * Activity multiplier (0..1) for an activity cycle at a given sky phase.
 * - Day: diurnal birds active, crepuscular birds moderate, nocturnal bats 0 (roosting).
 * - Twilight: crepuscular species peak; diurnal birds & nocturnal bats overlap.
 * - Night: nocturnal bats at full strength; diurnal & crepuscular birds 0.
 */
export function activityFactorForSkyPhase(
  activity: ActivityCycle,
  skyPhase: AnimalSkyPhase,
): number {
  switch (skyPhase) {
    case 'day':
      if (activity === 'diurnal') return 1;
      if (activity === 'crepuscular') return 0.65;
      return 0;
    case 'twilight':
      if (activity === 'crepuscular') return 1;
      if (activity === 'diurnal') return 0.45;
      return 0.75;
    case 'night':
      if (activity === 'nocturnal') return 1;
      return 0;
  }
}

export interface EligibleSpeciesEntry {
  species: AnimalSpeciesDefinition;
  effectiveWeight: number;
}

/**
 * Returns true if the species has no seasonal restriction or matches the active holiday theme.
 */
export function isSpeciesEligibleForTheme(
  species: AnimalSpeciesDefinition,
  holidayTheme?: AnimalSeasonalTheme | null,
): boolean {
  return !species.seasonalTheme || species.seasonalTheme === holidayTheme;
}

/**
 * Returns species active under the current sky phase, optional family filter,
 * and optional seasonal holiday theme with effective ecological weights.
 */
export function listSpeciesForSkyPhase(
  skyPhase: AnimalSkyPhase,
  supportedFamilies?: ReadonlySet<AnimalFamilyId>,
  holidayTheme?: AnimalSeasonalTheme | null,
): EligibleSpeciesEntry[] {
  const result: EligibleSpeciesEntry[] = [];
  speciesRegistry.forEach(species => {
    if (supportedFamilies && !supportedFamilies.has(species.family)) return;
    if (!isSpeciesEligibleForTheme(species, holidayTheme)) return;
    const activityFactor = activityFactorForSkyPhase(species.activity, skyPhase);
    const effectiveWeight = species.spawnWeight * activityFactor;
    if (effectiveWeight > 0.01) {
      result.push({ species, effectiveWeight });
    }
  });
  return result;
}
