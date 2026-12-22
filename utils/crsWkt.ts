/**
 * ESRI-style WKT for exported rasters.
 *
 * A GeoTIFF carries its CRS in GeoKeys, but a JPEG/PNG export relies on a
 * `.prj` sidecar. The application's projection registry stores proj4 strings,
 * not WKT, and fetching WKT from a network service would make offline exports
 * fail. proj4 parses definitions into a Proj object (angles in radians), which
 * this module converts back into the ESRI WKT that CAD and GIS read.
 */
import proj4 from 'proj4';
import { initProjections, projectionProj4Key } from './projections.ts';

const BUNDLED: Record<number, string> = {
  4326: 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433],AUTHORITY["EPSG","4326"]]',
  3857: 'PROJCS["WGS_1984_Web_Mercator_Auxiliary_Sphere",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Mercator_Auxiliary_Sphere"],PARAMETER["False_Easting",0.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",0.0],PARAMETER["Standard_Parallel_1",0.0],PARAMETER["Auxiliary_Sphere_Type",0.0],UNIT["Meter",1.0],AUTHORITY["EPSG","3857"]]',
};

interface Spheroid {
  name: string;
  a: number;
  invF: number;
}

const SPHEROIDS: Record<string, Spheroid> = {
  wgs84: { name: 'WGS_1984', a: 6378137, invF: 298.257223563 },
  grs80: { name: 'GRS_1980', a: 6378137, invF: 298.257222101 },
  grs67: { name: 'GRS_1967', a: 6378160, invF: 298.247167427 },
  clrk66: { name: 'Clarke_1866', a: 6378206.4, invF: 294.9786982 },
  clrk80: { name: 'Clarke_1880_RGS', a: 6378249.145, invF: 293.465 },
  bessel: { name: 'Bessel_1841', a: 6377397.155, invF: 299.1528128 },
  airy: { name: 'Airy_1830', a: 6377563.396, invF: 299.3249646 },
  intl: { name: 'International_1924', a: 6378388, invF: 297 },
  krass: { name: 'Krassovsky_1940', a: 6378245, invF: 298.3 },
};

interface DatumInfo {
  geogcs: string;
  datum: string;
  ellps: string;
}

const DATUMS: Record<string, DatumInfo> = {
  wgs84: { geogcs: 'GCS_WGS_1984', datum: 'D_WGS_1984', ellps: 'wgs84' },
  nad83: { geogcs: 'GCS_North_American_1983', datum: 'D_North_American_1983', ellps: 'grs80' },
  nad27: { geogcs: 'GCS_North_American_1927', datum: 'D_North_American_1927', ellps: 'clrk66' },
  etrs89: { geogcs: 'GCS_ETRS_1989', datum: 'D_ETRS_1989', ellps: 'grs80' },
  gda94: { geogcs: 'GCS_GDA_1994', datum: 'D_GDA_1994', ellps: 'grs80' },
  gda2020: { geogcs: 'GCS_GDA2020', datum: 'D_GDA2020', ellps: 'grs80' },
  osgb36: { geogcs: 'GCS_OSGB_1936', datum: 'D_OSGB_1936', ellps: 'airy' },
  ed50: { geogcs: 'GCS_European_1950', datum: 'D_European_1950', ellps: 'intl' },
};

interface ProjLike {
  projName?: string;
  lat0?: number;
  lat1?: number;
  lat2?: number;
  long0?: number;
  lat_ts?: number;
  x0?: number;
  y0?: number;
  k0?: number;
  alpha?: number;
  gamma?: number;
  zone?: number;
  utmSouth?: boolean;
  datumCode?: string;
  ellps?: string;
  units?: string;
  to_meter?: number;
  a?: number;
  b?: number;
  rf?: number;
}

const DEG = 180 / Math.PI;
const degrees = (radians: number | undefined): number | undefined =>
  typeof radians === 'number' && Number.isFinite(radians) ? radians * DEG : undefined;

