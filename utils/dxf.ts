import Drawing from 'dxf-writer';
import { DEFAULT_PARCEL_LABEL_FORMATTER, type SurveyPoint, type SurveyLine, type Centerline, type CenterlinePI, type Settings, type DxfExportOptions, type PointSymbol, type CustomSymbol, type ContourLabel, type ParcelCadTextStyle, type ParcelLabel, type ParcelLabelFormatter, type AnnotationCategoryStyle, type AnnotationDimension, type CanvasHatch, type MapAreaLabel } from '../types.ts';
import { getHatchByName, type HatchDefinition } from '../services/hatchLibrary.ts';
import { buildSymbolMatchers, resolveSymbol } from './symbolResolver.ts';
import { extractSymbolCadPrimitives, drawPrimitivesToDxfWriter } from './symbolCadPrimitives.ts';
import { calculateCenterlineLength, calculateCurveGeometry, calculatePointFromStationOffset, formatStation } from './stationing.ts';
import { applyAnnotationTextCase, resolveAnnotationCategoryTextStyle } from './annotationTextStyle.ts';
import { buildParcelLabelLines, resolveEffectiveParcelTextStyle } from './parcelLabelFormatter.ts';
import { boundaryReadingAngle, isBoundaryAnnotationLine } from './boundaryAnnotations.ts';
import type { BearingDistanceMode } from '../services/annotationPreferences.ts';
import {
    calculateLinearDimensionGeometry,
    calculateRadialDimensionGeometry,
    calculateDiameterDimensionGeometry,
    calculateArcLengthDimensionGeometry,
    calculateCurveData,
    calculateAngularDimensionGeometry,
} from './dimensionGeometry.ts';
import { resolveArcGeometry, type ArcGeometry } from './offsetGeometry.ts';
import { isPennDotStandard, resolvePennDotCode } from '../services/pennDotStandard.ts';
import type { StandardDefinition } from '../contexts/types/CadManager.types.ts';

// A robust check for finite numbers.
const isFiniteNumber = (val: any): val is number => typeof val === 'number' && isFinite(val);

// ── Symbol table name / linetype handling ───────────────────────────────────
// AutoCAD (and Civil 3D) validate the DXF symbol tables far more strictly than
// IntelliCAD/Carlson do. Two rules matter here:
//   1. Symbol names (layers, linetypes) may not contain < > / \ " : ; ? * | = ,
//   2. Every linetype referenced by a LAYER record (group 6) MUST have a matching
//      LTYPE table record. A missing definition makes AutoCAD abort the import with
//      "Undefined line type <X> in LayerTableRecord <Y>" followed by
//      "Invalid or incomplete DXF input -- drawing discarded."

