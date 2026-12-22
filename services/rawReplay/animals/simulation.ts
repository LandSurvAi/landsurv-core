/**
 * Raw Replay — Pure Headless Animal AI Simulation Engine.
 *
 * Browser- and WebGL-independent ecological steering simulation. Supports:
 * - Sky-phase population turnover (diurnal birds by day, bats at night, overlap at twilight)
 * - Weather sheltering (reduced activity during heavy rain/snow)
 * - Three Phase-1 aerial AI brains:
 *   1. `thermal-soar`: banked circular rising/drifting orbits on thermal columns
 *   2. `boids-flock`: cohort separation, alignment, cohesion + staggered tree perching
 *   3. `erratic-forage`: agile 3D prey-hawking arcs for nocturnal bats & swallows
 * - Habitat perch graph (sampled tree canopies, GNSS base tower)
 * - Surveyor & camera proximity awareness (flushing when the rod/instrument/eye approaches)
 */

import {
  activityFactorForSkyPhase,
  isSpeciesEligibleForTheme,
  listSpeciesForSkyPhase,
} from './speciesCatalog';
import type {
  AnimalFamilyId,
  AnimalFrameInput,
  AnimalSeasonalTheme,
  AnimalSkyPhase,
  AnimalSpeciesDefinition,
  AnimalWorldContext,
  HabitatPerchNode,
  SimulatedAnimalAgent,
  Vec3Like,
} from './types';

