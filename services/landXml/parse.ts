/**
 * LandXML 1.2 parser (namespace-aware). Reads the subset written by Phase 1A
 * plus any LandXML 1.2 producers (Civil 3D / OpenRoads) for CgPoints, Parcels,
 * simple Alignments and TIN Surfaces. Unknown elements are reported in stats
 * instead of failing the whole file.
 */
import {
  LANDXML_DISCLAIMER,
  LANDXML_NAMESPACE,
  type LandXmlAlignment,
  type LandXmlApplication,
  type LandXmlCgPoint,
  type LandXmlCoordinateSystem,
  type LandXmlCurveSegment,
  type LandXmlDocument,
  type LandXmlLineSegment,
  type LandXmlLinearUnit,
  type LandXmlMetadata,
  type LandXmlParcel,
  type LandXmlPoint,
  type LandXmlProject,
  type LandXmlSegment,
  type LandXmlSurface,
  type LandXmlUnits,
  linearUnitFromLandXml,
  landXmlUnitsForLinearUnit,
} from './types.ts';
import {
  attr,
  firstChild,
  parseXmlDocument,
  type XmlElement,
} from './xml.ts';
import { LandXmlParseError } from './xml.ts';
import { arcInfo, planDistance, segmentLength } from './geometry.ts';

export { LandXmlParseError } from './xml.ts';

export interface LandXmlParseStats {
  cgPoints: number;
  parcels: number;
  alignments: number;
  surfaces: number;
  skipped: number;
  warnings: string[];
  skippedElements: Record<string, number>;
}

export interface LandXmlParseResult {
  document: LandXmlDocument;
  stats: LandXmlParseStats;
  comments: string[];
}

const UNSUPPORTED_TOP_LEVEL = new Set([
  'Amendment',
  'CrossSects',
  'FeatureDictionary',
  'GradeModel',
  'Monuments',
  'PipeNetworks',
  'PlanFeatures',
  'Roadways',
  'Survey',
]);

const UNSUPPORTED_ALIGNMENT_CHILDREN = new Set([
  'AlignPIs',
  'Cant',
  'CrossSects',
  'Profile',
  'StaEquation',
  'Superelevation',
]);

