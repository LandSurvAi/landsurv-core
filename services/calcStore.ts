/**
 * calcStore — the shared model for Calc area take-offs.
 *
 * The AREA command publishes its live summary here, the A2UI Calc manager edits
 * Calc objects, and the canvas subscribes to draw visible take-offs. Nothing in
 * this store is written to localStorage: Calc objects travel in the `.lsvz`
 * project (SessionState.calcObjects), so one project's take-offs never leak
 * into another.
 */

import type { CalcArea, CalcCategory, CalcObject } from '../types.ts';
import type { AreaMeasurementItem } from '../utils/areaCommand.ts';
import {
  calcAreaFromMeasurement,
  calcCategoryMeta,
  createCalcObject,
  isCalcCategory,
  normalizeCalcArea,
  normalizeCalcObject,
} from '../utils/calc.ts';

export interface CalcStoreSnapshot {
  calcs: CalcObject[];
  /** Latest AREA command summary, ready to be saved as a new Calc. */
  currentMeasurements: CalcArea[];
  /** True while the AREA command is actively collecting picks. */
  measuring: boolean;
  /** Category selected in the AREA summary; styles the live hatch preview. */
  draftCategory: CalcCategory;
  /** Draw constant-size area value chips over visible Calc rings. */
  showLabels: boolean;
  selectedId: string | null;
}

export interface CreateCalcOptions {
  name?: string;
  category?: CalcCategory;
  notes?: string;
  color?: string;
  /** Explicit AREA rows. Omit to use the latest published AREA summary. */
  measurements?: AreaMeasurementItem[];
  /** Explicit normalized areas, used by tests and project import. */
  areas?: CalcArea[];
}

export interface CalcPatch {
  name?: string;
  category?: CalcCategory;
  color?: string;
  notes?: string;
  visible?: boolean;
  hatchPattern?: string;
  hatchScale?: number;
  hatchAngle?: number;
  hatchOpacity?: number;
}

function clampHatchScale(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(20, Math.max(0.05, value));
}

function clampHatchOpacity(value: number): number {
  if (!Number.isFinite(value)) return 0.38;
  return Math.min(1, Math.max(0.05, value));
}

function clampHatchAngle(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return ((value % 360) + 360) % 360;
}

const EMPTY_SNAPSHOT: CalcStoreSnapshot = {
  calcs: [],
  showLabels: true,
  currentMeasurements: [],
  measuring: false,
  draftCategory: 'other',
  selectedId: null,
};

class CalcStore {
  private snapshot: CalcStoreSnapshot = EMPTY_SNAPSHOT;
  private listeners = new Set<() => void>();
  private createdListeners = new Set<(calc: CalcObject) => void>();
  private sequence = 0;

  /** Stable snapshot for useSyncExternalStore. */
  getSnapshot = (): CalcStoreSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * Observe Calcs saved by the user, whichever surface saved them. Project
   * hydration and resets deliberately never emit: loading a project must not
   * fabricate creation history.
   */
  onCreated = (listener: (calc: CalcObject) => void): (() => void) => {
    this.createdListeners.add(listener);
    return () => {
      this.createdListeners.delete(listener);
    };
  };

  /** Mark whether an AREA session is live, which drives the canvas preview. */
  setMeasuring(measuring: boolean): void {
    if (this.snapshot.measuring === measuring) return;
    this.commit({ ...this.snapshot, measuring });
  }

  /** Category chosen in the AREA summary, mirrored so the preview matches it. */
  setDraftCategory(draftCategory: CalcCategory): void {
    if (this.snapshot.draftCategory === draftCategory || !isCalcCategory(draftCategory)) return;
    this.commit({ ...this.snapshot, draftCategory });
  }

