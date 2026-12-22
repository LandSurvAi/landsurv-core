/**
 * Universal GIS File & Archive Ingestion Engine.
 *
 * Accepts ANY geospatial file downloaded from any of the 51 US State / DC GIS
 * clearinghouses (PASDA, MSDIS, WVGISTC, NH GRANIT, ISGS, MARIS, FGDL, TxGIO,
 * KyFromAbove, WyGISC, MassGIS, ArcGIS Hub, CKAN, GeoBlacklight, or field GPS):
 *
 *   • `.zip` — Zipped ESRI Shapefiles (`.shp` + `.dbf` + `.prj`) or zipped GeoJSON
 *   • `.shp` — Standalone ESRI Shapefile binary
 *   • `.geojson` / `.json` — RFC 7946 GeoJSON OR saved ArcGIS REST FeatureSet (`?f=json`)
 *   • `.kml` / `.kmz` — Google Earth KML & compressed KMZ
 *   • `.gpx` — GPS Exchange Format (waypoints, routes, tracks)
 *   • `.tif` / `.tiff` — Single-band LiDAR DEM GeoTIFF (→ `TinSurface` + `ContourGeneration`)
 *                         OR RGB/RGBA Ortho GeoTIFF (→ georeferenced `RasterUnderlay`)
 *
 * Smart Routing:
 *   • Contour vector archives (polylines carrying elevation attributes or contour
 *     layer names) are automatically promoted to first-class `ContourGeneration`
 *     objects (with major/minor styling + elevation labels) so they work identically
 *     to live PASDA/3DEP contours and never dump 50,000 synthetic points into the
 *     survey point list.
 */

import proj4 from 'proj4';
import type {
  ContourLabel,
  ContourSettings,
  IsoPath,
  RasterUnderlay,
  SurveyLine,
  TinSurface,
} from '../types.ts';
import { readContourClass, readContourElevation } from '../utils/esriContourAttributes.ts';
import { generateContourLabelsFromIsoPaths } from '../utils/contourLabels.ts';
import { parseGeoTiff } from '../utils/geotiffDemParser.ts';
import {
  convertEsriJsonToGeoJson,
  isEsriFeatureSetJson,
  parseGpxText,
  parseKmlText,
  parseKmzBuffer,
  type NormalizedGeoJsonCollection,
} from '../utils/kmlGpxParser.ts';
import { initProjections, projectionProj4Key } from '../utils/projections.ts';
import { createRasterUnderlay } from '../utils/rasterUnderlay.ts';
import { parseShpAndDbfBuffers, parseZippedShapefileArchive } from '../utils/shapefileParser.ts';
import { buildContoursAndTinFromDemGeoTiff } from './demContourService.ts';

export const UNIVERSAL_GIS_FILE_ACCEPT =
  '.geojson,.json,.zip,.shp,.kml,.kmz,.gpx,.tif,.tiff,application/geo+json,application/json,application/zip,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz,application/gpx+xml,image/tiff';

export function isSupportedUniversalGisFileName(fileName: string): boolean {
  return /\.(?:geojson|json|zip|shp|kml|kmz|gpx|tiff?)$/i.test(String(fileName ?? '').trim());
}

export type UniversalGisIngestOutcome =
  | {
      kind: 'geojson-vector';
      fileName: string;
      geoJsonText: string;
      geoJson: NormalizedGeoJsonCollection;
      totalVertices: number;
      isContourDataset: boolean;
      summary: string;
    }
  | {
      kind: 'contour-generation';
      fileName: string;
      layerName: string;
      isoPaths: IsoPath[];
      labels: ContourLabel[];
      lines: SurveyLine[];
      tin?: TinSurface;
      minElevation: number;
      maxElevation: number;
      pointCount: number;
      summary: string;
    }
  | {
      kind: 'geotiff-underlay';
      fileName: string;
      underlay: RasterUnderlay;
      bboxProject: [number, number, number, number];
      summary: string;
    };

function countGeoJsonVertices(col: NormalizedGeoJsonCollection): number {
  let count = 0;
  const walk = (coords: unknown): void => {
    if (!Array.isArray(coords) || coords.length === 0) return;
    if (typeof coords[0] === 'number') {
      count++;
      return;
    }
    for (const child of coords) walk(child);
  };
  for (const f of col.features ?? []) {
    walk(f.geometry?.coordinates);
  }
  return count;
}

/**
 * Determine whether a vector FeatureCollection represents topographic contours
 * (LineString/MultiLineString features with valid contour elevation attributes
 * or a filename/property mentioning `contour`).
 */
