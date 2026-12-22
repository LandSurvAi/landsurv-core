/**
 * Master Directory of US State & DC GIS Repositories (51 Jurisdictions).
 *
 * Centralizes portal URLs, underlying platform architectures, automated catalog
 * feed endpoints (ArcGIS Hub DCAT `data.json`, CKAN `package_search`, Socrata,
 * GeoBlacklight, custom S3 APIs, and university HTTP flat-file mirrors), PLSS
 * vs. Metes-and-Bounds cadastral conventions, and natural-language aliases
 * (e.g., "PASDA", "KyFromAbove", "NJGIN", "MassGIS", "TxGIO", "TNRIS").
 */

export type StateGisArchitecture =
  | 'arcgis-hub'
  | 'arcgis-rest'
  | 'ckan'
  | 'socrata'
  | 'geoblacklight'
  | 'http-mirror'
  | 's3-custom'
  | 'hybrid';

export interface StateCatalogFeed {
  kind:
    | 'dcat-us-1.1'
    | 'arcgis-hub-v3'
    | 'ckan-api'
    | 'socrata-dcat'
    | 'geoblacklight'
    | 'tnris-api'
    | 'http-directory';
  url: string;
  notes?: string;
}

export interface StateSecondaryPortal {
  name: string;
  url: string;
  architecture: StateGisArchitecture;
  dcatFeedUrl?: string;
  notes?: string;
}

export interface StateGisPortalEntry {
  /** Full state or district name. */
  state: string;
  /** USPS 2-letter postal abbreviation. */
  abbr: string;
  /** Primary portal / clearinghouse display name. */
  primaryPortalName: string;
  /** Short canonical brand/acronym (e.g., "PASDA", "MassGIS", "NJGIN"). */
  shortName: string;
  /** Spoken/typed aliases recognized in natural-language commands. */
  aliases: readonly string[];
  /** Primary clearinghouse URL. */
  portalUrl: string;
  /** Underlying platform architecture. */
  architecture: StateGisArchitecture;
  /** Automated machine-readable catalog feeds (no DOM rendering needed). */
  catalogFeeds: readonly StateCatalogFeed[];
  /** Secondary state hubs, S3 LiDAR portals, or university archives. */
  secondaryPortals: readonly StateSecondaryPortal[];
  /**
   * True for the 30 Public Land Survey System (PLSS) states where BLM CadNSDI /
   * GCDB section & quarter-section corners exist alongside assessor parcels.
   * False for the 20 Colonial / Metes-and-Bounds states + DC.
   */
  isPlssState: boolean;
  /** Whether statewide standardized/aggregated parcels exist at the state level. */
  parcelAvailability: 'statewide' | 'partial' | 'county-only';
  /** Key datasets available on this state's clearinghouse. */
  keyDatasets: readonly string[];
  /** Ingestion & architecture notes for Scout and client resolvers. */
  ingestionNotes: string;
  /** Approximate WGS84 bounding box [west, south, east, north] for coverage checks. */
  bboxWgs84: readonly [number, number, number, number];
}

function hubFeeds(hubBaseUrl: string): StateCatalogFeed[] {
  const clean = hubBaseUrl.replace(/\/+$/, '');
  return [
    { kind: 'dcat-us-1.1', url: `${clean}/api/feed/dcat-us/1.1.json` },
    { kind: 'arcgis-hub-v3', url: `${clean}/api/v3/datasets` },
  ];
}

