import type { RawObservation, RawSetup, RawUnit } from './types';

export interface StackedShotCluster {
  setupId: string;
  /** Human label such as OP3, without the word "setup". */
  setupLabel: string;
  observationIds: string[];
  sequences: number[];
  pointNumbers: string[];
  firstObservationIndex: number;
  firstSourceRecordIndex: number;
  count: number;
  threshold: number;
  maxSeparation: number;
  unitLabel: 'ft' | 'm';
}

export interface StackedShotReport {
  clusters: StackedShotCluster[];
  totalShots: number;
  threshold: number;
  unitLabel: 'ft' | 'm';
}

export interface StackedShotOptions {
  /** Minimum consecutive shots in a run before it is reported. */
  minShots?: number;
  /** Maximum horizontal distance from the first shot, in project units. */
  radius?: number;
}

export const STACKED_SHOT_MIN_COUNT = 5;
export const STACKED_SHOT_RADIUS_FEET = 0.1;
export const STACKED_SHOT_RADIUS_METERS = 0.03;

const setupLabelFor = (setup: RawSetup | undefined, setupId: string): string => {
  if (!setup) return setupId.replace(/^setup-/, '') || 'unknown';
  return setup.occupyPoint ?? `#${setup.sequence + 1}`;
};

const isGnssObservation = (observation: RawObservation, setup: RawSetup | undefined): boolean =>
  observation.kind === 'gps'
  || setup?.equipment === 'gnss-rover'
  || setup?.equipment === 'gnss-base';

/**
 * Finds runs of consecutive shots from the same setup that stay within a very
 * small horizontal radius of the run's first shot. This is a field-signature
 * check, not a geometry edit: a robot total station locked onto a reflective
 * sign or mirror keeps returning nearly identical coordinates while the
 * operator continues shooting.
 */
export function analyzeStackedShots(
  observations: readonly RawObservation[],
  units: RawUnit,
  setups: readonly RawSetup[] = [],
  options: StackedShotOptions = {},
): StackedShotReport {
  const unitLabel = units === 'meter' ? 'm' : 'ft';
  const threshold = Math.max(
    0.001,
    options.radius ?? (units === 'meter' ? STACKED_SHOT_RADIUS_METERS : STACKED_SHOT_RADIUS_FEET),
  );
  const minShots = Math.max(3, Math.round(options.minShots ?? STACKED_SHOT_MIN_COUNT));
  const setupById = new Map(setups.map(setup => [setup.id, setup]));
  const clusters: StackedShotCluster[] = [];

  interface RunShot {
    observation: RawObservation;
    observationIndex: number;
    easting: number;
    northing: number;
  }

  let run: RunShot[] = [];
  let runSetupId = '';
  let runSetupLabel = '';
  let baseEasting = 0;
  let baseNorthing = 0;
  let maxSeparation = 0;

  const flush = () => {
    if (run.length >= minShots) {
      clusters.push({
        setupId: runSetupId,
        setupLabel: runSetupLabel,
        observationIds: run.map(shot => shot.observation.id),
        sequences: run.map(shot => shot.observation.sequence),
        pointNumbers: run
          .map(shot => shot.observation.pointNumber)
          .filter((pointNumber): pointNumber is string => Boolean(pointNumber)),
        firstObservationIndex: run[0].observationIndex,
        firstSourceRecordIndex: run[0].observation.sourceRecordIndex,
        count: run.length,
        threshold,
        maxSeparation,
        unitLabel,
      });
    }
    run = [];
    maxSeparation = 0;
  };

  observations.forEach((observation, observationIndex) => {
    if (
      observation.easting == null
      || observation.northing == null
      || !Number.isFinite(observation.easting)
      || !Number.isFinite(observation.northing)
    ) {
      flush();
      runSetupId = '';
      return;
    }

    const setup = setupById.get(observation.setupId);
    if (isGnssObservation(observation, setup)) {
      flush();
      runSetupId = '';
      return;
    }

    if (run.length === 0 || observation.setupId !== runSetupId) {
      flush();
      runSetupId = observation.setupId;
      runSetupLabel = setupLabelFor(setup, observation.setupId);
      baseEasting = observation.easting;
      baseNorthing = observation.northing;
      run = [{
        observation,
        observationIndex,
        easting: observation.easting,
        northing: observation.northing,
      }];
      return;
    }

    const separation = Math.hypot(observation.easting - baseEasting, observation.northing - baseNorthing);
    if (separation <= threshold) {
      run.push({
        observation,
        observationIndex,
        easting: observation.easting,
        northing: observation.northing,
      });
      maxSeparation = Math.max(maxSeparation, separation);
      return;
    }

    flush();
    runSetupId = observation.setupId;
    runSetupLabel = setupLabelFor(setup, observation.setupId);
    baseEasting = observation.easting;
    baseNorthing = observation.northing;
    run = [{
      observation,
      observationIndex,
      easting: observation.easting,
      northing: observation.northing,
    }];
  });
  flush();

  const totalShots = clusters.reduce((sum, cluster) => sum + cluster.count, 0);
  return { clusters, totalShots, threshold, unitLabel };
}

const pointRangeLabel = (cluster: StackedShotCluster): string => {
  if (cluster.pointNumbers.length === 0) {
    return `shots ${cluster.sequences[0]}–${cluster.sequences[cluster.sequences.length - 1]}`;
  }
  const first = cluster.pointNumbers[0];
  const last = cluster.pointNumbers[cluster.pointNumbers.length - 1];
  return first === last ? `PN ${first}` : `PN ${first}–${last}`;
};

export const formatStackedShotWarning = (cluster: StackedShotCluster): string =>
  `${cluster.count} consecutive shots from setup ${cluster.setupLabel} are stacked on top of each other ` +
  `(${pointRangeLabel(cluster)}; max spread ${cluster.maxSeparation.toFixed(2)} ${cluster.unitLabel} within a ` +
  `${cluster.threshold.toFixed(2)} ${cluster.unitLabel} radius). This pattern usually means the instrument ` +
  `locked onto a reflective sign or mirror and did not move. Check the instrument setup and re-shoot these ` +
  `points before using them.`;
