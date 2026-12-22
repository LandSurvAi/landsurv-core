import type {
  Parcel,
  ParcelPublicRecord,
  ParcelRecordField,
  ParcelSource,
  ParcelTaxingAuthority,
  ParcelTaxInfo,
} from '../../types.ts';
import {
  lookupMontgomeryCode,
  MONTGOMERY_CODE_TABLES,
  MONTGOMERY_CODE_TABLE_VERSION,
  montgomeryRestrictCode,
  montgomeryUtilityLabels,
} from './montgomeryCodeTables.ts';

/** Assessment-rich Montgomery County parcel layer (FeatureServer/6). */
export const MONTGOMERY_LAYER6_URL =
  'https://services1.arcgis.com/kOChldNuKsox8qZD/arcgis/rest/services/Montgomery_County_Parcels/FeatureServer/6';

/** Montgomery County Tax Claim Bureau parcel search. */
export const MONTGOMERY_TAX_CLAIM_URL = 'https://webapp02.montcopa.org/taxclaim';

export const MONTGOMERY_SOURCE_LABEL = 'Montgomery County, PA Board of Assessment Appeals';

export interface MontgomeryLayer6MapOptions {
  /** Internal parcel id. Defaults to a layer-6 key derived from the PIN. */
  id?: string;
  /** ISO timestamp of the retrieval. Defaults to now. */
  fetchedAt?: string;
  /** Tax year the record is being compiled for, when known from the request. */
  taxYear?: number | null;
  /** Layer URL recorded as provenance. Defaults to the canonical layer endpoint. */
  sourceUrl?: string;
}

/** Minimal shape of an ArcGIS query response (`returnGeometry=false`). */
export interface ArcgisFeatureCollection {
  features?: Array<{ attributes?: Record<string, unknown> }>;
}

type AttrMap = Record<string, unknown>;

const MONTHS: Record<string, string> = {
  JAN: '01',
  FEB: '02',
  MAR: '03',
  APR: '04',
  MAY: '05',
  JUN: '06',
  JUL: '07',
  AUG: '08',
  SEP: '09',
  OCT: '10',
  NOV: '11',
  DEC: '12',
};

function cleanText(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text.length > 0 ? text : null;
}

