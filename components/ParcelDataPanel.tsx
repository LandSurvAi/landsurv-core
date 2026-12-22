import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { HatchBoundaryLoop, Parcel, ParcelHistoryEvent } from '../types.ts';
import { parcelCombinedAttributes } from '../utils/parcelRecord.ts';
import { metadataEntries } from '../utils/featureMetadata.ts';
import {
  CrosshairsIcon,
  DocumentDuplicateIcon,
  DownloadIcon,
  GisAgentIcon,
  PencilSquareIcon,
  PrinterIcon,
  TableCellsIcon,
  XMarkIcon,
} from './icons.tsx';
import { projectionDisplayCode } from '../utils/projections.ts';

export interface ParcelDataPanelProps {
  /** First-class parcel records loaded for the project. */
  parcels: Parcel[];
  /** Project coordinate system shown with the export and boundary summary. */
  projectEpsg?: number | null;
  /** Opens the Boundary Agent's County Parcels GIS when it is available. */
  onOpenParcelGis?: () => void;
  /** Selects this record when the surface opens. */
  initialParcelId?: string | null;
  /** Selects this record when the map or another host focuses it. */
  focusParcelId?: string | null;
  /** Pre-fills the record filter. */
  initialQuery?: string;
  /** Opens the selected record straight in edit mode. */
  initialEditing?: boolean;
  /** Enables the record editor. Defaults to true when onParcelChange is supplied. */
  editable?: boolean;
  /** Persist edits to the parcel record store. */
  onParcelChange?: (parcel: Parcel) => void;
  /** Tells the map which record to spotlight; `zoom` frames it in the viewport. */
  onParcelFocus?: (parcel: Parcel | null, options?: { zoom?: boolean }) => void;
  /** True while the canvas is armed to open the parcel under the next click. */
  canvasPickActive?: boolean;
  /** Arms/disarms canvas parcel picking. */
  onToggleCanvasPick?: (active: boolean) => void;
  /** Opens the shared CAD / Open Standards export dialog (DXF or LandXML). */
  onExportStandard?: (format: 'dxf' | 'landxml') => void;
}

const EMPTY = '—';
const PRINT_HOST_ID = 'parcel-report-print-root';

function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return EMPTY;
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value);
}

