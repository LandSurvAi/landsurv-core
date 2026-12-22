/**
 * Public Land Survey System (PLSS) & Geographic Coordinate Database (GCDB)
 * Cadastral Service.
 *
 * In the 30 PLSS states (Midwest, West, Alaska, Florida, Alabama, Mississippi,
 * Louisiana, Ohio, Indiana, Illinois, Michigan, Wisconsin), survey-grade section,
 * township, aliquot/quarter-section, and monumented GCDB corner layers live
 * separately from county tax-assessor polygons. Texas additionally uses Original
 * Texas Land Survey Abstracts via TxGIO.
 */

import type { GisFeature, SurveyLine, SurveyPoint } from '../types.ts';
import { getStateGisPortal } from '../constants/stateGisDirectory.ts';
import { makePointConverter, queryEsriFeatures } from './esriRestClient.ts';

export type PlssSubLayerKind =
  | 'township'
  | 'section'
  | 'intersected'
  | 'corners';

export interface PlssLayerSource {
  id: string;
  label: string;
  url: string;
  subKind: PlssSubLayerKind;
  cadLayer: string;
  geometryKind: 'polygon' | 'point';
  state?: string;
  attribution: string;
}

const BLM_CADNSDI_ROOT =
  'https://gis.blm.gov/arcgis/rest/services/Cadastral/BLM_Natl_PLSS_CadNSDI/MapServer';

/** Nationwide BLM CadNSDI PLSS baseline layers (covers all 30 PLSS states). */
export const BLM_NATIONAL_PLSS_SOURCES: readonly PlssLayerSource[] = [
  {
    id: 'blm-plss-township',
    label: 'BLM CadNSDI PLSS Townships',
    url: `${BLM_CADNSDI_ROOT}/1`,
    subKind: 'township',
    cadLayer: 'C-PLSS-TWSP',
    geometryKind: 'polygon',
    attribution: 'U.S. Bureau of Land Management — CadNSDI',
  },
  {
    id: 'blm-plss-section',
    label: 'BLM CadNSDI PLSS First Division (Sections)',
    url: `${BLM_CADNSDI_ROOT}/2`,
    subKind: 'section',
    cadLayer: 'C-PLSS-SECT',
    geometryKind: 'polygon',
    attribution: 'U.S. Bureau of Land Management — CadNSDI',
  },
  {
    id: 'blm-plss-intersected',
    label: 'BLM CadNSDI PLSS Second Division (Aliquot / Quarter-Sections)',
    url: `${BLM_CADNSDI_ROOT}/3`,
    subKind: 'intersected',
    cadLayer: 'C-PLSS-ALIQ',
    geometryKind: 'polygon',
    attribution: 'U.S. Bureau of Land Management — CadNSDI',
  },
] as const;

