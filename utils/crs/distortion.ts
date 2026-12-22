/**
 * Grid-to-ground distortion: combined grid factor.
 *
 * A State Plane coordinate fixes the projection and therefore the grid scale
 * factor k at that point. It does not fix the elevation factor e, because a
 * horizontal coordinate carries no height. The combined factor is
 *
 *   CF = k × e        e = R / (R + h)
 *
 * where R is the Gaussian mean radius of the ellipsoid at the latitude and h is
 * the ellipsoid height. Grid and ground distances then follow:
 *
 *   ground = grid / CF        grid = ground × CF
 *
 * State Plane projections are conformal (Lambert Conformal Conic, Transverse
 * Mercator, Oblique Mercator), so k is direction-independent to first order and
 * a single value is meaningful. The k here comes from the same numeric
 * finite-difference measurement used by Projection Health, against the GRS80
 * ellipsoid used by NAD83 and SPCS2022.
 */
import { scaleFactorAt } from '../projectionHealth.ts';

/** GRS80 — the ellipsoid of NAD83, SPCS83 and SPCS2022. */
const GRS80_A = 6378137;
const GRS80_E2 = 0.006694380022903416;
const DEGREES = Math.PI / 180;

export const US_SURVEY_FOOT_METERS = 1200 / 3937;
export const INTERNATIONAL_FOOT_METERS = 0.3048;

export type HeightUnit = 'ftUS' | 'ift' | 'm';

export interface CombinedGridFactorInput {
  latitude: number;
  longitude: number;
  epsg: number | null | undefined;
  /** Ellipsoid height. Orthometric height is accepted but carries a geoid caveat. */
  ellipsoidHeightMeters: number;
}

export interface CombinedGridFactorResult {
  latitude: number;
  longitude: number;
  ellipsoidHeightMeters: number;
  /** Gaussian mean radius of the ellipsoid at the latitude, in meters. */
  ellipsoidRadiusMeters: number;
  /** k: grid distance ÷ ellipsoid distance from the projection. */
  gridScaleFactor: number;
  /** e = R / (R + h): ellipsoid distance ÷ ground distance. */
  elevationFactor: number;
  /** CF = k × e: grid distance ÷ ground distance. */
  combinedFactor: number;
  /** (CF − 1) × 1e6. Negative means the grid is shorter than the ground. */
  distortionPpm: number;
  /** Multiply a ground distance by this to get the grid distance. */
  gridFromGround: number;
  /** Multiply a grid distance by this to get the ground distance. */
  groundFromGrid: number;
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/**
 * Gaussian mean radius R = √(M·N) at a geodetic latitude. This is the radius
 * used by the standard elevation-factor formula, not the radius of the parallel.
 */
export function ellipsoidRadiusMeters(latitude: number): number | null {
  if (!isFiniteNumber(latitude) || Math.abs(latitude) > 90) return null;
  const sin = Math.sin(latitude * DEGREES);
  const w2 = 1 - GRS80_E2 * sin * sin;
  if (!(w2 > 0)) return null;
  // M = a(1 − e²) / w³, N = a / w, so √(M·N) = a√(1 − e²) / w².
  return (GRS80_A * Math.sqrt(1 - GRS80_E2)) / w2;
}

/** e = R / (R + h). Returns null for heights at or below the ellipsoid center. */
export function elevationFactorAt(
  latitude: number,
  ellipsoidHeightMeters: number,
): number | null {
  if (!isFiniteNumber(ellipsoidHeightMeters)) return null;
  const radius = ellipsoidRadiusMeters(latitude);
  if (radius == null) return null;
  const denominator = radius + ellipsoidHeightMeters;
  if (!(denominator > 0)) return null;
  const factor = radius / denominator;
  return Number.isFinite(factor) ? factor : null;
}

/** Convert a height in project units to meters. */
export function heightToMeters(value: number, unit: HeightUnit): number {
  if (unit === 'm') return value;
  if (unit === 'ift') return value * INTERNATIONAL_FOOT_METERS;
  return value * US_SURVEY_FOOT_METERS;
}

/** Convert meters to a height in project units. */
export function metersToHeight(meters: number, unit: HeightUnit): number {
  if (unit === 'm') return meters;
  if (unit === 'ift') return meters / INTERNATIONAL_FOOT_METERS;
  return meters / US_SURVEY_FOOT_METERS;
}

/**
 * Compute k, e, and CF at a point. Returns null when the CRS is not registered
 * or the projection cannot produce a scale factor; callers should surface that
 * as "needs a projection" rather than inventing a value.
 */
export function combinedGridFactor(
  input: CombinedGridFactorInput,
): CombinedGridFactorResult | null {
  const { latitude, longitude, epsg, ellipsoidHeightMeters } = input;
  if (!isFiniteNumber(latitude) || !isFiniteNumber(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  if (!isFiniteNumber(ellipsoidHeightMeters)) return null;

  const gridScaleFactor = scaleFactorAt(latitude, longitude, epsg);
  if (gridScaleFactor == null) return null;

  const ellipsoidRadius = ellipsoidRadiusMeters(latitude);
  const elevationFactor = elevationFactorAt(latitude, ellipsoidHeightMeters);
  if (ellipsoidRadius == null || elevationFactor == null) return null;

  const combinedFactor = gridScaleFactor * elevationFactor;
  if (!(combinedFactor > 0) || !Number.isFinite(combinedFactor)) return null;

  return {
    latitude,
    longitude,
    ellipsoidHeightMeters,
    ellipsoidRadiusMeters: ellipsoidRadius,
    gridScaleFactor,
    elevationFactor,
    combinedFactor,
    distortionPpm: (combinedFactor - 1) * 1e6,
    gridFromGround: combinedFactor,
    groundFromGrid: 1 / combinedFactor,
  };
}

/** ground = grid ÷ CF */
export function gridDistanceToGround(gridDistance: number, combinedFactor: number): number | null {
  if (!isFiniteNumber(gridDistance) || !isFiniteNumber(combinedFactor) || combinedFactor <= 0) {
    return null;
  }
  return gridDistance / combinedFactor;
}

/** grid = ground × CF */
export function groundDistanceToGrid(groundDistance: number, combinedFactor: number): number | null {
  if (!isFiniteNumber(groundDistance) || !isFiniteNumber(combinedFactor) || combinedFactor <= 0) {
    return null;
  }
  return groundDistance * combinedFactor;
}
