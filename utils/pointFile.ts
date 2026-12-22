/**
 * Point File Utilities
 * 
 * Extracted from App.tsx as part of the Strangler Pattern refactoring.
 * Handles parsing and formatting of point data files.
 * 
 * Migration Status: ✅ EXTRACTED
 */

import { SurveyPoint, PointList, Settings } from '../types.ts';

// ============================================================================
// Parsing Functions
// ============================================================================

type PointColumn = 'point' | 'northing' | 'easting' | 'elevation' | 'description';

const normalizeHeader = (value: string): string => value
  .replace(/^\uFEFF/, '')
  .toLowerCase()
  .replace(/["']/g, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const columnKind = (header: string): PointColumn | null => {
  const h = normalizeHeader(header);
  if (!h) return null;

  if (
    ['point', 'point number', 'point no', 'point id', 'point name', 'pn', 'pt', 'p', 'name', 'id', 'number', 'no'].includes(h) ||
    h.startsWith('point ') ||
    h.endsWith(' point')
  ) return 'point';

  if (
    ['northing', 'north', 'n', 'y', 'y coord', 'y coordinate', 'northing ft', 'northing m', 'northings'].includes(h) ||
    h.startsWith('northing') ||
    h.startsWith('north ') ||
    h.startsWith('n ')
  ) return 'northing';

  if (
    ['easting', 'east', 'e', 'x', 'x coord', 'x coordinate', 'easting ft', 'easting m', 'eastings'].includes(h) ||
    h.startsWith('easting') ||
    h.startsWith('east ') ||
    h.startsWith('e ')
  ) return 'easting';

  if (
    ['elevation', 'elev', 'el', 'z', 'rl', 'height', 'level', 'elevation ft', 'elevation m'].includes(h) ||
    h.startsWith('elev') ||
    h.startsWith('z ')
  ) return 'elevation';

  if (
    ['description', 'desc', 'd', 'code', 'feature', 'note', 'notes', 'remark', 'remarks', 'comment', 'comments'].includes(h) ||
    h.startsWith('desc')
  ) return 'description';

  return null;
};

/** Split a delimiter-separated row, honoring quoted fields and escaped quotes. */
const splitDelimitedRow = (line: string, delimiter: string): string[] => {
  if (delimiter === 'whitespace') return line.trim().split(/\s+/).filter(Boolean);

  const cells: string[] = [];
  let current = '';
  let quoted = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (!quoted && char === delimiter) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  cells.push(current.trim());

  // A comma/semicolon file with an occasional space-delimited row still parses.
  if (cells.length === 1) {
    const whitespaceCells = line.trim().split(/\s+/).filter(Boolean);
    if (whitespaceCells.length > 1) return whitespaceCells;
  }

  return cells;
};

const detectDelimiter = (lines: string[]): string => {
  const totals: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };

  for (const line of lines.slice(0, 30)) {
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (quoted && line[i + 1] === '"') i++;
        else quoted = !quoted;
      } else if (!quoted && (char === ',' || char === ';' || char === '\t')) {
        totals[char]++;
      }
    }
  }

  const best = Object.entries(totals).sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : 'whitespace';
};