/** State-published survey-grade GCDB / PLSS monument & section services. */
export const STATE_PLSS_GCDB_SOURCES: readonly PlssLayerSource[] = [
  {
    id: 'ut-ugrc-plss-sections',
    label: 'Utah UGRC PLSS Sections (GCDB)',
    url: 'https://services1.arcgis.com/99lidPhWCzftIe9K/arcgis/rest/services/UtahPLSSGCDBPoints/FeatureServer/0',
    subKind: 'corners',
    cadLayer: 'V-NODE-PLSS',
    geometryKind: 'point',
    state: 'UT',
    attribution: 'Utah Geospatial Resource Center (UGRC)',
  },
  {
    id: 'mt-msl-gcdb-corners',
    label: 'Montana MSDI Cadastral PLSS Corners (GCDB)',
    url: 'https://gisservicemt.gov/arcgis/rest/services/MSDI_Framework/CadastralPLSS/MapServer/0',
    subKind: 'corners',
    cadLayer: 'V-NODE-PLSS',
    geometryKind: 'point',
    state: 'MT',
    attribution: 'Montana State Library (MSL)',
  },
  {
    id: 'mt-msl-plss-sections',
    label: 'Montana MSDI PLSS Sections',
    url: 'https://gisservicemt.gov/arcgis/rest/services/MSDI_Framework/CadastralPLSS/MapServer/2',
    subKind: 'section',
    cadLayer: 'C-PLSS-SECT',
    geometryKind: 'polygon',
    state: 'MT',
    attribution: 'Montana State Library (MSL)',
  },
  {
    id: 'ar-geostor-plss-sections',
    label: 'Arkansas GeoStor PLSS Sections',
    url: 'https://gis.arkansas.gov/arcgis/rest/services/FEATURESERVICES/Planning_Cadastre/FeatureServer/1',
    subKind: 'section',
    cadLayer: 'C-PLSS-SECT',
    geometryKind: 'polygon',
    state: 'AR',
    attribution: 'Arkansas GIS Office (GeoStor)',
  },
  {
    id: 'in-indianamap-plss-corners',
    label: 'IndianaMap County Surveyor PLSS Section Corners',
    url: 'https://gisdata.in.gov/server/rest/services/Hosted/PLSS_Corners_Indiana/FeatureServer/0',
    subKind: 'corners',
    cadLayer: 'V-NODE-PLSS',
    geometryKind: 'point',
    state: 'IN',
    attribution: 'IndianaMap / County Surveyors',
  },
  {
    id: 'wi-sco-plss-corners',
    label: 'Wisconsin SCO Romportl PLSS Corners',
    url: 'https://dnrmaps.wi.gov/arcgis/rest/services/DW_Map_Dynamic/EN_Basic_Basemap_WTM_Ext_Dynamic_L16/MapServer/5',
    subKind: 'section',
    cadLayer: 'C-PLSS-SECT',
    geometryKind: 'polygon',
    state: 'WI',
    attribution: 'Wisconsin State Cartographer’s Office / WI DNR',
  },
  {
    id: 'or-geohub-plss-sections',
    label: 'Oregon GEOHub PLSS Sections',
    url: 'https://navigator.state.or.us/arcgis/rest/services/Framework/Cadastre_PLSS/MapServer/1',
    subKind: 'section',
    cadLayer: 'C-PLSS-SECT',
    geometryKind: 'polygon',
    state: 'OR',
    attribution: 'Oregon Spatial Data Library (GEOHub)',
  },
  {
    id: 'tx-txgio-abstracts',
    label: 'Texas TxGIO Original Land Survey Abstracts',
    url: 'https://feature.tnris.org/arcgis/rest/services/Parcels/stratmap_land_parcels_48/MapServer/1',
    subKind: 'section',
    cadLayer: 'C-PLSS-ABST',
    geometryKind: 'polygon',
    state: 'TX',
    attribution: 'Texas Geographic Information Office (TxGIO) / GLO',
  },
] as const;

export function isPlssApplicableState(stateOrAbbr?: string | null): boolean {
  const portal = getStateGisPortal(stateOrAbbr);
  if (!portal) return false;
  return portal.isPlssState || portal.abbr === 'TX';
}

export function getPlssSourcesForState(
  stateOrAbbr?: string | null,
  subKind?: PlssSubLayerKind,
): PlssLayerSource[] {
  const portal = getStateGisPortal(stateOrAbbr);
  const abbr = portal?.abbr;
  const stateSpecific = abbr
    ? STATE_PLSS_GCDB_SOURCES.filter(s => s.state === abbr)
    : [];
  const national = portal?.isPlssState === false && abbr !== undefined
    ? []
    : [...BLM_NATIONAL_PLSS_SOURCES];
  const combined = [...stateSpecific, ...national];
  return subKind ? combined.filter(s => s.subKind === subKind) : combined;
}

export interface PlssFetchResult {
  source: PlssLayerSource;
  lines: SurveyLine[];
  points: SurveyPoint[];
  features: GisFeature[];
  labels: string[];
  featureCount: number;
}

