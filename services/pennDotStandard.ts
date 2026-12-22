/**
 * PennDOT CADD standard preset (Phase 1A).
 *
 * The preset itself is a read-only StandardDefinition with empty codes until
 * the user fetches the official PennDOT tables or uploads a CSV/markdown table.
 * Fetched/uploaded data is stored per user/session; the repo never bundles
 * PennDOT content. Linetype is not published in the survey tables, so rows
 * default to CONTINUOUS with a linetype_defaulted warning.
 */
import type {
  CodeDefinition,
  LayerDefinition,
  LinetypeDefinition,
  PennDotStandardMeta,
  StandardDefinition,
} from '../contexts/types/CadManager.types.ts';

export type PennDotSourceId = 'modeling-standards' | 'survey-feature-codes';

export const PENNDOT_PRESET_SOURCE = 'built-in:pennDOT';
export const PENNDOT_FETCHED_SOURCE = 'fetched:pennDOT';
export const PENNDOT_UPLOADED_SOURCE = 'uploaded:pennDOT';
export const PENNDOT_DUPLICATE_SOURCE = 'duplicate:pennDOT';
export const PENNDOT_PRESET_NAME = 'PennDOT CADD Standards';
export const PENNDOT_DEFAULT_LINETYPE = 'CONTINUOUS';
export const PENNDOT_API_PATH = '/api/cad-manager/pennDOT';
const PENNDOT_PRESET_EPOCH = '2026-01-01T00:00:00.000Z';

export interface PennDotFeatureFlags {
  attribute?: boolean;
  linear?: boolean;
  point?: boolean;
  inTerrain?: boolean;
}

/** One normalized row from the PennDOT standards endpoint (unknown fields ignored). */
export interface PennDotRow {
  code: string;
  description: string;
  pointLayer: string;
  lineLayer: string;
  linetype: string;
  cell: string;
  category: string;
  featureFlags?: PennDotFeatureFlags;
  warnings?: string[];
  unmapped?: boolean;
}

export interface PennDotRowsResponse {
  ok: true;
  sourceId: string;
  sourceTitle: string;
  version?: string;
  draft: boolean;
  sourceUrl: string;
  retrievedAt: string;
  parserVersion: number;
  rows: PennDotRow[];
  stats: { pages: number; rows: number; skipped: number; warnings: string[] };
  needsMapping?: boolean;
}

export interface PennDotRowsToStandardMeta {
  sourceUrl?: string;
  retrievedAt?: string;
  version?: string;
  draft?: boolean;
  sourceTitle?: string;
  sourceId?: string;
  source?: typeof PENNDOT_FETCHED_SOURCE | typeof PENNDOT_UPLOADED_SOURCE;
  warnings?: string[];
  now?: string;
}

function cleanLayer(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || /^(-|—|–|N\/A|NONE|NULL)$/i.test(raw)) return '-';
  return raw.toUpperCase();
}

function cleanLinetype(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || raw === '-') return PENNDOT_DEFAULT_LINETYPE;
  return raw.toUpperCase();
}

function cleanCell(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || /^(-|—|–)$/.test(raw)) return '-';
  return raw;
}

/** Empty read-only PennDOT preset shown before data is fetched or uploaded. */
export function createPennDotPreset(): StandardDefinition {
  return {
    name: PENNDOT_PRESET_NAME,
    version: 'not loaded',
    description:
      'PennDOT CADD feature-code preset. Fetch the official tables from PennDOT or upload a table to populate codes. ' +
      'Read-only: duplicate it to edit.',
    source: PENNDOT_PRESET_SOURCE,
    lastUpdated: PENNDOT_PRESET_EPOCH,
    codes: [],
    layers: [],
    linetypes: [],
    pennDotMeta: { preset: true, featureCodeColumn: 'Code', warnings: [] },
  };
}

function sourceOf(standard: StandardDefinition | null | undefined): string {
  return (standard?.source ?? '').toLowerCase();
}

/** True for the PennDOT preset and any duplicate/copy derived from it. */
export function isPennDotStandard(standard: StandardDefinition | null | undefined): boolean {
  if (!standard) return false;
  if (standard.pennDotMeta?.preset === true) return true;
  const src = sourceOf(standard);
  if (src.includes('penndot')) return true;
  return /penn\s*dot/i.test(standard.name ?? '');
}

/** Read-only guard: the built-in/fetched/uploaded preset cannot be edited in place. */
export function isReadOnlyStandard(standard: StandardDefinition | null | undefined): boolean {
  if (!standard) return false;
  const src = standard.source ?? '';
  return (
    src === PENNDOT_PRESET_SOURCE ||
    src === PENNDOT_FETCHED_SOURCE ||
    src === PENNDOT_UPLOADED_SOURCE
  );
}

