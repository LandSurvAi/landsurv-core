/**
 * sheetNotes — pure helpers for the movable paper-space notes block.
 *
 * A sheet has one notes block. Soil limitations own its `body`, while Calc
 * take-off tables are kept in `calcBody` so refreshing the soil report never
 * erases a pushed take-off (and a new take-off never replaces the soil notes).
 */

export interface SheetNotesBlock {
    id: string;
    title: string;
    body: string;
    xIn: number;
    topIn: number;
    widthIn: number;
    fontPt: number;
    /** When true, the block cannot be moved or scaled on paper. */
    locked?: boolean;
    /** Calc tables appended after the base notes, refreshed independently. */
    calcBody?: string;
}

/** Soil-limitation blocks are tagged by the App queue id / default title. */
export function isSoilLimitationsNotesBlock(block: Pick<SheetNotesBlock, 'id' | 'title'>): boolean {
    return block.id.startsWith('soil-limits-') || /SOIL LIMITATIONS/i.test(block.title || '');
}

/** Full text a notes block renders: base body plus any appended Calc tables. */
export function sheetNotesBlockText(block: Pick<SheetNotesBlock, 'body' | 'calcBody'>): string {
    const body = (block.body ?? '').trim();
    const calc = (block.calcBody ?? '').trim();
    if (!body) return calc;
    if (!calc) return body;
    return `${body}\n\n${calc}`;
}

/**
 * Append a Calc table to the take-off appendix. Re-pushing the same table is a
 * no-op, and the oldest content is dropped first if the appendix grows too big.
 */
export function appendCalcNotesBody(
    existing: string | undefined,
    incoming: string,
    maxChars = 20000,
): string {
    const next = incoming.trim();
    const base = (existing ?? '').trim();
    if (!next) return base;
    if (!base) return next.slice(0, maxChars);
    if (base === next || base.includes(next)) return base;
    return `${base}\n\n${next}`.slice(-maxChars);
}
