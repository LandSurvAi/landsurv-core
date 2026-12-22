/**
 * Pure-TypeScript ESRI Shapefile (`.shp` + `.dbf` + `.prj`) & Zipped Clearinghouse
 * Archive (`.zip`) Parser.
 *
 * State clearinghouses (PASDA, MSDIS, WVGISTC, NH GRANIT, ISGS, MARIS, FGDL,
 * MassGIS, TxGIO, and ArcGIS Hub shapefile downloads) package layers as `.zip`
 * archives containing `.shp` (IEEE-754 binary geometry), `.dbf` (dBASE III+
 * attribute table), and `.prj` (OGC/Esri WKT coordinate system).
 *
 * Capabilities:
 *   • Supports multi-layer `.zip` archives (combines or selects `.shp` members)
 *   • Parses Null (0), Point (1/11/21), PolyLine (3/13/23), Polygon (5/15/25),
 *     and MultiPoint (8/18/28) including 3D `Z` elevations!
 *   • Parses `.dbf` dBASE III+ records (Character, Numeric, Float, Logical, Date)
 *   • Reprojects coordinates from `.prj` WKT (or `AUTHORITY["EPSG",...]`) to
 *     WGS84 (`EPSG:4326`) via `proj4` so standard GeoJSON pipelines work seamlessly.
 */

import JSZip from 'jszip';
import proj4 from 'proj4';
import { initProjections, projectionProj4Key } from './projections.ts';
import { esriSpatialReferenceWkid } from './esriSpatialReference.ts';

export interface ParsedShapefileFeatureCollection {
  type: 'FeatureCollection';
  name: string;
  features: Array<{
    type: 'Feature';
    id: string;
    geometry: {
      type: 'Point' | 'MultiPoint' | 'LineString' | 'MultiLineString' | 'Polygon';
      coordinates: unknown;
    };
    properties: Record<string, unknown>;
  }>;
  sourceWkt?: string;
  reprojectedToWgs84: boolean;
}

