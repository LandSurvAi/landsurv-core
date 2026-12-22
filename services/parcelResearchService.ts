import type { Parcel, ParcelSource } from '../types.ts';
import {
  fetchEsriJson,
  getServiceInfo,
} from './esriRestClient.ts';
import {
  inferParcelIdFields,
  normalizeParcelServiceUrl,
} from './parcelGisService.ts';
import {
  resolveGisServices,
  type GisActivityEvent,
} from './gisServiceResolver.ts';
import {
  recordWorkingGisSource,
  reportGisSourceOutcome,
} from './scoutIndexClient.ts';
import { mergeParcelRecordData } from '../utils/parcelRecord.ts';

export interface ParcelResearchResult {
  parcels: Parcel[];
  /** Layers that were actually queried after Scout/ArcGIS discovery. */
  sources: Array<{ label: string; url: string; provider: string; matched: number }>;
  matched: number;
  enriched: number;
  warnings: string[];
}

export interface ParcelResearchOptions {
  parcels: Parcel[];
  bboxWgs84: [number, number, number, number];
  state?: string;
  county?: string;
  projectKey?: string;
  maxParcels?: number;
  onActivity?: (event: GisActivityEvent) => void;
  signal?: AbortSignal;
  log?: (msg: string, payload?: unknown) => void;
}

const normId = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
};