const wktNumber = (value: number): string => {
  if (!Number.isFinite(value)) return '0.0';
  if (Number.isInteger(value)) return `${value}.0`;
  return String(value);
};

const param = (name: string, value: number | undefined): string | null =>
  value == null ? null : `PARAMETER["${name}",${wktNumber(value)}]`;

const spheroidFor = (definition: ProjLike, fallbackEllps: string): Spheroid => {
  const key = (definition.ellps ?? fallbackEllps).toLowerCase();
  const base = SPHEROIDS[key] ?? SPHEROIDS.wgs84;
  const a = definition.a ?? base.a;
  const b = definition.b;
  const rf = definition.rf;
  const invF = rf ?? (b && b !== a ? a / (a - b) : base.invF);
  return { name: base.name, a, invF };
};

const geogcs = (datum: DatumInfo, spheroid: Spheroid): string =>
  `GEOGCS["${datum.geogcs}",DATUM["${datum.datum}",SPHEROID["${spheroid.name}",${wktNumber(spheroid.a)},${wktNumber(spheroid.invF)}]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]`;

const linearUnit = (definition: ProjLike): { name: string; factor: number } => {
  const units = definition.units;
  const toMeter = definition.to_meter;
  if (units === 'us-ft') return { name: 'Foot_US', factor: 0.3048006096012192 };
  if (units === 'ft') return { name: 'Foot', factor: 0.3048 };
  if (units === 'km') return { name: 'Kilometer', factor: 1000 };
  if (toMeter != null) {
    if (Math.abs(toMeter - 0.3048006096012192) < 1e-12) return { name: 'Foot_US', factor: toMeter };
    if (Math.abs(toMeter - 0.3048) < 1e-9) return { name: 'Foot', factor: toMeter };
    return { name: 'User_Defined', factor: toMeter };
  }
  return { name: 'Meter', factor: 1 };
};

interface ProjectionWkt {
  name: string;
  params: Array<string | null>;
}

const projectionFor = (definition: ProjLike): ProjectionWkt | null => {
  const proj = definition.projName ?? '';
  const x0 = definition.x0;
  const y0 = definition.y0;
  const lon0 = degrees(definition.long0);
  const lat0 = degrees(definition.lat0);
  const lat1 = degrees(definition.lat1);
  const lat2 = degrees(definition.lat2);
  const latTs = degrees(definition.lat_ts);
  const k = definition.k0;
  const alpha = degrees(definition.alpha);
  const gamma = degrees(definition.gamma);

  switch (proj) {
    case 'tmerc':
      return {
        name: 'Transverse_Mercator',
        params: [
          param('False_Easting', x0),
          param('False_Northing', y0),
          param('Central_Meridian', lon0),
          param('Scale_Factor', k),
          param('Latitude_Of_Origin', lat0),
        ],
      };
    case 'utm': {
      const zone = definition.zone ?? 1;
      return {
        name: 'Transverse_Mercator',
        params: [
          param('False_Easting', 500000),
          param('False_Northing', definition.utmSouth ? 10000000 : 0),
          param('Central_Meridian', lon0 ?? zone * 6 - 183),
          param('Scale_Factor', k ?? 0.9996),
          param('Latitude_Of_Origin', lat0 ?? 0),
        ],
      };
    }
    case 'lcc':
      return {
        name: 'Lambert_Conformal_Conic',
        params: [
          param('False_Easting', x0),
          param('False_Northing', y0),
          param('Central_Meridian', lon0),
          param('Standard_Parallel_1', lat1),
          param('Standard_Parallel_2', lat2),
          param('Scale_Factor', lat2 == null ? k : undefined),
          param('Latitude_Of_Origin', lat0),
        ],
      };
    case 'aea':
      return {
        name: 'Albers',
        params: [
          param('False_Easting', x0),
          param('False_Northing', y0),
          param('Central_Meridian', lon0),
          param('Standard_Parallel_1', lat1),
          param('Standard_Parallel_2', lat2),
          param('Latitude_Of_Origin', lat0),
        ],
      };
    case 'merc':
      return {
        name: 'Mercator',
        params: [
          param('False_Easting', x0),
          param('False_Northing', y0),
          param('Central_Meridian', lon0),
          param('Standard_Parallel_1', latTs ?? lat1),
        ],
      };
    case 'stere':
      return {
        name: Math.abs(lat0 ?? 0) > 89.5 ? 'Polar_Stereographic' : 'Stereographic',
        params: [
          param('False_Easting', x0),
          param('False_Northing', y0),
          param('Central_Meridian', lon0),
          param('Scale_Factor', k),
          param('Latitude_Of_Origin', lat0),
        ],
      };
    case 'laea':
      return {
        name: 'Lambert_Azimuthal_Equal_Area',
        params: [
          param('False_Easting', x0),
          param('False_Northing', y0),
          param('Central_Meridian', lon0),
          param('Latitude_Of_Origin', lat0),
        ],
      };
    case 'poly':
      return {
        name: 'Polyconic',
        params: [
          param('False_Easting', x0),
          param('False_Northing', y0),
          param('Central_Meridian', lon0),
          param('Latitude_Of_Origin', lat0),
        ],
      };
    case 'omerc':
      if (alpha == null) return null;
      return {
        name: 'Hotine_Oblique_Mercator_Azimuth_Center',
        params: [
          param('False_Easting', x0),
          param('False_Northing', y0),
          param('Longitude_Of_Center', lon0),
          param('Latitude_Of_Origin', lat0),
          param('Azimuth', alpha),
          param('Scale_Factor', k),
          param('Rectified_Grid_Angle', gamma ?? alpha),
        ],
      };
    default:
      return null;
  }
};

