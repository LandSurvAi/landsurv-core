/**
 * Site envelope for the Raw Replay 3D context.
 *
 * Context is requested from a WGS84 bbox capped at 2.25 km² (1.5 km × 1.5 km).
 * The bbox is derived from the survey: GNSS lat/lon when present, otherwise the
 * project bounds reprojected through the project CRS. The same module exposes
 * the forward/inverse WGS84 helpers the scene uses to place third-party
 * geometry on the existing local origin.
 */

import proj4 from 'proj4';
import type { ProjectionSetting } from '../../../types';
import type { RawSurvey, RawUnit } from '../types';
import type { SceneContextCrs } from '../../../utils/sceneContext';
import { initProjections, projectionProj4Key } from '../../../utils/projections';

export const CONTEXT_MAX_AREA_KM2 = 2.25;
// Stay just inside the proxy's 2.25 km² cap: rounding the bbox to six decimal
// places in the request URL must never push the server-side area check over.
export const CONTEXT_MAX_ENVELOPE_SIDE_M = 1480;
export const CONTEXT_MIN_ENVELOPE_SIDE_M = 320;
export const CONTEXT_ENVELOPE_PADDING_SCALE = 1.35;

export const METERS_PER_DEGREE_LAT = 110_574;

export type ContextLocationSource = 'gnss' | 'projection';

export interface ContextSiteLocation {
  /** Requested envelope: west, south, east, north. */
  bbox: [number, number, number, number];
  source: ContextLocationSource;
  crs: SceneContextCrs;
  /** Survey bounds the context must cover, in project coordinates. */
  boundsProject: { minE: number; maxE: number; minN: number; maxN: number };
  centerWgs84: [number, number];
  /** Survey vertical units per metre (feet projects use 3.28…). */
  verticalMetersPerUnit: number;
  /** Project horizontal units per metre, for road and tree widths. */
  horizontalUnitsPerMeter: number;
  /** True when the survey footprint is larger than the 1.5 km envelope. */
  envelopeClipped: boolean;
}

export interface ContextSiteFailure {
  ok: false;
  code: 'no-projection' | 'no-location' | 'projection-failed';
  message: string;
}

export type ContextSiteResult = ({ ok: true } & ContextSiteLocation) | ContextSiteFailure;

export function surveyUnitMeters(unit: RawUnit): number {
  if (unit === 'meter') return 1;
  if (unit === 'us-survey-feet') return 1200 / 3937;
  return 0.3048;
}

export function surveyVerticalMetersPerUnit(unit: RawUnit): number {
  return surveyUnitMeters(unit);
}

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

export function metersForLongitudeSpan(lonSpan: number, latitude: number): number {
  return Math.abs(lonSpan) * 111_320 * Math.cos(toRadians(latitude));
}

export function metersForLatitudeSpan(latSpan: number): number {
  return Math.abs(latSpan) * METERS_PER_DEGREE_LAT;
}

export function wgs84BboxAreaKm2(bbox: readonly [number, number, number, number]): number {
  const [west, south, east, north] = bbox;
  const widthM = metersForLongitudeSpan(east - west, (south + north) / 2);
  const heightM = metersForLatitudeSpan(north - south);
  return Math.abs((widthM * heightM) / 1_000_000);
}

/**
 * Expand a bbox by 35% (minimum 320 m per side) and clamp it to a 1.5 km
 * square. The returned envelope is always a valid, capped WGS84 extent.
 */
export function fitContextEnvelope(
  bbox: readonly [number, number, number, number],
): { bbox: [number, number, number, number]; clipped: boolean } {
  const [west, south, east, north] = bbox;
  const centerLon = (west + east) / 2;
  const centerLat = (south + north) / 2;

  const naturalWidthM = metersForLongitudeSpan(east - west, centerLat);
  const naturalHeightM = metersForLatitudeSpan(north - south);
  const unpaddedWidthM = Math.max(CONTEXT_MIN_ENVELOPE_SIDE_M, naturalWidthM * CONTEXT_ENVELOPE_PADDING_SCALE);
  const unpaddedHeightM = Math.max(CONTEXT_MIN_ENVELOPE_SIDE_M, naturalHeightM * CONTEXT_ENVELOPE_PADDING_SCALE);
  const scale = Math.min(
    1,
    CONTEXT_MAX_ENVELOPE_SIDE_M / Math.max(unpaddedWidthM, unpaddedHeightM),
  );
  const widthM = unpaddedWidthM * scale;
  const heightM = unpaddedHeightM * scale;

  const halfLat = heightM / 2 / METERS_PER_DEGREE_LAT;
  const halfLon = widthM / 2 / Math.max(1, 111_320 * Math.cos(toRadians(centerLat)));

  const fitted: [number, number, number, number] = [
    centerLon - halfLon,
    centerLat - halfLat,
    centerLon + halfLon,
    centerLat + halfLat,
  ];

  const naturalAreaKm2 = naturalWidthM * naturalHeightM / 1_000_000;
  const fittedWidthM = metersForLongitudeSpan(fitted[2] - fitted[0], centerLat);
  const fittedHeightM = metersForLatitudeSpan(fitted[3] - fitted[1]);

  return {
    bbox: fitted,
    clipped: naturalAreaKm2 > CONTEXT_MAX_AREA_KM2
      || naturalWidthM > fittedWidthM + 0.5
      || naturalHeightM > fittedHeightM + 0.5,
  };
}