/** Parse a dBASE III+ `.dbf` binary table into an array of attribute objects. */
export function parseDbfBuffer(buffer: ArrayBuffer): Array<Record<string, unknown>> {
  if (buffer.byteLength < 32) return [];
  const view = new DataView(buffer);
  const recordCount = view.getUint32(4, true);
  const headerBytes = view.getUint16(8, true);
  const recordBytes = view.getUint16(10, true);
  if (recordCount === 0 || recordBytes <= 1 || headerBytes > buffer.byteLength) return [];

  interface DbfField {
    name: string;
    type: string;
    length: number;
  }

  const fields: DbfField[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let offset = 32;
  while (offset + 32 <= headerBytes && offset + 32 <= buffer.byteLength) {
    const term = view.getUint8(offset);
    if (term === 0x0d || term === 0x00) break;
    const rawName = new Uint8Array(buffer, offset, 11);
    const zeroIdx = rawName.indexOf(0);
    const nameSlice = zeroIdx >= 0 ? rawName.subarray(0, zeroIdx) : rawName;
    const name = decoder.decode(nameSlice).trim();
    const type = String.fromCharCode(view.getUint8(offset + 11));
    const length = view.getUint8(offset + 16);
    if (name && length > 0) {
      fields.push({ name, type, length });
    }
    offset += 32;
  }

  const rows: Array<Record<string, unknown>> = [];
  for (let r = 0; r < recordCount; r++) {
    const recStart = headerBytes + r * recordBytes;
    if (recStart + recordBytes > buffer.byteLength) break;
    const deletedFlag = view.getUint8(recStart);
    if (deletedFlag === 0x2a) {
      rows.push({});
      continue;
    }
    const obj: Record<string, unknown> = {};
    let pos = recStart + 1;
    for (const field of fields) {
      if (pos + field.length > recStart + recordBytes) break;
      const rawText = decoder.decode(new Uint8Array(buffer, pos, field.length)).trim();
      pos += field.length;
      if (rawText === '') {
        obj[field.name] = null;
      } else if (field.type === 'N' || field.type === 'F' || field.type === 'I') {
        const num = Number(rawText);
        obj[field.name] = Number.isFinite(num) ? num : rawText;
      } else if (field.type === 'L') {
        obj[field.name] = /^[YyTt1]$/.test(rawText);
      } else {
        obj[field.name] = rawText;
      }
    }
    rows.push(obj);
  }
  return rows;
}

function buildPrjToWgs84Converter(
  prjWkt?: string,
): ((coord: number[]) => number[]) | null {
  const wkt = (prjWkt ?? '').trim();
  if (!wkt) return null;

  initProjections();

  // If already WGS84 / NAD83 geographic degrees, no horizontal transform needed
  if (/^GEOGCS\s*\[\s*["'](?:GCS_WGS_1984|WGS_1984|GCS_North_American_1983|NAD83)/i.test(wkt)) {
    return (coord) => coord;
  }

  // Try direct proj4 WKT parsing first (proj4 natively understands Esri/OGC PROJCS WKT!)
  try {
    const test = proj4(wkt, 'EPSG:4326', [0, 0]);
    if (Array.isArray(test) && test.length >= 2) {
      return (coord) => {
        const [lon, lat] = proj4(wkt, 'EPSG:4326', [coord[0], coord[1]]);
        return coord.length >= 3 ? [lon, lat, coord[2]] : [lon, lat];
      };
    }
  } catch {
    // Fall through to EPSG authority / named State Plane lookup
  }

  const wkid = esriSpatialReferenceWkid({ wkt });
  if (wkid && wkid !== 4326) {
    const key = projectionProj4Key(wkid);
    if (proj4.defs(key)) {
      return (coord) => {
        const [lon, lat] = proj4(key, 'EPSG:4326', [coord[0], coord[1]]);
        return coord.length >= 3 ? [lon, lat, coord[2]] : [lon, lat];
      };
    }
  }

  return null;
}

/** Parse a binary `.shp` buffer (with optional `.dbf` attributes and `.prj` WKT). */
export function parseShpAndDbfBuffers(
  shpBuffer: ArrayBuffer,
  dbfBuffer?: ArrayBuffer | null,
  prjWkt?: string,
  layerName = 'shapefile',
): ParsedShapefileFeatureCollection {
  if (shpBuffer.byteLength < 100) {
    throw new Error(`Invalid .shp file "${layerName}": header shorter than 100 bytes.`);
  }
  const view = new DataView(shpBuffer);
  const fileCode = view.getInt32(0, false); // Big-endian 9994
  if (fileCode !== 9994) {
    throw new Error(`Invalid .shp magic file code (${fileCode}) in "${layerName}".`);
  }

  const attributes = dbfBuffer ? parseDbfBuffer(dbfBuffer) : [];
  const toWgs84 = buildPrjToWgs84Converter(prjWkt);
  const xform = (pt: number[]) => (toWgs84 ? toWgs84(pt) : pt);

  const features: ParsedShapefileFeatureCollection['features'] = [];
  let offset = 100;
  let recIdx = 0;

  while (offset + 8 <= shpBuffer.byteLength) {
    // Record header: big-endian record number + content length in 16-bit words
    const contentWords = view.getInt32(offset + 4, false);
    const contentBytes = contentWords * 2;
    offset += 8;
    if (contentBytes <= 0 || offset + contentBytes > shpBuffer.byteLength) break;

    const recStart = offset;
    const recEnd = offset + contentBytes;
    offset = recEnd;

    const shapeType = view.getInt32(recStart, true);
    const props = attributes[recIdx] ?? {};
    const featId = `${layerName}-${recIdx}`;
    recIdx++;

    if (shapeType === 0) continue; // Null shape

    // Point (1), PointZ (11), PointM (21)
    if (shapeType === 1 || shapeType === 11 || shapeType === 21) {
      if (recStart + 20 > recEnd) continue;
      const x = view.getFloat64(recStart + 4, true);
      const y = view.getFloat64(recStart + 12, true);
      const hasZ = shapeType === 11 && recStart + 28 <= recEnd;
      const z = hasZ ? view.getFloat64(recStart + 20, true) : undefined;
      const coord = xform(z !== undefined && Number.isFinite(z) ? [x, y, z] : [x, y]);
      features.push({
        type: 'Feature',
        id: featId,
        geometry: { type: 'Point', coordinates: coord },
        properties: z !== undefined && props.ELEVATION === undefined ? { ...props, ELEVATION: z } : props,
      });
      continue;
    }

    // MultiPoint (8), MultiPointZ (18), MultiPointM (28)
    if (shapeType === 8 || shapeType === 18 || shapeType === 28) {
      if (recStart + 40 > recEnd) continue;
      const numPoints = view.getInt32(recStart + 36, true);
      const ptsStart = recStart + 40;
      const zStart = ptsStart + numPoints * 16 + 16; // skip Zmin, Zmax
      const hasZ = shapeType === 18 && zStart + numPoints * 8 <= recEnd;
      const coords: number[][] = [];
      for (let i = 0; i < numPoints; i++) {
        const px = view.getFloat64(ptsStart + i * 16, true);
        const py = view.getFloat64(ptsStart + i * 16 + 8, true);
        const pz = hasZ ? view.getFloat64(zStart + i * 8, true) : undefined;
        coords.push(xform(pz !== undefined && Number.isFinite(pz) ? [px, py, pz] : [px, py]));
      }
      features.push({
        type: 'Feature',
        id: featId,
        geometry: { type: 'MultiPoint', coordinates: coords },
        properties: props,
      });
      continue;
    }

    // PolyLine (3, 13, 23) or Polygon (5, 15, 25)
    if (
      shapeType === 3 || shapeType === 13 || shapeType === 23 ||
      shapeType === 5 || shapeType === 15 || shapeType === 25
    ) {
      if (recStart + 44 > recEnd) continue;
      const isPolygon = shapeType === 5 || shapeType === 15 || shapeType === 25;
      const hasZ = shapeType === 13 || shapeType === 15;
      const numParts = view.getInt32(recStart + 36, true);
      const numPoints = view.getInt32(recStart + 40, true);
      if (numParts <= 0 || numPoints <= 0) continue;

      const partsOffset = recStart + 44;
      const pointsOffset = partsOffset + numParts * 4;
      if (pointsOffset + numPoints * 16 > recEnd) continue;

      const partStarts: number[] = [];
      for (let p = 0; p < numParts; p++) {
        partStarts.push(view.getInt32(partsOffset + p * 4, true));
      }

      const zArrayOffset = pointsOffset + numPoints * 16 + 16; // skip Zmin, Zmax (16 bytes)
      const canReadZ = hasZ && zArrayOffset + numPoints * 8 <= recEnd;

      const parts: number[][][] = [];
      let sampleZ: number | undefined;
      for (let p = 0; p < numParts; p++) {
        const startIdx = partStarts[p];
        const endIdx = p + 1 < numParts ? partStarts[p + 1] : numPoints;
        const ring: number[][] = [];
        for (let i = startIdx; i < endIdx; i++) {
          const px = view.getFloat64(pointsOffset + i * 16, true);
          const py = view.getFloat64(pointsOffset + i * 16 + 8, true);
          const pz = canReadZ ? view.getFloat64(zArrayOffset + i * 8, true) : undefined;
          if (pz !== undefined && Number.isFinite(pz) && sampleZ === undefined) {
            sampleZ = pz;
          }
          ring.push(xform(pz !== undefined && Number.isFinite(pz) ? [px, py, pz] : [px, py]));
        }
        if (ring.length >= 2) parts.push(ring);
      }

      if (parts.length === 0) continue;
      const enrichedProps =
        sampleZ !== undefined &&
        props.ELEVATION === undefined &&
        props.CONTOUR === undefined &&
        props.ELEV === undefined
          ? { ...props, ELEVATION: sampleZ }
          : props;

      if (isPolygon) {
        features.push({
          type: 'Feature',
          id: featId,
          geometry: { type: 'Polygon', coordinates: parts },
          properties: enrichedProps,
        });
      } else if (parts.length === 1) {
        features.push({
          type: 'Feature',
          id: featId,
          geometry: { type: 'LineString', coordinates: parts[0] },
          properties: enrichedProps,
        });
      } else {
        features.push({
          type: 'Feature',
          id: featId,
          geometry: { type: 'MultiLineString', coordinates: parts },
          properties: enrichedProps,
        });
      }
    }
  }

  return {
    type: 'FeatureCollection',
    name: layerName,
    features,
    sourceWkt: prjWkt,
    reprojectedToWgs84: Boolean(toWgs84),
  };
}

/**
 * Unpack a clearinghouse `.zip` archive (containing one or more `.shp` + `.dbf`
 * + `.prj` sets, or `.geojson`/`.kml` files) and return merged GeoJSON collections.
 */
export async function parseZippedShapefileArchive(
  zipBuffer: ArrayBuffer,
  archiveName = 'archive.zip',
): Promise<ParsedShapefileFeatureCollection[]> {
  const zip = await JSZip.loadAsync(zipBuffer);
  const entries = Object.values(zip.files).filter(f => !f.dir && !f.name.includes('__MACOSX'));

  const shpEntries = entries.filter(f => /\.shp$/i.test(f.name));
  const collections: ParsedShapefileFeatureCollection[] = [];

  for (const shpEntry of shpEntries) {
    const stem = shpEntry.name.replace(/\.shp$/i, '');
    const stemLower = stem.toLowerCase();
    const dbfEntry = entries.find(f => f.name.toLowerCase() === `${stemLower}.dbf`);
    const prjEntry = entries.find(f => f.name.toLowerCase() === `${stemLower}.prj`);

    const [shpBuf, dbfBuf, prjText] = await Promise.all([
      shpEntry.async('arraybuffer'),
      dbfEntry ? dbfEntry.async('arraybuffer') : Promise.resolve(null),
      prjEntry ? prjEntry.async('string') : Promise.resolve(undefined),
    ]);

    const shortLayerName = stem.split('/').pop() || archiveName.replace(/\.zip$/i, '');
    const parsed = parseShpAndDbfBuffers(shpBuf, dbfBuf, prjText, shortLayerName);
    if (parsed.features.length > 0) {
      collections.push(parsed);
    }
  }

  // Also support zipped .geojson / .json clearinghouse downloads
  if (collections.length === 0) {
    const geojsonEntries = entries.filter(f => /\.(?:geojson|json)$/i.test(f.name));
    for (const gj of geojsonEntries) {
      try {
        const text = await gj.async('string');
        const parsed = JSON.parse(text);
        if (parsed?.type === 'FeatureCollection' && Array.isArray(parsed.features)) {
          collections.push({
            type: 'FeatureCollection',
            name: gj.name.split('/').pop()?.replace(/\.(?:geojson|json)$/i, '') || 'geojson',
            features: parsed.features,
            reprojectedToWgs84: true,
          });
        }
      } catch {
        /* ignore non-GeoJSON metadata json */
      }
    }
  }

  if (collections.length === 0) {
    throw new Error(`No usable .shp or .geojson layers were found inside "${archiveName}".`);
  }

  return collections;
}