const INVALID_SYMBOL_NAME_CHARS = /[<>\/\\":;?*|=,`]/g;

const sanitizeSymbolName = (name: string, fallback: string): string => {
    const cleaned = (name ?? '')
        .replace(INVALID_SYMBOL_NAME_CHARS, '_')
        // Control characters are also rejected by AutoCAD's symbol table parser.
        .replace(/[\x00-\x1F\x7F]/g, '')
        .trim()
        .slice(0, 255);
    return cleaned.length > 0 ? cleaned : fallback;
};

/**
 * Standard AutoCAD (acad.lin) linetype patterns.
 * Element convention matches dxf-writer: > 0 dash, < 0 gap, 0 dot.
 */
const STANDARD_LINE_TYPES: Record<string, { description: string; elements: number[] }> = {
    CONTINUOUS: { description: 'Solid line', elements: [] },
    BORDER: { description: 'Border __ __ . __ __ . __ __ . ', elements: [0.5, -0.25, 0.5, -0.25, 0, -0.25] },
    BORDER2: { description: 'Border (.5x) __.__.__.__.__.__. ', elements: [0.25, -0.125, 0.25, -0.125, 0, -0.125] },
    BORDERX2: { description: 'Border (2x) ____  ____  .  ___ ', elements: [1.0, -0.5, 1.0, -0.5, 0, -0.5] },
    CENTER: { description: 'Center ____ _ ____ _ ____ _ ____', elements: [1.25, -0.25, 0.25, -0.25] },
    CENTER2: { description: 'Center (.5x) ___ _ ___ _ ___ _ ', elements: [0.75, -0.125, 0.125, -0.125] },
    CENTERX2: { description: 'Center (2x) ________  __  _____', elements: [2.5, -0.5, 0.5, -0.5] },
    DASHDOT: { description: 'Dash dot __ . __ . __ . __ . __', elements: [0.5, -0.25, 0, -0.25] },
    DASHDOT2: { description: 'Dash dot (.5x) _._._._._._._. ', elements: [0.25, -0.125, 0, -0.125] },
    DASHDOTX2: { description: 'Dash dot (2x) ____  .  ____  . ', elements: [1.0, -0.5, 0, -0.5] },
    DASHED: { description: 'Dashed __ __ __ __ __ __ __ __ ', elements: [0.5, -0.25] },
    DASHED2: { description: 'Dashed (.5x) _ _ _ _ _ _ _ _ _ ', elements: [0.25, -0.125] },
    DASHEDX2: { description: 'Dashed (2x) ____  ____  ____ ', elements: [1.0, -0.5] },
    DIVIDE: { description: 'Divide __ . . __ . . __ . . __ ', elements: [0.5, -0.25, 0, -0.25, 0, -0.25] },
    DIVIDE2: { description: 'Divide (.5x) _.._.._.._.._.._', elements: [0.25, -0.125, 0, -0.125, 0, -0.125] },
    DIVIDEX2: { description: 'Divide (2x) ____  . .  ____ ', elements: [1.0, -0.5, 0, -0.5, 0, -0.5] },
    DOT: { description: 'Dot . . . . . . . . . . . . . . ', elements: [0, -0.25] },
    DOT2: { description: 'Dot (.5x) ....................', elements: [0, -0.125] },
    DOTX2: { description: 'Dot (2x) .  .  .  .  .  .  .  ', elements: [0, -0.5] },
    DOTTED: { description: 'Dotted . . . . . . . . . . . . ', elements: [0, -5.0] },
    HIDDEN: { description: 'Hidden __ __ __ __ __ __ __ __', elements: [0.25, -0.125] },
    HIDDEN2: { description: 'Hidden (.5x) _ _ _ _ _ _ _ _ ', elements: [0.125, -0.0625] },
    HIDDENX2: { description: 'Hidden (2x) ____ ____ ____ ', elements: [0.5, -0.25] },
    PHANTOM: { description: 'Phantom ______  __  __  ______', elements: [1.25, -0.25, 0.25, -0.25, 0.25, -0.25] },
    PHANTOM2: { description: 'Phantom (.5x) ___ _ _ ___ _ _ ', elements: [0.625, -0.125, 0.125, -0.125, 0.125, -0.125] },
    PHANTOMX2: { description: 'Phantom (2x) ____________    ', elements: [2.5, -0.5, 0.5, -0.5, 0.5, -0.5] },
};

// Pattern used when a drawing references a linetype we have no definition for
// (e.g. a custom "FENCELINE" from a CAD standard). Emitting a real LTYPE record
// keeps the intended name in the drawing while satisfying AutoCAD's validation.
const PLACEHOLDER_LINE_TYPE_ELEMENTS = [0.5, -0.25];

const registerStandardLineTypes = (d: Drawing, knownLineTypes: Set<string>) => {
    for (const [name, def] of Object.entries(STANDARD_LINE_TYPES)) {
        d.addLineType(name, def.description, def.elements);
        knownLineTypes.add(name);
    }
};

/**
 * Returns a linetype name that is guaranteed to exist in the LTYPE table,
 * registering a definition on demand for unknown (custom) names.
 */
const resolveLineType = (d: Drawing, knownLineTypes: Set<string>, lineType: string | undefined): string => {
    const requested = (lineType ?? '').trim();
    if (requested.length === 0) return 'CONTINUOUS';

    const name = sanitizeSymbolName(requested, 'CONTINUOUS').toUpperCase();
    if (name === 'BYLAYER' || name === 'BYBLOCK') return 'CONTINUOUS';
    if (knownLineTypes.has(name)) return name;

    d.addLineType(name, name, PLACEHOLDER_LINE_TYPE_ELEMENTS);
    knownLineTypes.add(name);
    return name;
};

const normalizeLayerName = (layer: string | undefined, fallback: string): string => {
    const trimmed = layer?.trim();
    if (!trimmed || trimmed.length === 0) return fallback;
    return sanitizeSymbolName(trimmed, fallback);
};

const ensureLayer = (
    d: Drawing,
    knownLayers: Set<string>,
    knownLineTypes: Set<string>,
    layerName: string,
    fallbackLineType: string = 'CONTINUOUS',
) => {
    if (knownLayers.has(layerName)) return;
    d.addLayer(layerName, Drawing.ACI.WHITE, resolveLineType(d, knownLineTypes, fallbackLineType));
    knownLayers.add(layerName);
};

// ── PennDOT preset mapping (DXF) ────────────────────────────────────────────
// Legal boundary: only public PennDOT preset data that the user fetched or
// uploaded is used. Nothing is bundled, and non-PennDOT exports are unchanged.

const XDATA_APP_NAME = 'LANDSURV_AI';

const parseTrueColor = (rgb: string | undefined): number | null => {
    if (!rgb) return null;
    const match = /^#?([0-9a-fA-F]{6})$/.exec(rgb.trim());
    if (!match) return null;
    return parseInt(match[1], 16);
};

const cleanXDataValue = (value: string): string =>
    (value ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 255) || '-';

interface DxfPennDotResolution {
    mapped: boolean;
    code: string;
    cell: string;
    pointLayer: string;
    lineLayer: string;
    linetype: string;
}

const resolveDxfPennDot = (
    standard: StandardDefinition,
    aliases: Record<string, string>,
    codeByEntityId: Record<string, string> | undefined,
    entityId: string | undefined,
    rawCode: string | undefined,
): DxfPennDotResolution => {
    const override = entityId ? codeByEntityId?.[entityId] : undefined;
    const raw = (override ?? rawCode ?? '').trim();
    const resolved = resolvePennDotCode(standard, raw, { aliases });
    if (resolved.mapped) {
        return {
            mapped: true,
            code: resolved.code,
            cell: resolved.cell,
            pointLayer: resolved.pointLayer,
            lineLayer: resolved.lineLayer,
            linetype: resolved.linetype,
        };
    }
    return { mapped: false, code: raw, cell: '-', pointLayer: '-', lineLayer: '-', linetype: 'CONTINUOUS' };
};

const pennDotXDataValues = (
    resolution: DxfPennDotResolution,
    sourceId: string,
    standard: StandardDefinition,
): string[] => {
    const meta = standard.pennDotMeta;
    const marker = `PENNDOT|${standard.version ?? 'unknown'}|${standard.source ?? 'unknown'}${meta?.retrievedAt ? `|${meta.retrievedAt}` : ''}`;
    return [
        cleanXDataValue(resolution.code),
        cleanXDataValue(resolution.cell),
        cleanXDataValue(sourceId),
        cleanXDataValue(marker),
    ];
};

/**
 * Append XDATA (group 1001 app name + group 1000 strings) to the last shape
 * drawn on a layer. dxf-writer has no XDATA API, so the shape's tags() writer
 * is wrapped; the pairs are written at the end of the entity record.
 */
const attachXDataToLastShape = (d: Drawing, layerName: string, values: string[]) => {
    const layers = (d as unknown as { layers?: Record<string, { shapes?: Array<{ tags?: (manager: unknown) => void }> }> }).layers;
    const shapes = layers?.[layerName]?.shapes;
    const shape = shapes && shapes.length > 0 ? shapes[shapes.length - 1] : null;
    if (!shape || typeof shape.tags !== 'function') return;
    const originalTags = shape.tags.bind(shape);
    shape.tags = (manager: unknown) => {
        originalTags(manager);
        const tags = manager as { push: (code: number, value: string | number) => void };
        tags.push(1001, XDATA_APP_NAME);
        for (const value of values) tags.push(1000, value);
    };
};

// ── Handle allocation ───────────────────────────────────────────────────────
// Raw entities appended after dxf-writer has serialized the drawing need handles
// that (a) don't collide with the generated ones and (b) stay below $HANDSEED.
// AutoCAD rejects files whose $HANDSEED is not greater than every handle used.

const HANDLE_CODES = new Set(['5', '105']);

const maxHandleIn = (dxf: string): number => {
    const lines = dxf.split('\n');
    let max = 0;
    for (let i = 0; i + 1 < lines.length; i += 2) {
        if (!HANDLE_CODES.has(lines[i].trim())) continue;
        // $HANDSEED is stored as a group 5 value but is not an object handle.
        if (i >= 2 && lines[i - 2].trim() === '9' && lines[i - 1].trim() === '$HANDSEED') continue;
        const value = parseInt((lines[i + 1] ?? '').trim(), 16);
        if (Number.isFinite(value) && value > max) max = value;
    }
    return max;
};

const createHandleAllocator = (start: number) => {
    let next = Math.max(start, 1);
    return {
        next: () => (next++).toString(16).toUpperCase(),
        peek: () => next,
    };
};

type HandleAllocator = ReturnType<typeof createHandleAllocator>;

const applyHandseed = (dxf: string, seed: number): string => {
    const seedHex = Math.max(seed, 1).toString(16).toUpperCase();
    return dxf.replace(/(\n9\n\$HANDSEED\n5\n)[^\n]*/, `$1${seedHex}`);
};

// ── MTEXT helpers ───────────────────────────────────────────────────────────
// A single DXF group value may not exceed 255 bytes. MTEXT contents longer than
// that must be split into 250-character group 3 chunks followed by a group 1
// remainder, otherwise AutoCAD discards the whole file.

const MTEXT_CHUNK_SIZE = 250;

const splitMTextValue = (text: string): string[] => {
    if (text.length <= MTEXT_CHUNK_SIZE) return [text];
    const chunks: string[] = [];
    let rest = text;
    while (rest.length > MTEXT_CHUNK_SIZE) {
        let size = MTEXT_CHUNK_SIZE;
        // Never split in the middle of a "\X" MTEXT escape sequence.
        let trailingBackslashes = 0;
        while (trailingBackslashes < size && rest[size - 1 - trailingBackslashes] === '\\') trailingBackslashes++;
        if (trailingBackslashes % 2 === 1) size -= 1;
        chunks.push(rest.slice(0, size));
        rest = rest.slice(size);
    }
    chunks.push(rest);
    return chunks;
};

/** Emits the group 3 / group 1 tag pairs for an MTEXT contents string. */
const mtextValueTags = (text: string): string => {
    const chunks = splitMTextValue(text);
    let out = '';
    for (let i = 0; i < chunks.length - 1; i++) out += `3\n${chunks[i]}\n`;
    out += `1\n${chunks[chunks.length - 1]}\n`;
    return out;
};

/** Same as mtextValueTags but returns a flat [code, value, ...] array. */
const mtextValueTagArray = (text: string): string[] => {
    const chunks = splitMTextValue(text);
    const tags: string[] = [];
    for (let i = 0; i < chunks.length - 1; i++) tags.push('3', chunks[i]);
    tags.push('1', chunks[chunks.length - 1]);
    return tags;
};

// ── Contour polyline joining ────────────────────────────────────────────────
type ContourChain = { layerName: string; elev: number; vertices: [number, number][] };

/**
 * Groups contour SurveyLine segments by (layer, elevation) then chains
 * end-to-end connected segments into continuous polylines.
 * Returns one ContourChain per connected run.
 */
function joinContourSegments(contourLines: SurveyLine[]): ContourChain[] {
    if (contourLines.length === 0) return [];

    // Group segments by DXF layer name + elevation
    const groups = new Map<string, { layerName: string; elev: number; segs: Array<{ x1: number; y1: number; x2: number; y2: number }> }>();
    for (const line of contourLines) {
        if (!line.fromPt || !line.toPt) continue;
        const elev = line.fromPt.z ?? 0;
        const defaultLayer = line.type === 'contour-major' ? 'CONTOUR_MAJOR' : 'CONTOUR_MINOR';
        const layerName = normalizeLayerName(line.layer, defaultLayer);
        const key = `${layerName}:${elev}`;
        if (!groups.has(key)) groups.set(key, { layerName, elev, segs: [] });
        groups.get(key)!.segs.push({ x1: line.fromPt.x, y1: line.fromPt.y, x2: line.toPt.x, y2: line.toPt.y });
    }

    const result: ContourChain[] = [];
    const PREC = 4;
    const ptKey = (x: number, y: number) => `${x.toFixed(PREC)},${y.toFixed(PREC)}`;

    for (const { layerName, elev, segs } of groups.values()) {
        // Build endpoint → [{segIdx, which end}] map for O(n) chaining
        const endMap = new Map<string, Array<{ idx: number; end: 'start' | 'end' }>>();
        for (let i = 0; i < segs.length; i++) {
            const { x1, y1, x2, y2 } = segs[i];
            for (const [kx, ky, end] of [[x1, y1, 'start' as const], [x2, y2, 'end' as const]]) {
                const k = ptKey(kx as number, ky as number);
                if (!endMap.has(k)) endMap.set(k, []);
                endMap.get(k)!.push({ idx: i, end: end as 'start' | 'end' });
            }
        }

        const used = new Set<number>();

        for (let start = 0; start < segs.length; start++) {
            if (used.has(start)) continue;
            used.add(start);

            const chain: [number, number][] = [
                [segs[start].x1, segs[start].y1],
                [segs[start].x2, segs[start].y2],
            ];

            // Extend forward from tail
            let ext = true;
            while (ext) {
                ext = false;
                const [tx, ty] = chain[chain.length - 1];
                for (const c of endMap.get(ptKey(tx, ty)) ?? []) {
                    if (used.has(c.idx)) continue;
                    used.add(c.idx);
                    const s = segs[c.idx];
                    chain.push(c.end === 'start' ? [s.x2, s.y2] : [s.x1, s.y1]);
                    ext = true; break;
                }
            }

            // Extend backward from head
            ext = true;
            while (ext) {
                ext = false;
                const [hx, hy] = chain[0];
                for (const c of endMap.get(ptKey(hx, hy)) ?? []) {
                    if (used.has(c.idx)) continue;
                    used.add(c.idx);
                    const s = segs[c.idx];
                    chain.unshift(c.end === 'end' ? [s.x1, s.y1] : [s.x2, s.y2]);
                    ext = true; break;
                }
            }

            result.push({ layerName, elev, vertices: chain });
        }
    }

    return result;
}

/**
 * Converts joined contour chains into raw DXF LWPOLYLINE entities.
 * Group code 38 sets the uniform Z elevation for the entire polyline.
 *
 * IMPORTANT: AutoCAD 2010+ (and Civil 3D, BricsCAD, etc.) silently DROP any
 * LWPOLYLINE that is missing the AcDbEntity / AcDbPolyline subclass markers
 * and a unique entity handle (group 5). Earlier versions of this writer
 * omitted those, which is why contours stopped appearing in CAD on import.
 */
function contourChainsToRawDxf(chains: ContourChain[], handles: HandleAllocator): string {
    let out = '';
    for (const { layerName, elev, vertices } of chains) {
        if (vertices.length < 2) continue;
        const handleHex = handles.next();
        out += `0\nLWPOLYLINE\n`;
        out += `5\n${handleHex}\n`;            // unique entity handle (required)
        out += `100\nAcDbEntity\n`;            // entity subclass marker (required)
        out += `8\n${layerName}\n`;            // layer
        out += `100\nAcDbPolyline\n`;          // polyline subclass marker (required)
        out += `90\n${vertices.length}\n`;     // vertex count
        out += `70\n0\n`;                      // flags: 0 = open polyline
        out += `38\n${elev.toFixed(4)}\n`;     // elevation (Z applied to whole polyline)
        for (const [x, y] of vertices) {
            out += `10\n${x.toFixed(4)}\n20\n${y.toFixed(4)}\n`;
        }
    }
    return out;
}

function hexToTrueColorInt(hex?: string): number | null {
    if (!hex) return null;
    const clean = hex.trim().replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    return parseInt(clean, 16);
}

function steepSlopeFillsToRawDxf(
    steepSlopeFillLines: SurveyLine[],
    style: 'solid' | 'hatch' | 'native-hatch',
    handles: HandleAllocator,
): string {
    let out = '';
    const hatchTs = [0.2, 0.4, 0.6, 0.8];

    for (const line of steepSlopeFillLines) {
        const pts = line.fillPath;
        if (!pts || pts.length < 3) continue;
        const [a, b, c] = pts;
        const layerName = normalizeLayerName(line.layer, 'LINES');
        const trueColor = hexToTrueColorInt(line.color);

        if (style === 'solid') {
            const handleHex = handles.next();
            out += `0\nSOLID\n`;
            out += `5\n${handleHex}\n`;
            out += `100\nAcDbEntity\n`;
            out += `8\n${layerName}\n`;
            if (trueColor !== null) out += `420\n${trueColor}\n`;
            out += `100\nAcDbTrace\n`;
            out += `10\n${a.x.toFixed(4)}\n20\n${a.y.toFixed(4)}\n30\n${(a.z ?? 0).toFixed(4)}\n`;
            out += `11\n${b.x.toFixed(4)}\n21\n${b.y.toFixed(4)}\n31\n${(b.z ?? 0).toFixed(4)}\n`;
            out += `12\n${c.x.toFixed(4)}\n22\n${c.y.toFixed(4)}\n32\n${(c.z ?? 0).toFixed(4)}\n`;
            out += `13\n${c.x.toFixed(4)}\n23\n${c.y.toFixed(4)}\n33\n${(c.z ?? 0).toFixed(4)}\n`;
        } else if (style === 'hatch') {
            for (let i = 0; i < hatchTs.length; i++) {
                const t = hatchTs[i];
                const p1x = a.x + (b.x - a.x) * t;
                const p1y = a.y + (b.y - a.y) * t;
                const p1z = (a.z ?? 0) + ((b.z ?? 0) - (a.z ?? 0)) * t;
                const p2x = a.x + (c.x - a.x) * t;
                const p2y = a.y + (c.y - a.y) * t;
                const p2z = (a.z ?? 0) + ((c.z ?? 0) - (a.z ?? 0)) * t;

                const handleHex = handles.next();
                out += `0\nLINE\n`;
                out += `5\n${handleHex}\n`;
                out += `100\nAcDbEntity\n`;
                out += `8\n${layerName}\n`;
                if (trueColor !== null) out += `420\n${trueColor}\n`;
                out += `100\nAcDbLine\n`;
                out += `10\n${p1x.toFixed(4)}\n20\n${p1y.toFixed(4)}\n30\n${p1z.toFixed(4)}\n`;
                out += `11\n${p2x.toFixed(4)}\n21\n${p2y.toFixed(4)}\n31\n${p2z.toFixed(4)}\n`;
            }
        } else {
            // Native DXF HATCH entity with a single polyline boundary path.
            // Pattern: ANSI31 for robust cross-CAD compatibility.
            const handleHex = handles.next();
            out += `0\nHATCH\n`;
            out += `5\n${handleHex}\n`;
            out += `100\nAcDbEntity\n`;
            out += `8\n${layerName}\n`;
            if (trueColor !== null) out += `420\n${trueColor}\n`;
            out += `100\nAcDbHatch\n`;
            out += `10\n0.0\n20\n0.0\n30\n0.0\n`; // elevation point
            out += `210\n0.0\n220\n0.0\n230\n1.0\n`; // extrusion
            out += `2\nANSI31\n`; // hatch pattern name
            out += `70\n0\n`; // not solid fill
            out += `71\n0\n`; // non-associative
            out += `91\n1\n`; // one boundary path

            // Boundary path data (polyline path)
            out += `92\n2\n`; // polyline path flag
            out += `72\n1\n`; // has bulge flag
            out += `73\n1\n`; // closed
            out += `93\n3\n`; // number of polyline vertices
            for (const p of [a, b, c]) {
                out += `10\n${p.x.toFixed(4)}\n20\n${p.y.toFixed(4)}\n42\n0.0\n`;
            }
            out += `97\n0\n`; // no source boundary objects

            // Pattern definition (single ANSI31 line family)
            out += `75\n0\n`; // odd parity fill
            out += `76\n1\n`; // predefined pattern type
            out += `52\n0.0\n`; // pattern angle
            out += `41\n1.0\n`; // pattern scale
            out += `77\n0\n`; // not double
            out += `78\n1\n`; // one pattern definition line
            out += `53\n45.0\n`; // pattern line angle
            out += `43\n0.0\n44\n0.0\n`; // base point
            out += `45\n0.0\n46\n0.2\n`; // offset
            out += `79\n2\n`; // dash item count
            out += `49\n0.2\n49\n-0.1\n`; // dash pattern
            out += `47\n1.0\n`; // pixel size
            out += `98\n0\n`; // no seed points
        }
    }

    return out;
}

export function canvasHatchesToRawDxf(
    hatches: CanvasHatch[],
    customHatches: HatchDefinition[],
    handles: HandleAllocator,
): string {
    let out = '';

    for (const h of hatches) {
        if (h.hidden || !h.loops || h.loops.length === 0) continue;
        const validLoops = h.loops.filter(l => l.vertices && l.vertices.length >= 3);
        if (validLoops.length === 0) continue;

        const layerName = normalizeLayerName(h.layer, 'HATCH');
        const trueColor = hexToTrueColorInt(h.color);
        const patDef = getHatchByName(h.patternName, customHatches);
        const patName = (patDef?.name || h.patternName || 'ANSI31').toUpperCase();
        const isSolid = patName === 'SOLID' || (patDef ? patDef.lines.length === 0 && patName === 'SOLID' : false);
        const scale = Number.isFinite(h.scale) && h.scale > 0 ? h.scale : 1.0;
        const angleDeg = Number.isFinite(h.angleDeg) ? h.angleDeg : 0.0;
        const angleRad = (angleDeg * Math.PI) / 180;
        const cosA = Math.cos(angleRad);
        const sinA = Math.sin(angleRad);

        const handleHex = handles.next();
        out += `0\nHATCH\n`;
        out += `5\n${handleHex}\n`;
        out += `100\nAcDbEntity\n`;
        out += `8\n${layerName}\n`;
        if (trueColor !== null) out += `420\n${trueColor}\n`;
        out += `100\nAcDbHatch\n`;
        out += `10\n0.0\n20\n0.0\n30\n0.0\n`; // elevation point
        out += `210\n0.0\n220\n0.0\n230\n1.0\n`; // extrusion
        out += `2\n${patName}\n`;
        out += `70\n${isSolid ? 1 : 0}\n`; // 1 = solid fill, 0 = pattern fill
        out += `71\n0\n`; // non-associative
        out += `91\n${validLoops.length}\n`; // number of boundary paths

        for (let idx = 0; idx < validLoops.length; idx++) {
            const loop = validLoops[idx];
            // 92: boundary path type flag: 2 = Polyline, +1 = External (outer), +16 = Outermost (hole)
            const pathFlag = loop.isHole ? 18 : 3;
            out += `92\n${pathFlag}\n`;
            out += `72\n1\n`; // has bulge
            out += `73\n1\n`; // is closed
            out += `93\n${loop.vertices.length}\n`;
            for (const v of loop.vertices) {
                out += `10\n${v.x.toFixed(4)}\n20\n${v.y.toFixed(4)}\n42\n0.0\n`;
            }
            out += `97\n0\n`; // 0 source boundary objects
        }

        out += `75\n0\n`; // Hatch style: 0 = Hatch "odd parity" area (normal island detection)
        out += `76\n${patDef?.isAcadStandard === false ? 0 : 1}\n`; // 1 = Predefined, 0 = User-defined

        if (!isSolid) {
            const defLines = patDef && patDef.lines.length > 0
                ? patDef.lines
                : [{ angle: 45, originX: 0, originY: 0, deltaX: 0, deltaY: 0.125 }];

            out += `52\n${angleDeg.toFixed(4)}\n`;
            out += `41\n${scale.toFixed(4)}\n`;
            out += `77\n0\n`; // not double
            out += `78\n${defLines.length}\n`;

            for (const l of defLines) {
                const effAngle = l.angle + angleDeg;
                const ox = (l.originX * cosA - l.originY * sinA) * scale;
                const oy = (l.originX * sinA + l.originY * cosA) * scale;
                const dx = (l.deltaX * cosA - l.deltaY * sinA) * scale;
                const dy = (l.deltaX * sinA + l.deltaY * cosA) * scale;
                const dashes = l.dashes ?? [];

                out += `53\n${effAngle.toFixed(4)}\n`;
                out += `43\n${ox.toFixed(4)}\n44\n${oy.toFixed(4)}\n`;
                out += `45\n${dx.toFixed(4)}\n46\n${dy.toFixed(4)}\n`;
                out += `79\n${dashes.length}\n`;
                for (const d of dashes) {
                    out += `49\n${(d * scale).toFixed(4)}\n`;
                }
            }
        }

        out += `47\n1.0\n`; // pixel size
        out += `98\n0\n`; // 0 seed points
    }

    return out;
}

function parcelLabelsToRawMText(
    parcelLabels: ParcelLabel[],
    textHeight: number,
    parcelLabelFormatter: ParcelLabelFormatter,
    parcelCadTextStyles: ParcelCadTextStyle[],
    propertyOwnerCategory: AnnotationCategoryStyle | null | undefined,
    handles: HandleAllocator,
): string {
    let out = '';
    const escLine = (s: string) => s.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}').trim();
    const sanitizeFont = (name: string | undefined): string => (name ?? '').replace(/[{};]/g, '').trim();
    const textStyle = resolveEffectiveParcelTextStyle(parcelLabelFormatter, parcelCadTextStyles, propertyOwnerCategory);

    for (const label of parcelLabels) {
        if (!isFiniteNumber(label.x) || !isFiniteNumber(label.y)) continue;
        const lines = buildParcelLabelLines(label, parcelLabelFormatter)
            .map(line => applyAnnotationTextCase(line, textStyle.textCase));
        if (lines.length === 0) continue;

        const handleHex = handles.next();
        const textCore = lines.map(escLine).join('\\P');
        const fontName = sanitizeFont(textStyle.fontFamily);
        const italicFlag = textStyle.fontItalic ? 1 : 0;
        const boldFlag = textStyle.fontBold ? 1 : 0;
        const text = fontName ? `{\\f${fontName}|b${boldFlag}|i${italicFlag};${textCore}}` : textCore;
        const rotation = isFiniteNumber(label.angle) ? label.angle : 0;

        out += `0\nMTEXT\n`;
        out += `5\n${handleHex}\n`;
        out += `100\nAcDbEntity\n`;
        out += `8\nPARCEL_LABELS\n`;
        out += `100\nAcDbMText\n`;
        out += `10\n${label.x.toFixed(4)}\n20\n${label.y.toFixed(4)}\n30\n0.0000\n`;
        out += `40\n${textHeight.toFixed(4)}\n`;
        out += `41\n0.0000\n`;
        out += `71\n5\n`; // middle center attachment
        out += `72\n1\n`; // left-to-right text flow
        out += `50\n${rotation.toFixed(4)}\n`;
        out += `73\n2\n`; // line spacing style: exact
        out += `44\n${textStyle.lineSpacing.toFixed(3)}\n`;
        out += `7\nSTANDARD\n`;
        out += mtextValueTags(text);
    }

    return out;
}