const isValidLonLat = (longitude: unknown, latitude: unknown): boolean =>
  typeof longitude === 'number'
  && typeof latitude === 'number'
  && Number.isFinite(longitude)
  && Number.isFinite(latitude)
  && longitude >= -180
  && longitude <= 180
  && latitude >= -90
  && latitude <= 90;

/** All usable GNSS positions, including a georeferenced base station. */
export function surveyGnssCoordinates(survey: RawSurvey): Array<[number, number]> {
  const coordinates: Array<[number, number]> = [];
  for (const observation of survey.observations) {
    const gnss = observation.gnss;
    if (gnss && isValidLonLat(gnss.longitude, gnss.latitude)) {
      coordinates.push([gnss.longitude as number, gnss.latitude as number]);
    }
  }
  if (isValidLonLat(survey.base?.longitude, survey.base?.latitude)) {
    coordinates.push([survey.base?.longitude as number, survey.base?.latitude as number]);
  }
  return coordinates;
}

export function horizontalUnitsPerMeterForEpsg(epsg: number | undefined, latitude = 40): number {
  if (!epsg || epsg === 4326) {
    const metersPerDegree = Math.max(1, 111_320 * Math.cos(toRadians(latitude)));
    return 1 / ((metersPerDegree + METERS_PER_DEGREE_LAT) / 2);
  }
  initProjections();
  try {
    const definition = proj4.defs(projectionProj4Key(epsg)) as { to_meter?: number } | undefined;
    const toMeter = definition?.to_meter;
    if (typeof toMeter === 'number' && Number.isFinite(toMeter) && toMeter > 0) {
      return 1 / toMeter;
    }
  } catch {
    // Fall through to metres; a missing definition fails the forward
    // projection later and the caller shows a load error instead.
  }
  return 1;
}

export function createWgs84Projector(
  crs: Pick<SceneContextCrs, 'epsg'>,
): ((longitude: number, latitude: number) => [number, number] | null) | null {
  const epsg = crs.epsg;
  if (typeof epsg !== 'number' || !Number.isInteger(epsg) || epsg <= 0) return null;
  initProjections();
  const key = projectionProj4Key(epsg);

  return (longitude, latitude) => {
    if (!isValidLonLat(longitude, latitude)) return null;
    if (epsg === 4326) return [longitude, latitude];
    try {
      const projected = proj4('EPSG:4326', key, [longitude, latitude]) as [number, number];
      return projected.every(Number.isFinite) ? projected : null;
    } catch {
      return null;
    }
  };
}

export function createProjectToWgs84(
  crs: Pick<SceneContextCrs, 'epsg'>,
): ((easting: number, northing: number) => [number, number] | null) | null {
  const epsg = crs.epsg;
  if (typeof epsg !== 'number' || !Number.isInteger(epsg) || epsg <= 0) return null;
  initProjections();
  const key = projectionProj4Key(epsg);

  return (easting, northing) => {
    if (!Number.isFinite(easting) || !Number.isFinite(northing)) return null;
    if (epsg === 4326) return [easting, northing];
    try {
      const [longitude, latitude] = proj4(key, 'EPSG:4326', [easting, northing]);
      return isValidLonLat(longitude, latitude) ? [longitude, latitude] : null;
    } catch {
      return null;
    }
  };
}

const NO_PROJECTION: ContextSiteFailure = {
  ok: false,
  code: 'no-projection',
  message: 'Set the project projection before loading 3D context. OSM and 3DEP data are placed through the project CRS.',
};

/**
 * Resolve the site envelope. GNSS coordinates give the best location, but the
 * project CRS is still required to place WGS84 features on the local grid.
 */