function parseFiniteNumber(value: string | undefined | null): number | undefined {
  if (value === undefined || value === null) return undefined;
  const trimmed = String(value).trim();
  if (trimmed === '') return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

export function parseLandXmlPointText(text: string | undefined | null): LandXmlPoint | null {
  if (!text) return null;
  const parts = String(text)
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  if (parts.length < 2) return null;
  const northing = Number(parts[0]);
  const easting = Number(parts[1]);
  if (!Number.isFinite(northing) || !Number.isFinite(easting)) return null;
  const elevation = parts.length >= 3 ? Number(parts[2]) : undefined;
  return {
    northing,
    easting,
    ...(elevation !== undefined && Number.isFinite(elevation) ? { elevation } : {}),
  };
}

interface ParseContext {
  stats: LandXmlParseStats;
  warn: (message: string) => void;
  skipElement: (name: string, count?: number) => void;
}

function skipElement(ctx: ParseContext, name: string, count = 1): void {
  if (count <= 0) return;
  ctx.stats.skippedElements[name] = (ctx.stats.skippedElements[name] ?? 0) + count;
  ctx.stats.skipped += count;
}

function parsePointElement(el: XmlElement | undefined): LandXmlPoint | null {
  if (!el) return null;
  return parseLandXmlPointText(el.text);
}

function parseUnits(root: XmlElement): LandXmlUnits {
  const unitsEl = firstChild(root, 'Units');
  const fallback = landXmlUnitsForLinearUnit('usSurveyFoot');
  if (!unitsEl) return fallback;
  const imperial = firstChild(unitsEl, 'Imperial');
  const metric = firstChild(unitsEl, 'Metric');
  const holder = imperial ?? metric ?? unitsEl;
  const system: 'Imperial' | 'Metric' = metric ? 'Metric' : 'Imperial';
  const rawLinear = attr(holder, 'linearUnit');
  const linear = rawLinear?.trim();
  const normalizedLinear = (linear || (system === 'Metric' ? 'meter' : 'USSurveyFoot')) as LandXmlLinearUnit;
  return {
    system,
    linearUnit: normalizedLinear,
    areaUnit: attr(holder, 'areaUnit') ?? (system === 'Metric' ? 'SquareMeter' : 'SquareFoot'),
    volumeUnit: attr(holder, 'volumeUnit') ?? (system === 'Metric' ? 'CubicMeter' : 'CubicFoot'),
    temperatureUnit: attr(holder, 'temperatureUnit'),
    pressureUnit: attr(holder, 'pressureUnit'),
    angleUnit: attr(holder, 'angleUnit'),
    directionUnit: attr(holder, 'directionUnit'),
  };
}

function parseCoordinateSystem(el: XmlElement | undefined): LandXmlCoordinateSystem | undefined {
  if (!el) return undefined;
  const name = attr(el, 'name') ?? 'Unknown';
  const epsgRaw = attr(el, 'epsgCode');
  const epsgNum = parseFiniteNumber(epsgRaw);
  const cs: LandXmlCoordinateSystem = { name };
  if (epsgRaw && epsgRaw.trim().length > 0) cs.epsgCode = epsgNum !== undefined ? epsgNum : epsgRaw.trim();
  const datum = attr(el, 'datum');
  if (datum) cs.datum = datum;
  const desc = attr(el, 'desc');
  if (desc) cs.desc = desc;
  return cs;
}

function parseApplication(el: XmlElement | undefined): LandXmlApplication | undefined {
  if (!el) return undefined;
  const app: LandXmlApplication = {
    name: attr(el, 'name') ?? 'Unknown',
    version: attr(el, 'version') ?? '0',
  };
  const manufacturer = attr(el, 'manufacturer');
  if (manufacturer) app.manufacturer = manufacturer;
  const desc = attr(el, 'desc');
  if (desc) app.desc = desc;
  return app;
}

function parseProject(el: XmlElement | undefined): LandXmlProject | undefined {
  if (!el) return undefined;
  const project: LandXmlProject = {};
  const name = attr(el, 'name');
  if (name) project.name = name;
  const desc = attr(el, 'desc');
  if (desc) project.desc = desc;
  return project;
}

function parseCoordGeom(container: XmlElement, ctx: ParseContext): LandXmlSegment[] {
  const segments: LandXmlSegment[] = [];
  const coordGeoms = container.children.filter((c) => c.name === 'CoordGeom');
  for (const coordGeom of coordGeoms) {
    for (const child of coordGeom.children) {
      if (child.name === 'Line') {
        const start = parsePointElement(firstChild(child, 'Start'));
        const end = parsePointElement(firstChild(child, 'End'));
        if (!start || !end) {
          skipElement(ctx, 'Line');
          ctx.warn('Skipped a Line without valid Start/End coordinates.');
          continue;
        }
        const seg: LandXmlLineSegment = { kind: 'line', start, end };
        const staStart = parseFiniteNumber(attr(child, 'staStart'));
        if (staStart !== undefined) seg.staStart = staStart;
        const lengthAttr = parseFiniteNumber(attr(child, 'length'));
        if (lengthAttr !== undefined) seg.length = lengthAttr;
        const desc = attr(child, 'desc');
        if (desc) seg.desc = desc;
        segments.push(seg);
        continue;
      }
      if (child.name === 'Curve') {
        const start = parsePointElement(firstChild(child, 'Start'));
        const end = parsePointElement(firstChild(child, 'End'));
        if (!start || !end) {
          skipElement(ctx, 'Curve');
          ctx.warn('Skipped a Curve without valid Start/End coordinates.');
          continue;
        }
        const rotationRaw = (attr(child, 'rot') ?? 'ccw').toLowerCase();
        const rotation: 'cw' | 'ccw' = rotationRaw === 'cw' ? 'cw' : 'ccw';
        let center = parsePointElement(firstChild(child, 'Center')) ?? undefined;
        let radius = parseFiniteNumber(attr(child, 'radius'));
        if ((radius === undefined || radius <= 0) && center) {
          const r = planDistance(start, center);
          if (r > 0) radius = r;
        }
        if (radius === undefined || radius <= 0 || !Number.isFinite(radius)) {
          skipElement(ctx, 'Curve');
          ctx.warn('Skipped a Curve without a valid radius.');
          continue;
        }
        const info = arcInfo(start, end, radius, rotation);
        if (!center && info) center = info.center;
        const lengthAttr = parseFiniteNumber(attr(child, 'length'));
        const chordAttr = parseFiniteNumber(attr(child, 'chord'));
        const deltaAttr = parseFiniteNumber(attr(child, 'delta'));
        const seg: LandXmlCurveSegment = {
          kind: 'curve',
          start,
          end,
          radius,
          rotation,
          ...(center ? { center } : {}),
          ...(lengthAttr !== undefined && lengthAttr > 0
            ? { length: lengthAttr }
            : info
              ? { length: info.arcLength }
              : {}),
          ...(chordAttr !== undefined ? { chord: chordAttr } : info ? { chord: info.chord } : {}),
          ...(deltaAttr !== undefined ? { delta: deltaAttr } : info ? { delta: info.delta } : {}),
        };
        const staStart = parseFiniteNumber(attr(child, 'staStart'));
        if (staStart !== undefined) seg.staStart = staStart;
        const desc = attr(child, 'desc');
        if (desc) seg.desc = desc;
        segments.push(seg);
        continue;
      }
      if (child.name === 'Spiral' || child.name === 'IrregularLine' || child.name === 'IrregularLine3D') {
        skipElement(ctx, child.name);
        ctx.warn(`Unsupported ${child.name} segment was skipped.`);
        continue;
      }
      // Ignore Feature children inside CoordGeom without counting them as skipped geometry.
      if (child.name !== 'Feature') skipElement(ctx, child.name);
    }
  }
  return segments;
}

function parseCgPoint(el: XmlElement, index: number, ctx: ParseContext): LandXmlCgPoint | null {
  const point = parseLandXmlPointText(el.text);
  if (!point) {
    skipElement(ctx, 'CgPoint');
    ctx.warn('Skipped a CgPoint without valid coordinates.');
    return null;
  }
  const cg: LandXmlCgPoint = {
    name: (attr(el, 'name') ?? '').trim() || `Point ${index + 1}`,
    northing: point.northing,
    easting: point.easting,
    ...(point.elevation !== undefined ? { elevation: point.elevation } : {}),
  };
  const desc = attr(el, 'desc');
  if (desc) cg.description = desc;
  const code = attr(el, 'code');
  if (code) cg.code = code;
  return cg;
}

function parseParcel(el: XmlElement, index: number, ctx: ParseContext): LandXmlParcel | null {
  const name = (attr(el, 'name') ?? '').trim() || `Parcel ${index + 1}`;
  const segments = parseCoordGeom(el, ctx);
  if (segments.length === 0) {
    skipElement(ctx, 'Parcel');
    ctx.warn('Skipped a Parcel without CoordGeom segments.');
    return null;
  }
  const parcel: LandXmlParcel = { name, coordGeom: segments };
  const area = parseFiniteNumber(attr(el, 'area'));
  if (area !== undefined) parcel.area = area;
  const desc = attr(el, 'desc');
  if (desc) parcel.desc = desc;
  for (const nested of el.children) {
    if (nested.name === 'Parcels') skipElement(ctx, 'Parcel/Parcels');
  }
  return parcel;
}

function parseAlignment(el: XmlElement, index: number, ctx: ParseContext): LandXmlAlignment | null {
  const name = (attr(el, 'name') ?? '').trim() || `Alignment ${index + 1}`;
  for (const child of el.children) {
    if (UNSUPPORTED_ALIGNMENT_CHILDREN.has(child.name)) {
      skipElement(ctx, child.name);
      ctx.warn(`Unsupported alignment element ${child.name} was skipped.`);
    }
  }
  const segments = parseCoordGeom(el, ctx);
  if (segments.length === 0) {
    skipElement(ctx, 'Alignment');
    ctx.warn('Skipped an Alignment without CoordGeom segments.');
    return null;
  }
  const staStart = parseFiniteNumber(attr(el, 'staStart')) ?? 0;
  let length = parseFiniteNumber(attr(el, 'length'));
  if (length === undefined || length <= 0) {
    length = segments.reduce((sum, s) => sum + segmentLength(s), 0);
  }
  const alignment: LandXmlAlignment = { name, staStart, length, coordGeom: segments };
  const desc = attr(el, 'desc');
  if (desc) alignment.desc = desc;
  return alignment;
}

function parseSurface(el: XmlElement, index: number, ctx: ParseContext): LandXmlSurface | null {
  const surfType = (attr(el, 'surfType') ?? 'TIN').toUpperCase();
  if (surfType !== 'TIN') {
    skipElement(ctx, `Surface:${surfType}`);
    ctx.warn(`Unsupported surface type ${surfType} was skipped.`);
    return null;
  }
  const name = (attr(el, 'name') ?? '').trim() || `Surface ${index + 1}`;
  const definition = firstChild(el, 'Definition') ?? el;
  const pnts = firstChild(definition, 'Pnts');
  const facesEl = firstChild(definition, 'Faces');
  const vertices: Array<{ northing: number; easting: number; elevation: number }> = [];
  const idToIndex = new Map<string, number>();
  let skipped = 0;
  if (pnts) {
    for (const p of pnts.children) {
      if (p.name !== 'P') continue;
      const text = p.text || (attr(p, 'value') ?? '');
      const parsed = parseLandXmlPointText(text);
      if (!parsed || parsed.elevation === undefined) {
        skipped += 1;
        continue;
      }
      const id = attr(p, 'id') ?? String(vertices.length + 1);
      idToIndex.set(id, vertices.length);
      vertices.push({ northing: parsed.northing, easting: parsed.easting, elevation: parsed.elevation });
    }
  }
  if (vertices.length < 3) {
    ctx.stats.skipped += 1 + skipped;
    ctx.stats.skippedElements['Surface'] = (ctx.stats.skippedElements['Surface'] ?? 0) + 1;
    ctx.warn('Skipped a Surface with fewer than 3 valid points.');
    return null;
  }
  const faces: Array<[number, number, number]> = [];
  if (facesEl) {
    for (const f of facesEl.children) {
      if (f.name !== 'F') continue;
      const ids = f.text.trim().split(/\s+/).filter(Boolean);
      if (ids.length < 3) {
        skipped += 1;
        continue;
      }
      const ia = idToIndex.get(ids[0]);
      const ib = idToIndex.get(ids[1]);
      const ic = idToIndex.get(ids[2]);
      if (ia === undefined || ib === undefined || ic === undefined) {
        skipped += 1;
        continue;
      }
      faces.push([ia, ib, ic]);
    }
  }
  if (faces.length === 0) {
    ctx.stats.skipped += 1 + skipped;
    ctx.stats.skippedElements['Surface'] = (ctx.stats.skippedElements['Surface'] ?? 0) + 1;
    ctx.warn('Skipped a Surface without valid triangle faces.');
    return null;
  }
  if (skipped > 0) {
    ctx.stats.skipped += skipped;
    ctx.warn(`Skipped ${skipped} invalid surface point(s)/face(s).`);
  }
  return { name, surfType: 'TIN', vertices, faces };
}

function extractReviewAckFromComments(comments: string[]): {
  acknowledgedAt: string;
  fileName?: string;
  format?: string;
} | null {
  const joined = comments.join('\n');
  const line = joined
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^\*\s*/, ''))
    .find((l) => /^Review acknowledgement:/i.test(l));
  if (!line) return null;
  const match = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/.exec(line);
  if (!match) return null;
  return { acknowledgedAt: match[0], format: 'landxml' };
}

