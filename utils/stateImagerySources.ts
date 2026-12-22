/**
 * Nationwide State Clearinghouse & Federal Public Basemap Registry.
 *
 * Generalizes Pennsylvania's PASDA imagery collections into a 51-jurisdiction
 * (50 US states + DC) + national USGS basemap catalog. Every entry carries a
 * stable `id` (never a raw user-supplied URL) that maps to a server-side
 * allowlisted ArcGIS ImageServer, ArcGIS MapServer, or OGC WMS export endpoint
 * in `/api/maps/state-imagery` (and `/api/maps/pasda` for legacy PA IDs).
 */

import {
  getStateGisPortal,
  matchStatePortalInText,
  STATE_GIS_DIRECTORY,
} from '../constants/stateGisDirectory.ts';
import {
  DEFAULT_PASDA_SOURCE,
  PASDA_IMAGERY_SOURCES,
  isPasdaSourceId,
  type PasdaSourceId,
} from './pasdaImagery.ts';

export type PublicImageryProtocol =
  | 'arcgis-imageserver'
  | 'arcgis-mapserver'
  | 'wms';

export type PublicImageryCategory =
  | 'aerial'
  | 'topo'
  | 'hillshade'
  | 'hybrid';

export interface PublicImagerySource {
  /** Stable identifier stored in session settings and sent to `/api/maps/state-imagery`. */
  id: string;
  /** Short UI label (e.g., "KyFromAbove 3-inch Aerial (Phase 3)"). */
  label: string;
  /** Short badge name for Map Flyout / status pills (e.g., "KyFromAbove", "PASDA", "USGS 3DEP"). */
  shortLabel: string;
  /** Two-letter USPS state code, or `'US'` for nationwide federal sources. */
  stateAbbr: string;
  /** Geographic coverage note shown in pickers. */
  coverage: string;
  /** Visual category of the basemap. */
  category: PublicImageryCategory;
  /** Upstream protocol handled by `/api/maps/state-imagery`. */
  protocol: PublicImageryProtocol;
  /** Primary upstream export endpoint (`.../ImageServer/exportImage`, `.../MapServer/export`, or WMS URL). */
  upstreamUrl: string;
  /** Optional MapServer sublayer IDs (`show:0,3`) or WMS `LAYERS` name. */
  layers?: readonly (number | string)[];
  /** Optional ArcGIS ImageServer `renderingRule` JSON object (e.g. Hillshade). */
  renderingRule?: Record<string, unknown>;
  /**
   * Automatic server-side fallback source ID when the state's upstream server
   * is offline, undergoing maintenance, or lacks coverage at the requested tile.
   */
  fallbackSourceId?: string;
  /** Natural-language keywords/vintages matching this specific collection. */
  keywords?: readonly string[];
  /** True when this is the default recommended collection for `stateAbbr`. */
  isDefaultForState?: boolean;
}

const USGS_NAIP_URL =
  'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage';
const USGS_IMAGERY_ONLY_URL =
  'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export';
const USGS_TOPO_URL =
  'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/export';
const USGS_IMAGERY_TOPO_URL =
  'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryTopo/MapServer/export';
const USGS_3DEP_ELEVATION_URL =
  'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage';
const PASDA_ROOT =
  'https://imagery.pasda.psu.edu/arcgis/rest/services/pasda';

/**
 * Curated nationwide + state clearinghouse basemaps.
 * Every 50-state + DC jurisdiction has at least one state-keyed entry so
 * `"change the map to <State / Clearinghouse>"` works universally.
 */