const areaLabelLayer = (label: MapAreaLabel): string =>
    normalizeLayerName(
        label.layer,
        label.category === 'flood-zones' ? 'FEMA_FLOOD_LABELS' : 'SOIL_MAP_UNIT_LABELS',
    );

/**
 * SSURGO soil-map-unit / FEMA zone centroid annotations as MTEXT, so the
 * exported drawing carries the same labels the canvas shows (soil symbols like
 * BaB or Cy). Styling follows the shared annotation-category settings.
 */
function areaLabelsToRawMText(
    areaLabels: MapAreaLabel[],
    textHeight: number,
    annotationCategories: AnnotationCategoryStyle[],
    parcelCadTextStyles: ParcelCadTextStyle[],
    handles: HandleAllocator,
): string {
    let out = '';
    const escLine = (s: string) => s.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}').trim();
    const sanitizeFont = (name: string | undefined): string => (name ?? '').replace(/[{};]/g, '').trim();

    for (const label of areaLabels) {
        if (label.visible === false) continue;
        if (!isFiniteNumber(label.x) || !isFiniteNumber(label.y)) continue;

        const category = annotationCategories.find(entry => entry.id === label.category);
        const textStyle = resolveAnnotationCategoryTextStyle(category, parcelCadTextStyles);
        if (!textStyle.visible) continue;

        const lines = label.lines
            .map(line => applyAnnotationTextCase(line, textStyle.textCase))
            .filter(line => line.trim().length > 0);
        if (lines.length === 0) continue;

        const handleHex = handles.next();
        const textCore = lines.map(escLine).join('\\P');
        const fontName = sanitizeFont(textStyle.fontFamily);
        const italicFlag = textStyle.fontItalic ? 1 : 0;
        const boldFlag = textStyle.fontBold ? 1 : 0;
        const text = fontName ? `{\\f${fontName}|b${boldFlag}|i${italicFlag};${textCore}}` : textCore;
        const rotation = isFiniteNumber(label.angle) ? label.angle : 0;
        const height = textHeight * (isFiniteNumber(textStyle.scale) && textStyle.scale > 0 ? textStyle.scale : 1);

        out += `0\nMTEXT\n`;
        out += `5\n${handleHex}\n`;
        out += `100\nAcDbEntity\n`;
        out += `8\n${areaLabelLayer(label)}\n`;
        out += `100\nAcDbMText\n`;
        out += `10\n${label.x.toFixed(4)}\n20\n${label.y.toFixed(4)}\n30\n0.0000\n`;
        out += `40\n${Math.max(0.1, height).toFixed(4)}\n`;
        out += `41\n0.0000\n`;
        out += `71\n5\n`; // middle center attachment
        out += `72\n1\n`; // left-to-right text flow
        out += `50\n${rotation.toFixed(4)}\n`;
        out += `73\n2\n`; // line spacing style: exact
        out += `44\n${textStyle.lineSpacing.toFixed(3)}\n`;
        out += `7\nSTANDARD\n`;
        out += mtextValueTags(text);
    }

    return out;
}

