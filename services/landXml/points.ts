/**
 * LandXML CgPoints <-> SurveyPoint conversions with collision-safe naming.
 */
import type { SurveyPoint } from '../../types.ts';
import type { LandXmlCgPoint, LandXmlIssueCount } from './types.ts';

export interface LandXmlPointCounts {
  points: number;
  withoutElevation: number;
  skipped: number;
}

export interface SurveyPointsToCgPointsResult {
  points: LandXmlCgPoint[];
  warnings: LandXmlIssueCount[];
  counts: LandXmlPointCounts;
}

/** Convert session survey points to LandXML CgPoints (name, desc, code, N E EL). */
export function surveyPointsToCgPoints(points: SurveyPoint[]): SurveyPointsToCgPointsResult {
  const result: LandXmlCgPoint[] = [];
  const counts: LandXmlPointCounts = { points: 0, withoutElevation: 0, skipped: 0 };
  const seen = new Set<string>();

  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    if (!Number.isFinite(p.northing) || !Number.isFinite(p.easting)) {
      counts.skipped += 1;
      continue;
    }
    const base = (p.pointNumber ?? '').trim() || `Point ${i + 1}`;
    let name = base;
    let n = 2;
    while (seen.has(name)) {
      name = `${base} (${n})`;
      n += 1;
    }
    seen.add(name);
    const hasElevation = p.elevation !== undefined && Number.isFinite(p.elevation);
    if (!hasElevation) counts.withoutElevation += 1;
    const cg: LandXmlCgPoint = {
      name,
      northing: p.northing,
      easting: p.easting,
      ...(hasElevation ? { elevation: p.elevation } : {}),
      ...(p.description ? { description: p.description } : {}),
      ...(p.featureCode ? { code: p.featureCode } : {}),
    };
    result.push(cg);
    counts.points += 1;
  }

  const warnings: LandXmlIssueCount[] = [];
  if (counts.withoutElevation > 0) {
    warnings.push({
      code: 'point_without_elevation',
      message: 'Points without elevation were exported with elevation 0.',
      count: counts.withoutElevation,
    });
  }
  if (counts.skipped > 0) {
    warnings.push({
      code: 'invalid_point',
      message: 'Points with non-finite coordinates were skipped.',
      count: counts.skipped,
    });
  }
  return { points: result, warnings, counts };
}

export interface ImportLandXmlPointsOptions {
  existingPointNumbers?: Iterable<string>;
}

export interface ImportLandXmlPointsResult {
  points: SurveyPoint[];
  warnings: LandXmlIssueCount[];
  counts: LandXmlPointCounts;
}

/**
 * Convert LandXML CgPoints to SurveyPoints. Point numbers that collide with
 * existing points get a numeric suffix; existing points are never modified.
 * Points without elevation become elevation 0 with a warning.
 */
export function importLandXmlCgPoints(
  cgPoints: LandXmlCgPoint[],
  opts: ImportLandXmlPointsOptions = {},
): ImportLandXmlPointsResult {
  const taken = new Set<string>();
  for (const n of opts.existingPointNumbers ?? []) taken.add(String(n));
  const points: SurveyPoint[] = [];
  const counts: LandXmlPointCounts = { points: 0, withoutElevation: 0, skipped: 0 };

  for (let i = 0; i < cgPoints.length; i += 1) {
    const cg = cgPoints[i];
    if (!Number.isFinite(cg.northing) || !Number.isFinite(cg.easting)) {
      counts.skipped += 1;
      continue;
    }
    const base = (cg.name ?? '').trim() || `P${i + 1}`;
    let pointNumber = base;
    let suffix = 2;
    while (taken.has(pointNumber)) {
      pointNumber = `${base}-${suffix}`;
      suffix += 1;
    }
    taken.add(pointNumber);
    const hasElevation = cg.elevation !== undefined && Number.isFinite(cg.elevation);
    if (!hasElevation) counts.withoutElevation += 1;
    const point: SurveyPoint = {
      pointNumber,
      northing: cg.northing,
      easting: cg.easting,
      elevation: hasElevation ? (cg.elevation as number) : 0,
      ...(cg.description ? { description: cg.description } : {}),
      ...(cg.code ? { featureCode: cg.code } : {}),
    };
    points.push(point);
    counts.points += 1;
  }

  const warnings: LandXmlIssueCount[] = [];
  if (counts.withoutElevation > 0) {
    warnings.push({
      code: 'point_without_elevation',
      message: 'Imported points without elevation were set to elevation 0.',
      count: counts.withoutElevation,
    });
  }
  if (counts.skipped > 0) {
    warnings.push({
      code: 'invalid_point',
      message: 'CgPoints with non-finite coordinates were skipped.',
      count: counts.skipped,
    });
  }
  return { points, warnings, counts };
}

/** Propose a new point-list name for imported LandXML points. */
export function suggestLandXmlPointListName(
  sourceName: string,
  existingNames: Iterable<string> = [],
): string {
  const cleaned = (sourceName ?? '').trim().replace(/^.*[\\/]/, '') || 'Import';
  const base = `LandXML: ${cleaned}`;
  const taken = new Set<string>();
  for (const n of existingNames) taken.add(String(n).toLowerCase());
  let name = base;
  let n = 2;
  while (taken.has(name.toLowerCase())) {
    name = `${base} (${n})`;
    n += 1;
  }
  return name;
}
