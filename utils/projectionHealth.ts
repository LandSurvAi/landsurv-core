/**
 * Projection health, distortion, and coordinate notation.
 *
 * Picking a CRS is only half the job. This module explains what the registered
 * proj4 definition actually carries — datum realisation, units, transformation
 * provenance, grid requirement — and measures how far the grid scale factor
 * departs from ground distance at the project location. It also produces the
 * statutory three-part notation (system + zone, datum + epoch, units) used by
 * Pennsylvania Act 52 exports.
 *
 * Nothing here approximates silently: a CRS that needs an NTv2 grid without one
 * is reported as GRID_UNAVAILABLE instead of implying Helmert accuracy.
 */
import proj4 from 'proj4';
import type { ProjectionSetting } from '../types.ts';
import type { CrsDefinition } from './crs/types.ts';
import { getCrsDefinition, isNtV2GridLoaded } from './crs/registry.ts';
import {
  authoritativeEpsgForProjection,
  authoritativeSpcs83Epsg,
  projectionProj4Key,
  projectionZones,
} from './projections.ts';

export const US_SURVEY_FOOT_METERS = 1200 / 3937;
export const INTERNATIONAL_FOOT_METERS = 0.3048;

const GRS80_A = 6378137;
const GRS80_E2 = 0.006694380022903416;
const DEGREES = Math.PI / 180;
const DISTORTION_WARN_PPM = 200;

const SPCS83_EPSG = new Set<number>();
Object.values(projectionZones).forEach(zones => {
  zones.forEach(zone => SPCS83_EPSG.add(zone.epsg));
});
const SPCS83_AUTHORITATIVE_EPSG = new Set<number>(Object.values(authoritativeSpcs83Epsg));

const METHOD_LABELS: Record<string, string> = {
  longlat: 'Geographic (lat/lon)',
  lcc: 'Lambert Conformal Conic',
  tmerc: 'Transverse Mercator',
  utm: 'UTM',
  omerc: 'Oblique Mercator',
  merc: 'Mercator',
  aea: 'Albers Equal Area',
  laea: 'Lambert Azimuthal Equal Area',
  stere: 'Stereographic',
  poly: 'Polyconic',
  eqc: 'Equidistant Cylindrical',
  somerc: 'Swiss Oblique Mercator',
  krovak: 'Krovak',
};

export type ProjectionSystem =
  | 'SPCS83'
  | 'SPCS2022'
  | 'Worldwide EPSG'
  | 'Geographic WGS84'
  | 'Web Mercator'
  | 'None';

export type ProjectionCheckStatus = 'ok' | 'warn' | 'error' | 'info';

export interface ProjectionHealthCheck {
  id: string;
  label: string;
  status: ProjectionCheckStatus;
  detail: string;
}

export interface ProjectionDefinitionFacts {
  method: string | null;
  datum: string | null;
  ellipsoid: string | null;
  units: string | null;
  unitsLabel: string;
  unitToMeters: number | null;
  grid: string | null;
  towgs84: string | null;
  epoch: number | null;
}

export interface ProjectionLocation {
  latitude: number;
  longitude: number;
}

export interface ProjectionHealthOptions {
  definition?: CrsDefinition | null;
  location?: ProjectionLocation | null;
  /** Test/UI override when the grid-loaded state is known from elsewhere. */
  gridLoaded?: boolean;
}

export interface ProjectionHealthReport {
  system: ProjectionSystem;
  zone: string | null;
  epsg: number | null;
  datum: string | null;
  datumFamily: string;
  epoch: number | null;
  method: string | null;
  unitsLabel: string | null;
  unitToMeters: number | null;
  transformation: string;
  grid: { required: string; loaded: boolean } | null;
  legacy: boolean;
  provisional: boolean;
  scaleFactor: number | null;
  convergenceDegrees: number | null;
  summary: 'healthy' | 'review' | 'blocked' | 'unavailable';
  checks: ProjectionHealthCheck[];
  notation: string;
}

export interface ProjectedCoordinate {
  easting: number;
  northing: number;
  unitLabel: string;
  eastingMeters: number | null;
  northingMeters: number | null;
}