/**
 * ESRI WKT for an EPSG code, built from the same proj4 definition the drawing
 * uses. Returns null when the projection family cannot be described safely;
 * callers then omit the `.prj` instead of writing a wrong one.
 */
export function crsWktForEpsg(epsg: number, authorityEpsg: number | null = epsg): string | null {
  if (!Number.isFinite(epsg)) return null;
  const bundled = BUNDLED[epsg];
  if (bundled) return bundled;

  initProjections();
  let definition: ProjLike | undefined;
  try {
    definition = proj4.defs(projectionProj4Key(epsg)) as ProjLike | undefined;
  } catch {
    return null;
  }
  if (!definition) return null;

  const datumKey = (definition.datumCode ?? '').toLowerCase();
  const datum = DATUMS[datumKey] ?? {
    geogcs: 'GCS_Unknown',
    datum: 'D_Unknown',
    ellps: definition.ellps?.toLowerCase() ?? 'wgs84',
  };
  const spheroid = spheroidFor(definition, datum.ellps);

  if (definition.projName === 'longlat' || definition.projName === 'latlong') {
    return geogcs(datum, spheroid);
  }

  const projection = projectionFor(definition);
  if (!projection) return null;
  const unit = linearUnit(definition);
  const parameters = projection.params.filter((entry): entry is string => Boolean(entry));
  const name = authorityEpsg != null
    ? `${datum.geogcs.replace(/^GCS_/, '')}_${projection.name}_EPSG_${authorityEpsg}`
    : `${datum.geogcs.replace(/^GCS_/, '')}_${projection.name}_SPCS83_${epsg}`;
  return [
    `PROJCS["${name}",`,
    geogcs(datum, spheroid),
    `,PROJECTION["${projection.name}"]`,
    ...parameters.map(entry => `,${entry}`),
    `,UNIT["${unit.name}",${wktNumber(unit.factor)}]`,
    authorityEpsg != null ? `,AUTHORITY["EPSG","${authorityEpsg}"]]` : ']',
  ].join('');
}