function readPlssLabel(attrs: Record<string, unknown>): string | null {
  const keys = [
    'FRSTDIVLAB', 'TWNSHPLAB', 'SECDIVLAB', 'PLSSID', 'FRSTDIVID',
    'POINTLAB', 'POINTID', 'CORNER_ID', 'ABSTRACT_N', 'ANUM', 'LABEL', 'NAME',
  ];
  for (const key of keys) {
    const found = Object.entries(attrs).find(([k]) => k.toUpperCase() === key);
    if (found && found[1] != null && String(found[1]).trim()) {
      return String(found[1]).trim();
    }
  }
  return null;
}

/**
 * Query a PLSS / GCDB layer inside `bboxWgs84` and convert returned polygons
 * into `SurveyLine` segments and GCDB corner points into `SurveyPoint` monuments.
 */
export async function fetchPlssLayerForBbox(
  source: PlssLayerSource,
  bboxWgs84: [number, number, number, number],
  projectEpsg: number,
): Promise<PlssFetchResult> {
  const res = await queryEsriFeatures({
    url: source.url,
    bboxWgs84,
    maxPages: 4,
  });

  const convert =
    res.outWkid === projectEpsg
      ? ((xy: [number, number]) => xy)
      : await makePointConverter(res.outWkid, projectEpsg);

  if (!convert) {
    throw new Error(`Cannot project PLSS geometry from EPSG:${res.outWkid} to EPSG:${projectEpsg}.`);
  }

  const lines: SurveyLine[] = [];
  const points: SurveyPoint[] = [];
  const features: GisFeature[] = [];
  const labels: string[] = [];

  res.features.forEach((feat, fIdx) => {
    const attrs = (feat.attributes ?? {}) as Record<string, unknown>;
    const label = readPlssLabel(attrs);
    if (label && !labels.includes(label)) labels.push(label);

    if (feat.geometry?.rings) {
      const lineIds: string[] = [];
      feat.geometry.rings.forEach((ring, rIdx) => {
        const projected = ring
          .map(coord => convert([coord[0], coord[1]]))
          .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
        if (projected.length < 2) return;
        const polyId = `${source.cadLayer}-${fIdx}-${rIdx}`;
        for (let i = 0; i < projected.length - 1; i++) {
          const [x1, y1] = projected[i];
          const [x2, y2] = projected[i + 1];
          if (x1 === x2 && y1 === y2) continue;
          const id = `${polyId}-${i}`;
          lineIds.push(id);
          lines.push({
            id,
            from: '',
            to: '',
            fromPt: { x: x1, y: y1, z: 0 },
            toPt: { x: x2, y: y2, z: 0 },
            layer: source.cadLayer,
            lineType: source.subKind === 'township' ? 'PHANTOM' : 'CENTER',
            polylineId: polyId,
          });
        }
      });
      features.push({
        id: `${source.cadLayer}-${fIdx}`,
        type: 'Polygon',
        properties: label ? { ...attrs, name: label } : attrs,
        geometry: { type: 'Polygon', coordinates: feat.geometry.rings },
        displayLineIds: lineIds,
      });
    } else if (typeof feat.geometry?.x === 'number' && typeof feat.geometry?.y === 'number') {
      const [easting, northing] = convert([feat.geometry.x, feat.geometry.y]);
      if (Number.isFinite(easting) && Number.isFinite(northing)) {
        const ptNum = `GCDB-${fIdx + 1}`;
        points.push({
          pointNumber: ptNum,
          easting,
          northing,
          elevation: 0,
          description: label ? `PLSS Corner ${label}` : 'GCDB PLSS Corner',
        });
        features.push({
          id: `${source.cadLayer}-pt-${fIdx}`,
          type: 'Point',
          properties: label ? { ...attrs, name: label } : attrs,
          geometry: { type: 'Point', coordinates: [feat.geometry.x, feat.geometry.y] },
          displayPointIds: [ptNum],
        });
      }
    }
  });

  return {
    source,
    lines,
    points,
    features,
    labels: labels.slice(0, 50),
    featureCount: res.features.length,
  };
}
