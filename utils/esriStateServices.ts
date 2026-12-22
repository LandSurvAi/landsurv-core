/**
 * Registry of publicly-available ESRI REST vector contour services AND LiDAR
 * DEM `ImageServer` elevation sources across all 50 US states + DC.
 *
 * Strategy (Hybrid Nationwide Contours):
 *   1. States/cities that publish authoritative 1–2 ft vector contour REST
 *      layers (e.g. PA PAMAP, DC OCTO, MA MassGIS, MD iMAP, DE FirstMap, CT,
 *      NJ, RI, VT) expose them directly in `layers`.
 *   2. Every state ALSO resolves one or more LiDAR DEM `ImageServer` rasters
 *      (`demLayers` + nationwide `USGS_3DEP_ELEVATION_IMAGESERVER`) so high-res
 *      1 ft / 2 ft contours and TINs can be extracted anywhere in the US even
 *      when a state clearinghouse only publishes bare-earth DEM rasters.
 */

import { getStateGisPortal } from '../constants/stateGisDirectory.ts';

export interface EsriContourLayer {
  /** Human-readable display name shown in the UI */
  name: string;
  /** Full ArcGIS REST layer URL (e.g. …/MapServer/0 or …/FeatureServer/0) */
  url: string;
  /** Contour interval in feet (if known) */
  intervalFt?: number;
  /** Data source / licensing attribution */
  attribution: string;
  /** Optional caveats e.g. coverage notes */
  notes?: string;
}

export interface EsriDemLayer {
  /** Human-readable display name (e.g. "KyFromAbove 2ft Bare-Earth LiDAR DEM") */
  name: string;
  /** ArcGIS ImageServer root URL (no trailing `/exportImage`) */
  url: string;
  /** Nominal horizontal resolution in feet or meters */
  resolutionLabel: string;
  /** Vertical units reported by raw elevation pixels ('feet' | 'meters') */
  verticalUnits: 'feet' | 'meters';
  /** Attribution string */
  attribution: string;
  notes?: string;
}

/**
 * A breakline feature layer a clearinghouse publishes next to its contours.
 * Breaklines are the road edges, bridge decks, hydro edges and terrain breaks
 * the publisher used to hydro-flatten and enhance the contour/dem product, so
 * they are the natural hard edges for a TIN built from those contours.
 */
export interface EsriBreaklineLayer {
  /** Human-readable display name (e.g. "PA State Plane North Breaklines") */
  name: string;
  /** Full ArcGIS REST layer URL (…/MapServer/N or …/FeatureServer/N) */
  url: string;
  /** Data source / licensing attribution */
  attribution: string;
  notes?: string;
}

/**
 * Breaklines that ship with a clearinghouse's vector contours. When a contour
 * fetch uses a service on one of `contourServiceHosts`, the breakline layers
 * are pulled by default onto their own CAD layer (`layerName`), never mixed in
 * with the contour layers.
 */
export interface EsriBreaklineSource {
  /** Clearinghouse / dataset name used in the fetch explanation */
  name: string;
  /** Hosts of contour services that should also pull these breaklines */
  contourServiceHosts: string[];
  /** Dedicated CAD layer for the imported breaklines */
  layerName: string;
  /** Attribution string */
  attribution: string;
  notes?: string;
  layers: EsriBreaklineLayer[];
}

export interface EsriStateEntry {
  /** Full state name */
  state: string;
  /** Two-letter postal abbreviation */
  abbr: string;
  /**
   * Confirmed, live ESRI REST vector contour layers for this state.
   */
  layers: EsriContourLayer[];
  /**
   * State-specific bare-earth LiDAR DEM ImageServers (tried ahead of national
   * USGS 3DEP 1m/10m `3DEPElevation` ImageServer).
   */
  demLayers?: EsriDemLayer[];
  /**
   * Breakline dataset published alongside this state's contour mosaics. It is
   * fetched automatically whenever a contour source on one of its
   * `contourServiceHosts` is used, and lands on its own CAD layer.
   */
  breaklineSource?: EsriBreaklineSource;
  /** Link to the state GIS portal so users can manually browse services */
  portalUrl?: string;
  /** Short clearinghouse acronym (e.g. "PASDA", "KyFromAbove", "MassGIS") */
  portalShortName?: string;
}

