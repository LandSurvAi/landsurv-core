/**
 * Client for `/api/context/v1/site` and builder for the embedded
 * `SceneContextDocument`.
 *
 * The proxy is the only network boundary: the browser sends a WGS84 bbox and
 * receives normalized OSM + 3DEP data. Everything here validates the payload
 * before it can reach the scene or the `.lsvz` writer.
 */

import type { RawSurvey } from '../types';
import {
  SCENE_CONTEXT_PROVIDER,
  SCENE_CONTEXT_SCHEMA_VERSION,
  isSceneContextDocument,
  type SceneContextAttribution,
  type SceneContextBuilding,
  type SceneContextDemTile,
  type SceneContextDocument,
  type SceneContextLine,
  type SceneContextPoint,
  type SceneContextPolygon,
  type SceneContextStats,
  type SceneContextWarning,
} from '../../../utils/sceneContext';
import type { ContextSiteLocation } from './site';
import {
  contextCoversSurvey,
  createProjectToWgs84,
  createWgs84Projector,
  projectWgs84BoundsToProject,
  surveyVerticalMetersPerUnit,
} from './site';
import { decodeDemTile, sampleTerrainGrid } from './dem';

export const CONTEXT_SITE_ENDPOINT = '/api/context/v1/site';
export const CONTEXT_OUTER_RADIUS_M = 8_000;

export interface ContextSiteFeatures {
  buildings: SceneContextBuilding[];
  roads: SceneContextLine[];
  water: SceneContextPolygon[];
  barriers: SceneContextLine[];
  landuse: SceneContextPolygon[];
  trees: SceneContextPoint[];
  treeRows: SceneContextLine[];
  rail: SceneContextLine[];
}

export interface ContextSiteResponse {
  schemaVersion: typeof SCENE_CONTEXT_SCHEMA_VERSION;
  provider: typeof SCENE_CONTEXT_PROVIDER;
  providerVersion: string;
  generatedAt: string;
  cached: boolean;
  boundsWgs84: [number, number, number, number];
  attribution: SceneContextAttribution[];
  features: ContextSiteFeatures;
  dem: {
    inner: SceneContextDemTile | null;
    outer: SceneContextDemTile | null;
    datumNote: string;
  };
  stats: SceneContextStats;
  warnings: SceneContextWarning[];
}

export class ContextClientError extends Error {
  code: string;
  status: number | null;

