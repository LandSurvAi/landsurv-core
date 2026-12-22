import { Vector3 } from '@babylonjs/core/Maths/math.vector';

export type TraceDirectionArrowStyle = 'chevron' | 'arrow' | 'triangle';

export interface TraceDirectionArrowSource<TColor = unknown> {
  points: Vector3[];
  color: TColor;
  /**
   * Walk distance between the two shots bounding this source, in world/job
   * units. Auto-scale uses it instead of the source chord when present.
   */
  pointSpacing?: number;
}

export interface TraceDirectionArrowOptions {
  /** Distance between arrows along the trace, in scene/world units. */
  spacing: number;
  /** Base length of each arrow arm, in scene/world units. */
  armLength: number;
  /** Glyph shape. Defaults to a V-shaped chevron. */
  style?: TraceDirectionArrowStyle;
  /** User scale multiplier applied to every arrow arm. */
  scale?: number;
  /**
   * Size each arrow from the inverse of its local shot spacing. Tighter shots
   * produce larger arrows and wider shots produce smaller ones, relative to
   * the trace's median shot spacing.
   */
  autoScale?: boolean;
  /** Stop after this many arrows, regardless of how many line sources result. */
  maxArrows?: number;
  /**
   * Optional terrain sampler for every generated vertex. The Raw Replay scene
   * passes a TIN-backed mapper so arrow arms hug the ground like painted Xs.
   */
  drape?: (point: Vector3) => Vector3;
  /** Samples per arrow edge when draping. 1 emits only the endpoints. */
  drapeSegments?: number;
}

const MIN_SEGMENT = 1e-6;
const AUTO_SCALE_MIN = 0.6;
const AUTO_SCALE_MAX = 1.6;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const horizontalDistance = (a: Vector3, b: Vector3): number =>
  Math.hypot(b.x - a.x, b.z - a.z);

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
};

const sourceSpacing = <TColor>(source: TraceDirectionArrowSource<TColor>): number => {
  if (source.pointSpacing != null && Number.isFinite(source.pointSpacing) && source.pointSpacing > MIN_SEGMENT) {
    return source.pointSpacing;
  }
  if (source.points.length < 2) return 0;
  return horizontalDistance(source.points[0], source.points[source.points.length - 1]);
};

/**
 * Build arrow glyphs along a sequence of draped trace segments. Each arrow
 * points from the previous shot toward the next, so the glyphs read as the
 * surveyor's walking direction. Spacing is measured across the source
 * polylines, not per segment.
 *
 * When `drape` is supplied, each arm is resampled and every vertex is mapped
 * onto the terrain. That keeps a V on a ridge or slope from chording through
 * the ground instead of following it.
 */
export function buildTraceDirectionArrows<TColor>(
  sources: readonly TraceDirectionArrowSource<TColor>[],
  options: TraceDirectionArrowOptions,
): TraceDirectionArrowSource<TColor>[] {
  const spacing = Math.max(1e-3, options.spacing);
  const baseArmLength = Math.max(1e-3, options.armLength);
  const baseScale = clamp(options.scale ?? 1, 0.1, 4);
  const style = options.style ?? 'chevron';
  const maxArrows = Math.max(1, Math.round(options.maxArrows ?? 1200));
  const drapeSegments = Math.max(1, Math.min(16, Math.round(options.drapeSegments ?? 1)));
  const drape = options.drape;
  const arrows: TraceDirectionArrowSource<TColor>[] = [];

  const referenceSpacing = options.autoScale
    ? median(sources.map(sourceSpacing).filter(distance => distance > MIN_SEGMENT))
    : 0;

  const sampleEdge = (from: Vector3, to: Vector3): Vector3[] => {
    if (drapeSegments <= 1) {
      return drape ? [drape(from), drape(to)] : [from, to];
    }
    const points: Vector3[] = [];
    for (let index = 0; index <= drapeSegments; index += 1) {
      const point = Vector3.Lerp(from, to, index / drapeSegments);
      points.push(drape ? drape(point) : point);
    }
    return points;
  };

  let nextDistance = spacing / 2;
  let travelled = 0;
  let arrowCount = 0;
  let lastDirection = new Vector3(0, 0, 1);

  for (const source of sources) {
    const points = source.points;
    const localSpacing = sourceSpacing(source);
    const autoScale = options.autoScale
      && referenceSpacing > MIN_SEGMENT
      && localSpacing > MIN_SEGMENT
      ? clamp(referenceSpacing / localSpacing, AUTO_SCALE_MIN, AUTO_SCALE_MAX)
      : 1;
    const armLength = baseArmLength * baseScale * autoScale;

    for (let index = 1; index < points.length; index += 1) {
      const start = points[index - 1];
      const end = points[index];
      const delta = end.subtract(start);
      const length = delta.length();
      if (length < MIN_SEGMENT) continue;

      // Walking direction stays horizontal even when the trace climbs a slope.
      const flat = new Vector3(delta.x, 0, delta.z);
      if (flat.length() > MIN_SEGMENT) lastDirection = flat.normalize();
      const direction = lastDirection;
      const side = new Vector3(-direction.z, 0, direction.x);

      while (nextDistance <= travelled + length + 1e-7) {
        if (arrowCount >= maxArrows) return arrows;

        const t = Math.min(1, Math.max(0, (nextDistance - travelled) / length));
        const center = Vector3.Lerp(start, end, t);
        const pushEdge = (from: Vector3, to: Vector3) => {
          arrows.push({ points: sampleEdge(from, to), color: source.color });
        };

        if (style === 'arrow') {
          const tail = center.subtract(direction.scale(armLength * 0.5));
          const tip = center.add(direction.scale(armLength * 0.55));
          const headBack = tip.subtract(direction.scale(armLength * 0.58));
          const left = headBack.add(side.scale(armLength * 0.42));
          const right = headBack.subtract(side.scale(armLength * 0.42));
          pushEdge(tail, tip);
          pushEdge(left, tip);
          pushEdge(right, tip);
        } else if (style === 'triangle') {
          const tip = center.add(direction.scale(armLength * 0.55));
          const back = center.subtract(direction.scale(armLength * 0.45));
          const left = back.add(side.scale(armLength * 0.5));
          const right = back.subtract(side.scale(armLength * 0.5));
          pushEdge(tip, left);
          pushEdge(left, right);
          pushEdge(right, tip);
        } else {
          const tip = center.add(direction.scale(armLength * 0.6));
          const tail = center.subtract(direction.scale(armLength * 0.4));
          const left = tail.add(side.scale(armLength * 0.55));
          const right = tail.subtract(side.scale(armLength * 0.55));
          pushEdge(left, tip);
          pushEdge(right, tip);
        }

        arrowCount += 1;
        nextDistance += spacing;
      }

      travelled += length;
    }
  }

  return arrows;
}