function formatCurrency(value: number | null | undefined, currency?: string | null): string {
  if (value == null || !Number.isFinite(value)) return EMPTY;
  const code = (currency || 'USD').toUpperCase();
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${code} ${formatNumber(value)}`;
  }
}

function formatDate(value?: string | null): string {
  if (!value) return EMPTY;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatBool(value: boolean | null | undefined): string {
  if (value == null) return EMPTY;
  return value ? 'Yes' : 'No';
}

function formatText(value: unknown): string {
  if (value == null || value === '') return EMPTY;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function vertexCount(parcel: Parcel): number {
  return (parcel.boundary?.rings ?? []).reduce((sum, ring) => sum + ring.vertices.length, 0);
}

function totalBoundaryArea(parcels: Parcel[]): number {
  return parcels.reduce((sum, parcel) => {
    const area = parcel.boundary?.areaSqUnits;
    return sum + (area != null && Number.isFinite(area) ? area : 0);
  }, 0);
}

// ---------------------------------------------------------------------------
// Export helpers
// ---------------------------------------------------------------------------

const STANDARD_CSV_HEADERS = [
  'record_id',
  'parcel_id',
  'owner',
  'owner_co_owners',
  'owner_mailing_address',
  'situs_address',
  'legal_description',
  'lot',
  'block',
  'unit',
  'subdivision',
  'municipality',
  'county',
  'state',
  'zoning',
  'acreage',
  'lot_size_sqft',
  'frontage_ft',
  'assessed_value',
  'assessed_land_value',
  'assessed_improvement_value',
  'market_value',
  'appraised_value',
  'taxable_value',
  'total_value',
  'currency',
  'assessment_year',
  'annual_tax',
  'tax_amount_due',
  'tax_year',
  'tax_status',
  'tax_paid',
  'tax_paid_date',
  'tax_rate',
  'sale_date',
  'sale_price',
  'sale_grantor',
  'sale_grantee',
  'sale_book',
  'sale_page',
  'sale_instrument',
  'deed_book',
  'deed_page',
  'deed_reference',
  'boundary_rings',
  'boundary_vertices',
  'boundary_area_sq_units',
  'boundary_centroid_x',
  'boundary_centroid_y',
  'sources',
  'fetched_at',
] as const;

function csvCell(value: unknown): string {
  const text = value == null ? '' : formatText(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function historyCell(event: ParcelHistoryEvent): string {
  return [
    event.date,
    event.price != null ? String(event.price) : null,
    event.grantor,
    event.grantee,
    event.book && event.page ? `${event.book}/${event.page}` : event.book ?? event.page,
    event.instrument,
    event.type,
  ].filter(value => value != null && value !== '').join(' · ');
}

/** Flatten every parcel into a stable, review-ready CSV table. */
export function parcelsToCsv(parcels: Parcel[]): string {
  const rawKeys = [...new Set(
    parcels.flatMap(parcel => Object.keys(parcelCombinedAttributes(parcel))),
  )].sort((a, b) => a.localeCompare(b));
  const headers = [...STANDARD_CSV_HEADERS, ...rawKeys.map(key => `raw_${key}`)];
  const lines = [headers.map(csvCell).join(',')];

  for (const parcel of parcels) {
    const values = parcel.values;
    const taxes = parcel.taxes;
    const sale = parcel.latestSale;
    const legal = parcel.legal;
    const boundary = parcel.boundary;
    const attributes = parcelCombinedAttributes(parcel);
    const row: unknown[] = [
      parcel.id,
      parcel.parcelId,
      parcel.owner,
      parcel.ownerInfo?.coOwners?.join('; '),
      parcel.ownerInfo?.mailingAddress,
      legal?.situsAddress,
      legal?.description,
      legal?.lot ?? parcel.block,
      legal?.block ?? parcel.block,
      legal?.unit ?? parcel.unit,
      legal?.subdivision,
      legal?.municipality,
      legal?.county,
      legal?.state,
      legal?.zoning,
      legal?.acreage,
      legal?.lotSizeSqFt,
      legal?.frontageFt,
      values?.assessed,
      values?.assessedLand,
      values?.assessedImprovement,
      values?.market,
      values?.appraised,
      values?.taxable,
      values?.total,
      values?.currency,
      values?.assessmentYear,
      taxes?.annual,
      taxes?.amountDue,
      taxes?.year,
      taxes?.status,
      taxes?.paid == null ? null : taxes.paid ? 'Yes' : 'No',
      taxes?.paidDate,
      taxes?.rate,
      sale?.date,
      sale?.price,
      sale?.grantor,
      sale?.grantee,
      sale?.book,
      sale?.page,
      sale?.instrument,
      parcel.deedBook,
      parcel.deedPage,
      parcel.deedRef,
      boundary?.rings.length,
      vertexCount(parcel),
      boundary?.areaSqUnits,
      boundary?.centroid?.x,
      boundary?.centroid?.y,
      parcel.sources.map(source => source.label).join('; '),
      parcel.fetchedAt,
      ...rawKeys.map(key => attributes[key]),
    ];
    lines.push(row.map(csvCell).join(','));
  }

  return lines.join('\r\n');
}

type GeoJsonPosition = [number, number];

interface GeoJsonGeometry {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: GeoJsonPosition[][] | GeoJsonPosition[][][];
}

function closedRing(loop: HatchBoundaryLoop): GeoJsonPosition[] {
  const positions = loop.vertices
    .filter(vertex => Number.isFinite(vertex.x) && Number.isFinite(vertex.y))
    .map(vertex => [vertex.x, vertex.y] as GeoJsonPosition);
  if (positions.length >= 3) {
    const first = positions[0];
    const last = positions[positions.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      positions.push([first[0], first[1]]);
    }
  }
  return positions;
}

function parcelGeometry(parcel: Parcel): GeoJsonGeometry | null {
  const rings = (parcel.boundary?.rings ?? [])
    .map(loop => ({ ring: closedRing(loop), isHole: loop.isHole === true }))
    .filter(entry => entry.ring.length >= 4);
  if (rings.length === 0) return null;

  const outers = rings.filter(entry => !entry.isHole);
  const holes = rings.filter(entry => entry.isHole);
  const outerRings = outers.length > 0 ? outers : holes;
  const holeRings = outers.length > 0 ? holes.map(entry => entry.ring) : [];

  if (outerRings.length === 1) {
    return {
      type: 'Polygon',
      coordinates: [outerRings[0].ring, ...holeRings],
    };
  }
  return {
    type: 'MultiPolygon',
    coordinates: outerRings.map((entry, index) => (
      index === 0 ? [entry.ring, ...holeRings] : [entry.ring]
    )),
  };
}

/** GeoJSON FeatureCollection with boundary geometry and all review metadata. */
export function parcelsToGeoJson(parcels: Parcel[], projectEpsg?: number | null): string {
  const features = parcels.map(parcel => ({
    type: 'Feature' as const,
    id: parcel.id,
    geometry: parcelGeometry(parcel),
    properties: {
      recordId: parcel.id,
      parcelId: parcel.parcelId,
      owner: parcel.owner,
      ownerInfo: parcel.ownerInfo ?? null,
      legal: parcel.legal ?? null,
      values: parcel.values ?? null,
      taxes: parcel.taxes ?? null,
      latestSale: parcel.latestSale ?? null,
      saleHistory: parcel.history ?? [],
      deedBook: parcel.deedBook,
      deedPage: parcel.deedPage,
      deedRef: parcel.deedRef,
      characteristics: parcel.characteristics ?? null,
      boundarySummary: parcel.boundary
        ? {
            ringCount: parcel.boundary.rings.length,
            vertexCount: vertexCount(parcel),
            areaSqUnits: parcel.boundary.areaSqUnits ?? null,
            centroid: parcel.boundary.centroid,
            lineIds: parcel.boundary.lineIds ?? [],
          }
        : null,
      attributes: parcel.attributes,
      enrichmentAttributes: parcel.enrichmentAttributes ?? null,
      sources: parcel.sources,
      fetchedAt: parcel.fetchedAt,
      projectEpsg: projectEpsg ?? null,
    },
  }));

  const collection: Record<string, unknown> = {
    type: 'FeatureCollection',
    name: 'LandSurv Parcel Data',
    features,
  };
  if (projectEpsg) {
    collection.crs = {
      type: 'name',
      properties: { name: `urn:ogc:def:crs:EPSG::${projectEpsg}` },
    };
  }
  return JSON.stringify(collection, null, 2);
}

// ---------------------------------------------------------------------------
// Presentation helpers
// ---------------------------------------------------------------------------

const DataRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[minmax(6.5rem,0.85fr)_1.15fr] items-baseline gap-2 border-b border-[#222831]/10 py-[3px] last:border-0">
    <dt className="font-sans text-[9px] font-semibold uppercase tracking-[0.09em] text-[#6b6f62]">{label}</dt>
    <dd className="min-w-0 break-words text-right font-serif text-[11.5px] leading-snug text-[#1d232b] tabular-nums">
      {children}
    </dd>
  </div>
);

const DataSection: React.FC<{
  index: string;
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}> = ({ index, title, aside, children }) => (
  <section className="break-inside-avoid">
    <div className="mb-1 flex items-baseline justify-between gap-2 border-b border-[#222831]/40 pb-0.5">
      <span className="flex items-baseline gap-1.5">
        <span className="font-serif text-[9px] text-[#8a6f3f]">{index}</span>
        <span className="font-sans text-[9px] font-bold uppercase tracking-[0.16em] text-[#2b3138]">
          {title}
        </span>
      </span>
      {aside}
    </div>
    <dl>{children}</dl>
  </section>
);

const DashboardStat: React.FC<{ label: string; value: string; tone: string }> = ({ label, value, tone }) => (
  <div className="rounded-md border border-white/10 bg-black/45 px-2 py-1.5">
    <div className="text-[9px] font-semibold uppercase tracking-wider text-white/35">{label}</div>
    <div className="truncate font-mono text-[12px] font-bold" style={{ color: tone }} title={value}>{value}</div>
  </div>
);

// ---------------------------------------------------------------------------
// Record editor
// ---------------------------------------------------------------------------

interface ParcelDraft {
  parcelId: string;
  owner: string;
  coOwners: string;
  mailingAddress: string;
  situsAddress: string;
  legalDescription: string;
  lot: string;
  block: string;
  unit: string;
  subdivision: string;
  municipality: string;
  county: string;
  state: string;
  zoning: string;
  acreage: string;
  lotSizeSqFt: string;
  frontageFt: string;
  assessed: string;
  assessedLand: string;
  assessedImprovement: string;
  market: string;
  appraised: string;
  taxable: string;
  total: string;
  assessmentYear: string;
  annualTax: string;
  amountDue: string;
  taxYear: string;
  taxStatus: string;
  taxPaid: string;
  taxPaidDate: string;
  taxRate: string;
  saleDate: string;
  salePrice: string;
  saleGrantor: string;
  saleGrantee: string;
  saleBook: string;
  salePage: string;
  saleInstrument: string;
  deedRef: string;
  deedBook: string;
  deedPage: string;
}

const draftText = (value: unknown): string =>
  value == null ? '' : String(value);

function parcelToDraft(parcel: Parcel): ParcelDraft {
  return {
    parcelId: draftText(parcel.parcelId),
    owner: draftText(parcel.owner),
    coOwners: (parcel.ownerInfo?.coOwners ?? []).join('; '),
    mailingAddress: draftText(parcel.ownerInfo?.mailingAddress),
    situsAddress: draftText(parcel.legal?.situsAddress),
    legalDescription: draftText(parcel.legal?.description),
    lot: draftText(parcel.legal?.lot),
    block: draftText(parcel.legal?.block ?? parcel.block),
    unit: draftText(parcel.legal?.unit ?? parcel.unit),
    subdivision: draftText(parcel.legal?.subdivision),
    municipality: draftText(parcel.legal?.municipality),
    county: draftText(parcel.legal?.county),
    state: draftText(parcel.legal?.state),
    zoning: draftText(parcel.legal?.zoning),
    acreage: draftText(parcel.legal?.acreage),
    lotSizeSqFt: draftText(parcel.legal?.lotSizeSqFt),
    frontageFt: draftText(parcel.legal?.frontageFt),
    assessed: draftText(parcel.values?.assessed),
    assessedLand: draftText(parcel.values?.assessedLand),
    assessedImprovement: draftText(parcel.values?.assessedImprovement),
    market: draftText(parcel.values?.market),
    appraised: draftText(parcel.values?.appraised),
    taxable: draftText(parcel.values?.taxable),
    total: draftText(parcel.values?.total),
    assessmentYear: draftText(parcel.values?.assessmentYear),
    annualTax: draftText(parcel.taxes?.annual),
    amountDue: draftText(parcel.taxes?.amountDue),
    taxYear: draftText(parcel.taxes?.year),
    taxStatus: draftText(parcel.taxes?.status),
    taxPaid: parcel.taxes?.paid == null ? '' : parcel.taxes.paid ? 'Yes' : 'No',
    taxPaidDate: draftText(parcel.taxes?.paidDate),
    taxRate: draftText(parcel.taxes?.rate),
    saleDate: draftText(parcel.latestSale?.date),
    salePrice: draftText(parcel.latestSale?.price),
    saleGrantor: draftText(parcel.latestSale?.grantor),
    saleGrantee: draftText(parcel.latestSale?.grantee),
    saleBook: draftText(parcel.latestSale?.book),
    salePage: draftText(parcel.latestSale?.page),
    saleInstrument: draftText(parcel.latestSale?.instrument),
    deedRef: draftText(parcel.deedRef),
    deedBook: draftText(parcel.deedBook),
    deedPage: draftText(parcel.deedPage),
  };
}

function draftToText(value: string): string | null {
  const text = value.trim();
  return text ? text : null;
}

function draftToNumber(value: string): number | null {
  const text = value.replace(/,/g, '').trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Merge the editor draft back into the parcel record without dropping provenance. */
export function applyParcelDraft(parcel: Parcel, raw: Partial<Record<keyof ParcelDraft, string>>): Parcel {
  const draft = { ...parcelToDraft(parcel), ...raw };
  const owner = draftToText(draft.owner);
  const coOwners = draft.coOwners
    .split(';')
    .map(value => value.trim())
    .filter(Boolean);
  const taxPaid = draft.taxPaid === 'Yes' ? true : draft.taxPaid === 'No' ? false : null;
  return {
    ...parcel,
    parcelId: draftToText(draft.parcelId),
    owner,
    block: draftToText(draft.block),
    unit: draftToText(draft.unit),
    deedBook: draftToText(draft.deedBook),
    deedPage: draftToText(draft.deedPage),
    deedRef: draftToText(draft.deedRef),
    ownerInfo: {
      ...(parcel.ownerInfo ?? {}),
      name: owner,
      coOwners: coOwners.length > 0 ? coOwners : undefined,
      mailingAddress: draftToText(draft.mailingAddress),
    },
    legal: {
      ...(parcel.legal ?? {}),
      situsAddress: draftToText(draft.situsAddress),
      description: draftToText(draft.legalDescription),
      lot: draftToText(draft.lot),
      block: draftToText(draft.block),
      unit: draftToText(draft.unit),
      subdivision: draftToText(draft.subdivision),
      municipality: draftToText(draft.municipality),
      county: draftToText(draft.county),
      state: draftToText(draft.state),
      zoning: draftToText(draft.zoning),
      acreage: draftToNumber(draft.acreage),
      lotSizeSqFt: draftToNumber(draft.lotSizeSqFt),
      frontageFt: draftToNumber(draft.frontageFt),
    },
    values: {
      ...(parcel.values ?? {}),
      currency: parcel.values?.currency ?? 'USD',
      assessed: draftToNumber(draft.assessed),
      assessedLand: draftToNumber(draft.assessedLand),
      assessedImprovement: draftToNumber(draft.assessedImprovement),
      market: draftToNumber(draft.market),
      appraised: draftToNumber(draft.appraised),
      taxable: draftToNumber(draft.taxable),
      total: draftToNumber(draft.total),
      assessmentYear: draftToNumber(draft.assessmentYear),
    },
    taxes: {
      ...(parcel.taxes ?? {}),
      annual: draftToNumber(draft.annualTax),
      amountDue: draftToNumber(draft.amountDue),
      year: draftToNumber(draft.taxYear),
      status: draftToText(draft.taxStatus),
      paid: taxPaid,
      paidDate: draftToText(draft.taxPaidDate),
      rate: draftToNumber(draft.taxRate),
    },
    latestSale: {
      ...(parcel.latestSale ?? {}),
      date: draftToText(draft.saleDate),
      price: draftToNumber(draft.salePrice),
      grantor: draftToText(draft.saleGrantor),
      grantee: draftToText(draft.saleGrantee),
      book: draftToText(draft.saleBook),
      page: draftToText(draft.salePage),
      instrument: draftToText(draft.saleInstrument),
    },
  };
}

const DraftField: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: 'text' | 'number';
  wide?: boolean;
}> = ({ label, value, onChange, placeholder, type = 'text', wide }) => (
  <label className={`block ${wide ? 'sm:col-span-2' : ''}`}>
    <span className="mb-0.5 block font-sans text-[8.5px] font-semibold uppercase tracking-[0.1em] text-[#6b6f62]">
      {label}
    </span>
    <input
      type={type}
      value={value}
      onChange={event => onChange(event.target.value)}
      placeholder={placeholder}
      className="w-full rounded-[2px] border border-[#222831]/25 bg-[#fffdf6] px-1.5 py-1 font-serif text-[11px] text-[#1d232b] outline-none transition-colors placeholder:text-[#9a9a8c] focus:border-[#8a6f3f]"
    />
  </label>
);

const ParcelRecordEditor: React.FC<{
  parcel: Parcel;
  onSave: (parcel: Parcel) => void;
  onCancel: () => void;
}> = ({ parcel, onSave, onCancel }) => {
  const [draft, setDraft] = useState<ParcelDraft>(() => parcelToDraft(parcel));

  useEffect(() => {
    setDraft(parcelToDraft(parcel));
  }, [parcel]);

  const set = (key: keyof ParcelDraft) => (value: string) =>
    setDraft(current => ({ ...current, [key]: value }));

  return (
    <div data-testid="parcel-data-editor" className="space-y-2 rounded-[2px] border border-[#222831]/20 bg-[#fffdf6]/70 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-sans text-[9px] font-bold uppercase tracking-[0.14em] text-[#3f4a3f]">
          <PencilSquareIcon className="h-3.5 w-3.5" />
          Edit parcel record
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="rounded border border-[#222831]/20 p-0.5 text-[#6b6f62] transition-colors hover:text-[#1d232b]"
          aria-label="Cancel parcel edit"
        >
          <XMarkIcon className="h-3.5 w-3.5" />
        </button>
      </div>

      <div>
        <p className="mb-1 font-sans text-[8.5px] font-bold uppercase tracking-[0.12em] text-[#7a7f72]">Record & owner</p>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          <DraftField label="Parcel ID" value={draft.parcelId} onChange={set('parcelId')} />
          <DraftField label="Owner" value={draft.owner} onChange={set('owner')} />
          <DraftField label="Co-owners (semicolon separated)" value={draft.coOwners} onChange={set('coOwners')} />
          <DraftField label="Deed reference" value={draft.deedRef} onChange={set('deedRef')} />
          <DraftField label="Deed book" value={draft.deedBook} onChange={set('deedBook')} />
          <DraftField label="Deed page" value={draft.deedPage} onChange={set('deedPage')} />
          <DraftField label="Mailing address" value={draft.mailingAddress} onChange={set('mailingAddress')} wide />
        </div>
      </div>

      <div>
        <p className="mb-1 font-sans text-[8.5px] font-bold uppercase tracking-[0.12em] text-[#7a7f72]">Legal & situs</p>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          <DraftField label="Situs address" value={draft.situsAddress} onChange={set('situsAddress')} wide />
          <DraftField label="Legal description" value={draft.legalDescription} onChange={set('legalDescription')} wide />
          <DraftField label="Lot" value={draft.lot} onChange={set('lot')} />
          <DraftField label="Block" value={draft.block} onChange={set('block')} />
          <DraftField label="Unit" value={draft.unit} onChange={set('unit')} />
          <DraftField label="Subdivision" value={draft.subdivision} onChange={set('subdivision')} />
          <DraftField label="Municipality" value={draft.municipality} onChange={set('municipality')} />
          <DraftField label="County" value={draft.county} onChange={set('county')} />
          <DraftField label="State" value={draft.state} onChange={set('state')} />
          <DraftField label="Zoning" value={draft.zoning} onChange={set('zoning')} />
          <DraftField label="Acreage" value={draft.acreage} onChange={set('acreage')} type="number" />
          <DraftField label="Lot size (ft²)" value={draft.lotSizeSqFt} onChange={set('lotSizeSqFt')} type="number" />
          <DraftField label="Frontage (ft)" value={draft.frontageFt} onChange={set('frontageFt')} type="number" />
        </div>
      </div>

      <div>
        <p className="mb-1 font-sans text-[8.5px] font-bold uppercase tracking-[0.12em] text-[#7a7f72]">Valuation & taxes</p>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          <DraftField label="Assessed value" value={draft.assessed} onChange={set('assessed')} type="number" />
          <DraftField label="Assessed land" value={draft.assessedLand} onChange={set('assessedLand')} type="number" />
          <DraftField label="Assessed improvements" value={draft.assessedImprovement} onChange={set('assessedImprovement')} type="number" />
          <DraftField label="Market value" value={draft.market} onChange={set('market')} type="number" />
          <DraftField label="Appraised value" value={draft.appraised} onChange={set('appraised')} type="number" />
          <DraftField label="Taxable value" value={draft.taxable} onChange={set('taxable')} type="number" />
          <DraftField label="Total value" value={draft.total} onChange={set('total')} type="number" />
          <DraftField label="Assessment year" value={draft.assessmentYear} onChange={set('assessmentYear')} type="number" />
          <DraftField label="Annual tax" value={draft.annualTax} onChange={set('annualTax')} type="number" />
          <DraftField label="Tax amount due" value={draft.amountDue} onChange={set('amountDue')} type="number" />
          <DraftField label="Tax year" value={draft.taxYear} onChange={set('taxYear')} type="number" />
          <DraftField label="Tax status" value={draft.taxStatus} onChange={set('taxStatus')} />
          <DraftField label="Tax paid (Yes / No)" value={draft.taxPaid} onChange={set('taxPaid')} />
          <DraftField label="Tax paid date" value={draft.taxPaidDate} onChange={set('taxPaidDate')} />
          <DraftField label="Tax rate" value={draft.taxRate} onChange={set('taxRate')} type="number" />
        </div>
      </div>

      <div>
        <p className="mb-1 font-sans text-[8.5px] font-bold uppercase tracking-[0.12em] text-[#7a7f72]">Latest sale</p>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          <DraftField label="Sale date" value={draft.saleDate} onChange={set('saleDate')} />
          <DraftField label="Sale price" value={draft.salePrice} onChange={set('salePrice')} type="number" />
          <DraftField label="Grantor" value={draft.saleGrantor} onChange={set('saleGrantor')} />
          <DraftField label="Grantee" value={draft.saleGrantee} onChange={set('saleGrantee')} />
          <DraftField label="Book" value={draft.saleBook} onChange={set('saleBook')} />
          <DraftField label="Page" value={draft.salePage} onChange={set('salePage')} />
          <DraftField label="Instrument" value={draft.saleInstrument} onChange={set('saleInstrument')} />
        </div>
      </div>

      <div className="flex items-center justify-end gap-1.5 border-t border-[#222831]/15 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-[2px] border border-[#222831]/25 bg-transparent px-2 py-1 font-sans text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[#3a4034] transition-colors hover:bg-[#222831]/[0.06]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => onSave(applyParcelDraft(parcel, draft))}
          className="rounded-[2px] border border-[#222831] bg-[#222831] px-2.5 py-1 font-sans text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#f6f1e5] transition-colors hover:bg-[#3a423c]"
        >
          Save changes
        </button>
      </div>
    </div>
  );
};

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function fileStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

/**
 * Full review surface for the first-class parcel records: geometry, ownership,
 * legal/situs, valuation, taxes, sale history, characteristics, provenance, and
 * the raw source attributes. CSV and GeoJSON exports carry the same data.
 */
export const ParcelDataPanel: React.FC<ParcelDataPanelProps> = ({
  parcels,
  projectEpsg = null,
  onOpenParcelGis,
  initialParcelId = null,
  focusParcelId = null,
  initialQuery,
  initialEditing = false,
  editable,
  onParcelChange,
  onParcelFocus,
  canvasPickActive = false,
  onToggleCanvasPick,
  onExportStandard,
}) => {
  const [query, setQuery] = useState(initialQuery ?? '');
  const [selectedId, setSelectedId] = useState<string | null>(initialParcelId ?? focusParcelId ?? null);
  const reportRef = useRef<HTMLElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const canEdit = Boolean(onParcelChange) && editable !== false;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return parcels;
    return parcels.filter(parcel => {
      const haystack = [
        parcel.parcelId,
        parcel.owner,
        parcel.deedBook,
        parcel.deedPage,
        parcel.deedRef,
        parcel.legal?.situsAddress,
        parcel.legal?.description,
        parcel.legal?.subdivision,
        parcel.legal?.municipality,
        parcel.legal?.county,
        parcel.legal?.zoning,
        parcel.ownerInfo?.mailingAddress,
        ...Object.values(parcelCombinedAttributes(parcel)).map(formatText),
      ]
        .filter(value => value && value !== EMPTY)
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [parcels, query]);

  // The dialog stays responsive on a large county fetch: render the first 300
  // matches while exports and agent queries always see every record.
  const visibleParcels = useMemo(() => filtered.slice(0, 300), [filtered]);

  const selected = useMemo(() => {
    if (parcels.length === 0) return null;
    // A pinned record survives a filter that hides it, so a canvas pick always
    // keeps the report on the parcel the user just clicked.
    const pinned = selectedId ? parcels.find(parcel => parcel.id === selectedId) : null;
    return pinned ?? filtered[0] ?? null;
  }, [parcels, filtered, selectedId]);

  // Tell the map which record to spotlight. Runs for the default selection and
  // for every row click, so the canvas always mirrors the report.
  const selectedRef = useRef<Parcel | null>(null);
  selectedRef.current = selected;
  const lastFocusedParcelIdRef = useRef<string | null>(null);
  useEffect(() => {
    const parcel = selectedRef.current;
    if (!parcel || lastFocusedParcelIdRef.current === parcel.id) return;
    lastFocusedParcelIdRef.current = parcel.id;
    onParcelFocus?.(parcel);
  }, [selected?.id, onParcelFocus]);

  useEffect(() => {
    if (initialParcelId) setSelectedId(initialParcelId);
  }, [initialParcelId]);

  // A parcel click on the canvas (or any other host) can pin a record here.
  // An explicit A2UI "open this record" request outranks that external focus.
  useEffect(() => {
    if (!focusParcelId) return;
    if (initialParcelId && initialParcelId !== focusParcelId) return;
    if (parcels.some(parcel => parcel.id === focusParcelId)) setSelectedId(focusParcelId);
  }, [focusParcelId, parcels, initialParcelId]);

  // A canvas pick or report-row click brings the sheet itself into view.
  useEffect(() => {
    if (!focusParcelId) return;
    reportRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [focusParcelId]);

  useEffect(() => {
    if (initialQuery != null) setQuery(initialQuery);
  }, [initialQuery]);

  // Moving to another record always leaves edit mode; unsaved drafts never
  // leak from one parcel into another.
  useEffect(() => {
    setEditing(false);
  }, [selected?.id]);

  // A request to edit a parcel opens the form directly, but only for the
  // record the surface was launched with.
  useEffect(() => {
    if (initialEditing && canEdit) setEditing(true);
  }, [initialEditing, canEdit]);

  const coverage = useMemo(() => ({
    owners: parcels.filter(parcel => Boolean(parcel.owner)).length,
    legal: parcels.filter(parcel => Boolean(parcel.legal && Object.values(parcel.legal).some(value => value != null && value !== ''))).length,
    values: parcels.filter(parcel => Boolean(parcel.values && Object.values(parcel.values).some(value => value != null && value !== ''))).length,
    taxes: parcels.filter(parcel => Boolean(parcel.taxes && Object.values(parcel.taxes).some(value => value != null && value !== ''))).length,
  }), [parcels]);

  const exportCsv = () => {
    if (parcels.length === 0) return;
    downloadTextFile(
      `parcel-data-${fileStamp()}.csv`,
      parcelsToCsv(parcels),
      'text/csv;charset=utf-8',
    );
  };

  const exportGeoJson = () => {
    if (parcels.length === 0) return;
    const suffix = projectEpsg ? `-epsg${projectEpsg}` : '';
    downloadTextFile(
      `parcel-data-${fileStamp()}${suffix}.geojson`,
      parcelsToGeoJson(parcels, projectEpsg),
      'application/geo+json;charset=utf-8',
    );
  };

  const exportJson = () => {
    if (parcels.length === 0) return;
    downloadTextFile(
      `parcel-data-${fileStamp()}.json`,
      JSON.stringify(parcels, null, 2),
      'application/json;charset=utf-8',
    );
  };

  /**
   * Print only the report. The styled node is cloned into a body-level host so
   * the app chrome and the panel's scroll containers never reach the page.
   */
  const printReport = () => {
    const source = reportRef.current;
    if (!source || typeof document === 'undefined') return;
    document.getElementById(PRINT_HOST_ID)?.remove();
    const host = document.createElement('div');
    host.id = PRINT_HOST_ID;
    const clone = source.cloneNode(true) as HTMLElement;
    clone.removeAttribute('data-testid');
    clone.setAttribute('data-parcel-report', 'true');
    host.appendChild(clone);
    document.body.appendChild(host);
    document.body.classList.add('printing-parcel-report');
    const cleanup = () => {
      document.body.classList.remove('printing-parcel-report');
      host.remove();
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => window.print(), 60);
    window.setTimeout(cleanup, 5 * 60_000);
  };

  const copySelected = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(selected, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const boundary = selected?.boundary;
  const values = selected?.values;
  const taxes = selected?.taxes;
  const legal = selected?.legal;
  const ownerInfo = selected?.ownerInfo;
  const sale = selected?.latestSale;
  const rawEntries = selected ? metadataEntries(parcelCombinedAttributes(selected)) : [];
  const enrichmentCount = selected?.enrichmentAttributes
    ? Object.keys(selected.enrichmentAttributes).length
    : 0;

  return (
    <div className="space-y-2 text-[11px] leading-snug text-white/85">
      <div className="relative overflow-hidden rounded-lg border border-white/15 bg-[linear-gradient(180deg,#0b111a,#05080d)] py-2 pl-3.5 pr-2.5">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_150%_at_50%_-40%,rgba(148,163,184,0.16),transparent_60%)]" />
        <div className="relative flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-bold text-white">
            <TableCellsIcon className="h-3.5 w-3.5 text-white/70" />
            Parcel Data
          </span>
          <span className="shrink-0 font-mono text-[10px] text-white/35">
            {parcels.length} record{parcels.length === 1 ? '' : 's'}
          </span>
        </div>
        <p className="relative mt-0.5 text-[11px] leading-relaxed text-white/45">
          Boundary, ownership, legal, valuation, taxes, sale history, and provenance — formatted as a parcel report.{' '}
          {canEdit ? 'Edit records in place, then export CSV, GeoJSON, or JSON.' : ''}
        </p>
      </div>

      {parcels.length === 0 ? (
        <div className="relative space-y-2.5 overflow-hidden rounded-lg border border-dashed border-white/15 bg-[#05080d] p-5 text-center">
          <div className="inline-flex items-center justify-center rounded-full border border-white/15 bg-black/50 p-2 text-white/70">
            <GisAgentIcon className="h-5 w-5" />
          </div>
          <h4 className="text-sm font-bold text-white/90">No Parcel Records Loaded</h4>
          <p className="mx-auto max-w-xs text-xs text-white/45">
            Fetch county parcels in the Boundary Agent&apos;s County Parcels GIS. Each fetched parcel becomes a
            first-class record with its boundary, metadata, and source provenance.
          </p>
          {onOpenParcelGis && (
            <button
              type="button"
              onClick={onOpenParcelGis}
              className="black-hole-btn black-hole-btn--neutral black-hole-btn--static rounded-md px-3 py-1.5 text-xs font-semibold text-white/85 transition-colors"
            >
              Open County Parcels GIS
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            <DashboardStat label="Parcels" value={String(parcels.length)} tone="#34d399" />
            <DashboardStat
              label="Boundary area"
              value={
                totalBoundaryArea(parcels) > 0
                  ? `${formatNumber(totalBoundaryArea(parcels), 0)} u²`
                  : EMPTY
              }
              tone="#22d3ee"
            />
            <DashboardStat
              label="With owner"
              value={`${coverage.owners}/${parcels.length}`}
              tone="#60a5fa"
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-white/[0.07] bg-white/[0.015] px-2 py-1 text-[10px] text-white/40">
            <span>Coverage</span>
            <span className="font-mono text-white/70">legal {coverage.legal}/{parcels.length}</span>
            <span className="font-mono text-white/70">values {coverage.values}/{parcels.length}</span>
            <span className="font-mono text-white/70">taxes {coverage.taxes}/{parcels.length}</span>
            {projectEpsg && <span className="ml-auto font-mono text-cyan-300/80">{projectionDisplayCode(projectEpsg)}</span>}
          </div>

          {onToggleCanvasPick && (
            <div className="flex items-center gap-2 rounded-md border border-white/10 bg-black/35 px-2 py-1.5">
              <button
                type="button"
                onClick={() => onToggleCanvasPick(!canvasPickActive)}
                aria-pressed={canvasPickActive}
                className={`black-hole-btn black-hole-btn--static inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-bold transition-colors ${
                  canvasPickActive
                    ? 'black-hole-btn--emerald text-emerald-100'
                    : 'black-hole-btn--neutral text-white/85'
                }`}
                title="Click inside a parcel on the canvas to open its data sheet"
              >
                <CrosshairsIcon className="h-3.5 w-3.5" />
                {canvasPickActive ? 'Picking on map…' : 'Pick on map'}
              </button>
              <span className="min-w-0 text-[9px] uppercase leading-tight tracking-[0.08em] text-white/35">
                {canvasPickActive ? 'Click a parcel · Esc to stop' : 'Click a parcel to open it'}
              </span>
            </div>
          )}

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={exportCsv}
              className="black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[10px] font-bold text-white/85 transition-colors"
              title="Download every parcel record and its raw attributes as CSV"
            >
              <DownloadIcon className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={exportGeoJson}
              className="black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[10px] font-bold text-white/85 transition-colors"
              title="Download parcel boundaries and metadata as GeoJSON in project coordinates"
            >
              <DownloadIcon className="h-3.5 w-3.5" />
              Export GeoJSON
            </button>
            <button
              type="button"
              onClick={exportJson}
              className="black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[10px] font-bold text-white/85 transition-colors"
              title="Download the complete parcel records as JSON"
            >
              <DownloadIcon className="h-3.5 w-3.5" />
              Export JSON
            </button>
          </div>

          {onExportStandard && (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onExportStandard('dxf')}
                className="black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[10px] font-bold text-white/85 transition-colors"
                title="Open the shared export dialog for DXF with these boundaries preselected"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                Export DXF
              </button>
              <button
                type="button"
                onClick={() => onExportStandard('landxml')}
                className="black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[10px] font-bold text-white/85 transition-colors"
                title="Open the shared export dialog for LandXML Parcels with these boundaries preselected"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                Export LandXML
              </button>
            </div>
          )}

          <div className="relative">
            <input
              type="text"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Filter by parcel ID, owner, address, metadata…"
              aria-label="Filter parcel records"
              className="w-full rounded-md border border-white/15 bg-[#0a0f16] px-2.5 py-1.5 text-xs text-white/85 placeholder:text-white/30 focus:border-white/35 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1.5 text-white/35 hover:text-white"
                aria-label="Clear parcel filter"
              >
                ×
              </button>
            )}
          </div>

          <div className="overflow-hidden rounded-lg border border-white/10 bg-[#05080d]">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-2 py-1 text-[10px] text-white/35">
              <span>{filtered.length} of {parcels.length} shown</span>
              <span>Click a row to spotlight on canvas</span>
            </div>
            {filtered.length > visibleParcels.length && (
              <div className="border-b border-white/[0.07] px-2 py-1 text-[9px] text-amber-200/70">
                Showing the first {visibleParcels.length} of {filtered.length}. Filter to narrow the list;
                exports always include every record.
              </div>
            )}
            <div className="max-h-56 overflow-y-auto p-1">
              {filtered.length === 0 ? (
                <p className="px-2 py-3 text-center text-[11px] text-white/40">
                  No parcels match this filter.
                </p>
              ) : (
                visibleParcels.map(parcel => {
                  const isSelected = selected?.id === parcel.id;
                  return (
                    <button
                      key={parcel.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(parcel.id);
                        lastFocusedParcelIdRef.current = parcel.id;
                        onParcelFocus?.(parcel, { zoom: true });
                      }}
                      aria-pressed={isSelected}
                      title="Spotlight this parcel on the canvas"
                      className={`relative w-full overflow-hidden rounded-md border px-2 py-1.5 text-left transition-colors ${
                        isSelected
                          ? 'border-white/20 bg-white/[0.07]'
                          : 'border-transparent hover:border-white/10 hover:bg-white/[0.04]'
                      }`}
                    >
                      {isSelected && (
                        <span aria-hidden className="absolute inset-y-1 left-0 w-[2px] rounded-full bg-emerald-300/80" />
                      )}
                      <span className="flex items-center justify-between gap-2">
                        <span className={`truncate font-mono text-[11px] font-bold ${isSelected ? 'text-white' : 'text-white/70'}`}>
                          {parcel.parcelId || 'Unnamed parcel'}
                        </span>
                        {parcel.boundary && (
                          <span className="shrink-0 font-mono text-[9px] text-white/35">
                            {formatNumber(parcel.boundary.areaSqUnits, 0)} u²
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-[10px] text-white/40">
                        {parcel.owner || 'No owner on record'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {selected && (
            <article
              ref={reportRef}
              data-testid="parcel-report"
              data-parcel-report="true"
              className="relative overflow-hidden rounded-[3px] border border-[#d3cab6] bg-[linear-gradient(180deg,#fbf7ec,#f4eedf_60%,#efe7d5)] font-serif text-[#222831] shadow-[0_22px_44px_-26px_rgba(0,0,0,0.95)]"
            >
              <div className="h-[3px] w-full bg-[linear-gradient(90deg,#222831,#8a6f3f_45%,#d3cab6)]" />
              <div className="border-b-2 border-[#222831]/60 px-3 pb-2 pt-2.5">
                <div className="flex items-center justify-between gap-2 font-sans text-[8px] font-bold uppercase tracking-[0.2em] text-[#8a6f3f]">
                  <span>LandSurv · Parcel record</span>
                  <span className="whitespace-nowrap text-[#7a7f72]">Page 1 of 1</span>
                </div>
                <div className="mt-1 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-serif text-[16px] font-semibold leading-tight text-[#1b2027]">
                    {selected.parcelId || 'Unnamed parcel'}
                  </div>
                  <div className="truncate font-serif text-[11.5px] italic text-[#4e554d]">
                    {selected.owner || 'No owner on record'}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={printReport}
                    data-print-hide
                    className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border border-[#222831]/25 bg-transparent px-2 py-1 font-sans text-[9px] font-bold uppercase tracking-[0.08em] text-[#4a5044] transition-colors hover:bg-[#222831]/[0.06]"
                    title="Print this parcel report"
                  >
                    <PrinterIcon className="h-3 w-3" />
                    Print
                  </button>
                  {canEdit && !editing && (
                    <button
                      type="button"
                      onClick={() => setEditing(true)}
                      data-testid="parcel-data-edit"
                      data-print-hide
                      className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border border-[#222831]/30 bg-transparent px-2 py-1 font-sans text-[9px] font-bold uppercase tracking-[0.08em] text-[#2b3138] transition-colors hover:bg-[#222831]/[0.06]"
                      title="Edit this parcel record"
                    >
                      <PencilSquareIcon className="h-3 w-3" />
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={copySelected}
                    data-print-hide
                    className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border border-[#222831]/25 bg-transparent px-2 py-1 font-sans text-[9px] font-bold uppercase tracking-[0.08em] text-[#4a5044] transition-colors hover:bg-[#222831]/[0.06]"
                    title="Copy this parcel record as JSON"
                  >
                    <DocumentDuplicateIcon className="h-3 w-3" />
                    {copied ? 'Copied' : 'Copy JSON'}
                  </button>
                </div>
                </div>
              </div>
              <div className="space-y-2.5 px-3 pb-3 pt-2.5">

              {editing && selected ? (
                <ParcelRecordEditor
                  parcel={selected}
                  onCancel={() => setEditing(false)}
                  onSave={parcel => {
                    onParcelChange?.(parcel);
                    setEditing(false);
                  }}
                />
              ) : (
              <>
              <DataSection index="01" title="Record">
                <DataRow label="Parcel ID">{formatText(selected.parcelId)}</DataRow>
                <DataRow label="Record ID"><span className="font-mono text-[9.5px] text-[#6b6f62]">{selected.id}</span></DataRow>
                <DataRow label="Owner">{formatText(selected.owner)}</DataRow>
                <DataRow label="Deed ref">{formatText(selected.deedRef || [selected.deedBook, selected.deedPage].filter(Boolean).join('/'))}</DataRow>
                <DataRow label="Block / unit">{formatText([selected.block, selected.unit].filter(Boolean).join(' / '))}</DataRow>
                <DataRow label="Fetched">{formatDate(selected.fetchedAt)}</DataRow>
              </DataSection>

              <DataSection
                index="02"
                title="Boundary"
                aside={
                  <span className="font-sans text-[8px] font-semibold uppercase tracking-[0.1em] text-[#7a7f72]">
                    {projectEpsg ? projectionDisplayCode(projectEpsg) : 'project coordinates'}
                  </span>
                }
              >
                {boundary ? (
                  <>
                    <DataRow label="Rings">{formatText(boundary.rings.length)}</DataRow>
                    <DataRow label="Vertices">{formatNumber(vertexCount(selected), 0)}</DataRow>
                    <DataRow label="Area (u²)">{formatNumber(boundary.areaSqUnits, 2)}</DataRow>
                    <DataRow label="Centroid">
                      {boundary.centroid
                        ? `${formatNumber(boundary.centroid.x, 2)} E / ${formatNumber(boundary.centroid.y, 2)} N`
                        : EMPTY}
                    </DataRow>
                    {boundary.lineIds && (
                      <DataRow label="Canvas lines">{formatNumber(boundary.lineIds.length, 0)}</DataRow>
                    )}
                  </>
                ) : (
                  <p className="py-1 font-serif text-[10.5px] italic text-[#6b6f62]">
                    No boundary geometry is attached to this record.
                  </p>
                )}
              </DataSection>

              <DataSection index="03" title="Owner & Mailing">
                <DataRow label="Name">{formatText(ownerInfo?.name ?? selected.owner)}</DataRow>
                <DataRow label="Co-owners">{formatText(ownerInfo?.coOwners?.join('; '))}</DataRow>
                <DataRow label="Mailing address">{formatText(ownerInfo?.mailingAddress)}</DataRow>
              </DataSection>

              <DataSection index="04" title="Legal & Situs">
                <DataRow label="Situs address">{formatText(legal?.situsAddress)}</DataRow>
                <DataRow label="Legal description">{formatText(legal?.description)}</DataRow>
                <DataRow label="Lot">{formatText(legal?.lot)}</DataRow>
                <DataRow label="Block / unit">{formatText([legal?.block ?? selected.block, legal?.unit ?? selected.unit].filter(Boolean).join(' / '))}</DataRow>
                <DataRow label="Subdivision">{formatText(legal?.subdivision)}</DataRow>
                <DataRow label="Municipality">{formatText(legal?.municipality)}</DataRow>
                <DataRow label="County / state">{formatText([legal?.county, legal?.state].filter(Boolean).join(', '))}</DataRow>
                <DataRow label="Zoning">{formatText(legal?.zoning)}</DataRow>
                <DataRow label="Acreage">{formatNumber(legal?.acreage, 3)}</DataRow>
                <DataRow label="Lot size (ft²)">{formatNumber(legal?.lotSizeSqFt, 0)}</DataRow>
                <DataRow label="Frontage (ft)">{formatNumber(legal?.frontageFt, 2)}</DataRow>
              </DataSection>

              <DataSection index="05" title="Valuation">
                <DataRow label="Assessed">{formatCurrency(values?.assessed, values?.currency)}</DataRow>
                <DataRow label="Assessed land">{formatCurrency(values?.assessedLand, values?.currency)}</DataRow>
                <DataRow label="Improvements">{formatCurrency(values?.assessedImprovement, values?.currency)}</DataRow>
                <DataRow label="Market">{formatCurrency(values?.market, values?.currency)}</DataRow>
                <DataRow label="Appraised">{formatCurrency(values?.appraised, values?.currency)}</DataRow>
                <DataRow label="Taxable">{formatCurrency(values?.taxable, values?.currency)}</DataRow>
                <DataRow label="Total">{formatCurrency(values?.total, values?.currency)}</DataRow>
                <DataRow label="Assessment year">{formatText(values?.assessmentYear)}</DataRow>
              </DataSection>

              <DataSection index="06" title="Taxes">
                <DataRow label="Annual tax">{formatCurrency(taxes?.annual, values?.currency)}</DataRow>
                <DataRow label="Amount due">{formatCurrency(taxes?.amountDue, values?.currency)}</DataRow>
                <DataRow label="Tax year">{formatText(taxes?.year)}</DataRow>
                <DataRow label="Status">{formatText(taxes?.status)}</DataRow>
                <DataRow label="Paid">{formatBool(taxes?.paid)}</DataRow>
                <DataRow label="Paid date">{formatDate(taxes?.paidDate)}</DataRow>
                <DataRow label="Rate">{formatNumber(taxes?.rate, 4)}</DataRow>
              </DataSection>

              <DataSection index="07" title="Latest Sale">
                <DataRow label="Date">{formatDate(sale?.date)}</DataRow>
                <DataRow label="Price">{formatCurrency(sale?.price, values?.currency)}</DataRow>
                <DataRow label="Grantor">{formatText(sale?.grantor)}</DataRow>
                <DataRow label="Grantee">{formatText(sale?.grantee)}</DataRow>
                <DataRow label="Book / page">{formatText([sale?.book, sale?.page].filter(Boolean).join(' / '))}</DataRow>
                <DataRow label="Instrument">{formatText(sale?.instrument)}</DataRow>
              </DataSection>

              {selected.history && selected.history.length > 0 && (
                <DataSection
                  index="08"
                  title="Sale & Transfer History"
                  aside={<span className="font-mono text-[8.5px] text-[#7a7f72]">{selected.history.length}</span>}
                >
                  <div className="space-y-1 py-0.5">
                    {selected.history.map((event, index) => (
                      <div
                        key={`${event.date ?? 'event'}-${index}`}
                        className="border-b border-[#222831]/10 py-0.5 last:border-0"
                      >
                        <div className="truncate font-serif text-[10.5px] text-[#2b3138]" title={historyCell(event)}>
                          {historyCell(event) || 'Unspecified transfer'}
                        </div>
                        {event.notes && (
                          <div className="mt-0.5 truncate font-serif text-[9px] italic text-[#7a7f72]" title={event.notes}>{event.notes}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </DataSection>
              )}

              {selected.characteristics && Object.keys(selected.characteristics).length > 0 && (
                <DataSection
                  index="09"
                  title="Characteristics"
                  aside={<span className="font-mono text-[8.5px] text-[#7a7f72]">{Object.keys(selected.characteristics).length}</span>}
                >
                  {Object.entries(selected.characteristics).map(([key, value]) => (
                    <DataRow key={key} label={key}>{formatText(value)}</DataRow>
                  ))}
                </DataSection>
              )}

              <DataSection
                index="10"
                title="Sources & Provenance"
                aside={<span className="font-mono text-[8.5px] text-[#7a7f72]">{selected.sources.length}</span>}
              >
                {selected.sources.map((source, index) => (
                  <div
                    key={`${source.kind}-${source.label}-${index}`}
                    className="border-b border-[#222831]/10 py-1 last:border-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-serif text-[11px] font-semibold text-[#2b3138]">{source.label}</span>
                      <span className="shrink-0 rounded-[2px] border border-[#222831]/25 px-1 py-0.5 font-mono text-[8px] uppercase tracking-wider text-[#6b6f62]">
                        {source.kind}
                      </span>
                    </div>
                    <div className="truncate font-mono text-[9px] text-[#7a7f72]" title={source.url ?? undefined}>
                      {source.url ?? 'no source URL'} · {formatDate(source.fetchedAt)}
                    </div>
                    {source.note && (
                      <div className="font-serif text-[9px] italic text-[#7a7f72]">{source.note}</div>
                    )}
                  </div>
                ))}
              </DataSection>

              <details className="group rounded-[2px] border border-[#222831]/15 bg-[#fffdf6]/60 px-2.5 py-1.5">
                <summary className="cursor-pointer list-none font-sans text-[9px] font-bold uppercase tracking-[0.12em] text-[#3f5c4a] transition-colors hover:text-[#222831]">
                  All source attributes · {rawEntries.length}
                  {enrichmentCount > 0 ? ` (${enrichmentCount} enriched)` : ''}
                </summary>
                <div className="mt-1 max-h-72 overflow-y-auto border-t border-[#222831]/15 pt-1">
                  {rawEntries.length === 0 ? (
                    <p className="py-2 font-serif text-[10.5px] italic text-[#7a7f72]">No raw attributes were published for this parcel.</p>
                  ) : (
                    rawEntries.map(entry => (
                      <DataRow key={entry.key} label={entry.label || entry.key}>{entry.value}</DataRow>
                    ))
                  )}
                </div>
              </details>
              <footer className="mt-0.5 flex items-center justify-between gap-2 border-t border-[#222831]/20 pt-1.5 font-sans text-[8px] uppercase tracking-[0.14em] text-[#7a7f72]">
                <span>{boundary ? 'Selected record outlined on the canvas' : 'No boundary to outline on the canvas'}</span>
                <span className="text-right">
                  {projectEpsg ? projectionDisplayCode(projectEpsg) : 'project coordinates'} · fetched {formatDate(selected.fetchedAt)}
                </span>
              </footer>
              </>
              )}
              </div>
            </article>
          )}
        </>
      )}
    </div>
  );
};

export default ParcelDataPanel;