interface Proj4DefinitionLike {
  projName?: string;
  datumCode?: string;
  ellps?: string;
  units?: string;
  to_meter?: number | string;
  nadgrids?: string;
  towgs84?: number[] | string;
  t_epoch?: number | string;
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function coerceDefinition(raw: unknown): Proj4DefinitionLike | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const parsed: Record<string, string> = {};
    raw.split(/\s+/).forEach(part => {
      if (!part.startsWith('+')) return;
      const body = part.slice(1);
      const equals = body.indexOf('=');
      if (equals === -1) parsed[body] = 'true';
      else parsed[body.slice(0, equals)] = body.slice(equals + 1);
    });
    return parsed as Proj4DefinitionLike;
  }
  if (typeof raw === 'object') return raw as Proj4DefinitionLike;
  return null;
}

function readUnits(units: string | undefined, toMeter: number | string | undefined) {
  const explicit = typeof toMeter === 'number' ? toMeter : Number(toMeter);
  if (units === 'm') return { units: 'm', label: 'Meters', factor: 1 };
  if (units === 'us-ft') {
    return { units: 'us-ft', label: 'U.S. Survey Foot', factor: US_SURVEY_FOOT_METERS };
  }
  if (units === 'ft') {
    return { units: 'ft', label: 'International Foot', factor: INTERNATIONAL_FOOT_METERS };
  }
  if (Number.isFinite(explicit) && explicit > 0) {
    return { units: units ?? 'other', label: `Custom unit (${units ?? 'unknown'})`, factor: explicit };
  }
  return { units: units ?? null, label: units ?? 'Unknown', factor: null };
}

/** Parse the facts the registered proj4 definition actually carries. */
export function parseProjectionDefinition(
  epsg: number | null | undefined,
): ProjectionDefinitionFacts | null {
  if (!epsg) return null;
  let raw: unknown;
  try {
    raw = proj4.defs(projectionProj4Key(epsg));
  } catch {
    return null;
  }
  const def = coerceDefinition(raw);
  if (!def) return null;

  const units = readUnits(def.units, def.to_meter);
  const towgs84 = Array.isArray(def.towgs84)
    ? def.towgs84.join(',')
    : typeof def.towgs84 === 'string'
      ? def.towgs84
      : null;
  const grid = def.nadgrids && !/^@?null$/i.test(def.nadgrids) ? def.nadgrids : null;
  const epochValue = Number(def.t_epoch);

  return {
    method: def.projName ? METHOD_LABELS[def.projName] ?? def.projName : null,
    datum: def.datumCode ? def.datumCode.toUpperCase() : null,
    ellipsoid: def.ellps ?? null,
    units: units.units,
    unitsLabel: units.label,
    unitToMeters: units.factor,
    grid,
    towgs84,
    epoch: Number.isFinite(epochValue) ? epochValue : null,
  };
}

export function datumFamily(
  datum: string | null,
): 'NAD83' | 'NAD83(HARN)' | 'NAD83(2011)' | 'NATRF2022' | 'WGS84' | 'Other' | 'Unknown' {
  const normalized = (datum ?? '').toUpperCase().replace(/[\s_-]/g, '');
  if (!normalized) return 'Unknown';
  if (normalized.includes('NATRF2022')) return 'NATRF2022';
  if (normalized.includes('NAD83') && normalized.includes('2011')) return 'NAD83(2011)';
  if (
    normalized.includes('NAD83') &&
    (normalized.includes('HARN') ||
      normalized.includes('NSRS2007') ||
      normalized.includes('PA11') ||
      normalized.includes('MA11'))
  ) {
    return 'NAD83(HARN)';
  }
  if (normalized.includes('NAD83')) return 'NAD83';
  if (normalized.includes('WGS84')) return 'WGS84';
  return 'Other';
}

function datumLabel(facts: ProjectionDefinitionFacts | null): string | null {
  if (!facts) return null;
  if (facts.datum) return facts.datum;
  if (facts.ellipsoid === 'GRS80') return 'NAD83 (GRS80)';
  if (facts.ellipsoid === 'WGS84') return 'WGS84';
  return facts.ellipsoid ? `${facts.ellipsoid} ellipsoid` : null;
}

function systemFor(epsg: number | null): ProjectionSystem {
  if (!epsg) return 'None';
  if (SPCS83_EPSG.has(epsg) || SPCS83_AUTHORITATIVE_EPSG.has(epsg)) return 'SPCS83';
  if (epsg === 4326) return 'Geographic WGS84';
  if (epsg === 3857) return 'Web Mercator';
  return 'Worldwide EPSG';
}

