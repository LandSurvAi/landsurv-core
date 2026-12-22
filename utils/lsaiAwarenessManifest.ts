import type { AoiBoundary } from '../types.ts';

export interface AoiManifestEntry {
  id: string;
  name: string;
  polylineId: string;
  source: string;
  active: boolean;
  areaSqFt: number | null;
  areaAcres: number | null;
}

export interface AoiManifestSummary {
  count: number;
  activeAoiBoundaryId: string | null;
  activeAoiName: string | null;
  activeAoiSource: string | null;
  activeAoiAreaSqFt: number | null;
  activeAoiAreaAcres: number | null;
  boundaries: AoiManifestEntry[];
}

/**
 * Compact AOI facts for the LSAI Project Manifest. The assistant could not see
 * held AOIs before this summary existed, which is why a drawn rectangle never
 * showed up in a normal LSAI turn.
 */
export function buildAoiManifestSummary(
  aois: readonly AoiBoundary[] | null | undefined,
  activeAoiBoundaryId: string | null | undefined,
  areasSqFt?: Record<string, number> | null,
): AoiManifestSummary {
  const boundaries = (aois ?? []).map((aoi): AoiManifestEntry => {
    const areaSqFt = Number(areasSqFt?.[aoi.id]);
    const hasArea = Number.isFinite(areaSqFt) && areaSqFt > 0;
    return {
      id: aoi.id,
      name: aoi.name,
      polylineId: aoi.polylineId,
      source: aoi.source ?? 'drawn',
      active: aoi.id === activeAoiBoundaryId,
      areaSqFt: hasArea ? Math.round(areaSqFt * 100) / 100 : null,
      areaAcres: hasArea ? Math.round((areaSqFt / 43_560) * 10_000) / 10_000 : null,
    };
  });
  const active = boundaries.find(entry => entry.active) ?? null;
  return {
    count: boundaries.length,
    activeAoiBoundaryId: active?.id ?? null,
    activeAoiName: active?.name ?? null,
    activeAoiSource: active?.source ?? null,
    activeAoiAreaSqFt: active?.areaSqFt ?? null,
    activeAoiAreaAcres: active?.areaAcres ?? null,
    boundaries,
  };
}