function toNumber(value: unknown): number | null {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const negative = /^\(.*\)$/.test(raw);
  const cleaned = raw.replace(/[^0-9.+-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '+') return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return null;
  return negative ? -parsed : parsed;
}

function toIsoDate(value: unknown): string | null {
  const text = cleanText(value);
  if (!text) return null;

  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const numeric = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (numeric) {
    const month = numeric[1].padStart(2, '0');
    const day = numeric[2].padStart(2, '0');
    return `${numeric[3]}-${month}-${day}`;
  }

  const named = text.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (named) {
    const month = MONTHS[named[2].toUpperCase()];
    if (month) return `${named[3]}-${month}-${named[1].padStart(2, '0')}`;
  }

  return null;
}

/** Montgomery parcel ids are 12 digits; the Datalet groups them 2-2-5-2-1. */
export function formatMontgomeryParcelId(parcelId: string | null | undefined): string | null {
  const digits = String(parcelId ?? '').replace(/\D/g, '');
  if (digits.length !== 12) return null;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4, 9)}-${digits.slice(9, 11)}-${digits.slice(11)}`;
}

/** Canonical Datalet URL. `jur` is intentionally omitted; it is not required. */
export function montgomeryDataletUrl(parcelId: string, taxYear?: number | null): string {
  const base =
    'https://propertyrecords.montcopa.org/PT/Datalets/Datalet.aspx?mode=&UseSearch=no';
  const year = taxYear != null ? `&taxyr=${taxYear}` : '';
  return `${base}&pin=${encodeURIComponent(parcelId)}${year}`;
}

function uniqueNames(values: Array<string | null>): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(value);
  }
  return names;
}

function hasAnyValue(value: object): boolean {
  return Object.values(value).some(item => item != null && item !== '');
}

const MAPPED_LAYER6_KEYS = new Set([
  'TAXPIN',
  'PARCEL',
  'PARCELTYPE',
  'ALTERNATEI',
  'ALT_ID',
  'CLASS',
  'NBHD',
  'LIV_UNITS',
  'MUNI_CODE',
  'Muni_Name',
  'SCH_DIST',
  'UTIL1',
  'UTIL2',
  'UTIL3',
  'RESTRICTIO',
  'LAND_USE',
  'LAND_ACRES',
  'LAND_SF',
  'FRONTFT',
  'LOT_NO',
  'BLOCK',
  'UNIT',
  'SUBDIVISIO',
  'LEGAL1',
  'LEGAL2',
  'LEGAL3',
  'LOCATION1',
  'LOCATION2',
  'OWN1',
  'OWN2',
  'CAREOF',
  'ADDR1',
  'ADDR2',
  'ADDR3',
  'TOTAL_APPR',
  'TOTAL_ASSE',
  'EST_CO_TAX',
  'EST_MUNI_T',
  'EST_SCH_TA',
  'EST_MCCC_T',
  'SALE_DATE',
  'CONSIDERAT',
  'DEED_BOOK',
  'DEED_PAGE',
  'YEAR_BUILT',
  'STYLE',
  'BEDROOMS',
  'BATHS',
  'HALF_BATHS',
  'SFLA',
  'STORIES',
  'EXTWALL',
  'BASEMENT',
  'FUEL',
  'HEAT',
  'POOL',
  'CONDITION',
  'USE_TYPE',
  'COMM_AREA',
  'COMM_NLA',
  'FARMLAND',
  'OBYVAL',
  'STATE_TAX_',
  'STEB',
  'PROP_INFO_',
  'ASMT_CHGDA',
  'OWN_INFO_C',
  'LEGAL_CHGD',
  'DWEL_CHGDA',
  'LAND_CHGDA',
  'COMM_CHGDA',
]);

function buildFields(attributes: AttrMap): ParcelRecordField[] {
  const fields: ParcelRecordField[] = [];
  for (const [label, value] of Object.entries(attributes)) {
    if (value == null) continue;
    const text = typeof value === 'string' ? value : String(value);
    if (text.trim() === '') continue;
    fields.push({
      section: 'Layer 6',
      label,
      value: text.slice(0, 2000),
      mapped: MAPPED_LAYER6_KEYS.has(label),
    });
    if (fields.length >= 200) break;
  }
  return fields;
}

function buildAuthorities(attributes: AttrMap): ParcelTaxingAuthority[] {
  return [
    {
      name: 'County',
      kind: 'county',
      amount: toNumber(attributes.EST_CO_TAX),
    },
    {
      name: 'Montco Community College',
      kind: 'community-college',
      amount: toNumber(attributes.EST_MCCC_T),
    },
    {
      name: 'Municipality',
      kind: 'municipality',
      amount: toNumber(attributes.EST_MUNI_T),
    },
    {
      name: 'School District',
      kind: 'school-district',
      amount: toNumber(attributes.EST_SCH_TA),
    },
  ];
}

function sumAuthorities(authorities: ParcelTaxingAuthority[]): number | null {
  const amounts = authorities
    .map(authority => authority.amount)
    .filter((amount): amount is number => amount != null);
  if (amounts.length === 0) return null;
  return amounts.reduce((total, amount) => total + amount, 0);
}

/**
 * Map one Montgomery layer-6 attribute row to a Parcel. This is a pure mapper:
 * it does not fetch, cache, or mutate the input. Returns null when the row has no
 * usable parcel id.
 */
export function mapMontgomeryLayer6ToParcel(
  attributes: AttrMap | null | undefined,
  options: MontgomeryLayer6MapOptions = {},
): Parcel | null {
  if (!attributes) return null;

  const rawParcelId = cleanText(attributes.TAXPIN) ?? cleanText(attributes.PARCEL);
  if (!rawParcelId) return null;
  const parcelId = rawParcelId.replace(/[^A-Za-z0-9]/g, '');
  if (!parcelId) return null;

  const fetchedAt = options.fetchedAt ?? new Date().toISOString();
  const taxYear = options.taxYear ?? null;
  const sourceUrl = options.sourceUrl ?? MONTGOMERY_LAYER6_URL;
  const recordPageUrl = montgomeryDataletUrl(parcelId, taxYear);

  const ownerNames = uniqueNames([cleanText(attributes.OWN1), cleanText(attributes.OWN2)]);
  const owner = ownerNames.length > 0 ? ownerNames.join(' & ') : null;
  const careOf = cleanText(attributes.CAREOF);
  const mailingAddressLines = [
    cleanText(attributes.ADDR1),
    cleanText(attributes.ADDR2),
    cleanText(attributes.ADDR3),
  ].filter((line): line is string => Boolean(line));

  const taxMapId = cleanText(attributes.ALTERNATEI) ?? cleanText(attributes.ALT_ID);
  const landUseCode = cleanText(attributes.LAND_USE);
  const landUseDescription = lookupMontgomeryCode(MONTGOMERY_CODE_TABLES.landUse, landUseCode);
  const schoolDistrictCode = cleanText(attributes.SCH_DIST);
  const schoolDistrict = lookupMontgomeryCode(
    MONTGOMERY_CODE_TABLES.schoolDistrict,
    schoolDistrictCode,
  );
  const utilityCodes = [attributes.UTIL1, attributes.UTIL2, attributes.UTIL3]
    .map(cleanText)
    .filter((code): code is string => Boolean(code));
  const utilities = montgomeryUtilityLabels(attributes.UTIL1, attributes.UTIL2, attributes.UTIL3);
  const restrictCodeRaw = cleanText(attributes.RESTRICTIO);
  const restrictCode = montgomeryRestrictCode(restrictCodeRaw) ?? restrictCodeRaw;

  const acreage = toNumber(attributes.LAND_ACRES);
  const lotSizeSqFt = toNumber(attributes.LAND_SF);
  const frontageFt = toNumber(attributes.FRONTFT);
  const block = cleanText(attributes.BLOCK);
  const unit = cleanText(attributes.UNIT);
  const legalDescription = [
    cleanText(attributes.LEGAL1),
    cleanText(attributes.LEGAL2),
    cleanText(attributes.LEGAL3),
  ]
    .filter((line): line is string => Boolean(line))
    .join(' ') || null;

  const appraised = toNumber(attributes.TOTAL_APPR);
  const assessed = toNumber(attributes.TOTAL_ASSE);
  const values = {
    appraised,
    assessed,
    currency: 'USD',
  };

  const saleDate = toIsoDate(attributes.SALE_DATE);
  const salePrice = toNumber(attributes.CONSIDERAT);
  const deedBook = cleanText(attributes.DEED_BOOK);
  const deedPage = cleanText(attributes.DEED_PAGE);
  const latestSale = {
    date: saleDate,
    price: salePrice,
    book: deedBook,
    page: deedPage,
  };
  const hasSale = hasAnyValue(latestSale);

  const authorities = buildAuthorities(attributes);
  const authorityTotal = sumAuthorities(authorities);
  const taxes: ParcelTaxInfo | undefined =
    authorityTotal != null || taxYear != null
      ? {
          annual: authorityTotal,
          authorities: authorityTotal != null ? authorities : undefined,
          publishedTotal: null,
          year: taxYear,
          lienUrl: MONTGOMERY_TAX_CLAIM_URL,
        }
      : undefined;

  const characteristics: Record<string, string | number | boolean | null> = {};
  const put = (key: string, value: string | number | boolean | null) => {
    if (value != null && value !== '') characteristics[key] = value;
  };

  put('propertyClass', cleanText(attributes.CLASS));
  put('parcelType', cleanText(attributes.PARCELTYPE));
  put('municipalityCode', cleanText(attributes.MUNI_CODE));
  put('neighborhoodCode', cleanText(attributes.NBHD));
  put('livingUnits', toNumber(attributes.LIV_UNITS));
  put('landUseCode', landUseCode);
  put('schoolDistrictCode', schoolDistrictCode);
  put('utilityCodes', utilityCodes.length > 0 ? utilityCodes.join('/') : null);
  put('restrictCodeRaw', restrictCodeRaw);
  put('yearBuilt', toNumber(attributes.YEAR_BUILT));
  put('styleCode', cleanText(attributes.STYLE));
  put('bedrooms', toNumber(attributes.BEDROOMS));
  put('bathrooms', toNumber(attributes.BATHS));
  put('halfBathrooms', toNumber(attributes.HALF_BATHS));
  put('livingAreaSqFt', toNumber(attributes.SFLA));
  put('stories', toNumber(attributes.STORIES));
  put('exteriorWallCode', cleanText(attributes.EXTWALL));
  put('basementCode', cleanText(attributes.BASEMENT));
  put('fuelCode', cleanText(attributes.FUEL));
  put('heatCode', cleanText(attributes.HEAT));
  put('pool', cleanText(attributes.POOL));
  put('conditionCode', cleanText(attributes.CONDITION));
  put('useType', cleanText(attributes.USE_TYPE));
  put('commercialArea', toNumber(attributes.COMM_AREA));
  put('commercialNetLeasableArea', toNumber(attributes.COMM_NLA));
  put('farmlandValue', toNumber(attributes.FARMLAND));
  put('otherBuildingValue', toNumber(attributes.OBYVAL));
  put('stateTransferTax', toNumber(attributes.STATE_TAX_));
  put('stebCode', cleanText(attributes.STEB));
  put('landSqFt', lotSizeSqFt);
  put('propertyInfoAsOf', cleanText(attributes.PROP_INFO_));
  put('assessmentChangedAt', cleanText(attributes.ASMT_CHGDA));
  put('ownerInfoChangedAt', cleanText(attributes.OWN_INFO_C));
  put('legalChangedAt', cleanText(attributes.LEGAL_CHGD));
  put('dwellingChangedAt', cleanText(attributes.DWEL_CHGDA));
  put('landChangedAt', cleanText(attributes.LAND_CHGDA));
  put('commercialChangedAt', cleanText(attributes.COMM_CHGDA));

  const source: ParcelSource = {
    kind: 'public-record',
    label: MONTGOMERY_SOURCE_LABEL,
    url: sourceUrl,
    fetchedAt,
    note: `Montgomery County layer 6 assessment attributes; labels resolved with code table ${MONTGOMERY_CODE_TABLE_VERSION}.`,
    adapterId: 'pa-montgomery',
    taxYear,
  };

  const publicRecord: ParcelPublicRecord = {
    adapterId: 'pa-montgomery',
    strategy: 'arcgis-layer',
    sourceLabel: MONTGOMERY_SOURCE_LABEL,
    recordUrl: sourceUrl,
    state: 'PA',
    county: 'Montgomery',
    taxYear,
    retrievedAt: fetchedAt,
    status: 'ok',
    taxMapId,
    formattedParcelId: formatMontgomeryParcelId(parcelId),
    landUseCode,
    landUseDescription,
    lotSizeText: acreage != null ? `${acreage} ACRES` : null,
    frontFeet: frontageFt,
    schoolDistrict,
    utilities: utilities.length > 0 ? utilities : undefined,
    restrictCode,
    jurisdictionCode: null,
    ownerNames: ownerNames.length > 0 ? ownerNames : undefined,
    careOf,
    mailingAddressLines: mailingAddressLines.length > 0 ? mailingAddressLines : undefined,
    appraisedValue: appraised,
    assessedValue: assessed,
    taxingAuthorities: authorityTotal != null ? authorities : undefined,
    estimatedTaxTotal: authorityTotal,
    taxLienUrl: MONTGOMERY_TAX_CLAIM_URL,
    recordingDate: null,
    taxStamps: null,
    salePriceText: salePrice != null ? `$${salePrice}` : null,
    permits: [],
    appeals: [],
    links: {
      record: recordPageUrl,
      taxClaim: MONTGOMERY_TAX_CLAIM_URL,
      recorder: null,
      appeals: null,
    },
    fields: buildFields(attributes),
  };

  return {
    id: options.id ?? `montco-layer6-${parcelId}`,
    parcelId,
    owner,
    deedBook,
    deedPage,
    block,
    unit,
    deedRef: deedBook && deedPage ? `${deedBook}-${deedPage}` : deedBook ?? deedPage,
    ownerInfo:
      ownerNames.length > 0 || mailingAddressLines.length > 0 || careOf
        ? {
            name: owner,
            names: ownerNames.length > 0 ? ownerNames : undefined,
            coOwners: ownerNames.length > 1 ? ownerNames.slice(1) : undefined,
            mailingAddress: mailingAddressLines.length > 0
              ? mailingAddressLines.join(', ')
              : null,
            mailingAddressLines: mailingAddressLines.length > 0
              ? mailingAddressLines
              : undefined,
            careOf,
          }
        : undefined,
    legal: {
      description: legalDescription,
      situsAddress: [cleanText(attributes.LOCATION1), cleanText(attributes.LOCATION2)]
        .filter((line): line is string => Boolean(line))
        .join(' ') || null,
      lot: cleanText(attributes.LOT_NO),
      block,
      unit,
      subdivision: cleanText(attributes.SUBDIVISIO),
      municipality: cleanText(attributes.Muni_Name),
      county: 'Montgomery',
      state: 'PA',
      acreage,
      lotSizeSqFt,
      frontageFt,
      taxMapId,
      landUseCode,
      landUseDescription,
      schoolDistrict,
      utilities: utilities.length > 0 ? utilities : undefined,
      restrictCode,
      lotSizeText: acreage != null ? `${acreage} ACRES` : null,
    },
    values: appraised != null || assessed != null ? values : undefined,
    taxes,
    latestSale: hasSale ? latestSale : undefined,
    history: hasSale
      ? [{ ...latestSale, type: 'sale', source: MONTGOMERY_SOURCE_LABEL }]
      : undefined,
    characteristics: Object.keys(characteristics).length > 0 ? characteristics : undefined,
    attributes,
    publicRecord,
    sources: [source],
    fetchedAt,
  };
}

/** Map the first feature of an ArcGIS query response, or null when absent. */
export function mapMontgomeryLayer6ResponseToParcel(
  response: ArcgisFeatureCollection | null | undefined,
  options: MontgomeryLayer6MapOptions = {},
): Parcel | null {
  const attributes = response?.features?.[0]?.attributes;
  return attributes ? mapMontgomeryLayer6ToParcel(attributes, options) : null;
}