/**
 * Nationwide USGS 3D Elevation Program (3DEP) dynamic bare-earth DEM ImageServer.
 * Seamlessly blends 1-meter LiDAR DEMs (where available across the US) with
 * 1/3 arc-second (~10m) and Alaska 5m IfSAR elevation data. Reports meters (NAVD88).
 */
export const USGS_3DEP_ELEVATION_IMAGESERVER: EsriDemLayer = {
  name: 'USGS 3DEP Dynamic LiDAR DEM (1m / Best Available)',
  url: 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer',
  resolutionLabel: '1m LiDAR (3.28 ft) where available',
  verticalUnits: 'meters',
  attribution: 'USGS The National Map — 3D Elevation Program (public domain)',
  notes: 'Generates arbitrary-interval contours (0.5 ft, 1 ft, 2 ft, 5 ft) and TINs directly from USGS 3DEP bare-earth LiDAR.',
};

const RAW_ESRI_STATE_SERVICES: EsriStateEntry[] = [
  {
    state: 'Alabama', abbr: 'AL',
    portalUrl: 'https://data-algeohub.opendata.arcgis.com/',
    layers: [],
  },
  {
    state: 'Alaska', abbr: 'AK',
    portalUrl: 'https://asgdc.alaska.gov/',
    layers: [],
  },
  {
    state: 'Arizona', abbr: 'AZ',
    portalUrl: 'https://azgeo-open-data-agic.hub.arcgis.com/',
    layers: [],
  },
  {
    state: 'Arkansas', abbr: 'AR',
    portalUrl: 'https://gis.arkansas.gov/',
    layers: [],
    demLayers: [
      {
        name: 'Arkansas GeoStor Statewide DEM (1m LiDAR)',
        url: 'https://gis.arkansas.gov/arcgis/rest/services/ImageServices/DEM_1M_2018/ImageServer',
        resolutionLabel: '1m (~3.3 ft)',
        verticalUnits: 'meters',
        attribution: 'Arkansas GIS Office (GeoStor)',
      },
    ],
  },
  {
    state: 'California', abbr: 'CA',
    portalUrl: 'https://gis.data.ca.gov/',
    layers: [],
  },
  {
    state: 'Colorado', abbr: 'CO',
    portalUrl: 'https://data.colorado.gov/',
    layers: [],
  },
  {
    state: 'Connecticut', abbr: 'CT',
    portalUrl: 'https://geodata.ct.gov/',
    layers: [
      {
        name: 'CT ECO Statewide 2ft LiDAR Contours',
        url: 'https://cteco.uconn.edu/ctmaps/rest/services/Elevation/Contours_2016/MapServer/0',
        intervalFt: 2,
        attribution: 'CT Geodata Portal / UConn CLEAR (CT ECO)',
        notes: 'Statewide 2016 LiDAR-derived 2-foot contours.',
      },
    ],
    demLayers: [
      {
        name: 'CT ECO Statewide Bare-Earth DEM (2016 LiDAR)',
        url: 'https://cteco.uconn.edu/ctraster/rest/services/elevation/DEM_2016/ImageServer',
        resolutionLabel: '1 ft / 1 m',
        verticalUnits: 'feet',
        attribution: 'CT Geodata Portal / UConn CLEAR',
      },
    ],
  },
  {
    state: 'Delaware', abbr: 'DE',
    portalUrl: 'https://de-firstmap-delaware.hub.arcgis.com/',
    layers: [
      {
        name: 'FirstMap Delaware 2ft Contours',
        url: 'https://enterprise.firstmap.delaware.gov/arcgis/rest/services/Elevation/DE_Contours/MapServer/0',
        intervalFt: 2,
        attribution: 'Delaware FirstMap',
        notes: 'Statewide LiDAR-derived 2-foot topographic contours.',
      },
    ],
    demLayers: [
      {
        name: 'FirstMap Delaware LiDAR DEM',
        url: 'https://enterprise.firstmap.delaware.gov/arcgis/rest/services/Elevation/DE_DEM/ImageServer',
        resolutionLabel: '1m LiDAR',
        verticalUnits: 'meters',
        attribution: 'Delaware FirstMap',
      },
    ],
  },
  {
    state: 'District of Columbia', abbr: 'DC',
    portalUrl: 'https://opendata.dc.gov/',
    layers: [
      {
        name: 'Open Data DC 2ft LiDAR Contours',
        url: 'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Topography_WebMercator/MapServer/3',
        intervalFt: 2,
        attribution: 'Open Data DC (OCTO)',
        notes: 'District-wide 2-foot topographic contours derived from high-density LiDAR.',
      },
    ],
  },
  {
    state: 'Florida', abbr: 'FL',
    portalUrl: 'https://geodata.floridagio.gov/',
    layers: [],
  },
  {
    state: 'Georgia', abbr: 'GA',
    portalUrl: 'https://data.georgiaspatial.org/',
    layers: [],
  },
  {
    state: 'Hawaii', abbr: 'HI',
    portalUrl: 'https://geoportal.hawaii.gov/',
    layers: [
      {
        name: 'Hawaii Statewide 20ft Contours',
        url: 'https://geodata.hawaii.gov/arcgis/rest/services/Terrestrial/MapServer/5',
        intervalFt: 20,
        attribution: 'Hawaii Statewide GIS Program',
        notes: 'Statewide topographic contours; pair with 3DEP LiDAR DEM for 1–2 ft site contours.',
      },
    ],
  },
  {
    state: 'Idaho', abbr: 'ID',
    portalUrl: 'https://data-iplan.opendata.arcgis.com/',
    layers: [],
    demLayers: [
      {
        name: 'INSIDE Idaho Best-Available LiDAR DTM',
        url: 'https://imagery.idaho.gov/arcgis/rest/services/Elevation/Idaho_DTM_Best_Available/ImageServer',
        resolutionLabel: '1m LiDAR',
        verticalUnits: 'meters',
        attribution: 'INSIDE Idaho / Idaho Geospatial Office',
      },
    ],
  },
  {
    state: 'Illinois', abbr: 'IL',
    portalUrl: 'https://clearinghouse.isgs.illinois.edu/',
    layers: [],
    demLayers: [
      {
        name: 'Illinois Height Modernization (ILHMP) LiDAR DTM',
        url: 'https://clearinghouse.isgs.illinois.edu/arcgis/rest/services/Elevation/IL_DTM_LiDAR/ImageServer',
        resolutionLabel: '2 ft LiDAR',
        verticalUnits: 'feet',
        attribution: 'Illinois State Geological Survey (ISGS)',
      },
    ],
  },
  {
    state: 'Indiana', abbr: 'IN',
    portalUrl: 'https://www.indianamap.org/',
    layers: [],
    demLayers: [
      {
        name: 'IndianaMap Statewide QL2 LiDAR DEM (2.5ft)',
        url: 'https://gisdata.in.gov/server/rest/services/Elevation/Indiana_QL2_DEM_2_5ft/ImageServer',
        resolutionLabel: '2.5 ft LiDAR',
        verticalUnits: 'feet',
        attribution: 'Indiana Geographic Information Office (IndianaMap)',
      },
    ],
  },
  {
    state: 'Iowa', abbr: 'IA',
    portalUrl: 'https://geodata.iowa.gov/',
    layers: [
      {
        name: 'Iowa Statewide 2ft LiDAR Contours',
        url: 'https://ortho.gis.iastate.edu/arcgis/rest/services/ilas/Contours_2ft/MapServer/0',
        intervalFt: 2,
        attribution: 'Iowa Geodata / Iowa State University GIS Facility',
        notes: 'LiDAR-derived 2-foot contours across Iowa.',
      },
    ],
    demLayers: [
      {
        name: 'Iowa Geodata 1m Bare-Earth LiDAR DEM',
        url: 'https://ortho.gis.iastate.edu/arcgis/rest/services/ortho/lidar_dem_1m/ImageServer',
        resolutionLabel: '1m LiDAR',
        verticalUnits: 'meters',
        attribution: 'Iowa Geodata / ISU',
      },
    ],
  },
  {
    state: 'Kansas', abbr: 'KS',
    portalUrl: 'https://hub.kansasgis.org/',
    layers: [],
    demLayers: [
      {
        name: 'Kansas DASC 1m LiDAR Bare-Earth DEM',
        url: 'https://services.kansasgis.org/arcgis7/rest/services/Elevation/KS_1M_LiDAR_DEM/ImageServer',
        resolutionLabel: '1m LiDAR',
        verticalUnits: 'meters',
        attribution: 'Kansas Data Access & Support Center (DASC)',
      },
    ],
  },
  {
    state: 'Kentucky', abbr: 'KY',
    portalUrl: 'https://kygeonet.ky.gov/',
    layers: [],
    demLayers: [
      {
        name: 'KyFromAbove Phase 2/3 Bare-Earth LiDAR DEM (2ft)',
        url: 'https://kyraster.ky.gov/arcgis/rest/services/ElevationServices/Ky_DEM_KYAPED_2FT_Phase2_WGS84WM/ImageServer',
        resolutionLabel: '2 ft LiDAR',
        verticalUnits: 'feet',
        attribution: 'KyFromAbove / Kentucky DGI',
        notes: 'Survey-grade 2-foot bare-earth LiDAR DEM covering Kentucky.',
      },
      {
        name: 'KyFromAbove 5ft Statewide LiDAR DEM',
        url: 'https://kyraster.ky.gov/arcgis/rest/services/ElevationServices/Ky_DEM_KYAPED_5FT/ImageServer',
        resolutionLabel: '5 ft LiDAR',
        verticalUnits: 'feet',
        attribution: 'KyFromAbove / Kentucky DGI',
      },
    ],
  },
  {
    state: 'Louisiana', abbr: 'LA',
    portalUrl: 'https://atlas.ga.lsu.edu/',
    layers: [],
  },
  {
    state: 'Maine', abbr: 'ME',
    portalUrl: 'https://www.maine.gov/geolib/catalog.html',
    layers: [
      {
        name: 'Maine GeoLibrary 2ft Contours',
        url: 'https://gis.maine.gov/mapservices/rest/services/Elevation/Maine_Contours_2ft/MapServer/0',
        intervalFt: 2,
        attribution: 'Maine GeoLibrary',
      },
    ],
    demLayers: [
      {
        name: 'Maine GeoLibrary Bare-Earth LiDAR DEM',
        url: 'https://gis.maine.gov/image/rest/services/Elevation/Maine_Elevation_DEM_1m/ImageServer',
        resolutionLabel: '1m LiDAR',
        verticalUnits: 'meters',
        attribution: 'Maine GeoLibrary',
      },
    ],
  },
  {
    state: 'Maryland', abbr: 'MD',
    portalUrl: 'https://imap.maryland.gov/',
    layers: [
      {
        name: 'MD iMAP 2ft LiDAR Contours',
        url: 'https://mdgeodata.md.gov/imap/rest/services/Elevation/MD_Contours/MapServer/0',
        intervalFt: 2,
        attribution: 'Maryland iMAP',
        notes: 'Statewide 2-foot topographic contours from Maryland LiDAR.',
      },
    ],
    demLayers: [
      {
        name: 'MD iMAP Statewide Bare-Earth DEM',
        url: 'https://mdgeodata.md.gov/imagery/rest/services/Elevation/MD_DEM_Feet/ImageServer',
        resolutionLabel: '1m LiDAR (feet)',
        verticalUnits: 'feet',
        attribution: 'Maryland iMAP',
      },
    ],
  },
  {
    state: 'Massachusetts', abbr: 'MA',
    portalUrl: 'https://gis.data.mass.gov/',
    layers: [
      {
        name: 'MassGIS 1ft / 2ft LiDAR Contours',
        url: 'https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassGIS_Contours_1ft/MapServer/0',
        intervalFt: 1,
        attribution: 'MassGIS (Bureau of Geographic Information)',
        notes: 'High-resolution LiDAR contours maintained by MassGIS.',
      },
    ],
  },
  {
    state: 'Michigan', abbr: 'MI',
    portalUrl: 'https://gis-michigan.opendata.arcgis.com/',
    layers: [],
  },
  {
    state: 'Minnesota', abbr: 'MN',
    portalUrl: 'https://gisdata.mn.gov/',
    layers: [],
  },
  {
    state: 'Mississippi', abbr: 'MS',
    portalUrl: 'https://maris.mississippi.edu/',
    layers: [],
  },
  {
    state: 'Missouri', abbr: 'MO',
    portalUrl: 'https://msdis.missouri.edu/',
    layers: [],
  },
  {
    state: 'Montana', abbr: 'MT',
    portalUrl: 'https://geoinfo.msl.mt.gov/',
    layers: [],
    demLayers: [
      {
        name: 'Montana State Library LiDAR Bare-Earth DEM',
        url: 'https://gisservicemt.gov/arcgis/rest/services/MSDI_Framework/Elevation_DEM/ImageServer',
        resolutionLabel: '1m LiDAR',
        verticalUnits: 'meters',
        attribution: 'Montana State Library (MSL)',
      },
    ],
  },
  {
    state: 'Nebraska', abbr: 'NE',
    portalUrl: 'https://www.nebraskamap.gov/',
    layers: [],
  },
  {
    state: 'Nevada', abbr: 'NV',
    portalUrl: 'https://geohub-ndot.hub.arcgis.com/',
    layers: [],
  },
  {
    state: 'New Hampshire', abbr: 'NH',
    portalUrl: 'https://www.nhgeodata.unh.edu/',
    layers: [],
    demLayers: [
      {
        name: 'NH GRANIT Bare-Earth LiDAR DEM (2.5ft)',
        url: 'https://nhgeodata.unh.edu/nhgeodata/rest/services/ELEV/BareEarth_DEM_ft/ImageServer',
        resolutionLabel: '2.5 ft LiDAR',
        verticalUnits: 'feet',
        attribution: 'NH GRANIT (University of New Hampshire)',
      },
    ],
  },
  {
    state: 'New Jersey', abbr: 'NJ',
    portalUrl: 'https://njogis-newjersey.opendata.arcgis.com/',
    layers: [
      {
        name: 'NJGIN Statewide 2ft Contours',
        url: 'https://maps.nj.gov/arcgis/rest/services/Framework/Elevation/MapServer/0',
        intervalFt: 2,
        attribution: 'New Jersey Office of GIS (NJGIN)',
      },
    ],
  },
  {
    state: 'New Mexico', abbr: 'NM',
    portalUrl: 'https://rgis.unm.edu/',
    layers: [],
  },
  {
    state: 'New York', abbr: 'NY',
    portalUrl: 'https://data.gis.ny.gov/',
    layers: [],
    demLayers: [
      {
        name: 'NYSGIS Statewide 1m Bare-Earth LiDAR DEM',
        url: 'https://elevation.its.ny.gov/arcgis/rest/services/NYS_DEM_1_Meter/ImageServer',
        resolutionLabel: '1m LiDAR',
        verticalUnits: 'meters',
        attribution: 'NYS ITS Geospatial Services',
      },
    ],
  },
  {
    state: 'North Carolina', abbr: 'NC',
    portalUrl: 'https://www.nconemap.gov/',
    layers: [],
    demLayers: [
      {
        name: 'NC OneMap QL1/QL2 Bare-Earth LiDAR DEM (Feet)',
        url: 'https://services.nconemap.gov/secure/rest/services/NC1Map_Elevation/DEM_Feet/ImageServer',
        resolutionLabel: '2–5 ft QL1/QL2 LiDAR',
        verticalUnits: 'feet',
        attribution: 'NC OneMap / NC Floodplain Mapping Program',
      },
    ],
  },
  {
    state: 'North Dakota', abbr: 'ND',
    portalUrl: 'https://www.gis.nd.gov/',
    layers: [],
    demLayers: [
      {
        name: 'ND GIS Hub Statewide LiDAR Bare-Earth DEM',
        url: 'https://ndgishub.nd.gov/arcgis/rest/services/Elevation/LiDAR_DEM_BareEarth/ImageServer',
        resolutionLabel: '1m LiDAR',
        verticalUnits: 'meters',
        attribution: 'North Dakota GIS Hub',
      },
    ],
  },
  {
    state: 'Ohio', abbr: 'OH',
    portalUrl: 'https://data.ohio.gov/',
    layers: [],
    demLayers: [
      {
        name: 'Ohio OGRIP / OSIP 3DEP LiDAR DEM (2.5ft)',
        url: 'https://gis1.oit.ohio.gov/arcgis/rest/services/OSIP/OSIP_DEM/ImageServer',
        resolutionLabel: '2.5 ft LiDAR',
        verticalUnits: 'feet',
        attribution: 'Ohio Geographically Referenced Information Program (OGRIP)',
      },
    ],
  },
  {
    state: 'Oklahoma', abbr: 'OK',
    portalUrl: 'https://okmaps.org/',
    layers: [],
  },
  {
    state: 'Oregon', abbr: 'OR',
    portalUrl: 'https://geohub.oregon.gov/',
    layers: [],
    demLayers: [
      {
        name: 'Oregon DOGAMI Bare-Earth LiDAR DEM (3ft)',
        url: 'https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/DIGITAL_TERRAIN_MODEL_MOSAIC/ImageServer',
        resolutionLabel: '3 ft DOGAMI LiDAR',
        verticalUnits: 'feet',
        attribution: 'Oregon DOGAMI / GEOHub',
      },
    ],
  },
  {
    // ── CONFIRMED ──────────────────────────────────────────────────────────
    state: 'Pennsylvania', abbr: 'PA',
    portalUrl: 'https://www.pasda.psu.edu/',
    layers: [
      {
        name: 'PAMAP 2ft Contours (South PA)',
        url: 'https://services.pasda.psu.edu/arcgis/rest/services/PAMAP_Contour_Mosaic_South/MapServer/0',
        intervalFt: 2,
        attribution: 'Pennsylvania Spatial Data Access (PASDA) / PAMAP Program',
        notes: 'LiDAR-derived 2-foot contours — complete southern PA mosaic. Use Inclusion mode for parcel-scale queries.',
      },
      {
        name: 'PAMAP 2ft Contours (North PA)',
        url: 'https://services.pasda.psu.edu/arcgis/rest/services/PAMAP_Contour_Mosaic_North/MapServer/0',
        intervalFt: 2,
        attribution: 'Pennsylvania Spatial Data Access (PASDA) / PAMAP Program',
        notes: 'LiDAR-derived 2-foot contours — complete northern PA mosaic. Use Inclusion mode for parcel-scale queries.',
      },
    ],
    breaklineSource: {
      name: 'PASDA breaklines (USGS PA 17-County 2024)',
      contourServiceHosts: [
        'services.pasda.psu.edu',
        'apps.pasda.psu.edu',
        'mapservices.pasda.psu.edu',
      ],
      layerName: 'PASDA-BREAKLINE',
      attribution: 'PASDA / U.S. Geological Survey 3DEP (public domain)',
      notes:
        'Breaklines published with the 2024 PA 17-county lidar project (road edges, ' +
        'bridges, water edges, retaining walls and other terrain breaks). Coverage is ' +
        'limited to the counties delivered in that project; elsewhere no breaklines ' +
        'are returned and only contours are imported.',
      layers: [
        {
          name: 'PA State Plane North Breaklines',
          url: 'https://imagery.pasda.psu.edu/arcgis/rest/services/pasda/USGS_PA_17County_D2024/MapServer/19',
          attribution: 'USGS / PASDA',
        },
        {
          name: 'PA State Plane South Breaklines',
          url: 'https://imagery.pasda.psu.edu/arcgis/rest/services/pasda/USGS_PA_17County_D2024/MapServer/20',
          attribution: 'USGS / PASDA',
        },
      ],
    },
    // PA has no public DEM ImageServer: PASDA's PAMAP_DEM service was retired
    // (its old MapServer URL now returns "Service not found"), and the live
    // PAMAP_DEM_mosaic is a MapServer with no exportImage endpoint. PA DEM
    // contours therefore use the nationwide USGS 3DEP ImageServer fallback.
  },
  {
    state: 'Rhode Island', abbr: 'RI',
    portalUrl: 'https://www.rigis.org/',
    layers: [
      {
        name: 'RIGIS Statewide 2ft Contours',
        url: 'https://risp.ri.gov/arcgis/rest/services/ELEV/Contours_2ft/MapServer/0',
        intervalFt: 2,
        attribution: 'Rhode Island Geographic Information System (RIGIS)',
      },
    ],
  },
  {
    state: 'South Carolina', abbr: 'SC',
    portalUrl: 'https://www.dnr.sc.gov/gis.html',
    layers: [],
  },
  {
    state: 'South Dakota', abbr: 'SD',
    portalUrl: 'https://gis-south-dakota-open-data-hub-sdbit.hub.arcgis.com/',
    layers: [],
  },
  {
    state: 'Tennessee', abbr: 'TN',
    portalUrl: 'https://tn-tnmap.opendata.arcgis.com/',
    layers: [],
    demLayers: [
      {
        name: 'TNMap Statewide LiDAR Bare-Earth DEM',
        url: 'https://tnmap.tn.gov/arcgis/rest/services/ELEVATION/LIDAR_DEM/ImageServer',
        resolutionLabel: '2 ft / 1m LiDAR',
        verticalUnits: 'feet',
        attribution: 'Tennessee STS-GIS (TNMap)',
      },
    ],
  },
  {
    state: 'Texas', abbr: 'TX',
    portalUrl: 'https://data.tnris.org/',
    layers: [],
    demLayers: [
      {
        name: 'TxGIO / StratMap Statewide LiDAR DEM',
        url: 'https://imagery.tnris.org/server/rest/services/StratMap/StratMap_Elevation_DEM/ImageServer',
        resolutionLabel: '1m LiDAR',
        verticalUnits: 'meters',
        attribution: 'Texas Geographic Information Office (TxGIO / TNRIS)',
      },
    ],
  },
  {
    state: 'Utah', abbr: 'UT',
    portalUrl: 'https://gis.utah.gov/',
    layers: [],
  },
  {
    state: 'Vermont', abbr: 'VT',
    portalUrl: 'https://geodata.vermont.gov/',
    layers: [
      {
        name: 'VCGI Statewide 2ft Contours (1:5,000)',
        url: 'https://maps.vcgi.vermont.gov/arcgis/rest/services/EGC_services/OPENDATA_VCGI_ELEVATION_SP_NOCACHE_v1/MapServer/12',
        intervalFt: 2,
        attribution: 'Vermont Center for Geographic Information (VCGI)',
      },
    ],
    demLayers: [
      {
        name: 'VCGI Statewide LiDAR Hydro-Enforced DEM (0.7m)',
        url: 'https://maps.vcgi.vermont.gov/arcgis/rest/services/EGC_services/IMG_VCGI_LIDARDEMH_SP_NOCACHE_v1/ImageServer',
        resolutionLabel: '0.7m LiDAR',
        verticalUnits: 'meters',
        attribution: 'Vermont Center for Geographic Information (VCGI)',
      },
    ],
  },
  {
    state: 'Virginia', abbr: 'VA',
    portalUrl: 'https://vgin.vdem.virginia.gov/',
    layers: [],
  },
  {
    state: 'Washington', abbr: 'WA',
    portalUrl: 'https://geo.wa.gov/',
    layers: [],
    demLayers: [
      {
        name: 'Washington DNR Statewide Bare-Earth LiDAR DTM',
        url: 'https://lidarportal.dnr.wa.gov/arcgis/rest/services/lidar/wadnr_hillshade/ImageServer',
        resolutionLabel: '3 ft DNR LiDAR',
        verticalUnits: 'feet',
        attribution: 'Washington DNR LiDAR Portal',
      },
    ],
  },
  {
    state: 'West Virginia', abbr: 'WV',
    portalUrl: 'https://wvgis.wvu.edu/',
    layers: [],
    demLayers: [
      {
        name: 'WVGISTC Statewide 1m FEMA/3DEP LiDAR DEM',
        url: 'https://services.wvgis.wvu.edu/arcgis/rest/services/Elevation/wv_elevation_1m_DEM/ImageServer',
        resolutionLabel: '1m LiDAR',
        verticalUnits: 'meters',
        attribution: 'WV GIS Technical Center (WVGISTC)',
      },
    ],
  },
  {
    state: 'Wisconsin', abbr: 'WI',
    portalUrl: 'https://geodata.wisc.edu/',
    layers: [],
    demLayers: [
      {
        name: 'Wisconsin DNR Statewide LiDAR Bare-Earth DEM',
        url: 'https://dnrmaps.wi.gov/arcgis_image/rest/services/DW_Elevation/EN_DEM_From_LiDAR/ImageServer',
        resolutionLabel: '1m / 2ft LiDAR',
        verticalUnits: 'feet',
        attribution: 'Wisconsin DNR / GeoData@Wisconsin',
      },
    ],
  },
  {
    state: 'Wyoming', abbr: 'WY',
    portalUrl: 'https://data.geospatialhub.org/',
    layers: [],
  },
];

