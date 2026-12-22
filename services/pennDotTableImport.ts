/**
 * PennDOT table import helpers (Phase 1A, T04).
 *
 * Parses a user-supplied CSV or markdown table into rows, guesses a column
 * mapping, validates required fields, duplicate codes and layer names, and
 * builds the uploaded PennDOT `StandardDefinition`. Pure functions: the
 * upload dialog and tests share this single code path.
 */
import type { StandardDefinition } from '../contexts/types/CadManager.types.ts';
import {
  PENNDOT_UPLOADED_SOURCE,
  pennDotRowsToStandard,
  type PennDotRow,
} from './pennDotStandard.ts';

export type PennDotImportField =
  | 'code'
  | 'description'
  | 'pointLayer'
  | 'lineLayer'
  | 'linetype'
  | 'cell'
  | 'category';

export const PENNDOT_IMPORT_FIELDS: Array<{
  field: PennDotImportField;
  label: string;
  required: boolean;
}> = [
  { field: 'code', label: 'Code', required: true },
  { field: 'description', label: 'Description', required: true },
  { field: 'pointLayer', label: 'Point Layer', required: false },
  { field: 'lineLayer', label: 'Line Layer', required: false },
  { field: 'linetype', label: 'Linetype', required: false },
  { field: 'cell', label: 'Cell/Symbol', required: false },
  { field: 'category', label: 'Category', required: false },
];

export type PennDotColumnMapping = Record<PennDotImportField, number | null>;

export interface PennDotTable {
  format: 'csv' | 'markdown';
  headers: string[];
  rows: string[][];
}

const LAYER_NAME_PATTERN = /^[A-Za-z0-9_\-$]+$/;

export function isValidPennDotLayerName(value: string): boolean {
  const name = value.trim();
  if (name === '-' || name === '') return true;
  return name.length <= 255 && LAYER_NAME_PATTERN.test(name);
}

function splitCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const pushCell = () => {
    row.push(cell.trim());
    cell = '';
  };
  const pushRow = () => {
    pushCell();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (ch === ',') {
      pushCell();
    } else if (ch === '\n') {
      pushRow();
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) pushRow();
  return rows.filter((r) => r.some((value) => value.trim() !== ''));
}

function splitPipeRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((value) => value.trim());
}

function isMarkdownSeparator(line: string): boolean {
  if (!line.includes('-')) return false;
  const cells = splitPipeRow(line);
  return cells.length > 0 && cells.every((value) => /^:?-{2,}:?$/.test(value.trim()));
}