const escapeSqlString = (value: string): string => value.replace(/'/g, "''");

function readAttribute(attrs: Record<string, unknown>, field: string): string | null {
  const wanted = field.toLowerCase();
  for (const [key, raw] of Object.entries(attrs)) {
    if (key.toLowerCase() !== wanted) continue;
    if (raw == null) return null;
    const value = String(raw).trim();
    return value.length > 0 ? value : null;
  }
  return null;
}

function buildWhere(ids: string[], fields: string[]): string {
  const quoted = ids.map(id => `'${escapeSqlString(id)}'`);
  return fields
    .map(field => `(${field} IN (${quoted.join(',')}))`)
    .join(' OR ');
}

/**
 * Ask Scout to discover public parcel/assessor/CAMA layers for this footprint,
 * then join every matching record back onto the existing Parcel objects.
 *
 * The primary county fabric usually has geometry but only a few tax fields.
 * Scout is the discovery layer that finds the adjacent assessment, tax, legal,
 * and sales datasets; the raw attributes are retained so no field is lost.
 */
export async function researchParcelDataWithScout(
  opts: ParcelResearchOptions,
): Promise<ParcelResearchResult> {
  const warnings: string[] = [];
  const result: ParcelResearchResult = {
    parcels: opts.parcels,
    sources: [],
    matched: 0,
    enriched: 0,
    warnings,
  };
  const candidates = opts.parcels.filter(parcel => Boolean(parcel.parcelId));
  if (candidates.length === 0) {
    warnings.push('No parcel IDs are available to join against additional assessor data.');
    return result;
  }

  const idSet = new Set<string>();
  for (const parcel of candidates) {
    const id = normId(parcel.parcelId);
    if (id) idSet.add(id);
  }
  const idsToQuery = [...idSet].slice(0, Math.max(1, opts.maxParcels ?? 2000));
  if (idSet.size > idsToQuery.length) {
    warnings.push(`Researched the first ${idsToQuery.length} of ${idSet.size} parcel IDs to keep the Scout pass bounded.`);
  }

  opts.onActivity?.({
    at: Date.now(),
    phase: 'parcel-data',
    kind: 'start',
    message: `Scout is locating ownership, legal, value, tax, and sale layers for ${idsToQuery.length} parcel${idsToQuery.length === 1 ? '' : 's'}.`,
  });

  let resolution;
  try {
    resolution = await resolveGisServices({
      kind: 'custom',
      query: 'parcel owner ownership assessor CAMA tax assessment legal description sale history value',
      bboxWgs84: opts.bboxWgs84,
      state: opts.state,
      county: opts.county,
      projectKey: `${opts.projectKey ?? 'project'}-parcel-data`,
      includeScout: true,
      force: false,
      limit: 8,
      onActivity: opts.onActivity,
      signal: opts.signal,
      log: opts.log,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    warnings.push(`Scout parcel-data discovery failed: ${message}`);
    opts.onActivity?.({
      at: Date.now(),
      phase: 'parcel-data',
      kind: 'error',
      level: 'warn',
      message: warnings[warnings.length - 1],
    });
    return result;
  }

  if (resolution.warnings.length > 0) warnings.push(...resolution.warnings);
  const sources = [...resolution.sources]
    .sort((a, b) => Number(b.verified) - Number(a.verified))
    .slice(0, 8);
  if (sources.length === 0) {
    warnings.push('Scout did not find an additional parcel-data layer for this footprint.');
    opts.onActivity?.({
      at: Date.now(),
      phase: 'parcel-data',
      kind: 'done',
      level: 'warn',
      message: warnings[warnings.length - 1],
    });
    return result;
  }

  const parcelIndex = new Map<string, Parcel[]>();
  for (const parcel of candidates) {
    const id = normId(parcel.parcelId);
    if (!id) continue;
    const list = parcelIndex.get(id) ?? [];
    list.push(parcel);
    parcelIndex.set(id, list);
  }

  for (const source of sources) {
    if (opts.signal?.aborted) break;
    const url = normalizeParcelServiceUrl(source.url);
    if (!/^https?:\/\//i.test(url)) continue;
    let info;
    try {
      info = await getServiceInfo(url, { timeoutMs: 10_000, retries: 0, log: opts.log });
    } catch (error) {
      warnings.push(`Could not inspect ${source.label}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    const fields = inferParcelIdFields(info.fieldsUpper)
      .filter(field => /^[A-Za-z_][A-Za-z0-9_]*$/.test(field));
    if (fields.length === 0 || info.fieldsUpper.length === 0) continue;

    let sourceMatched = 0;
    try {
      for (let offset = 0; offset < idsToQuery.length; offset += 50) {
        if (opts.signal?.aborted) break;
        const batch = idsToQuery.slice(offset, offset + 50);
        const params = new URLSearchParams({
          where: buildWhere(batch, fields),
          outFields: '*',
          returnGeometry: 'false',
          f: 'json',
        });
        const payload = await fetchEsriJson<{ features?: Array<{ attributes?: Record<string, unknown> }> }>(
          `${url}/query?${params.toString()}`,
          { log: opts.log },
        );
        for (const feature of payload.features ?? []) {
          const attrs = feature.attributes ?? {};
          let joinedId: string | null = null;
          for (const field of fields) {
            joinedId = normId(readAttribute(attrs, field));
            if (joinedId) break;
          }
          if (!joinedId) continue;
          const matches = parcelIndex.get(joinedId);
          if (!matches || matches.length === 0) continue;
          const parcelSource: ParcelSource = {
            kind: source.provider === 'scout' ? 'scout' : 'assessor',
            label: source.label,
            url,
            fetchedAt: new Date().toISOString(),
            note: `Discovered by Scout as a parcel data source (${source.provider}).`,
          };
          for (let index = 0; index < matches.length; index++) {
            matches[index] = mergeParcelRecordData(matches[index], attrs, parcelSource);
          }
          sourceMatched++;
        }
      }
    } catch (error) {
      warnings.push(`Could not query ${source.label}: ${error instanceof Error ? error.message : String(error)}`);
      if (source.fromIndex) {
        reportGisSourceOutcome({
          url,
          ok: false,
          reason: error instanceof Error ? error.message : 'assessor_query_failed',
          county: opts.county,
          bboxWgs84: opts.bboxWgs84,
        });
      }
      continue;
    }
    if (sourceMatched > 0) {
      recordWorkingGisSource({
        url,
        kind: 'assessor',
        label: source.label,
        provider: source.provider,
        state: opts.state,
        county: opts.county,
        query: 'parcel owner ownership assessor CAMA tax assessment',
        bboxWgs84: opts.bboxWgs84,
        extentWgs84: opts.bboxWgs84,
        extra: {
          matched: sourceMatched,
          joinFields: fields,
        },
      });
      result.sources.push({
        label: source.label,
        url,
        provider: source.provider,
        matched: sourceMatched,
      });
      result.matched += sourceMatched;
      opts.onActivity?.({
        at: Date.now(),
        phase: 'parcel-data',
        kind: 'verified',
        level: 'success',
        message: `${source.label}: ${sourceMatched} parcel record${sourceMatched === 1 ? '' : 's'} joined.`,
      });
    }
  }

  result.enriched = candidates.filter(parcel => parcel.sources.length > 1).length;
  opts.onActivity?.({
    at: Date.now(),
    phase: 'parcel-data',
    kind: 'done',
    level: result.matched > 0 ? 'success' : 'warn',
    message: result.matched > 0
      ? `Scout joined ${result.matched} parcel-data record${result.matched === 1 ? '' : 's'} from ${result.sources.length} source${result.sources.length === 1 ? '' : 's'}.`
      : 'Scout found no additional joined parcel-data records.',
  });
  return result;
}