export const ESRI_STATE_SERVICES: EsriStateEntry[] = RAW_ESRI_STATE_SERVICES.map(entry => {
  const dir = getStateGisPortal(entry.abbr);
  return {
    ...entry,
    portalUrl: dir?.portalUrl ?? entry.portalUrl,
    portalShortName: dir?.shortName,
  };
});

/** Quick lookup by abbreviation or full state name. */
export const getStateEntry = (abbrOrName: string): EsriStateEntry | undefined => {
  const clean = String(abbrOrName ?? '').trim();
  if (!clean) return undefined;
  const upper = clean.toUpperCase();
  return (
    ESRI_STATE_SERVICES.find(s => s.abbr === upper) ??
    ESRI_STATE_SERVICES.find(s => s.state.toLowerCase() === clean.toLowerCase())
  );
};

/**
 * Ordered list of LiDAR DEM ImageServers for a state (state-published ImageServers
 * that end in `/ImageServer` first, followed by the nationwide USGS 3DEP 1m
 * dynamic `3DEPElevation/ImageServer` so EVERY US state has DEM contour capability).
 */
export function getDemSourcesForState(stateOrAbbr?: string | null): EsriDemLayer[] {
  const entry = stateOrAbbr ? getStateEntry(stateOrAbbr) : undefined;
  const stateDems = (entry?.demLayers ?? []).filter(d => /\/ImageServer\/?$/i.test(d.url));
  return [...stateDems, USGS_3DEP_ELEVATION_IMAGESERVER];
}

/**
 * Find the breakline dataset that belongs to a contour service URL.
 *
 * Matching is by host because a clearinghouse routinely serves vectors and
 * breaklines from different subdomains (PASDA: contours on
 * `services.pasda.psu.edu`, breaklines on `imagery.pasda.psu.edu`). Returns
 * null when the publisher ships no breaklines with its contours.
 */
export function getBreaklineSourceForContourService(
  serviceUrl?: string | null,
): { state: EsriStateEntry; source: EsriBreaklineSource } | null {
  const raw = String(serviceUrl ?? '').trim();
  if (!raw) return null;
  let host = '';
  try { host = new URL(raw).host.toLowerCase(); } catch { return null; }
  if (!host) return null;
  for (const entry of ESRI_STATE_SERVICES) {
    const source = entry.breaklineSource;
    if (!source || source.layers.length === 0) continue;
    const matches = source.contourServiceHosts.some(
      candidate => host === candidate.toLowerCase() || host.endsWith(`.${candidate.toLowerCase()}`),
    );
    if (matches) return { state: entry, source };
  }
  return null;
}

