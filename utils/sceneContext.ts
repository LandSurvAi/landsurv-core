/**
 * Embedded 3D reference context (`scene-context.json`) for Raw Replay.
 *
 * The full document never lives in `manifest.json`: `createSessionZip` writes
 * it as a sibling entry and puts a small `SceneContextRef` (path, size,
 * checksum) in the manifest clone. Loading resolves the ref, verifies the
 * checksum, and only then hands geometry to the scene.
 *
 * Context is third-party reference data (OpenStreetMap + USGS 3DEP), not
 * survey truth. It is excluded from area/volume/QA and default exports.
 */

export const SCENE_CONTEXT_PATH = 'scene-context.json' as const;
export const SCENE_CONTEXT_SCHEMA_VERSION = 1 as const;
export const SCENE_CONTEXT_PROVIDER = 'osm-3dep' as const;
export const SCENE_CONTEXT_MAX_BYTES = 6 * 1024 * 1024;
export const SCENE_CONTEXT_WARN_BYTES = 4 * 1024 * 1024;

export type SceneContextAttribution = {
  label: string;
  url: string;
  license: string;
};

export type SceneContextBuilding = {
  id: string;
  ring: Array<[number, number]>;
  holes?: Array<Array<[number, number]>>;
  heightM?: number;
  minHeightM?: number;
  levels?: number;
  heightSource: 'tag' | 'levels' | 'area-estimate';
  heightConfidence: 'high' | 'medium' | 'low';
  roofShape?: 'flat' | 'gabled' | 'hipped' | 'skillion' | 'pyramidal' | 'dome' | 'round';
  roofHeightM?: number;
  roofAngleDeg?: number;
  colour?: string;
  roofColour?: string;
  material?: string;
  name?: string;
  tags?: Record<string, string>;
};

export type SceneContextLine = {
  id: string;
  coordinates: Array<[number, number]>;
  kind?: string;
  tags?: Record<string, string>;
};

export type SceneContextPolygon = {
  id: string;
  ring: Array<[number, number]>;
  holes?: Array<Array<[number, number]>>;
  kind?: string;
  tags?: Record<string, string>;
};

export type SceneContextPoint = {
  id: string;
  position: [number, number];
  kind?: string;
  tags?: Record<string, string>;
};

export type SceneContextDemTile = {
  width: number;
  height: number;
  bboxWgs84: [number, number, number, number];
  minM: number;
  maxM: number;
  png16Base64: string;
  noDataCount: number;
};

export type SceneContextCrs = {
  epsg?: number;
  proj4?: string;
  source: 'settings' | 'gnss' | 'manual';
};

export type SceneContextStats = {
  buildingCount: number;
  roadCount: number;
  waterCount: number;
  treeCount: number;
  estimatedHeightCount: number;
  bytes: number;
};

export type SceneContextWarning = {
  code: string;
  message: string;
};

export interface SceneContextDocument {
  schemaVersion: typeof SCENE_CONTEXT_SCHEMA_VERSION;
  provider: typeof SCENE_CONTEXT_PROVIDER;
  providerVersion: string;
  fetchedAt: string;
  boundsWgs84: [number, number, number, number];
  boundsProject: { minE: number; maxE: number; minN: number; maxN: number };
  crs: SceneContextCrs;
  datumOffsetM: number;
  attribution: SceneContextAttribution[];
  features: {
    buildings: SceneContextBuilding[];
    roads: SceneContextLine[];
    water: SceneContextPolygon[];
    barriers: SceneContextLine[];
    landuse: SceneContextPolygon[];
    trees: SceneContextPoint[];
    treeRows: SceneContextLine[];
    rail: SceneContextLine[];
  };
  dem: {
    inner: SceneContextDemTile | null;
    outer: SceneContextDemTile | null;
  };
  stats: SceneContextStats;
  warnings: SceneContextWarning[];
}

