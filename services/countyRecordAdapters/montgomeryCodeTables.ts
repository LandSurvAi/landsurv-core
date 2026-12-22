/**
 * Montgomery County, PA code tables for the assessment-rich parcel layer
 * (FeatureServer/6).
 *
 * Layer 6 publishes codes; the Datalet page publishes rendered labels. The
 * entries below are the mappings verified against the live pair on 2026-11-24
 * for TAXPIN 320007408003:
 *
 *   SCH_DIST 075 -> BOYERTOWN AREA
 *   UTIL1 5 / UTIL2 6 -> WELL / SEPTIC
 *   LAND_USE 0319 -> R - PREFERENTIAL ASSESSMENT
 *   RESTRICTIO P -> restrict code 319
 *
 * This is deliberately not a guessed full codebook. A code that is not in a
 * table returns null, and the raw code stays on the mapped parcel in
 * characteristics and publicRecord.fields. Replace or extend these tables with
 * the county Parcel Codes PDF when it is obtained, and update the version.
 */

export const MONTGOMERY_CODE_TABLE_VERSION = '2026-11-24';

/** Source used to verify the seeded entries. */
export const MONTGOMERY_CODE_TABLE_SOURCE =
  'Montgomery County Datalet and layer 6, reference parcel TAXPIN 320007408003';

export interface MontgomeryCodeTable {
  /** Version of the table data. */
  version: string;
  /** What the entries were verified against. */
  source: string;
  /** Lookup keys are normalized to trimmed uppercase. Values are labels/codes as published. */
  entries: Readonly<Record<string, string>>;
}

export const MONTGOMERY_CODE_TABLES: {
  schoolDistrict: MontgomeryCodeTable;
  landUse: MontgomeryCodeTable;
  utility: MontgomeryCodeTable;
  /** Layer `RESTRICTIO` letter -> the restrict code printed on the Datalet. */
  restrict: MontgomeryCodeTable;
} = {
  schoolDistrict: {
    version: MONTGOMERY_CODE_TABLE_VERSION,
    source: MONTGOMERY_CODE_TABLE_SOURCE,
    entries: {
      '075': 'BOYERTOWN AREA',
    },
  },
  landUse: {
    version: MONTGOMERY_CODE_TABLE_VERSION,
    source: MONTGOMERY_CODE_TABLE_SOURCE,
    entries: {
      '0319': 'R - PREFERENTIAL ASSESSMENT',
    },
  },
  utility: {
    version: MONTGOMERY_CODE_TABLE_VERSION,
    source: MONTGOMERY_CODE_TABLE_SOURCE,
    entries: {
      '5': 'WELL',
      '6': 'SEPTIC',
    },
  },
  restrict: {
    version: MONTGOMERY_CODE_TABLE_VERSION,
    source: MONTGOMERY_CODE_TABLE_SOURCE,
    entries: {
      P: '319',
    },
  },
};

/** Trim and uppercase a published code, or return null when blank. */
export function normalizeMontgomeryCode(value: unknown): string | null {
  if (value == null) return null;
  const code = String(value).trim().toUpperCase();
  return code.length > 0 ? code : null;
}

/**
 * Resolve a layer code through one of the verified tables. Unknown codes return
 * null; callers must keep the raw code rather than inventing a label.
 */
export function lookupMontgomeryCode(table: MontgomeryCodeTable, value: unknown): string | null {
  const code = normalizeMontgomeryCode(value);
  if (!code) return null;
  return table.entries[code] ?? null;
}

/** Resolve UTIL1/UTIL2/UTIL3 into de-duplicated utility labels. */
export function montgomeryUtilityLabels(...values: unknown[]): string[] {
  const labels: string[] = [];
  for (const value of values) {
    const label = lookupMontgomeryCode(MONTGOMERY_CODE_TABLES.utility, value);
    if (label && !labels.includes(label)) labels.push(label);
  }
  return labels;
}

/** Resolve the layer `RESTRICTIO` letter to the code printed by the county. */
export function montgomeryRestrictCode(value: unknown): string | null {
  return lookupMontgomeryCode(MONTGOMERY_CODE_TABLES.restrict, value);
}
