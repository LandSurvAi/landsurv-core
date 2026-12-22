import type { RawObservation } from '../../services/rawReplay/types';

/** Minimal observation shape used by both the 2D preview and 3D scene. */
export interface TraceGapObservation {
  sequence: number;
  setupId: string;
  kind: RawObservation['kind'];
  easting?: number;
  northing?: number;
  description?: string;
}

const FEATURE_LENGTH_RATIO = 3.5;
const EXTREME_LENGTH_RATIO = 8;
const EXTREME_SPAN_FRACTION = 0.01;
const LOCAL_WINDOW = 6;

const median = (values: readonly number[]): number => {
  const sorted = values.filter(value => value > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
};

/**
 * Reduce a field description to its feature grouping. Dimensions and units
 * vary along the same feature ("CL 9' DRW" vs "CL 10' DRW"), while codes like
 * DRW, EP, CL, or FL identify the feature being surveyed.
 */
const traceFeatureKey = (description?: string): string => (
  (description ?? '')
    .toLowerCase()
    .replace(/\d+(?:\.\d+)?/g, ' ')
    .replace(/\b(?:ft|feet|foot|in|inch|inches|m|cm|mm|yd|yards?)\b/g, ' ')
    .replace(/[^a-z]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
);

/**
 * Return the sequence numbers of observations whose incoming trace segment
 * should be skipped. The trace is intentionally allowed to contain many
 * separate runs: a surveyor walking between a driveway edge and a road
 * centerline is not drawing a survey line during that walk.
 *
 * The decision is conservative:
 * - a new instrument setup always starts a new run;
 * - a long segment that also crosses a description/kind grouping is treated
 *   as travel;
 * - an extreme distance outlier is treated as travel even when descriptions
 *   are unchanged.
 *
 * Local cadence is the median of nearby segment lengths, so a long shot in a
 * survey with naturally long legs is not mistaken for a walk.
 */
export function findTraceGapBreaks(
  observations: readonly TraceGapObservation[],
): Set<number> {
  const breaks = new Set<number>();
  const located = observations.filter(observation => (
    observation.easting != null && observation.northing != null
  ));
  if (located.length < 2) return breaks;

  const lengths: number[] = [];
  for (let i = 1; i < located.length; i++) {
    const previous = located[i - 1];
    const current = located[i];
    lengths.push(Math.hypot(
      current.easting! - previous.easting!,
      current.northing! - previous.northing!,
    ));
  }

  const globalMedian = median(lengths);
  const featureKeys = located.map(observation => traceFeatureKey(observation.description));

  let minEasting = Number.POSITIVE_INFINITY;
  let maxEasting = Number.NEGATIVE_INFINITY;
  let minNorthing = Number.POSITIVE_INFINITY;
  let maxNorthing = Number.NEGATIVE_INFINITY;
  for (const observation of located) {
    minEasting = Math.min(minEasting, observation.easting!);
    maxEasting = Math.max(maxEasting, observation.easting!);
    minNorthing = Math.min(minNorthing, observation.northing!);
    maxNorthing = Math.max(maxNorthing, observation.northing!);
  }
  const span = Math.hypot(maxEasting - minEasting, maxNorthing - minNorthing);

  for (let i = 1; i < located.length; i++) {
    const previous = located[i - 1];
    const current = located[i];
    const length = lengths[i - 1];

    // Moving the instrument is a real traverse, not a survey trace segment;
    // the separate traverse line layer already represents that move.
    if (previous.setupId !== current.setupId) {
      breaks.add(current.sequence);
      continue;
    }
    if (!(length > 0)) continue;

    const segmentIndex = i - 1;
    const previousMedian = median(
      lengths.slice(Math.max(0, segmentIndex - LOCAL_WINDOW), segmentIndex),
    );
    const nextMedian = median(
      lengths.slice(
        segmentIndex + 1,
        Math.min(lengths.length, segmentIndex + 1 + LOCAL_WINDOW),
      ),
    );
    // Feature transitions often change cadence: short driveway edges followed
    // by long road-centerline legs. Compare against the tighter adjacent
    // cadence so the walk is not hidden by the new feature's longer shots.
    const nearbyMedian = previousMedian > 0 && nextMedian > 0
      ? Math.min(previousMedian, nextMedian)
      : (previousMedian || nextMedian || globalMedian);
    // For a same-feature outlier, compare with the immediate neighbors only.
    // A wider window can mistake the tail of a new, longer-cadence feature
    // for a walk because the old short cadence is still in that window.
    const immediatePrevious = segmentIndex > 0 ? lengths[segmentIndex - 1] : 0;
    const immediateNext = segmentIndex + 1 < lengths.length ? lengths[segmentIndex + 1] : 0;
    const outlierMedian = Math.max(immediatePrevious, immediateNext) || nearbyMedian;
    if (!(nearbyMedian > 0)) continue;

    const lengthRatio = length / nearbyMedian;
    const outlierRatio = outlierMedian > 0 ? length / outlierMedian : Number.POSITIVE_INFINITY;
    const globalRatio = globalMedian > 0 ? length / globalMedian : Number.POSITIVE_INFINITY;

    const previousKey = featureKeys[i - 1];
    const currentKey = featureKeys[i];
    const descriptionChanged = previousKey !== ''
      && currentKey !== ''
      && previousKey !== currentKey;
    const kindChanged = previous.kind !== current.kind
      && previous.kind !== 'unknown'
      && current.kind !== 'unknown';

    const featureGap = (descriptionChanged || kindChanged)
      && lengthRatio >= FEATURE_LENGTH_RATIO;
    const extremeGap = outlierRatio >= EXTREME_LENGTH_RATIO
      && globalRatio >= 3
      && length >= span * EXTREME_SPAN_FRACTION;

    if (featureGap || extremeGap) breaks.add(current.sequence);
  }

  return breaks;
}
