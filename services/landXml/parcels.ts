/**
 * LandXML Parcels <-> SurveyLine[] / BoundaryFile conversions.
 */
import type {
  BoundaryFile,
  BoundaryFileCall,
  SurveyLine,
  SurveyPoint,
} from '../../types.ts';
import type {
  LandXmlCurveSegment,
  LandXmlIssueCount,
  LandXmlParcel,
  LandXmlSegment,
} from './types.ts';
import {
  arcInfo,
  bearingString,
  closeParcelSegments,
  parcelArea,
  planDistance,
  pointsCoincident,
} from './geometry.ts';

/** Build a closed LandXML parcel from survey lines that carry fromPt/toPt coordinates. */
export function surveyLinesToParcel(
  name: string,
  lines: SurveyLine[],
  opts: { desc?: string; area?: number } = {},
): LandXmlParcel | null {
  const segments: LandXmlSegment[] = [];
  for (const line of lines) {
    if (!line.fromPt || !line.toPt) continue;
    const segStart = { northing: line.fromPt.y, easting: line.fromPt.x };
    const segEnd = { northing: line.toPt.y, easting: line.toPt.x };
    if (!Number.isFinite(segStart.northing) || !Number.isFinite(segStart.easting)) continue;
    if (!Number.isFinite(segEnd.northing) || !Number.isFinite(segEnd.easting)) continue;
    if (line.isCurve && typeof line.curveRadius === 'number' && line.curveRadius > 0) {
      const rotation: 'cw' | 'ccw' = line.curveDirection === 'right' ? 'cw' : 'ccw';
      const info = arcInfo(segStart, segEnd, line.curveRadius, rotation);
      if (!info) continue;
      const seg: LandXmlCurveSegment = {
        kind: 'curve',
        start: segStart,
        end: segEnd,
        center: info.center,
        radius: line.curveRadius,
        rotation,
        length: info.arcLength,
        chord: info.chord,
        delta: info.delta,
      };
      segments.push(seg);
      continue;
    }
    segments.push({ kind: 'line', start: segStart, end: segEnd });
  }
  if (segments.length === 0) return null;
  const closed = closeParcelSegments(segments);
  return {
    name: (name ?? '').trim() || 'Parcel',
    area: opts.area ?? parcelArea(closed.segments),
    ...(opts.desc ? { desc: opts.desc } : {}),
    coordGeom: closed.segments,
  };
}

export interface ImportLandXmlParcelsOptions {
  existingNames?: Iterable<string>;
  existingPointNumbers?: Iterable<string>;
  sourceFileName?: string;
  now?: string;
  idPrefix?: string;
}

export interface ImportLandXmlParcelsResult {
  boundaryFiles: BoundaryFile[];
  lines: SurveyLine[];
  points: SurveyPoint[];
  warnings: LandXmlIssueCount[];
  counts: { parcels: number; lines: number; curves: number; points: number; skipped: number };
}