/** Manifest pointer written in place of the full document on disk. */
export interface SceneContextRef {
  schemaVersion: typeof SCENE_CONTEXT_SCHEMA_VERSION;
  path: typeof SCENE_CONTEXT_PATH;
  provider: typeof SCENE_CONTEXT_PROVIDER;
  fetchedAt: string;
  bytes: number;
  checksum: string;
  boundsWgs84: [number, number, number, number];
  crsHash: string;
}

export type SceneContextValue = SceneContextDocument | SceneContextRef | null;

/** Persisted Raw Replay display/quality state. */
export interface RawReplaySceneEnvironmentSnapshot {
  qualityPreset: 'performance' | 'balanced' | 'high' | 'ultra';
  contextLayers: {
    buildings: boolean;
    roads: boolean;
    water: boolean;
    barriers: boolean;
    trees: boolean;
    terrain: boolean;
  };
  audio: {
    enabled: boolean;
    master: number;
    ambience: number;
    wildlife: number;
  };
}

export const DEFAULT_SCENE_ENVIRONMENT: RawReplaySceneEnvironmentSnapshot = {
  qualityPreset: 'balanced',
  contextLayers: {
    buildings: true,
    roads: true,
    water: true,
    barriers: true,
    trees: true,
    terrain: true,
  },
  audio: {
    enabled: false,
    master: 0.35,
    ambience: 0.55,
    wildlife: 0.45,
  },
};

