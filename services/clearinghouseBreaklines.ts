/**
 * Clearinghouse breaklines — the hard edges published next to public contours.
 *
 * Several state clearinghouses publish breaklines alongside their LiDAR
 * contour mosaics: the road edges, bridge decks, hydro edges and terrain breaks
 * used to hydro-flatten and enhance the contour product. They are the natural
 * breaklines for a TIN built from those same contours, so when the app fetches
 * contours from such a clearinghouse it also pulls the breaklines by default
 * (see `EsriBreaklineSource` in `utils/esriStateServices.ts`).
 *
 * Breaklines are imported onto their own CAD layer (never mixed with contour
 * layers), are typed `breakline` so the TIN treats them as hard edges, and a
 * failure here must never fail the contour fetch that triggered it — the
 * caller turns any error into an explanatory note instead.
 */

import type { SurveyLine } from '../types.ts';
import type { EsriBreaklineSource } from '../utils/esriStateServices.ts';
import { makePointConverter, queryEsriFeatures } from './esriRestClient.ts';

export interface ClearinghouseBreaklineOptions {
  /** Registry entry describing the clearinghouse breakline dataset. */
  breaklineSource: EsriBreaklineSource;
  /** Area of interest in WGS84 [xmin, ymin, xmax, ymax]. */
  bboxWgs84: [number, number, number, number];
  /** Project EPSG. Geometry is reprojected into it when the service differs. */
  projectEpsg?: number | null;
  signal?: AbortSignal;
  log?: (message: string, payload?: unknown) => void;
  /** Per-layer timeout (default 20 s). */
  timeoutMs?: number;
}

export interface ClearinghouseBreaklineResult {
  lines: SurveyLine[];
  /** CAD layer the lines belong on. */
  layerName: string;
  /** Clearinghouse / dataset name for the fetch explanation. */
  sourceName: string;
  attribution: string;
  /** Number of source features that produced geometry. */
  featureCount: number;
  /** Layers that actually returned geometry. */
  serviceUrls: string[];
  /** True when a layer hit its transfer/page cap (coverage is partial). */
  truncated: boolean;
  notes?: string;
}

function zOf(vertex: number[]): number {
  return Number.isFinite(vertex[2]) ? vertex[2] : 0;
}

/**
 * Query every registered breakline layer for `bboxWgs84` and convert the
 * returned polylines into two-point `breakline` SurveyLines.
 *
 * Throws only when every layer failed (network / service error). A layer that
 * simply has no coverage returns zero features and is skipped silently, which
 * is normal outside the published project counties.
 */
export async function fetchClearinghouseBreaklines(
  opts: ClearinghouseBreaklineOptions,
): Promise<ClearinghouseBreaklineResult> {
  const { breaklineSource, bboxWgs84, projectEpsg, signal, log } = opts;
  const layerName = breaklineSource.layerName;
  const lines: SurveyLine[] = [];
  const serviceUrls: string[] = [];
  const errors: string[] = [];
  const converters = new Map<number, ((xy: [number, number]) => [number, number]) | null>();
  let featureCount = 0;
  let truncated = false;

  for (const layer of breaklineSource.layers) {
    try {
      const result = await queryEsriFeatures({
        url: layer.url,
        bboxWgs84,
        // Geometry-only import; `*` avoids assuming the publisher's OID field
        // is named OBJECTID (it is not on every clearinghouse layer).
        outFields: '*',
        returnGeometry: true,
        autoGeneralizePxBudget: 4000,
        maxPages: 4,
        timeoutMs: opts.timeoutMs ?? 20_000,
        retries: 1,
        signal,
        log: (message, payload) => log?.(`[breaklines] ${message}`, payload),
      });
      if (result.features.length === 0) continue;
      if (result.truncated) truncated = true;

      let convert: ((xy: [number, number]) => [number, number]) | null = null;
      if (projectEpsg && projectEpsg !== result.outWkid) {
        if (!converters.has(result.outWkid)) {
          converters.set(result.outWkid, await makePointConverter(result.outWkid, projectEpsg));
        }
        convert = converters.get(result.outWkid) ?? null;
        if (!convert) {
          throw new Error(
            `Breaklines came back in EPSG:${result.outWkid} but cannot be converted to project EPSG:${projectEpsg}.`,
          );
        }
      }

      let layerFeatureCount = 0;
      for (const feature of result.features) {
        const paths = feature.geometry?.paths;
        if (!paths || paths.length === 0) continue;
        layerFeatureCount++;
        for (const path of paths) {
          for (let i = 0; i < path.length - 1; i++) {
            const a = path[i];
            const b = path[i + 1];
            if (!a || !b) continue;
            let ax = a[0], ay = a[1], bx = b[0], by = b[1];
            if (convert) {
              [ax, ay] = convert([ax, ay]);
              [bx, by] = convert([bx, by]);
            }
            if (![ax, ay, bx, by].every(Number.isFinite)) continue;
            if (ax === bx && ay === by) continue;
            lines.push({
              from: '',
              to: '',
              fromPt: { x: ax, y: ay, z: zOf(a) },
              toPt: { x: bx, y: by, z: zOf(b) },
              type: 'breakline',
              layer: layerName,
              lineType: 'CONTINUOUS',
              source: 'esri',
            });
          }
        }
      }
      if (layerFeatureCount > 0) {
        featureCount += layerFeatureCount;
        serviceUrls.push(layer.url);
      }
    } catch (err) {
      errors.push(`${layer.name}: ${err instanceof Error ? err.message : String(err)}`);
      log?.('[breaklines] layer failed', { url: layer.url, error: String(err) });
    }
  }

  if (lines.length === 0 && errors.length === breaklineSource.layers.length && errors.length > 0) {
    throw new Error(errors.join(' | '));
  }

  return {
    lines,
    layerName,
    sourceName: breaklineSource.name,
    attribution: breaklineSource.attribution,
    featureCount,
    serviceUrls,
    truncated,
    notes: breaklineSource.notes,
  };
}
