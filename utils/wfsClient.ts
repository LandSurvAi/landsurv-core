/**
 * OGC Web Feature Service (WFS 1.1.0 / 2.0.0) Capabilities & Feature Client.
 *
 * Legacy university clearinghouses (PASDA, MSDIS, WVGISTC, NH GRANIT, RGIS,
 * MassGIS GeoServer) and GeoServer/MapServer state portals frequently publish
 * vector data via OGC WFS alongside WMS.
 *
 * Capabilities:
 *   • Detects WFS URLs (`WFSServer`, `service=WFS`, `/ows`, `/wfs`)
 *   • Parses `GetCapabilities` XML (`FeatureTypeList > FeatureType`)
 *   • Executes `GetFeature` with optional WGS84 `BBOX`, requesting GeoJSON
 *     (`outputFormat=application/json` / `GEOJSON`) first and automatically
 *     falling back to pure-TS GML 3 (`gml:posList`, `gml:pos`, `gml:coordinates`)
 *     parsing when the upstream WFS only speaks XML/GML!
 */

import { fetchViaProxy } from './corsProxy.ts';
import type { NormalizedGeoJsonCollection, NormalizedGeoJsonFeature } from './kmlGpxParser.ts';

export interface WfsFeatureTypeInfo {
  name: string;
  title: string;
  abstract: string;
  defaultCrs?: string;
}

export interface WfsServiceCapabilities {
  url: string;
  title: string;
  version: string;
  featureTypes: WfsFeatureTypeInfo[];
  supportsJson: boolean;
}

export function isLikelyWfsUrl(rawUrl: string): boolean {
  return /(?:\/WFSServer\b|[?&]service=WFS\b|\/wfs\b)/i.test(String(rawUrl ?? ''));
}

function localElements(root: Document | Element, localName: string): Element[] {
  return Array.from(root.getElementsByTagName('*')).filter(el => el.localName === localName);
}

function childText(el: Element, localName: string): string {
  for (const child of Array.from(el.children)) {
    if (child.localName === localName) return (child.textContent ?? '').trim();
  }
  return '';
}

async function fetchTextDirectOrProxy(url: string): Promise<string> {
  try {
    const direct = await fetch(url);
    if (direct.ok) return await direct.text();
  } catch {
    // Fall through to first-party + failover proxy
  }
  const proxied = await fetchViaProxy(url);
  return await proxied.text();
}

/** Fetch and parse WFS `GetCapabilities`. */
export async function fetchWfsCapabilities(rawUrl: string): Promise<WfsServiceCapabilities> {
  const cleanUrl = rawUrl.split('?')[0];
  const u = new URL(rawUrl);
  u.searchParams.set('service', 'WFS');
  u.searchParams.set('request', 'GetCapabilities');

  const xmlText = await fetchTextDirectOrProxy(u.toString());
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');

  const exceptionEl = localElements(doc, 'ExceptionText')[0] ?? localElements(doc, 'ServiceException')[0];
  if (exceptionEl) {
    throw new Error(`WFS Error: ${exceptionEl.textContent?.trim() || 'Service exception'}`);
  }

  const version = doc.documentElement.getAttribute('version') || '2.0.0';
  const serviceId = localElements(doc, 'ServiceIdentification')[0] ?? localElements(doc, 'Service')[0];
  const title = (serviceId ? childText(serviceId, 'Title') : '') || 'WFS Service';

  const supportsJson = /application\/(?:geo\+)?json|\bjson\b/i.test(xmlText);

  const featureTypes: WfsFeatureTypeInfo[] = localElements(doc, 'FeatureType')
    .map(ft => ({
      name: childText(ft, 'Name'),
      title: childText(ft, 'Title') || childText(ft, 'Name'),
      abstract: childText(ft, 'Abstract'),
      defaultCrs: childText(ft, 'DefaultCRS') || childText(ft, 'DefaultSRS') || undefined,
    }))
    .filter(ft => Boolean(ft.name));

  return {
    url: cleanUrl,
    title,
    version,
    featureTypes,
    supportsJson,
  };
}

function parsePosListNumbers(text: string, srsDim = 2, swapLatLon = false): number[][] {
  const nums = text
    .trim()
    .split(/\s+/)
    .map(Number)
    .filter(Number.isFinite);
  const coords: number[][] = [];
  const step = Math.max(2, srsDim);
  for (let i = 0; i + 1 < nums.length; i += step) {
    const a = nums[i];
    const b = nums[i + 1];
    const lon = swapLatLon ? b : a;
    const lat = swapLatLon ? a : b;
    if (step >= 3 && i + 2 < nums.length) {
      coords.push([lon, lat, nums[i + 2]]);
    } else {
      coords.push([lon, lat]);
    }
  }
  return coords;
}