export function detectVectorContourCollection(
  col: NormalizedGeoJsonCollection,
  fileName: string,
): boolean {
  const features = col.features ?? [];
  if (features.length === 0) return false;

  let lineFeatures = 0;
  let withElevation = 0;
  const sampleCount = Math.min(features.length, 40);

  for (let i = 0; i < sampleCount; i++) {
    const f = features[i];
    const gType = f.geometry?.type;
    if (gType !== 'LineString' && gType !== 'MultiLineString') continue;
    lineFeatures++;
    const elev = readContourElevation(f.properties ?? {}).elevation;
    if (elev !== null && Number.isFinite(elev)) {
      withElevation++;
    }
  }

  if (lineFeatures < Math.ceil(sampleCount * 0.7)) return false;
  if (/contour|hypsograph|topo|pamap|elev/i.test(fileName) && withElevation >= Math.ceil(lineFeatures * 0.5)) {
    return true;
  }
  // Even if filename is generic (`export.zip`), explicit contour attributes confirm it
  const firstProps = features[0]?.properties ?? {};
  const hasExplicitContourField = Object.keys(firstProps).some(k =>
    /^(?:contour|contourelev|contourelevation|contour_ft|elev_ft|contour_ty|contourtype)$/i.test(k),
  );
  return hasExplicitContourField && withElevation >= Math.ceil(lineFeatures * 0.7);
}

/**
 * Convert a WGS84 contour GeoJSON FeatureCollection directly into projected
 * `IsoPath[]`, `ContourLabel[]`, and `SurveyLine[]`.
 */