type DxfTextStyleOverride = {
    fontFamily?: string;
    fontBold?: boolean;
    fontItalic?: boolean;
    textCase?: 'original' | 'uppercase';
    lineSpacing?: number;
};

function convertTextEntitiesToMText(
    dxf: string,
    handles: HandleAllocator,
    textStyleOverridesByLayer: Record<string, DxfTextStyleOverride> = {},
): string {
    const lines = dxf.split(/\r?\n/);
    const output: string[] = [];
    const textEntityNames = new Set(['TEXT', 'MTEXT']);
    const clampLineSpacing = (value: number | undefined): number => {
        if (typeof value !== 'number' || !isFinite(value)) return 1.2;
        return Math.min(2, Math.max(0.8, value));
    };
    const sanitizeFont = (name: string | undefined): string => (name ?? '').replace(/[{};]/g, '').trim();
    const escLine = (s: string) => s.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}');

    const findValue = (block: string[], code: string): string | null => {
        for (let i = 0; i < block.length - 1; i += 2) {
            if (block[i] === code) return block[i + 1];
        }
        return null;
    };

    const convertBlock = (block: string[]): string[] => {
        const entityType = findValue(block, '0');
        if (entityType !== 'TEXT') return block;

        const text = findValue(block, '1') ?? '';
        const rawHeight = parseFloat(findValue(block, '40') ?? '');
        // AutoCAD rejects MTEXT with a non-positive text height.
        const height = (Number.isFinite(rawHeight) && rawHeight > 0 ? rawHeight : 1).toFixed(4);
        const rotation = findValue(block, '50') ?? '0.0';
        const layer = findValue(block, '8') ?? '0';
        const x = findValue(block, '10') ?? '0.0';
        const y = findValue(block, '20') ?? '0.0';
        const z = findValue(block, '30') ?? '0.0';
        const style = findValue(block, '7') ?? 'STANDARD';
        const handle = findValue(block, '5');
        const layerStyle = textStyleOverridesByLayer[layer];
        const transformedText = applyAnnotationTextCase(text, layerStyle?.textCase ?? 'original');
        const textCore = escLine(transformedText).replace(/\r\n|\r|\n/g, '\\P');
        const fontName = sanitizeFont(layerStyle?.fontFamily);
        const italicFlag = layerStyle?.fontItalic ? 1 : 0;
        const boldFlag = layerStyle?.fontBold ? 1 : 0;
        const textWithFormatting = fontName
            ? `{\\f${fontName}|b${boldFlag}|i${italicFlag};${textCore}}`
            : textCore;
        const lineSpacing = clampLineSpacing(layerStyle?.lineSpacing);
        // Preserve trailing XDATA (feature-code attributes) across TEXT → MTEXT.
        const xdataStart = block.findIndex((code, index) => index % 2 === 0 && code === '1001');
        const xdata = xdataStart >= 0 ? block.slice(xdataStart) : [];

        return [
            '0', 'MTEXT',
            '5', handle && handle.length > 0 ? handle : handles.next(),
            '100', 'AcDbEntity',
            '8', layer,
            '100', 'AcDbMText',
            '10', x,
            '20', y,
            '30', z,
            '40', height,
            '41', '0.0',
            '71', '5',
            '72', '1',
            '50', rotation,
            '73', '2',
            '44', lineSpacing.toFixed(3),
            '7', style,
            ...mtextValueTagArray(textWithFormatting),
            ...xdata,
        ];
    };

    let i = 0;
    while (i < lines.length) {
        if (lines[i] === '0' && i + 1 < lines.length && textEntityNames.has(lines[i + 1])) {
            const block: string[] = ['0', lines[i + 1]];
            i += 2;
            while (i < lines.length) {
                if (lines[i] === '0' && i + 1 < lines.length) break;
                block.push(lines[i], lines[i + 1] ?? '');
                i += 2;
            }
            const converted = convertBlock(block);
            output.push(...converted);
            continue;
        }
        output.push(lines[i]);
        i += 1;
    }

    return output.join('\n');
}


