/**
 * Structural validation for LandXML 1.2 documents and serialized strings.
 * These checks mirror the LandXML 1.2 schema rules the writer guarantees:
 * root attributes, namespace, child order, unique names per collection,
 * closed parcels and valid surface face references.
 */
import {
  LANDXML_NAMESPACE,
  LANDXML_VERSION,
  type LandXmlDocument,
  type LandXmlSegment,
  type LandXmlValidationResult,
} from './types.ts';
import { parseLandXmlDocument } from './parse.ts';
import { parseXmlDocument } from './xml.ts';
import { pointsCoincident, segmentLength } from './geometry.ts';

const ROOT_ORDER = [
  'Units',
  'CoordinateSystem',
  'Project',
  'Application',
  'Alignments',
  'CgPoints',
  'Parcels',
  'Surfaces',
  'Survey',
  'FeatureDictionary',
];

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function validateSegments(
  segments: LandXmlSegment[],
  label: string,
  errors: string[],
): void {
  segments.forEach((seg, index) => {
    const where = `${label} segment ${index + 1}`;
    if (!isFiniteNumber(seg.start?.northing) || !isFiniteNumber(seg.start?.easting)) {
      errors.push(`${where}: start coordinates are not finite.`);
    }
    if (!isFiniteNumber(seg.end?.northing) || !isFiniteNumber(seg.end?.easting)) {
      errors.push(`${where}: end coordinates are not finite.`);
    }
    if (seg.kind === 'curve') {
      if (!isFiniteNumber(seg.radius) || seg.radius <= 0) {
        errors.push(`${where}: curve radius must be a positive number.`);
      }
      if (seg.rotation !== 'cw' && seg.rotation !== 'ccw') {
        errors.push(`${where}: curve rotation must be "cw" or "ccw".`);
      }
    }
  });
}

export function validateLandXmlDocument(doc: LandXmlDocument): LandXmlValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!doc.metadata?.units?.linearUnit) {
    errors.push('Units linearUnit is required.');
  } else if (doc.metadata.units.system !== 'Imperial' && doc.metadata.units.system !== 'Metric') {
    errors.push('Units system must be Imperial or Metric.');
  }
  const epsg = doc.metadata?.coordinateSystem?.epsgCode;
  if (epsg !== undefined && epsg !== null && String(epsg).trim() !== '') {
    if (!/^\d+$/.test(String(epsg).trim())) {
      errors.push(`CoordinateSystem epsgCode "${epsg}" is not numeric.`);
    }
  }

  const seenNames = (items: Array<{ name: string }>, collection: string): void => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      const name = (item.name ?? '').trim();
      if (!name) {
        errors.push(`${collection}[${index}] has an empty name.`);
        return;
      }
      if (seen.has(name)) errors.push(`${collection} name "${name}" is duplicated.`);
      seen.add(name);
    });
  };

  seenNames(doc.cgPoints, 'CgPoint');
  doc.cgPoints.forEach((p, index) => {
    if (!isFiniteNumber(p.northing) || !isFiniteNumber(p.easting)) {
      errors.push(`CgPoint[${index}] (${p.name}) has non-finite coordinates.`);
    }
    if (p.elevation !== undefined && !isFiniteNumber(p.elevation)) {
      errors.push(`CgPoint[${index}] (${p.name}) has a non-finite elevation.`);
    }
  });

  seenNames(doc.parcels, 'Parcel');
  doc.parcels.forEach((parcel, index) => {
    const label = `Parcel[${index}] (${parcel.name})`;
    if (!Array.isArray(parcel.coordGeom) || parcel.coordGeom.length === 0) {
      errors.push(`${label} has no CoordGeom segments.`);
      return;
    }
    validateSegments(parcel.coordGeom, label, errors);
    const first = parcel.coordGeom[0]?.start;
    const last = parcel.coordGeom[parcel.coordGeom.length - 1]?.end;
    if (first && last && !pointsCoincident(first, last, 1e-4)) {
      errors.push(`${label} is not closed (last End does not match first Start).`);
    }
  });

  seenNames(doc.alignments, 'Alignment');
  doc.alignments.forEach((alignment, index) => {
    const label = `Alignment[${index}] (${alignment.name})`;
    if (!isFiniteNumber(alignment.staStart)) errors.push(`${label} staStart is not finite.`);
    if (!isFiniteNumber(alignment.length) || alignment.length < 0) {
      errors.push(`${label} length must be a non-negative number.`);
    }
    if (!Array.isArray(alignment.coordGeom) || alignment.coordGeom.length === 0) {
      errors.push(`${label} has no CoordGeom segments.`);
      return;
    }
    validateSegments(alignment.coordGeom, label, errors);
    const sum = alignment.coordGeom.reduce((acc, seg) => acc + segmentLength(seg), 0);
    if (isFiniteNumber(alignment.length) && Math.abs(sum - alignment.length) > Math.max(1e-3, 1e-6 * alignment.length)) {
      warnings.push(
        `${label} length ${alignment.length} differs from the sum of segment lengths ${sum}.`,
      );
    }
  });

  seenNames(doc.surfaces, 'Surface');
  doc.surfaces.forEach((surface, index) => {
    const label = `Surface[${index}] (${surface.name})`;
    if (surface.vertices.length < 3) {
      errors.push(`${label} has fewer than 3 vertices.`);
    }
    surface.vertices.forEach((v, vi) => {
      if (!isFiniteNumber(v.northing) || !isFiniteNumber(v.easting) || !isFiniteNumber(v.elevation)) {
        errors.push(`${label} vertex ${vi + 1} has non-finite coordinates.`);
      }
    });
    if (surface.faces.length === 0) errors.push(`${label} has no faces.`);
    surface.faces.forEach((face, fi) => {
      if (!Array.isArray(face) || face.length !== 3) {
        errors.push(`${label} face ${fi + 1} is not a triangle.`);
        return;
      }
      const [a, b, c] = face;
      const inRange = [a, b, c].every(
        (idx) => Number.isInteger(idx) && idx >= 0 && idx < surface.vertices.length,
      );
      if (!inRange) errors.push(`${label} face ${fi + 1} references a vertex outside 0..${surface.vertices.length - 1}.`);
      if (a === b || b === c || a === c) errors.push(`${label} face ${fi + 1} repeats a vertex.`);
    });
  });

  return { valid: errors.length === 0, errors, warnings };
}

