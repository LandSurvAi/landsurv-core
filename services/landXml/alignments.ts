/**
 * LandXML simple alignments (Phase 1A): Centerline PIs + fillet radii <->
 * LandXML horizontal lines and circular arcs with begin/end stations.
 */
import type { Centerline, CenterlinePI } from '../../types.ts';
import type {
  LandXmlAlignment,
  LandXmlCurveSegment,
  LandXmlIssueCount,
  LandXmlLineSegment,
  LandXmlPoint,
  LandXmlSegment,
} from './types.ts';
import {
  arcInfo,
  normalizeAnglePositive,
  planDistance,
  pointsCoincident,
} from './geometry.ts';

const EPS = 1e-9;

export interface CenterlineToAlignmentResult {
  alignment: LandXmlAlignment | null;
  warnings: LandXmlIssueCount[];
}

interface Vec2 {
  easting: number;
  northing: number;
}

function unitVector(from: LandXmlPoint, to: LandXmlPoint): Vec2 | null {
  const dE = to.easting - from.easting;
  const dN = to.northing - from.northing;
  const len = Math.hypot(dE, dN);
  if (!(len > EPS)) return null;
  return { easting: dE / len, northing: dN / len };
}

/**
 * Convert a Centerline (PIs with optional curveRadius) into a LandXML alignment.
 * Fillet geometry: tangent length T = R * tan(Δ/2), PC = PI - T*u_in, PT = PI + T*u_out.
 */
export function centerlineToLandXmlAlignment(
  centerline: Centerline,
  opts: { name?: string } = {},
): CenterlineToAlignmentResult {
  const warnings = new Map<string, LandXmlIssueCount>();
  const addWarning = (code: string, message: string, count = 1) => {
    const existing = warnings.get(code);
    if (existing) existing.count += count;
    else warnings.set(code, { code, message, count });
  };

  const pis = (centerline.pis ?? []).filter(
    (p) => Number.isFinite(p.northing) && Number.isFinite(p.easting),
  );
  if (pis.length < 2) {
    addWarning('alignment_too_short', 'Centerlines need at least 2 finite PIs to export.');
    return { alignment: null, warnings: Array.from(warnings.values()) };
  }
  if (pis.length < (centerline.pis ?? []).length) {
    addWarning('invalid_pi', 'PIs with non-finite coordinates were skipped.');
  }

  const staStart = Number.isFinite(centerline.beginStation) ? centerline.beginStation : 0;
  if (pis[0].curveRadius !== undefined && pis[0].curveRadius > 0) {
    addWarning('endpoint_radius_ignored', 'Curve radii on the first or last PI cannot be filleted.');
  }
  let station = staStart;
  const segments: LandXmlSegment[] = [];
  let current: LandXmlPoint = { northing: pis[0].northing, easting: pis[0].easting };
  let skippedCurves = 0;

  const pushLine = (target: LandXmlPoint) => {
    const length = planDistance(current, target);
    if (length <= EPS) return;
    const seg: LandXmlLineSegment = {
      kind: 'line',
      start: current,
      end: target,
      staStart: station,
      length,
    };
    segments.push(seg);
    station += length;
    current = target;
  };

  for (let i = 1; i < pis.length; i += 1) {
    const pi = pis[i];
    const isInterior = i < pis.length - 1;
    const radius = isInterior ? pi.curveRadius : undefined;
    if (!isInterior && pi.curveRadius !== undefined && pi.curveRadius > 0) {
      addWarning('endpoint_radius_ignored', 'Curve radii on the first or last PI cannot be filleted.');
    }

    if (isInterior && typeof radius === 'number' && Number.isFinite(radius) && radius > 0) {
      const prev = pis[i - 1];
      const next = pis[i + 1];
      const uIn = unitVector(
        { northing: prev.northing, easting: prev.easting },
        { northing: pi.northing, easting: pi.easting },
      );
      const uOut = unitVector(
        { northing: pi.northing, easting: pi.easting },
        { northing: next.northing, easting: next.easting },
      );
      if (uIn && uOut) {
        const dot = Math.max(-1, Math.min(1, uIn.easting * uOut.easting + uIn.northing * uOut.northing));
        const deflection = Math.acos(dot);
        const tangent = radius * Math.tan(deflection / 2);
        const dPrev = planDistance(
          { easting: prev.easting, northing: prev.northing },
          { easting: pi.easting, northing: pi.northing },
        );
        const dNext = planDistance(
          { easting: pi.easting, northing: pi.northing },
          { easting: next.easting, northing: next.northing },
        );
        if (deflection > EPS && deflection < Math.PI - 1e-6 && tangent <= dPrev + 1e-9 && tangent <= dNext + 1e-9) {
          const pc: LandXmlPoint = {
            northing: pi.northing - tangent * uIn.northing,
            easting: pi.easting - tangent * uIn.easting,
          };
          const pt: LandXmlPoint = {
            northing: pi.northing + tangent * uOut.northing,
            easting: pi.easting + tangent * uOut.easting,
          };
          pushLine(pc);
          const cross = uIn.easting * uOut.northing - uIn.northing * uOut.easting;
          const rotation: 'cw' | 'ccw' = cross > 0 ? 'ccw' : 'cw';
          const info = arcInfo(pc, pt, radius, rotation);
          if (info) {
            const curve: LandXmlCurveSegment = {
              kind: 'curve',
              start: pc,
              end: pt,
              center: info.center,
              radius,
              rotation,
              length: info.arcLength,
              chord: info.chord,
              delta: info.delta,
              staStart: station,
            };
            segments.push(curve);
            station += info.arcLength;
            current = pt;
            continue;
          }
          addWarning('invalid_curve', 'A PI fillet could not be constructed and was replaced by straight tangents.');
          skippedCurves += 1;
        } else {
          addWarning('curve_radius_too_large', 'A curve radius does not fit its adjacent tangents and was ignored.');
          skippedCurves += 1;
        }
      } else {
        skippedCurves += 1;
      }
    }

    pushLine({ northing: pi.northing, easting: pi.easting });
  }

  if (segments.length === 0) {
    addWarning('alignment_too_short', 'Centerline geometry produced no segments.');
    return { alignment: null, warnings: Array.from(warnings.values()) };
  }

  void skippedCurves;
  const alignment: LandXmlAlignment = {
    name: (opts.name ?? centerline.name ?? '').trim() || 'Centerline',
    staStart,
    length: station - staStart,
    coordGeom: segments,
  };
  return { alignment, warnings: Array.from(warnings.values()) };
}

