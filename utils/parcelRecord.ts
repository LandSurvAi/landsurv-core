import type {
  Parcel,
  ParcelBoundary,
  ParcelHistoryEvent,
  ParcelLegalInfo,
  ParcelOwnerInfo,
  ParcelSaleInfo,
  ParcelSource,
  ParcelTaxInfo,
  ParcelValueInfo,
} from '../types.ts';

type AttrMap = Record<string, unknown>;
type AttrScalar = string | number | boolean | null;

const normKey = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]/g, '');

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
  const negative = /^\(.*\)$/.test(raw);
  const cleaned = raw.replace(/[^0-9.+-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '+') return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return null;
  return negative ? -parsed : parsed;
}

function toBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  const text = cleanText(value)?.toLowerCase();
  if (!text) return null;
  if (/^(y|yes|true|paid|current|active)$/.test(text)) return true;
  if (/^(n|no|false|unpaid|delinquent|inactive)$/.test(text)) return false;
  return null;
}

function entries(attrs: AttrMap): Array<[string, unknown, string]> {
  return Object.entries(attrs).map(([key, value]) => [key, value, normKey(key)]);
}

function pickRaw(
  attrs: AttrMap,
  names: string[],
  patterns: RegExp[] = [],
  exclude: RegExp[] = [],
): unknown {
  const exact = new Set(names.map(normKey));
  const all = entries(attrs);
  for (const [, value, key] of all) {
    if (!exact.has(key)) continue;
    if (value != null && String(value).trim() !== '') return value;
  }
  for (const [, value, key] of all) {
    if (exclude.some(re => re.test(key))) continue;
    if (!patterns.some(re => re.test(key))) continue;
    if (value != null && String(value).trim() !== '') return value;
  }
  return null;
}

function pickText(attrs: AttrMap, names: string[], patterns: RegExp[] = [], exclude: RegExp[] = []): string | null {
  return cleanText(pickRaw(attrs, names, patterns, exclude));
}

function pickNumber(attrs: AttrMap, names: string[], patterns: RegExp[] = [], exclude: RegExp[] = []): number | null {
  return toNumber(pickRaw(attrs, names, patterns, exclude));
}

function hasValue(group: object | undefined | null): boolean {
  if (!group) return false;
  return Object.values(group).some(value => value != null && value !== '');
}

function mergeGroup<T extends object>(primary: T | undefined, fallback: T | undefined): T | undefined {
  if (!primary) return fallback;
  if (!fallback) return primary;
  const merged = { ...fallback, ...primary } as Record<string, unknown>;
  for (const [key, value] of Object.entries(fallback)) {
    if (merged[key] == null || merged[key] === '') merged[key] = value;
  }
  return merged as T;
}

function historyKey(event: ParcelHistoryEvent): string {
  return [
    event.date ?? '',
    event.price ?? '',
    event.book ?? '',
    event.page ?? '',
    event.type ?? '',
    event.grantor ?? '',
    event.grantee ?? '',
  ].join('|').toLowerCase();
}

