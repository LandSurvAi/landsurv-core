/**
 * Plan geometry helpers for LandXML segments and parcels.
 * All coordinates are (easting, northing) in project units.
 */
import type { LandXmlPoint, LandXmlSegment } from './types.ts';

export interface PlanPoint {
  northing: number;
  easting: number;
}

export function isFinitePoint(p: LandXmlPoint | null | undefined): p is LandXmlPoint {
  return !!p && Number.isFinite(p.northing) && Number.isFinite(p.easting);
}

/** Format a number for XML text/attributes without trailing zeros or exponent noise. */
export function formatCoordNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (value === 0) return '0';
  const rounded = Math.round(value * 1e9) / 1e9;
  return String(rounded);
}

export function pointText(p: LandXmlPoint): string {
  const parts = [formatCoordNumber(p.northing), formatCoordNumber(p.easting)];
  if (p.elevation !== undefined && Number.isFinite(p.elevation)) {
    parts.push(formatCoordNumber(p.elevation));
  }
  return parts.join(' ');
}

export function planDistance(a: PlanPoint, b: PlanPoint): number {
  return Math.hypot(b.easting - a.easting, b.northing - a.northing);
}

export function pointsCoincident(a: PlanPoint, b: PlanPoint, eps = 1e-6): boolean {
  return planDistance(a, b) <= eps;
}

export function normalizeAnglePositive(angle: number): number {
  const twoPi = Math.PI * 2;
  let a = angle % twoPi;
  if (a < 0) a += twoPi;
  return a;
}

/** Azimuth clockwise from north, in radians (0..2π). */
export function azimuthFromNorth(from: PlanPoint, to: PlanPoint): number {
  const dE = to.easting - from.easting;
  const dN = to.northing - from.northing;
  let az = Math.atan2(dE, dN);
  if (az < 0) az += Math.PI * 2;
  return az;
}

/** Surveyor quadrant bearing string, for example N 45°30'00" E. */
export function bearingString(from: PlanPoint, to: PlanPoint): string {
  const az = azimuthFromNorth(from, to);
  const degrees = (az * 180) / Math.PI;
  let q1 = 'N';
  let q2 = 'E';
  let angle: number;
  if (degrees >= 0 && degrees < 90) {
    angle = degrees;
  } else if (degrees < 180) {
    q1 = 'S';
    angle = 180 - degrees;
  } else if (degrees < 270) {
    q1 = 'S';
    q2 = 'W';
    angle = degrees - 180;
  } else {
    q2 = 'W';
    angle = 360 - degrees;
  }
  let deg = Math.floor(angle);
  const minFull = (angle - deg) * 60;
  let min = Math.floor(minFull);
  let sec = Math.round((minFull - min) * 60);
  if (sec >= 60) {
    sec = 0;
    min += 1;
  }
  if (min >= 60) {
    min = 0;
    deg += 1;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${q1} ${deg}°${pad(min)}'${pad(sec)}" ${q2}`;
}

export interface ArcInfo {
  center: PlanPoint;
  delta: number;
  arcLength: number;
  chord: number;
}

/** Central angle between two points on a circle, in the direction of travel. */
function centralAngle(
  center: PlanPoint,
  start: PlanPoint,
  end: PlanPoint,
  rotation: 'cw' | 'ccw',
): number {
  const t1 = Math.atan2(start.northing - center.northing, start.easting - center.easting);
  const t2 = Math.atan2(end.northing - center.northing, end.easting - center.easting);
  if (rotation === 'ccw') {
    return normalizeAnglePositive(t2 - t1);
  }
  return normalizeAnglePositive(t1 - t2);
}

/**
 * Resolve the center, central angle and arc length for a start/end/radius/rotation
 * specification. Returns null when the geometry is invalid (radius too small for
 * the chord or zero chord).
 */
export function arcInfo(
  start: PlanPoint,
  end: PlanPoint,
  radius: number,
  rotation: 'cw' | 'ccw',
): ArcInfo | null {
  if (!(radius > 0) || !Number.isFinite(radius)) return null;
  const dx = end.easting - start.easting;
  const dy = end.northing - start.northing;
  const chord = Math.hypot(dx, dy);
  if (!(chord > 1e-12) || chord > 2 * radius + 1e-6) return null;
  const h = Math.sqrt(Math.max(0, radius * radius - (chord / 2) * (chord / 2)));
  const midE = start.easting + dx / 2;
  const midN = start.northing + dy / 2;
  // Right-hand normal of the chord in (east, north) coordinates is (dy, -dx).
  const side = rotation === 'cw' ? 1 : -1;
  const center: PlanPoint = {
    easting: midE + (side * h * dy) / chord,
    northing: midN + (side * h * -dx) / chord,
  };
  const delta = centralAngle(center, start, end, rotation);
  if (!(delta > 1e-12)) return null;
  return { center, delta, arcLength: radius * delta, chord };
}

/** Resolve center for a curve segment, computing it from start/end/radius when absent. */
export function resolveCurveCenter(segment: {
  start: PlanPoint;
  end: PlanPoint;
  center?: PlanPoint;
  radius: number;
  rotation: 'cw' | 'ccw';
}): PlanPoint | null {
  if (isFinitePoint(segment.center as LandXmlPoint)) {
    return segment.center as PlanPoint;
  }
  const info = arcInfo(segment.start, segment.end, segment.radius, segment.rotation);
  return info ? info.center : null;
}

export function segmentLength(segment: LandXmlSegment): number {
  if (segment.kind === 'line') {
    return planDistance(segment.start, segment.end);
  }
  if (segment.length !== undefined && Number.isFinite(segment.length) && segment.length > 0) {
    return segment.length;
  }
  const info = arcInfo(segment.start, segment.end, segment.radius, segment.rotation);
  return info ? info.arcLength : planDistance(segment.start, segment.end);
}

/**
 * Plan area enclosed by a closed loop of line/arc segments. Uses the shoelace
 * sum of the segment endpoints plus the signed circular-segment area of each arc.
 */
export function parcelArea(segments: LandXmlSegment[]): number {
  if (segments.length < 2) return 0;
  let shoelace = 0;
  for (const s of segments) {
    shoelace += s.start.easting * s.end.northing - s.end.easting * s.start.northing;
  }
  const orientation = shoelace >= 0 ? 1 : -1;
  let arcArea = 0;
  for (const s of segments) {
    if (s.kind !== 'curve') continue;
    const info = arcInfo(s.start, s.end, s.radius, s.rotation);
    const delta =
      info?.delta ??
      (s.delta !== undefined && Number.isFinite(s.delta) ? s.delta : undefined);
    if (delta === undefined) continue;
    const segArea = 0.5 * s.radius * s.radius * (delta - Math.sin(delta));
    arcArea += (s.rotation === 'ccw' ? 1 : -1) * segArea;
  }
  return Math.abs(shoelace / 2 + orientation * arcArea);
}

/**
 * Close a LandXML parcel loop. LandXML parcels are closed implicitly; when the
 * last segment does not end at the first segment start, a closing Line is added.
 */
export function closeParcelSegments(segments: LandXmlSegment[]): {
  segments: LandXmlSegment[];
  closedBy: number;
} {
  if (segments.length === 0) return { segments: [], closedBy: 0 };
  const first = segments[0].start;
  const last = segments[segments.length - 1].end;
  if (pointsCoincident(first, last)) return { segments, closedBy: 0 };
  return {
    segments: [...segments, { kind: 'line', start: last, end: first }],
    closedBy: 1,
  };
}