/** Map normalized PennDOT rows to the app's CodeDefinition/LayerDefinition shape. */
export function pennDotRowsToStandard(
  rows: PennDotRow[],
  meta: PennDotRowsToStandardMeta = {},
): StandardDefinition {
  const codes: CodeDefinition[] = [];
  const seenCodes = new Set<string>();
  const layerMap = new Map<string, LayerDefinition>();
  const linetypeNames = new Set<string>([PENNDOT_DEFAULT_LINETYPE]);

  const ensureLayer = (
    name: string,
    lineType: string,
    role: 'point' | 'line',
    description: string,
  ): void => {
    if (name === '-') return;
    const existing = layerMap.get(name);
    if (existing) {
      if (role === 'point') existing.isPointLayer = true;
      else existing.isLineLayer = true;
      if (existing.lineType === PENNDOT_DEFAULT_LINETYPE && lineType !== PENNDOT_DEFAULT_LINETYPE) {
        existing.lineType = lineType;
      }
      return;
    }
    layerMap.set(name, {
      name,
      lineType,
      description,
      isPointLayer: role === 'point',
      isLineLayer: role === 'line',
    });
  };

  for (const row of rows) {
    if (!row || typeof row.code !== 'string' || typeof row.description !== 'string') continue;
    const code = row.code.trim().toUpperCase();
    const description = row.description.trim();
    if (!code || !description || seenCodes.has(code)) continue;
    seenCodes.add(code);

    const pointLayer = cleanLayer(row.pointLayer);
    const lineLayer = cleanLayer(row.lineLayer);
    const linetype = cleanLinetype(row.linetype);
    const cell = cleanCell(row.cell);
    linetypeNames.add(linetype);
    ensureLayer(pointLayer, linetype, 'point', description);
    ensureLayer(lineLayer, linetype, 'line', description);

    const flags = row.featureFlags;
    const featureFlags =
      flags &&
      (flags.attribute || flags.linear || flags.point || flags.inTerrain)
        ? {
            ...(flags.attribute ? { attribute: true } : {}),
            ...(flags.linear ? { linear: true } : {}),
            ...(flags.point ? { point: true } : {}),
            ...(flags.inTerrain ? { inTerrain: true } : {}),
          }
        : undefined;

    const codeDef: CodeDefinition = {
      code,
      description,
      pointLayer,
      lineLayer,
      lineType: linetype,
      ...(cell !== '-' ? { symbol: cell } : {}),
      category: (row.category ?? '').trim() || 'Uncategorized',
      ...(featureFlags ? { featureFlags } : {}),
    };
    codes.push(codeDef);
  }

  const layers: LayerDefinition[] = Array.from(layerMap.values());
  const linetypes: LinetypeDefinition[] = Array.from(linetypeNames).map((name) => ({
    name,
    description:
      name === PENNDOT_DEFAULT_LINETYPE
        ? 'Continuous (PennDOT default; linetype is not published in the survey tables)'
        : `PennDOT linetype ${name}`,
    pattern: [],
  }));

  const warnings = meta.warnings ? [...meta.warnings] : [];
  const retrievedAt = meta.retrievedAt ?? meta.now ?? new Date().toISOString();
  const version = meta.version ?? 'unknown';
  const draft = meta.draft === true;
  const metaObject: PennDotStandardMeta = {
    preset: true,
    ...(meta.sourceId ? { sourceId: meta.sourceId } : {}),
    ...(meta.sourceTitle ? { sourceTitle: meta.sourceTitle } : {}),
    ...(meta.sourceUrl ? { sourceUrl: meta.sourceUrl } : {}),
    retrievedAt,
    version,
    draft,
    featureCodeColumn: 'Code',
    warnings,
  };

  const descriptionParts = [
    `PennDOT feature-code standard (${version}${draft ? ', draft publication' : ''}).`,
    meta.sourceUrl ? `Source: ${meta.sourceUrl}.` : '',
    'Read-only preset: duplicate it to edit.',
  ].filter(Boolean);

  return {
    name: PENNDOT_PRESET_NAME,
    version,
    description: descriptionParts.join(' '),
    source: meta.source ?? PENNDOT_FETCHED_SOURCE,
    lastUpdated: meta.now ?? new Date().toISOString(),
    codes,
    layers,
    linetypes,
    pennDotMeta: metaObject,
  };
}

/**
 * Duplicate a standard into an editable copy. The original (preset) is never
 * mutated; the copy keeps the PennDOT metadata so mapping stays active.
 */