const parseNumericCell = (raw: string | undefined): number => {
  if (raw == null) return NaN;
  let value = String(raw).trim().replace(/^["']|["']$/g, '').replace(/\s+/g, '');
  if (!value) return NaN;

  const parenthesizedNegative = /^\(.*\)$/.test(value);
  if (parenthesizedNegative) value = value.slice(1, -1);

  // Thousands separators (1,234.56) and decimal commas (1234,56).
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(value)) {
    value = value.replace(/,/g, '');
  } else if (/^-?\d+,\d{1,2}$/.test(value)) {
    value = value.replace(',', '.');
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return NaN;
  return parenthesizedNegative ? -Math.abs(parsed) : parsed;
};

const mapHeaderColumns = (cells: string[]): Partial<Record<PointColumn, number>> => {
  const columns: Partial<Record<PointColumn, number>> = {};
  for (let i = 0; i < cells.length; i++) {
    const kind = columnKind(cells[i]);
    if (kind && columns[kind] === undefined) columns[kind] = i;
  }
  return columns;
};

/**
 * Parse a point file content string into an array of SurveyPoints.
 *
 * Supports CSV/TSV/semicolon and whitespace-delimited files, with or without a
 * header. Header names may be in any order: Point/Name/PN, Northing/North/N/Y,
 * Easting/East/E/X, Elevation/Elev/Z/RL, and Description/Desc/Code.
 * Headerless files use the familiar P,N,E,Z,D order.
 *
 * @param content - The raw file content as a string
 * @returns Array of parsed SurveyPoint objects
 */
export const parsePointFile = (content: string): SurveyPoint[] => {
  const cleaned = content.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length === 0) return [];

  const delimiter = detectDelimiter(lines);
  const rows = lines.map(line => splitDelimitedRow(line, delimiter));

  let headerIndex = -1;
  let columns: Partial<Record<PointColumn, number>> = {};
  const searchLimit = Math.min(rows.length, 20);
  for (let i = 0; i < searchLimit; i++) {
    const candidate = mapHeaderColumns(rows[i]);
    if (candidate.northing !== undefined && candidate.easting !== undefined) {
      headerIndex = i;
      columns = candidate;
      break;
    }
  }

  const points: SurveyPoint[] = [];
  const firstDataRow = headerIndex >= 0 ? headerIndex + 1 : 0;
  let generatedPointNumber = 1;

  for (let i = firstDataRow; i < rows.length; i++) {
    const cells = rows[i];
    if (cells.length === 0) continue;

    const firstCell = (cells[0] ?? '').trim();
    if (!firstCell || firstCell.startsWith('#')) continue;

    // Skip repeated headers and title/metadata lines.
    const repeatedHeader = mapHeaderColumns(cells);
    if (repeatedHeader.northing !== undefined && repeatedHeader.easting !== undefined) continue;

    const valueAt = (kind: PointColumn, fallbackIndex: number): string | undefined =>
      columns[kind] !== undefined ? cells[columns[kind]!] : cells[fallbackIndex];

    let pointNumber = headerIndex >= 0
      ? (columns.point !== undefined ? (cells[columns.point] ?? '').trim() : '')
      : (cells[0] ?? '').trim();
    const northing = parseNumericCell(valueAt('northing', 1));
    const easting = parseNumericCell(valueAt('easting', 2));
    if (Number.isNaN(northing) || Number.isNaN(easting)) continue;

    if (!pointNumber) pointNumber = String(generatedPointNumber);
    generatedPointNumber++;

    const rawElevation = headerIndex >= 0
      ? (columns.elevation !== undefined ? cells[columns.elevation] : undefined)
      : cells[3];
    const elevation = parseNumericCell(rawElevation);
    let description = '';
    if (columns.description !== undefined) {
      description = (cells[columns.description] ?? '').trim();
    } else if (headerIndex < 0) {
      description = cells.slice(4).join(' ').trim();
    }

    points.push({
      pointNumber,
      northing,
      easting,
      elevation: Number.isNaN(elevation) ? 0 : elevation,
      description,
    });
  }

  return points;
};

// ============================================================================
// Formatting Functions
// ============================================================================

/**
 * Convert a PointList to a CSV string with proper precision.
 * 
 * @param pointList - The point list to convert
 * @param settings - App settings (for coordinate precision)
 * @returns CSV-formatted string with header
 */
export const pointListToString = (pointList: PointList, settings: Settings): string => {
  const header = 'Point,Northing,Easting,Elevation,Description';
  const rows = pointList.points.map(p => 
    [
      p.pointNumber,
      p.northing.toFixed(settings.coordinatePrecision),
      p.easting.toFixed(settings.coordinatePrecision),
      (p.elevation ?? 0).toFixed(settings.coordinatePrecision),
      p.description || ''
    ].join(',')
  ).join('\n');
  return `${header}\n${rows}`;
};

/** Supported point export layouts. PNEZD is the headerless default. */
export type PointExportFormat = 'pnezd' | 'pnezd_header' | 'full';

const csvCell = (value: unknown): string =>
  `"${String(value ?? '').replace(/"/g, '""')}"`;

/**
 * Build a CSV export for one or more point lists.
 *
 * - `pnezd` (default): Point, Northing, Easting, Elevation, Description; no header.
 * - `pnezd_header`: the PNEZD columns with a header row.
 * - `full`: List, Point Number, Northing, Easting, Elevation, Description, Photos.
 */
export const buildPointExportCsv = (
  pointLists: PointList[],
  format: PointExportFormat = 'pnezd'
): string => {
  const includeListAndPhotos = format === 'full';
  const rows: string[] = [];

  if (format !== 'pnezd') {
    rows.push(
      (includeListAndPhotos
        ? ['List', 'Point Number', 'Northing', 'Easting', 'Elevation', 'Description', 'Photos']
        : ['Point', 'Northing', 'Easting', 'Elevation', 'Description']
      ).map(csvCell).join(',')
    );
  }

  for (const list of pointLists) {
    for (const point of list.points) {
      rows.push(
        (includeListAndPhotos
          ? [
              list.name,
              point.pointNumber,
              point.northing,
              point.easting,
              point.elevation ?? 0,
              point.description ?? '',
              (point.photos ?? []).length,
            ]
          : [point.pointNumber, point.northing, point.easting, point.elevation ?? 0, point.description ?? '']
        ).map(csvCell).join(',')
      );
    }
  }

  return rows.join('\r\n');
};

/**
 * Format a single survey point as a CSV row
 * 
 * @param point - The survey point to format
 * @param precision - Decimal precision for coordinates
 * @returns CSV row string (no newline)
 */
export const formatPointAsCsvRow = (point: SurveyPoint, precision: number = 3): string => {
  return [
    point.pointNumber,
    point.northing.toFixed(precision),
    point.easting.toFixed(precision),
    (point.elevation ?? 0).toFixed(precision),
    point.description || ''
  ].join(',');
};

// ============================================================================
// Validation Functions
// ============================================================================

/**
 * Check if a point number already exists in a list of points
 * 
 * @param pointNumber - The point number to check
 * @param existingPoints - Array of existing points
 * @returns true if the point number exists
 */
export const pointNumberExists = (pointNumber: string, existingPoints: SurveyPoint[]): boolean => {
  return existingPoints.some(p => p.pointNumber === pointNumber);
};

/**
 * Find duplicate point numbers in an array of points
 * 
 * @param points - Array of points to check
 * @returns Array of duplicate point numbers
 */
export const findDuplicatePointNumbers = (points: SurveyPoint[]): string[] => {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  
  for (const point of points) {
    if (seen.has(point.pointNumber)) {
      duplicates.add(point.pointNumber);
    }
    seen.add(point.pointNumber);
  }
  
  return Array.from(duplicates);
};

/**
 * Validate that a point has valid coordinates
 * 
 * @param point - Point to validate
 * @returns true if coordinates are valid numbers
 */
export const isValidPoint = (point: Partial<SurveyPoint>): point is SurveyPoint => {
  return !!(
    point.pointNumber &&
    typeof point.northing === 'number' &&
    typeof point.easting === 'number' &&
    !isNaN(point.northing) &&
    !isNaN(point.easting)
  );
};

// ============================================================================
// Point Numbering Utilities
// ============================================================================

/**
 * Convert a number to alphabetic format (1 -> A, 26 -> Z, 27 -> AA, etc.)
 * 
 * @param num - Number to convert (1-based)
 * @returns Alphabetic string
 */
export const numberToAlpha = (num: number): string => {
  let alpha = '';
  for (; num > 0; num = Math.floor((num - 1) / 26)) {
    alpha = String.fromCharCode(((num - 1) % 26) + 65) + alpha;
  }
  return alpha;
};

/**
 * Generate the next available point number based on labeling settings
 * 
 * @param existingPointNumbers - Set of existing point numbers
 * @param style - 'numeric' or 'alphabetic'
 * @param prefix - Optional prefix for point numbers
 * @param startNumber - Starting number to check from
 * @returns Next available point number
 */
export const getNextPointNumber = (
  existingPointNumbers: Set<string>,
  style: 'numeric' | 'alphabetic',
  prefix: string = '',
  startNumber: number = 1
): string => {
  let currentNum = startNumber;
  let nextPn = '';

  while (true) {
    const numPart = style === 'alphabetic' ? numberToAlpha(currentNum) : String(currentNum);
    nextPn = `${prefix}${numPart}`;
    if (!existingPointNumbers.has(nextPn)) {
      break;
    }
    currentNum++;
  }
  
  return nextPn;
};

// ============================================================================
// Point List Utilities
// ============================================================================

/**
 * Merge multiple point lists into one, handling duplicates
 * 
 * @param pointLists - Array of point lists to merge
 * @param strategy - How to handle duplicates ('keep-first', 'keep-last', 'skip')
 * @returns Merged array of points
 */
export const mergePointLists = (
  pointLists: PointList[],
  strategy: 'keep-first' | 'keep-last' | 'skip' = 'keep-first'
): SurveyPoint[] => {
  const pointMap = new Map<string, SurveyPoint>();
  
  for (const list of pointLists) {
    for (const point of list.points) {
      const exists = pointMap.has(point.pointNumber);
      
      if (!exists || strategy === 'keep-last') {
        pointMap.set(point.pointNumber, point);
      }
      // 'keep-first' and 'skip' both ignore duplicates
    }
  }
  
  return Array.from(pointMap.values());
};

/**
 * Filter points by description pattern
 * 
 * @param points - Array of points to filter
 * @param pattern - String to search for (case-insensitive)
 * @returns Filtered array of points
 */
export const filterPointsByDescription = (
  points: SurveyPoint[],
  pattern: string
): SurveyPoint[] => {
  if (!pattern) return points;
  const searchPattern = pattern.toUpperCase();
  return points.filter(p => 
    p.description?.toUpperCase().includes(searchPattern)
  );
};
