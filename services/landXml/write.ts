/**
 * LandXML 1.2 schema-ordered writer.
 *
 * Output is deterministic for the same document and `now`: element order is
 * fixed (Units, CoordinateSystem, Project, Application, Alignments, CgPoints,
 * Parcels, Surfaces), names are de-duplicated per collection and non-finite
 * values are skipped and counted in the returned warnings.
 */
import {
  LANDXML_DISCLAIMER,
  LANDXML_NAMESPACE,
  LANDXML_TOOL_NAME,
  LANDXML_TOOL_VERSION,
  LANDXML_VERSION,
  type LandXmlDocument,
  type LandXmlIssueCount,
  type LandXmlSegment,
  type LandXmlUnits,
} from './types.ts';
import {
  arcInfo,
  closeParcelSegments,
  formatCoordNumber,
  isFinitePoint,
  parcelArea,
  planDistance,
  pointText,
} from './geometry.ts';

export interface LandXmlWriteOptions {
  now?: Date;
  toolVersion?: string;
}

export interface LandXmlWriteResult {
  xml: string;
  counts: {
    cgPoints: number;
    parcels: number;
    alignments: number;
    surfaces: number;
    skipped: number;
  };
  warnings: LandXmlIssueCount[];
}

export function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function addWarning(
  warnings: Map<string, LandXmlIssueCount>,
  code: string,
  message: string,
  count = 1,
): void {
  if (count <= 0) return;
  const existing = warnings.get(code);
  if (existing) existing.count += count;
  else warnings.set(code, { code, message, count });
}

function uniqueNameFactory(seen: Set<string>): (raw: string | undefined, fallback: string) => string {
  return (raw, fallback) => {
    const base = (raw ?? '').trim() || fallback;
    let name = base;
    let n = 2;
    while (seen.has(name.toLowerCase())) {
      name = `${base} (${n})`;
      n += 1;
    }
    seen.add(name.toLowerCase());
    return name;
  };
}