export function duplicateStandard(
  standard: StandardDefinition,
  opts: { name?: string; now?: string } = {},
): StandardDefinition {
  const copy = JSON.parse(JSON.stringify(standard)) as StandardDefinition;
  copy.name = opts.name ?? `${standard.name} (copy)`;
  if (isPennDotStandard(standard)) {
    copy.source = PENNDOT_DUPLICATE_SOURCE;
  }
  copy.lastUpdated = opts.now ?? new Date().toISOString();
  return copy;
}

export interface PennDotCodeResolution {
  raw: string;
  code: string;
  mapped: boolean;
  description?: string;
  pointLayer: string;
  lineLayer: string;
  cell: string;
  linetype: string;
  category?: string;
  featureFlags?: PennDotFeatureFlags;
}

/** Resolve a raw feature code against a PennDOT standard (aliases first). */
export function resolvePennDotCode(
  standard: StandardDefinition | null | undefined,
  rawCode: string,
  opts: { aliases?: Record<string, string> } = {},
): PennDotCodeResolution {
  const raw = (rawCode ?? '').trim();
  const upperRaw = raw.toUpperCase();
  const aliasTarget = opts.aliases?.[raw] ?? opts.aliases?.[upperRaw];
  const lookup = (aliasTarget ?? raw).trim().toUpperCase();

  const codeDef = standard?.codes?.find((c) => (c.code ?? '').trim().toUpperCase() === lookup);
  if (!codeDef) {
    return {
      raw,
      code: raw,
      mapped: false,
      pointLayer: '-',
      lineLayer: '-',
      cell: '-',
      linetype: PENNDOT_DEFAULT_LINETYPE,
    };
  }
  const pointLayer = cleanLayer(codeDef.pointLayer);
  const lineLayer = cleanLayer(codeDef.lineLayer);
  const cell = cleanCell(typeof codeDef.symbol === 'string' ? codeDef.symbol : '-');
  return {
    raw,
    code: codeDef.code,
    mapped: true,
    description: codeDef.description,
    pointLayer,
    lineLayer,
    cell,
    linetype: cleanLinetype(codeDef.lineType),
    ...(codeDef.category ? { category: codeDef.category } : {}),
    ...(codeDef.featureFlags ? { featureFlags: codeDef.featureFlags } : {}),
  };
}

export interface PennDotMappingEntity {
  id?: string;
  code?: string;
  /** Original layer; kept for unmapped entities and shown in the report. */
  layer?: string;
}

export interface PennDotUnmappedGroup {
  code: string;
  layer?: string;
  count: number;
  entityIds: string[];
}

export interface PennDotMappingReport {
  total: number;
  mapped: number;
  unmapped: number;
  groups: PennDotUnmappedGroup[];
}

/**
 * Summarize mapped vs unmapped entities for the export dialog. Unmapped
 * entities keep their original code and layer and are listed by code/layer.
 */
export function buildPennDotMappingReport(
  entities: PennDotMappingEntity[],
  standard: StandardDefinition | null | undefined,
  opts: { aliases?: Record<string, string> } = {},
): PennDotMappingReport {
  let mapped = 0;
  let unmapped = 0;
  const groupMap = new Map<string, PennDotUnmappedGroup>();
  entities.forEach((entity, index) => {
    const resolution = resolvePennDotCode(standard, entity.code ?? '', opts);
    if (resolution.mapped) {
      mapped += 1;
      return;
    }
    unmapped += 1;
    const code = (entity.code ?? '').trim();
    const layer = entity.layer;
    const key = `${code}|${layer ?? ''}`;
    const existing = groupMap.get(key);
    if (existing) {
      existing.count += 1;
      if (entity.id !== undefined) existing.entityIds.push(String(entity.id));
    } else {
      groupMap.set(key, {
        code,
        ...(layer ? { layer } : {}),
        count: 1,
        entityIds: [entity.id !== undefined ? String(entity.id) : String(index)],
      });
    }
  });
  return { total: entities.length, mapped, unmapped, groups: Array.from(groupMap.values()) };
}

/**
 * Validate and normalize an endpoint response body. Unknown fields are
 * ignored; malformed rows fail the whole response.
 */