/**
 * Human label for a stored zone id. Internal SPCS83 ids are not EPSG codes, so
 * they are never presented as one; verified ids also show the authoritative
 * EPSG code.
 */
export function projectionCodeLabel(epsg: number | null | undefined): string {
  if (!epsg) return 'none';
  const authoritative = authoritativeSpcs83Epsg[epsg];
  if (authoritative) return `zone ${epsg} → EPSG:${authoritative}`;
  if (SPCS83_EPSG.has(epsg)) return `zone ${epsg}`;
  return `EPSG:${epsg}`;
}

function describeTransformation(
  facts: ProjectionDefinitionFacts,
  gridLoaded: boolean,
): string {
  if (facts.grid) {
    return gridLoaded
      ? `NTv2 grid shift (${facts.grid})`
      : `Grid shift required (${facts.grid}) — not loaded`;
  }
  const family = datumFamily(facts.datum);
  if (family === 'NAD83' || family === 'NAD83(HARN)' || family === 'NAD83(2011)') {
    return 'Null datum shift (NAD83 ≈ WGS84 at proj4 precision)';
  }
  if (facts.towgs84) {
    const values = facts.towgs84.split(',').map(Number);
    if (values.length && values.every(value => value === 0)) {
      return 'Null datum shift (identical ellipsoid parameters)';
    }
    return `Helmert 7-parameter approximation (${facts.towgs84})`;
  }
  return 'Projection only — no datum shift in the definition';
}

function forward(latitude: number, longitude: number, epsg: number): [number, number] | null {
  try {
    const result = proj4('EPSG:4326', projectionProj4Key(epsg), [longitude, latitude]);
    if (!result || !isFiniteNumber(result[0]) || !isFiniteNumber(result[1])) return null;
    return [result[0], result[1]];
  } catch {
    return null;
  }
}

function parallelArcMeters(latitude: number, deltaLongitudeDegrees: number): number {
  const sin = Math.sin(latitude * DEGREES);
  const radius = (GRS80_A * Math.cos(latitude * DEGREES)) / Math.sqrt(1 - GRS80_E2 * sin * sin);
  return Math.abs(radius * deltaLongitudeDegrees * DEGREES);
}

/**
 * Grid scale factor at a WGS84 point: grid distance divided by ellipsoidal
 * distance along the parallel. 1.0 means grid equals ground.
 */