function sanitizeCommentLine(line: string): string {
  return String(line ?? '')
    .replace(/--+/g, '- -')
    .replace(/</g, '(')
    .replace(/>/g, ')')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

function unitsXml(units: LandXmlUnits): string[] {
  const tag = units.system === 'Metric' ? 'Metric' : 'Imperial';
  const pairs: Array<[string, string | undefined]> = [
    ['linearUnit', units.linearUnit],
    ['areaUnit', units.areaUnit],
    ['volumeUnit', units.volumeUnit],
    ['temperatureUnit', units.temperatureUnit],
    ['pressureUnit', units.pressureUnit],
    ['angleUnit', units.angleUnit],
    ['directionUnit', units.directionUnit],
  ];
  const attrs = pairs
    .filter(([, v]) => typeof v === 'string' && v.length > 0)
    .map(([k, v]) => `${k}="${escapeXml(String(v))}"`)
    .join(' ');
  return ['  <Units>', `    <${tag} ${attrs}/>`, '  </Units>'];
}

interface CoordGeomWriteResult {
  lines: string[];
  skipped: number;
  totalLength: number;
}

function writeCoordGeom(
  segments: LandXmlSegment[],
  indent: string,
  warnings: Map<string, LandXmlIssueCount>,
  stationStart?: number,
): CoordGeomWriteResult {
  const lines: string[] = [];
  let station = stationStart;
  let totalLength = 0;
  let skipped = 0;

  for (const seg of segments) {
    if (!isFinitePoint(seg.start) || !isFinitePoint(seg.end)) {
      skipped += 1;
      addWarning(warnings, 'invalid_segment', 'Segments with non-finite coordinates were skipped.');
      continue;
    }
    if (seg.kind === 'line') {
      const length =
        seg.length !== undefined && Number.isFinite(seg.length) && seg.length >= 0
          ? seg.length
          : planDistance(seg.start, seg.end);
      const staStart =
        seg.staStart !== undefined && Number.isFinite(seg.staStart) ? seg.staStart : station;
      const attrs: string[] = [];
      if (staStart !== undefined && Number.isFinite(staStart)) {
        attrs.push(`staStart="${formatCoordNumber(staStart)}"`);
      }
      attrs.push(`length="${formatCoordNumber(length)}"`);
      if (seg.desc) attrs.push(`desc="${escapeXml(seg.desc)}"`);
      lines.push(`${indent}<Line ${attrs.join(' ')}>`);
      lines.push(`${indent}  <Start>${pointText(seg.start)}</Start>`);
      lines.push(`${indent}  <End>${pointText(seg.end)}</End>`);
      lines.push(`${indent}</Line>`);
      totalLength += length;
      if (station !== undefined) station += length;
      continue;
    }

    const rotation = seg.rotation === 'cw' ? 'cw' : 'ccw';
    const radius = seg.radius;
    const info = arcInfo(seg.start, seg.end, radius, rotation);
    if (!info) {
      skipped += 1;
      addWarning(warnings, 'invalid_curve', 'Curves without valid start/end/radius were skipped.');
      continue;
    }
    const center =
      seg.center && Number.isFinite(seg.center.northing) && Number.isFinite(seg.center.easting)
        ? seg.center
        : info.center;
    const length =
      seg.length !== undefined && Number.isFinite(seg.length) && seg.length > 0
        ? seg.length
        : info.arcLength;
    const chord =
      seg.chord !== undefined && Number.isFinite(seg.chord) && seg.chord > 0 ? seg.chord : info.chord;
    const staStart =
      seg.staStart !== undefined && Number.isFinite(seg.staStart) ? seg.staStart : station;
    const attrs = [
      `rot="${rotation}"`,
      `radius="${formatCoordNumber(radius)}"`,
      `length="${formatCoordNumber(length)}"`,
      `chord="${formatCoordNumber(chord)}"`,
    ];
    if (staStart !== undefined && Number.isFinite(staStart)) {
      attrs.push(`staStart="${formatCoordNumber(staStart)}"`);
    }
    if (seg.desc) attrs.push(`desc="${escapeXml(seg.desc)}"`);
    lines.push(`${indent}<Curve ${attrs.join(' ')}>`);
    lines.push(`${indent}  <Start>${pointText(seg.start)}</Start>`);
    lines.push(`${indent}  <Center>${pointText(center)}</Center>`);
    lines.push(`${indent}  <End>${pointText(seg.end)}</End>`);
    lines.push(`${indent}</Curve>`);
    totalLength += length;
    if (station !== undefined) station += length;
  }

  return { lines, skipped, totalLength };
}

function applyReviewMetadata(
  doc: LandXmlDocument,
  banner: string[],
): { desc: string } {
  const ack = doc.metadata.reviewAck;
  const parts: string[] = [];
  if (doc.metadata.project?.desc) parts.push(doc.metadata.project.desc);
  if (ack?.acknowledgedAt) {
    parts.push(
      `Review acknowledgement: ${ack.acknowledgedAt}${ack.toolVersion ? ` (tool ${ack.toolVersion})` : ''}. ` +
        'No seal, signature or stamp is created by this file.',
    );
  }
  parts.push(doc.metadata.disclaimer || LANDXML_DISCLAIMER);
  banner.push(...parts);
  return { desc: parts.join(' | ') };
}

export function buildLandXml(
  doc: LandXmlDocument,
  opts: LandXmlWriteOptions = {},
): LandXmlWriteResult {
  const warnings = new Map<string, LandXmlIssueCount>();
  const now =
    opts.now ??
    (doc.metadata.exportedAt && !Number.isNaN(Date.parse(doc.metadata.exportedAt))
      ? new Date(doc.metadata.exportedAt)
      : new Date());
  const iso = now.toISOString();
  const date = iso.slice(0, 10);
  const time = iso.slice(11, 19);

  const appName = doc.metadata.application?.name || LANDXML_TOOL_NAME;
  const appVersion = opts.toolVersion || doc.metadata.application?.version || LANDXML_TOOL_VERSION;
  const appManufacturer = doc.metadata.application?.manufacturer || 'LSAI, Inc.';
  const units = doc.metadata.units;
  const cs = doc.metadata.coordinateSystem;

  const counts = { cgPoints: 0, parcels: 0, alignments: 0, surfaces: 0, skipped: 0 };

  // ── Banner metadata (also written into Project desc) ─────────────────────
  const banner: string[] = [];
  const descInfo = applyReviewMetadata(doc, banner);
  const projectLabel = [doc.metadata.project?.name, doc.metadata.project?.jobNumber]
    .filter((v) => typeof v === 'string' && v.trim().length > 0)
    .join(' / ');
  const crsLabel = cs
    ? `${cs.name}${cs.epsgCode !== undefined && cs.epsgCode !== null && String(cs.epsgCode) ? ` (EPSG:${cs.epsgCode})` : ''}`
    : 'not specified';
  const commentLines: string[] = [];
  if (doc.metadata.comments && doc.metadata.comments.length > 0) {
    commentLines.push(...doc.metadata.comments);
  }
  commentLines.push(
    `${appName} LandXML ${LANDXML_VERSION} export`,
    `Tool: ${appName} ${appVersion}`,
    `Exported: ${iso}`,
    projectLabel ? `Project: ${projectLabel}` : '',
    `CRS: ${crsLabel}`,
    `Units: ${units.linearUnit}`,
    doc.metadata.reviewAck?.acknowledgedAt
      ? `Review acknowledgement: ${doc.metadata.reviewAck.acknowledgedAt} ` +
          `(tool ${doc.metadata.reviewAck.toolVersion || appVersion}). ` +
          'No seal, signature or stamp is created by this file.'
      : 'Review acknowledgement: not recorded.',
    `Disclaimer: ${doc.metadata.disclaimer || LANDXML_DISCLAIMER}`,
    ...banner.filter((line) => line.startsWith('Review acknowledgement')),
  );
  const uniqueCommentLines = Array.from(new Set(commentLines.map(sanitizeCommentLine).filter(Boolean)));

  const body: string[] = [];
  body.push('<?xml version="1.0" encoding="UTF-8"?>');
  body.push('<!--');
  for (const line of uniqueCommentLines) body.push(`  ${line}`);
  body.push('-->');
  body.push(
    `<LandXML version="${LANDXML_VERSION}" date="${date}" time="${time}" xmlns="${LANDXML_NAMESPACE}">`,
  );

  body.push(...unitsXml(units));

  if (cs) {
    const attrs = [`name="${escapeXml(cs.name || 'Unknown')}"`];
    if (cs.desc) attrs.push(`desc="${escapeXml(cs.desc)}"`);
    if (cs.epsgCode !== undefined && cs.epsgCode !== null && String(cs.epsgCode).length > 0) {
      attrs.push(`epsgCode="${escapeXml(String(cs.epsgCode))}"`);
    }
    if (cs.datum) attrs.push(`datum="${escapeXml(cs.datum)}"`);
    body.push(`  <CoordinateSystem ${attrs.join(' ')}/>`);
  }

  body.push(
    `  <Project name="${escapeXml(doc.metadata.project?.name || 'Untitled Project')}" desc="${escapeXml(descInfo.desc)}"/>`,
  );
  body.push(
    `  <Application name="${escapeXml(appName)}" version="${escapeXml(appVersion)}" manufacturer="${escapeXml(appManufacturer)}"/>`,
  );

  // ── Alignments ───────────────────────────────────────────────────────────
  if (doc.alignments.length > 0) {
    const lines: string[] = [];
    const unique = uniqueNameFactory(new Set<string>());
    for (let i = 0; i < doc.alignments.length; i += 1) {
      const al = doc.alignments[i];
      const name = unique(al.name, `Alignment ${i + 1}`);
      const staStart = Number.isFinite(al.staStart) ? al.staStart : 0;
      const geom = writeCoordGeom(al.coordGeom, '        ', warnings, staStart);
      counts.skipped += geom.skipped;
      if (geom.lines.length === 0) {
        counts.skipped += 1;
        addWarning(warnings, 'empty_alignment', 'Alignments without valid segments were skipped.');
        continue;
      }
      const length =
        al.length !== undefined && Number.isFinite(al.length) && al.length > 0
          ? al.length
          : geom.totalLength;
      const descAttr = al.desc ? ` desc="${escapeXml(al.desc)}"` : '';
      lines.push(
        `    <Alignment name="${escapeXml(name)}" length="${formatCoordNumber(length)}" staStart="${formatCoordNumber(staStart)}"${descAttr}>`,
      );
      lines.push('      <CoordGeom>', ...geom.lines, '      </CoordGeom>');
      lines.push('    </Alignment>');
      counts.alignments += 1;
    }
    if (lines.length > 0) body.push('  <Alignments>', ...lines, '  </Alignments>');
  }

  // ── CgPoints ─────────────────────────────────────────────────────────────
  if (doc.cgPoints.length > 0) {
    const lines: string[] = [];
    const unique = uniqueNameFactory(new Set<string>());
    for (let i = 0; i < doc.cgPoints.length; i += 1) {
      const p = doc.cgPoints[i];
      if (!Number.isFinite(p.northing) || !Number.isFinite(p.easting)) {
        counts.skipped += 1;
        addWarning(warnings, 'invalid_point', 'Points with non-finite coordinates were skipped.');
        continue;
      }
      const hasElevation = p.elevation !== undefined && Number.isFinite(p.elevation);
      if (!hasElevation) {
        addWarning(
          warnings,
          'point_without_elevation',
          'Points without elevation were exported with elevation 0.',
        );
      }
      const elevation = hasElevation ? (p.elevation as number) : 0;
      const name = unique(p.name, `Point ${i + 1}`);
      const attrs = [`name="${escapeXml(name)}"`];
      if (p.description) attrs.push(`desc="${escapeXml(p.description)}"`);
      if (p.code) attrs.push(`code="${escapeXml(p.code)}"`);
      lines.push(
        `    <CgPoint ${attrs.join(' ')}>${pointText({ northing: p.northing, easting: p.easting, elevation })}</CgPoint>`,
      );
      counts.cgPoints += 1;
    }
    if (lines.length > 0) body.push('  <CgPoints>', ...lines, '  </CgPoints>');
  }

  // ── Parcels ──────────────────────────────────────────────────────────────
  if (doc.parcels.length > 0) {
    const lines: string[] = [];
    const unique = uniqueNameFactory(new Set<string>());
    for (let i = 0; i < doc.parcels.length; i += 1) {
      const parcel = doc.parcels[i];
      const name = unique(parcel.name, `Parcel ${i + 1}`);
      const closed = closeParcelSegments(parcel.coordGeom);
      if (closed.closedBy > 0) {
        addWarning(
          warnings,
          'parcel_closed',
          'Open parcel geometry was closed with an added Line segment.',
          closed.closedBy,
        );
      }
      const geom = writeCoordGeom(closed.segments, '        ', warnings);
      counts.skipped += geom.skipped;
      if (geom.lines.length === 0) {
        counts.skipped += 1;
        addWarning(warnings, 'empty_parcel', 'Parcels without valid segments were skipped.');
        continue;
      }
      const area =
        parcel.area !== undefined && Number.isFinite(parcel.area)
          ? parcel.area
          : parcelArea(closed.segments);
      const attrs = [
        `name="${escapeXml(name)}"`,
        `area="${formatCoordNumber(area)}"`,
      ];
      if (parcel.desc) attrs.push(`desc="${escapeXml(parcel.desc)}"`);
      lines.push(`    <Parcel ${attrs.join(' ')}>`);
      lines.push('      <CoordGeom>', ...geom.lines, '      </CoordGeom>');
      lines.push('    </Parcel>');
      counts.parcels += 1;
    }
    if (lines.length > 0) body.push('  <Parcels>', ...lines, '  </Parcels>');
  }

  // ── Surfaces ─────────────────────────────────────────────────────────────
  if (doc.surfaces.length > 0) {
    const lines: string[] = [];
    const unique = uniqueNameFactory(new Set<string>());
    for (let i = 0; i < doc.surfaces.length; i += 1) {
      const surface = doc.surfaces[i];
      const name = unique(surface.name, `Surface ${i + 1}`);
      const validVertices = surface.vertices.every(
        (v) => Number.isFinite(v.northing) && Number.isFinite(v.easting) && Number.isFinite(v.elevation),
      );
      if (!validVertices || surface.vertices.length < 3) {
        counts.skipped += 1;
        addWarning(
          warnings,
          'invalid_surface',
          'Surfaces with non-finite vertices or fewer than 3 vertices were skipped.',
        );
        continue;
      }
      const faceLines: string[] = [];
      for (const face of surface.faces) {
        const [a, b, c] = face;
        const valid =
          Number.isInteger(a) &&
          Number.isInteger(b) &&
          Number.isInteger(c) &&
          a !== b &&
          b !== c &&
          a !== c &&
          a >= 0 &&
          b >= 0 &&
          c >= 0 &&
          a < surface.vertices.length &&
          b < surface.vertices.length &&
          c < surface.vertices.length;
        if (!valid) {
          counts.skipped += 1;
          addWarning(warnings, 'invalid_face', 'Surface faces with out-of-range vertex indices were skipped.');
          continue;
        }
        faceLines.push(`          <F>${a + 1} ${b + 1} ${c + 1}</F>`);
      }
      if (faceLines.length === 0) {
        counts.skipped += 1;
        addWarning(warnings, 'empty_surface', 'Surfaces without valid faces were skipped.');
        continue;
      }
      lines.push(`    <Surface name="${escapeXml(name)}" surfType="TIN">`);
      lines.push('      <Definition surfType="TIN">');
      lines.push('        <Pnts>');
      surface.vertices.forEach((v, vi) => {
        lines.push(
          `          <P id="${vi + 1}">${pointText({ northing: v.northing, easting: v.easting, elevation: v.elevation })}</P>`,
        );
      });
      lines.push('        </Pnts>');
      lines.push('        <Faces>', ...faceLines, '        </Faces>');
      lines.push('      </Definition>');
      lines.push('    </Surface>');
      counts.surfaces += 1;
    }
    if (lines.length > 0) body.push('  <Surfaces>', ...lines, '  </Surfaces>');
  }

  body.push('</LandXML>');
  return {
    xml: body.join('\n'),
    counts,
    warnings: Array.from(warnings.values()),
  };
}

/** Write a LandXML 1.2 string for the given document. */
export function writeLandXml(doc: LandXmlDocument, opts: LandXmlWriteOptions = {}): string {
  return buildLandXml(doc, opts).xml;
}