function nextIntegerPointNumber(taken: Set<string>): number {
  let max = 0;
  for (const raw of taken) {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = parseInt(trimmed, 10);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max + 1;
}

/**
 * Convert LandXML parcels into BoundaryFile records, parcel SurveyLines and
 * vertex SurveyPoints. Names that collide with existing boundaries get the
 * " (imported)" suffix; existing data is never modified.
 */
export function importLandXmlParcels(
  parcels: LandXmlParcel[],
  opts: ImportLandXmlParcelsOptions = {},
): ImportLandXmlParcelsResult {
  const takenNames = new Set<string>();
  for (const n of opts.existingNames ?? []) takenNames.add(String(n).toLowerCase());
  const takenPointNumbers = new Set<string>();
  for (const n of opts.existingPointNumbers ?? []) takenPointNumbers.add(String(n));
  let nextNumber = nextIntegerPointNumber(takenPointNumbers);
  const idPrefix = opts.idPrefix ?? `landxml-${Date.now().toString(36)}`;
  const createdAt = opts.now ?? new Date().toISOString();
  const boundaryFiles: BoundaryFile[] = [];
  const lines: SurveyLine[] = [];
  const points: SurveyPoint[] = [];
  const warnings: LandXmlIssueCount[] = [];
  const counts = { parcels: 0, lines: 0, curves: 0, points: 0, skipped: 0 };
  let closedCount = 0;

  parcels.forEach((parcel, parcelIndex) => {
    const finiteSegments = parcel.coordGeom.filter(
      (seg) =>
        Number.isFinite(seg.start?.northing) &&
        Number.isFinite(seg.start?.easting) &&
        Number.isFinite(seg.end?.northing) &&
        Number.isFinite(seg.end?.easting),
    );
    if (finiteSegments.length === 0) {
      counts.skipped += 1;
      return;
    }
    const closed = closeParcelSegments(finiteSegments);
    if (closed.closedBy > 0) closedCount += closed.closedBy;

    const baseName = (parcel.name ?? '').trim() || `Parcel ${parcelIndex + 1}`;
    let name = baseName;
    let dup = 0;
    while (takenNames.has(name.toLowerCase())) {
      dup += 1;
      name = dup === 1 ? `${baseName} (imported)` : `${baseName} (imported ${dup})`;
    }
    takenNames.add(name.toLowerCase());

    // Build ordered vertices: sector start of first segment, then each segment end.
    const vertices: SurveyPoint[] = [];
    const addVertex = (p: { northing: number; easting: number; elevation?: number }, index: number): SurveyPoint => {
      const pointNumber = String(nextNumber);
      nextNumber += 1;
      takenPointNumbers.add(pointNumber);
      const vertex: SurveyPoint = {
        pointNumber,
        northing: p.northing,
        easting: p.easting,
        ...(p.elevation !== undefined && Number.isFinite(p.elevation) ? { elevation: p.elevation } : {}),
        description: `${name} vertex ${index + 1}`,
      };
      points.push(vertex);
      counts.points += 1;
      return vertex;
    };

    const segments = closed.segments;
    const segPoints: Array<{ from: SurveyPoint; to: SurveyPoint }> = [];
    for (let s = 0; s < segments.length; s += 1) {
      const seg = segments[s];
      let from = vertices[vertices.length - 1];
      if (s === 0) {
        from = addVertex(seg.start, vertices.length);
        vertices.push(from);
      }
      let to: SurveyPoint;
      const isClosing =
        s === segments.length - 1 && pointsCoincident(seg.end, segments[0].start, 1e-6);
      if (isClosing) {
        to = vertices[0];
      } else {
        to = addVertex(seg.end, vertices.length);
        vertices.push(to);
      }
      segPoints.push({ from, to });
    }

    const calls: BoundaryFileCall[] = [];
    segments.forEach((seg, segIndex) => {
      const { from, to } = segPoints[segIndex];
      const start = { northing: from.northing, easting: from.easting };
      const end = { northing: to.northing, easting: to.easting };
      const lineId = `${idPrefix}-line-${parcelIndex + 1}-${segIndex + 1}`;
      const callId = `${idPrefix}-call-${parcelIndex + 1}-${segIndex + 1}`;
      if (seg.kind === 'curve') {
        const rotation = seg.rotation === 'cw' ? 'cw' : 'ccw';
        const info = arcInfo(start, end, seg.radius, rotation);
        const arcLength = seg.length ?? info?.arcLength ?? 0;
        const chordDistance = planDistance(start, end);
        const chordBearing = bearingString(start, end);
        const direction: 'left' | 'right' = rotation === 'ccw' ? 'left' : 'right';
        const line: SurveyLine = {
          id: lineId,
          from: from.pointNumber,
          to: to.pointNumber,
          fromPt: { x: start.easting, y: start.northing, z: from.elevation ?? 0 },
          toPt: { x: end.easting, y: end.northing, z: to.elevation ?? 0 },
          type: 'parcel',
          isCurve: true,
          isCircle: false,
          curveRadius: seg.radius,
          arcLength,
          curveDirection: direction,
          chordBearing,
          chordDistance,
          bearing: chordBearing,
          distance: chordDistance.toFixed(3),
        };
        lines.push(line);
        calls.push({
          id: callId,
          from: from.pointNumber,
          to: to.pointNumber,
          bearing: chordBearing,
          distance: chordDistance.toFixed(3),
          isCurve: true,
          curveRadius: seg.radius,
          arcLength,
          chordBearing,
          chordDistance,
          curveDirection: direction,
        });
        counts.curves += 1;
        counts.lines += 1;
      } else {
        const distance = planDistance(start, end);
        const bearing = bearingString(start, end);
        const line: SurveyLine = {
          id: lineId,
          from: from.pointNumber,
          to: to.pointNumber,
          fromPt: { x: start.easting, y: start.northing, z: from.elevation ?? 0 },
          toPt: { x: end.easting, y: end.northing, z: to.elevation ?? 0 },
          type: 'parcel',
          bearing,
          distance: distance.toFixed(3),
        };
        lines.push(line);
        calls.push({
          id: callId,
          from: from.pointNumber,
          to: to.pointNumber,
          bearing,
          distance: distance.toFixed(3),
        });
        counts.lines += 1;
      }
    });

    boundaryFiles.push({
      id: `${idPrefix}-boundary-${parcelIndex + 1}`,
      name,
      createdAt,
      calls,
      ...(opts.sourceFileName ? { sourceFileName: opts.sourceFileName, sourceFormat: 'landxml' as const } : {}),
    });
    counts.parcels += 1;
  });

  if (closedCount > 0) {
    warnings.push({
      code: 'parcel_closed',
      message: 'Open parcel geometry was closed with an added Line segment.',
      count: closedCount,
    });
  }
  if (counts.skipped > 0) {
    warnings.push({
      code: 'invalid_parcel',
      message: 'Parcels without valid segments were skipped.',
      count: counts.skipped,
    });
  }
  return { boundaryFiles, lines, points, warnings, counts };
}