// ── Line curves (arcs) ──────────────────────────────────────────────────────
// A curve SurveyLine stores a radius, arc length and direction; a tangent
// bearing is optional and its text format varies between deeds. Resolving the
// geometry must therefore go through resolveArcGeometry() — the same resolver
// the canvas renderer, hit-testing, offset and hatch tracing use — instead of
// requiring a tangent bearing and re-parsing it here.

type DxfPoint2D = { x: number; y: number };

const isCurveLine = (line: SurveyLine): boolean => Boolean(line.isCurve) && !line.isCircle;

const resolveLineArc = (line: SurveyLine, p1: DxfPoint2D, p2: DxfPoint2D): ArcGeometry | null => {
    const radius = Number(line.curveRadius);
    const arcLength = Number(line.arcLength);
    if (!Number.isFinite(radius) || radius <= 0) return null;
    if (!Number.isFinite(arcLength) || arcLength <= 0) return null;
    return resolveArcGeometry(p1, p2, {
        radius,
        arcLength,
        center: line.circleCenter ? { x: line.circleCenter.x, y: line.circleCenter.y } : undefined,
        curveDirection: line.curveDirection,
        tangentBearing: line.tangentBearing,
        chordBearing: line.chordBearing,
        bearing: line.bearing,
    });
};

export type DxfCurveIssueReason = 'curve-parameters-missing' | 'arc-geometry-unresolved';

export interface DxfCurveIssue {
    from: string;
    to: string;
    layer: string;
    reason: DxfCurveIssueReason;
    detail: string;
}

/**
 * Lists curve segments that will NOT reach CAD as arcs. generateDxf() falls
 * back to a straight chord for these, so callers can warn the user instead of
 * silently shipping a drawing whose curves changed shape.
 */
export function collectDxfCurveIssues(lines: SurveyLine[], points: SurveyPoint[] = []): DxfCurveIssue[] {
    const pointMap = new Map<string, DxfPoint2D>();
    for (const p of points) {
        if (isFiniteNumber(p.easting) && isFiniteNumber(p.northing)) {
            pointMap.set(p.pointNumber, { x: p.easting, y: p.northing });
        }
    }

    const issues: DxfCurveIssue[] = [];
    for (const line of lines) {
        if (!isCurveLine(line)) continue;
        if (line.type?.startsWith('contour')) continue;
        if (line.type === 'steep-slope' || line.type === 'steep-slope-preview') continue;

        const fromPt = pointMap.get(line.from)
            ?? (line.fromPt ? { x: line.fromPt.x, y: line.fromPt.y } : null);
        const toPt = pointMap.get(line.to)
            ?? (line.toPt ? { x: line.toPt.x, y: line.toPt.y } : null);
        if (!fromPt || !toPt) continue;

        const layer = normalizeLayerName(line.layer, 'LINES');
        const radius = Number(line.curveRadius);
        const arcLength = Number(line.arcLength);
        if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(arcLength) || arcLength <= 0) {
            issues.push({
                from: line.from,
                to: line.to,
                layer,
                reason: 'curve-parameters-missing',
                detail: `radius=${line.curveRadius ?? 'missing'} arcLength=${line.arcLength ?? 'missing'}`,
            });
            continue;
        }
        if (!resolveLineArc(line, fromPt, toPt)) {
            issues.push({
                from: line.from,
                to: line.to,
                layer,
                reason: 'arc-geometry-unresolved',
                detail: `radius=${radius} arcLength=${arcLength}`,
            });
        }
    }
    return issues;
}

