/**
 * KML / KMZ, GPX, and Saved Esri REST JSON (`?f=json`) Parsers.
 *
 * Normalizes every common field/clearinghouse vector interchange format into
 * standard WGS84 GeoJSON `FeatureCollection` objects while preserving 3D `Z`
 * elevations and tabular attributes (`ExtendedData`, `SimpleData`, GPX `<ele>`,
 * and Esri `attributes`).
 */

import JSZip from 'jszip';
import proj4 from 'proj4';
import { initProjections, projectionProj4Key } from './projections.ts';
import { esriSpatialReferenceWkid } from './esriSpatialReference.ts';

export interface NormalizedGeoJsonFeature {
  type: 'Feature';
  id?: string;
  geometry: {
    type: string;
    coordinates: unknown;
  };
  properties: Record<string, unknown>;
}

export interface NormalizedGeoJsonCollection {
  type: 'FeatureCollection';
  features: NormalizedGeoJsonFeature[];
}

function parseKmlCoordTuple(token: string): number[] | null {
  const parts = token.split(',').map(s => Number(s.trim()));
  if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) return null;
  if (parts.length >= 3 && Number.isFinite(parts[2])) {
    return [parts[0], parts[1], parts[2]];
  }
  return [parts[0], parts[1]];
}

function parseKmlCoordinateBlock(raw: string): number[][] {
  return raw
    .trim()
    .split(/\s+/)
    .map(parseKmlCoordTuple)
    .filter((c): c is number[] => Boolean(c));
}

function directChildText(el: Element, localName: string): string {
  for (const child of Array.from(el.children)) {
    if (child.localName === localName) {
      return (child.textContent ?? '').trim();
    }
  }
  return '';
}

function elementsByLocalName(root: Document | Element, localName: string): Element[] {
  return Array.from(root.getElementsByTagName('*')).filter(el => el.localName === localName);
}

/** Parse a `.kml` XML string into a WGS84 GeoJSON `FeatureCollection`. */
export function parseKmlText(kmlText: string): NormalizedGeoJsonCollection {
  const parser = new DOMParser();
  const doc = parser.parseFromString(kmlText, 'application/xml');
  const placemarks = elementsByLocalName(doc, 'Placemark');
  const features: NormalizedGeoJsonFeature[] = [];

  placemarks.forEach((pm, idx) => {
    const props: Record<string, unknown> = {};
    const name = directChildText(pm, 'name');
    const desc = directChildText(pm, 'description');
    if (name) props.name = name;
    if (desc) props.description = desc;

    for (const sd of elementsByLocalName(pm, 'SimpleData')) {
      const attrName = sd.getAttribute('name');
      const val = (sd.textContent ?? '').trim();
      if (attrName && val !== '') {
        const num = Number(val);
        props[attrName] = Number.isFinite(num) ? num : val;
      }
    }
    for (const dataEl of elementsByLocalName(pm, 'Data')) {
      const attrName = dataEl.getAttribute('name');
      const val = directChildText(dataEl, 'value');
      if (attrName && val !== '') {
        const num = Number(val);
        props[attrName] = Number.isFinite(num) ? num : val;
      }
    }

    // Polygon(s)
    const polygons = elementsByLocalName(pm, 'Polygon');
    for (const poly of polygons) {
      const rings: number[][][] = [];
      for (const outer of elementsByLocalName(poly, 'outerBoundaryIs')) {
        const coordEl = elementsByLocalName(outer, 'coordinates')[0];
        if (coordEl) {
          const pts = parseKmlCoordinateBlock(coordEl.textContent ?? '');
          if (pts.length >= 3) rings.push(pts);
        }
      }
      for (const inner of elementsByLocalName(poly, 'innerBoundaryIs')) {
        const coordEl = elementsByLocalName(inner, 'coordinates')[0];
        if (coordEl) {
          const pts = parseKmlCoordinateBlock(coordEl.textContent ?? '');
          if (pts.length >= 3) rings.push(pts);
        }
      }
      if (rings.length > 0) {
        features.push({
          type: 'Feature',
          id: `kml-poly-${idx}-${features.length}`,
          geometry: { type: 'Polygon', coordinates: rings },
          properties: { ...props },
        });
      }
    }

    // LineString(s)
    const lines = elementsByLocalName(pm, 'LineString');
    for (const ln of lines) {
      const coordEl = elementsByLocalName(ln, 'coordinates')[0];
      if (!coordEl) continue;
      const pts = parseKmlCoordinateBlock(coordEl.textContent ?? '');
      if (pts.length >= 2) {
        const z = pts[0][2];
        features.push({
          type: 'Feature',
          id: `kml-line-${idx}-${features.length}`,
          geometry: { type: 'LineString', coordinates: pts },
          properties: z !== undefined && props.ELEVATION === undefined ? { ...props, ELEVATION: z } : { ...props },
        });
      }
    }

    // Point(s)
    const points = elementsByLocalName(pm, 'Point');
    for (const pt of points) {
      const coordEl = elementsByLocalName(pt, 'coordinates')[0];
      if (!coordEl) continue;
      const pts = parseKmlCoordinateBlock(coordEl.textContent ?? '');
      if (pts.length >= 1) {
        const c = pts[0];
        features.push({
          type: 'Feature',
          id: `kml-pt-${idx}-${features.length}`,
          geometry: { type: 'Point', coordinates: c },
          properties: c[2] !== undefined && props.elevation === undefined ? { ...props, elevation: c[2] } : { ...props },
        });
      }
    }
  });

  return { type: 'FeatureCollection', features };
}

