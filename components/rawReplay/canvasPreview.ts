import { RAW_UNIT_TO_LINEAR_UNIT, type RawSurvey } from '../../services/rawReplay/types';
import type { SurveyLine, SurveyPoint } from '../../types';
import { convertLinearUnits, type LinearUnit } from '../../utils/linearUnits';
import { findTraceGapBreaks } from './traceGaps';

export interface RawReplayCanvasFocus {
  easting: number;
  northing: number;
}

export interface RawReplayCanvasPreview {
  points: SurveyPoint[];
  lines: SurveyLine[];
  focus: RawReplayCanvasFocus | null;
}

export const EMPTY_RAW_REPLAY_CANVAS_PREVIEW: RawReplayCanvasPreview = {
  points: [],
  lines: [],
  focus: null,
};

const TRACE_COLOR = '#ff0000';
const TRAVERSE_COLOR = '#fbbf24';

interface BuildRawReplayCanvasPreviewOptions {
  survey: RawSurvey;
  playhead: number;
  showSurveyLines: boolean;
  showTraverse: boolean;
  projectUnit: LinearUnit;
}

/**
 * Map the replay's current progress into project-coordinate canvas geometry.
 * Only observations through the playhead are drawn; the 3D scene and the 2D
 * canvas therefore advance from the same source of truth.
 */
export function buildRawReplayCanvasPreview({
  survey,
  playhead,
  showSurveyLines,
  showTraverse,
  projectUnit,
}: BuildRawReplayCanvasPreviewOptions): RawReplayCanvasPreview {
  const observations = survey.observations;
  if (observations.length === 0) return EMPTY_RAW_REPLAY_CANVAS_PREVIEW;

  const rawIndex = Number.isFinite(playhead) ? Math.floor(playhead) : 0;
  const index = Math.max(0, Math.min(rawIndex, observations.length - 1));
  const convert = (value: number) => convertLinearUnits(
    value,
    RAW_UNIT_TO_LINEAR_UNIT[survey.job.units],
    projectUnit,
  );

  const reached = observations
    .slice(0, index + 1)
    .filter(observation => observation.easting != null && observation.northing != null);

  const pointsByNumber = new Map<string, SurveyPoint>();
  for (const observation of reached) {
    const easting = observation.easting;
    const northing = observation.northing;
    if (easting == null || northing == null) continue;
    const pointNumber = observation.pointNumber?.trim() || `RR-${observation.sequence}`;
    pointsByNumber.set(pointNumber, {
      pointNumber,
      easting: convert(easting),
      northing: convert(northing),
      elevation: observation.elevation != null ? convert(observation.elevation) : undefined,
      description: observation.description || undefined,
    });
  }

  const lines: SurveyLine[] = [];
  const traceGapBreaks = showSurveyLines ? findTraceGapBreaks(observations) : null;

  if (showSurveyLines) {
    for (let i = 1; i < reached.length; i++) {
      const previous = reached[i - 1];
      const current = reached[i];
      if (
        previous.easting == null || previous.northing == null
        || current.easting == null || current.northing == null
      ) continue;
      const fromEasting = convert(previous.easting);
      const fromNorthing = convert(previous.northing);
      const toEasting = convert(current.easting);
      const toNorthing = convert(current.northing);
      if (Math.hypot(toEasting - fromEasting, toNorthing - fromNorthing) < 1e-9) continue;
      if (traceGapBreaks?.has(current.sequence)) continue;
      lines.push({
        id: `raw-replay-trace-${previous.sequence}-${current.sequence}`,
        from: `raw-replay-trace-${previous.sequence}-from`,
        to: `raw-replay-trace-${current.sequence}-to`,
        fromPt: {
          x: fromEasting,
          y: fromNorthing,
          z: previous.elevation != null ? convert(previous.elevation) : 0,
        },
        toPt: {
          x: toEasting,
          y: toNorthing,
          z: current.elevation != null ? convert(current.elevation) : 0,
        },
        color: TRACE_COLOR,
      });
    }
  }

  if (showTraverse) {
    const reachedSetupIds = new Set(reached.map(observation => observation.setupId));
    const setups = survey.setups
      .filter(setup => (
        reachedSetupIds.has(setup.id)
        && setup.easting != null
        && setup.northing != null
      ))
      .sort((a, b) => a.sequence - b.sequence);

    for (let i = 1; i < setups.length; i++) {
      const previous = setups[i - 1];
      const current = setups[i];
      const fromEasting = convert(previous.easting!);
      const fromNorthing = convert(previous.northing!);
      const toEasting = convert(current.easting!);
      const toNorthing = convert(current.northing!);
      if (Math.hypot(toEasting - fromEasting, toNorthing - fromNorthing) < 1e-9) continue;
      lines.push({
        id: `raw-replay-traverse-${previous.id}-${current.id}`,
        from: `raw-replay-traverse-${previous.id}-from`,
        to: `raw-replay-traverse-${current.id}-to`,
        fromPt: {
          x: fromEasting,
          y: fromNorthing,
          z: previous.elevation != null ? convert(previous.elevation) : 0,
        },
        toPt: {
          x: toEasting,
          y: toNorthing,
          z: current.elevation != null ? convert(current.elevation) : 0,
        },
        color: TRAVERSE_COLOR,
      });
    }
  }

  const currentObservation = observations[index];
  const focusObservation = currentObservation?.easting != null && currentObservation?.northing != null
    ? currentObservation
    : reached[reached.length - 1];
  const focus = focusObservation?.easting != null && focusObservation?.northing != null
    ? {
        easting: convert(focusObservation.easting),
        northing: convert(focusObservation.northing),
      }
    : null;

  return {
    points: [...pointsByNumber.values()],
    lines,
    focus,
  };
}