export interface ImportLandXmlAlignmentOptions {
  existingNames?: Iterable<string>;
  startPointNumber?: number;
  idFactory?: () => string;
}

export interface ImportLandXmlAlignmentResult {
  centerline: Centerline | null;
  warnings: LandXmlIssueCount[];
}

function tangentAt(
  center: { easting: number; northing: number },
  point: { easting: number; northing: number },
  rotation: 'cw' | 'ccw',
): Vec2 | null {
  const rE = point.easting - center.easting;
  const rN = point.northing - center.northing;
  const len = Math.hypot(rE, rN);
  if (!(len > EPS)) return null;
  // Rotate the radius by +90 degrees for a counter-clockwise arc, -90 for clockwise.
  const sign = rotation === 'ccw' ? 1 : -1;
  return { easting: (-rN / len) * sign, northing: (rE / len) * sign };
}

/**
 * Convert a LandXML alignment (horizontal Line/Curve segments) back to a
 * Centerline. Each arc becomes the PI at the intersection of its tangents
 * with curveRadius = arc radius; each tangency vertex without an arc becomes a
 * plain PI.
 */
export function landXmlAlignmentToCenterline(
  alignment: LandXmlAlignment,
  opts: ImportLandXmlAlignmentOptions = {},
): ImportLandXmlAlignmentResult {
  const warnings: LandXmlIssueCount[] = [];
  const segments = (alignment.coordGeom ?? []).filter(
    (seg) =>
      Number.isFinite(seg.start?.northing) &&
      Number.isFinite(seg.start?.easting) &&
      Number.isFinite(seg.end?.northing) &&
      Number.isFinite(seg.end?.easting),
  );
  if (segments.length === 0) {
    warnings.push({
      code: 'empty_alignment',
      message: 'Alignment has no valid horizontal segments.',
      count: 1,
    });
    return { centerline: null, warnings };
  }

  const rawPis: Array<{ northing: number; easting: number; curveRadius?: number }> = [];
  const addPi = (pt: { northing: number; easting: number }, curveRadius?: number) => {
    const last = rawPis[rawPis.length - 1];
    if (last && pointsCoincident(last, pt, 1e-6)) {
      if (curveRadius !== undefined) last.curveRadius = curveRadius;
      return;
    }
    rawPis.push({
      northing: pt.northing,
      easting: pt.easting,
      ...(curveRadius !== undefined ? { curveRadius } : {}),
    });
  };

  addPi(segments[0].start);

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const next = segments[i + 1];
    if (seg.kind === 'line') {
      if (next && next.kind === 'curve') continue; // line end is the PC of the next curve
      addPi(seg.end);
      continue;
    }
    // Curve segment -> reconstruct the PI from its tangents.
    const rotation = seg.rotation === 'cw' ? 'cw' : 'ccw';
    const info = arcInfo(seg.start, seg.end, seg.radius, rotation);
    const center = seg.center ?? info?.center;
    if (!center) {
      warnings.push({
        code: 'invalid_curve',
        message: 'A curve without center or valid radius was skipped.',
        count: 1,
      });
      continue;
    }
    let delta = info?.delta ?? seg.delta;
    if (delta === undefined) {
      const t1 = Math.atan2(seg.start.northing - center.northing, seg.start.easting - center.easting);
      const t2 = Math.atan2(seg.end.northing - center.northing, seg.end.easting - center.easting);
      delta =
        rotation === 'ccw'
          ? normalizeAnglePositive(t2 - t1)
          : normalizeAnglePositive(t1 - t2);
    }
    const uIn = tangentAt(center, seg.start, rotation);
    if (!uIn || delta === undefined || !(delta > EPS) || delta >= Math.PI - 1e-6) {
      warnings.push({
        code: 'invalid_curve',
        message: 'A curve with an unsupported deflection or degenerate geometry was skipped.',
        count: 1,
      });
      continue;
    }
    const tangent = seg.radius * Math.tan(delta / 2);
    const pi = {
      northing: seg.start.northing + tangent * uIn.northing,
      easting: seg.start.easting + tangent * uIn.easting,
    };
    addPi(pi, seg.radius);
  }

  // A trailing curve's end point is the final PI (PT).
  const lastSeg = segments[segments.length - 1];
  if (lastSeg.kind === 'curve') addPi(lastSeg.end);

  if (rawPis.length < 2) {
    warnings.push({
      code: 'alignment_too_short',
      message: 'Alignment has fewer than 2 PIs after import.',
      count: 1,
    });
    return { centerline: null, warnings };
  }

  const taken = new Set<string>();
  for (const n of opts.existingNames ?? []) taken.add(String(n).toLowerCase());
  const baseName = (alignment.name ?? '').trim() || 'Imported Alignment';
  let name = baseName;
  if (taken.has(name.toLowerCase())) {
    name = `${baseName} (imported)`;
    let n = 2;
    while (taken.has(name.toLowerCase())) {
      name = `${baseName} (imported ${n})`;
      n += 1;
    }
  }

  const startNumber = opts.startPointNumber ?? 1;
  const idFactory = opts.idFactory ?? (() => `cl-import-xml-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`);
  const centerlineId = idFactory();
  const pis: CenterlinePI[] = rawPis.map((pi, index) => ({
    id: `${centerlineId}-pi-${index + 1}`,
    pointNumber: String(startNumber + index),
    northing: pi.northing,
    easting: pi.easting,
    ...(pi.curveRadius !== undefined ? { curveRadius: pi.curveRadius } : {}),
  }));

  const centerline: Centerline = {
    id: centerlineId,
    name,
    beginStation: Number.isFinite(alignment.staStart) ? alignment.staStart : 0,
    pis,
  };
  return { centerline, warnings };
}