  /** Publish the latest AREA summary so the Calc panel can save it. */
  setCurrentMeasurements(items: Array<AreaMeasurementItem> | Array<CalcArea>): void {
    const next = items
      .map(item => ('region' in item
        ? calcAreaFromMeasurement(item as AreaMeasurementItem)
        : normalizeCalcArea(item)))
      .filter((area): area is CalcArea => Boolean(area));
    if (JSON.stringify(next) === JSON.stringify(this.snapshot.currentMeasurements)) return;
    this.commit({ ...this.snapshot, currentMeasurements: next });
  }

  /** Save the latest (or explicitly supplied) AREA rows as a named Calc. */
  createFromMeasurements(options: CreateCalcOptions = {}): CalcObject | null {
    const areas = options.areas
      ? options.areas.map(normalizeCalcArea).filter((area): area is CalcArea => Boolean(area))
      : options.measurements
        ? options.measurements.map(calcAreaFromMeasurement)
        : [...this.snapshot.currentMeasurements];
    if (areas.length === 0) return null;

    // Area ids come from linework ids, so two identical selections can collide.
    const used = new Set<string>();
    const uniqueAreas = areas.map((area, index) => {
      const base = area.id || `calc-area-${index + 1}`;
      let id = base;
      let suffix = 2;
      while (used.has(id)) id = `${base}-${suffix++}`;
      used.add(id);
      return id === area.id ? area : { ...area, id };
    });

    const category = options.category && isCalcCategory(options.category) ? options.category : 'other';
    const meta = calcCategoryMeta(category);
    const sameCategory = this.snapshot.calcs.filter(calc => calc.category === category).length;
    const name = options.name?.trim() || `${meta.label} ${sameCategory + 1}`;

    this.sequence += 1;
    const calc = createCalcObject({
      id: `calc-${Date.now().toString(36)}-${this.sequence}`,
      name,
      category,
      color: options.color ?? meta.color,
      notes: options.notes,
      areas: uniqueAreas,
    });

    this.commit({
      ...this.snapshot,
      calcs: [...this.snapshot.calcs, calc],
      selectedId: calc.id,
    });
    for (const listener of [...this.createdListeners]) {
      try {
        listener(calc);
      } catch {
        /* a broken surface must never block the save */
      }
    }
    return calc;
  }

  updateCalc(id: string, patch: CalcPatch): void {
    let changed = false;
    const calcs = this.snapshot.calcs.map(calc => {
      if (calc.id !== id) return calc;
      const nextCategory = patch.category && isCalcCategory(patch.category) ? patch.category : calc.category;
      const previousMeta = calcCategoryMeta(calc.category);
      const nextMeta = calcCategoryMeta(nextCategory);
      // A category change repaints the object only when the user has not picked
      // an explicit custom colour for it.
      const color = patch.color
        ?? (nextCategory !== calc.category && calc.color === previousMeta.color ? nextMeta.color : calc.color);
      const name = patch.name === undefined ? calc.name : (patch.name.trim() ? patch.name : calc.name);
      const notes = patch.notes === undefined ? calc.notes : patch.notes;
      const visible = patch.visible === undefined ? calc.visible : patch.visible;
      // A category change repaints the hatch pattern only when the user has not
      // chosen an explicit pattern, mirroring the colour rule above.
      const hatchPattern = patch.hatchPattern === undefined
        ? (nextCategory !== calc.category
          && (calc.hatchPattern ?? previousMeta.hatchPattern) === previousMeta.hatchPattern
          ? nextMeta.hatchPattern
          : calc.hatchPattern)
        : (patch.hatchPattern.trim() || calc.hatchPattern || nextMeta.hatchPattern);
      const hatchScale = patch.hatchScale === undefined
        ? calc.hatchScale
        : clampHatchScale(patch.hatchScale);
      const hatchAngle = patch.hatchAngle === undefined
        ? calc.hatchAngle
        : clampHatchAngle(patch.hatchAngle);
      const hatchOpacity = patch.hatchOpacity === undefined
        ? calc.hatchOpacity
        : clampHatchOpacity(patch.hatchOpacity);
      if (
        nextCategory === calc.category
        && color === calc.color
        && name === calc.name
        && notes === calc.notes
        && visible === calc.visible
        && hatchPattern === calc.hatchPattern
        && hatchScale === calc.hatchScale
        && hatchAngle === calc.hatchAngle
        && hatchOpacity === calc.hatchOpacity
      ) {
        return calc;
      }
      changed = true;
      return {
        ...calc,
        name,
        category: nextCategory,
        color,
        notes,
        visible,
        hatchPattern,
        hatchScale,
        hatchAngle,
        hatchOpacity,
        updatedAt: new Date().toISOString(),
      };
    });
    if (!changed) return;
    this.commit({ ...this.snapshot, calcs });
  }