const TWO_PI = Math.PI * 2;
const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Deterministic Mulberry32 PRNG so a survey file spawns consistent wildlife. */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSurveySeed(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const wrapAngle = (angle: number): number => {
  let a = (angle + Math.PI) % TWO_PI;
  if (a < 0) a += TWO_PI;
  return a - Math.PI;
};

export interface AnimalSimulationOptions {
  seed?: number;
  /** Maximum simultaneous simulated animals across the site (default 24). */
  maxAgents?: number;
  /** Families supported by the active renderer (defaults to avian + chiroptera). */
  supportedFamilies?: ReadonlySet<AnimalFamilyId>;
  /** Initial active seasonal holiday theme (e.g. `'thanksgiving'`). */
  holidayTheme?: AnimalSeasonalTheme | null;
}

const DEFAULT_SUPPORTED_FAMILIES: ReadonlySet<AnimalFamilyId> = new Set<AnimalFamilyId>([
  'avian',
  'chiroptera',
]);

export interface AnimalSimulationEngine {
  readonly agents: ReadonlyArray<SimulatedAnimalAgent>;
  setWorldContext: (context: AnimalWorldContext) => void;
  setPerches: (perches: ReadonlyArray<HabitatPerchNode>) => void;
  step: (input: AnimalFrameInput) => ReadonlyArray<SimulatedAnimalAgent>;
  clear: () => void;
}

export function createAnimalSimulation(
  initialContext: AnimalWorldContext,
  options: AnimalSimulationOptions = {},
): AnimalSimulationEngine {
  const rng = createSeededRng(options.seed ?? 0x51a7beef);
  const maxAgents = clamp(Math.round(options.maxAgents ?? 24), 1, 96);
  const supportedFamilies = options.supportedFamilies ?? DEFAULT_SUPPORTED_FAMILIES;

  let world = initialContext;
  let activeHolidayTheme: AnimalSeasonalTheme | null = options.holidayTheme ?? null;
  let lastNearPositions: ReadonlyArray<Vec3Like> = [];
  const agents: SimulatedAnimalAgent[] = [];
  const occupiedPerches = new Map<string, number>(); // perchId -> agentId
  let nextAgentId = 1;
  let nextCohortId = 1;
  let simClockSec = 0;
  let spawnCooldownSec = 0;

  const randRange = (min: number, max: number): number => min + (max - min) * rng();

  const resolveNearAnchor = (nearPositions?: ReadonlyArray<Vec3Like>): Vec3Like => {
    const source = nearPositions && nearPositions.length > 0 ? nearPositions : lastNearPositions;
    if (source.length > 0) {
      return source[0];
    }
    return {
      x: world.centerX,
      y: world.sampleGroundWorldY(world.centerX, world.centerZ),
      z: world.centerZ,
    };
  };

  const desiredPopulation = (skyPhase: AnimalSkyPhase, precip = 0): number => {
    // Heavy rain/snow drives birds & bats to shelter.
    const weatherFactor = clamp(1 - precip * 1.15, 0.12, 1);
    const radiusM = Math.max(25, world.siteRadiusWorld / Math.max(0.1, world.unitsPerMeter));
    const scaleBySite = clamp(Math.round(8 + Math.sqrt(radiusM) * 1.15), 8, maxAgents);
    const phaseMultiplier = skyPhase === 'twilight' ? 0.9 : 1;
    return clamp(Math.round(scaleBySite * weatherFactor * phaseMultiplier), 0, maxAgents);
  };

  const pickSpecies = (
    skyPhase: AnimalSkyPhase,
    holidayTheme: AnimalSeasonalTheme | null,
  ): AnimalSpeciesDefinition | null => {
    const eligible = listSpeciesForSkyPhase(skyPhase, supportedFamilies, holidayTheme);
    if (eligible.length === 0) return null;
    let totalWeight = 0;
    for (let i = 0; i < eligible.length; i += 1) {
      totalWeight += eligible[i].effectiveWeight;
    }
    if (totalWeight <= 0) return eligible[0].species;
    let pick = rng() * totalWeight;
    for (let i = 0; i < eligible.length; i += 1) {
      pick -= eligible[i].effectiveWeight;
      if (pick <= 0) return eligible[i].species;
    }
    return eligible[eligible.length - 1].species;
  };

  const releasePerch = (agent: SimulatedAnimalAgent): void => {
    if (agent.perchId && occupiedPerches.get(agent.perchId) === agent.id) {
      occupiedPerches.delete(agent.perchId);
    }
    agent.perchId = null;
  };

  const chooseAvailablePerch = (x: number, z: number, maxDistWorld: number): HabitatPerchNode | null => {
    const perches = world.perches;
    if (perches.length === 0) return null;
    const maxDistSq = maxDistWorld * maxDistWorld;
    let best: HabitatPerchNode | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    // Sample up to 14 candidate perches for O(1) per-agent cost even in dense woods.
    const attempts = Math.min(perches.length, 14);
    const startIdx = Math.floor(rng() * perches.length);
    const stepStride = Math.max(1, Math.floor(perches.length / attempts));
    for (let i = 0; i < attempts; i += 1) {
      const perch = perches[(startIdx + i * stepStride) % perches.length];
      if (occupiedPerches.has(perch.id)) continue;
      const dx = perch.x - x;
      const dz = perch.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq > maxDistSq) continue;
      const score = dSq * (0.75 + rng() * 0.5);
      if (score < bestScore) {
        bestScore = score;
        best = perch;
      }
    }
    return best;
  };

  const spawnCohort = (
    skyPhase: AnimalSkyPhase,
    initialFill: boolean,
    nearAnchor: Vec3Like,
    forcedSpecies?: AnimalSpeciesDefinition | null,
  ): void => {
    const species = forcedSpecies ?? pickSpecies(skyPhase, activeHolidayTheme);
    if (!species) return;
    const remainingSlots = maxAgents - agents.length;
    if (remainingSlots <= 0) return;

    const [minFlock, maxFlock] = species.brain.flockSizeRange;
    const count = Math.min(
      remainingSlots,
      Math.max(1, Math.round(randRange(minFlock, maxFlock))),
    );
    const cohortId = nextCohortId++;
    const upm = world.unitsPerMeter;
    const siteR = Math.max(20 * upm, world.siteRadiusWorld);
    const isTerrestrial = species.brain.domain === 'terrestrial';

    if (isTerrestrial) {
      // Spawn terrestrial rafters (e.g. Thanksgiving turkeys) within a cozy radius near the user.
      const baseAngle = rng() * TWO_PI;
      const ringDist = randRange(6.5, 13.5) * upm;
      const anchorX = nearAnchor.x + Math.cos(baseAngle) * ringDist;
      const anchorZ = nearAnchor.z + Math.sin(baseAngle) * ringDist;

      for (let i = 0; i < count; i += 1) {
        const memberAngle = (i / Math.max(1, count)) * TWO_PI + randRange(-0.45, 0.45);
        const memberSpread = randRange(0.9, 2.8) * upm;
        const x = anchorX + Math.cos(memberAngle) * memberSpread;
        const z = anchorZ + Math.sin(memberAngle) * memberSpread;
        const y = world.sampleGroundWorldY(x, z);
        const yaw = rng() * TWO_PI;
        const speedWorld = species.brain.cruiseSpeedMps * upm * randRange(0.85, 1.12);
        const startGrazing = initialFill && i % 3 === 0;

        agents.push({
          id: nextAgentId++,
          species,
          cohortId,
          state: startGrazing ? 'grazing' : 'roaming',
          x,
          y,
          z,
          vx: startGrazing ? 0 : Math.sin(yaw) * speedWorld,
          vy: 0,
          vz: startGrazing ? 0 : Math.cos(yaw) * speedWorld,
          yaw,
          pitch: 0,
          bank: 0,
          wingPhase: rng() * TWO_PI,
          gaitPhase: rng() * TWO_PI,
          peckProgress: startGrazing ? 0.5 : 0,
          flapEffort: 0,
          perchFold: 1,
          presence: initialFill ? 1 : 0.04,
          perchId: null,
          targetX: nearAnchor.x,
          targetY: y,
          targetZ: nearAnchor.z,
          stateTimerSec: startGrazing
            ? randRange(species.brain.perchDurationSec[0], species.brain.perchDurationSec[1])
            : randRange(3.2, 7.8),
          individualScale: randRange(0.92, 1.1),
        });
      }
      return;
    }

    // Initial population spawns distributed across the site; later replacements enter near the perimeter.
    const anchorAngle = rng() * TWO_PI;
    const anchorDist = initialFill ? Math.sqrt(rng()) * siteR * 0.78 : siteR * randRange(0.88, 1.12);
    const anchorX = world.centerX + Math.cos(anchorAngle) * anchorDist;
    const anchorZ = world.centerZ + Math.sin(anchorAngle) * anchorDist;
    const inwardYaw = Math.atan2(world.centerX - anchorX, world.centerZ - anchorZ) + randRange(-0.45, 0.45);

    // Thermal soarers orbit an invisible thermal column center inside the site.
    const thermalAngle = rng() * TWO_PI;
    const thermalDist = Math.sqrt(rng()) * siteR * 0.55;
    const thermalX = world.centerX + Math.cos(thermalAngle) * thermalDist;
    const thermalZ = world.centerZ + Math.sin(thermalAngle) * thermalDist;

    for (let i = 0; i < count; i += 1) {
      const spreadM = species.brain.kind === 'thermal-soar' ? 14 : 3.4;
      const x = anchorX + randRange(-spreadM, spreadM) * upm;
      const z = anchorZ + randRange(-spreadM, spreadM) * upm;
      const groundY = world.sampleGroundWorldY(x, z);
      const altM = randRange(species.brain.minAltitudeM, species.brain.maxAltitudeM);
      const y = groundY + altM * upm;

      const speedWorld = species.brain.cruiseSpeedMps * upm * randRange(0.9, 1.1);
      const yaw = initialFill ? rng() * TWO_PI : inwardYaw + randRange(-0.18, 0.18);
      const vx = Math.sin(yaw) * speedWorld;
      const vz = Math.cos(yaw) * speedWorld;

      const agent: SimulatedAnimalAgent = {
        id: nextAgentId++,
        species,
        cohortId,
        state: 'flying',
        x,
        y,
        z,
        vx,
        vy: 0,
        vz,
        yaw,
        pitch: 0,
        bank: 0,
        wingPhase: rng() * TWO_PI,
        gaitPhase: 0,
        peckProgress: 0,
        flapEffort: species.brain.kind === 'thermal-soar' ? 0.15 : 0.85,
        perchFold: 0,
        presence: initialFill ? 1 : 0.02,
        perchId: null,
        targetX: species.brain.kind === 'thermal-soar' ? thermalX : world.centerX,
        targetY: y,
        targetZ: species.brain.kind === 'thermal-soar' ? thermalZ : world.centerZ,
        stateTimerSec: randRange(3.5, 11),
        individualScale: randRange(0.9, 1.12),
      };

      // On initial daytime load, let a fraction of perching songbirds start already perched in trees.
      if (
        initialFill &&
        world.perches.length > 0 &&
        species.brain.perchAffinity > 0.45 &&
        rng() < species.brain.perchAffinity * 0.45
      ) {
        const perch = chooseAvailablePerch(x, z, siteR * 1.2);
        if (perch) {
          occupiedPerches.set(perch.id, agent.id);
          const offsetAngle = rng() * TWO_PI;
          const offsetR = rng() * perch.spreadRadius * 0.55;
          agent.perchId = perch.id;
          agent.state = 'perched';
          agent.x = perch.x + Math.cos(offsetAngle) * offsetR;
          agent.y = perch.y;
          agent.z = perch.z + Math.sin(offsetAngle) * offsetR;
          agent.vx = 0;
          agent.vy = 0;
          agent.vz = 0;
          agent.flapEffort = 0;
          agent.perchFold = 1;
          agent.stateTimerSec = randRange(
            species.brain.perchDurationSec[0],
            species.brain.perchDurationSec[1],
          );
        }
      }

      agents.push(agent);
    }
  };

  const checkDisturbanceFlush = (
    agent: SimulatedAnimalAgent,
    disturbances: ReadonlyArray<Vec3Like> | undefined,
    upm: number,
  ): Vec3Like | null => {
    if (!disturbances || disturbances.length === 0) return null;
    const flushR = agent.species.brain.flushRadiusM * upm;
    const flushRSq = flushR * flushR;
    const isTerrestrial = agent.species.brain.domain === 'terrestrial';
    for (let i = 0; i < disturbances.length; i += 1) {
      const d = disturbances[i];
      const dx = agent.x - d.x;
      const dy = agent.y - d.y;
      const dz = agent.z - d.z;
      // Terrestrial animals check true 3D proximity so an overhead camera won't spook ground turkeys;
      // aerial birds weight horizontal proximity slightly stronger so walking under low branches flushes them.
      const distSq = dx * dx + dy * dy * (isTerrestrial ? 1.0 : 0.55) + dz * dz;
      if (distSq < flushRSq) {
        return d;
      }
    }
    return null;
  };

  const triggerFlush = (agent: SimulatedAnimalAgent, threat: Vec3Like, upm: number): void => {
    releasePerch(agent);
    agent.state = 'flushing';
    const isTerrestrial = agent.species.brain.domain === 'terrestrial';
    agent.stateTimerSec = isTerrestrial ? randRange(1.2, 2.0) : randRange(2.0, 3.6);
    let dx = agent.x - threat.x;
    let dz = agent.z - threat.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) {
      const angle = rng() * TWO_PI;
      dx = Math.cos(angle);
      dz = Math.sin(angle);
    } else {
      dx /= len;
      dz /= len;
    }
    const burstSpeed = agent.species.brain.maxSpeedMps * upm;
    if (isTerrestrial) {
      agent.vx = dx * burstSpeed;
      agent.vz = dz * burstSpeed;
      agent.vy = 0;
      agent.yaw = Math.atan2(agent.vx, agent.vz);
      agent.flapEffort = 0.45;
      agent.peckProgress = 0;
      return;
    }
    agent.vx = dx * burstSpeed * 0.88;
    agent.vz = dz * burstSpeed * 0.88;
    agent.vy = burstSpeed * 0.42;
    agent.yaw = Math.atan2(agent.vx, agent.vz);
    agent.flapEffort = 1;
  };

  const step = (input: AnimalFrameInput): ReadonlyArray<SimulatedAnimalAgent> => {
    const dt = clamp(input.dtSeconds, 0, 0.1);
    if (dt <= 0) return agents;

    simClockSec += dt;
    if (input.holidayTheme !== undefined) {
      activeHolidayTheme = input.holidayTheme;
    }
    if (input.nearPositions && input.nearPositions.length > 0) {
      lastNearPositions = input.nearPositions;
    }
    const nearAnchor = resolveNearAnchor(input.nearPositions);

    const upm = Math.max(0.01, world.unitsPerMeter);
    const siteR = Math.max(20 * upm, world.siteRadiusWorld);
    const precip = clamp(input.precipitationIntensity ?? 0, 0, 1);
    const targetPop = desiredPopulation(input.skyPhase, precip);

    // 1. Mark agents whose activity cycle or seasonal theme no longer matches for departure,
    //    or trim excess population when heavy precipitation sets in.
    let activeCount = 0;
    let activeSeasonalCount = 0;
    for (let i = 0; i < agents.length; i += 1) {
      const agent = agents[i];
      const phaseFit = activityFactorForSkyPhase(agent.species.activity, input.skyPhase);
      const themeFit = isSpeciesEligibleForTheme(agent.species, activeHolidayTheme);
      if ((phaseFit <= 0.01 || !themeFit) && agent.state !== 'departing') {
        releasePerch(agent);
        agent.state = 'departing';
        agent.stateTimerSec = randRange(2.2, 4.5);
      }
      if (agent.state !== 'departing') {
        activeCount += 1;
        if (activeHolidayTheme && agent.species.seasonalTheme === activeHolidayTheme) {
          activeSeasonalCount += 1;
        }
      }
    }

    if (activeCount > targetPop) {
      for (let i = agents.length - 1; i >= 0 && activeCount > targetPop; i -= 1) {
        const agent = agents[i];
        if (agent.state !== 'departing') {
          releasePerch(agent);
          agent.state = 'departing';
          agent.stateTimerSec = randRange(2.0, 4.0);
          activeCount -= 1;
        }
      }
    }

    // 2. Spawn cohorts to reach target ecological population (prioritizing active seasonal fauna like turkeys).
    const eligibleSeasonal = activeHolidayTheme
      ? listSpeciesForSkyPhase(input.skyPhase, supportedFamilies, activeHolidayTheme)
          .filter(entry => entry.species.seasonalTheme === activeHolidayTheme)
      : [];

    spawnCooldownSec = Math.max(0, spawnCooldownSec - dt);
    const initialFill = agents.length === 0 && simClockSec <= dt * 2;

    if (eligibleSeasonal.length > 0 && activeSeasonalCount === 0 && targetPop > 0 && (initialFill || spawnCooldownSec <= 0)) {
      const seasonalSpecies = eligibleSeasonal[0].species;
      const neededSlots = seasonalSpecies.brain.flockSizeRange[0];
      if (agents.length + neededSlots > maxAgents) {
        let freed = 0;
        for (let i = agents.length - 1; i >= 0 && agents.length + neededSlots - freed > maxAgents; i -= 1) {
          const candidate = agents[i];
          if (candidate.state !== 'departing' && candidate.species.seasonalTheme !== activeHolidayTheme) {
            releasePerch(candidate);
            candidate.state = 'departing';
            candidate.stateTimerSec = 1.2;
            freed += 1;
          }
        }
      }
      if (agents.length < maxAgents) {
        spawnCohort(input.skyPhase, initialFill, nearAnchor, seasonalSpecies);
        activeCount = agents.filter(a => a.state !== 'departing').length;
        spawnCooldownSec = initialFill ? 0 : randRange(0.45, 1.35);
      }
    }

    if (activeCount < targetPop && spawnCooldownSec <= 0) {
      if (initialFill) {
        let safety = 0;
        while (agents.length < targetPop && safety < 24) {
          spawnCohort(input.skyPhase, true, nearAnchor);
          safety += 1;
        }
      } else {
        spawnCohort(input.skyPhase, false, nearAnchor);
        spawnCooldownSec = randRange(0.45, 1.35);
      }
    }

    // 3. Advance per-agent AI state machine & aerodynamics.
    for (let i = agents.length - 1; i >= 0; i -= 1) {
      const agent = agents[i];
      const brain = agent.species.brain;
      agent.stateTimerSec -= dt;

      // Presence fade-in / fade-out
      if (agent.state === 'departing') {
        agent.presence = Math.max(0, agent.presence - dt * 0.42);
        if (agent.presence <= 0.01) {
          releasePerch(agent);
          agents.splice(i, 1);
          continue;
        }
      } else {
        agent.presence = Math.min(1, agent.presence + dt * 1.4);
      }

      // Surveyor / camera proximity flush check (applies to perched, landing, or low-flying animals)
      if (agent.state !== 'flushing' && agent.state !== 'departing') {
        const threat = checkDisturbanceFlush(agent, input.disturbances, upm);
        if (threat) {
          triggerFlush(agent, threat, upm);
          // Sympathetic cohort flush: nearby flockmates perched (or grazing nearby) also scatter
          const sympathyRadiusSq =
            agent.species.brain.domain === 'terrestrial' ? (5 * upm) * (5 * upm) : (14 * upm) * (14 * upm);
          for (let j = 0; j < agents.length; j += 1) {
            const mate = agents[j];
            if (
              mate.id !== agent.id &&
              mate.cohortId === agent.cohortId &&
              (mate.state === 'perched' ||
                mate.state === 'approaching-perch' ||
                mate.state === 'grazing' ||
                (mate.species.brain.domain === 'terrestrial' && mate.state === 'roaming'))
            ) {
              const mdx = mate.x - agent.x;
              const mdz = mate.z - agent.z;
              if (mdx * mdx + mdz * mdz < sympathyRadiusSq) {
                triggerFlush(mate, threat, upm);
              }
            }
          }
        }
      }

      // ── TERRESTRIAL ROAMING / WADDLING BRAIN (`ground-graze`) ──────────────
      if (brain.domain === 'terrestrial') {
        agent.perchFold = 1;
        const cruiseWorld = brain.cruiseSpeedMps * upm;
        const maxSpeedWorld = brain.maxSpeedMps * upm;

        if (agent.state === 'grazing') {
          const brake = Math.min(1, dt * 8);
          agent.vx += (0 - agent.vx) * brake;
          agent.vy = 0;
          agent.vz += (0 - agent.vz) * brake;
          agent.bank += (0 - agent.bank) * Math.min(1, dt * 8);
          agent.flapEffort += (0 - agent.flapEffort) * Math.min(1, dt * 8);
          // Periodic ground pecks while paused
          agent.peckProgress = 0.5 + 0.5 * Math.sin(simClockSec * 5.2 + agent.id * 1.7);
          if (rng() < dt * 0.65) {
            agent.yaw = wrapAngle(agent.yaw + randRange(-0.5, 0.5));
          }
          // If the user walks far away (> 24m), stop grazing and waddle toward them
          const distToUser = Math.hypot(nearAnchor.x - agent.x, nearAnchor.z - agent.z);
          if (agent.stateTimerSec <= 0 || distToUser > 24 * upm) {
            agent.state = 'roaming';
            agent.stateTimerSec = randRange(3.6, 8.2);
          }
          agent.y = world.sampleGroundWorldY(agent.x, agent.z);
          continue;
        }

        let desiredHeading = agent.yaw;
        let desiredSpeed = cruiseWorld;

        if (agent.state === 'departing') {
          let outX = agent.x - nearAnchor.x;
          let outZ = agent.z - nearAnchor.z;
          const outLen = Math.hypot(outX, outZ);
          if (outLen < 1e-3) {
            outX = Math.sin(agent.yaw);
            outZ = Math.cos(agent.yaw);
          }
          desiredHeading = Math.atan2(outX, outZ);
          desiredSpeed = cruiseWorld * 1.35;
          agent.peckProgress += (0 - agent.peckProgress) * Math.min(1, dt * 10);
          agent.flapEffort += (0 - agent.flapEffort) * Math.min(1, dt * 8);
        } else if (agent.state === 'flushing') {
          desiredHeading = Math.atan2(agent.vx, agent.vz);
          desiredSpeed = maxSpeedWorld;
          agent.peckProgress = 0;
          agent.flapEffort += (0.45 - agent.flapEffort) * Math.min(1, dt * 10);
          agent.wingPhase = (agent.wingPhase + dt * brain.flapHz * 1.35 * TWO_PI) % TWO_PI;
          if (agent.stateTimerSec <= 0) {
            agent.state = 'roaming';
            agent.stateTimerSec = randRange(3.2, 6.8);
          }
        } else {
          // Roaming / waddling around near the user
          agent.peckProgress += (0 - agent.peckProgress) * Math.min(1, dt * 9);
          agent.flapEffort += (0 - agent.flapEffort) * Math.min(1, dt * 8);

          if (agent.stateTimerSec <= 0) {
            if (rng() < 0.38) {
              agent.state = 'grazing';
              agent.stateTimerSec = randRange(brain.perchDurationSec[0], brain.perchDurationSec[1]);
              continue;
            }
            agent.stateTimerSec = randRange(3.5, 8.0);
          }

          // Wander + rafter cohesion/separation + soft "near you" tether
          let steerX = Math.sin(agent.yaw);
          let steerZ = Math.cos(agent.yaw);

          const wanderAngle =
            Math.sin(simClockSec * 0.55 + agent.id * 2.17) * 0.6 +
            Math.cos(simClockSec * 0.31 + agent.id * 3.91) * 0.35;
          const wanderYaw = agent.yaw + wanderAngle;
          steerX += Math.sin(wanderYaw) * 0.45;
          steerZ += Math.cos(wanderYaw) * 0.45;

          const sepR = 1.65 * upm;
          const neighR = 11 * upm;
          const sepRSq = sepR * sepR;
          const neighRSq = neighR * neighR;
          let cohX = 0;
          let cohZ = 0;
          let mates = 0;
          for (let j = 0; j < agents.length; j += 1) {
            const other = agents[j];
            if (
              other.id === agent.id ||
              other.species.brain.domain !== 'terrestrial' ||
              other.state === 'departing'
            ) {
              continue;
            }
            const dx = agent.x - other.x;
            const dz = agent.z - other.z;
            const dSq = dx * dx + dz * dz;
            if (dSq < 1e-6 || dSq > neighRSq) continue;
            if (dSq < sepRSq) {
              const inv = 1 / Math.sqrt(dSq);
              steerX += dx * inv * 1.65;
              steerZ += dz * inv * 1.65;
            }
            if (other.species.id === agent.species.id) {
              cohX += other.x;
              cohZ += other.z;
              mates += 1;
            }
          }
          if (mates > 0) {
            cohX = cohX / mates - agent.x;
            cohZ = cohZ / mates - agent.z;
            const cohLen = Math.hypot(cohX, cohZ);
            if (cohLen > 2.2 * upm) {
              steerX += (cohX / cohLen) * 0.45;
              steerZ += (cohZ / cohLen) * 0.45;
            }
          }

          // Keep turkeys wandering inside a cozy ring around "you" (4.2m .. 16m)
          const toUserX = nearAnchor.x - agent.x;
          const toUserZ = nearAnchor.z - agent.z;
          const distUser = Math.hypot(toUserX, toUserZ);
          const minComfort = 4.2 * upm;
          const maxComfort = 16 * upm;
          if (distUser > maxComfort && distUser > 1e-4) {
            const pull = clamp((distUser - maxComfort) / (10 * upm), 0.25, 2.2);
            steerX += (toUserX / distUser) * pull * 1.35;
            steerZ += (toUserZ / distUser) * pull * 1.35;
            if (distUser > 24 * upm) {
              desiredSpeed = clamp(cruiseWorld * 1.55, cruiseWorld, maxSpeedWorld);
            }
          } else if (distUser < minComfort && distUser > 1e-4) {
            // Waddle tangentially around you rather than stepping right through you
            const nx = -toUserX / distUser;
            const nz = -toUserZ / distUser;
            const side = agent.id % 2 === 0 ? 1 : -1;
            steerX += (nx * 0.75 - nz * side * 0.65) * 1.2;
            steerZ += (nz * 0.75 + nx * side * 0.65) * 1.2;
          }

          desiredHeading = Math.atan2(steerX, steerZ);
        }

        const maxTurn = brain.maxTurnRateRad * dt * (agent.state === 'flushing' ? 1.7 : 1);
        const yawDelta = clamp(wrapAngle(desiredHeading - agent.yaw), -maxTurn, maxTurn);
        agent.yaw = wrapAngle(agent.yaw + yawDelta);

        const speedBlend = Math.min(1, dt * 5.2);
        agent.vx += (Math.sin(agent.yaw) * desiredSpeed - agent.vx) * speedBlend;
        agent.vz += (Math.cos(agent.yaw) * desiredSpeed - agent.vz) * speedBlend;
        agent.vy = 0;

        agent.x += agent.vx * dt;
        agent.z += agent.vz * dt;
        agent.y = world.sampleGroundWorldY(agent.x, agent.z);

        const lookAhead = 0.45 * upm;
        const groundAhead = world.sampleGroundWorldY(
          agent.x + Math.sin(agent.yaw) * lookAhead,
          agent.z + Math.cos(agent.yaw) * lookAhead,
        );
        const slopePitch = clamp(Math.atan2(groundAhead - agent.y, lookAhead), -0.45, 0.45);
        agent.pitch += (slopePitch - agent.pitch) * Math.min(1, dt * 8);

        const horizSpeedMps = Math.hypot(agent.vx, agent.vz) / upm;
        const strideRate = (horizSpeedMps / 0.32) * Math.PI;
        agent.gaitPhase = (agent.gaitPhase + dt * strideRate) % TWO_PI;
        const targetWaddle = Math.sin(agent.gaitPhase) * 0.13 * clamp(horizSpeedMps / 1.2, 0, 1.25);
        agent.bank += (targetWaddle - agent.bank) * Math.min(1, dt * 10);
        continue;
      }

      // ── PERCHED STATE ──────────────────────────────────────────────────────
      if (agent.state === 'perched') {
        agent.vx = 0;
        agent.vy = 0;
        agent.vz = 0;
        agent.pitch += (0 - agent.pitch) * Math.min(1, dt * 6);
        agent.bank += (0 - agent.bank) * Math.min(1, dt * 8);
        agent.flapEffort += (0 - agent.flapEffort) * Math.min(1, dt * 8);
        agent.perchFold += (1 - agent.perchFold) * Math.min(1, dt * 7);
        // Subtle idle head/body look-around twitch
        if (rng() < dt * 0.7) {
          agent.yaw = wrapAngle(agent.yaw + randRange(-0.45, 0.45));
        }
        if (agent.stateTimerSec <= 0) {
          releasePerch(agent);
          agent.state = 'flying';
          agent.stateTimerSec = randRange(5, 13);
          const launchYaw = agent.yaw + randRange(-0.4, 0.4);
          const launchSpeed = brain.cruiseSpeedMps * upm * 0.85;
          agent.vx = Math.sin(launchYaw) * launchSpeed;
          agent.vz = Math.cos(launchYaw) * launchSpeed;
          agent.vy = launchSpeed * 0.32;
          agent.flapEffort = 1;
        }
        continue;
      }

      // Unfold wings whenever airborne
      agent.perchFold += (0 - agent.perchFold) * Math.min(1, dt * 9);

      // Desired velocity components in world space
      let desVx = agent.vx;
      let desVy = agent.vy;
      let desVz = agent.vz;
      const cruiseWorld = brain.cruiseSpeedMps * upm;
      const minSpeedWorld = brain.minSpeedMps * upm;
      const maxSpeedWorld = brain.maxSpeedMps * upm;

      // ── APPROACHING PERCH STATE ────────────────────────────────────────────
      if (agent.state === 'approaching-perch') {
        const dx = agent.targetX - agent.x;
        const dy = agent.targetY - agent.y;
        const dz = agent.targetZ - agent.z;
        const dist = Math.hypot(dx, dy, dz);
        const touchRadius = 0.65 * upm;
        if (dist <= touchRadius || agent.stateTimerSec <= -4) {
          agent.state = 'perched';
          agent.x = agent.targetX;
          agent.y = agent.targetY;
          agent.z = agent.targetZ;
          agent.vx = 0;
          agent.vy = 0;
          agent.vz = 0;
          agent.stateTimerSec = randRange(brain.perchDurationSec[0], brain.perchDurationSec[1]);
          continue;
        }
        const approachSpeed = clamp(dist * 1.55, minSpeedWorld * 0.45, cruiseWorld * 0.95);
        desVx = (dx / dist) * approachSpeed;
        desVy = (dy / dist) * approachSpeed + 0.35 * upm; // slight flare before landing
        desVz = (dz / dist) * approachSpeed;
      } else if (agent.state === 'departing') {
        // Fly outward and slightly upward away from the site center
        let outX = agent.x - world.centerX;
        let outZ = agent.z - world.centerZ;
        const outLen = Math.hypot(outX, outZ) || 1;
        outX /= outLen;
        outZ /= outLen;
        desVx = outX * cruiseWorld * 1.15;
        desVz = outZ * cruiseWorld * 1.15;
        desVy = cruiseWorld * 0.16;
      } else if (agent.state === 'flushing') {
        desVx = agent.vx;
        desVz = agent.vz;
        desVy = Math.max(agent.vy * 0.92, cruiseWorld * 0.18);
        if (agent.stateTimerSec <= 0) {
          agent.state = 'flying';
          agent.stateTimerSec = randRange(4, 10);
        }
      } else {
        // ── STANDARD FLYING BRAINS ───────────────────────────────────────────
        // Periodically consider perching in an available tree or tower
        if (
          agent.stateTimerSec <= 0 &&
          world.perches.length > 0 &&
          brain.perchAffinity > 0 &&
          precip < 0.65 &&
          rng() < brain.perchAffinity
        ) {
          const perch = chooseAvailablePerch(agent.x, agent.z, siteR * 0.85);
          if (perch) {
            occupiedPerches.set(perch.id, agent.id);
            const angle = rng() * TWO_PI;
            const r = rng() * perch.spreadRadius * 0.55;
            agent.perchId = perch.id;
            agent.targetX = perch.x + Math.cos(angle) * r;
            agent.targetY = perch.y;
            agent.targetZ = perch.z + Math.sin(angle) * r;
            agent.state = 'approaching-perch';
            agent.stateTimerSec = 9;
          } else {
            agent.stateTimerSec = randRange(4, 9);
          }
        } else if (agent.stateTimerSec <= 0) {
          agent.stateTimerSec = randRange(4, 10);
        }

        if (brain.kind === 'thermal-soar') {
          // Orbit around thermal column center (`targetX`, `targetZ`) with lazy drift
          const orbitRadius = clamp(siteR * 0.32, 18 * upm, 55 * upm);
          const rx = agent.x - agent.targetX;
          const rz = agent.z - agent.targetZ;
          const rLen = Math.hypot(rx, rz) || 1;
          const nx = rx / rLen;
          const nz = rz / rLen;
          // Clockwise or counter-clockwise tangent by odd/even id
          const dir = agent.id % 2 === 0 ? 1 : -1;
          const tx = -nz * dir;
          const tz = nx * dir;
          const radialCorrection = clamp((orbitRadius - rLen) / orbitRadius, -0.65, 0.65);
          const steerX = tx + nx * radialCorrection * 0.75;
          const steerZ = tz + nz * radialCorrection * 0.75;
          const sLen = Math.hypot(steerX, steerZ) || 1;
          desVx = (steerX / sLen) * cruiseWorld;
          desVz = (steerZ / sLen) * cruiseWorld;

          const groundY = world.sampleGroundWorldY(agent.x, agent.z);
          const bandMid = 0.5 * (brain.minAltitudeM + brain.maxAltitudeM);
          const targetAltWorld =
            groundY +
            (bandMid + Math.sin(simClockSec * 0.22 + agent.id * 1.7) * (brain.maxAltitudeM - bandMid) * 0.65) * upm;
          desVy = clamp((targetAltWorld - agent.y) * 0.35, -cruiseWorld * 0.18, cruiseWorld * 0.22);
        } else if (brain.kind === 'erratic-forage') {
          // Agile insect-hawking arcs (nocturnal bats & crepuscular swallows)
          const phaseA = simClockSec * 1.85 + agent.id * 2.37;
          const phaseB = simClockSec * 2.93 + agent.id * 4.11;
          const dartAngle =
            agent.yaw +
            (Math.sin(phaseA) * 0.75 + Math.cos(phaseB) * 0.55) * dt * brain.maxTurnRateRad;

          // Pull gently back toward site/tree canopy ring so bats hunt over the survey area
          const toCenterX = world.centerX - agent.x;
          const toCenterZ = world.centerZ - agent.z;
          const distFromCenter = Math.hypot(toCenterX, toCenterZ);
          let boundaryPull = 0;
          if (distFromCenter > siteR * 0.72) {
            const homeYaw = Math.atan2(toCenterX, toCenterZ);
            boundaryPull = wrapAngle(homeYaw - dartAngle) * clamp((distFromCenter - siteR * 0.72) / (siteR * 0.4), 0, 1);
          }
          const nextYaw = dartAngle + boundaryPull * dt * 3.5;
          const speedPulse = cruiseWorld * (0.92 + 0.22 * Math.sin(phaseB * 0.8));
          desVx = Math.sin(nextYaw) * speedPulse;
          desVz = Math.cos(nextYaw) * speedPulse;

          const groundY = world.sampleGroundWorldY(agent.x, agent.z);
          const preferredAltM =
            brain.minAltitudeM +
            (0.5 + 0.5 * Math.sin(simClockSec * 1.15 + agent.id * 1.9)) *
              (brain.maxAltitudeM - brain.minAltitudeM);
          const desiredY = groundY + preferredAltM * upm;
          desVy = clamp((desiredY - agent.y) * 1.6, -cruiseWorld * 0.45, cruiseWorld * 0.45);
        } else {
          // `boids-flock`: separation + alignment + cohesion within same-species neighborhood
          const sepRadius = 4.2 * upm;
          const neighRadius = 26 * upm;
          const sepRadiusSq = sepRadius * sepRadius;
          const neighRadiusSq = neighRadius * neighRadius;

          let sepX = 0;
          let sepY = 0;
          let sepZ = 0;
          let alignX = 0;
          let alignY = 0;
          let alignZ = 0;
          let cohX = 0;
          let cohY = 0;
          let cohZ = 0;
          let neighbors = 0;

          for (let j = 0; j < agents.length; j += 1) {
            const other = agents[j];
            if (other.id === agent.id || other.state === 'perched' || other.state === 'departing') continue;
            const dx = agent.x - other.x;
            const dy = agent.y - other.y;
            const dz = agent.z - other.z;
            const dSq = dx * dx + dy * dy + dz * dz;
            if (dSq < 1e-6 || dSq > neighRadiusSq) continue;

            if (dSq < sepRadiusSq) {
              const inv = 1 / Math.sqrt(dSq);
              sepX += dx * inv;
              sepY += dy * inv;
              sepZ += dz * inv;
            }
            if (other.species.id === agent.species.id) {
              alignX += other.vx;
              alignY += other.vy;
              alignZ += other.vz;
              cohX += other.x;
              cohY += other.y;
              cohZ += other.z;
              neighbors += 1;
            }
          }

          let steerX = agent.vx;
          let steerY = agent.vy;
          let steerZ = agent.vz;

          if (neighbors > 0) {
            alignX /= neighbors;
            alignY /= neighbors;
            alignZ /= neighbors;
            cohX = cohX / neighbors - agent.x;
            cohY = cohY / neighbors - agent.y;
            cohZ = cohZ / neighbors - agent.z;

            steerX += (alignX - agent.vx) * 0.55 + cohX * 0.32;
            steerY += (alignY - agent.vy) * 0.35 + cohY * 0.18;
            steerZ += (alignZ - agent.vz) * 0.55 + cohZ * 0.32;
          }

          steerX += sepX * cruiseWorld * 0.95;
          steerY += sepY * cruiseWorld * 0.55;
          steerZ += sepZ * cruiseWorld * 0.95;

          // Gentle wander + soft site containment so flocks stay around the survey
          const wanderPhase = simClockSec * 0.65 + agent.id * 1.31;
          steerX += Math.sin(wanderPhase) * cruiseWorld * 0.18;
          steerZ += Math.cos(wanderPhase * 0.87) * cruiseWorld * 0.18;

          const offsetFromCenterX = agent.x - world.centerX;
          const offsetFromCenterZ = agent.z - world.centerZ;
          const distCenter = Math.hypot(offsetFromCenterX, offsetFromCenterZ);
          if (distCenter > siteR * 0.78) {
            const pull = clamp((distCenter - siteR * 0.78) / (siteR * 0.35), 0, 1.4) * cruiseWorld * 0.95;
            steerX -= (offsetFromCenterX / distCenter) * pull;
            steerZ -= (offsetFromCenterZ / distCenter) * pull;
          }

          const horizLen = Math.hypot(steerX, steerZ) || 1;
          desVx = (steerX / horizLen) * cruiseWorld;
          desVz = (steerZ / horizLen) * cruiseWorld;

          const groundY = world.sampleGroundWorldY(agent.x, agent.z);
          const midAltM =
            brain.minAltitudeM +
            (0.5 + 0.35 * Math.sin(simClockSec * 0.4 + agent.cohortId * 1.9)) *
              (brain.maxAltitudeM - brain.minAltitudeM);
          const targetY = groundY + midAltM * upm;
          desVy = clamp(steerY * 0.3 + (targetY - agent.y) * 0.85, -cruiseWorld * 0.35, cruiseWorld * 0.35);
        }
      }

      // ── TURN-RATE & SPEED CLAMPING + AERODYNAMIC POSE ─────────────────────
      const prevYaw = agent.yaw;
      const targetYaw = Math.atan2(desVx, desVz);
      const maxYawDelta = brain.maxTurnRateRad * dt * (agent.state === 'flushing' ? 1.65 : 1);
      const yawDelta = clamp(wrapAngle(targetYaw - prevYaw), -maxYawDelta, maxYawDelta);
      const nextYaw = wrapAngle(prevYaw + yawDelta);

      const desHorizSpeed = Math.hypot(desVx, desVz);
      const minAllow = agent.state === 'approaching-perch' ? minSpeedWorld * 0.35 : minSpeedWorld;
      const clampedHorizSpeed = clamp(desHorizSpeed, minAllow, maxSpeedWorld);
      const blend = Math.min(1, dt * 4.8);

      agent.vx += (Math.sin(nextYaw) * clampedHorizSpeed - agent.vx) * blend;
      agent.vz += (Math.cos(nextYaw) * clampedHorizSpeed - agent.vz) * blend;
      agent.vy += (desVy - agent.vy) * Math.min(1, dt * 4.2);

      agent.x += agent.vx * dt;
      agent.y += agent.vy * dt;
      agent.z += agent.vz * dt;

      // Hard terrain safety floor: never clip below local TIN ground
      const groundAtNext = world.sampleGroundWorldY(agent.x, agent.z);
      const minClearanceWorld =
        (agent.state === 'approaching-perch' ? 0.35 : Math.min(1.6, brain.minAltitudeM * 0.65)) * upm;
      if (agent.y < groundAtNext + minClearanceWorld) {
        agent.y = groundAtNext + minClearanceWorld;
        if (agent.vy < 0) agent.vy = 0;
      }

      const actualHorizSpeed = Math.hypot(agent.vx, agent.vz);
      agent.yaw = actualHorizSpeed > 1e-3 ? Math.atan2(agent.vx, agent.vz) : nextYaw;
      const targetPitch = clamp(Math.atan2(agent.vy, Math.max(0.1 * upm, actualHorizSpeed)), -0.65, 0.68);
      agent.pitch += (targetPitch - agent.pitch) * Math.min(1, dt * 7);

      // Realistic coordinated turn bank: roll into the turn proportional to yaw rate
      const yawRate = yawDelta / Math.max(1e-4, dt);
      const targetBank = clamp(-yawRate * 0.28, -0.78, 0.78);
      agent.bank += (targetBank - agent.bank) * Math.min(1, dt * 6.5);

      // Wingbeat cadence & intermittent flap-glide cycles
      const climbing = agent.vy > 0.08 * cruiseWorld;
      let targetEffort = 1;
      if (agent.state === 'flushing') {
        targetEffort = 1;
      } else if (brain.glideFraction > 0.05 && !climbing) {
        // Periodic flap-bounding / thermal glide cycle unique per bird
        const cyclePeriod = brain.kind === 'thermal-soar' ? 9.5 : 2.6;
        const cyclePos = ((simClockSec + agent.id * 1.73) % cyclePeriod) / cyclePeriod;
        targetEffort = cyclePos < 1 - brain.glideFraction ? 0.95 : 0.0;
      }
      agent.flapEffort += (targetEffort - agent.flapEffort) * Math.min(1, dt * 7.5);
      const cadenceBoost = agent.state === 'flushing' ? 1.35 : climbing ? 1.15 : 1;
      agent.wingPhase = (agent.wingPhase + dt * brain.flapHz * cadenceBoost * TWO_PI) % TWO_PI;
    }

    return agents;
  };

  return {
    get agents() {
      return agents;
    },
    setWorldContext(nextContext: AnimalWorldContext) {
      world = nextContext;
    },
    setPerches(perches: ReadonlyArray<HabitatPerchNode>) {
      world = { ...world, perches };
      const validIds = new Set(perches.map(p => p.id));
      occupiedPerches.forEach((agentId, perchId) => {
        if (!validIds.has(perchId)) {
          occupiedPerches.delete(perchId);
          const owner = agents.find(a => a.id === agentId);
          if (owner && (owner.state === 'perched' || owner.state === 'approaching-perch')) {
            owner.perchId = null;
            owner.state = 'flying';
            owner.stateTimerSec = 3;
          }
        }
      });
    },
    step,
    clear() {
      agents.length = 0;
      occupiedPerches.clear();
    },
  };
}