/** Parse GML 2 / GML 3 `FeatureCollection` XML into GeoJSON. */
export function parseWfsGmlToGeoJson(gmlText: string): NormalizedGeoJsonCollection {
  const doc = new DOMParser().parseFromString(gmlText, 'application/xml');
  const members = [
    ...localElements(doc, 'member'),
    ...localElements(doc, 'featureMember'),
  ];
  const features: NormalizedGeoJsonFeature[] = [];

  members.forEach((member, idx) => {
    const featureEl = member.children[0];
    if (!featureEl) return;

    const props: Record<string, unknown> = {};
    for (const child of Array.from(featureEl.children)) {
      if (child.children.length === 0) {
        const val = (child.textContent ?? '').trim();
        if (val !== '') {
          const num = Number(val);
          props[child.localName] = Number.isFinite(num) ? num : val;
        }
      }
    }

    const srsAttr =
      featureEl.querySelector('[srsName]')?.getAttribute('srsName') ?? '';
    // urn:ogc:def:crs:EPSG::4326 uses lat,lon axis order in GML 3; EPSG:4326 or CRS:84 uses lon,lat
    const swapLatLon = /urn:ogc:def:crs:EPSG::4326/i.test(srsAttr);

    const polygons = [
      ...localElements(featureEl, 'Polygon'),
      ...localElements(featureEl, 'Surface'),
    ];
    if (polygons.length > 0) {
      const rings: number[][][] = [];
      for (const poly of polygons) {
        for (const posList of localElements(poly, 'posList')) {
          const dim = Number(posList.getAttribute('srsDimension') || 2);
          const pts = parsePosListNumbers(posList.textContent ?? '', dim, swapLatLon);
          if (pts.length >= 3) rings.push(pts);
        }
        for (const coordEl of localElements(poly, 'coordinates')) {
          const pts = (coordEl.textContent ?? '')
            .trim()
            .split(/\s+/)
            .map(tok => tok.split(',').map(Number))
            .filter(p => p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
          if (pts.length >= 3) rings.push(pts);
        }
      }
      if (rings.length > 0) {
        features.push({
          type: 'Feature',
          id: featureEl.getAttribute('gml:id') || `wfs-poly-${idx}`,
          geometry: { type: 'Polygon', coordinates: rings },
          properties: props,
        });
        return;
      }
    }

    const curves = [
      ...localElements(featureEl, 'LineString'),
      ...localElements(featureEl, 'Curve'),
    ];
    if (curves.length > 0) {
      const paths: number[][][] = [];
      for (const curve of curves) {
        for (const posList of localElements(curve, 'posList')) {
          const dim = Number(posList.getAttribute('srsDimension') || 2);
          const pts = parsePosListNumbers(posList.textContent ?? '', dim, swapLatLon);
          if (pts.length >= 2) paths.push(pts);
        }
        for (const coordEl of localElements(curve, 'coordinates')) {
          const pts = (coordEl.textContent ?? '')
            .trim()
            .split(/\s+/)
            .map(tok => tok.split(',').map(Number))
            .filter(p => p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
          if (pts.length >= 2) paths.push(pts);
        }
      }
      if (paths.length > 0) {
        features.push({
          type: 'Feature',
          id: featureEl.getAttribute('gml:id') || `wfs-line-${idx}`,
          geometry: paths.length === 1
            ? { type: 'LineString', coordinates: paths[0] }
            : { type: 'MultiLineString', coordinates: paths },
          properties: props,
        });
        return;
      }
    }

    const points = localElements(featureEl, 'Point');
    if (points.length > 0) {
      const posEl = localElements(points[0], 'pos')[0];
      if (posEl) {
        const pts = parsePosListNumbers(posEl.textContent ?? '', 2, swapLatLon);
        if (pts.length >= 1) {
          features.push({
            type: 'Feature',
            id: featureEl.getAttribute('gml:id') || `wfs-pt-${idx}`,
            geometry: { type: 'Point', coordinates: pts[0] },
            properties: props,
          });
        }
      }
    }
  });

  return { type: 'FeatureCollection', features };
}

/** Query a WFS feature type and return normalized WGS84 GeoJSON. */
export async function queryWfsFeaturesGeoJson(
  serviceUrl: string,
  typeName: string,
  options: {
    bboxWgs84?: [number, number, number, number];
    maxFeatures?: number;
    version?: string;
  } = {},
): Promise<NormalizedGeoJsonCollection> {
  const version = options.version || '2.0.0';
  const max = options.maxFeatures ?? 2500;
  const isV2 = version.startsWith('2');

  const buildUrl = (outputFormat?: string) => {
    const u = new URL(serviceUrl.split('?')[0]);
    u.searchParams.set('service', 'WFS');
    u.searchParams.set('version', version);
    u.searchParams.set('request', 'GetFeature');
    u.searchParams.set(isV2 ? 'typeNames' : 'typeName', typeName);
    u.searchParams.set(isV2 ? 'count' : 'maxFeatures', String(max));
    u.searchParams.set('srsName', 'CRS:84');
    if (options.bboxWgs84) {
      const [w, s, e, n] = options.bboxWgs84;
      u.searchParams.set('bbox', `${w},${s},${e},${n},CRS:84`);
    }
    if (outputFormat) {
      u.searchParams.set('outputFormat', outputFormat);
    }
    return u.toString();
  };

  // 1. Try GeoJSON output first
  for (const fmt of ['application/json', 'GEOJSON']) {
    try {
      const body = await fetchTextDirectOrProxy(buildUrl(fmt));
      const trimmed = body.trim();
      if (trimmed.startsWith('{')) {
        const parsed = JSON.parse(trimmed);
        if (parsed?.type === 'FeatureCollection' && Array.isArray(parsed.features)) {
          return parsed as NormalizedGeoJsonCollection;
        }
      }
    } catch {
      // Fall through to GML
    }
  }

  // 2. Fallback to standard XML/GML
  const gmlBody = await fetchTextDirectOrProxy(buildUrl());
  return parseWfsGmlToGeoJson(gmlBody);
}