  removeCalc(id: string): void {
    const calcs = this.snapshot.calcs.filter(calc => calc.id !== id);
    if (calcs.length === this.snapshot.calcs.length) return;
    this.commit({
      ...this.snapshot,
      calcs,
      selectedId: this.snapshot.selectedId === id ? (calcs[0]?.id ?? null) : this.snapshot.selectedId,
    });
  }

  removeArea(calcId: string, areaId: string): void {
    let changed = false;
    const calcs = this.snapshot.calcs.map(calc => {
      if (calc.id !== calcId) return calc;
      const areas = calc.areas.filter(area => area.id !== areaId);
      if (areas.length === calc.areas.length) return calc;
      changed = true;
      return { ...calc, areas, updatedAt: new Date().toISOString() };
    });
    if (!changed) return;
    this.commit({ ...this.snapshot, calcs });
  }

  setVisible(id: string, visible: boolean): void {
    this.updateCalc(id, { visible });
  }

  setAllVisible(visible: boolean): void {
    let changed = false;
    const calcs = this.snapshot.calcs.map(calc => {
      if (calc.visible === visible) return calc;
      changed = true;
      return { ...calc, visible, updatedAt: new Date().toISOString() };
    });
    if (!changed) return;
    this.commit({ ...this.snapshot, calcs });
  }

  setShowLabels(showLabels: boolean): void {
    if (this.snapshot.showLabels === showLabels) return;
    this.commit({ ...this.snapshot, showLabels });
  }

  select(id: string | null): void {
    if (this.snapshot.selectedId === id) return;
    this.commit({ ...this.snapshot, selectedId: id });
  }

  /**
   * Replace the Calc list from an undo/redo snapshot. The array is adopted by
   * reference so the history engine's slice identity stays stable; no creation
   * events fire because this is navigation, not authoring.
   */
  replaceCalcs(calcs: CalcObject[]): void {
    if (calcs === this.snapshot.calcs) return;
    this.commit({
      ...this.snapshot,
      calcs,
      selectedId: this.snapshot.selectedId && calcs.some(calc => calc.id === this.snapshot.selectedId)
        ? this.snapshot.selectedId
        : (calcs[0]?.id ?? null),
    });
  }

  /** Replace the saved Calc objects from a loaded project. */
  hydrate(calcs: CalcObject[] | null | undefined): void {
    const normalized = (Array.isArray(calcs) ? calcs : [])
      .map((calc, index) => normalizeCalcObject(calc, index + 1))
      .filter((calc): calc is CalcObject => Boolean(calc));
    this.commit({
      calcs: normalized,
      // A loaded project starts without a stale AREA summary from the prior one.
      currentMeasurements: [],
      measuring: false,
      // Keep the viewer's label and category preferences across project loads.
      showLabels: this.snapshot.showLabels,
      draftCategory: this.snapshot.draftCategory,
      selectedId: normalized[0]?.id ?? null,
    });
  }

  /** Drop every Calc object and the pending AREA summary between projects. */
  reset(): void {
    this.sequence = 0;
    this.commit(EMPTY_SNAPSHOT);
  }

  private commit(next: CalcStoreSnapshot): void {
    this.snapshot = next;
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        /* a broken surface must never take the app down */
      }
    }
  }
}

export const calcStore = new CalcStore();