export function buildContourGenerationFromGeoJson(
  col: NormalizedGeoJsonCollection,
  fileName: string,
  projectEpsg: number,
  contourSettings?: Partial<ContourSettings>,
): Extract<UniversalGisIngestOutcome, { kind: 'contour-generation' }> {
  initProjections();
  const targetKey = projectionProj4Key(projectEpsg);
  const canProj = projectEpsg !== 4326 && Boolean(proj4.defs(targetKey));
  const projectXY = (lon: number, lat: number): [number, number] => {
    if (!canProj) return [lon, lat];
    const [x, y] = proj4('EPSG:4326', targetKey, [lon, lat]);
    return [x, y];
  };

  const majorInterval = contourSettings?.majorInterval ?? 10;
  const showLabels = contourSettings?.showLabels ?? true;
  const labelDensity = contourSettings?.labelDensity ?? 0.5;
  const cleanStem = fileName
    .replace(/\.(?:zip|shp|geojson|json|kml|kmz|gpx)$/i, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const layerName = `GIS-CONTOUR-${cleanStem || 'IMPORT'}`;

  const isoPaths: IsoPath[] = [];
  const lines: SurveyLine[] = [];
  let minElevation = Infinity;
  let maxElevation = -Infinity;
  let pointCount = 0;

  for (const feat of col.features ?? []) {
    const gType = feat.geometry?.type;
    if (gType !== 'LineString' && gType !== 'MultiLineString') continue;
    const props = feat.properties ?? {};
    const elevReading = readContourElevation(props);
    let elev = elevReading.elevation;
    // Fallback to 3D Z coordinate on first vertex if attribute table had no elevation column
    if (elev === null) {
      const rawCoords = feat.geometry.coordinates as any;
      const firstPt = gType === 'LineString' ? rawCoords?.[0] : rawCoords?.[0]?.[0];
      if (Array.isArray(firstPt) && typeof firstPt[2] === 'number' && Number.isFinite(firstPt[2])) {
        elev = firstPt[2];
      }
    }
    if (elev === null || !Number.isFinite(elev)) continue;

    if (elev < minElevation) minElevation = elev;
    if (elev > maxElevation) maxElevation = elev;

    const srcClass = readContourClass(props);
    const isMajor = srcClass
      ? srcClass === 'major'
      : majorInterval > 0 && (Math.abs(elev % majorInterval) < 1e-6 || Math.abs((elev % majorInterval) - majorInterval) < 1e-6);

    const rawPaths: number[][][] =
      gType === 'LineString'
        ? [feat.geometry.coordinates as number[][]]
        : (feat.geometry.coordinates as number[][][]);

    for (const rawPath of rawPaths) {
      const verts: Array<{ x: number; y: number }> = [];
      for (const c of rawPath) {
        if (!Array.isArray(c) || c.length < 2) continue;
        const [x, y] = projectXY(Number(c[0]), Number(c[1]));
        if (Number.isFinite(x) && Number.isFinite(y)) {
          verts.push({ x, y });
          pointCount++;
        }
      }
      if (verts.length < 2) continue;
      isoPaths.push({ elevation: elev, isMajor, vertices: verts });
      for (let i = 0; i < verts.length - 1; i++) {
        lines.push({
          from: '',
          to: '',
          fromPt: { x: verts[i].x, y: verts[i].y, z: elev },
          toPt: { x: verts[i + 1].x, y: verts[i + 1].y, z: elev },
          type: isMajor ? 'contour-major' : 'contour-minor',
          layer: layerName,
          lineType: 'DASHED',
          source: 'esri',
        });
      }
    }
  }

  const labels = showLabels
    ? generateContourLabelsFromIsoPaths(isoPaths, { labelDensity })
    : [];

  return {
    kind: 'contour-generation',
    fileName,
    layerName,
    isoPaths,
    labels,
    lines,
    minElevation: Number.isFinite(minElevation) ? minElevation : 0,
    maxElevation: Number.isFinite(maxElevation) ? maxElevation : 0,
    pointCount,
    summary: `Imported ${lines.length.toLocaleString()} contour segments (${isoPaths.length.toLocaleString()} polylines, elev ${
      Number.isFinite(minElevation) ? `${minElevation.toFixed(1)}–${maxElevation.toFixed(1)} ft` : 'n/a'
    }) from "${fileName}" onto layer ${layerName}.`,
  };
}

function rgbaPixelsToPngDataUrl(rgba: Uint8Array, width: number, height: number): string {
  if (typeof document === 'undefined') {
    return 'data:image/png;base64,';
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return 'data:image/png;base64,';
  const imgData = ctx.createImageData(width, height);
  imgData.data.set(rgba);
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Universal entry point: parse any uploaded geospatial `File` (or `{ name, arrayBuffer }`)
 * into a ready-to-render vector GeoJSON, `ContourGeneration` (+ `TinSurface`),
 * or georeferenced `RasterUnderlay`.
 */
export async function ingestUniversalGisFile(
  file: { name: string; arrayBuffer: () => Promise<ArrayBuffer>; text?: () => Promise<string> },
  options: {
    projectEpsg?: number | null;
    linearUnits?: string;
    contourSettings?: Partial<ContourSettings>;
    preferContoursWhenApplicable?: boolean;
  } = {},
): Promise<UniversalGisIngestOutcome> {
  const fileName = file.name || 'gis-import';
  const lower = fileName.toLowerCase();
  const epsg = options.projectEpsg ?? 3857;

  // ── 1. GeoTIFF / Cloud-Optimized GeoTIFF (.tif / .tiff) ────────────────────
  if (/\.tiff?$/i.test(lower)) {
    const buffer = await file.arrayBuffer();
    const parsedTiff = await parseGeoTiff(buffer);

    if (parsedTiff.kind === 'dem') {
      const interval = options.contourSettings?.contourInterval ?? 2;
      const major = options.contourSettings?.majorInterval ?? 10;
      const demRes = await buildContoursAndTinFromDemGeoTiff(
        parsedTiff,
        null,
        { name: fileName.replace(/\.tiff?$/i, '') },
        {
          contourInterval: interval,
          majorInterval: major,
          smoothing: options.contourSettings?.smoothing ?? 0.35,
          showLabels: options.contourSettings?.showLabels ?? true,
          labelDensity: options.contourSettings?.labelDensity ?? 0.5,
          projectEpsg: epsg,
          linearUnits: options.linearUnits,
          layerName: 'GEOTIFF-DEM-CONTOUR',
        },
      );
      return {
        kind: 'contour-generation',
        fileName,
        layerName: 'GEOTIFF-DEM-CONTOUR',
        isoPaths: demRes.isoPaths,
        labels: demRes.labels,
        lines: demRes.lines,
        tin: demRes.tin,
        minElevation: demRes.minElevation,
        maxElevation: demRes.maxElevation,
        pointCount: demRes.validSampleCount,
        summary: `Extracted ${demRes.lines.length.toLocaleString()} contour segments (${interval}ft) and TIN "${demRes.tin.name}" from DEM GeoTIFF "${fileName}" (${demRes.minElevation.toFixed(1)}–${demRes.maxElevation.toFixed(1)} ft).`,
      };
    }

    // Ortho RGB/RGBA GeoTIFF -> Georeferenced RasterUnderlay
    initProjections();
    const srcEpsg = parsedTiff.epsg ?? epsg;
    const srcBbox = parsedTiff.bbox ?? [0, 0, parsedTiff.width, parsedTiff.height];
    let projBbox: [number, number, number, number] = srcBbox;
    if (srcEpsg !== epsg && proj4.defs(projectionProj4Key(srcEpsg)) && proj4.defs(projectionProj4Key(epsg))) {
      const sw = proj4(projectionProj4Key(srcEpsg), projectionProj4Key(epsg), [srcBbox[0], srcBbox[1]]);
      const ne = proj4(projectionProj4Key(srcEpsg), projectionProj4Key(epsg), [srcBbox[2], srcBbox[3]]);
      projBbox = [
        Math.min(sw[0], ne[0]),
        Math.min(sw[1], ne[1]),
        Math.max(sw[0], ne[0]),
        Math.max(sw[1], ne[1]),
      ];
    }
    const dataUrl = rgbaPixelsToPngDataUrl(parsedTiff.rgba!, parsedTiff.width, parsedTiff.height);
    const center = {
      easting: (projBbox[0] + projBbox[2]) / 2,
      northing: (projBbox[1] + projBbox[3]) / 2,
    };
    const worldWidth = Math.max(1, projBbox[2] - projBbox[0]);
    const underlay = createRasterUnderlay(
      {
        name: fileName,
        kind: 'image',
        dataUrl,
        imageWidth: parsedTiff.width,
        imageHeight: parsedTiff.height,
      },
      center,
      worldWidth,
    );
    return {
      kind: 'geotiff-underlay',
      fileName,
      underlay,
      bboxProject: projBbox,
      summary: `Placed georeferenced ortho GeoTIFF "${fileName}" (${parsedTiff.width}×${parsedTiff.height} px) on the canvas.`,
    };
  }

  // ── 2. Vector Formats (.zip, .shp, .kml, .kmz, .gpx, .geojson, .json) ─────
  let collection: NormalizedGeoJsonCollection;

  if (lower.endsWith('.zip')) {
    const buf = await file.arrayBuffer();
    const layers = await parseZippedShapefileArchive(buf, fileName);
    collection = {
      type: 'FeatureCollection',
      features: layers.flatMap(l => l.features as NormalizedGeoJsonCollection['features']),
    };
  } else if (lower.endsWith('.shp')) {
    const buf = await file.arrayBuffer();
    const parsed = parseShpAndDbfBuffers(buf, null, undefined, fileName.replace(/\.shp$/i, ''));
    collection = {
      type: 'FeatureCollection',
      features: parsed.features as NormalizedGeoJsonCollection['features'],
    };
  } else if (lower.endsWith('.kmz')) {
    const buf = await file.arrayBuffer();
    collection = await parseKmzBuffer(buf);
  } else if (lower.endsWith('.kml')) {
    const txt = file.text ? await file.text() : new TextDecoder().decode(await file.arrayBuffer());
    collection = parseKmlText(txt);
  } else if (lower.endsWith('.gpx')) {
    const txt = file.text ? await file.text() : new TextDecoder().decode(await file.arrayBuffer());
    collection = parseGpxText(txt);
  } else {
    const txt = file.text ? await file.text() : new TextDecoder().decode(await file.arrayBuffer());
    const parsedJson = JSON.parse(txt);
    if (isEsriFeatureSetJson(parsedJson)) {
      collection = convertEsriJsonToGeoJson(parsedJson);
    } else if (parsedJson?.type === 'Feature') {
      collection = { type: 'FeatureCollection', features: [parsedJson] };
    } else if (parsedJson?.type === 'FeatureCollection' && Array.isArray(parsedJson.features)) {
      collection = parsedJson as NormalizedGeoJsonCollection;
    } else {
      throw new Error(`Unsupported JSON schema in "${fileName}" (expected GeoJSON or ArcGIS REST FeatureSet JSON).`);
    }
  }

  const isContourDataset = detectVectorContourCollection(collection, fileName);
  if (isContourDataset && options.preferContoursWhenApplicable !== false && options.projectEpsg) {
    const contourGen = buildContourGenerationFromGeoJson(
      collection,
      fileName,
      options.projectEpsg,
      options.contourSettings,
    );
    if (contourGen.lines.length > 0) {
      return contourGen;
    }
  }

  const totalVertices = countGeoJsonVertices(collection);
  const geoJsonText = JSON.stringify(collection);
  return {
    kind: 'geojson-vector',
    fileName: fileName.replace(/\.(?:zip|shp|kml|kmz|gpx|json)$/i, '.geojson'),
    geoJsonText,
    geoJson: collection,
    totalVertices,
    isContourDataset,
    summary: `Parsed ${collection.features.length.toLocaleString()} GIS feature(s) (${totalVertices.toLocaleString()} vertices) from "${fileName}".`,
  };
}
