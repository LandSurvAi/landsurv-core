/**
 * PASDA (Pennsylvania Spatial Data Access) orthoimagery collections.
 *
 * The IDs are deliberately stable: saved sessions store them. The backend maps
 * each ID to a fixed, public PASDA ArcGIS MapServer; clients never supply a URL.
 */
export const PASDA_IMAGERY_SOURCES = [
  {
    id: 'pema-2021-2023',
    label: 'PEMA statewide 2021–2023 (0.5 ft)',
    coverage: 'Pennsylvania statewide',
  },
  {
    id: 'pema-2018-2020',
    label: 'PEMA statewide 2018–2020 (0.5 ft)',
    coverage: 'Pennsylvania statewide',
  },
  {
    id: 'philadelphia-2025',
    label: 'Philadelphia 2025',
    coverage: 'City of Philadelphia only',
  },
  {
    id: 'allentown-2025',
    label: 'Allentown 2025 (0.25 ft)',
    coverage: 'Allentown only',
  },
  {
    id: 'lancaster-2024',
    label: 'Lancaster County 2024',
    coverage: 'Lancaster County only',
  },
] as const;

export type PasdaSourceId = (typeof PASDA_IMAGERY_SOURCES)[number]['id'];

export const DEFAULT_PASDA_SOURCE: PasdaSourceId = 'pema-2021-2023';

export function isPasdaSourceId(value: unknown): value is PasdaSourceId {
  return PASDA_IMAGERY_SOURCES.some(source => source.id === value);
}

export function pasdaSourceLabel(id: PasdaSourceId | undefined): string {
  return PASDA_IMAGERY_SOURCES.find(source => source.id === id)?.label
    ?? PASDA_IMAGERY_SOURCES[0].label;
}
