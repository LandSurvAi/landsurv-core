import { useEffect } from 'react';
import { calcStore } from '../services/calcStore.ts';
import type { TimelineIcon } from '../utils/timeline/types.ts';
import { calcCategoryMeta, calcTotals, formatCalcNumber } from '../utils/calc.ts';

export type CalcTimelineRecord = (
  label: string,
  icon: TimelineIcon,
  detail?: string,
  /** Links the step to its Calc so suppression can hide the take-off. */
  calcId?: string,
) => void;

/**
 * Put every saved Calc object on the feature timeline.
 *
 * Calcs can be saved from the AREA summary, the Calc panel, or its floating
 * A2UI window, so this observes the store's creation channel instead of each
 * button. A Calc is a take-off, not new geometry, so it is a zero-delta event.
 * `record` carries the caller's timeline gate, so a hidden timeline still
 * suppresses the entry like every other action.
 */
export function useCalcTimelineRecording(record: CalcTimelineRecord): void {
  useEffect(() => calcStore.onCreated(calc => {
    const areas = calc.areas.length;
    const meta = calcCategoryMeta(calc.category);
    record(
      `Created Calc — ${calc.name}`,
      'calc',
      `${meta.label} · ${areas} ${areas === 1 ? 'area' : 'areas'} · ${formatCalcNumber(calcTotals([calc]).totalSqFt, 0)} sq ft`,
      calc.id,
    );
  }), [record]);
}
