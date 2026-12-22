import type { BoundaryFile, InclusionBoundary, SurveyLine, SurveyPoint } from '../types.ts';
import {
  classifyOuterAndHoleLoops,
  extractBoundaryFileLoop,
  resolveHatchFromSelectedEntities,
  traceEnclosingLoopAtPoint,
  type TracedHatchRegion,
} from './hatchBoundaryTracer.ts';

export type AreaCommandScope = 'auto' | 'selection' | 'inclusion' | 'boundary' | 'viewport';

export interface AreaCommand {
  action: 'measure-area';
  scope: AreaCommandScope;
}

export interface AreaMeasureInput {
  scope?: AreaCommandScope;
  selectedLines?: SurveyLine[];
  lines: SurveyLine[];
  points: SurveyPoint[];
  boundaryFiles?: BoundaryFile[];
  activeBoundaryFileId?: string | null;
  activeInclusion?: InclusionBoundary | null;
  inclusionBoundaries?: InclusionBoundary[];
  viewCenter?: { easting: number; northing: number } | null;
}

export interface AreaMeasurementItem {
  id: string;
  label: string;
  source: Exclude<AreaCommandScope, 'auto'>;
  areaSqFt: number;
  perimeter: number;
  vertexCount: number;
  holeCount: number;
  region: TracedHatchRegion;
}

export interface AreaMeasureSuccess {
  ok: true;
  source: Exclude<AreaCommandScope, 'auto'>;
  label: string;
  /** Total area for every measured region. */
  areaSqFt: number;
  totalAreaSqFt: number;
  /** Sum of the measured region perimeters. */
  perimeter: number;
  vertexCount: number;
  holeCount: number;
  region: TracedHatchRegion;
  items: AreaMeasurementItem[];
  message: string;
}

export interface AreaMeasureFailure {
  ok: false;
  reason: 'selection' | 'inclusion' | 'boundary' | 'viewport' | 'ambiguous';
  message: string;
}

export type AreaMeasureResult = AreaMeasureSuccess | AreaMeasureFailure;

const SQFT_PER_ACRE = 43560;
const AREA_SOURCE_RE =
  /^(?:it|this|that|the\s+area|this\s+area|the\s+shape|this\s+shape|that\s+shape|the\s+parcel|this\s+parcel|the\s+property|this\s+property|the\s+site|this\s+site|the\s+drawing|the\s+view|current\s+view|the\s+screen|the\s+boundary|this\s+boundary)$/;