const FEATURE_KEYS = [
  'buildings',
  'roads',
  'water',
  'barriers',
  'landuse',
  'trees',
  'treeRows',
  'rail',
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isBbox = (value: unknown): value is [number, number, number, number] =>
  Array.isArray(value)
  && value.length === 4
  && value.every(isFiniteNumber);

const isCrs = (value: unknown): value is SceneContextCrs => {
  if (!isRecord(value)) return false;
  if (value.source !== 'settings' && value.source !== 'gnss' && value.source !== 'manual') return false;
  if (value.epsg !== undefined && (!Number.isInteger(value.epsg) || (value.epsg as number) <= 0)) return false;
  if (value.proj4 !== undefined && typeof value.proj4 !== 'string') return false;
  return (value.epsg !== undefined) || (value.proj4 !== undefined);
};

const isStats = (value: unknown): value is SceneContextStats => {
  if (!isRecord(value)) return false;
  return ['buildingCount', 'roadCount', 'waterCount', 'treeCount', 'estimatedHeightCount', 'bytes']
    .every(key => Number.isInteger(value[key]) && (value[key] as number) >= 0);
};

const isDemTile = (value: unknown): value is SceneContextDemTile => {
  if (!isRecord(value)) return false;
  return Number.isInteger(value.width)
    && Number.isInteger(value.height)
    && (value.width as number) > 0
    && (value.height as number) > 0
    && isBbox(value.bboxWgs84)
    && isFiniteNumber(value.minM)
    && isFiniteNumber(value.maxM)
    && typeof value.png16Base64 === 'string'
    && value.png16Base64.length > 0
    && Number.isInteger(value.noDataCount);
};

export function isSceneContextDocument(value: unknown): value is SceneContextDocument {
  if (!isRecord(value)) return false;
  if (value.schemaVersion !== SCENE_CONTEXT_SCHEMA_VERSION) return false;
  if (value.provider !== SCENE_CONTEXT_PROVIDER) return false;
  if (typeof value.providerVersion !== 'string' || value.providerVersion.length === 0) return false;
  if (typeof value.fetchedAt !== 'string' || Number.isNaN(Date.parse(value.fetchedAt))) return false;
  if (!isBbox(value.boundsWgs84)) return false;

  const project = value.boundsProject;
  if (!isRecord(project)
    || !isFiniteNumber(project.minE)
    || !isFiniteNumber(project.maxE)
    || !isFiniteNumber(project.minN)
    || !isFiniteNumber(project.maxN)) return false;

  if (!isCrs(value.crs)) return false;
  if (!isFiniteNumber(value.datumOffsetM)) return false;

  if (!Array.isArray(value.attribution) || value.attribution.length === 0) return false;
  if (!value.attribution.every(entry => isRecord(entry)
    && typeof entry.label === 'string'
    && typeof entry.url === 'string'
    && typeof entry.license === 'string')) return false;

  if (!isRecord(value.features)) return false;
  for (const key of FEATURE_KEYS) {
    if (!Array.isArray((value.features as Record<string, unknown>)[key])) return false;
  }

  if (!isRecord(value.dem)) return false;
  if (value.dem.inner !== null && !isDemTile(value.dem.inner)) return false;
  if (value.dem.outer !== null && !isDemTile(value.dem.outer)) return false;

  if (!isStats(value.stats)) return false;
  if (!Array.isArray(value.warnings)) return false;
  return value.warnings.every(warning => isRecord(warning)
    && typeof warning.code === 'string'
    && typeof warning.message === 'string');
}

export function isSceneContextRef(value: unknown): value is SceneContextRef {
  if (!isRecord(value)) return false;
  if (value.schemaVersion !== SCENE_CONTEXT_SCHEMA_VERSION) return false;
  if (value.path !== SCENE_CONTEXT_PATH) return false;
  if (value.provider !== SCENE_CONTEXT_PROVIDER) return false;
  if (typeof value.fetchedAt !== 'string' || Number.isNaN(Date.parse(value.fetchedAt))) return false;
  if (!Number.isInteger(value.bytes) || (value.bytes as number) <= 0) return false;
  if (typeof value.checksum !== 'string' || !value.checksum.startsWith('sha256:')) return false;
  if (!isBbox(value.boundsWgs84)) return false;
  return typeof value.crsHash === 'string' && value.crsHash.length > 0;
}

/** Preserve a valid document or ref; anything else becomes `null`. */
export function normalizeSceneContext(value: unknown): SceneContextValue {
  if (isSceneContextDocument(value)) return value;
  if (isSceneContextRef(value)) return value;
  return null;
}

/** FNV-1a 64-bit hex; deterministic and available in every test environment. */
export function fnv1a64Hex(text: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= BigInt(text.charCodeAt(index));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

export function sceneContextCrsHash(crs: SceneContextCrs): string {
  return fnv1a64Hex(`epsg:${crs.epsg ?? ''}|proj4:${crs.proj4 ?? ''}`);
}

/** SHA-256 when Web Crypto is available, FNV-1a 64-bit fallback otherwise. */
export async function sceneContextChecksum(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    try {
      const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));
      const hex = Array.from(new Uint8Array(digest))
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('');
      return `sha256:${hex}`;
    } catch {
      // Fall through to the deterministic fallback.
    }
  }
  return `sha256:${fnv1a64Hex(text)}`;
}

export function sceneContextByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export interface SceneContextPrepareResult {
  /** Minified sibling-entry JSON; null when the document cannot be embedded. */
  json: string | null;
  /** Manifest ref; null when the document cannot be embedded. */
  ref: SceneContextRef | null;
  bytes: number;
  /** Present when the context was refused or is close to the size cap. */
  warning?: string;
}

/**
 * Serialize a document for the sibling entry and build its manifest ref.
 * Documents above 6 MB are refused (§8.6) — the live session keeps the context,
 * but it is not embedded.
 */