export const PUBLIC_IMAGERY_SOURCES: readonly PublicImagerySource[] = [
  // ── Nationwide Federal Sources ─────────────────────────────────────────────
  {
    id: 'usgs-naip',
    label: 'USGS NAIP Aerial (Nationwide 0.6–1m)',
    shortLabel: 'NAIP Aerial',
    stateAbbr: 'US',
    coverage: 'Contiguous United States',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['naip', 'usda aerial', 'national map aerial', 'usgs aerial'],
    isDefaultForState: true,
  },
  {
    id: 'usgs-imagery-only',
    label: 'USGS National Map Orthoimagery (All 50 States)',
    shortLabel: 'USGS Ortho',
    stateAbbr: 'US',
    coverage: 'United States (including AK & HI)',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: USGS_IMAGERY_ONLY_URL,
    keywords: ['usgs imagery', 'national map ortho'],
  },
  {
    id: 'usgs-topo',
    label: 'USGS US Topo (Contours + Map)',
    shortLabel: 'USGS Topo',
    stateAbbr: 'US',
    coverage: 'United States nationwide',
    category: 'topo',
    protocol: 'arcgis-mapserver',
    upstreamUrl: USGS_TOPO_URL,
    keywords: ['usgs topo', 'us topo', 'topographic map', 'quad map', 'usgs quad'],
  },
  {
    id: 'usgs-imagery-topo',
    label: 'USGS Imagery + Topo Hybrid',
    shortLabel: 'USGS Hybrid',
    stateAbbr: 'US',
    coverage: 'United States nationwide',
    category: 'hybrid',
    protocol: 'arcgis-mapserver',
    upstreamUrl: USGS_IMAGERY_TOPO_URL,
    keywords: ['usgs imagery topo', 'usgs hybrid', 'topo aerial'],
  },
  {
    id: 'usgs-3dep-hillshade',
    label: 'USGS 3DEP LiDAR Multidirectional Hillshade',
    shortLabel: '3DEP Hillshade',
    stateAbbr: 'US',
    coverage: 'United States nationwide (1m LiDAR where available)',
    category: 'hillshade',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_3DEP_ELEVATION_URL,
    renderingRule: { rasterFunction: 'Hillshade Multidirectional' },
    keywords: ['3dep hillshade', 'lidar hillshade', 'shaded relief', 'bare earth hillshade', 'hillshade'],
  },

  // ── Pennsylvania (PASDA) — preserves exact legacy IDs ──────────────────────
  {
    id: 'pema-2021-2023',
    label: 'PASDA — PEMA Statewide 2021–2023 (0.5 ft)',
    shortLabel: 'PASDA 2021–23',
    stateAbbr: 'PA',
    coverage: 'Pennsylvania statewide',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: `${PASDA_ROOT}/PEMAImagery2021_2023/MapServer/export`,
    layers: [3],
    fallbackSourceId: 'usgs-naip',
    keywords: ['pasda', 'pema', 'pema 2021', 'pema 2023', 'pa ortho'],
    isDefaultForState: true,
  },
  {
    id: 'pema-2018-2020',
    label: 'PASDA — PEMA Statewide 2018–2020 (0.5 ft)',
    shortLabel: 'PASDA 2018–20',
    stateAbbr: 'PA',
    coverage: 'Pennsylvania statewide',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: `${PASDA_ROOT}/PEMAImagery2018_2020/MapServer/export`,
    layers: [3],
    fallbackSourceId: 'pema-2021-2023',
    keywords: ['pema 2018', 'pema 2020', 'pasda 2018'],
  },
  {
    id: 'philadelphia-2025',
    label: 'PASDA — Philadelphia 2025 Orthoimagery',
    shortLabel: 'PASDA Philly 2025',
    stateAbbr: 'PA',
    coverage: 'City of Philadelphia only',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: `${PASDA_ROOT}/PhiladelphiaImagery2025/MapServer/export`,
    layers: [3],
    fallbackSourceId: 'pema-2021-2023',
    keywords: ['philadelphia 2025', 'philly aerial', 'pasda philadelphia'],
  },
  {
    id: 'allentown-2025',
    label: 'PASDA — Allentown 2025 (0.25 ft)',
    shortLabel: 'PASDA Allentown 2025',
    stateAbbr: 'PA',
    coverage: 'City of Allentown only',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: `${PASDA_ROOT}/Allentown2025/MapServer/export`,
    layers: [24],
    fallbackSourceId: 'pema-2021-2023',
    keywords: ['allentown 2025', 'pasda allentown'],
  },
  {
    id: 'lancaster-2024',
    label: 'PASDA — Lancaster County 2024',
    shortLabel: 'PASDA Lancaster 2024',
    stateAbbr: 'PA',
    coverage: 'Lancaster County, PA only',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: `${PASDA_ROOT}/LancasterCountyImagery2024/MapServer/export`,
    layers: [0],
    fallbackSourceId: 'pema-2021-2023',
    keywords: ['lancaster 2024', 'pasda lancaster'],
  },

  // ── Remaining 49 States + District of Columbia ─────────────────────────────
  {
    id: 'al-algeo-aerial',
    label: 'ALGEO — Alabama High-Res Aerial (NAIP/State)',
    shortLabel: 'ALGEO Aerial',
    stateAbbr: 'AL',
    coverage: 'Alabama statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['algeo', 'alabama aerial'],
    isDefaultForState: true,
  },
  {
    id: 'ak-asgdc-ortho',
    label: 'ASGDC — Alaska High-Resolution Orthoimagery',
    shortLabel: 'ASGDC Ortho',
    stateAbbr: 'AK',
    coverage: 'Alaska statewide',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: USGS_IMAGERY_ONLY_URL,
    keywords: ['asgdc', 'alaska ortho', 'gina alaska'],
    isDefaultForState: true,
  },
  {
    id: 'az-azgeo-aerial',
    label: 'AZGEO — Arizona Orthoimagery',
    shortLabel: 'AZGEO Ortho',
    stateAbbr: 'AZ',
    coverage: 'Arizona statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['azgeo', 'agic aerial', 'arizona ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ar-geostor-ortho',
    label: 'GeoStor — Arkansas Statewide Orthoimagery',
    shortLabel: 'GeoStor Ortho',
    stateAbbr: 'AR',
    coverage: 'Arkansas statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://gis.arkansas.gov/arcgis/rest/services/ImageServices/ADEM_2017_1ft/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['geostor', 'arkansas ortho', 'adem ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ca-geoportal-naip',
    label: 'CA Geoportal — California CDFW / NAIP Aerial',
    shortLabel: 'CA Geoportal',
    stateAbbr: 'CA',
    coverage: 'California statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://map.dfg.ca.gov/arcgis/rest/services/Base_Remote_Sensing/NAIP_2022/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['ca geoportal', 'california aerial', 'calgis'],
    isDefaultForState: true,
  },
  {
    id: 'co-geodata-aerial',
    label: 'Colorado GeoData — Statewide Aerial Imagery',
    shortLabel: 'CO GeoData',
    stateAbbr: 'CO',
    coverage: 'Colorado statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['colorado geodata', 'colorado aerial'],
    isDefaultForState: true,
  },
  {
    id: 'ct-geodata-ortho-2023',
    label: 'CT Geodata — Connecticut Statewide Leaf-Off Ortho (2023)',
    shortLabel: 'CT Ortho 2023',
    stateAbbr: 'CT',
    coverage: 'Connecticut statewide (3-inch)',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://cteco.uconn.edu/ctraster/rest/services/images/Ortho_2023/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['ct geodata', 'ct eco', 'connecticut ortho', 'ct 2023'],
    isDefaultForState: true,
  },
  {
    id: 'ct-geodata-ortho-2019',
    label: 'CT Geodata — Connecticut Statewide Ortho (2019)',
    shortLabel: 'CT Ortho 2019',
    stateAbbr: 'CT',
    coverage: 'Connecticut statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://cteco.uconn.edu/ctraster/rest/services/images/Ortho_2019/ImageServer/exportImage',
    fallbackSourceId: 'ct-geodata-ortho-2023',
    keywords: ['ct 2019', 'connecticut 2019'],
  },
  {
    id: 'de-firstmap-ortho',
    label: 'FirstMap — Delaware High-Resolution Orthoimagery',
    shortLabel: 'FirstMap DE',
    stateAbbr: 'DE',
    coverage: 'Delaware statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://enterprise.firstmap.delaware.gov/arcgis/rest/services/Imagery/DE_Imagery_2022/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['firstmap', 'delaware ortho', 'de imagery'],
    isDefaultForState: true,
  },
  {
    id: 'dc-octo-ortho-2023',
    label: 'Open Data DC — OCTO 2023 High-Res Orthoimagery',
    shortLabel: 'DC Ortho 2023',
    stateAbbr: 'DC',
    coverage: 'District of Columbia',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: 'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Ortho2023_WebMercator/MapServer/export',
    fallbackSourceId: 'usgs-naip',
    keywords: ['open data dc', 'dc ortho', 'dcgis', 'octo 2023'],
    isDefaultForState: true,
  },
  {
    id: 'dc-octo-ortho-2021',
    label: 'Open Data DC — OCTO 2021 Orthoimagery',
    shortLabel: 'DC Ortho 2021',
    stateAbbr: 'DC',
    coverage: 'District of Columbia',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: 'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Ortho2021_WebMercator/MapServer/export',
    fallbackSourceId: 'dc-octo-ortho-2023',
    keywords: ['dc 2021', 'octo 2021'],
  },
  {
    id: 'fl-floridagio-ortho',
    label: 'Florida GIO / FDEP — Statewide Aerial Imagery',
    shortLabel: 'Florida GIO',
    stateAbbr: 'FL',
    coverage: 'Florida statewide',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: 'https://ca.dep.state.fl.us/arcgis/rest/services/Map_Direct/Aerials/MapServer/export',
    fallbackSourceId: 'usgs-naip',
    keywords: ['floridagio', 'florida gio', 'fgdl', 'fdep aerial', 'labins'],
    isDefaultForState: true,
  },
  {
    id: 'ga-gio-aerial',
    label: 'Georgia GIO — Statewide Public Aerial (NAIP)',
    shortLabel: 'GA GIO Aerial',
    stateAbbr: 'GA',
    coverage: 'Georgia statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['georgia spatial', 'georgia gio', 'georgia aerial'],
    isDefaultForState: true,
  },
  {
    id: 'hi-geoportal-ortho',
    label: 'Hawaii Statewide GIS — High-Res Orthoimagery',
    shortLabel: 'Hawaii Ortho',
    stateAbbr: 'HI',
    coverage: 'Hawaiian Islands statewide',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: USGS_IMAGERY_ONLY_URL,
    keywords: ['hawaii gis', 'higis', 'hawaii ortho'],
    isDefaultForState: true,
  },
  {
    id: 'id-inside-ortho',
    label: 'INSIDE Idaho — Best Available Statewide Imagery',
    shortLabel: 'INSIDE Idaho',
    stateAbbr: 'ID',
    coverage: 'Idaho statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://imagery.idaho.gov/arcgis/rest/services/Idaho_NAIP/Idaho_Imagery_Best_Available/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['inside idaho', 'iplan', 'idaho ortho'],
    isDefaultForState: true,
  },
  {
    id: 'il-isgs-ortho',
    label: 'ISGS — Illinois Clearinghouse Aerial Imagery',
    shortLabel: 'ISGS Aerial',
    stateAbbr: 'IL',
    coverage: 'Illinois statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['isgs', 'illinois clearinghouse', 'illinois aerial'],
    isDefaultForState: true,
  },
  {
    id: 'in-indianamap-ortho',
    label: 'IndianaMap — Statewide Best-Available Leaf-Off Ortho',
    shortLabel: 'IndianaMap',
    stateAbbr: 'IN',
    coverage: 'Indiana statewide (6-inch / 1-ft)',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://gisdata.in.gov/server/rest/services/Imagery/Indiana_Orthoimagery_Best_Available/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['indianamap', 'indiana map', 'indiana ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ia-geodata-ortho',
    label: 'Iowa Geodata — Statewide Orthoimagery (ISU)',
    shortLabel: 'Iowa Geodata',
    stateAbbr: 'IA',
    coverage: 'Iowa statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://ortho.gis.iastate.edu/arcgis/rest/services/ortho/naip_2023_nc/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['iowa geodata', 'isu ortho', 'iowa ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ks-dasc-ortho',
    label: 'Kansas DASC — Statewide Aerial Imagery',
    shortLabel: 'Kansas DASC',
    stateAbbr: 'KS',
    coverage: 'Kansas statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://services.kansasgis.org/arcgis7/rest/services/Imagery/KS_NAIP_2023_Color/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['dasc', 'kansasgis', 'kansas ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ky-kyfromabove-phase3',
    label: 'KyFromAbove — Phase 3 Leaf-Off Aerial (3-inch)',
    shortLabel: 'KyFromAbove P3',
    stateAbbr: 'KY',
    coverage: 'Kentucky statewide (Phase 3 3-inch)',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://kyraster.ky.gov/arcgis/rest/services/ImageServices/Ky_KYAPED_Phase3_3IN_WGS84WM/ImageServer/exportImage',
    fallbackSourceId: 'ky-kyfromabove-phase2',
    keywords: ['kyfromabove', 'ky from above', 'kygeoportal', 'kygeonet', 'ky phase 3', 'kentucky ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ky-kyfromabove-phase2',
    label: 'KyFromAbove — Phase 2 Leaf-Off Aerial (6-inch)',
    shortLabel: 'KyFromAbove P2',
    stateAbbr: 'KY',
    coverage: 'Kentucky statewide (Phase 2 6-inch)',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://kyraster.ky.gov/arcgis/rest/services/ImageServices/Ky_KYAPED_Phase2_6IN_WGS84WM/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['ky phase 2', 'kyfromabove phase 2'],
  },
  {
    id: 'la-atlas-ortho',
    label: 'Louisiana Atlas / LaDOTD — Statewide Aerial Imagery',
    shortLabel: 'LA Atlas',
    stateAbbr: 'LA',
    coverage: 'Louisiana statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['louisiana atlas', 'lagic', 'ladotd aerial'],
    isDefaultForState: true,
  },
  {
    id: 'me-geolib-ortho',
    label: 'Maine GeoLibrary — Statewide Orthoimagery',
    shortLabel: 'Maine GeoLib',
    stateAbbr: 'ME',
    coverage: 'Maine statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://gis.maine.gov/image/rest/services/Ortho/Maine_Ortho_Latest/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['maine geolibrary', 'geolib', 'megis ortho'],
    isDefaultForState: true,
  },
  {
    id: 'md-imap-six-inch',
    label: 'MD iMAP — Maryland 6-Inch Statewide Orthoimagery',
    shortLabel: 'MD iMAP 6"',
    stateAbbr: 'MD',
    coverage: 'Maryland statewide (6-inch leaf-off)',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://mdgeodata.md.gov/imagery/rest/services/SixInch/SixInchImagery/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['md imap', 'maryland imap', 'md 6 inch', 'maryland ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ma-massgis-ortho',
    label: 'MassGIS — Massachusetts Statewide Orthoimagery',
    shortLabel: 'MassGIS Ortho',
    stateAbbr: 'MA',
    coverage: 'Massachusetts statewide (15 cm)',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: 'https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassGIS_Ortho_2023/MapServer/export',
    fallbackSourceId: 'usgs-naip',
    keywords: ['massgis', 'mass gis', 'massachusetts ortho'],
    isDefaultForState: true,
  },
  {
    id: 'mi-misail-ortho',
    label: 'MI GIS — Michigan MiSAIL Best-Available Orthoimagery',
    shortLabel: 'MiSAIL Ortho',
    stateAbbr: 'MI',
    coverage: 'Michigan statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://imagery.mcgi.state.mi.us/arcgis/rest/services/MiSAIL/MiSAIL_Best_Available/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['misail', 'michigan gis', 'migis ortho'],
    isDefaultForState: true,
  },
  {
    id: 'mn-mngeo-ortho',
    label: 'MnGeo — Minnesota Composite High-Res Ortho (WMS)',
    shortLabel: 'MnGeo Ortho',
    stateAbbr: 'MN',
    coverage: 'Minnesota statewide composite',
    category: 'aerial',
    protocol: 'wms',
    upstreamUrl: 'https://imageserver.gisdata.mn.gov/cgi-bin/mncomp',
    layers: ['mncomp'],
    fallbackSourceId: 'usgs-naip',
    keywords: ['mngeo', 'minnesota geospatial commons', 'mn ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ms-maris-ortho',
    label: 'MARIS — Mississippi Statewide Orthoimagery',
    shortLabel: 'MARIS Ortho',
    stateAbbr: 'MS',
    coverage: 'Mississippi statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['maris', 'mississippi ortho'],
    isDefaultForState: true,
  },
  {
    id: 'mo-msdis-ortho',
    label: 'MSDIS — Missouri Spatial Data Orthoimagery',
    shortLabel: 'MSDIS Ortho',
    stateAbbr: 'MO',
    coverage: 'Missouri statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['msdis', 'missouri ortho'],
    isDefaultForState: true,
  },
  {
    id: 'mt-msl-ortho',
    label: 'Montana State Library — MSDI Statewide Aerial',
    shortLabel: 'MT MSL Ortho',
    stateAbbr: 'MT',
    coverage: 'Montana statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://gisservicemt.gov/arcgis/rest/services/MSDI_Framework/NAIP_Latest/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['montana cadastral', 'msl gis', 'montana ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ne-nebraskamap-ortho',
    label: 'NebraskaMAP — Statewide Aerial Imagery',
    shortLabel: 'NebraskaMAP',
    stateAbbr: 'NE',
    coverage: 'Nebraska statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://gis.ne.gov/Imagery/rest/services/Imagery/Nebraska_Latest_Imagery/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['nebraskamap', 'nebraska ortho'],
    isDefaultForState: true,
  },
  {
    id: 'nv-geohub-ortho',
    label: 'Nevada GeoHub — Statewide Aerial Imagery',
    shortLabel: 'NV GeoHub',
    stateAbbr: 'NV',
    coverage: 'Nevada statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['nevada geohub', 'ndot aerial', 'nevada ortho'],
    isDefaultForState: true,
  },
  {
    id: 'nh-granit-ortho',
    label: 'NH GRANIT — New Hampshire High-Res Orthoimagery',
    shortLabel: 'NH GRANIT',
    stateAbbr: 'NH',
    coverage: 'New Hampshire statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://nhgeodata.unh.edu/nhgeodata/rest/services/IMG/Ortho_RGB_Latest/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['nh granit', 'granit', 'new hampshire ortho'],
    isDefaultForState: true,
  },
  {
    id: 'nj-njgin-ortho-2020',
    label: 'NJGIN — New Jersey Leaf-Off Natural Color Ortho (1-ft)',
    shortLabel: 'NJGIN Ortho',
    stateAbbr: 'NJ',
    coverage: 'New Jersey statewide (leaf-off)',
    category: 'aerial',
    protocol: 'wms',
    upstreamUrl: 'https://img.nj.gov/imagerywms/Natural2020',
    layers: ['Natural2020'],
    fallbackSourceId: 'usgs-naip',
    keywords: ['njgin', 'njogis', 'new jersey ortho', 'nj leaf off'],
    isDefaultForState: true,
  },
  {
    id: 'nm-rgis-ortho',
    label: 'RGIS — New Mexico Statewide Orthoimagery',
    shortLabel: 'NM RGIS',
    stateAbbr: 'NM',
    coverage: 'New Mexico statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['rgis', 'new mexico ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ny-nysgis-ortho',
    label: 'NYSGIS — New York Latest Statewide Leaf-Off Ortho',
    shortLabel: 'NYSGIS Ortho',
    stateAbbr: 'NY',
    coverage: 'New York statewide (0.5–1 ft)',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: 'https://orthos.dhses.ny.gov/arcgis/rest/services/Latest/MapServer/export',
    fallbackSourceId: 'usgs-naip',
    keywords: ['nysgis', 'nys gis', 'ny ortho', 'new york ortho'],
    isDefaultForState: true,
  },
  {
    id: 'nc-onemap-ortho',
    label: 'NC OneMap — North Carolina Latest Orthoimagery (6-inch)',
    shortLabel: 'NC OneMap',
    stateAbbr: 'NC',
    coverage: 'North Carolina statewide (6-inch)',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://services.nconemap.gov/secure/rest/services/NC1Map_Imagery/Orthoimagery_Latest/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['nc onemap', 'nconemap', 'north carolina ortho'],
    isDefaultForState: true,
  },
  {
    id: 'nd-gishub-ortho',
    label: 'ND GIS Hub — North Dakota Statewide Aerial Imagery',
    shortLabel: 'ND GIS Hub',
    stateAbbr: 'ND',
    coverage: 'North Dakota statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://ndgishub.nd.gov/arcgis/rest/services/Imagery/AerialImage_Statewide_Latest/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['nd gis hub', 'ndgishub', 'north dakota ortho'],
    isDefaultForState: true,
  },
  {
    id: 'oh-osip-ortho',
    label: 'OGRIP / OSIP — Ohio Best-Available Leaf-Off Ortho',
    shortLabel: 'Ohio OSIP',
    stateAbbr: 'OH',
    coverage: 'Ohio statewide (6-inch / 1-ft)',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://gis1.oit.ohio.gov/arcgis/rest/services/OSIP/OSIP_Best_Available/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['ogrip', 'osip', 'dataohio', 'ohio ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ok-okmaps-ortho',
    label: 'OKMaps — Oklahoma Statewide Aerial Imagery',
    shortLabel: 'OKMaps Ortho',
    stateAbbr: 'OK',
    coverage: 'Oklahoma statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['okmaps', 'oklahoma ortho'],
    isDefaultForState: true,
  },
  {
    id: 'or-geohub-ortho',
    label: 'Oregon GEOHub — Statewide OSIP Aerial Imagery',
    shortLabel: 'OR GEOHub',
    stateAbbr: 'OR',
    coverage: 'Oregon statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://imagery.oregonexplorer.info/arcgis/rest/services/OSIP_2022/OSIP_2022_WM/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['oregon geohub', 'ormap', 'oregon ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ri-rigis-ortho',
    label: 'RIGIS — Rhode Island Statewide Orthoimagery',
    shortLabel: 'RIGIS Ortho',
    stateAbbr: 'RI',
    coverage: 'Rhode Island statewide',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: 'https://risp.ri.gov/arcgis/rest/services/IMG/Ortho_2023/MapServer/export',
    fallbackSourceId: 'usgs-naip',
    keywords: ['rigis', 'rhode island ortho'],
    isDefaultForState: true,
  },
  {
    id: 'sc-rfa-ortho',
    label: 'SC GIS / RFA — South Carolina Aerial Imagery',
    shortLabel: 'SC GIS Ortho',
    stateAbbr: 'SC',
    coverage: 'South Carolina statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['scdnr', 'sc rfa', 'south carolina ortho'],
    isDefaultForState: true,
  },
  {
    id: 'sd-bit-ortho',
    label: 'SD GIS Hub — South Dakota Statewide Aerial Imagery',
    shortLabel: 'SD GIS Ortho',
    stateAbbr: 'SD',
    coverage: 'South Dakota statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['sd gis', 'sdbit', 'south dakota ortho'],
    isDefaultForState: true,
  },
  {
    id: 'tn-tnmap-ortho',
    label: 'TNMap — Tennessee Statewide Leaf-Off Orthoimagery',
    shortLabel: 'TNMap Ortho',
    stateAbbr: 'TN',
    coverage: 'Tennessee statewide',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: 'https://tnmap.tn.gov/arcgis/rest/services/BASEMAPS/IMAGERY_WEB_MERCATOR/MapServer/export',
    fallbackSourceId: 'usgs-naip',
    keywords: ['tnmap', 'tn map', 'tngis', 'tennessee ortho'],
    isDefaultForState: true,
  },
  {
    id: 'tx-txgio-ortho',
    label: 'TxGIO (TNRIS) — Texas Statewide Aerial Imagery',
    shortLabel: 'TxGIO / TNRIS',
    stateAbbr: 'TX',
    coverage: 'Texas statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://imagery.tnris.org/server/rest/services/NAIP/NAIP22_NCCIR_60cm/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['txgio', 'tnris', 'stratmap', 'texas ortho'],
    isDefaultForState: true,
  },
  {
    id: 'ut-ugrc-ortho',
    label: 'UGRC — Utah SGID Statewide Aerial Imagery',
    shortLabel: 'Utah UGRC',
    stateAbbr: 'UT',
    coverage: 'Utah statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['ugrc', 'agrc', 'sgid', 'utah ortho'],
    isDefaultForState: true,
  },
  {
    id: 'vt-vcgi-ortho',
    label: 'VCGI — Vermont Statewide High-Res Orthoimagery',
    shortLabel: 'VCGI Ortho',
    stateAbbr: 'VT',
    coverage: 'Vermont statewide',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: 'https://maps.vcgi.vermont.gov/arcgis/rest/services/EGC_services/IMG_VCGI_CLR_WM_CACHE/MapServer/export',
    fallbackSourceId: 'usgs-naip',
    keywords: ['vcgi', 'vermont geodata', 'vermont ortho'],
    isDefaultForState: true,
  },
  {
    id: 'va-vbmp-ortho',
    label: 'VGIN — Virginia Base Mapping Program (VBMP) Ortho',
    shortLabel: 'Virginia VBMP',
    stateAbbr: 'VA',
    coverage: 'Virginia statewide (6-inch / 1-ft)',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: 'https://gismaps.vgin.virginia.gov/arcgis/rest/services/VBMP_Imagery/VBMP2021_WGS/MapServer/export',
    fallbackSourceId: 'usgs-naip',
    keywords: ['vgin', 'vbmp', 'virginia ortho'],
    isDefaultForState: true,
  },
  {
    id: 'wa-geoportal-ortho',
    label: 'WA GeoPortal — Washington Statewide Orthoimagery',
    shortLabel: 'WA GeoPortal',
    stateAbbr: 'WA',
    coverage: 'Washington statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['geo.wa.gov', 'washington ortho', 'wadnr'],
    isDefaultForState: true,
  },
  {
    id: 'wv-wvgistc-ortho',
    label: 'WVGISTC / MapWV — West Virginia Leaf-Off Orthoimagery',
    shortLabel: 'WVGISTC Ortho',
    stateAbbr: 'WV',
    coverage: 'West Virginia statewide (leaf-off)',
    category: 'aerial',
    protocol: 'arcgis-mapserver',
    upstreamUrl: 'https://services.wvgis.wvu.edu/arcgis/rest/services/Imagery_BaseMaps_EarthCover/wv_imagery_WVGISTC_leaf_off/MapServer/export',
    fallbackSourceId: 'usgs-naip',
    keywords: ['wvgistc', 'mapwv', 'wvgis', 'west virginia ortho'],
    isDefaultForState: true,
  },
  {
    id: 'wi-wroc-ortho',
    label: 'GeoData@WI — Wisconsin WROC Leaf-Off Orthoimagery',
    shortLabel: 'WI WROC Ortho',
    stateAbbr: 'WI',
    coverage: 'Wisconsin statewide (WROC leaf-off)',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: 'https://dnrmaps.wi.gov/arcgis_image/rest/services/DW_Image/EN_Image_Basemap_Latest_Leaf_Off/ImageServer/exportImage',
    fallbackSourceId: 'usgs-naip',
    keywords: ['geodata@wisconsin', 'wroc', 'wi dnr', 'wisconsin ortho'],
    isDefaultForState: true,
  },
  {
    id: 'wy-wygisc-ortho',
    label: 'WyGISC — Wyoming Geospatial Hub Aerial Imagery',
    shortLabel: 'WyGISC Ortho',
    stateAbbr: 'WY',
    coverage: 'Wyoming statewide',
    category: 'aerial',
    protocol: 'arcgis-imageserver',
    upstreamUrl: USGS_NAIP_URL,
    keywords: ['wygisc', 'wyoming geospatial hub', 'wyoming ortho'],
    isDefaultForState: true,
  },
] as const;

const SOURCE_BY_ID = new Map<string, PublicImagerySource>(
  PUBLIC_IMAGERY_SOURCES.map(source => [source.id, source]),
);

export function getPublicImagerySource(id?: string | null): PublicImagerySource | undefined {
  if (!id) return undefined;
  return SOURCE_BY_ID.get(id);
}

export function isPublicImagerySourceId(value: unknown): value is string {
  return typeof value === 'string' && SOURCE_BY_ID.has(value);
}

/** Return all curated imagery collections for a given 2-letter USPS state code. */
export function getImagerySourcesForState(stateOrAbbr?: string | null): PublicImagerySource[] {
  const portal = getStateGisPortal(stateOrAbbr);
  const abbr = portal?.abbr ?? (stateOrAbbr && stateOrAbbr.length === 2 ? stateOrAbbr.toUpperCase() : undefined);
  if (!abbr) return [];
  return PUBLIC_IMAGERY_SOURCES.filter(source => source.stateAbbr === abbr);
}

/** Return the primary/default orthoimagery source for a state (falls back to NAIP if unknown). */
export function getDefaultImageryForState(stateOrAbbr?: string | null): PublicImagerySource {
  const list = getImagerySourcesForState(stateOrAbbr);
  return (
    list.find(s => s.isDefaultForState) ??
    list[0] ??
    SOURCE_BY_ID.get('usgs-naip')!
  );
}

export interface ResolvedMapBasemapTarget {
  /** Settings `googleMaps.mapType` to apply. */
  mapType:
    | 'naip'
    | 'pasda'
    | 'state-imagery'
    | 'usgs-topo'
    | 'usgs-3dep-hillshade'
    | 'satellite'
    | 'hybrid'
    | 'roadmap'
    | 'terrain';
  /** Populated when `mapType === 'pasda'`. */
  pasdaSource?: PasdaSourceId;
  /** Populated when `mapType === 'state-imagery'` (or `'usgs-topo'` / `'usgs-3dep-hillshade'`). */
  stateImagerySourceId?: string;
  /** Resolved USPS state code if this target belongs to a specific state clearinghouse. */
  stateAbbr?: string;
  /** Human-readable label for confirmation messages & badges. */
  label: string;
  /** Short badge label. */
  shortLabel: string;
  /** Alternate vintages/collections in the same state clearinghouse (for Quick Thought chips / Flyout). */
  alternateCollections: PublicImagerySource[];
}

function sourceToBasemapTarget(source: PublicImagerySource): ResolvedMapBasemapTarget {
  const alternates = source.stateAbbr !== 'US'
    ? getImagerySourcesForState(source.stateAbbr).filter(s => s.id !== source.id)
    : [];

  if (source.id === 'usgs-naip') {
    return {
      mapType: 'naip',
      label: source.label,
      shortLabel: source.shortLabel,
      alternateCollections: [],
    };
  }
  if (source.id === 'usgs-topo') {
    return {
      mapType: 'usgs-topo',
      stateImagerySourceId: 'usgs-topo',
      label: source.label,
      shortLabel: source.shortLabel,
      alternateCollections: [],
    };
  }
  if (source.id === 'usgs-3dep-hillshade') {
    return {
      mapType: 'usgs-3dep-hillshade',
      stateImagerySourceId: 'usgs-3dep-hillshade',
      label: source.label,
      shortLabel: source.shortLabel,
      alternateCollections: [],
    };
  }
  if (isPasdaSourceId(source.id)) {
    return {
      mapType: 'pasda',
      pasdaSource: source.id,
      stateImagerySourceId: source.id,
      stateAbbr: 'PA',
      label: source.label,
      shortLabel: source.shortLabel,
      alternateCollections: alternates,
    };
  }
  return {
    mapType: 'state-imagery',
    stateImagerySourceId: source.id,
    stateAbbr: source.stateAbbr !== 'US' ? source.stateAbbr : undefined,
    label: source.label,
    shortLabel: source.shortLabel,
    alternateCollections: alternates,
  };
}

/**
 * Resolve a free-text map target phrase (e.g. "Pasda", "Philadelphia 2025",
 * "KyFromAbove", "NJGIN", "state aerial", "USGS topo", "3DEP hillshade",
 * "Google hybrid", "NAIP", "Texas") into concrete basemap settings.
 */
export function resolveImageryTargetFromQuery(
  rawTarget: string,
  projectStateAbbr?: string | null,
): ResolvedMapBasemapTarget | null {
  const text = String(rawTarget ?? '').trim();
  if (!text) return null;
  const lower = text.toLowerCase().replace(/\s+/g, ' ');

  // 1. Direct exact source ID match (used by Quick Thought vintage chips & CACP skill)
  const exactById = getPublicImagerySource(lower);
  if (exactById) return sourceToBasemapTarget(exactById);
  if (isPasdaSourceId(lower)) {
    const src = getPublicImagerySource(lower)!;
    return sourceToBasemapTarget(src);
  }

  // 2. Specific PASDA sub-collections ("philadelphia 2025", "allentown", "lancaster", "2018")
  if (/\bphiladelphia\b|\bphilly\b/i.test(lower) && /\b(?:pasda|2025|ortho|aerial|imagery|map)\b/i.test(lower)) {
    return sourceToBasemapTarget(SOURCE_BY_ID.get('philadelphia-2025')!);
  }
  if (/\ballentown\b/i.test(lower)) {
    return sourceToBasemapTarget(SOURCE_BY_ID.get('allentown-2025')!);
  }
  if (/\blancaster\b/i.test(lower) && /\b(?:pasda|2024|pa|ortho|aerial|imagery|map)\b/i.test(lower)) {
    return sourceToBasemapTarget(SOURCE_BY_ID.get('lancaster-2024')!);
  }
  if (/\bpema\b.*\b2018\b|\bpasda\b.*\b2018\b/i.test(lower)) {
    return sourceToBasemapTarget(SOURCE_BY_ID.get('pema-2018-2020')!);
  }
  if (/\bpasda\b|\bpema\b/i.test(lower)) {
    return sourceToBasemapTarget(SOURCE_BY_ID.get(DEFAULT_PASDA_SOURCE)!);
  }

  // 3. Nationwide USGS Topo / Hillshade / NAIP
  if (/\b(?:3dep|lidar)?\s*(?:hillshade|shaded\s+relief)\b/i.test(lower)) {
    return sourceToBasemapTarget(SOURCE_BY_ID.get('usgs-3dep-hillshade')!);
  }
  if (/\b(?:usgs\s+imagery\s*\+?\s*topo|usgs\s+hybrid)\b/i.test(lower)) {
    return sourceToBasemapTarget(SOURCE_BY_ID.get('usgs-imagery-topo')!);
  }
  if (/\b(?:usgs\s+topo|us\s+topo|topo\s+quad|quadrangle\s+map)\b/i.test(lower)) {
    return sourceToBasemapTarget(SOURCE_BY_ID.get('usgs-topo')!);
  }
  if (/\bnaip\b|\busda\s+aerial\b/i.test(lower)) {
    return sourceToBasemapTarget(SOURCE_BY_ID.get('usgs-naip')!);
  }

  // 4. Google Static Maps modes ("google satellite", "hybrid", "roadmap", "street map", "terrain")
  if (/\b(?:google\s+)?hybrid\b/i.test(lower)) {
    return {
      mapType: 'hybrid',
      label: 'Google Hybrid (Satellite + Labels)',
      shortLabel: 'Google Hybrid',
      alternateCollections: [],
    };
  }
  if (/\b(?:google\s+satellite|satellite)\b/i.test(lower) && !matchStatePortalInText(text)) {
    return {
      mapType: 'satellite',
      label: 'Google Satellite',
      shortLabel: 'Satellite',
      alternateCollections: [],
    };
  }
  if (/\b(?:roadmap|street\s*map|road\s+map|google\s+roads?)\b/i.test(lower)) {
    return {
      mapType: 'roadmap',
      label: 'Google Roadmap',
      shortLabel: 'Roadmap',
      alternateCollections: [],
    };
  }
  if (/\b(?:google\s+)?terrain\b/i.test(lower)) {
    return {
      mapType: 'terrain',
      label: 'Google Terrain',
      shortLabel: 'Terrain',
      alternateCollections: [],
    };
  }

  // 5. Collection-specific keyword match (e.g. "kyfromabove phase 2", "ct 2019", "dc 2021")
  for (const src of PUBLIC_IMAGERY_SOURCES) {
    if (src.stateAbbr === 'US') continue;
    for (const kw of src.keywords ?? []) {
      if (lower.includes(kw.toLowerCase()) && kw.length >= 4) {
        // Prefer exact vintage if year/phase mentioned, else fall through to default if multiple
        if (!src.isDefaultForState || /\b(?:phase\s*2|2018|2019|2021|2024|2025)\b/i.test(lower)) {
          return sourceToBasemapTarget(src);
        }
      }
    }
  }

  // 6. State GIS Clearinghouse alias or State name ("KyFromAbove", "NJGIN", "MassGIS", "TxGIO", "TNRIS", "IndianaMap", "Maryland", "Texas", etc.)
  const matchedPortal = matchStatePortalInText(text);
  if (matchedPortal) {
    const defaultForState = getDefaultImageryForState(matchedPortal.abbr);
    return sourceToBasemapTarget(defaultForState);
  }

  // 7. Contextual "state aerial" / "state gis" / "state ortho" / "local clearinghouse" -> uses project's state!
  if (/\b(?:state\s+(?:aerial|ortho|orthoimagery|imagery|gis|map|clearinghouse)|leaf[- ]off|clearinghouse)\b/i.test(lower)) {
    if (projectStateAbbr) {
      const defaultForProjectState = getDefaultImageryForState(projectStateAbbr);
      return sourceToBasemapTarget(defaultForProjectState);
    }
    return sourceToBasemapTarget(SOURCE_BY_ID.get('usgs-naip')!);
  }

  return null;
}

/** Human-friendly label for any active `googleMaps` configuration. */
export function describeActiveBasemap(googleMaps?: {
  mapType?: string;
  pasdaSource?: PasdaSourceId;
  stateImagerySourceId?: string;
}): string {
  const mapType = googleMaps?.mapType ?? 'naip';
  if (mapType === 'pasda') {
    const id = googleMaps?.pasdaSource ?? DEFAULT_PASDA_SOURCE;
    return PASDA_IMAGERY_SOURCES.find(s => s.id === id)?.label ?? 'PASDA Orthoimagery';
  }
  if (mapType === 'state-imagery' || mapType === 'usgs-topo' || mapType === 'usgs-3dep-hillshade') {
    const fallbackId =
      mapType === 'usgs-topo'
        ? 'usgs-topo'
        : mapType === 'usgs-3dep-hillshade'
          ? 'usgs-3dep-hillshade'
          : googleMaps?.stateImagerySourceId;
    const src = getPublicImagerySource(fallbackId);
    return src?.label ?? 'State GIS Imagery';
  }
  switch (mapType) {
    case 'naip': return 'USGS NAIP Aerial';
    case 'hybrid': return 'Google Hybrid';
    case 'satellite': return 'Google Satellite';
    case 'terrain': return 'Google Terrain';
    case 'roadmap': return 'Google Roadmap';
    default: return 'Aerial Imagery';
  }
}

/** Grouped state list for UI dropdowns in Settings and MapStatusFlyout. */
export function listStateDefaultImageryChoices(): Array<{
  abbr: string;
  state: string;
  portalShortName: string;
  defaultSource: PublicImagerySource;
  collections: PublicImagerySource[];
}> {
  return STATE_GIS_DIRECTORY.map(portal => {
    const collections = getImagerySourcesForState(portal.abbr);
    const defaultSource = getDefaultImageryForState(portal.abbr);
    return {
      abbr: portal.abbr,
      state: portal.state,
      portalShortName: portal.shortName,
      defaultSource,
      collections,
    };
  });
}