/** Validate serialized LandXML text: XML well-formedness, root header, order, content. */
export function validateLandXmlString(xml: string): LandXmlValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  let root;
  try {
    const parsed = parseXmlDocument(xml);
    root = parsed.root;
  } catch (err) {
    return { valid: false, errors: [`XML is not well-formed: ${(err as Error).message}`], warnings };
  }
  if (root.name !== 'LandXML') {
    errors.push(`Root element must be <LandXML>; found <${root.rawName}>.`);
    return { valid: false, errors, warnings };
  }
  if (root.attrs.version !== LANDXML_VERSION) {
    errors.push(`LandXML version must be "${LANDXML_VERSION}"; found "${root.attrs.version ?? ''}".`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(root.attrs.date ?? '')) {
    errors.push('LandXML@date must be an xs:date (YYYY-MM-DD).');
  }
  if (!/^\d{2}:\d{2}:\d{2}/.test(root.attrs.time ?? '')) {
    errors.push('LandXML@time must be an xs:time (HH:MM:SS).');
  }
  if (root.attrs.xmlns !== LANDXML_NAMESPACE) {
    errors.push(`Default namespace must be "${LANDXML_NAMESPACE}".`);
  }

  let lastOrder = -1;
  for (const child of root.children) {
    const idx = ROOT_ORDER.indexOf(child.name);
    if (idx < 0) {
      warnings.push(`Unknown top-level element <${child.name}> found.`);
      continue;
    }
    if (idx < lastOrder) {
      warnings.push(`Element <${child.name}> appears out of the recommended schema order.`);
    }
    lastOrder = Math.max(lastOrder, idx);
  }
  if (!root.children.some((c) => c.name === 'Units')) {
    errors.push('A <Units> element is required.');
  }

  try {
    const parsed = parseLandXmlDocument(xml);
    const docResult = validateLandXmlDocument(parsed.document);
    errors.push(...docResult.errors);
    warnings.push(...docResult.warnings);
  } catch (err) {
    errors.push(`LandXML content could not be parsed: ${(err as Error).message}`);
  }

  return { valid: errors.length === 0, errors, warnings };
}