export const STATE_GIS_DIRECTORY: readonly StateGisPortalEntry[] = [
  {
    state: 'Alabama',
    abbr: 'AL',
    primaryPortalName: 'Alabama GeoHub (ALGEO)',
    shortName: 'ALGEO',
    aliases: ['algeo', 'alabama geohub', 'alabama gis'],
    portalUrl: 'https://data-algeohub.opendata.arcgis.com/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://data-algeohub.opendata.arcgis.com'),
    secondaryPortals: [],
    isPlssState: true,
    parcelAvailability: 'county-only',
    keyDatasets: ['Transportation', 'Boundaries', 'Hydrography', 'Agency layers', 'BLM PLSS'],
    ingestionNotes: 'ArcGIS Hub. Supports DCAT data.json feeds and REST APIs. Parcels mostly county-level.',
    bboxWgs84: [-88.48, 30.14, -84.89, 35.01],
  },
  {
    state: 'Alaska',
    abbr: 'AK',
    primaryPortalName: 'Alaska State Geo-Spatial Data Clearinghouse (ASGDC)',
    shortName: 'ASGDC',
    aliases: ['asgdc', 'alaska geospatial', 'alaska clearinghouse', 'alaska dnr gis'],
    portalUrl: 'https://asgdc.alaska.gov/',
    architecture: 'hybrid',
    catalogFeeds: [
      ...hubFeeds('https://gis.data.alaska.gov'),
    ],
    secondaryPortals: [
      {
        name: 'Alaska DNR Open Data Hub',
        url: 'https://gis.data.alaska.gov/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://gis.data.alaska.gov/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Elevation/IfSAR', 'Hydrography', 'DNR land records', 'BLM PLSS', 'Transportation'],
    ingestionNotes: 'Custom / ArcGIS Hub. Heavy emphasis on natural resources and federal/state boundaries.',
    bboxWgs84: [-179.15, 51.21, -129.97, 71.39],
  },
  {
    state: 'Arizona',
    abbr: 'AZ',
    primaryPortalName: 'AZGEO Clearinghouse',
    shortName: 'AZGEO',
    aliases: ['azgeo', 'agic', 'arizona geohub', 'arizona clearinghouse'],
    portalUrl: 'https://azgeo-open-data-agic.hub.arcgis.com/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://azgeo-open-data-agic.hub.arcgis.com'),
    secondaryPortals: [],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels (aggregated)', 'PLSS', 'LiDAR/DEMs', 'Imagery', 'Land ownership'],
    ingestionNotes: 'ArcGIS Hub. Well-structured metadata and REST endpoints.',
    bboxWgs84: [-114.82, 31.33, -109.04, 37.00],
  },
  {
    state: 'Arkansas',
    abbr: 'AR',
    primaryPortalName: 'Arkansas GIS Office (GeoStor)',
    shortName: 'GeoStor',
    aliases: ['geostor', 'arkansas gis', 'arkansas gis office'],
    portalUrl: 'https://gis.arkansas.gov/',
    architecture: 'arcgis-rest',
    catalogFeeds: [
      { kind: 'dcat-us-1.1', url: 'https://gis.arkansas.gov/data.json', notes: 'Arkansas GeoStor open catalog JSON' },
    ],
    secondaryPortals: [
      {
        name: 'Arkansas GIS REST Services',
        url: 'https://gis.arkansas.gov/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Standardized statewide parcels', 'LiDAR', 'Orthoimagery', 'Address points', 'NG911', 'PLSS'],
    ingestionNotes: 'Custom / ArcGIS REST. One of the cleaner state clearinghouses for direct downloads and REST.',
    bboxWgs84: [-94.62, 33.00, -89.64, 36.50],
  },
  {
    state: 'California',
    abbr: 'CA',
    primaryPortalName: 'California State Geoportal',
    shortName: 'CA Geoportal',
    aliases: ['california geoportal', 'gis.data.ca.gov', 'calgis', 'cnra gis', 'caltrans gis'],
    portalUrl: 'https://gis.data.ca.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://gis.data.ca.gov'),
    secondaryPortals: [
      {
        name: 'CNRA Open Data',
        url: 'https://data.cnra.ca.gov/',
        architecture: 'ckan',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Parcels (aggregated)', 'Hydrography', 'Fire perimeters', 'Boundaries', 'Transportation', 'PLSS'],
    ingestionNotes: 'ArcGIS Hub. Aggregates state agencies (Caltrans, CNRA, CalFire).',
    bboxWgs84: [-124.48, 32.53, -114.13, 42.01],
  },
  {
    state: 'Colorado',
    abbr: 'CO',
    primaryPortalName: 'Colorado GeoData / Information Marketplace',
    shortName: 'Colorado GeoData',
    aliases: ['colorado geodata', 'cim', 'dola gis', 'colorado information marketplace'],
    portalUrl: 'https://data.colorado.gov/',
    architecture: 'socrata',
    catalogFeeds: [
      { kind: 'socrata-dcat', url: 'https://data.colorado.gov/data.json' },
      ...hubFeeds('https://geodata.colorado.gov'),
    ],
    secondaryPortals: [
      {
        name: 'Colorado GeoData Hub (OIT)',
        url: 'https://geodata.colorado.gov/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://geodata.colorado.gov/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels (via DOLA)', 'PLSS', 'Water rights', 'Elevation', 'Transportation'],
    ingestionNotes: 'Socrata + Agency ArcGIS Hubs (CDOT, DWR, DNR, OIT). Decentralized across agencies.',
    bboxWgs84: [-109.06, 36.99, -102.04, 41.00],
  },
  {
    state: 'Connecticut',
    abbr: 'CT',
    primaryPortalName: 'CT Geodata Portal',
    shortName: 'CT Geodata',
    aliases: ['ct geodata', 'connecticut geodata', 'ct deep gis', 'magic uconn'],
    portalUrl: 'https://geodata.ct.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://geodata.ct.gov'),
    secondaryPortals: [
      {
        name: 'CT ECO (UConn CLEAR / DEEP)',
        url: 'https://cteco.uconn.edu/',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Standardized statewide parcels', 'CAMA data', 'LiDAR', 'Orthophotos', 'Hydrography'],
    ingestionNotes: 'ArcGIS Hub. Centralized state enterprise GIS.',
    bboxWgs84: [-73.73, 40.95, -71.78, 42.05],
  },
  {
    state: 'Delaware',
    abbr: 'DE',
    primaryPortalName: 'FirstMap Delaware',
    shortName: 'FirstMap',
    aliases: ['firstmap', 'firstmap delaware', 'delaware gis'],
    portalUrl: 'https://de-firstmap-delaware.hub.arcgis.com/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://de-firstmap-delaware.hub.arcgis.com'),
    secondaryPortals: [
      {
        name: 'FirstMap Enterprise REST',
        url: 'https://enterprise.firstmap.delaware.gov/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels', 'LiDAR', 'High-res imagery', 'Wetlands', 'Transportation', 'Boundaries'],
    ingestionNotes: 'ArcGIS Hub. Very clean REST services and bulk downloads.',
    bboxWgs84: [-75.79, 38.45, -75.04, 39.84],
  },
  {
    state: 'District of Columbia',
    abbr: 'DC',
    primaryPortalName: 'Open Data DC',
    shortName: 'Open Data DC',
    aliases: ['open data dc', 'opendata dc', 'dc gis', 'octo gis'],
    portalUrl: 'https://opendata.dc.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://opendata.dc.gov'),
    secondaryPortals: [
      {
        name: 'DC GIS Maps2 REST',
        url: 'https://maps2.dcgis.dc.gov/dcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Parcels (SSL)', 'Building footprints', '3D models', 'LiDAR', 'Utilities', 'Street centerlines', 'Zoning'],
    ingestionNotes: 'ArcGIS Hub. Extremely granular urban datasets.',
    bboxWgs84: [-77.12, 38.79, -76.91, 39.00],
  },
  {
    state: 'Florida',
    abbr: 'FL',
    primaryPortalName: 'Florida Geospatial Open Data Portal',
    shortName: 'Florida GIO',
    aliases: ['florida gio', 'floridagio', 'fgdl', 'florida geographic data library', 'fdep gis'],
    portalUrl: 'https://geodata.floridagio.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://geodata.floridagio.gov'),
    secondaryPortals: [
      {
        name: 'FGDL (Florida Geographic Data Library)',
        url: 'https://www.fgdl.org/',
        architecture: 'http-mirror',
        notes: 'Packaged historical and environmental shapefiles.',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels (FDOR)', 'LiDAR', 'Hydrography', 'Wetlands', 'Zoning/land use', 'PLSS'],
    ingestionNotes: 'ArcGIS Hub. Also check FGDL (fgdl.org) for packaged historical/environmental shapefiles.',
    bboxWgs84: [-87.64, 24.40, -79.97, 31.00],
  },
  {
    state: 'Georgia',
    abbr: 'GA',
    primaryPortalName: 'Georgia GIS Data Clearinghouse',
    shortName: 'Georgia Spatial',
    aliases: ['georgia spatial', 'georgia clearinghouse', 'gio georgia', 'sagis'],
    portalUrl: 'https://data.georgiaspatial.org/',
    architecture: 'hybrid',
    catalogFeeds: [
      ...hubFeeds('https://data-hub.gio.georgia.gov'),
    ],
    secondaryPortals: [
      {
        name: 'Georgia GIO Data Hub',
        url: 'https://data-hub.gio.georgia.gov/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://data-hub.gio.georgia.gov/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'county-only',
    keyDatasets: ['Statewide boundaries', 'DOT roads', 'Hydrography', 'DEMs'],
    ingestionNotes: 'Custom Portal (login required for some bulk files); commercial county sales excluded. Public GIO Hub + USGS 3DEP/NAIP used for automated workflows.',
    bboxWgs84: [-85.61, 30.36, -80.84, 35.00],
  },
  {
    state: 'Hawaii',
    abbr: 'HI',
    primaryPortalName: 'Hawaii Statewide GIS Program',
    shortName: 'Hawaii GIS',
    aliases: ['hawaii gis', 'geoportal hawaii', 'higis'],
    portalUrl: 'https://geoportal.hawaii.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://geoportal.hawaii.gov'),
    secondaryPortals: [
      {
        name: 'Hawaii Geodata REST',
        url: 'https://geodata.hawaii.gov/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide TMK parcels', 'LiDAR', 'FEMA DFIRM', 'Zoning', 'Coastal/marine', 'Infrastructure'],
    ingestionNotes: 'ArcGIS Hub. Very clean, centralized single-agency catalog.',
    bboxWgs84: [-160.25, 18.91, -154.80, 22.24],
  },
  {
    state: 'Idaho',
    abbr: 'ID',
    primaryPortalName: 'INSIDE Idaho / Idaho GIS Hub',
    shortName: 'INSIDE Idaho',
    aliases: ['inside idaho', 'iplan', 'idaho gis', 'idaho hub'],
    portalUrl: 'https://data-iplan.opendata.arcgis.com/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://data-iplan.opendata.arcgis.com'),
    secondaryPortals: [
      {
        name: 'INSIDE Idaho (University of Idaho)',
        url: 'https://insideidaho.org/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://insideidaho.org/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels', 'PLSS', 'Elevation', 'Hydrography', 'Public lands', 'Imagery'],
    ingestionNotes: 'ArcGIS Hub + University of Idaho repository.',
    bboxWgs84: [-117.24, 41.99, -111.04, 49.00],
  },
  {
    state: 'Illinois',
    abbr: 'IL',
    primaryPortalName: 'Illinois Geospatial Data Clearinghouse (ISGS)',
    shortName: 'ISGS',
    aliases: ['isgs', 'illinois clearinghouse', 'illinois gis', 'ilgis'],
    portalUrl: 'https://clearinghouse.isgs.illinois.edu/',
    architecture: 'http-mirror',
    catalogFeeds: [
      { kind: 'http-directory', url: 'https://clearinghouse.isgs.illinois.edu/data', notes: 'ISGS direct dataset catalog' },
      { kind: 'socrata-dcat', url: 'https://data.illinois.gov/data.json' },
    ],
    secondaryPortals: [
      {
        name: 'Illinois Open Data (Socrata)',
        url: 'https://data.illinois.gov/',
        architecture: 'socrata',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'county-only',
    keyDatasets: ['LiDAR', 'Historical aerials', 'BLM PLSS', 'Geology', 'Soils', 'Boundaries'],
    ingestionNotes: 'Custom HTTP Catalog (PASDA-style direct file downloads) + data.illinois.gov (Socrata). Parcels are county-level.',
    bboxWgs84: [-91.51, 36.97, -87.02, 42.51],
  },
  {
    state: 'Indiana',
    abbr: 'IN',
    primaryPortalName: 'IndianaMap',
    shortName: 'IndianaMap',
    aliases: ['indianamap', 'indiana map', 'indiana gis', 'igio'],
    portalUrl: 'https://www.indianamap.org/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://www.indianamap.org'),
    secondaryPortals: [
      {
        name: 'Indiana GIS Imagery & LiDAR REST',
        url: 'https://gisdata.in.gov/server/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Standardized statewide parcels', 'Address points', 'LiDAR', 'Imagery', 'PLSS', 'Utilities'],
    ingestionNotes: 'ArcGIS Hub. Gold-standard centralized state clearinghouse.',
    bboxWgs84: [-88.10, 37.77, -84.78, 41.76],
  },
  {
    state: 'Iowa',
    abbr: 'IA',
    primaryPortalName: 'Iowa Geodata',
    shortName: 'Iowa Geodata',
    aliases: ['iowa geodata', 'iowa gis', 'isugis'],
    portalUrl: 'https://geodata.iowa.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://geodata.iowa.gov'),
    secondaryPortals: [
      {
        name: 'Iowa Orthoimagery & LiDAR Server (ISU)',
        url: 'https://ortho.gis.iastate.edu/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'partial',
    keyDatasets: ['LiDAR', 'Orthoimagery', 'PLSS', 'Boundaries', 'Environmental', 'DOT roads'],
    ingestionNotes: 'ArcGIS Hub. Centralized state enterprise portal. Parcels mostly county-hosted.',
    bboxWgs84: [-96.64, 40.37, -90.14, 43.50],
  },
  {
    state: 'Kansas',
    abbr: 'KS',
    primaryPortalName: 'Kansas Data Access & Support Center (DASC)',
    shortName: 'DASC',
    aliases: ['dasc', 'kansas gis', 'kansasgis', 'kgs gis'],
    portalUrl: 'https://hub.kansasgis.org/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://hub.kansasgis.org'),
    secondaryPortals: [
      {
        name: 'DASC Direct Catalog (KU)',
        url: 'https://www.kansasgis.org/',
        architecture: 'http-mirror',
      },
      {
        name: 'Kansas GIS Services REST',
        url: 'https://services.kansasgis.org/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels', 'NG911 address/road centerlines', 'PLSS', 'LiDAR', 'Imagery'],
    ingestionNotes: 'ArcGIS Hub + Custom Catalog hosted at KU (Kansas Geological Survey).',
    bboxWgs84: [-102.05, 36.99, -94.59, 40.00],
  },
  {
    state: 'Kentucky',
    abbr: 'KY',
    primaryPortalName: 'KyGeoportal / KyFromAbove',
    shortName: 'KyFromAbove',
    aliases: ['kyfromabove', 'ky from above', 'kygeoportal', 'kygeonet', 'kentucky gis'],
    portalUrl: 'https://kygeonet.ky.gov/',
    architecture: 'hybrid',
    catalogFeeds: [
      ...hubFeeds('https://opengisdata.ky.gov'),
    ],
    secondaryPortals: [
      {
        name: 'KyFromAbove LiDAR & Aerial Portal',
        url: 'https://kyfromabove.ky.gov/',
        architecture: 's3-custom',
        dcatFeedUrl: 'https://kyfromabove.ky.gov/api/feed/dcat-us/1.1.json',
      },
      {
        name: 'Kentucky Open GIS Data Hub',
        url: 'https://opengisdata.ky.gov/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://opengisdata.ky.gov/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'county-only',
    keyDatasets: ['High-res LiDAR/DEMs', '3-inch & 6-inch Aerial Imagery', 'Coal/geology', 'Transportation', 'Boundaries'],
    ingestionNotes: 'ArcGIS Hub + AWS S3 Open Data / ArcGIS ImageServers via kyfromabove.ky.gov.',
    bboxWgs84: [-89.57, 36.50, -81.96, 39.15],
  },
  {
    state: 'Louisiana',
    abbr: 'LA',
    primaryPortalName: 'Louisiana Atlas / LaDOTD Hub',
    shortName: 'LA Atlas',
    aliases: ['louisiana atlas', 'atlas lsu', 'lagic', 'ladotd gis', 'louisiana gis'],
    portalUrl: 'https://atlas.ga.lsu.edu/',
    architecture: 'http-mirror',
    catalogFeeds: [
      { kind: 'http-directory', url: 'https://atlas.ga.lsu.edu/', notes: 'LSU Atlas HTTP/FTP clearinghouse' },
      ...hubFeeds('https://data-ladotd.opendata.arcgis.com'),
    ],
    secondaryPortals: [
      {
        name: 'LaDOTD Open Data Hub',
        url: 'https://data-ladotd.opendata.arcgis.com/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://data-ladotd.opendata.arcgis.com/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'county-only',
    keyDatasets: ['LiDAR', 'Coastal/wetlands', 'Oil & gas wells', 'Hydrography', 'Floodplains', 'PLSS'],
    ingestionNotes: 'Legacy HTTP/FTP (LSU) + decentralized agency ArcGIS Hubs (LaDOTD, CPRA, DNR).',
    bboxWgs84: [-94.04, 28.92, -88.82, 33.02],
  },
  {
    state: 'Maine',
    abbr: 'ME',
    primaryPortalName: 'Maine GeoLibrary Data Catalog',
    shortName: 'Maine GeoLibrary',
    aliases: ['maine geolibrary', 'geolib', 'megis', 'maine gis'],
    portalUrl: 'https://www.maine.gov/geolib/catalog.html',
    architecture: 'hybrid',
    catalogFeeds: [
      ...hubFeeds('https://maine.hub.arcgis.com'),
    ],
    secondaryPortals: [
      {
        name: 'Maine GeoLibrary ArcGIS Hub',
        url: 'https://maine.hub.arcgis.com/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://maine.hub.arcgis.com/api/feed/dcat-us/1.1.json',
      },
      {
        name: 'Maine GIS REST Services',
        url: 'https://gis.maine.gov/mapservices/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Standardized statewide parcels', 'LiDAR', 'Orthoimagery', 'E911 roads/addresses', 'Wetlands'],
    ingestionNotes: 'ArcGIS Hub + Direct HTTP Downloads.',
    bboxWgs84: [-71.08, 42.97, -66.95, 47.46],
  },
  {
    state: 'Maryland',
    abbr: 'MD',
    primaryPortalName: 'Maryland iMAP',
    shortName: 'MD iMAP',
    aliases: ['md imap', 'maryland imap', 'imap', 'mdproperty view', 'maryland gis'],
    portalUrl: 'https://imap.maryland.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: [
      ...hubFeeds('https://data.imap.maryland.gov'),
    ],
    secondaryPortals: [
      {
        name: 'MD iMAP Data Catalog',
        url: 'https://data.imap.maryland.gov/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://data.imap.maryland.gov/api/feed/dcat-us/1.1.json',
      },
      {
        name: 'MD iMAP ArcGIS REST Services',
        url: 'https://mdgeodata.md.gov/imap/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels (MDProperty View)', 'LiDAR', '6-inch imagery', 'Building footprints', 'Bay/watershed data'],
    ingestionNotes: 'ArcGIS Hub. Very comprehensive state-run portal.',
    bboxWgs84: [-79.49, 37.91, -75.05, 39.72],
  },
  {
    state: 'Massachusetts',
    abbr: 'MA',
    primaryPortalName: 'MassGIS (Bureau of Geographic Information)',
    shortName: 'MassGIS',
    aliases: ['massgis', 'mass gis', 'massachusetts gis'],
    portalUrl: 'https://gis.data.mass.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://gis.data.mass.gov'),
    secondaryPortals: [
      {
        name: 'MassGIS ArcGIS Server REST',
        url: 'https://arcgisserver.digital.mass.gov/arcgisserver/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Standardized statewide tax parcels', 'Building footprints', 'LiDAR', 'Orthoimagery', 'Zoning', 'Utilities'],
    ingestionNotes: 'ArcGIS Hub + Direct Shapefile/FGDB Downloads. One of the oldest and best-maintained in the US.',
    bboxWgs84: [-73.51, 41.24, -69.93, 42.89],
  },
  {
    state: 'Michigan',
    abbr: 'MI',
    primaryPortalName: 'Michigan GIS Open Data',
    shortName: 'MI GIS',
    aliases: ['michigan gis', 'migis', 'misail', 'dtmb gis'],
    portalUrl: 'https://gis-michigan.opendata.arcgis.com/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://gis-michigan.opendata.arcgis.com'),
    secondaryPortals: [],
    isPlssState: true,
    parcelAvailability: 'partial',
    keyDatasets: ['Statewide boundaries', 'Hydrography', 'Transportation', 'State lands', 'MiSAIL Imagery', 'PLSS'],
    ingestionNotes: 'ArcGIS Hub. Centralized DTMB portal. Parcels mostly county/regional.',
    bboxWgs84: [-90.42, 41.70, -82.12, 48.31],
  },
  {
    state: 'Minnesota',
    abbr: 'MN',
    primaryPortalName: 'Minnesota Geospatial Commons',
    shortName: 'MnGeo',
    aliases: ['mngeo', 'minnesota geospatial commons', 'gisdata.mn.gov', 'minnesota gis'],
    portalUrl: 'https://gisdata.mn.gov/',
    architecture: 'ckan',
    catalogFeeds: [
      { kind: 'ckan-api', url: 'https://gisdata.mn.gov/api/3/action/package_search', notes: 'Clean CKAN v3 API for automated search' },
    ],
    secondaryPortals: [
      {
        name: 'MnGeo Image & WMS Services',
        url: 'https://imageserver.gisdata.mn.gov/cgi-bin/mncomp',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels', 'LiDAR', 'Imagery', 'PLSS', 'Wetlands', 'Soils', 'Transportation'],
    ingestionNotes: 'CKAN-based Custom Portal. Exposes a clean CKAN API for automated scraping.',
    bboxWgs84: [-97.24, 43.50, -89.49, 49.38],
  },
  {
    state: 'Mississippi',
    abbr: 'MS',
    primaryPortalName: 'MARIS (MS Automated Resource Info System)',
    shortName: 'MARIS',
    aliases: ['maris', 'mississippi gis', 'opendata.gis.ms.gov'],
    portalUrl: 'https://maris.mississippi.edu/',
    architecture: 'hybrid',
    catalogFeeds: [
      { kind: 'http-directory', url: 'https://maris.mississippi.edu/HTML/DATA/', notes: 'MARIS university data catalog' },
      ...hubFeeds('https://opendata.gis.ms.gov'),
    ],
    secondaryPortals: [
      {
        name: 'Mississippi GIS Open Data Hub',
        url: 'https://opendata.gis.ms.gov/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://opendata.gis.ms.gov/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels', 'LiDAR', 'Imagery', 'PLSS', 'Hydrography', 'Transportation'],
    ingestionNotes: 'Custom HTTP Catalog + ArcGIS Hub (opendata.gis.ms.gov).',
    bboxWgs84: [-91.66, 30.17, -88.10, 35.00],
  },
  {
    state: 'Missouri',
    abbr: 'MO',
    primaryPortalName: 'MSDIS (MO Spatial Data Information Service)',
    shortName: 'MSDIS',
    aliases: ['msdis', 'missouri gis', 'missouri spatial data'],
    portalUrl: 'https://msdis.missouri.edu/',
    architecture: 'hybrid',
    catalogFeeds: [
      { kind: 'http-directory', url: 'https://msdis-archive.missouri.edu/', notes: 'MSDIS flat-file HTTP archive' },
      ...hubFeeds('https://data-msdis.opendata.arcgis.com'),
    ],
    secondaryPortals: [
      {
        name: 'MSDIS Open Data Hub',
        url: 'https://data-msdis.opendata.arcgis.com/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://data-msdis.opendata.arcgis.com/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'county-only',
    keyDatasets: ['LiDAR', 'Imagery', 'PLSS', 'Transportation', 'Boundaries', 'Structures', 'Utilities'],
    ingestionNotes: 'HTTP Directory / File Server + ArcGIS Hub (data-msdis.opendata.arcgis.com). Very close to PASDA setup.',
    bboxWgs84: [-95.77, 35.99, -89.10, 40.61],
  },
  {
    state: 'Montana',
    abbr: 'MT',
    primaryPortalName: 'Montana State Library GIS Clearinghouse',
    shortName: 'MT Cadastral',
    aliases: ['montana cadastral', 'msl gis', 'montana gis', 'geoinfo msl'],
    portalUrl: 'https://geoinfo.msl.mt.gov/',
    architecture: 'arcgis-rest',
    catalogFeeds: [
      ...hubFeeds('https://gisservicemt.gov'),
    ],
    secondaryPortals: [
      {
        name: 'Montana GIS Services REST',
        url: 'https://gisservicemt.gov/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide standardized parcels (Montana Cadastral)', 'PLSS / GCDB', 'LiDAR', 'Imagery', 'Hydrography'],
    ingestionNotes: 'Custom Portal + ArcGIS REST. Exceptional cadastral integration.',
    bboxWgs84: [-116.05, 44.36, -104.04, 49.00],
  },
  {
    state: 'Nebraska',
    abbr: 'NE',
    primaryPortalName: 'NebraskaMAP',
    shortName: 'NebraskaMAP',
    aliases: ['nebraskamap', 'nebraska map', 'nebraska gis'],
    portalUrl: 'https://www.nebraskamap.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://www.nebraskamap.gov'),
    secondaryPortals: [
      {
        name: 'Nebraska Enterprise GIS REST',
        url: 'https://gis.ne.gov/Enterprise/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels', 'LiDAR', 'Imagery', 'PLSS', 'Natural resources', 'Transportation'],
    ingestionNotes: 'ArcGIS Hub. Aggregates state and local feeds.',
    bboxWgs84: [-104.05, 40.00, -95.31, 43.00],
  },
  {
    state: 'Nevada',
    abbr: 'NV',
    primaryPortalName: 'Nevada GeoHub / Open Data',
    shortName: 'NV GeoHub',
    aliases: ['nevada geohub', 'ndot geohub', 'keck library gis', 'nbmg gis', 'nevada gis'],
    portalUrl: 'https://geohub-ndot.hub.arcgis.com/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://geohub-ndot.hub.arcgis.com'),
    secondaryPortals: [
      {
        name: 'UNR NBMG Open Data',
        url: 'https://data-nbmg.opendata.arcgis.com/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://data-nbmg.opendata.arcgis.com/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'partial',
    keyDatasets: ['PLSS', 'Mining/geology', 'Transportation', 'State lands', 'Hydrography'],
    ingestionNotes: 'Decentralized across NDOT, Division of State Lands, and UNR (Keck Library / NBMG).',
    bboxWgs84: [-120.01, 35.00, -114.04, 42.00],
  },
  {
    state: 'New Hampshire',
    abbr: 'NH',
    primaryPortalName: 'NH GRANIT',
    shortName: 'NH GRANIT',
    aliases: ['nh granit', 'granit', 'nhgeodata', 'new hampshire gis'],
    portalUrl: 'https://www.nhgeodata.unh.edu/',
    architecture: 'hybrid',
    catalogFeeds: [
      ...hubFeeds('https://www.nhgeodata.unh.edu'),
      { kind: 'http-directory', url: 'https://www.granit.unh.edu/data/downloadfreedata/', notes: 'UNH GRANIT direct data mirror' },
    ],
    secondaryPortals: [
      {
        name: 'NH GRANIT REST Services',
        url: 'https://nhgeodata.unh.edu/nhgeodata/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels', 'LiDAR', 'Imagery', 'Conservation lands', 'Wetlands', 'Transportation'],
    ingestionNotes: 'University-hosted (UNH) HTTP + ArcGIS Hub. Very similar to PASDA in structure.',
    bboxWgs84: [-72.56, 42.70, -70.61, 45.31],
  },
  {
    state: 'New Jersey',
    abbr: 'NJ',
    primaryPortalName: 'NJGIN (NJ Geographic Information Network)',
    shortName: 'NJGIN',
    aliases: ['njgin', 'njogis', 'new jersey gis', 'nj parcels', 'mod-iv'],
    portalUrl: 'https://njogis-newjersey.opendata.arcgis.com/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://njogis-newjersey.opendata.arcgis.com'),
    secondaryPortals: [
      {
        name: 'NJ Office of GIS REST Services',
        url: 'https://maps.nj.gov/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
      {
        name: 'NJGIN Imagery & Elevation Services',
        url: 'https://img.nj.gov/imagerywms',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide standardized parcels (MOD-IV)', 'LiDAR', 'High-res leaf-off imagery', 'Wetlands', 'Flood hazard areas'],
    ingestionNotes: 'ArcGIS Hub. Strong enterprise standardization.',
    bboxWgs84: [-75.56, 38.93, -73.89, 41.36],
  },
  {
    state: 'New Mexico',
    abbr: 'NM',
    primaryPortalName: 'RGIS (Resource Geographic Information System)',
    shortName: 'RGIS',
    aliases: ['rgis', 'unm rgis', 'new mexico gis'],
    portalUrl: 'https://rgis.unm.edu/',
    architecture: 'hybrid',
    catalogFeeds: [
      { kind: 'http-directory', url: 'https://gstore.unm.edu/apps/rgis/datasets/', notes: 'UNM GSTORE / RGIS dataset API' },
    ],
    secondaryPortals: [
      {
        name: 'NM RGIS / EDAC Services',
        url: 'https://gis.ose.state.nm.us/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['PLSS', 'Statewide parcels', 'LiDAR', 'Imagery', 'Land ownership', 'Geology', 'Water rights'],
    ingestionNotes: 'University-hosted (UNM) Custom Portal (GSTORE) + REST/WMS.',
    bboxWgs84: [-109.05, 31.33, -103.00, 37.00],
  },
  {
    state: 'New York',
    abbr: 'NY',
    primaryPortalName: 'NYS GIS Clearinghouse',
    shortName: 'NYSGIS',
    aliases: ['nysgis', 'nys gis', 'ny gis', 'new york gis', 'orthos.dhses.ny.gov', 'cugir'],
    portalUrl: 'https://data.gis.ny.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://data.gis.ny.gov'),
    secondaryPortals: [
      {
        name: 'NYS Orthos & Elevation REST',
        url: 'https://orthos.dhses.ny.gov/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
      {
        name: 'NYS ITS GIS Services',
        url: 'https://gisservices.its.ny.gov/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide standardized tax parcels', 'Address points', 'Building footprints', 'LiDAR', 'Orthoimagery'],
    ingestionNotes: 'ArcGIS Hub + Direct HTTP File Downloads (gis.ny.gov).',
    bboxWgs84: [-79.76, 40.50, -71.86, 45.02],
  },
  {
    state: 'North Carolina',
    abbr: 'NC',
    primaryPortalName: 'NC OneMap',
    shortName: 'NC OneMap',
    aliases: ['nc onemap', 'nconemap', 'north carolina gis'],
    portalUrl: 'https://www.nconemap.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://www.nconemap.gov'),
    secondaryPortals: [
      {
        name: 'NC OneMap REST Services',
        url: 'https://services.nconemap.gov/secure/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Standardized statewide parcels', 'LiDAR (QL1/QL2)', 'Orthoimagery', 'Building footprints', 'Floodplains', 'Address points'],
    ingestionNotes: 'ArcGIS Hub. Premier statewide enterprise GIS.',
    bboxWgs84: [-84.32, 33.84, -75.46, 36.59],
  },
  {
    state: 'North Dakota',
    abbr: 'ND',
    primaryPortalName: 'North Dakota GIS Hub',
    shortName: 'ND GIS Hub',
    aliases: ['nd gis hub', 'ndgishub', 'north dakota gis'],
    portalUrl: 'https://www.gis.nd.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: [
      ...hubFeeds('https://gishubdata-ndgov.hub.arcgis.com'),
    ],
    secondaryPortals: [
      {
        name: 'ND GIS Hub Open Data',
        url: 'https://gishubdata-ndgov.hub.arcgis.com/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://gishubdata-ndgov.hub.arcgis.com/api/feed/dcat-us/1.1.json',
      },
      {
        name: 'ND GIS Hub Map Services',
        url: 'https://ndgishub.nd.gov/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels', 'PLSS', 'LiDAR', 'Imagery', 'Oil & gas', 'Hydrology', 'Transportation'],
    ingestionNotes: 'ArcGIS Hub. Centralized state IT portal.',
    bboxWgs84: [-104.05, 45.94, -96.55, 49.00],
  },
  {
    state: 'Ohio',
    abbr: 'OH',
    primaryPortalName: 'OGRIP / DataOhio Geoportal',
    shortName: 'OGRIP',
    aliases: ['ogrip', 'osip', 'dataohio', 'ohio gis', 'lbrs'],
    portalUrl: 'https://data.ohio.gov/',
    architecture: 'hybrid',
    catalogFeeds: [
      ...hubFeeds('https://ogrip-geohio.opendata.arcgis.com'),
    ],
    secondaryPortals: [
      {
        name: 'OGRIP GeOhio Open Data Hub',
        url: 'https://ogrip-geohio.opendata.arcgis.com/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://ogrip-geohio.opendata.arcgis.com/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['LBRS (road centerlines & address points)', 'OSIP imagery', 'LiDAR/3DEP', 'Parcels', 'PLSS'],
    ingestionNotes: 'Custom / ArcGIS Hub (das.ohio.gov/ogrip + ogrip-geohio.opendata.arcgis.com).',
    bboxWgs84: [-84.82, 38.40, -80.52, 42.33],
  },
  {
    state: 'Oklahoma',
    abbr: 'OK',
    primaryPortalName: 'OKMaps / Oklahoma GIS Clearinghouse',
    shortName: 'OKMaps',
    aliases: ['okmaps', 'oklahoma gis', 'ogi oklahoma'],
    portalUrl: 'https://okmaps.org/',
    architecture: 'arcgis-rest',
    catalogFeeds: [
      ...hubFeeds('https://data.ok.gov'),
    ],
    secondaryPortals: [
      {
        name: 'OKMaps ArcGIS REST',
        url: 'https://okmaps.org/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'county-only',
    keyDatasets: ['PLSS', 'LiDAR', 'Imagery', 'Oil & gas', 'Transportation', 'Boundaries'],
    ingestionNotes: 'Custom Portal + ArcGIS REST. Parcels mostly county-level.',
    bboxWgs84: [-103.00, 33.62, -94.43, 37.00],
  },
  {
    state: 'Oregon',
    abbr: 'OR',
    primaryPortalName: 'Oregon Spatial Data Library (GEOHub)',
    shortName: 'OR GEOHub',
    aliases: ['oregon geohub', 'ormap', 'dogami', 'oregon spatial data library', 'oregon gis'],
    portalUrl: 'https://geohub.oregon.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://geohub.oregon.gov'),
    secondaryPortals: [
      {
        name: 'Oregon Navigator REST',
        url: 'https://navigator.state.or.us/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels (ORMAP)', 'LiDAR (DOGAMI)', 'Imagery', 'Zoning', 'Hydrography', 'PLSS'],
    ingestionNotes: 'ArcGIS Hub + OSU Library Archive.',
    bboxWgs84: [-124.57, 41.99, -116.46, 46.29],
  },
  {
    state: 'Pennsylvania',
    abbr: 'PA',
    primaryPortalName: 'PASDA (Pennsylvania Spatial Data Access)',
    shortName: 'PASDA',
    aliases: ['pasda', 'pamap', 'pennmap', 'pema imagery', 'pennsylvania gis', 'pa gis'],
    portalUrl: 'https://www.pasda.psu.edu/',
    architecture: 'hybrid',
    catalogFeeds: [
      { kind: 'http-directory', url: 'https://www.pasda.psu.edu/download/', notes: 'PASDA direct FTP/HTTP download tree' },
      ...hubFeeds('https://pa-geo-data-pennmap.hub.arcgis.com'),
    ],
    secondaryPortals: [
      {
        name: 'PA GeoData / PennMap Hub',
        url: 'https://pa-geo-data-pennmap.hub.arcgis.com/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://pa-geo-data-pennmap.hub.arcgis.com/api/feed/dcat-us/1.1.json',
      },
      {
        name: 'PASDA REST Services',
        url: 'https://services.pasda.psu.edu/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
      {
        name: 'PASDA Imagery REST',
        url: 'https://imagery.pasda.psu.edu/arcgis/rest/services/pasda',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels (aggregated + county)', 'PAMAP 2ft Contours & LiDAR', 'PEMA Orthoimagery', 'PennDOT', 'DEP', 'Municipal boundaries'],
    ingestionNotes: 'HTTP/FTP File Server + ArcGIS REST (Penn State) + pa-geo-data-pennmap.hub.arcgis.com.',
    bboxWgs84: [-80.52, 39.72, -74.69, 42.27],
  },
  {
    state: 'Rhode Island',
    abbr: 'RI',
    primaryPortalName: 'RIGIS (Rhode Island Geographic Information System)',
    shortName: 'RIGIS',
    aliases: ['rigis', 'rhode island gis'],
    portalUrl: 'https://www.rigis.org/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://www.rigis.org'),
    secondaryPortals: [
      {
        name: 'RIGIS / RISP ArcGIS REST',
        url: 'https://risp.ri.gov/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels', 'LiDAR', 'Imagery', 'E911 roads/structures', 'Wetlands', 'Zoning'],
    ingestionNotes: 'ArcGIS Hub (EDC at URI + State).',
    bboxWgs84: [-71.86, 41.15, -71.12, 42.02],
  },
  {
    state: 'South Carolina',
    abbr: 'SC',
    primaryPortalName: 'SCDNR GIS / SC Revenue & Fiscal Affairs',
    shortName: 'SC GIS',
    aliases: ['scdnr gis', 'sc rfa', 'south carolina gis', 'scdot gis'],
    portalUrl: 'https://www.dnr.sc.gov/gis.html',
    architecture: 'hybrid',
    catalogFeeds: [
      ...hubFeeds('https://data-scdnr.opendata.arcgis.com'),
    ],
    secondaryPortals: [
      {
        name: 'SCDNR Open Data Hub',
        url: 'https://data-scdnr.opendata.arcgis.com/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://data-scdnr.opendata.arcgis.com/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'county-only',
    keyDatasets: ['LiDAR', 'Imagery (via SC RFA)', 'Hydrography', 'Wetlands', 'Roads'],
    ingestionNotes: 'Decentralized across SCDNR, SCDHEC, SCDOT, and SC RFA. Parcels are county-level.',
    bboxWgs84: [-83.35, 32.03, -78.54, 35.22],
  },
  {
    state: 'South Dakota',
    abbr: 'SD',
    primaryPortalName: 'South Dakota GIS Open Data Hub',
    shortName: 'SD GIS Hub',
    aliases: ['sd gis', 'sdbit gis', 'south dakota gis'],
    portalUrl: 'https://gis-south-dakota-open-data-hub-sdbit.hub.arcgis.com/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://gis-south-dakota-open-data-hub-sdbit.hub.arcgis.com'),
    secondaryPortals: [],
    isPlssState: true,
    parcelAvailability: 'partial',
    keyDatasets: ['PLSS', 'Transportation', 'Boundaries', 'Hydrography', 'Growing parcel layer'],
    ingestionNotes: 'ArcGIS Hub. Centralized state BIT portal.',
    bboxWgs84: [-104.06, 42.48, -96.44, 45.95],
  },
  {
    state: 'Tennessee',
    abbr: 'TN',
    primaryPortalName: 'TNMap Open Data Portal',
    shortName: 'TNMap',
    aliases: ['tnmap', 'tn map', 'tngis', 'tennessee gis'],
    portalUrl: 'https://tn-tnmap.opendata.arcgis.com/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://tn-tnmap.opendata.arcgis.com'),
    secondaryPortals: [
      {
        name: 'TNMap Enterprise REST',
        url: 'https://tnmap.tn.gov/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels (TN Comptroller)', 'LiDAR', 'Orthoimagery', 'Address points', 'NG911 roads'],
    ingestionNotes: 'ArcGIS Hub. Centralized STS-GIS portal.',
    bboxWgs84: [-90.31, 34.98, -81.65, 36.68],
  },
  {
    state: 'Texas',
    abbr: 'TX',
    primaryPortalName: 'TxGIO (formerly TNRIS) DataHub',
    shortName: 'TxGIO',
    aliases: ['txgio', 'tnris', 'stratmap', 'texas gis', 'texas datahub'],
    portalUrl: 'https://data.tnris.org/',
    architecture: 's3-custom',
    catalogFeeds: [
      { kind: 'tnris-api', url: 'https://api.tnris.org/api/v1/collections', notes: 'TxGIO / TNRIS JSON REST catalog API' },
      ...hubFeeds('https://gis-txdot.opendata.arcgis.com'),
    ],
    secondaryPortals: [
      {
        name: 'TxDOT Open Data Portal',
        url: 'https://gis-txdot.opendata.arcgis.com/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://gis-txdot.opendata.arcgis.com/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels (StratMap)', 'LiDAR', 'Historical & current imagery', 'Hydrography', 'Land Survey Abstracts'],
    ingestionNotes: 'Custom AWS S3-backed Web App + JSON API (api.tnris.org). Very fast bulk downloads and WMS/WMTS.',
    bboxWgs84: [-106.65, 25.84, -93.51, 36.50],
  },
  {
    state: 'Utah',
    abbr: 'UT',
    primaryPortalName: 'Utah Geospatial Resource Center (UGRC)',
    shortName: 'UGRC',
    aliases: ['ugrc', 'agrc', 'sgid', 'utah gis', 'gis.utah.gov'],
    portalUrl: 'https://gis.utah.gov/',
    architecture: 'hybrid',
    catalogFeeds: [
      ...hubFeeds('https://opendata.gis.utah.gov'),
    ],
    secondaryPortals: [
      {
        name: 'Utah SGID Open Data (ArcGIS Hub)',
        url: 'https://opendata.gis.utah.gov/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://opendata.gis.utah.gov/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide standardized parcels', 'PLSS (GCDB)', 'LiDAR', 'Imagery', 'Address points', 'Utilities'],
    ingestionNotes: 'Custom Static Site + ArcGIS Hub (opendata.gis.utah.gov). Best developer-friendly GIS portal in the US.',
    bboxWgs84: [-114.05, 36.99, -109.04, 42.00],
  },
  {
    state: 'Vermont',
    abbr: 'VT',
    primaryPortalName: 'Vermont Open Geodata Portal (VCGI)',
    shortName: 'VCGI',
    aliases: ['vcgi', 'vermont geodata', 'vermont gis'],
    portalUrl: 'https://geodata.vermont.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://geodata.vermont.gov'),
    secondaryPortals: [
      {
        name: 'VCGI Enterprise REST Services',
        url: 'https://maps.vcgi.vermont.gov/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Standardized statewide parcels', 'LiDAR', 'Orthoimagery', 'E911', 'Zoning', 'Wetlands'],
    ingestionNotes: 'ArcGIS Hub. Clean, standardized state enterprise portal.',
    bboxWgs84: [-73.44, 42.73, -71.46, 45.02],
  },
  {
    state: 'Virginia',
    abbr: 'VA',
    primaryPortalName: 'VGIN (Virginia GIS Clearinghouse)',
    shortName: 'VGIN',
    aliases: ['vgin', 'vbmp', 'virginia gis', 'vdem gis'],
    portalUrl: 'https://vgin.vdem.virginia.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://vgin.vdem.virginia.gov'),
    secondaryPortals: [
      {
        name: 'VGIN Base Map REST Services',
        url: 'https://vginmaps.vdem.virginia.gov/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Standardized statewide parcels', 'Building footprints', 'Road centerlines', 'Address points', 'VBMP imagery'],
    ingestionNotes: 'ArcGIS Hub. Quarterly aggregated base layers.',
    bboxWgs84: [-83.68, 36.54, -75.24, 39.47],
  },
  {
    state: 'Washington',
    abbr: 'WA',
    primaryPortalName: 'Washington State Geospatial Open Data Portal',
    shortName: 'WA GeoPortal',
    aliases: ['geo.wa.gov', 'washington gis', 'wadnr lidar', 'wa lidar portal'],
    portalUrl: 'https://geo.wa.gov/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://geo.wa.gov'),
    secondaryPortals: [
      {
        name: 'WA DNR LiDAR Portal',
        url: 'https://lidarportal.dnr.wa.gov/',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide standardized parcels', 'LiDAR (DNR)', 'Hydrography', 'Forest practices', 'Transportation', 'PLSS'],
    ingestionNotes: 'ArcGIS Hub + DNR/LiDAR portals.',
    bboxWgs84: [-124.85, 45.54, -116.92, 49.00],
  },
  {
    state: 'West Virginia',
    abbr: 'WV',
    primaryPortalName: 'WVGISTC (WV GIS Technical Center)',
    shortName: 'WVGISTC',
    aliases: ['wvgistc', 'mapwv', 'wvgis', 'west virginia gis'],
    portalUrl: 'https://wvgis.wvu.edu/',
    architecture: 'hybrid',
    catalogFeeds: [
      { kind: 'http-directory', url: 'https://wvgis.wvu.edu/data/data.php', notes: 'WVU flat-file clearinghouse' },
    ],
    secondaryPortals: [
      {
        name: 'MapWV ArcGIS REST Services',
        url: 'https://services.wvgis.wvu.edu/arcgis/rest/services',
        architecture: 'arcgis-rest',
      },
    ],
    isPlssState: false,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels', 'Building footprints', 'LiDAR', 'Imagery', 'Flood hazard', 'Coal/mining'],
    ingestionNotes: 'Custom HTTP Clearinghouse (WVU) + MapWV REST. Very similar to PASDA.',
    bboxWgs84: [-82.64, 37.20, -77.72, 40.64],
  },
  {
    state: 'Wisconsin',
    abbr: 'WI',
    primaryPortalName: 'GeoData@Wisconsin',
    shortName: 'GeoData@WI',
    aliases: ['geodata@wisconsin', 'geodata wisconsin', 'sco wisconsin', 'wi dnr gis', 'wisconsin gis'],
    portalUrl: 'https://geodata.wisc.edu/',
    architecture: 'geoblacklight',
    catalogFeeds: [
      { kind: 'geoblacklight', url: 'https://geodata.wisc.edu/catalog.json', notes: 'GeoBlacklight JSON search API' },
      ...hubFeeds('https://data-wi-dnr.opendata.arcgis.com'),
    ],
    secondaryPortals: [
      {
        name: 'WI DNR Open Data Hub',
        url: 'https://data-wi-dnr.opendata.arcgis.com/',
        architecture: 'arcgis-hub',
        dcatFeedUrl: 'https://data-wi-dnr.opendata.arcgis.com/api/feed/dcat-us/1.1.json',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'statewide',
    keyDatasets: ['Statewide parcels (V1–V10+ via SCO)', 'PLSS', 'LiDAR', 'Historical & WROC aerials', 'Hydrography'],
    ingestionNotes: 'GeoBlacklight / OpenGeoMetadata (UW-Madison) + data-wi-dnr.opendata.arcgis.com.',
    bboxWgs84: [-92.89, 42.49, -86.25, 47.31],
  },
  {
    state: 'Wyoming',
    abbr: 'WY',
    primaryPortalName: 'Wyoming Geospatial Hub',
    shortName: 'WyGISC',
    aliases: ['wygisc', 'wyoming geospatial hub', 'wyoming gis', 'lidar.wygisc.org'],
    portalUrl: 'https://data.geospatialhub.org/',
    architecture: 'arcgis-hub',
    catalogFeeds: hubFeeds('https://data.geospatialhub.org'),
    secondaryPortals: [
      {
        name: 'WyGISC S3 LiDAR COG Browser',
        url: 'https://lidar.wygisc.org/',
        architecture: 's3-custom',
      },
    ],
    isPlssState: true,
    parcelAvailability: 'partial',
    keyDatasets: ['PLSS', 'LiDAR (Cloud Optimized GeoTIFFs)', 'State lands', 'Wildlife', 'Geology', 'Transportation'],
    ingestionNotes: 'ArcGIS Hub + S3 Browser for LiDAR (lidar.wygisc.org).',
    bboxWgs84: [-111.06, 40.99, -104.05, 45.01],
  },
] as const;

const BY_ABBR = new Map<string, StateGisPortalEntry>(
  STATE_GIS_DIRECTORY.map(entry => [entry.abbr.toUpperCase(), entry]),
);

const BY_NAME = new Map<string, StateGisPortalEntry>(
  STATE_GIS_DIRECTORY.map(entry => [entry.state.toLowerCase(), entry]),
);

/** Look up a state/DC GIS clearinghouse entry by postal abbreviation or full state name. */
export function getStateGisPortal(stateOrAbbr?: string | null): StateGisPortalEntry | undefined {
  const raw = String(stateOrAbbr ?? '').trim();
  if (!raw) return undefined;
  if (raw.length === 2) return BY_ABBR.get(raw.toUpperCase());
  return BY_NAME.get(raw.toLowerCase());
}

/**
 * Find a state GIS portal mentioned in free text (by portal acronym like "PASDA",
 * "KyFromAbove", "NJGIN", "MassGIS", "TxGIO", or by state name / abbreviation).
 */
export function matchStatePortalInText(text: string): StateGisPortalEntry | undefined {
  const normalized = String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9@.\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return undefined;

  // 1. Check explicit portal brands / aliases first (longest alias first so
  // "new hampshire" / "west virginia" / "open data dc" win over substrings).
  const aliasPairs: Array<{ alias: string; entry: StateGisPortalEntry }> = [];
  for (const entry of STATE_GIS_DIRECTORY) {
    aliasPairs.push({ alias: entry.shortName.toLowerCase(), entry });
    for (const alias of entry.aliases) {
      aliasPairs.push({ alias: alias.toLowerCase(), entry });
    }
  }
  aliasPairs.sort((a, b) => b.alias.length - a.alias.length);
  for (const { alias, entry } of aliasPairs) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i').test(normalized)) {
      return entry;
    }
  }

  // 2. Check full state names (longest first so "West Virginia" beats "Virginia").
  const statesByLength = [...STATE_GIS_DIRECTORY].sort((a, b) => b.state.length - a.state.length);
  for (const entry of statesByLength) {
    const escaped = entry.state.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i').test(normalized)) {
      return entry;
    }
  }

  // 3. Check uppercase or bounded 2-letter postal codes when accompanied by map/gis/aerial context
  // Avoid false positives on common English prepositions ("in", "or", "me", "hi", "ok", "pa", "la", "de", "oh", "ma").
  const AMBIGUOUS_ABBRS = new Set(['IN', 'OR', 'ME', 'HI', 'OK', 'LA', 'DE', 'OH', 'MA', 'AL', 'ID', 'CO', 'MO', 'MT', 'NE', 'CT']);
  for (const entry of STATE_GIS_DIRECTORY) {
    const abbr = entry.abbr;
    if (AMBIGUOUS_ABBRS.has(abbr)) {
      // Require uppercase match in original text or explicit "<ABBR> gis/aerial/imagery/map/ortho"
      const upperMatch = new RegExp(`(?:^|[^A-Za-z])${abbr}(?:$|[^A-Za-z])`).test(text);
      const contextMatch = new RegExp(`\\b${abbr.toLowerCase()}\\s+(?:gis|aerial|ortho|orthoimagery|imagery|lidar|contours?|parcels?|clearinghouse|portal)\\b`, 'i').test(normalized);
      if (upperMatch || contextMatch) return entry;
    } else if (new RegExp(`(?:^|\\s)${abbr.toLowerCase()}(?:$|\\s)`, 'i').test(normalized)) {
      return entry;
    }
  }

  return undefined;
}

/** Check whether a WGS84 point or bbox intersects a state's approximate bounding box. */
export function isBboxNearState(
  bboxOrPoint: readonly [number, number, number, number] | { lat: number; lng: number },
  abbr: string,
  padDeg = 0.35,
): boolean {
  const entry = getStateGisPortal(abbr);
  if (!entry) return true;
  const [w, s, e, n] = entry.bboxWgs84;
  if ('lat' in bboxOrPoint) {
    return (
      bboxOrPoint.lng >= w - padDeg &&
      bboxOrPoint.lng <= e + padDeg &&
      bboxOrPoint.lat >= s - padDeg &&
      bboxOrPoint.lat <= n + padDeg
    );
  }
  const [xmin, ymin, xmax, ymax] = bboxOrPoint;
  return !(xmax < w - padDeg || xmin > e + padDeg || ymax < s - padDeg || ymin > n + padDeg);
}

/** Return all portal & feed URLs useful for live discovery in a given state. */
export function getDiscoveryPortalsForState(abbr?: string | null): string[] {
  const entry = getStateGisPortal(abbr);
  if (!entry) return [];
  const urls = new Set<string>([entry.portalUrl]);
  for (const sec of entry.secondaryPortals) urls.add(sec.url);
  return [...urls];
}