export function normalizePennDotRowsResponse(raw: unknown): PennDotRowsResponse | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (record.ok !== true) return null;
  if (!Array.isArray(record.rows)) return null;
  const rows: PennDotRow[] = [];
  for (const item of record.rows) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const row = item as Record<string, unknown>;
    if (typeof row.code !== 'string' || !row.code.trim()) return null;
    if (typeof row.description !== 'string' || !row.description.trim()) return null;
    const flags =
      row.featureFlags && typeof row.featureFlags === 'object'
        ? (row.featureFlags as Record<string, unknown>)
        : null;
    const featureFlags: PennDotFeatureFlags = {};
    if (flags?.attribute === true) featureFlags.attribute = true;
    if (flags?.linear === true) featureFlags.linear = true;
    if (flags?.point === true) featureFlags.point = true;
    if (flags?.inTerrain === true) featureFlags.inTerrain = true;
    rows.push({
      code: row.code,
      description: row.description,
      pointLayer: cleanLayer(row.pointLayer),
      lineLayer: cleanLayer(row.lineLayer),
      linetype: cleanLinetype(row.linetype),
      cell: cleanCell(row.cell),
      category: typeof row.category === 'string' && row.category.trim() ? row.category : 'Uncategorized',
      ...(Object.keys(featureFlags).length > 0 ? { featureFlags } : {}),
      ...(Array.isArray(row.warnings)
        ? { warnings: row.warnings.filter((w): w is string => typeof w === 'string') }
        : {}),
      ...(row.unmapped === true ? { unmapped: true } : {}),
    });
  }
  const statsRaw =
    record.stats && typeof record.stats === 'object' ? (record.stats as Record<string, unknown>) : {};
  const statsWarnings = Array.isArray(statsRaw.warnings)
    ? statsRaw.warnings.filter((w): w is string => typeof w === 'string')
    : [];
  if (!statsWarnings.includes('linetype_defaulted')) statsWarnings.push('linetype_defaulted');
  return {
    ok: true,
    sourceId: typeof record.sourceId === 'string' ? record.sourceId : 'modeling-standards',
    sourceTitle: typeof record.sourceTitle === 'string' ? record.sourceTitle : 'PennDOT Standards',
    ...(typeof record.version === 'string' ? { version: record.version } : {}),
    draft: record.draft === true,
    sourceUrl: typeof record.sourceUrl === 'string' ? record.sourceUrl : '',
    retrievedAt:
      typeof record.retrievedAt === 'string' && record.retrievedAt
        ? record.retrievedAt
        : new Date().toISOString(),
    parserVersion: typeof record.parserVersion === 'number' ? record.parserVersion : 1,
    rows,
    stats: {
      pages: typeof statsRaw.pages === 'number' ? statsRaw.pages : 0,
      rows: typeof statsRaw.rows === 'number' ? statsRaw.rows : rows.length,
      skipped: typeof statsRaw.skipped === 'number' ? statsRaw.skipped : 0,
      warnings: statsWarnings,
    },
    ...(record.needsMapping === true ? { needsMapping: true } : {}),
  };
}

export interface FetchPennDotRowsOptions {
  fetchImpl?: typeof fetch;
  apiBaseUrl?: string;
  token?: string | null;
  sourceId?: PennDotSourceId;
  force?: boolean;
}

export type PennDotClientResult =
  | { ok: true; response: PennDotRowsResponse; standard: StandardDefinition }
  | { ok: false; error: string; message: string; manualUploadRequired: boolean };

/**
 * Client call for the PennDOT endpoint. Any failure returns
 * `manualUploadRequired: true` when the user should switch to the manual
 * upload dialog; the preset standard is only built on success.
 */
export async function fetchPennDotStandard(
  opts: FetchPennDotRowsOptions = {},
): Promise<PennDotClientResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = (opts.apiBaseUrl ?? '').replace(/\/+$/, '');
  const sourceId = opts.sourceId ?? 'modeling-standards';
  const url = `${base}${PENNDOT_API_PATH}/sources/${sourceId}/rows`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ force: opts.force === true }),
    });
  } catch (err) {
    return {
      ok: false,
      error: 'network_error',
      message: `Could not reach the PennDOT service: ${(err as Error)?.message ?? 'network error'}.`,
      manualUploadRequired: true,
    };
  }

  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const errBody = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    return {
      ok: false,
      error: typeof errBody.error === 'string' ? errBody.error : `http_${res.status}`,
      message:
        typeof errBody.message === 'string'
          ? errBody.message
          : `PennDOT request failed (HTTP ${res.status}).`,
      manualUploadRequired: errBody.manualUploadRequired === true,
    };
  }

  const response = normalizePennDotRowsResponse(payload);
  if (!response) {
    return {
      ok: false,
      error: 'invalid_response',
      message: 'The PennDOT service returned an unexpected response.',
      manualUploadRequired: true,
    };
  }
  if (response.rows.length === 0) {
    return {
      ok: false,
      error: 'empty_rows',
      message: 'The PennDOT tables returned no usable feature codes.',
      manualUploadRequired: true,
    };
  }

  const standard = pennDotRowsToStandard(response.rows, {
    sourceUrl: response.sourceUrl,
    retrievedAt: response.retrievedAt,
    version: response.version,
    draft: response.draft,
    sourceTitle: response.sourceTitle,
    sourceId: response.sourceId,
    source: PENNDOT_FETCHED_SOURCE,
    warnings: response.stats.warnings,
  });

  return { ok: true, response, standard };
}