export function parseLandXmlDocument(content: string): LandXmlParseResult {
  const { root, comments } = parseXmlDocument(content);
  if (root.name !== 'LandXML') {
    throw new LandXmlParseError(
      `Not a LandXML document: root element is <${root.rawName}>. Expected <LandXML>.`,
    );
  }
  const version = attr(root, 'version');
  const stats: LandXmlParseStats = {
    cgPoints: 0,
    parcels: 0,
    alignments: 0,
    surfaces: 0,
    skipped: 0,
    warnings: [],
    skippedElements: {},
  };
  const ctx: ParseContext = {
    stats,
    warn: (message) => {
      if (!stats.warnings.includes(message)) stats.warnings.push(message);
    },
    skipElement: (name, count) => skipElement(ctx, name, count),
  };

  if (version && !/^1(\.|$)/.test(version)) {
    stats.warnings.push(`Unsupported LandXML version ${version}; parsed as LandXML 1.2.`);
  }
  if (attr(root, 'xmlns') && attr(root, 'xmlns') !== LANDXML_NAMESPACE) {
    stats.warnings.push(`Unexpected default namespace ${attr(root, 'xmlns')}.`);
  }

  const units = parseUnits(root);
  let coordinateSystem = parseCoordinateSystem(firstChild(root, 'CoordinateSystem'));
  const project = parseProject(firstChild(root, 'Project'));
  if (!coordinateSystem) {
    const projectEl = firstChild(root, 'Project');
    if (projectEl) {
      coordinateSystem = parseCoordinateSystem(firstChild(projectEl, 'CoordinateSystem'));
    }
  }
  const application = parseApplication(firstChild(root, 'Application'));

  const cgPoints: LandXmlCgPoint[] = [];
  const parcels: LandXmlParcel[] = [];
  const alignments: LandXmlAlignment[] = [];
  const surfaces: LandXmlSurface[] = [];

  for (const child of root.children) {
    switch (child.name) {
      case 'Units':
      case 'CoordinateSystem':
      case 'Project':
      case 'Application':
        break;
      case 'Alignments': {
        for (const al of child.children) {
          if (al.name !== 'Alignment') {
            ctx.skipElement(al.name);
            continue;
          }
          const parsed = parseAlignment(al, alignments.length, ctx);
          if (parsed) alignments.push(parsed);
        }
        break;
      }
      case 'CgPoints': {
        for (const p of child.children) {
          if (p.name !== 'CgPoint') {
            ctx.skipElement(p.name);
            continue;
          }
          const parsed = parseCgPoint(p, cgPoints.length, ctx);
          if (parsed) cgPoints.push(parsed);
        }
        break;
      }
      case 'Parcels': {
        for (const p of child.children) {
          if (p.name !== 'Parcel') {
            ctx.skipElement(p.name);
            continue;
          }
          const parsed = parseParcel(p, parcels.length, ctx);
          if (parsed) parcels.push(parsed);
        }
        break;
      }
      case 'Surfaces': {
        for (const s of child.children) {
          if (s.name !== 'Surface') {
            ctx.skipElement(s.name);
            continue;
          }
          const parsed = parseSurface(s, surfaces.length, ctx);
          if (parsed) surfaces.push(parsed);
        }
        break;
      }
      case 'Survey':
      case 'Monuments':
      case 'PlanFeatures':
      case 'Roadways':
      case 'PipeNetworks':
      case 'GradeModel':
      case 'CrossSects':
      case 'FeatureDictionary':
      case 'Amendment':
        if (UNSUPPORTED_TOP_LEVEL.has(child.name)) ctx.skipElement(child.name);
        break;
      default:
        ctx.skipElement(child.name);
        break;
    }
  }

  stats.cgPoints = cgPoints.length;
  stats.parcels = parcels.length;
  stats.alignments = alignments.length;
  stats.surfaces = surfaces.length;

  const disclaimerLine = comments
    .join('\n')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => /^Disclaimer:/i.test(l));
  const disclaimer = disclaimerLine ? disclaimerLine.replace(/^Disclaimer:\s*/i, '') : LANDXML_DISCLAIMER;
  const reviewAck = extractReviewAckFromComments(comments);
  const dateAttr = attr(root, 'date');
  const timeAttr = attr(root, 'time');
  const exportedAt =
    dateAttr && timeAttr && /^\d{4}-\d{2}-\d{2}$/.test(dateAttr) && /^\d{2}:\d{2}:\d{2}/.test(timeAttr)
      ? `${dateAttr}T${timeAttr.slice(0, 8)}Z`
      : undefined;

  const metadata: LandXmlMetadata = {
    units,
    disclaimer,
    ...(coordinateSystem ? { coordinateSystem } : {}),
    ...(application ? { application } : {}),
    ...(project ? { project } : {}),
    ...(reviewAck ? { reviewAck } : {}),
    ...(exportedAt ? { exportedAt } : {}),
    ...(comments.length > 0 ? { comments } : {}),
  };

  return {
    document: {
      metadata,
      cgPoints,
      parcels,
      alignments,
      surfaces,
    },
    stats,
    comments,
  };
}

/** Read only the LandXML linear unit as a session unit (null when unknown). */
export function readLandXmlLinearUnit(content: string) {
  const { root } = parseXmlDocument(content);
  if (root.name !== 'LandXML') return null;
  const units = parseUnits(root);
  return linearUnitFromLandXml(units.linearUnit);
}