const SELECTION_RE = /\b(?:selected|selection)\b|\b(?:this|that)\s+(?:closed\s+)?(?:polyline|shape|line|lines|linework)\b/;
const INCLUSION_RE = /\b(?:inclusion|aoi|area\s+of\s+interest|held\s+area)\b/;
const BOUNDARY_RE = /\b(?:deed|boundary\s+file|parcel\s+boundary|tract\s+boundary|active\s+boundary)\b/;
const VIEWPORT_RE = /\b(?:view|viewport|screen|what\s+i(?:'m| am)\s+looking\s+at|inside\s+area|area\s+in\s+view)\b/;
const NON_LOCAL_TARGET_RE =
  /\b(?:a|an)\s+(?:circle|triangle|square|rectangle|hexagon|polygon)\b|\b(?:radius|diameter|formula|equation|surface\s+area|map\s+layer|flood\s+zone)\b/;

function normalizeAreaQuery(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[.!?,;:]+$/g, '')
    .replace(/\s+/g, ' ');
}

function classifyAreaTarget(rawTarget: string | undefined): AreaCommandScope | null | false {
  if (!rawTarget) return 'auto';
  const target = rawTarget
    .trim()
    .replace(/\s+(?:in|to|as)\s+(?:acres?|square\s+feet|sq\.?\s*ft|square\s+footage|hectares?)$/, '')
    .replace(/\s+(?:please)$/, '')
    .trim();
  if (!target) return 'auto';

  if (SELECTION_RE.test(target)) return 'selection';
  if (INCLUSION_RE.test(target)) return 'inclusion';
  if (BOUNDARY_RE.test(target)) return 'boundary';
  if (VIEWPORT_RE.test(target)) return 'viewport';
  if (AREA_SOURCE_RE.test(target)) return 'auto';

  // An explicit shape that was not drawn/selected is a geometry question, not
  // a request to measure the current drawing. Leave it for the agent.
  if (NON_LOCAL_TARGET_RE.test(target)) return false;
  return false;
}

/**
 * Parse a deterministic area request. Whole-message matching avoids stealing
 * ordinary "area" questions such as "what is the area of a circle?".
 */
export function parseAreaCommand(raw: string): AreaCommand | null {
  if (!raw || raw.trim().length === 0) return null;
  const normalized = normalizeAreaQuery(raw);

  // "Measure the area in view" / "area from the screen" is a viewport scope,
  // not an explicit target after the word "area".
  if (
    /\b(?:area|acreage|square\s+footage)\b/.test(normalized)
    && /\b(?:in|from)\s+(?:the\s+)?(?:current\s+)?(?:view|screen|viewport)$/.test(normalized)
  ) {
    return { action: 'measure-area', scope: 'viewport' };
  }

  // Short follow-ups to "what do you want an area of?".
  const shortScopes: Array<[RegExp, AreaCommandScope]> = [
    [/^(?:the\s+)?selected(?:\s+(?:closed\s+)?(?:polyline|shape|lines?|area))?$/, 'selection'],
    [/^(?:the\s+)?(?:this\s+|that\s+)?closed\s+polyline$/, 'auto'],
    [/^(?:the\s+)?(?:this\s+area|that\s+area|area)$/, 'viewport'],
    [/^(?:the\s+)?area\s+of\s+interest$/, 'inclusion'],
    [/^(?:the\s+)?inside\s+area$/, 'viewport'],
    [/^(?:the\s+)?active\s+inclusion(?:\s+area)?$/, 'inclusion'],
    [/^(?:the\s+)?area\s+in\s+view$/, 'viewport'],
    [/^(?:the\s+)?current\s+view$/, 'viewport'],
    [/^(?:the\s+)?inclusion(?:\s+area)?$/, 'inclusion'],
    [/^(?:the\s+)?aoi$/, 'inclusion'],
    [/^(?:the\s+)?deed\s+boundary$/, 'boundary'],
    [/^(?:the\s+)?active\s+boundary$/, 'boundary'],
  ];
  for (const [pattern, scope] of shortScopes) {
    if (pattern.test(normalized)) return { action: 'measure-area', scope };
  }

  const direct = normalized.match(
    /^(?:(?:can|could)\s+you\s+|please\s+)?(?:what(?:'s| is)|whats)\s+(?:the\s+)?(?:total\s+)?(?:area|acreage|square\s+footage)(?:\s+(?:of|for)\s+(.+))?$/,
  );
  const imperative = normalized.match(
    /^(?:(?:can|could)\s+you\s+|please\s+)?(?:calculate|compute|measure|get|find|show|tell\s+me)\s+(?:me\s+)?(?:the\s+)?(?:total\s+)?(?:area|acreage|square\s+footage)(?:\s+(?:of|for)\s+(.+))?$/,
  );
  const noun = normalized.match(
    /^(?:the\s+)?(?:area|acreage|square\s+footage)(?:\s+(?:of|for)\s+(.+))?$/,
  );
  const howMany = normalized.match(
    /^how\s+(?:many|much)\s+(?:acres|square\s+feet|sq\.?\s*ft)(?:\s+(?:is|are|in|of|for)\s+(.+))?$/,
  );
  const howBig = normalized.match(/^how\s+big\s+is\s+(.+)$/);

  const match = direct ?? imperative ?? noun ?? howMany ?? howBig;
  if (!match) return null;

  const scope = classifyAreaTarget(match[1]);
  if (scope === false || scope === null) return null;
  return { action: 'measure-area', scope };
}

function lineId(line: SurveyLine): string {
  return line.id || `${line.from}-${line.to}`;
}

function closedPerimeter(vertices: Array<{ x: number; y: number }>): number {
  if (vertices.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < vertices.length; i += 1) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

function formatNumber(value: number, maximumFractionDigits = 2): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits,
  });
}

function formatAcres(areaSqFt: number): string {
  const acres = areaSqFt / SQFT_PER_ACRE;
  if (!Number.isFinite(acres) || acres <= 0) return '0 ac';
  if (acres < 0.01) return '<0.01 ac';
  if (acres < 0.1) return `${acres.toFixed(3)} ac`;
  if (acres < 1) return `${acres.toFixed(2)} ac`;
  if (acres < 100) return `${acres.toFixed(2)} ac`;
  return `${formatNumber(acres, 0)} ac`;
}

/** Stable identity for a measured region, used to avoid duplicate picks. */
export function areaMeasurementKey(measurement: Pick<AreaMeasurementItem, 'region' | 'id'>): string {
  if (measurement.id) return measurement.id;
  const ids = [...measurement.region.boundingLineIds].sort();
  if (ids.length > 0) return ids.join('|');
  return `${measurement.region.areaSqFt.toFixed(3)}:${measurement.region.outerLoop.vertices.length}`;
}

/** Convert a traced region into one row of the area summary. */
export function areaMeasurementFromRegion(
  region: TracedHatchRegion,
  label: string,
  source: Exclude<AreaCommandScope, 'auto'> = 'selection',
): AreaMeasurementItem | null {
  const areaSqFt = Number(region.areaSqFt);
  if (!Number.isFinite(areaSqFt) || areaSqFt <= 0) return null;
  const ids = [...region.boundingLineIds].sort();
  return {
    id: ids.join('|') || `${areaSqFt.toFixed(3)}:${region.outerLoop.vertices.length}`,
    label,
    source,
    areaSqFt,
    perimeter: closedPerimeter(region.outerLoop.vertices),
    vertexCount: region.outerLoop.vertices.length,
    holeCount: region.holes.length,
    region,
  };
}

function toSuccessItems(
  items: AreaMeasurementItem[],
  source: Exclude<AreaCommandScope, 'auto'>,
  label: string,
): AreaMeasureSuccess | null {
  if (items.length === 0) return null;
  const totalAreaSqFt = items.reduce((total, item) => total + item.areaSqFt, 0);
  const perimeter = items.reduce((total, item) => total + item.perimeter, 0);
  const vertexCount = items.reduce((total, item) => total + item.vertexCount, 0);
  const holeCount = items.reduce((total, item) => total + item.holeCount, 0);
  const first = items[0];

  let message: string;
  if (items.length === 1) {
    const holeNote = first.holeCount > 0
      ? ` · ${first.holeCount} island${first.holeCount === 1 ? '' : 's'} excluded`
      : '';
    message =
      `**Area — ${label}**\n` +
      `**${formatNumber(first.areaSqFt, 0)} sq ft** · **${formatAcres(first.areaSqFt)}**\n` +
      `Perimeter **${formatNumber(first.perimeter, 2)} ft** · ${first.vertexCount} vertices${holeNote}`;
  } else {
    const rows = items.map((item, index) => {
      const holeNote = item.holeCount > 0
        ? ` · ${item.holeCount} island${item.holeCount === 1 ? '' : 's'} excluded`
        : '';
      return `${index + 1}. ${item.label} — ${formatNumber(item.areaSqFt, 0)} sq ft (${formatAcres(item.areaSqFt)})${holeNote}`;
    });
    message =
      `**Area — ${label}**\n` +
      `**Total ${formatNumber(totalAreaSqFt, 0)} sq ft** · **${formatAcres(totalAreaSqFt)}**\n` +
      rows.join('\n');
  }

  return {
    ok: true,
    source,
    label,
    areaSqFt: totalAreaSqFt,
    totalAreaSqFt,
    perimeter,
    vertexCount,
    holeCount,
    region: first.region,
    items,
    message,
  };
}

function toSuccess(
  region: TracedHatchRegion,
  source: Exclude<AreaCommandScope, 'auto'>,
  label: string,
): AreaMeasureSuccess | null {
  const item = areaMeasurementFromRegion(region, label, source);
  return item ? toSuccessItems([item], source, label) : null;
}

/**
 * Measure every selected closed object. Polyline segments are grouped so each
 * closed polyline contributes one row, while standalone connected linework is
 * resolved as a single loop when possible.
 */
export function measureSelectedAreaItems(input: {
  selectedLines?: SurveyLine[];
  lines?: SurveyLine[];
  points?: SurveyPoint[];
  boundaryFiles?: BoundaryFile[];
}): AreaMeasurementItem[] {
  const selectedLines = input.selectedLines ?? [];
  if (selectedLines.length === 0) return [];
  const lines = input.lines ?? [];
  const boundaryFiles = (input.boundaryFiles ?? []).filter(file => !file.hidden);
  const pointMap = new Map((input.points ?? []).map(point => [point.pointNumber, point]));
  const lineById = new Map(lines.map(line => [lineId(line), line]));

  const seen = new Set<string>();
  const polylineGroups = new Map<string, string[]>();
  const standaloneIds: string[] = [];
  for (const selected of selectedLines) {
    const id = lineId(selected);
    if (seen.has(id)) continue;
    seen.add(id);
    const line = lineById.get(id) ?? selected;
    if (line.hidden) continue;
    if (line.polylineId) {
      const group = polylineGroups.get(line.polylineId) ?? [];
      if (!group.includes(id)) group.push(id);
      polylineGroups.set(line.polylineId, group);
    } else {
      standaloneIds.push(id);
    }
  }

  const items: AreaMeasurementItem[] = [];
  const addRegion = (region: TracedHatchRegion | null, label: string) => {
    if (!region) return;
    const item = areaMeasurementFromRegion(region, label);
    if (item && !items.some(existing => areaMeasurementKey(existing) === areaMeasurementKey(item))) {
      items.push(item);
    }
  };

  for (const ids of polylineGroups.values()) {
    const region = resolveHatchFromSelectedEntities(ids, lines, pointMap, boundaryFiles);
    addRegion(region, `Closed polyline ${items.length + 1}`);
  }

  if (standaloneIds.length > 0) {
    const combined = resolveHatchFromSelectedEntities(standaloneIds, lines, pointMap, boundaryFiles);
    if (combined) {
      addRegion(combined, `Closed area ${items.length + 1}`);
    } else {
      // Separate circles or disconnected loops still measure one at a time.
      for (const id of standaloneIds) {
        const region = resolveHatchFromSelectedEntities([id], lines, pointMap, boundaryFiles);
        addRegion(region, `Closed area ${items.length + 1}`);
      }
    }
  }

  return items;
}

function resolveInclusionArea(
  boundary: InclusionBoundary | null | undefined,
  lines: SurveyLine[],
  pointMap: Map<string, SurveyPoint>,
  boundaryFiles: BoundaryFile[],
): AreaMeasureSuccess | null {
  if (!boundary) return null;
  const members = lines.filter(line =>
    !line.hidden && line.type === 'inclusion' && line.polylineId === boundary.polylineId,
  );
  if (members.length === 0) return null;
  const region = resolveHatchFromSelectedEntities(
    members.map(lineId),
    lines,
    pointMap,
    boundaryFiles,
  );
  if (!region) return null;
  const kind = boundary.polylineId.startsWith('aoi_') ? 'held AOI' : 'inclusion area';
  return toSuccess(region, 'inclusion', `${kind} “${boundary.name}”`);
}

function resolveBoundaryFileArea(
  file: BoundaryFile | null | undefined,
  lines: SurveyLine[],
  pointMap: Map<string, SurveyPoint>,
  boundaryFiles: BoundaryFile[],
): AreaMeasureSuccess | null {
  if (!file) return null;

  // Prefer the committed linework so curved deed calls are tessellated rather
  // than measured as their chord.
  if (file.drawnLineIds && file.drawnLineIds.length >= 3) {
    const fromLines = resolveHatchFromSelectedEntities(file.drawnLineIds, lines, pointMap, boundaryFiles);
    if (fromLines) return toSuccess(fromLines, 'boundary', `deed boundary “${file.name}”`);
  }

  const loop = extractBoundaryFileLoop(file, pointMap);
  if (!loop) return null;
  const region = classifyOuterAndHoleLoops([{
    vertices: loop,
    sourceLineIds: file.drawnLineIds ?? [],
  }]);
  return region ? toSuccess(region, 'boundary', `deed boundary “${file.name}”`) : null;
}

function resolveViewArea(
  viewCenter: { easting: number; northing: number } | null | undefined,
  lines: SurveyLine[],
  pointMap: Map<string, SurveyPoint>,
  boundaryFiles: BoundaryFile[],
): AreaMeasureSuccess | null {
  if (!viewCenter || !Number.isFinite(viewCenter.easting) || !Number.isFinite(viewCenter.northing)) {
    return null;
  }
  const region = traceEnclosingLoopAtPoint(
    { x: viewCenter.easting, y: viewCenter.northing },
    lines,
    pointMap,
    boundaryFiles,
    { maxSegments: 1600 },
  );
  return region ? toSuccess(region, 'viewport', 'area inside the current view') : null;
}

function resolveUniquePolylineArea(
  lines: SurveyLine[],
  pointMap: Map<string, SurveyPoint>,
  boundaryFiles: BoundaryFile[],
): AreaMeasureSuccess | null {
  const groups = new Map<string, SurveyLine[]>();
  for (const line of lines) {
    if (line.hidden || !line.polylineId || line.fillPath) continue;
    if (line.type?.startsWith('contour') || line.type?.startsWith('fema-')) continue;
    if (line.type === 'flood' || line.type === 'bfe' || line.type === 'tin-edge' || line.type === 'steep-slope' || line.type === 'steep-slope-preview') continue;
    if (line.type === 'inclusion' || line.type === 'exclusion') continue;
    const group = groups.get(line.polylineId) ?? [];
    group.push(line);
    groups.set(line.polylineId, group);
  }

  const candidates: AreaMeasureSuccess[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const region = resolveHatchFromSelectedEntities(
      group.map(lineId),
      lines,
      pointMap,
      boundaryFiles,
    );
    const success = region ? toSuccess(region, 'selection', 'closed polyline') : null;
    if (success) candidates.push(success);
    if (candidates.length > 1) return null;
  }
  return candidates.length === 1 ? candidates[0] : null;
}

function failureMessage(scope: AreaCommandScope): string {
  switch (scope) {
    case 'selection':
      return 'Nothing closed is selected. Select a closed polyline (or all of its segments), then ask again.';
    case 'inclusion':
      return 'No area is active. Activate an inclusion boundary or held AOI, or select a closed polyline.';
    case 'boundary':
      return 'No active deed boundary was found. Open or activate a boundary file, or select a closed polyline.';
    case 'viewport':
      return 'I could not find a closed area around the center of the view. Select a closed polyline or draw an inclusion boundary.';
    default:
      return 'I could not resolve a closed area. Select a closed polyline or the lines that form one, or pan so the area is inside the view and ask again.';
  }
}

/**
 * Resolve an area synchronously from local canvas state. No network, model, or
 * server tool call is involved.
 */
export function measureAreaLocally(input: AreaMeasureInput): AreaMeasureResult {
  const scope = input.scope ?? 'auto';
  const lines = input.lines ?? [];
  const points = input.points ?? [];
  const boundaryFiles = (input.boundaryFiles ?? []).filter(file => !file.hidden);
  const pointMap = new Map(points.map(point => [point.pointNumber, point]));
  const selectedLines = input.selectedLines ?? [];

  const activeBoundaryFile = input.activeBoundaryFileId
    ? boundaryFiles.find(file => file.id === input.activeBoundaryFileId) ?? null
    : null;
  const inclusionBoundaries = input.inclusionBoundaries ?? [];
  const singleInclusion = inclusionBoundaries.length === 1 ? inclusionBoundaries[0] : null;
  const singleBoundaryFile = boundaryFiles.length === 1 ? boundaryFiles[0] : null;

  if (scope === 'selection') {
    const items = measureSelectedAreaItems({ selectedLines, lines, points, boundaryFiles });
    return toSuccessItems(
      items,
      'selection',
      items.length === 1 ? 'selected closed polyline' : `${items.length} selected closed areas`,
    ) ?? { ok: false, reason: 'selection', message: failureMessage(scope) };
  }
  if (scope === 'inclusion') {
    return resolveInclusionArea(
      input.activeInclusion ?? singleInclusion,
      lines,
      pointMap,
      boundaryFiles,
    ) ?? { ok: false, reason: 'inclusion', message: failureMessage(scope) };
  }
  if (scope === 'boundary') {
    return resolveBoundaryFileArea(
      activeBoundaryFile ?? singleBoundaryFile,
      lines,
      pointMap,
      boundaryFiles,
    ) ?? { ok: false, reason: 'boundary', message: failureMessage(scope) };
  }
  if (scope === 'viewport') {
    return resolveViewArea(input.viewCenter, lines, pointMap, boundaryFiles)
      ?? { ok: false, reason: 'viewport', message: failureMessage(scope) };
  }

  // Auto: honor the strongest local intent first: explicit selection, the
  // active scope, then the visible drawing under the viewport center.
  const selectedItems = measureSelectedAreaItems({ selectedLines, lines, points, boundaryFiles });
  const selected = toSuccessItems(
    selectedItems,
    'selection',
    selectedItems.length === 1 ? 'selected closed polyline' : `${selectedItems.length} selected closed areas`,
  );
  if (selected) return selected;

  const inclusion = resolveInclusionArea(
    input.activeInclusion ?? singleInclusion,
    lines,
    pointMap,
    boundaryFiles,
  );
  if (inclusion) return inclusion;

  const boundary = resolveBoundaryFileArea(
    activeBoundaryFile ?? singleBoundaryFile,
    lines,
    pointMap,
    boundaryFiles,
  );
  if (boundary) return boundary;

  const view = resolveViewArea(input.viewCenter, lines, pointMap, boundaryFiles);
  if (view) return view;

  const uniquePolyline = resolveUniquePolylineArea(lines, pointMap, boundaryFiles);
  if (uniquePolyline) return uniquePolyline;

  return { ok: false, reason: 'ambiguous', message: failureMessage(scope) };
}