/** Parse a CSV file or a pipe-delimited markdown table. */
export function parsePennDotTable(text: string): PennDotTable {
  const normalized = (text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const firstNonEmpty = lines.find((line) => line.trim() !== '');
  if (!firstNonEmpty) {
    throw new Error('The file is empty.');
  }

  const looksMarkdown = firstNonEmpty.includes('|');
  if (looksMarkdown) {
    const nonEmpty = lines.filter((line) => line.trim() !== '');
    const headers = splitPipeRow(nonEmpty[0]);
    const hasSeparator = nonEmpty.length > 1 && isMarkdownSeparator(nonEmpty[1]);
    const bodyStart = hasSeparator ? 2 : 1;
    const rows = nonEmpty.slice(bodyStart).map(splitPipeRow);
    if (headers.length === 0 || rows.length === 0) {
      throw new Error('The table has no data rows.');
    }
    return { format: 'markdown', headers, rows };
  }

  const rows = splitCsvRows(normalized);
  if (rows.length < 2) {
    throw new Error('The table needs a header row and at least one data row.');
  }
  const [headers, ...dataRows] = rows;
  return { format: 'csv', headers, rows: dataRows };
}

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Guess a column mapping from common header labels. */
export function guessPennDotColumnMapping(headers: string[]): PennDotColumnMapping {
  const normalized = headers.map(normalizeHeader);
  const pick = (candidates: string[]): number | null => {
    const index = normalized.findIndex((header) => candidates.includes(header));
    return index >= 0 ? index : null;
  };
  const mapping: PennDotColumnMapping = {
    code: pick(['code', 'featurecode', 'feature', 'fcode', 'abbrev']),
    description: pick([
      'description',
      'desc',
      'definition',
      'definitiondescription',
      'featurename',
      'name',
    ]),
    pointLayer: pick(['pointlayer', 'ptlayer', 'pointlevel', 'point', 'levelpoint']),
    lineLayer: pick(['linelayer', 'linelevel', 'linearlevel', 'linear', 'linelayerlevel']),
    linetype: pick(['linetype', 'ltype']),
    cell: pick(['cell', 'cellname', 'symbol', 'block', 'blocks']),
    category: pick(['category', 'group', 'class']),
  };
  // A header claimed by an earlier field is not reused.
  const used = new Set<number>();
  for (const { field } of PENNDOT_IMPORT_FIELDS) {
    const index = mapping[field];
    if (index === null) continue;
    if (used.has(index)) {
      mapping[field] = null;
    } else {
      used.add(index);
    }
  }
  return mapping;
}

function cellAt(row: string[], index: number | null): string {
  if (index === null || index < 0 || index >= row.length) return '';
  return (row[index] ?? '').trim();
}

export interface PennDotTableValidation {
  rows: PennDotRow[];
  errors: string[];
}

/** Validate a parsed table against a mapping and build normalized rows. */
export function buildPennDotRowsFromTable(
  table: PennDotTable,
  mapping: PennDotColumnMapping,
): PennDotTableValidation {
  const errors: string[] = [];
  if (mapping.code === null) errors.push('Map the Code column.');
  if (mapping.description === null) errors.push('Map the Description column.');
  if (errors.length > 0) return { rows: [], errors };

  const rows: PennDotRow[] = [];
  const seenCodes = new Map<string, number>();

  table.rows.forEach((rawRow, index) => {
    const rowNumber = index + 2; // header is row 1
    if (!rawRow.some((value) => (value ?? '').trim() !== '')) return;

    const code = cellAt(rawRow, mapping.code).toUpperCase();
    const description = cellAt(rawRow, mapping.description);
    const pointLayerRaw = cellAt(rawRow, mapping.pointLayer);
    const lineLayerRaw = cellAt(rawRow, mapping.lineLayer);
    const linetypeRaw = cellAt(rawRow, mapping.linetype);
    const cellRaw = cellAt(rawRow, mapping.cell);
    const categoryRaw = cellAt(rawRow, mapping.category);

    let rowValid = true;
    if (!code) {
      errors.push(`Row ${rowNumber}: missing code.`);
      rowValid = false;
    } else if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(code)) {
      errors.push(`Row ${rowNumber}: invalid code "${code}". Use letters, digits, _ or - only.`);
      rowValid = false;
    } else if (seenCodes.has(code)) {
      errors.push(`Row ${rowNumber}: duplicate code "${code}" (first seen on row ${seenCodes.get(code)}).`);
      rowValid = false;
    }
    if (!description) {
      errors.push(`Row ${rowNumber}: missing description.`);
      rowValid = false;
    }
    if (!isValidPennDotLayerName(pointLayerRaw)) {
      errors.push(
        `Row ${rowNumber}: invalid point layer "${pointLayerRaw}". Use letters, digits, _ - or $ only.`,
      );
      rowValid = false;
    }
    if (!isValidPennDotLayerName(lineLayerRaw)) {
      errors.push(
        `Row ${rowNumber}: invalid line layer "${lineLayerRaw}". Use letters, digits, _ - or $ only.`,
      );
      rowValid = false;
    }
    if (!rowValid) return;
    seenCodes.set(code, rowNumber);

    const pointLayer = pointLayerRaw && pointLayerRaw !== '' ? pointLayerRaw.toUpperCase() : '-';
    const lineLayer = lineLayerRaw && lineLayerRaw !== '' ? lineLayerRaw.toUpperCase() : '-';
    rows.push({
      code,
      description,
      pointLayer,
      lineLayer,
      linetype: linetypeRaw ? linetypeRaw.toUpperCase() : 'CONTINUOUS',
      cell: cellRaw && cellRaw !== '' ? cellRaw : '-',
      category: categoryRaw || 'Uncategorized',
    });
  });

  if (errors.length === 0 && rows.length === 0) {
    errors.push('The table has no data rows.');
  }
  return { rows, errors };
}

export interface PennDotStandardFromTableResult {
  standard: StandardDefinition | null;
  rows: PennDotRow[];
  errors: string[];
}

/** Build the uploaded PennDOT standard from a parsed table and mapping. */
export function pennDotStandardFromTable(
  table: PennDotTable,
  mapping: PennDotColumnMapping,
  meta: { sourceTitle?: string; now?: string } = {},
): PennDotStandardFromTableResult {
  const { rows, errors } = buildPennDotRowsFromTable(table, mapping);
  if (errors.length > 0 || rows.length === 0) {
    return {
      standard: null,
      rows,
      errors: errors.length > 0 ? errors : ['The table has no data rows.'],
    };
  }
  const now = meta.now ?? new Date().toISOString();
  const standard = pennDotRowsToStandard(rows, {
    source: PENNDOT_UPLOADED_SOURCE,
    sourceTitle: meta.sourceTitle,
    sourceId: 'manual-upload',
    version: 'manual upload',
    draft: false,
    retrievedAt: now,
    now,
    warnings: ['manual_upload'],
  });
  return { standard, rows, errors: [] };
}