export function scaleFactorAt(
  latitude: number,
  longitude: number,
  epsg: number | null | undefined,
): number | null {
  if (!epsg || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const facts = parseProjectionDefinition(epsg);
  if (!facts || facts.unitToMeters == null) return null;
  if (facts.method === 'Geographic (lat/lon)') return 1;

  const deltaLongitude = 0.001;
  const start = forward(latitude, longitude, epsg);
  const east = forward(latitude, longitude + deltaLongitude, epsg);
  if (!start || !east) return null;

  const gridDistance =
    Math.hypot(east[0] - start[0], east[1] - start[1]) * facts.unitToMeters;
  const groundDistance = parallelArcMeters(latitude, deltaLongitude);
  if (!(groundDistance > 0)) return null;
  const factor = gridDistance / groundDistance;
  return Number.isFinite(factor) ? factor : null;
}

/**
 * Grid convergence: the angle of grid north relative to true north at a point.
 * Positive means grid north lies east of true north.
 */
export function convergenceAt(
  latitude: number,
  longitude: number,
  epsg: number | null | undefined,
): number | null {
  if (!epsg || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const facts = parseProjectionDefinition(epsg);
  if (!facts || facts.unitToMeters == null) return null;
  if (facts.method === 'Geographic (lat/lon)') return 0;

  const deltaLatitude = 0.001;
  const start = forward(latitude, longitude, epsg);
  const north = forward(latitude + deltaLatitude, longitude, epsg);
  if (!start || !north) return null;

  const deltaEasting = (north[0] - start[0]) * facts.unitToMeters;
  const deltaNorthing = (north[1] - start[1]) * facts.unitToMeters;
  if (deltaEasting === 0 && deltaNorthing === 0) return null;
  return Math.atan2(deltaEasting, deltaNorthing) / DEGREES;
}

/** WGS84 latitude/longitude → active projected CRS. */
export function projectWgs84(
  latitude: number,
  longitude: number,
  epsg: number | null | undefined,
): ProjectedCoordinate | null {
  if (!epsg || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const facts = parseProjectionDefinition(epsg);
  const projected = forward(latitude, longitude, epsg);
  if (!facts || !projected) return null;
  return {
    easting: projected[0],
    northing: projected[1],
    unitLabel: facts.unitsLabel,
    eastingMeters: facts.unitToMeters != null ? projected[0] * facts.unitToMeters : null,
    northingMeters: facts.unitToMeters != null ? projected[1] * facts.unitToMeters : null,
  };
}

/** Active projected CRS easting/northing → WGS84 latitude/longitude. */
export function unprojectToWgs84(
  easting: number,
  northing: number,
  epsg: number | null | undefined,
): { latitude: number; longitude: number } | null {
  if (!epsg || !Number.isFinite(easting) || !Number.isFinite(northing)) return null;
  try {
    const result = proj4(projectionProj4Key(epsg), 'EPSG:4326', [easting, northing]);
    if (!result || !isFiniteNumber(result[0]) || !isFiniteNumber(result[1])) return null;
    return { longitude: result[0], latitude: result[1] };
  } catch {
    return null;
  }
}

/** Statutory three-part notation: system + zone, datum + epoch, units. */
export function formatProjectionNotation(
  projection: ProjectionSetting | null | undefined,
  report?: ProjectionHealthReport,
): string {
  if (!projection?.epsg) return 'No coordinate system selected.';
  const health = report ?? buildProjectionHealth(projection);
  const state = projection.state?.trim() || 'Unspecified';
  const zone = projection.zoneName?.trim() || 'zone';
  const datum = health.datum ?? 'datum unknown';
  const epoch = health.epoch != null ? health.epoch.toFixed(2) : 'not applicable';
  const units = health.unitsLabel ?? 'units unknown';
  const authoritative = authoritativeSpcs83Epsg[projection.epsg];
  const internal = SPCS83_EPSG.has(projection.epsg);
  const code = authoritative
    ? ` (EPSG:${authoritative})`
    : internal
      ? ''
      : ` (EPSG:${projection.epsg})`;
  return `${state} ${health.system} ${zone}${code}; ${datum}; epoch ${epoch}; ${units}`;
}

export function buildProjectionHealth(
  projection: ProjectionSetting | null | undefined,
  options: ProjectionHealthOptions = {},
): ProjectionHealthReport {
  const epsg = projection?.epsg ?? null;
  const facts = parseProjectionDefinition(epsg);
  const authoritativeEpsg = authoritativeEpsgForProjection(epsg);
  const definition = options.definition ?? (authoritativeEpsg != null ? getCrsDefinition(authoritativeEpsg) : null);
  const datum = datumLabel(facts);
  const family = datumFamily(datum);
  const epoch = projection?.epoch ?? facts?.epoch ?? definition?.epoch ?? null;
  const system = systemFor(epsg);
  const legacy =
    epsg != null && (SPCS83_EPSG.has(epsg) || SPCS83_AUTHORITATIVE_EPSG.has(epsg));
  const requiredGrid = definition?.gridShift ?? facts?.grid ?? null;
  const gridLoaded = requiredGrid
    ? options.gridLoaded ?? (facts?.grid != null || isNtV2GridLoaded(requiredGrid))
    : false;
  const transformation = facts
    ? describeTransformation(facts, gridLoaded)
    : 'No registered definition';

  const scaleFactor =
    epsg && options.location
      ? scaleFactorAt(options.location.latitude, options.location.longitude, epsg)
      : null;
  const convergenceDegrees =
    epsg && options.location
      ? convergenceAt(options.location.latitude, options.location.longitude, epsg)
      : null;

  const checks: ProjectionHealthCheck[] = [];

  if (!epsg) {
    checks.push({
      id: 'crs',
      label: 'Coordinate system',
      status: 'error',
      detail: 'No coordinate system is bound to this project. Pick a State Plane zone or an EPSG code.',
    });
  } else if (!facts) {
    checks.push({
      id: 'definition',
      label: 'Definition',
      status: 'warn',
      detail: `EPSG:${epsg} is not registered in proj4 yet. The definition loads on demand; reprojection fails until it arrives.`,
    });
  } else {
    checks.push({
      id: 'crs',
      label: 'Coordinate system',
      status: 'ok',
      detail: `${system} · ${projection?.zoneName ?? 'zone'} (${projectionCodeLabel(epsg)})`,
    });
  }

  if (legacy) {
    checks.push({
      id: 'spcs83',
      label: 'Previous State Plane generation',
      status: 'info',
      detail:
        'SPCS83 zones remain supported and are labeled the previous version. SPCS2022 becomes current with the 2027 NSRS release; Pennsylvania Act 52 already requires International Feet for the current system.',
    });
  }

  if (facts) {
    if (facts.units === 'us-ft') {
      checks.push({
        id: 'units',
        label: 'Units',
        status: 'warn',
        detail: `U.S. Survey Foot (1 ftUS = ${US_SURVEY_FOOT_METERS.toFixed(10)} m). SPCS2022 uses International Feet (0.3048 m); the 2 ppm difference is about 0.01 ft per mile.`,
      });
    } else if (facts.units === 'ft') {
      checks.push({
        id: 'units',
        label: 'Units',
        status: 'ok',
        detail: 'International Foot — the foot unit used by SPCS2022.',
      });
    } else if (facts.units === 'm') {
      checks.push({
        id: 'units',
        label: 'Units',
        status: 'ok',
        detail: 'Meters — the native unit of SPCS2022 zone definitions.',
      });
    } else {
      checks.push({
        id: 'units',
        label: 'Units',
        status: 'info',
        detail: `Definition reports ${facts.unitsLabel}.`,
      });
    }

    if (family === 'NAD83' || family === 'NAD83(HARN)' || family === 'NAD83(2011)') {
      checks.push({
        id: 'datum',
        label: 'Datum',
        status: 'info',
        detail: `${datum} is a legacy NSRS realization. NATRF2022 replaces it in 2027; this CRS does not carry epoch-aware transformation.`,
      });
    } else if (family === 'NATRF2022') {
      checks.push({
        id: 'datum',
        label: 'Datum',
        status: epoch != null ? 'ok' : 'warn',
        detail:
          epoch != null
            ? `NATRF2022 with coordinate epoch ${epoch.toFixed(2)}.`
            : 'NATRF2022 is epoch-aware. Set the coordinate epoch before transforming.',
      });
    } else if (family === 'WGS84') {
      checks.push({
        id: 'datum',
        label: 'Datum',
        status: 'ok',
        detail: 'WGS84 geographic frame.',
      });
    }
  }

  if (requiredGrid) {
    checks.push({
      id: 'grid',
      label: 'Transformation grid',
      status: gridLoaded ? 'ok' : 'error',
      detail: gridLoaded
        ? `${requiredGrid} is loaded; the grid shift can run.`
        : `GRID_UNAVAILABLE — ${requiredGrid} is required for this CRS and is not loaded. The app will not silently substitute a Helmert approximation; load the .gsb file or choose a different CRS.`,
    });
  } else if (facts) {
    checks.push({
      id: 'grid',
      label: 'Transformation grid',
      status: 'ok',
      detail: 'No NTv2 grid is required by this definition.',
    });
  }

  if (scaleFactor == null) {
    checks.push({
      id: 'distortion',
      label: 'Grid distortion',
      status: 'info',
      detail: 'Add a GPS fix or project boundary to compute the scale factor at the project location.',
    });
  } else {
    const ppm = Math.abs(scaleFactor - 1) * 1e6;
    checks.push({
      id: 'distortion',
      label: 'Grid distortion',
      status: ppm > DISTORTION_WARN_PPM ? 'warn' : 'ok',
      detail: `Scale factor ${scaleFactor.toFixed(6)} (${ppm.toFixed(0)} ppm) at the project location${
        convergenceDegrees != null
          ? `; grid north is ${convergenceDegrees.toFixed(3)}° from true north`
          : ''
      }.`,
    });
  }

  const summary = !epsg
    ? 'unavailable'
    : checks.some(check => check.status === 'error')
      ? 'blocked'
      : checks.some(check => check.status === 'warn')
        ? 'review'
        : 'healthy';

  const report: ProjectionHealthReport = {
    system,
    zone: projection?.zoneName ?? null,
    epsg,
    datum,
    datumFamily: family,
    epoch,
    method: facts?.method ?? null,
    unitsLabel: facts?.unitsLabel ?? null,
    unitToMeters: facts?.unitToMeters ?? null,
    transformation,
    grid: requiredGrid ? { required: requiredGrid, loaded: gridLoaded } : null,
    legacy,
    provisional: false,
    scaleFactor,
    convergenceDegrees,
    summary,
    checks,
    notation: '',
  };
  report.notation = formatProjectionNotation(projection, report);
  return report;
}