function mergeHistory(
  primary: ParcelHistoryEvent[] | undefined,
  fallback: ParcelHistoryEvent[] | undefined,
): ParcelHistoryEvent[] | undefined {
  const merged = [...(primary ?? []), ...(fallback ?? [])];
  if (merged.length === 0) return undefined;
  const seen = new Set<string>();
  return merged.filter(event => {
    const key = historyKey(event);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function parseHistory(attrs: AttrMap): ParcelHistoryEvent[] {
  const raw = pickRaw(
    attrs,
    ['SALE_HISTORY', 'SALES_HISTORY', 'OWNERSHIP_HISTORY', 'TRANSFER_HISTORY', 'DEED_HISTORY', 'HISTORY'],
    [/(?:sale|sales|ownership|transfer|deed).*history/, /history.*(?:sale|owner|transfer|deed)/],
    [/tax.*history/],
  );
  let rows: unknown[] = [];
  if (Array.isArray(raw)) rows = raw;
  else if (typeof raw === 'string' && /^\[/.test(raw.trim())) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) rows = parsed;
    } catch {
      // A non-JSON history string is retained in the raw attributes.
    }
  }
  const events: ParcelHistoryEvent[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const record = row as AttrMap;
    const event: ParcelHistoryEvent = {
      type: 'sale',
      date: pickText(record, ['SALE_DATE', 'DATE', 'TRANSFER_DATE', 'RECORDED_DATE'], [/date/]),
      price: pickNumber(record, ['SALE_PRICE', 'PRICE', 'CONSIDERATION', 'AMOUNT'], [/price|consideration|amount/]),
      grantor: pickText(record, ['GRANTOR', 'SELLER', 'PRIOR_OWNER'], [/grantor|seller|priorowner/]),
      grantee: pickText(record, ['GRANTEE', 'BUYER', 'OWNER'], [/grantee|buyer|owner/]),
      book: pickText(record, ['BOOK', 'DEED_BOOK', 'BOOK_NO'], [/book/]),
      page: pickText(record, ['PAGE', 'DEED_PAGE', 'PAGE_NO'], [/page/]),
      instrument: pickText(record, ['INSTRUMENT', 'DOC_TYPE', 'DEED_TYPE'], [/instrument|doctype|deedtype/]),
      notes: pickText(record, ['NOTES', 'NOTE', 'REMARKS'], [/note|remark/]),
    };
    if (hasValue(event)) events.push(event);
  }
  return events;
}

export interface ExtractedParcelData {
  owner: string | null;
  ownerInfo?: ParcelOwnerInfo;
  legal?: ParcelLegalInfo;
  values?: ParcelValueInfo;
  taxes?: ParcelTaxInfo;
  latestSale?: ParcelSaleInfo;
  history?: ParcelHistoryEvent[];
  characteristics?: Record<string, AttrScalar>;
}

/**
 * Map the many field names counties use into one stable Parcel vocabulary.
 * Unknown fields are never discarded — the raw attributes stay on the record.
 */
export function extractParcelData(attrs: AttrMap): ExtractedParcelData {
  const owner1 = pickText(
    attrs,
    ['OWNER', 'OWNER1', 'OWN1', 'OWNER_NAME', 'OWNERNAME', 'TAXPAYER', 'TAX_NAME', 'NAME1', 'FULL_OWNER', 'PRIMARY_OWNER'],
    [/^owner$/, /^owner1$/, /^own1$/, /^ownername$/, /^taxpayer$/, /^taxname$/, /^primaryowner$/],
    [/mail|address|city|state|zip|phone|email|careof/],
  );
  const owner2 = pickText(
    attrs,
    ['OWNER2', 'OWN2', 'OWNER_NAME2', 'NAME2', 'TAXPAYER2', 'CO_OWNER', 'COOWNER'],
    [/^owner2$/, /^own2$/, /^owner.*2$/, /^coowner$/],
    [/mail|address|city|state|zip|phone|email/],
  );
  const ownerParts = [owner1, owner2].filter((value): value is string => Boolean(value));
  const owner = ownerParts.length > 0
    ? ownerParts.filter((value, index) => ownerParts.indexOf(value) === index).join(' & ')
    : null;

  const mailingAddress = pickText(
    attrs,
    ['OWNER_MAIL_ADDR', 'OWNER_MAILING_ADDRESS', 'OWNER_ADDRESS', 'MAILING_ADDRESS', 'MAIL_ADDR', 'MAILADDR', 'TAXPAYER_ADDRESS'],
    [/owner.*mail/, /mailing.*address/, /mail.*addr/, /taxpayer.*address/],
    [/city$|state$|zip$|country$/],
  );
  const mailingCity = pickText(attrs, ['OWNER_MAIL_CITY', 'MAIL_CITY'], [/mail.*city/]);
  const mailingState = pickText(attrs, ['OWNER_MAIL_STATE', 'MAIL_STATE'], [/mail.*state/]);
  const mailingZip = pickText(attrs, ['OWNER_MAIL_ZIP', 'MAIL_ZIP', 'OWNER_MAIL_ZIPCODE'], [/mail.*zip/]);
  const mailingFull = [mailingAddress, mailingCity, mailingState, mailingZip]
    .filter((value): value is string => Boolean(value))
    .join(', ') || null;

  const situsAddress = pickText(
    attrs,
    ['SITE_ADDRESS', 'SITUS_ADDRESS', 'PROPERTY_ADDRESS', 'PROP_ADDRESS', 'PROP_ADDR', 'SITUS', 'LOCATION_ADDRESS', 'ADDRESS'],
    [/^situs$/, /^siteaddr/, /property.*addr/, /prop.*addr/, /location.*addr/],
    [/owner|mail|taxpayer/],
  );

  const legalDescription = pickText(
    attrs,
    ['LEGAL_DESCRIPTION', 'LEGAL_DESC', 'LEGALDESC', 'LEGAL', 'LEGALDESCRIPTION', 'PROP_DESC', 'PROPERTY_DESCRIPTION'],
    [/legal.*desc/, /^legal$/, /property.*desc/],
  );
  const lot = pickText(attrs, ['LOT', 'LOT_NO', 'LOTNUM'], [/^lot$/, /^lotno$/, /^lotnum$/]);
  const block = pickText(attrs, ['BLOCK', 'BLOCK_NO', 'BLK'], [/^block$/, /^blk$/]);
  const unit = pickText(attrs, ['UNIT', 'UNIT_NO', 'UNT'], [/^unit$/, /^unt$/]);
  const subdivision = pickText(
    attrs,
    ['SUBDIVISION', 'SUBDIV', 'SUBDIV_NAME', 'PLAT', 'PLAT_NAME', 'ADDITION'],
    [/subdiv/, /^plat/, /^addition$/],
  );
  const municipality = pickText(attrs, ['MUNICIPALITY', 'MUNICIPALITY_NAME', 'TOWNSHIP', 'BOROUGH', 'CITY'], [/municipal/, /township/, /borough/]);
  const county = pickText(attrs, ['COUNTY', 'COUNTY_NAME'], [/^county/]);
  const state = pickText(attrs, ['STATE', 'STATE_ABBR', 'ST'], [/^state$/]);
  const zoning = pickText(attrs, ['ZONING', 'ZONE', 'ZONING_CODE', 'ZONECODE'], [/zon/]);
  const acreage = pickNumber(
    attrs,
    ['ACRES', 'ACREAGE', 'GROSS_ACRES', 'DEEDED_ACRES', 'CALC_ACRES', 'LOT_ACREAGE', 'TOTAL_ACRES'],
    [/acre/],
    [/owner|mail/],
  );
  const lotSizeSqFt = pickNumber(attrs, ['LOT_SIZE', 'LOT_SQFT', 'LOT_AREA', 'SQUARE_FEET', 'SQFT'], [/lot.*(?:size|sq|area)/, /sq.*(?:ft|feet)/]);
  const frontageFt = pickNumber(attrs, ['FRONTAGE', 'FRONTAGE_FT', 'ROAD_FRONTAGE'], [/frontage/]);

  const legal: ParcelLegalInfo = {
    description: legalDescription,
    situsAddress,
    lot,
    block,
    unit,
    subdivision,
    municipality,
    county,
    state,
    zoning,
    acreage,
    lotSizeSqFt,
    frontageFt,
  };

  const assessed = pickNumber(
    attrs,
    ['ASSESSED_VALUE', 'ASSESSED', 'TOTAL_ASSESSED', 'TOTAL_ASSESSED_VALUE', 'CAMA_ASSESSED', 'CNT_ASSESSED'],
    [/assessed(?:value|total)?/, /totalassessed/],
    [/land|improvement|building|bldg/],
  );
  const assessedLand = pickNumber(attrs, ['LAND_VALUE', 'LAND_ASSESSED', 'ASSESSED_LAND', 'LANDVAL', 'LAND_VALUE_ASSESSED'], [/land.*(?:value|assessed)/], [/improvement|building|bldg/]);
  const assessedImprovement = pickNumber(
    attrs,
    ['IMPROVEMENT_VALUE', 'IMPR_VALUE', 'BUILDING_VALUE', 'BLDG_VALUE', 'ASSESSED_IMPROVEMENT'],
    [/(?:improvement|building|bldg|impr).*(?:value|assessed)/],
  );
  const market = pickNumber(attrs, ['MARKET_VALUE', 'FAIR_MARKET_VALUE', 'FULL_MARKET_VALUE', 'MARKET'], [/market.*value/, /^market$/]);
  const appraised = pickNumber(attrs, ['APPRAISED_VALUE', 'APPRAISED', 'JUST_VALUE', 'CASH_VALUE'], [/apprais/, /justvalue/, /cashvalue/]);
  const taxable = pickNumber(attrs, ['TAXABLE_VALUE', 'TAXABLE', 'NET_VALUE', 'NET_ASSESSED'], [/taxable/, /net.*value/]);
  const totalValue = pickNumber(attrs, ['TOTAL_VALUE', 'TOTAL_MARKET_VALUE', 'TOTAL_APPRAISED_VALUE', 'TOTAL_PROPERTY_VALUE'], [/total.*(?:value|appraised)/]);
  const assessmentYear = pickNumber(attrs, ['ASSESSMENT_YEAR', 'ASSESS_YEAR', 'VALUE_YEAR', 'TAX_YEAR'], [/assess.*year/, /value.*year/]);
  const values: ParcelValueInfo = {
    assessed,
    assessedLand,
    assessedImprovement,
    market,
    appraised,
    taxable,
    total: totalValue,
    currency: 'USD',
    assessmentYear,
  };

  const annualTax = pickNumber(
    attrs,
    ['ANNUAL_TAX', 'TAX_AMOUNT', 'TOTAL_TAX', 'TAXES', 'TAX_DUE', 'TAX_TOTAL', 'CURRENT_TAX'],
    [/annual.*tax/, /tax.*amount/, /total.*tax/, /^taxes?$/, /tax.*due/],
    [/year|rate|status|code/],
  );
  const amountDue = pickNumber(attrs, ['AMOUNT_DUE', 'BALANCE_DUE', 'TAX_BALANCE', 'DELINQUENT_AMOUNT', 'TAX_AMOUNT_DUE'], [/amount.*due/, /balance.*due/, /delinquent.*amount/]);
  const taxYear = pickNumber(attrs, ['TAX_YEAR', 'TAXES_YEAR', 'CURRENT_TAX_YEAR'], [/tax.*year/]);
  const taxStatus = pickText(attrs, ['TAX_STATUS', 'TAXES_STATUS', 'PAYMENT_STATUS'], [/tax.*status/, /payment.*status/]);
  const paid = toBoolean(pickRaw(attrs, ['TAX_PAID', 'PAID', 'TAXES_PAID'], [/tax.*paid/, /^paid$/]));
  const paidDate = pickText(attrs, ['TAX_PAID_DATE', 'PAID_DATE', 'PAYMENT_DATE'], [/paid.*date/, /payment.*date/]);
  const taxRate = pickNumber(attrs, ['TAX_RATE', 'MILLAGE', 'MILL_RATE', 'TAX_RATE_PER_100'], [/tax.*rate/, /millage/, /mill.*rate/]);
  const taxes: ParcelTaxInfo = {
    annual: annualTax,
    amountDue,
    year: taxYear,
    status: taxStatus,
    paid,
    paidDate,
    rate: taxRate,
  };

  const saleDate = pickText(attrs, ['SALE_DATE', 'LAST_SALE_DATE', 'TRANSFER_DATE', 'DEED_DATE', 'RECORDED_DATE'], [/sale.*date/, /transfer.*date/, /deed.*date/, /recorded.*date/]);
  const salePrice = pickNumber(attrs, ['SALE_PRICE', 'SALES_PRICE', 'LAST_SALE_PRICE', 'CONSIDERATION', 'TRANSFER_PRICE', 'PRICE'], [/sale.*price/, /sales.*price/, /consideration/, /transfer.*price/, /^price$/]);
  const grantor = pickText(attrs, ['GRANTOR', 'SELLER', 'PRIOR_OWNER'], [/grantor/, /seller/, /prior.*owner/]);
  const grantee = pickText(attrs, ['GRANTEE', 'BUYER'], [/grantee/, /buyer/]);
  const saleBook = pickText(attrs, ['SALE_BOOK', 'DEED_BOOK', 'BOOK'], [/sale.*book/, /deed.*book/, /^book$/]);
  const salePage = pickText(attrs, ['SALE_PAGE', 'DEED_PAGE', 'PAGE'], [/sale.*page/, /deed.*page/, /^page$/]);
  const instrument = pickText(attrs, ['INSTRUMENT', 'DOC_TYPE', 'DEED_TYPE', 'TRANSFER_TYPE'], [/instrument/, /doc.*type/, /deed.*type/, /transfer.*type/]);
  const latestSale: ParcelSaleInfo = {
    date: saleDate,
    price: salePrice,
    grantor,
    grantee,
    book: saleBook,
    page: salePage,
    instrument,
  };

  const characteristicEntries: Array<[string, AttrScalar]> = [];
  const addCharacteristic = (key: string, names: string[], patterns: RegExp[] = []) => {
    const text = pickText(attrs, names, patterns);
    if (text != null) characteristicEntries.push([key, text]);
  };
  addCharacteristic('propertyClass', ['PROPERTY_CLASS', 'PROP_CLASS', 'CLASS'], [/property.*class/, /^class$/]);
  addCharacteristic('useCode', ['USE_CODE', 'LAND_USE_CODE', 'PROP_USE'], [/use.*code/, /land.*use/]);
  addCharacteristic('landUse', ['LAND_USE', 'PROPERTY_USE', 'USE_DESCRIPTION'], [/land.*use/, /property.*use/]);
  addCharacteristic('yearBuilt', ['YEAR_BUILT', 'YR_BUILT', 'BUILT_YEAR'], [/year.*built/, /yr.*built/]);
  addCharacteristic('livingArea', ['LIVING_AREA', 'LIVING_SQFT', 'BLDG_SQFT', 'GROSS_LIVING_AREA'], [/living.*(?:area|sq)/, /bldg.*sq/]);
  addCharacteristic('bedrooms', ['BEDROOMS', 'BEDS', 'BEDROOM_COUNT'], [/bedroom/, /^beds?$/]);
  addCharacteristic('bathrooms', ['BATHROOMS', 'BATHS', 'BATHROOM_COUNT'], [/bathroom/, /^baths?$/]);
  addCharacteristic('stories', ['STORIES', 'STORY_COUNT'], [/stories/, /story.*count/]);
  addCharacteristic('garage', ['GARAGE', 'GARAGE_TYPE'], [/garage/]);
  addCharacteristic('frontage', ['FRONTAGE', 'ROAD_FRONTAGE'], [/frontage/]);
  addCharacteristic('depth', ['DEPTH', 'LOT_DEPTH'], [/^depth$/, /lot.*depth/]);

  const ownerInfo: ParcelOwnerInfo = {
    name: owner,
    coOwners: owner2 && owner1 ? [owner2] : undefined,
    mailingAddress: mailingFull,
  };

  return {
    owner,
    ownerInfo: hasValue(ownerInfo) ? ownerInfo : undefined,
    legal: hasValue(legal) ? legal : undefined,
    values: hasValue(values) ? values : undefined,
    taxes: hasValue(taxes) ? taxes : undefined,
    latestSale: hasValue(latestSale) ? latestSale : undefined,
    history: parseHistory(attrs),
    characteristics: characteristicEntries.length > 0 ? Object.fromEntries(characteristicEntries) : undefined,
  };
}

function saleFromRecord(
  data: ExtractedParcelData,
  deedBook?: string | null,
  deedPage?: string | null,
): ParcelSaleInfo | undefined {
  const sale: ParcelSaleInfo = {
    date: data.latestSale?.date ?? null,
    price: data.latestSale?.price ?? null,
    grantor: data.latestSale?.grantor ?? null,
    grantee: data.latestSale?.grantee ?? null,
    book: data.latestSale?.book ?? deedBook ?? null,
    page: data.latestSale?.page ?? deedPage ?? null,
    instrument: data.latestSale?.instrument ?? null,
  };
  return hasValue(sale) ? sale : undefined;
}

export interface BuildParcelRecordInput {
  id: string;
  parcelId?: string | null;
  owner?: string | null;
  deedBook?: string | null;
  deedPage?: string | null;
  block?: string | null;
  unit?: string | null;
  deedRef?: string | null;
  boundary?: ParcelBoundary;
  attributes?: AttrMap;
  enrichmentAttributes?: AttrMap;
  source: ParcelSource;
  fetchedAt?: string;
}

export function buildParcelRecord(input: BuildParcelRecordInput): Parcel {
  const attributes = input.attributes ?? {};
  const enrichmentAttributes = input.enrichmentAttributes ?? {};
  const combined = { ...enrichmentAttributes, ...attributes };
  const data = extractParcelData(combined);
  const explicitOwner = cleanText(input.owner);
  const owner = data.owner && (!explicitOwner || data.owner.includes(explicitOwner))
    ? data.owner
    : explicitOwner ?? data.owner;
  const record: Parcel = {
    id: input.id,
    parcelId: cleanText(input.parcelId),
    owner,
    deedBook: cleanText(input.deedBook) ?? data.latestSale?.book ?? null,
    deedPage: cleanText(input.deedPage) ?? data.latestSale?.page ?? null,
    block: cleanText(input.block) ?? data.legal?.block ?? null,
    unit: cleanText(input.unit) ?? data.legal?.unit ?? null,
    deedRef: cleanText(input.deedRef),
    boundary: input.boundary,
    ownerInfo: data.ownerInfo
      ? { ...data.ownerInfo, name: owner }
      : owner ? { name: owner } : undefined,
    legal: data.legal,
    values: data.values,
    taxes: data.taxes,
    latestSale: saleFromRecord(data, input.deedBook, input.deedPage),
    history: data.history && data.history.length > 0
      ? data.history
      : (data.latestSale && hasValue(data.latestSale)
        ? [{ ...data.latestSale, type: 'sale', source: input.source.label }]
        : undefined),
    characteristics: data.characteristics,
    attributes,
    enrichmentAttributes: Object.keys(enrichmentAttributes).length > 0 ? enrichmentAttributes : undefined,
    sources: [input.source],
    fetchedAt: input.fetchedAt ?? new Date().toISOString(),
  };
  return record;
}

function sameSource(a: ParcelSource, b: ParcelSource): boolean {
  return (a.url && b.url && a.url.toLowerCase() === b.url.toLowerCase())
    || (a.kind === b.kind && a.label.toLowerCase() === b.label.toLowerCase());
}

export function mergeParcelRecordData(
  record: Parcel,
  attrs: AttrMap,
  source?: ParcelSource,
): Parcel {
  if (!attrs || Object.keys(attrs).length === 0) {
    if (!source || record.sources.some(existing => sameSource(existing, source))) return record;
    return { ...record, sources: [...record.sources, source] };
  }
  const enrichmentAttributes = { ...(record.enrichmentAttributes ?? {}), ...attrs };
  const combined = { ...enrichmentAttributes, ...record.attributes };
  const data = extractParcelData(combined);
  const sources = source && !record.sources.some(existing => sameSource(existing, source))
    ? [...record.sources, source]
    : record.sources;
  return {
    ...record,
    owner: record.owner ?? data.owner,
    deedBook: record.deedBook ?? data.latestSale?.book ?? null,
    deedPage: record.deedPage ?? data.latestSale?.page ?? null,
    block: record.block ?? data.legal?.block ?? null,
    unit: record.unit ?? data.legal?.unit ?? null,
    ownerInfo: mergeGroup(record.ownerInfo, data.ownerInfo),
    legal: mergeGroup(record.legal, data.legal),
    values: mergeGroup(record.values, data.values),
    taxes: mergeGroup(record.taxes, data.taxes),
    latestSale: mergeGroup(record.latestSale, saleFromRecord(data, record.deedBook, record.deedPage)),
    history: mergeHistory(record.history, data.history),
    characteristics: mergeGroup(record.characteristics, data.characteristics),
    enrichmentAttributes,
    sources,
  };
}

function pointInRing(vertices: Array<{ x: number; y: number }>, point: { x: number; y: number }): boolean {
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const xi = vertices[i].x;
    const yi = vertices[i].y;
    const xj = vertices[j].x;
    const yj = vertices[j].y;
    const crosses = (yi > point.y) !== (yj > point.y)
      && point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

/** True when the world point falls inside a parcel boundary (outer rings minus holes). */
export function pointInParcelBoundary(
  boundary: ParcelBoundary | null | undefined,
  point: { x: number; y: number },
): boolean {
  const rings = boundary?.rings ?? [];
  let insideOuter = false;
  let insideHole = false;
  for (const ring of rings) {
    const vertices = ring.vertices ?? [];
    if (vertices.length < 3 || !pointInRing(vertices, point)) continue;
    if (ring.isHole) insideHole = true;
    else insideOuter = true;
  }
  return insideOuter && !insideHole;
}

/**
 * Smallest parcel whose boundary contains the point (project/world coordinates).
 * Used by the canvas parcel picker so overlapping tax parcels resolve to the
 * most specific record.
 */
export function parcelContainingPoint(
  parcels: Parcel[],
  point: { x: number; y: number },
): Parcel | null {
  let best: Parcel | null = null;
  let bestArea = Infinity;
  for (const parcel of parcels) {
    if (!pointInParcelBoundary(parcel.boundary, point)) continue;
    const area = parcel.boundary?.areaSqUnits ?? Infinity;
    if (area < bestArea) {
      best = parcel;
      bestArea = area;
    }
  }
  return best;
}

/** Raw attributes from every source, with the primary parcel layer winning collisions. */
export function parcelCombinedAttributes(parcel: Parcel): AttrMap {
  return { ...(parcel.enrichmentAttributes ?? {}), ...(parcel.attributes ?? {}) };
}

export interface ParcelDataCoverage {
  total: number;
  withOwner: number;
  withLegal: number;
  withValues: number;
  withTaxes: number;
  withSale: number;
  withHistory: number;
}

export function parcelDataCoverage(parcels: Parcel[]): ParcelDataCoverage {
  return {
    total: parcels.length,
    withOwner: parcels.filter(parcel => Boolean(parcel.owner)).length,
    withLegal: parcels.filter(parcel => hasValue(parcel.legal)).length,
    withValues: parcels.filter(parcel => hasValue(parcel.values)).length,
    withTaxes: parcels.filter(parcel => hasValue(parcel.taxes)).length,
    withSale: parcels.filter(parcel => hasValue(parcel.latestSale)).length,
    withHistory: parcels.filter(parcel => (parcel.history?.length ?? 0) > 0).length,
  };
}

/** Compact, geometry-free row for agent summaries and tool results. */
export function parcelAgentRow(parcel: Parcel): Record<string, unknown> {
  return {
    parcelId: parcel.parcelId,
    owner: parcel.owner,
    ownerMailingAddress: parcel.ownerInfo?.mailingAddress ?? null,
    situsAddress: parcel.legal?.situsAddress ?? null,
    legalDescription: parcel.legal?.description ?? null,
    lot: parcel.legal?.lot ?? null,
    block: parcel.legal?.block ?? parcel.block ?? null,
    unit: parcel.legal?.unit ?? parcel.unit ?? null,
    subdivision: parcel.legal?.subdivision ?? null,
    acreage: parcel.legal?.acreage ?? null,
    assessedValue: parcel.values?.assessed ?? null,
    landValue: parcel.values?.assessedLand ?? null,
    improvementValue: parcel.values?.assessedImprovement ?? null,
    marketValue: parcel.values?.market ?? parcel.values?.total ?? null,
    taxableValue: parcel.values?.taxable ?? null,
    annualTax: parcel.taxes?.annual ?? null,
    taxAmountDue: parcel.taxes?.amountDue ?? null,
    taxYear: parcel.taxes?.year ?? null,
    taxStatus: parcel.taxes?.status ?? null,
    saleDate: parcel.latestSale?.date ?? null,
    salePrice: parcel.latestSale?.price ?? null,
    deedRef: parcel.deedRef
      ?? ([parcel.deedBook, parcel.deedPage].filter(Boolean).length > 0
        ? `Deed Bk/Pg ${parcel.deedBook ?? '?'} / ${parcel.deedPage ?? '?'}`
        : null),
    historyCount: parcel.history?.length ?? 0,
    sources: parcel.sources.map(source => source.label),
  };
}