/** Parse a zipped `.kmz` archive by extracting its primary `.kml` document. */
export async function parseKmzBuffer(buffer: ArrayBuffer): Promise<NormalizedGeoJsonCollection> {
  const zip = await JSZip.loadAsync(buffer);
  const kmlFiles = Object.values(zip.files).filter(f => !f.dir && /\.kml$/i.test(f.name));
  if (kmlFiles.length === 0) {
    throw new Error('KMZ archive does not contain a .kml document.');
  }
  const primary = kmlFiles.find(f => /doc\.kml$/i.test(f.name)) ?? kmlFiles[0];
  const text = await primary.async('string');
  return parseKmlText(text);
}

/** Parse a `.gpx` XML string (Waypoints `<wpt>`, Tracks `<trk>`, and Routes `<rte>`). */
export function parseGpxText(gpxText: string): NormalizedGeoJsonCollection {
  const parser = new DOMParser();
  const doc = parser.parseFromString(gpxText, 'application/xml');
  const features: NormalizedGeoJsonFeature[] = [];

  // Waypoints -> Point features
  elementsByLocalName(doc, 'wpt').forEach((wpt, idx) => {
    const lat = Number(wpt.getAttribute('lat'));
    const lon = Number(wpt.getAttribute('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const eleStr = directChildText(wpt, 'ele');
    const ele = eleStr !== '' ? Number(eleStr) : undefined;
    const name = directChildText(wpt, 'name') || `WPT-${idx + 1}`;
    const desc = directChildText(wpt, 'desc') || directChildText(wpt, 'cmt');
    const coord = ele !== undefined && Number.isFinite(ele) ? [lon, lat, ele] : [lon, lat];
    features.push({
      type: 'Feature',
      id: `gpx-wpt-${idx}`,
      geometry: { type: 'Point', coordinates: coord },
      properties: {
        name,
        ...(desc ? { description: desc } : {}),
        ...(ele !== undefined && Number.isFinite(ele) ? { elevation: ele } : {}),
      },
    });
  });

  // Tracks -> LineString / MultiLineString features
  elementsByLocalName(doc, 'trk').forEach((trk, idx) => {
    const name = directChildText(trk, 'name') || `Track ${idx + 1}`;
    const segments: number[][][] = [];
    for (const seg of elementsByLocalName(trk, 'trkseg')) {
      const pts: number[][] = [];
      for (const pt of elementsByLocalName(seg, 'trkpt')) {
        const lat = Number(pt.getAttribute('lat'));
        const lon = Number(pt.getAttribute('lon'));
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const eleStr = directChildText(pt, 'ele');
        const ele = eleStr !== '' ? Number(eleStr) : undefined;
        pts.push(ele !== undefined && Number.isFinite(ele) ? [lon, lat, ele] : [lon, lat]);
      }
      if (pts.length >= 2) segments.push(pts);
    }
    if (segments.length === 1) {
      features.push({
        type: 'Feature',
        id: `gpx-trk-${idx}`,
        geometry: { type: 'LineString', coordinates: segments[0] },
        properties: { name },
      });
    } else if (segments.length > 1) {
      features.push({
        type: 'Feature',
        id: `gpx-trk-${idx}`,
        geometry: { type: 'MultiLineString', coordinates: segments },
        properties: { name },
      });
    }
  });

  // Routes -> LineString features
  elementsByLocalName(doc, 'rte').forEach((rte, idx) => {
    const name = directChildText(rte, 'name') || `Route ${idx + 1}`;
    const pts: number[][] = [];
    for (const pt of elementsByLocalName(rte, 'rtept')) {
      const lat = Number(pt.getAttribute('lat'));
      const lon = Number(pt.getAttribute('lon'));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const eleStr = directChildText(pt, 'ele');
      const ele = eleStr !== '' ? Number(eleStr) : undefined;
      pts.push(ele !== undefined && Number.isFinite(ele) ? [lon, lat, ele] : [lon, lat]);
    }
    if (pts.length >= 2) {
      features.push({
        type: 'Feature',
        id: `gpx-rte-${idx}`,
        geometry: { type: 'LineString', coordinates: pts },
        properties: { name },
      });
    }
  });

  return { type: 'FeatureCollection', features };
}

/**
 * Detect and convert an Esri FeatureSet JSON payload (`{ features: [{ geometry: { rings | paths | x, y }, attributes }], spatialReference }`)
 * into a standard WGS84 GeoJSON `FeatureCollection`.
 */
export function isEsriFeatureSetJson(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object') return false;
  const rec = obj as Record<string, unknown>;
  if (rec.type === 'FeatureCollection' || rec.type === 'Feature') return false;
  if (!Array.isArray(rec.features)) return false;
  if (rec.features.length === 0) return Boolean(rec.geometryType || rec.fields || rec.spatialReference);
  const first = rec.features[0] as Record<string, unknown> | undefined;
  return Boolean(first && ('attributes' in first || (first.geometry && !('type' in (first.geometry as object)))));
}

export function convertEsriJsonToGeoJson(rawObj: unknown): NormalizedGeoJsonCollection {
  const rec = (rawObj ?? {}) as {
    spatialReference?: unknown;
    features?: Array<{
      geometry?: {
        rings?: number[][][];
        paths?: number[][][];
        points?: number[][];
        x?: number;
        y?: number;
        z?: number;
      };
      attributes?: Record<string, unknown>;
    }>;
  };

  initProjections();
  const wkid = esriSpatialReferenceWkid(rec.spatialReference) ?? 4326;
  const srcKey = projectionProj4Key(wkid);
  const canProject = wkid !== 4326 && Boolean(proj4.defs(srcKey));
  const toWgs = (pt: number[]): number[] => {
    if (!canProject) return pt;
    const [lon, lat] = proj4(srcKey, 'EPSG:4326', [pt[0], pt[1]]);
    return pt.length >= 3 ? [lon, lat, pt[2]] : [lon, lat];
  };

  const features: NormalizedGeoJsonFeature[] = [];
  (rec.features ?? []).forEach((feat, idx) => {
    const geom = feat.geometry;
    const props = { ...(feat.attributes ?? {}) };
    if (!geom) return;

    if (Array.isArray(geom.rings) && geom.rings.length > 0) {
      features.push({
        type: 'Feature',
        id: `esri-poly-${idx}`,
        geometry: {
          type: 'Polygon',
          coordinates: geom.rings.map(ring => ring.map(toWgs)),
        },
        properties: props,
      });
    } else if (Array.isArray(geom.paths) && geom.paths.length > 0) {
      const projectedPaths = geom.paths.map(p => p.map(toWgs));
      features.push({
        type: 'Feature',
        id: `esri-line-${idx}`,
        geometry: projectedPaths.length === 1
          ? { type: 'LineString', coordinates: projectedPaths[0] }
          : { type: 'MultiLineString', coordinates: projectedPaths },
        properties: props,
      });
    } else if (typeof geom.x === 'number' && typeof geom.y === 'number') {
      const c = toWgs(typeof geom.z === 'number' ? [geom.x, geom.y, geom.z] : [geom.x, geom.y]);
      features.push({
        type: 'Feature',
        id: `esri-pt-${idx}`,
        geometry: { type: 'Point', coordinates: c },
        properties: props,
      });
    } else if (Array.isArray(geom.points) && geom.points.length > 0) {
      features.push({
        type: 'Feature',
        id: `esri-mpt-${idx}`,
        geometry: { type: 'MultiPoint', coordinates: geom.points.map(toWgs) },
        properties: props,
      });
    }
  });

  return { type: 'FeatureCollection', features };
}