export function resolveContextSite(
  survey: RawSurvey | null | undefined,
  projection: ProjectionSetting | null | undefined,
): ContextSiteResult {
  if (!survey) {
    return { ok: false, code: 'no-location', message: 'Load a raw survey before loading 3D context.' };
  }

  const epsg = projection?.epsg;
  if (typeof epsg !== 'number' || !Number.isInteger(epsg) || epsg <= 0) {
    return NO_PROJECTION;
  }

  const bounds = survey.bounds;
  if (!bounds
    || ![bounds.minE, bounds.maxE, bounds.minN, bounds.maxN].every(Number.isFinite)
    || bounds.maxE <= bounds.minE
    || bounds.maxN <= bounds.minN) {
    return {
      ok: false,
      code: 'no-location',
      message: 'This raw file has no usable coordinate bounds. Add local N/E coordinates or a georeferenced GNSS fix.',
    };
  }

  const gnss = surveyGnssCoordinates(survey);
  const source: ContextLocationSource = gnss.length > 0 ? 'gnss' : 'projection';
  let rawBbox: [number, number, number, number] | null = null;

  if (gnss.length > 0) {
    const longitudes = gnss.map(([longitude]) => longitude);
    const latitudes = gnss.map(([, latitude]) => latitude);
    rawBbox = [
      Math.min(...longitudes),
      Math.min(...latitudes),
      Math.max(...longitudes),
      Math.max(...latitudes),
    ];
  }

  if (!rawBbox || metersForLongitudeSpan(rawBbox[2] - rawBbox[0], rawBbox[1]) < 1) {
    if (epsg === 4326) {
      rawBbox = [bounds.minE, bounds.minN, bounds.maxE, bounds.maxN];
    } else {
      rawBbox = projectedBoundsToWgs84(bounds, epsg);
    }
  }

  if (!rawBbox) {
    return {
      ok: false,
      code: 'projection-failed',
      message: 'The project bounds could not be converted to WGS84. Check the selected projection and coordinate values.',
    };
  }

  const fitted = fitContextEnvelope(rawBbox);
  const boundsProject = {
    minE: bounds.minE,
    maxE: bounds.maxE,
    minN: bounds.minN,
    maxN: bounds.maxN,
  };
  const centerLatitude = (fitted.bbox[1] + fitted.bbox[3]) / 2;

  return {
    ok: true,
    bbox: fitted.bbox,
    source,
    crs: { epsg, source: source === 'gnss' ? 'gnss' : 'settings' },
    boundsProject,
    centerWgs84: [
      (fitted.bbox[0] + fitted.bbox[2]) / 2,
      centerLatitude,
    ],
    verticalMetersPerUnit: surveyVerticalMetersPerUnit(survey.job.units),
    horizontalUnitsPerMeter: horizontalUnitsPerMeterForEpsg(epsg, centerLatitude),
    envelopeClipped: fitted.clipped,
  };
}

export function projectWgs84BoundsToProject(
  bbox: readonly [number, number, number, number],
  project: (longitude: number, latitude: number) => [number, number] | null,
): ContextSiteLocation['boundsProject'] | null {
  const corners: Array<[number, number]> = [
    [bbox[0], bbox[1]],
    [bbox[2], bbox[1]],
    [bbox[2], bbox[3]],
    [bbox[0], bbox[3]],
  ];
  const projected = corners.map(([longitude, latitude]) => project(longitude, latitude));
  if (projected.some(point => point == null)) return null;

  const valid = projected as Array<[number, number]>;
  return {
    minE: Math.min(...valid.map(([easting]) => easting)),
    maxE: Math.max(...valid.map(([easting]) => easting)),
    minN: Math.min(...valid.map(([, northing]) => northing)),
    maxN: Math.max(...valid.map(([, northing]) => northing)),
  };
}

function projectedBoundsToWgs84(
  bounds: { minE: number; maxE: number; minN: number; maxN: number },
  epsg: number,
): [number, number, number, number] | null {
  initProjections();
  const key = projectionProj4Key(epsg);
  const corners: Array<[number, number]> = [
    [bounds.minE, bounds.minN],
    [bounds.maxE, bounds.minN],
    [bounds.maxE, bounds.maxN],
    [bounds.minE, bounds.maxN],
  ];

  try {
    const converted = corners.map(([easting, northing]) =>
      proj4(key, 'EPSG:4326', [easting, northing]) as [number, number]);
    if (!converted.every(([longitude, latitude]) => isValidLonLat(longitude, latitude))) {
      return null;
    }
    const longitudes = converted.map(([longitude]) => longitude);
    const latitudes = converted.map(([, latitude]) => latitude);
    return [
      Math.min(...longitudes),
      Math.min(...latitudes),
      Math.max(...longitudes),
      Math.max(...latitudes),
    ];
  } catch {
    return null;
  }
}

/** True when the survey footprint sits inside the context's project bounds. */
export function contextCoversSurvey(
  boundsProject: { minE: number; maxE: number; minN: number; maxN: number } | null | undefined,
  survey: RawSurvey | null | undefined,
): boolean {
  if (!boundsProject || !survey?.bounds) return false;
  const surveyBounds = survey.bounds;
  const marginE = Math.max(1, (boundsProject.maxE - boundsProject.minE) * 0.02);
  const marginN = Math.max(1, (boundsProject.maxN - boundsProject.minN) * 0.02);
  return surveyBounds.minE >= boundsProject.minE - marginE
    && surveyBounds.maxE <= boundsProject.maxE + marginE
    && surveyBounds.minN >= boundsProject.minN - marginN
    && surveyBounds.maxN <= boundsProject.maxN + marginN;
}