export function generateDxf(
    points: SurveyPoint[],
    lines: SurveyLine[],
    contourLabels: ContourLabel[],
    centerlines: Centerline[],
    options: DxfExportOptions,
    settings: Settings,
    customSymbols: CustomSymbol[],
    parcelLabels: ParcelLabel[] = [],
    parcelLabelFormatter: ParcelLabelFormatter = DEFAULT_PARCEL_LABEL_FORMATTER,
    parcelCadTextStyles: ParcelCadTextStyle[] = [],
    annotationCategories: AnnotationCategoryStyle[] = [],
    dimensions: AnnotationDimension[] = [],
    hatches: CanvasHatch[] = [],
    customHatches: HatchDefinition[] = [],
    annotationMode: BearingDistanceMode = 'both',
    areaLabels: MapAreaLabel[] = [],
): string {
    const { coordinatePrecision } = settings;
    const { includePoints, includeLines, includeCenterlines, pointScale, steepSlopeFillStyle = 'solid' } = options;
    const pennDotConfig = options.pennDot;
    const pennDotStandard = pennDotConfig && isPennDotStandard(pennDotConfig.standard) ? pennDotConfig.standard : null;
    const pennDotAliases = pennDotConfig?.aliases ?? {};
    const pennDotCodeOverrides = pennDotConfig?.codeByEntityId;

    const d = new Drawing();

    // Register the standard acad.lin linetype definitions before any layer
    // references them. AutoCAD/Civil 3D discard the whole file when a
    // LayerTableRecord points at an undefined LTYPE.
    const knownLineTypes = new Set<string>(['BYBLOCK', 'BYLAYER']);
    registerStandardLineTypes(d, knownLineTypes);

    // Define layers
    d.addLayer('POINTS', Drawing.ACI.WHITE, 'CONTINUOUS');
    d.addLayer('POINT_NUMBERS', Drawing.ACI.CYAN, 'CONTINUOUS');
    d.addLayer('POINT_DESCRIPTIONS', Drawing.ACI.MAGENTA, 'CONTINUOUS');
    d.addLayer('POINT_ELEVATIONS', Drawing.ACI.GREEN, 'CONTINUOUS');
    d.addLayer('LINES', Drawing.ACI.YELLOW, 'CONTINUOUS');
    d.addLayer('LINE_ANNOTATIONS', Drawing.ACI.RED, 'CONTINUOUS');
    d.addLayer('CENTERLINE', Drawing.ACI.BLUE, 'CENTER');
    d.addLayer('CONTOUR_MAJOR', 8, 'CONTINUOUS'); // Brownish/Dark Gray
    d.addLayer('CONTOUR_MINOR', 9, 'CONTINUOUS'); // Light Gray
    d.addLayer('CONTOUR_LABELS', Drawing.ACI.WHITE, 'CONTINUOUS');
    d.addLayer('PARCEL_LABELS', Drawing.ACI.GREEN, 'CONTINUOUS');
    d.addLayer('DIMENSIONS', Drawing.ACI.CYAN, 'CONTINUOUS');
    d.addLayer('DISCLAIMER', Drawing.ACI.CYAN, 'CONTINUOUS');
    const knownLayers = new Set([
        'POINTS',
        'POINT_NUMBERS',
        'POINT_DESCRIPTIONS',
        'POINT_ELEVATIONS',
        'LINES',
        'LINE_ANNOTATIONS',
        'CENTERLINE',
        'CONTOUR_MAJOR',
        'CONTOUR_MINOR',
        'CONTOUR_LABELS',
        'PARCEL_LABELS',
        'DIMENSIONS',
        'DISCLAIMER',
    ]);

    if (pennDotStandard) {
        // Define template linetypes before any layer references them.
        for (const lt of pennDotStandard.linetypes ?? []) {
            const name = sanitizeSymbolName(lt.name, '').toUpperCase();
            if (!name || knownLineTypes.has(name)) continue;
            const pattern = Array.isArray(lt.pattern) ? lt.pattern.filter(isFiniteNumber) : [];
            d.addLineType(name, (lt.description || name).replace(/[\r\n]+/g, ' '), pattern);
            knownLineTypes.add(name);
        }
        // Register template layers with their colour, RGB and linetype.
        for (const layerDef of pennDotStandard.layers ?? []) {
            const name = sanitizeSymbolName(layerDef.name, '');
            if (!name || knownLayers.has(name)) continue;
            const aci = typeof layerDef.color === 'number' && Number.isFinite(layerDef.color) && layerDef.color >= 1 && layerDef.color <= 255
                ? Math.round(layerDef.color)
                : Drawing.ACI.WHITE;
            const lt = resolveLineType(d, knownLineTypes, layerDef.lineType);
            d.addLayer(name, aci, lt);
            const trueColor = parseTrueColor(layerDef.colorRgb);
            if (trueColor !== null) {
                const layer = (d as unknown as { layers?: Record<string, { setTrueColor?: (color: number) => void }> }).layers?.[name];
                layer?.setTrueColor?.(trueColor);
            }
            knownLayers.add(name);
        }
        // Register PennDOT cell names as DXF block definitions.
        const blocks = (d as unknown as { blocks?: Record<string, unknown> }).blocks;
        for (const codeDef of pennDotStandard.codes ?? []) {
            const cellRaw = typeof codeDef.symbol === 'string' ? codeDef.symbol.trim() : '';
            if (!cellRaw || cellRaw === '-') continue;
            const cellName = sanitizeSymbolName(cellRaw, '');
            if (!cellName || (blocks && blocks[cellName])) continue;
            (d as unknown as { addBlock?: (name: string) => void }).addBlock?.(cellName);
        }
    }

    const baseTextHeight = 2.5 * pointScale;

    const pointMap = new Map<string, { x: number; y: number; z: number; desc?: string; featureCode?: string; labelOffset?: { x: number; y: number }; symbol?: PointSymbol; layer?: string }>();
    points.forEach(p => {
        if (isFiniteNumber(p.easting) && isFiniteNumber(p.northing)) {
            pointMap.set(p.pointNumber, { x: p.easting, y: p.northing, z: isFiniteNumber(p.elevation) ? p.elevation! : 0, desc: p.description, featureCode: p.featureCode, labelOffset: p.labelOffset, symbol: p.symbol, layer: p.layer });
        }
    });

    const propertyOwnerCategory = annotationCategories.find(category => category.id === 'property-owners') ?? null;
    const boundaryCategory = annotationCategories.find(category => category.id === 'boundary') ?? null;
    const contourLabelsCategory = annotationCategories.find(category => category.id === 'contour-labels') ?? null;
    const boundaryTextStyle = resolveAnnotationCategoryTextStyle(boundaryCategory, parcelCadTextStyles);
    const contourLabelTextStyle = resolveAnnotationCategoryTextStyle(contourLabelsCategory, parcelCadTextStyles);
    const lineAnnotationTextHeight = baseTextHeight * 0.8 * (isFiniteNumber(boundaryTextStyle.scale) ? boundaryTextStyle.scale : 1);
    const contourLabelTextHeight = baseTextHeight * (isFiniteNumber(contourLabelTextStyle.scale) ? contourLabelTextStyle.scale : 1);

    if (includePoints) {
        const symbolScale = baseTextHeight * 0.5;
        const activeCustomSymbols = (customSymbols || []).filter(s => !s.hidden && !s.isDefault);
        const symbolMatchers = activeCustomSymbols.length > 0 ? buildSymbolMatchers(activeCustomSymbols) : [];

        pointMap.forEach((p, pn) => {
            const pointResolution = pennDotStandard
                ? resolveDxfPennDot(pennDotStandard, pennDotAliases, pennDotCodeOverrides, pn, p.featureCode || p.desc || '')
                : null;
            const pointLayer = pointResolution?.mapped && pointResolution.pointLayer !== '-'
                ? normalizeLayerName(pointResolution.pointLayer, normalizeLayerName(p.layer, 'POINTS'))
                : normalizeLayerName(p.layer, 'POINTS');
            ensureLayer(d, knownLayers, knownLineTypes, pointLayer, pointResolution?.mapped ? pointResolution.linetype : 'CONTINUOUS');
            d.setActiveLayer(pointLayer);
            const pointXData = pennDotStandard && pointResolution
                ? pennDotXDataValues(pointResolution, pn, pennDotStandard)
                : null;
            
            let symbolDrawn = false;
            if (activeCustomSymbols.length > 0 && p.desc && settings.showPointSymbols !== false) {
                const resolved = resolveSymbol(p.desc, activeCustomSymbols, symbolMatchers);
                if (resolved.symbol) {
                    const primitives = extractSymbolCadPrimitives(resolved.symbol, {
                        originX: p.x,
                        originY: p.y,
                        worldSize: symbolScale * (resolved.symbol.scale || 1),
                    });
                    if (primitives.length > 0) {
                        drawPrimitivesToDxfWriter(d, primitives);
                        symbolDrawn = true;
                    }
                }
            }
            
            if (!symbolDrawn && p.symbol) {
                const s = symbolScale / 2;
                switch (p.symbol) {
                    case 'circle':
                        d.drawCircle(p.x, p.y, s);
                        symbolDrawn = true;
                        break;
                    case 'square':
                        d.drawPolyline([
                            [p.x - s, p.y - s],
                            [p.x + s, p.y - s],
                            [p.x + s, p.y + s],
                            [p.x - s, p.y + s],
                        ], true); // true for closed
                        symbolDrawn = true;
                        break;
                    case 'triangle':
                        const h = s * 2 * (Math.sqrt(3) / 2);
                        d.drawPolyline([
                            [p.x, p.y + h * (2/3)],
                            [p.x - s, p.y - h * (1/3)],
                            [p.x + s, p.y - h * (1/3)],
                        ], true); // true for closed
                        symbolDrawn = true;
                        break;
                    case 'cross':
                        d.drawLine(p.x - s, p.y, p.x + s, p.y);
                        d.drawLine(p.x, p.y - s, p.x, p.y + s);
                        symbolDrawn = true;
                        break;
                    case 'x':
                        d.drawLine(p.x - s, p.y - s, p.x + s, p.y + s);
                        d.drawLine(p.x + s, p.y - s, p.x - s, p.y + s);
                        symbolDrawn = true;
                        break;
                }
            }
            
            if (!symbolDrawn) {
                 d.drawPoint(p.x, p.y);
            }
            if (pointXData) attachXDataToLastShape(d, pointLayer, pointXData);

            const labelOffsetX = p.labelOffset ? p.labelOffset.x * pointScale : baseTextHeight / 2;
            const labelOffsetY = p.labelOffset ? p.labelOffset.y * pointScale : baseTextHeight / 2;

            // Point Number
            d.setActiveLayer('POINT_NUMBERS');
            d.drawText(p.x + labelOffsetX, p.y + labelOffsetY + baseTextHeight, baseTextHeight, 0, pn);
            if (pointXData) attachXDataToLastShape(d, 'POINT_NUMBERS', pointXData);

            // Elevation
            if (isFiniteNumber(p.z)) {
                d.setActiveLayer('POINT_ELEVATIONS');
                d.drawText(p.x + labelOffsetX, p.y + labelOffsetY, baseTextHeight, 0, p.z.toFixed(coordinatePrecision));
                if (pointXData) attachXDataToLastShape(d, 'POINT_ELEVATIONS', pointXData);
            }

            // Description
            if (p.desc) {
                d.setActiveLayer('POINT_DESCRIPTIONS');
                d.drawText(p.x + labelOffsetX, p.y + labelOffsetY - baseTextHeight, baseTextHeight, 0, p.desc);
                if (pointXData) attachXDataToLastShape(d, 'POINT_DESCRIPTIONS', pointXData);
            }
        });
    }

    if (includeLines) {
        // Boundary B&D labels read from inside their parcel. Group boundary
        // linework by polyline so each closed tract gets its own centroid.
        const boundaryCentroids = new Map<string, { x: number; y: number }>();
        {
            const sums = new Map<string, { x: number; y: number; count: number }>();
            lines.forEach(line => {
                if (!isBoundaryAnnotationLine(line)) return;
                const p1 = pointMap.get(line.from);
                const p2 = pointMap.get(line.to);
                const fromPt = p1 ? { x: p1.x, y: p1.y } : line.fromPt ? { x: line.fromPt.x, y: line.fromPt.y } : null;
                const toPt = p2 ? { x: p2.x, y: p2.y } : line.toPt ? { x: line.toPt.x, y: line.toPt.y } : null;
                if (!fromPt || !toPt) return;
                const key = line.polylineId || String(line.type);
                const entry = sums.get(key) ?? { x: 0, y: 0, count: 0 };
                entry.x += fromPt.x + toPt.x;
                entry.y += fromPt.y + toPt.y;
                entry.count += 2;
                sums.set(key, entry);
            });
            sums.forEach((entry, key) => {
                if (entry.count > 0) {
                    boundaryCentroids.set(key, { x: entry.x / entry.count, y: entry.y / entry.count });
                }
            });
        }

        lines.forEach((line, lineIndex) => {
            // Contour lines are handled separately as joined 3D polylines below
            if (line.type?.startsWith('contour')) return;
            // Steep-slope filled triangles are emitted as raw DXF entities below.
            // The pre-cull overlay is a screen-only comparison aid and never exports.
            if ((line.type === 'steep-slope' || line.type === 'steep-slope-preview') && line.fillPath && line.fillPath.length >= 3) return;
            if (line.type === 'steep-slope-preview') return;

            const p1 = pointMap.get(line.from);
            const p2 = pointMap.get(line.to);
            
            const fromPt = p1 ? { x: p1.x, y: p1.y } : (line.fromPt ? { x: line.fromPt.x, y: line.fromPt.y } : null);
            const toPt = p2 ? { x: p2.x, y: p2.y } : (line.toPt ? { x: line.toPt.x, y: line.toPt.y } : null);

            if (fromPt && toPt) {
                const lineEntityId = line.id || `line:${lineIndex}`;
                const lineResolution = pennDotStandard
                    ? resolveDxfPennDot(pennDotStandard, pennDotAliases, pennDotCodeOverrides, line.id, line.featureCode ?? line.layer ?? '')
                    : null;
                const lineLayer = lineResolution?.mapped && lineResolution.lineLayer !== '-'
                    ? normalizeLayerName(lineResolution.lineLayer, normalizeLayerName(line.layer, 'LINES'))
                    : normalizeLayerName(line.layer, 'LINES');
                const lineFallbackType = lineResolution?.mapped && lineResolution.linetype ? lineResolution.linetype : (line.lineType || 'CONTINUOUS');
                ensureLayer(d, knownLayers, knownLineTypes, lineLayer, lineFallbackType);
                d.setActiveLayer(lineLayer);
                const lineXData = pennDotStandard && lineResolution
                    ? pennDotXDataValues(lineResolution, lineEntityId, pennDotStandard)
                    : null;

                // Check if this is a full circle entity
                if (line.isCircle && line.curveRadius) {
                    const center = line.circleCenter || fromPt || toPt;
                    if (center) {
                        d.drawCircle(center.x, center.y, line.curveRadius);
                    }
                } else if (isCurveLine(line)) {
                    // Curves carry a radius, arc length and direction; a tangent
                    // bearing is optional. Resolving the arc here — rather than
                    // requiring a parseable tangent bearing — keeps curves from
                    // silently degrading into straight chords on export.
                    const arc = resolveLineArc(line, fromPt, toPt);
                    if (arc) {
                        // DXF ARC entities always sweep counter-clockwise from
                        // group 50 to group 51. A right-hand (clockwise) curve is
                        // the same arc read from its end point, so swap the angles.
                        let startAngleDeg = arc.startAngle * 180 / Math.PI;
                        let endAngleDeg = arc.endAngle * 180 / Math.PI;
                        if (!arc.isLeftCurve) [startAngleDeg, endAngleDeg] = [endAngleDeg, startAngleDeg];

                        d.drawArc(arc.center.x, arc.center.y, arc.radius, startAngleDeg, endAngleDeg);

                        // Add curve annotations — boundary linework only.
                        if (isBoundaryAnnotationLine(line)) {
                            d.setActiveLayer('LINE_ANNOTATIONS');
                            const midAngle = (arc.startAngle + arc.endAngle) / 2;
                            const annotDistance = arc.radius * 1.3;
                            const annotX = arc.center.x + annotDistance * Math.cos(midAngle);
                            const annotY = arc.center.y + annotDistance * Math.sin(midAngle);
                            const curveLabel = annotationMode === 'bearing' && line.tangentBearing
                                ? line.tangentBearing
                                : `R=${line.curveRadius}' L=${line.arcLength}'`;
                            d.drawText(
                                annotX,
                                annotY,
                                lineAnnotationTextHeight,
                                0,
                                applyAnnotationTextCase(curveLabel, boundaryTextStyle.textCase),
                            );
                        }
                    } else {
                        // Present the segment, but let collectDxfCurveIssues()
                        // report that its curve could not be resolved.
                        d.drawLine(fromPt.x, fromPt.y, toPt.x, toPt.y);
                    }
                } else {
                    // Regular straight line
                    d.drawLine(fromPt.x, fromPt.y, toPt.x, toPt.y);
                }
                if (lineXData) attachXDataToLastShape(d, lineLayer, lineXData);

                if (isBoundaryAnnotationLine(line) && line.bearing && line.distance && fromPt && toPt && !line.isCurve) {
                    d.setActiveLayer('LINE_ANNOTATIONS');
                    const midX = (fromPt.x + toPt.x) / 2;
                    const midY = (fromPt.y + toPt.y) / 2;
                    const edgeAngle = Math.atan2(toPt.y - fromPt.y, toPt.x - fromPt.x);
                    const centroid = boundaryCentroids.get(line.polylineId || String(line.type));
                    const rotation = centroid
                        ? boundaryReadingAngle(edgeAngle, { x: midX, y: midY }, centroid)
                        : edgeAngle;
                    const angle = ((rotation * 180 / Math.PI) % 360 + 360) % 360;
                    const textParts: string[] = [];
                    if (annotationMode !== 'distance') textParts.push(line.bearing);
                    if (annotationMode !== 'bearing') textParts.push(line.distance);
                    const text = applyAnnotationTextCase(textParts.join(' / '), boundaryTextStyle.textCase);
                    d.drawText(midX, midY, lineAnnotationTextHeight, angle, text);
                }
            }
        });
    }

    d.setActiveLayer('CONTOUR_LABELS');
    contourLabels.forEach(label => {
        d.drawText(
            label.x,
            label.y,
            contourLabelTextHeight,
            label.angle,
            applyAnnotationTextCase(label.text, contourLabelTextStyle.textCase),
        );
    });

    if (includeCenterlines) {
        d.setActiveLayer('CENTERLINE');
        centerlines.forEach(cl => {
            if (cl.pis.length < 2) return;

            let lastPt: CenterlinePI = cl.pis[0];
            for (let i = 0; i < cl.pis.length - 1; i++) {
                const p_curr = cl.pis[i];
                const p_next = cl.pis[i+1];

                const curveAtNext = (i < cl.pis.length - 2 && p_next.curveRadius)
                    ? calculateCurveGeometry(p_curr, p_next, cl.pis[i+2], p_next.curveRadius)
                    : null;
                
                if (curveAtNext) {
                    d.drawLine(lastPt.easting, lastPt.northing, curveAtNext.pcEasting, curveAtNext.pcNorthing);
                    
                    let startAngle = curveAtNext.startAngle * 180 / Math.PI;
                    let endAngle = curveAtNext.endAngle * 180 / Math.PI;
                    // FIX: DXF arcs are always CCW. For a CW (right) turn, we must swap the start and end angles
                    // to draw from the end point to the start point in a CCW direction.
                    if (curveAtNext.turnRight) {
                        [startAngle, endAngle] = [endAngle, startAngle];
                    }
                    d.drawArc(curveAtNext.centerEasting, curveAtNext.centerNorthing, curveAtNext.radius, startAngle, endAngle);
                    
                    lastPt = { ...p_next, easting: curveAtNext.ptEasting, northing: curveAtNext.ptNorthing, id: p_next.id, pointNumber: p_next.pointNumber };
                } else {
                    d.drawLine(lastPt.easting, lastPt.northing, p_next.easting, p_next.northing);
                    lastPt = p_next;
                }
            }
        });
    }
    
    // ── Draw Annotation Dimensions ──────────────────────────────────────────
    if (dimensions && dimensions.length > 0) {
        d.setActiveLayer('DIMENSIONS');
        dimensions.forEach(dim => {
            switch (dim.type) {
                case 'aligned':
                case 'horizontal':
                case 'vertical': {
                    const geom = calculateLinearDimensionGeometry(dim);
                    d.drawLine(geom.p1.easting, geom.p1.northing, geom.d1.easting, geom.d1.northing);
                    d.drawLine(geom.p2.easting, geom.p2.northing, geom.d2.easting, geom.d2.northing);
                    d.drawLine(geom.d1.easting, geom.d1.northing, geom.d2.easting, geom.d2.northing);
                    d.drawText(geom.midpoint.easting, geom.midpoint.northing, baseTextHeight, (geom.angle * 180) / Math.PI, geom.dimensionText);
                    break;
                }
                case 'radius': {
                    const geom = calculateRadialDimensionGeometry(dim);
                    d.drawLine(geom.touchPoint.easting, geom.touchPoint.northing, geom.textPosition.easting, geom.textPosition.northing);
                    d.drawLine(geom.center.easting - 2, geom.center.northing, geom.center.easting + 2, geom.center.northing);
                    d.drawLine(geom.center.easting, geom.center.northing - 2, geom.center.easting, geom.center.northing + 2);
                    d.drawText(geom.textPosition.easting, geom.textPosition.northing, baseTextHeight, 0, geom.dimensionText);
                    break;
                }
                case 'diameter': {
                    const geom = calculateDiameterDimensionGeometry(dim);
                    d.drawLine(geom.touch1.easting, geom.touch1.northing, geom.touch2.easting, geom.touch2.northing);
                    d.drawLine(geom.touch2.easting, geom.touch2.northing, geom.textPosition.easting, geom.textPosition.northing);
                    d.drawText(geom.textPosition.easting, geom.textPosition.northing, baseTextHeight, 0, geom.dimensionText);
                    break;
                }
                case 'arc-length': {
                    const geom = calculateArcLengthDimensionGeometry(dim);
                    d.drawLine(geom.w1Start.easting, geom.w1Start.northing, geom.w1End.easting, geom.w1End.northing);
                    d.drawLine(geom.w2Start.easting, geom.w2Start.northing, geom.w2End.easting, geom.w2End.northing);
                    d.drawArc(geom.center.easting, geom.center.northing, geom.dimRadius, (geom.startAngle * 180) / Math.PI, (geom.endAngle * 180) / Math.PI);
                    d.drawText(geom.midpoint.easting, geom.midpoint.northing, baseTextHeight, 0, geom.dimensionText);
                    break;
                }
                case 'curve-data': {
                    const info = calculateCurveData({
                        radius: dim.radius,
                        arcLength: dim.arcLength,
                        deltaRad: dim.deltaRad,
                        p1: dim.p1,
                        p2: dim.p2,
                        chordBearing: dim.chordBearing,
                        chordLength: dim.chordLength,
                        tangentBearing: dim.tangentBearing,
                        curveDirection: dim.curveDirection,
                    });
                    const chordMidX = (dim.p1.easting + dim.p2.easting) / 2;
                    const chordMidY = (dim.p1.northing + dim.p2.northing) / 2;
                    d.drawLine(chordMidX, chordMidY, dim.textPosition.easting, dim.textPosition.northing);
                    d.drawText(dim.textPosition.easting, dim.textPosition.northing, baseTextHeight * 1.1, 0, 'CURVE DATA');
                    info.calloutLines.forEach((lineText, idx) => {
                        d.drawText(dim.textPosition.easting, dim.textPosition.northing - (idx + 1) * baseTextHeight * 1.5, baseTextHeight, 0, lineText);
                    });
                    break;
                }
                case 'angular': {
                    const geom = calculateAngularDimensionGeometry(dim);
                    d.drawArc(geom.vertex.easting, geom.vertex.northing, geom.arcRadius, (geom.startAngle * 180) / Math.PI, (geom.endAngle * 180) / Math.PI);
                    d.drawText(geom.midpoint.easting, geom.midpoint.northing, baseTextHeight, 0, geom.dimensionText);
                    break;
                }
                case 'ordinate': {
                    d.drawLine(dim.point.easting, dim.point.northing, dim.leaderEnd.easting, dim.leaderEnd.northing);
                    const label = dim.textOverride ?? `N: ${dim.point.northing.toFixed(2)}, E: ${dim.point.easting.toFixed(2)}`;
                    d.drawText(dim.leaderEnd.easting, dim.leaderEnd.northing, baseTextHeight, 0, label);
                    break;
                }
            }
        });
    }

    // Add a disclaimer
    d.setActiveLayer('DISCLAIMER');
    let disclaimerX = 0;
    let disclaimerY = -baseTextHeight * 4;
    if (points.length > 0) {
        let minX = Infinity, minY = Infinity;
        points.forEach(p => {
            minX = Math.min(minX, p.easting);
            minY = Math.min(minY, p.northing);
        });
        disclaimerX = minX;
        disclaimerY = minY - baseTextHeight * 4;
    }
    d.drawText(disclaimerX, disclaimerY, baseTextHeight * 1.5, 0, "Generated by LandSurv.ai - Professional Review Required");

    // Extended provenance text on the DISCLAIMER layer (only when the new
    // review/PennDOT metadata is present, so legacy output stays identical).
    const disclaimerMetadataLines: string[] = [];
    const ack = options.ack;
    if (ack?.acknowledged) {
        disclaimerMetadataLines.push(
            `Human review acknowledged: ${ack.acknowledgedAt ?? 'time not recorded'} (tool ${ack.toolVersion ?? 'unknown'}, file ${ack.fileName ?? options.fileName})`,
        );
        disclaimerMetadataLines.push(
            'A licensed professional will review this exported output. This file is not a sealed or stamped deliverable.',
        );
    }
    if (pennDotStandard) {
        const meta = pennDotStandard.pennDotMeta;
        disclaimerMetadataLines.push(
            `PennDOT standard: ${pennDotStandard.name} v${pennDotStandard.version ?? 'unknown'} (${pennDotStandard.source ?? 'unknown'}${meta?.sourceUrl ? `; ${meta.sourceUrl}` : ''})`,
        );
        if (meta?.retrievedAt) disclaimerMetadataLines.push(`PennDOT retrieved: ${meta.retrievedAt}`);
        if (meta?.draft) disclaimerMetadataLines.push('PennDOT source is a draft publication.');
    }
    if (options.projectName) disclaimerMetadataLines.push(`Project: ${options.projectName}`);
    if (options.projectionLabel) disclaimerMetadataLines.push(`CRS: ${options.projectionLabel}`);
    disclaimerMetadataLines.forEach((text, index) => {
        d.setActiveLayer('DISCLAIMER');
        d.drawText(disclaimerX, disclaimerY - baseTextHeight * 1.2 * (index + 1), baseTextHeight * 0.8, 0, text);
    });

    // ── Inject joined 3D contour polylines into the ENTITIES section ─────────
    // dxf-writer only writes 2D entities; contours need Z (elevation group 38)
    // and should be continuous polylines rather than individual 2-point lines.
    // Their layers must be registered BEFORE the drawing is serialized, otherwise
    // the raw entities reference layers that never reach the LAYER table.
    const contourLines = lines.filter(l => l.type?.startsWith('contour'));
    const steepSlopeFillLines = lines.filter(l => l.type === 'steep-slope' && !!l.fillPath && l.fillPath.length >= 3);

    if (includeLines) {
        contourLines.forEach(line => {
            const defaultLayer = line.type === 'contour-major' ? 'CONTOUR_MAJOR' : 'CONTOUR_MINOR';
            const layerName = normalizeLayerName(line.layer, defaultLayer);
            ensureLayer(d, knownLayers, knownLineTypes, layerName, line.lineType || 'CONTINUOUS');
        });
        steepSlopeFillLines.forEach(line => {
            ensureLayer(d, knownLayers, knownLineTypes, normalizeLayerName(line.layer, 'LINES'));
        });
    }
    if (hatches.length > 0) {
        hatches.forEach(h => {
            if (!h.hidden) {
                ensureLayer(d, knownLayers, knownLineTypes, normalizeLayerName(h.layer, 'HATCH'));
            }
        });
    }
    if (areaLabels.length > 0) {
        areaLabels.forEach(label => {
            if (label.visible !== false) {
                ensureLayer(d, knownLayers, knownLineTypes, areaLabelLayer(label));
            }
        });
    }

    let baseDxf = d.toDxfString();

    // Handles for the raw entities continue the sequence dxf-writer used so that
    // nothing collides and $HANDSEED can stay greater than every handle in the file.
    const handles = createHandleAllocator(maxHandleIn(baseDxf) + 1);

    baseDxf = convertTextEntitiesToMText(baseDxf, handles, {
        LINE_ANNOTATIONS: {
            fontFamily: boundaryTextStyle.fontFamily,
            fontBold: boundaryTextStyle.fontBold,
            fontItalic: boundaryTextStyle.fontItalic,
            textCase: boundaryTextStyle.textCase,
            lineSpacing: boundaryTextStyle.lineSpacing,
        },
        CONTOUR_LABELS: {
            fontFamily: contourLabelTextStyle.fontFamily,
            fontBold: contourLabelTextStyle.fontBold,
            fontItalic: contourLabelTextStyle.fontItalic,
            textCase: contourLabelTextStyle.textCase,
            lineSpacing: contourLabelTextStyle.lineSpacing,
        },
    });

    let rawEntities = '';
    if (includeLines && contourLines.length > 0) {
        rawEntities += contourChainsToRawDxf(joinContourSegments(contourLines), handles);
    }
    if (includeLines && steepSlopeFillLines.length > 0) {
        rawEntities += steepSlopeFillsToRawDxf(steepSlopeFillLines, steepSlopeFillStyle, handles);
    }
    if (hatches.length > 0) {
        rawEntities += canvasHatchesToRawDxf(hatches, customHatches, handles);
    }
    if (parcelLabels.length > 0) {
        rawEntities += parcelLabelsToRawMText(parcelLabels, baseTextHeight * 0.8, parcelLabelFormatter, parcelCadTextStyles, propertyOwnerCategory, handles);
    }
    if (areaLabels.length > 0) {
        rawEntities += areaLabelsToRawMText(areaLabels, baseTextHeight, annotationCategories, parcelCadTextStyles, handles);
    }

    let result = baseDxf;
    if (rawEntities.length > 0) {
        const entitiesStart = baseDxf.indexOf('\n2\nENTITIES\n');
        const entitiesEndIdx = entitiesStart >= 0 ? baseDxf.indexOf('\n0\nENDSEC\n', entitiesStart) : -1;
        result = entitiesEndIdx >= 0
            ? baseDxf.substring(0, entitiesEndIdx + 1) + rawEntities + baseDxf.substring(entitiesEndIdx + 1)
            : baseDxf + rawEntities;
    }

    // AutoCAD requires $HANDSEED to be greater than every handle in the file.
    let finalDxf = applyHandseed(result, handles.peek());

    // Point Studio metadata travels as DXF comment records (group code 999).
    // Civil 3D ignores unknown 999 values, while other consumers can recover
    // the exact style names used for the point set.
    if (options.includePointStyleNames && options.pointStyleNames) {
        const styleNames = Array.from(new Set(Object.values(options.pointStyleNames)))
            .map(name => String(name).replace(/[\r\n]+/g, ' ').trim())
            .filter(name => name.length > 0)
            .sort((a, b) => a.localeCompare(b));
        if (styleNames.length > 0) {
            const comments = styleNames.map(name => `999\nPOINT_STYLE: ${name}`).join('\n') + '\n';
            const headerStart = finalDxf.indexOf('0\nSECTION\n2\nHEADER\n');
            if (headerStart >= 0) {
                const insertAt = headerStart + '0\nSECTION\n2\nHEADER\n'.length;
                finalDxf = finalDxf.slice(0, insertAt) + comments + finalDxf.slice(insertAt);
            } else {
                finalDxf = comments + finalDxf;
            }
        }
    }

    return finalDxf;
}