export async function prepareSceneContextForSave(
  document: SceneContextDocument,
): Promise<SceneContextPrepareResult> {
  if (!isSceneContextDocument(document)) {
    return {
      json: null,
      ref: null,
      bytes: 0,
      warning: 'Context document failed schema validation.',
    };
  }

  const json = JSON.stringify(document);
  const bytes = sceneContextByteLength(json);
  if (bytes > SCENE_CONTEXT_MAX_BYTES) {
    return {
      json: null,
      ref: null,
      bytes,
      warning: `Embedded context is ${(bytes / 1024 / 1024).toFixed(1)} MB, above the 6 MB limit.`,
    };
  }

  const ref: SceneContextRef = {
    schemaVersion: SCENE_CONTEXT_SCHEMA_VERSION,
    path: SCENE_CONTEXT_PATH,
    provider: SCENE_CONTEXT_PROVIDER,
    fetchedAt: document.fetchedAt,
    bytes,
    checksum: await sceneContextChecksum(json),
    boundsWgs84: document.boundsWgs84,
    crsHash: sceneContextCrsHash(document.crs),
  };

  return {
    json,
    ref,
    bytes,
    warning: bytes > SCENE_CONTEXT_WARN_BYTES
      ? `Embedded context is ${(bytes / 1024 / 1024).toFixed(1)} MB; consider a smaller site envelope.`
      : undefined,
  };
}

export interface SceneContextVerifyResult {
  /** Verified document; null when the entry must not be rendered. */
  document: SceneContextDocument | null;
  warning?: string;
}

/**
 * Verify a sibling entry against its manifest ref. Any mismatch is a hard
 * failure for the context only: the project still opens.
 */
export async function verifySceneContextEntry(
  ref: SceneContextRef,
  entryText: string,
): Promise<SceneContextVerifyResult> {
  const bytes = sceneContextByteLength(entryText);
  if (bytes !== ref.bytes) {
    return { document: null, warning: `Embedded context size mismatch (${bytes} vs ${ref.bytes} bytes).` };
  }

  const checksum = await sceneContextChecksum(entryText);
  if (checksum !== ref.checksum) {
    return { document: null, warning: 'Embedded context checksum mismatch; reload the context.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(entryText);
  } catch {
    return { document: null, warning: 'Embedded context is not valid JSON.' };
  }

  if (!isSceneContextDocument(parsed)) {
    return { document: null, warning: 'Embedded context failed schema validation.' };
  }
  if (parsed.provider !== ref.provider || parsed.schemaVersion !== ref.schemaVersion) {
    return { document: null, warning: 'Embedded context provider/schema does not match its manifest ref.' };
  }
  if (sceneContextCrsHash(parsed.crs) !== ref.crsHash) {
    return { document: null, warning: 'Embedded context CRS does not match its manifest ref.' };
  }

  return { document: parsed };
}

const QUALITY_PRESETS = new Set(['performance', 'balanced', 'high', 'ultra']);

const clamp01 = (value: unknown, fallback: number): number =>
  isFiniteNumber(value) ? Math.max(0, Math.min(1, value)) : fallback;

export function normalizeSceneEnvironment(value: unknown): RawReplaySceneEnvironmentSnapshot | null {
  if (!isRecord(value)) return null;
  const qualityPreset = QUALITY_PRESETS.has(value.qualityPreset as string)
    ? value.qualityPreset as RawReplaySceneEnvironmentSnapshot['qualityPreset']
    : DEFAULT_SCENE_ENVIRONMENT.qualityPreset;

  const layers = isRecord(value.contextLayers) ? value.contextLayers : {};
  const audio = isRecord(value.audio) ? value.audio : {};

  return {
    qualityPreset,
    contextLayers: {
      buildings: layers.buildings !== false,
      roads: layers.roads !== false,
      water: layers.water !== false,
      barriers: layers.barriers !== false,
      trees: layers.trees !== false,
      terrain: layers.terrain !== false,
    },
    audio: {
      enabled: audio.enabled === true,
      master: clamp01(audio.master, DEFAULT_SCENE_ENVIRONMENT.audio.master),
      ambience: clamp01(audio.ambience, DEFAULT_SCENE_ENVIRONMENT.audio.ambience),
      wildlife: clamp01(audio.wildlife, DEFAULT_SCENE_ENVIRONMENT.audio.wildlife),
    },
  };
}