  constructor(message: string, code = 'context-error', status: number | null = null) {
    super(message);
    this.name = 'ContextClientError';
    this.code = code;
    this.status = status;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isBbox = (value: unknown): value is [number, number, number, number] =>
  Array.isArray(value) && value.length === 4 && value.every(isFiniteNumber);

const isCoordinate = (value: unknown): value is [number, number] =>
  Array.isArray(value)
  && value.length === 2
  && isFiniteNumber(value[0])
  && isFiniteNumber(value[1])
  && value[0] >= -180
  && value[0] <= 180
  && value[1] >= -90
  && value[1] <= 90;

const isRing = (value: unknown): boolean =>
  Array.isArray(value) && value.length >= 3 && value.every(isCoordinate);

const isLine = (value: unknown): boolean =>
  Array.isArray(value) && value.length >= 2 && value.every(isCoordinate);

const isDemTile = (value: unknown): value is SceneContextDemTile => {
  if (!isRecord(value)) return false;
  return Number.isInteger(value.width)
    && (value.width as number) > 0
    && Number.isInteger(value.height)
    && (value.height as number) > 0
    && isBbox(value.bboxWgs84)
    && isFiniteNumber(value.minM)
    && isFiniteNumber(value.maxM)
    && typeof value.png16Base64 === 'string'
    && value.png16Base64.length > 0;
};

const FEATURE_CAPS: Record<keyof ContextSiteFeatures, number> = {
  buildings: 20_000,
  roads: 50_000,
  water: 5_000,
  barriers: 50_000,
  landuse: 5_000,
  trees: 12_000,
  treeRows: 2_000,
  rail: 5_000,
};

const FEATURE_KEYS = Object.keys(FEATURE_CAPS) as Array<keyof ContextSiteFeatures>;

function assertFeatureArray(
  label: string,
  value: unknown,
  cap: number,
  predicate: (entry: unknown) => boolean,
): unknown[] {
  if (!Array.isArray(value)) {
    throw new ContextClientError(`Context payload is missing features.${label}.`, 'invalid-payload');
  }
  if (value.length > cap) {
    throw new ContextClientError(`Context features.${label} exceeds its ${cap} feature cap.`, 'invalid-payload');
  }
  if (!value.every(predicate)) {
    throw new ContextClientError(`Context features.${label} contains malformed geometry.`, 'invalid-payload');
  }
  return value;
}

/**
 * Validate and normalize a proxy response. Unknown extra fields are ignored,
 * known geometry is checked before the scene builder sees it.
 */
export function normalizeContextSiteResponse(input: unknown): ContextSiteResponse {
  if (!isRecord(input)) {
    throw new ContextClientError('Context response is not a JSON object.', 'invalid-payload');
  }
  if (input.schemaVersion !== SCENE_CONTEXT_SCHEMA_VERSION) {
    throw new ContextClientError('Context response has an unsupported schema version.', 'unsupported-schema');
  }
  if (input.provider !== SCENE_CONTEXT_PROVIDER) {
    throw new ContextClientError('Context response came from an unexpected provider.', 'invalid-payload');
  }
  if (typeof input.providerVersion !== 'string' || !input.providerVersion) {
    throw new ContextClientError('Context response is missing its provider version.', 'invalid-payload');
  }
  if (typeof input.generatedAt !== 'string' || Number.isNaN(Date.parse(input.generatedAt))) {
    throw new ContextClientError('Context response is missing a valid generated timestamp.', 'invalid-payload');
  }
  if (!isBbox(input.boundsWgs84)) {
    throw new ContextClientError('Context response is missing valid WGS84 bounds.', 'invalid-payload');
  }
  if (!Array.isArray(input.attribution) || input.attribution.length === 0) {
    throw new ContextClientError('Context response is missing attribution.', 'invalid-payload');
  }

  const attribution = input.attribution.map((entry, index) => {
    if (!isRecord(entry)
      || typeof entry.label !== 'string'
      || typeof entry.url !== 'string'
      || typeof entry.license !== 'string') {
      throw new ContextClientError(`Context attribution[${index}] is malformed.`, 'invalid-payload');
    }
    let parsed: URL;
    try {
      parsed = new URL(entry.url);
    } catch {
      throw new ContextClientError(`Context attribution[${index}] has an invalid URL.`, 'invalid-payload');
    }
    if (parsed.protocol !== 'https:') {
      throw new ContextClientError(`Context attribution[${index}] must use https.`, 'invalid-payload');
    }
    return { label: entry.label, url: entry.url, license: entry.license };
  });

  if (!isRecord(input.features)) {
    throw new ContextClientError('Context response is missing features.', 'invalid-payload');
  }

  const rawFeatures = input.features;
  const features = {} as ContextSiteFeatures;

  features.buildings = assertFeatureArray(
    'buildings',
    rawFeatures.buildings,
    FEATURE_CAPS.buildings,
    entry => isRecord(entry)
      && typeof entry.id === 'string'
      && isRing(entry.ring)
      && (entry.holes === undefined || (Array.isArray(entry.holes) && entry.holes.every(isRing)))
      && (entry.heightM === undefined || isFiniteNumber(entry.heightM))
      && (entry.minHeightM === undefined || isFiniteNumber(entry.minHeightM))
      && (entry.levels === undefined || isFiniteNumber(entry.levels))
      && (entry.heightSource === 'tag' || entry.heightSource === 'levels' || entry.heightSource === 'area-estimate')
      && (entry.heightConfidence === 'high' || entry.heightConfidence === 'medium' || entry.heightConfidence === 'low'),
  ) as SceneContextBuilding[];

  features.roads = assertFeatureArray(
    'roads',
    rawFeatures.roads,
    FEATURE_CAPS.roads,
    entry => isRecord(entry) && typeof entry.id === 'string' && isLine(entry.coordinates),
  ) as SceneContextLine[];

  features.water = assertFeatureArray(
    'water',
    rawFeatures.water,
    FEATURE_CAPS.water,
    entry => isRecord(entry) && typeof entry.id === 'string' && isRing(entry.ring),
  ) as SceneContextPolygon[];

  features.barriers = assertFeatureArray(
    'barriers',
    rawFeatures.barriers,
    FEATURE_CAPS.barriers,
    entry => isRecord(entry) && typeof entry.id === 'string' && isLine(entry.coordinates),
  ) as SceneContextLine[];

  features.landuse = assertFeatureArray(
    'landuse',
    rawFeatures.landuse,
    FEATURE_CAPS.landuse,
    entry => isRecord(entry) && typeof entry.id === 'string' && isRing(entry.ring),
  ) as SceneContextPolygon[];

  features.trees = assertFeatureArray(
    'trees',
    rawFeatures.trees,
    FEATURE_CAPS.trees,
    entry => isRecord(entry) && typeof entry.id === 'string' && isCoordinate(entry.position),
  ) as SceneContextPoint[];

  features.treeRows = assertFeatureArray(
    'treeRows',
    rawFeatures.treeRows,
    FEATURE_CAPS.treeRows,
    entry => isRecord(entry) && typeof entry.id === 'string' && isLine(entry.coordinates),
  ) as SceneContextLine[];

  features.rail = assertFeatureArray(
    'rail',
    rawFeatures.rail,
    FEATURE_CAPS.rail,
    entry => isRecord(entry) && typeof entry.id === 'string' && isLine(entry.coordinates),
  ) as SceneContextLine[];

  if (!isRecord(input.dem)
    || (input.dem.inner !== null && !isDemTile(input.dem.inner))
    || (input.dem.outer !== null && !isDemTile(input.dem.outer))) {
    throw new ContextClientError('Context response has malformed DEM tiles.', 'invalid-payload');
  }

  if (!isRecord(input.stats)) {
    throw new ContextClientError('Context response is missing stats.', 'invalid-payload');
  }

  const statsKeys: Array<keyof SceneContextStats> = [
    'buildingCount',
    'roadCount',
    'waterCount',
    'treeCount',
    'estimatedHeightCount',
    'bytes',
  ];
  for (const key of statsKeys) {
    if (!Number.isInteger(input.stats[key]) || (input.stats[key] as number) < 0) {
      throw new ContextClientError(`Context stats.${key} is invalid.`, 'invalid-payload');
    }
  }

  const warnings: SceneContextWarning[] = [];
  if (!Array.isArray(input.warnings)) {
    throw new ContextClientError('Context response is missing warnings.', 'invalid-payload');
  }
  for (const warning of input.warnings) {
    if (!isRecord(warning) || typeof warning.code !== 'string' || typeof warning.message !== 'string') {
      throw new ContextClientError('Context warnings are malformed.', 'invalid-payload');
    }
    warnings.push({ code: warning.code, message: warning.message });
  }

  return {
    schemaVersion: SCENE_CONTEXT_SCHEMA_VERSION,
    provider: SCENE_CONTEXT_PROVIDER,
    providerVersion: input.providerVersion,
    generatedAt: input.generatedAt,
    cached: input.cached === true,
    boundsWgs84: input.boundsWgs84,
    attribution,
    features,
    dem: {
      inner: input.dem.inner as SceneContextDemTile | null,
      outer: input.dem.outer as SceneContextDemTile | null,
      datumNote: typeof input.dem.datumNote === 'string' ? input.dem.datumNote : '',
    },
    stats: {
      buildingCount: input.stats.buildingCount as number,
      roadCount: input.stats.roadCount as number,
      waterCount: input.stats.waterCount as number,
      treeCount: input.stats.treeCount as number,
      estimatedHeightCount: input.stats.estimatedHeightCount as number,
      bytes: input.stats.bytes as number,
    },
    warnings,
  };
}

export interface FetchContextSiteOptions {
  bbox: [number, number, number, number];
  signal?: AbortSignal;
  outerRadiusM?: number;
  fetchImpl?: typeof fetch;
}

export async function fetchContextSite({
  bbox,
  signal,
  outerRadiusM = CONTEXT_OUTER_RADIUS_M,
  fetchImpl = fetch,
}: FetchContextSiteOptions): Promise<ContextSiteResponse> {
  const query = new URLSearchParams({
    bbox: bbox.map(value => value.toFixed(6)).join(','),
    parts: 'all',
    outerRadiusM: String(outerRadiusM),
  });

  let response: Response;
  try {
    response = await fetchImpl(`${CONTEXT_SITE_ENDPOINT}?${query.toString()}`, {
      method: 'GET',
      signal,
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ContextClientError(
      '3D context could not reach the server. Check your connection and try again.',
      'network-error',
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // The error below includes the HTTP status.
  }

  if (!response.ok) {
    const record = isRecord(payload) ? payload : {};
    const message = typeof record.error === 'string'
      ? record.error
      : `3D context request failed (HTTP ${response.status}).`;
    const code = typeof record.code === 'string' ? record.code : 'request-failed';
    throw new ContextClientError(message, code, response.status);
  }

  return normalizeContextSiteResponse(payload);
}

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
};

interface DatumFit {
  offsetM: number;
  warning?: string;
  sampleCount: number;
}

/**
 * Fit 3DEP heights to the survey's local vertical datum. The median difference
 * at surveyed points is robust against a few bad DEM cells or bad elevations.
 */
async function estimateDatumOffset(
  response: ContextSiteResponse,
  survey: RawSurvey,
  projectToWgs84: (easting: number, northing: number) => [number, number] | null,
): Promise<DatumFit> {
  const inner = response.dem.inner;
  if (!inner) {
    return {
      offsetM: 0,
      sampleCount: 0,
      warning: 'No inner 3DEP tile was returned; buildings use the survey datum without a DEM fit.',
    };
  }

  const grid = await decodeDemTile(inner).catch(() => null);
  if (!grid) {
    return {
      offsetM: 0,
      sampleCount: 0,
      warning: 'The inner 3DEP tile could not be decoded; terrain is not shown and heights use the survey datum.',
    };
  }

  const metersPerUnit = surveyVerticalMetersPerUnit(survey.job.units);
  const candidates = survey.observations
    .filter(observation =>
      observation.easting != null
      && observation.northing != null
      && observation.elevation != null
      && !observation.surfaceOutlier)
    .filter((_, index) => index % Math.max(1, Math.floor(survey.observations.length / 400)) === 0);

  const differences: number[] = [];
  for (const observation of candidates) {
    const lonLat = projectToWgs84(observation.easting as number, observation.northing as number);
    if (!lonLat) continue;
    const demMeters = sampleTerrainGrid(grid, lonLat[0], lonLat[1]);
    if (demMeters == null) continue;
    differences.push((observation.elevation as number) * metersPerUnit - demMeters);
  }

  if (differences.length >= 3) {
    const offsetM = median(differences);
    return {
      offsetM,
      sampleCount: differences.length,
      warning: Math.abs(offsetM) > 100
        ? `DEM heights were fitted ${offsetM.toFixed(1)} m from the survey datum. Verify the project datum before relying on terrain elevation.`
        : undefined,
    };
  }

  const surveyElevations = survey.observations
    .filter(observation => observation.elevation != null && !observation.surfaceOutlier)
    .map(observation => (observation.elevation as number) * metersPerUnit);
  if (surveyElevations.length === 0) {
    return { offsetM: 0, sampleCount: differences.length };
  }

  const fallbackOffset = median(surveyElevations) - (grid.minM + grid.maxM) / 2;
  return {
    offsetM: fallbackOffset,
    sampleCount: differences.length,
    warning: 'DEM datum fit used a coarse tile average because fewer than three survey points fell on the tile. Verify terrain elevation before design use.',
  };
}

export interface BuildSceneContextOptions {
  survey: RawSurvey;
  location: ContextSiteLocation;
}

/**
 * Map a proxy response into the embedded context document. Pure reference data:
 * no survey geometry is added, and the document stores its own attribution,
 * CRS and datum fit.
 */
export async function buildSceneContextDocument(
  response: ContextSiteResponse,
  { survey, location }: BuildSceneContextOptions,
): Promise<SceneContextDocument> {
  const projectToWgs84 = createProjectToWgs84(location.crs);
  const forwardProject = createWgs84Projector(location.crs);
  const contextBoundsProject = forwardProject
    ? projectWgs84BoundsToProject(response.boundsWgs84, forwardProject)
    : null;
  const datum = projectToWgs84
    ? await estimateDatumOffset(response, survey, projectToWgs84)
    : {
      offsetM: 0,
      sampleCount: 0,
      warning: 'The project CRS could not invert to WGS84; DEM heights are shown without a datum fit.',
    };

  const warnings: SceneContextWarning[] = [...response.warnings];
  if (location.envelopeClipped) {
    warnings.push({
      code: 'envelope-clipped',
      message: 'The survey footprint is larger than the 1.5 km context envelope; context covers the centre of the site only.',
    });
  }
  if (datum.warning) {
    warnings.push({ code: 'datum-fit', message: datum.warning });
  }
  if (response.cached) {
    warnings.push({
      code: 'cached',
      message: 'Context came from the server cache. Use Refresh to request the latest OSM and 3DEP data.',
    });
  }

  const document: SceneContextDocument = {
    schemaVersion: SCENE_CONTEXT_SCHEMA_VERSION,
    provider: SCENE_CONTEXT_PROVIDER,
    providerVersion: response.providerVersion || '1.0.0',
    fetchedAt: response.generatedAt,
    boundsWgs84: response.boundsWgs84,
    // The context footprint in project units, not the survey footprint. The
    // coverage badge compares these bounds against the current raw file.
    boundsProject: contextBoundsProject ?? location.boundsProject,
    crs: location.crs,
    datumOffsetM: datum.offsetM,
    attribution: response.attribution,
    features: {
      buildings: response.features.buildings,
      roads: response.features.roads,
      water: response.features.water,
      barriers: response.features.barriers,
      landuse: response.features.landuse,
      trees: response.features.trees,
      treeRows: response.features.treeRows,
      rail: response.features.rail,
    },
    dem: {
      inner: response.dem.inner,
      outer: response.dem.outer,
    },
    stats: response.stats,
    warnings,
  };

  if (!isSceneContextDocument(document)) {
    throw new ContextClientError('The context document failed local validation.', 'invalid-document');
  }

  return document;
}

export function documentCoversSurvey(
  document: SceneContextDocument | null,
  survey: RawSurvey | null | undefined,
): boolean {
  return contextCoversSurvey(document?.boundsProject, survey);
}

export function attributionSummary(attribution: SceneContextAttribution[]): string {
  return attribution.map(entry => entry.label).join(' · ');
}
