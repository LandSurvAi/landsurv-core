import type { RawObservation, RawUnit } from './types';

export type SurfaceElevationIssueKind = 'zero' | 'high' | 'low';

export interface SurfaceElevationIssue {
  observationId: string;
  sequence: number;
  pointNumber?: string;
  elevation: number;
  deviation: number;
  kind: SurfaceElevationIssueKind;
}

export interface SurfaceElevationReport {
  total: number;
  zeroCount: number;
  highCount: number;
  lowCount: number;
  medianElevation: number | null;
  lowerLimit: number | null;
  upperLimit: number | null;
  issues: SurfaceElevationIssue[];
}

type ElevationObservation = Pick<
  RawObservation,
  'id' | 'sequence' | 'pointNumber' | 'elevation' | 'rawElevation' | 'surfaceOutlier'
>;

const finiteElevation = (value: number | undefined): value is number =>
  value != null && Number.isFinite(value) && value > -9000;

const quantile = (sorted: number[], fraction: number): number => {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * fraction)));
  return sorted[index];
};

const median = (sorted: number[]): number => quantile(sorted, 0.5);

const observedElevation = (observation: ElevationObservation): number | undefined => {
  const value = observation.rawElevation ?? observation.elevation;
  return finiteElevation(value) ? value : undefined;
};

/**
 * Deterministic elevation QA for the review surface. It never edits the raw
 * record. Zero/bozo heights are reported alongside statistical outliers so the
 * upload prompt and the 3D surface cutter use exactly the same set.
 */
export const analyzeSurfaceElevations = (
  observations: ElevationObservation[],
  units: RawUnit,
): SurfaceElevationReport => {
  const observed = observations
    .map(observation => ({ observation, elevation: observedElevation(observation) }))
    .filter((entry): entry is { observation: ElevationObservation; elevation: number } =>
      entry.elevation != null,
    );

  // Parser-flagged bozo heights must not pull the median. Zero-valued shots are
  // also excluded from the centre because a site at elevation 300 should not be
  // dragged toward sea level by a 2D design shot.
  const centreValues = observed
    .filter(entry => !entry.observation.surfaceOutlier)
    .map(entry => entry.elevation)
    .filter(value => Math.abs(value) > 1e-4)
    .sort((a, b) => a - b);

  if (centreValues.length === 0) {
    return {
      total: 0,
      zeroCount: 0,
      highCount: 0,
      lowCount: 0,
      medianElevation: null,
      lowerLimit: null,
      upperLimit: null,
      issues: [],
    };
  }

  const medianElevation = median(centreValues);
  const q1 = quantile(centreValues, 0.25);
  const q3 = quantile(centreValues, 0.75);
  const iqr = Math.max(0, q3 - q1);
  const deviations = centreValues
    .map(value => Math.abs(value - medianElevation))
    .sort((a, b) => a - b);
  const mad = median(deviations);
  const unitMargin = units === 'meter' ? 15 : 50;
  const zeroThreshold = units === 'meter' ? 10 : 35;
  const margin = Math.max(unitMargin, iqr * 3, mad * 1.4826 * 6);
  const lowerLimit = medianElevation - margin;
  const upperLimit = medianElevation + margin;

  const issues: SurfaceElevationIssue[] = [];
  const seen = new Set<string>();
  observed.forEach(({ observation, elevation }) => {
    if (seen.has(observation.id)) return;
    const zero = Math.abs(elevation) <= 1e-4 && Math.abs(medianElevation) > zeroThreshold;
    const flaggedByParser = observation.surfaceOutlier === true;
    const high = !zero && elevation > upperLimit;
    const low = !zero && elevation < lowerLimit;
    if (!zero && !high && !low && !flaggedByParser) return;

    seen.add(observation.id);
    issues.push({
      observationId: observation.id,
      sequence: observation.sequence,
      pointNumber: observation.pointNumber,
      elevation,
      deviation: elevation - medianElevation,
      kind: zero ? 'zero' : elevation < medianElevation ? 'low' : 'high',
    });
  });
  issues.sort((a, b) => a.sequence - b.sequence);

  return {
    total: issues.length,
    zeroCount: issues.filter(issue => issue.kind === 'zero').length,
    highCount: issues.filter(issue => issue.kind === 'high').length,
    lowCount: issues.filter(issue => issue.kind === 'low').length,
    medianElevation,
    lowerLimit,
    upperLimit,
    issues,
  };
};

export interface SurfaceNeighborPoint {
  easting: number;
  northing: number;
  elevation: number;
}

/**
 * Estimates the surface height under an excluded shot from its nearest kept
 * neighbors. The shot keeps its X/Y in the TIN footprint, but its outlier
 * height is replaced so the surface stays continuous under the pole tip.
 */
export const neighborAverageElevation = (
  target: { easting: number; northing: number },
  neighbors: readonly SurfaceNeighborPoint[],
  fallback: number,
  maxNeighbors = 8,
): number => {
  const ranked: Array<{ distanceSq: number; elevation: number }> = [];
  neighbors.forEach(neighbor => {
    if (!Number.isFinite(neighbor.elevation)) return;
    const dE = neighbor.easting - target.easting;
    const dN = neighbor.northing - target.northing;
    const distanceSq = dE * dE + dN * dN;
    if (distanceSq < 1e-8) return;
    ranked.push({ distanceSq, elevation: neighbor.elevation });
  });
  if (ranked.length === 0) return fallback;

  ranked.sort((a, b) => a.distanceSq - b.distanceSq);
  const nearest = ranked.slice(0, Math.max(1, maxNeighbors));
  let weightSum = 0;
  let elevationSum = 0;
  nearest.forEach(entry => {
    const weight = 1 / entry.distanceSq;
    weightSum += weight;
    elevationSum += entry.elevation * weight;
  });
  return weightSum > 0 ? elevationSum / weightSum : fallback;
};

export const surfaceElevationIssueLabel = (
  kind: SurfaceElevationIssueKind,
): string => (
  kind === 'zero' ? 'zero elevation' : kind === 'high' ? 'high outlier' : 'low outlier'
);

export const formatSurfaceElevation = (value: number, units: RawUnit): string =>
  `${value.toFixed(2)} ${units === 'meter' ? 'm' : 'ft'}`;
