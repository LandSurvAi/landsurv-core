import React from 'react';
import type { Settings } from '../types.ts';
import { DEFAULT_PASDA_SOURCE, PASDA_IMAGERY_SOURCES, isPasdaSourceId } from '../utils/pasdaImagery.ts';
import { getStateGisPortal, STATE_GIS_DIRECTORY } from '../constants/stateGisDirectory.ts';
import {
  getDefaultImageryForState,
  getImagerySourcesForState,
  getPublicImagerySource,
  PUBLIC_IMAGERY_SOURCES,
  resolveImageryTargetFromQuery,
  type PublicImagerySource,
} from '../utils/stateImagerySources.ts';

type GoogleMapsConfig = NonNullable<Settings['googleMaps']>;

export interface MapBasemapProviderSelectProps {
  googleMaps?: Settings['googleMaps'];
  onChange: (patch: Partial<GoogleMapsConfig>) => void;
  /** Optional detected project state abbreviation (pins that state's clearinghouse near the top). */
  detectedStateAbbr?: string | null;
  /** Compact styling for MapStatusFlyout / A2UISettingsSurface vs full SettingsPage. */
  variant?: 'settings-page' | 'compact';
  selectId?: string;
  collectionSelectId?: string;
  className?: string;
  testId?: string;
}

/**
 * Derive a single canonical `<select>` value representing the active basemap
 * provider across Google, USGS Federal, PASDA, and all 51 State Clearinghouses.
 */
export function currentBasemapSelectValue(googleMaps?: Settings['googleMaps']): string {
  const mapType = googleMaps?.mapType ?? 'naip';
  if (mapType === 'pasda') return 'pasda';
  if (mapType === 'usgs-topo') return 'source:usgs-topo';
  if (mapType === 'usgs-3dep-hillshade') return 'source:usgs-3dep-hillshade';
  if (mapType === 'state-imagery') {
    const srcId = googleMaps?.stateImagerySourceId;
    const src = getPublicImagerySource(srcId);
    if (src && src.stateAbbr === 'US') {
      return `source:${src.id}`;
    }
    if (src && src.stateAbbr !== 'US') {
      return src.stateAbbr === 'PA' ? 'pasda' : `state:${src.stateAbbr}`;
    }
    if (googleMaps?.stateAbbr) {
      return googleMaps.stateAbbr === 'PA' ? 'pasda' : `state:${googleMaps.stateAbbr}`;
    }
    return 'naip';
  }
  return mapType;
}

/**
 * Translate a `<select>` option value back into a `Settings['googleMaps']` patch.
 */
export function patchForBasemapSelectValue(
  rawValue: string,
  current?: Settings['googleMaps'],
): Partial<GoogleMapsConfig> {
  if (rawValue === 'naip' || rawValue === 'satellite' || rawValue === 'hybrid' || rawValue === 'roadmap' || rawValue === 'terrain') {
    return { mapType: rawValue };
  }
  if (rawValue === 'pasda') {
    const pasdaSource = current?.pasdaSource ?? DEFAULT_PASDA_SOURCE;
    return {
      mapType: 'pasda',
      pasdaSource,
      stateImagerySourceId: pasdaSource,
      stateAbbr: 'PA',
    };
  }
  if (rawValue.startsWith('source:')) {
    const sourceId = rawValue.slice('source:'.length);
    if (sourceId === 'usgs-topo') {
      return { mapType: 'usgs-topo', stateImagerySourceId: 'usgs-topo' };
    }
    if (sourceId === 'usgs-3dep-hillshade') {
      return { mapType: 'usgs-3dep-hillshade', stateImagerySourceId: 'usgs-3dep-hillshade' };
    }
    const target = resolveImageryTargetFromQuery(sourceId);
    if (target) {
      return {
        mapType: target.mapType,
        pasdaSource: target.pasdaSource ?? current?.pasdaSource,
        stateImagerySourceId: target.stateImagerySourceId,
        stateAbbr: target.stateAbbr,
      };
    }
  }
  if (rawValue.startsWith('state:')) {
    const abbr = rawValue.slice('state:'.length).toUpperCase();
    if (abbr === 'PA') {
      const pasdaSource = current?.pasdaSource ?? DEFAULT_PASDA_SOURCE;
      return {
        mapType: 'pasda',
        pasdaSource,
        stateImagerySourceId: pasdaSource,
        stateAbbr: 'PA',
      };
    }
    const defaultSrc = getDefaultImageryForState(abbr);
    return {
      mapType: 'state-imagery',
      stateImagerySourceId: defaultSrc.id,
      stateAbbr: abbr,
    };
  }
  // Fallback for raw mapType values
  return { mapType: 'naip' };
}

/**
 * Unified Basemap & 51-Jurisdiction State GIS Provider selector + secondary
 * Collection / Vintage picker (used in SettingsPage, A2UISettingsSurface, and
 * MapStatusFlyout so every individual state map provider is directly selectable
 * just like PASDA).
 */
export const MapBasemapProviderSelect: React.FC<MapBasemapProviderSelectProps> = ({
  googleMaps,
  onChange,
  detectedStateAbbr,
  variant = 'compact',
  selectId,
  collectionSelectId,
  className,
  testId,
}) => {
  const selectValue = currentBasemapSelectValue(googleMaps);
  const mapType = googleMaps?.mapType ?? 'naip';

  // Determine active state when a state clearinghouse provider is selected
  const activeStateAbbr: string | null = (() => {
    if (mapType === 'pasda') return 'PA';
    if (mapType === 'state-imagery') {
      const src = getPublicImagerySource(googleMaps?.stateImagerySourceId);
      if (src && src.stateAbbr !== 'US') return src.stateAbbr;
      if (googleMaps?.stateAbbr) return googleMaps.stateAbbr;
    }
    return null;
  })();

  const activePortal = activeStateAbbr ? getStateGisPortal(activeStateAbbr) : undefined;
  const stateCollections: PublicImagerySource[] = activeStateAbbr
    ? getImagerySourcesForState(activeStateAbbr)
    : [];

  const activeCollectionId =
    mapType === 'pasda'
      ? (googleMaps?.pasdaSource ?? DEFAULT_PASDA_SOURCE)
      : (googleMaps?.stateImagerySourceId ?? (stateCollections[0]?.id ?? ''));

  const activeCollection =
    stateCollections.find(c => c.id === activeCollectionId) ?? stateCollections[0];

  const isCompact = variant === 'compact';
  const defaultSelectCls = isCompact
    ? 'w-full rounded-md border border-white/[0.1] bg-[#060d17] px-2.5 py-1.5 text-[11px] text-slate-100 outline-none transition-colors focus:border-sky-400/60 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900'
    : 'w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 focus:ring-cyan-500 light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900';

  const detectedPortal = detectedStateAbbr ? getStateGisPortal(detectedStateAbbr) : undefined;
  const nationalExtra = PUBLIC_IMAGERY_SOURCES.filter(
    s => s.stateAbbr === 'US' && s.id !== 'usgs-naip',
  );

  return (
    <div className="space-y-2.5">
      <div>
        <select
          id={selectId}
          data-testid={testId}
          value={selectValue}
          onChange={e => onChange(patchForBasemapSelectValue(e.target.value, googleMaps))}
          className={className ?? defaultSelectCls}
        >
          <optgroup label="Nationwide Public & Federal (No API Key)">
            <option value="naip">NAIP (USDA Aerial) — default</option>
            {nationalExtra.map(src => (
              <option key={src.id} value={`source:${src.id}`}>
                {src.label}
              </option>
            ))}
          </optgroup>

          {detectedPortal && (
            <optgroup label={`Project State Clearinghouse (${detectedPortal.state})`}>
              <option value={detectedPortal.abbr === 'PA' ? 'pasda' : `state:${detectedPortal.abbr}`}>
                ★ {detectedPortal.shortName} ({detectedPortal.state} orthoimagery)
              </option>
            </optgroup>
          )}

          <optgroup label="Google Maps">
            <option value="satellite">Satellite (Google)</option>
            <option value="hybrid">Hybrid (Satellite + Labels)</option>
            <option value="roadmap">Roadmap</option>
            <option value="terrain">Terrain</option>
          </optgroup>

          <optgroup label="State GIS Clearinghouses (All 50 States + DC)">
            {/* Keep legacy value="pasda" for Pennsylvania so existing tests/bookmarks match */}
            {STATE_GIS_DIRECTORY.map(portal => {
              const optVal = portal.abbr === 'PA' ? 'pasda' : `state:${portal.abbr}`;
              const defSrc = getDefaultImageryForState(portal.abbr);
              const label =
                portal.abbr === 'PA'
                  ? 'PASDA (Pennsylvania orthoimagery)'
                  : `${portal.abbr} — ${portal.shortName} (${portal.state} · ${defSrc.shortLabel})`;
              return (
                <option key={portal.abbr} value={optVal}>
                  {label}
                </option>
              );
            })}
          </optgroup>
        </select>
      </div>

      {/* State Clearinghouse Collection / Vintage Picker (shown for PASDA AND any other selected state provider) */}
      {activeStateAbbr && stateCollections.length > 0 && (
        <div
          className={
            isCompact
              ? 'rounded-md border border-emerald-500/25 bg-emerald-500/5 p-2.5 light-theme:border-emerald-300 light-theme:bg-emerald-50'
              : 'rounded-md border border-emerald-500/25 bg-emerald-500/5 p-3 light-theme:border-emerald-300 light-theme:bg-emerald-50'
          }
        >
          <label
            htmlFor={collectionSelectId}
            className={
              isCompact
                ? 'mb-1 block text-[9.5px] font-semibold uppercase tracking-wider text-emerald-300 light-theme:text-emerald-800'
                : 'block text-sm font-medium text-gray-300 mb-1 light-theme:text-gray-700'
            }
          >
            {activeStateAbbr === 'PA'
              ? 'PASDA image set'
              : `${activePortal?.shortName ?? activeStateAbbr} imagery collection`}
          </label>
          <select
            id={collectionSelectId}
            value={activeCollectionId}
            onChange={e => {
              const nextId = e.target.value;
              if (activeStateAbbr === 'PA' && isPasdaSourceId(nextId)) {
                onChange({
                  mapType: 'pasda',
                  pasdaSource: nextId,
                  stateImagerySourceId: nextId,
                  stateAbbr: 'PA',
                });
              } else {
                onChange({
                  mapType: 'state-imagery',
                  stateImagerySourceId: nextId,
                  stateAbbr: activeStateAbbr,
                });
              }
            }}
            className={defaultSelectCls}
          >
            {activeStateAbbr === 'PA'
              ? PASDA_IMAGERY_SOURCES.map(source => (
                  <option key={source.id} value={source.id}>
                    {source.label}
                  </option>
                ))
              : stateCollections.map(source => (
                  <option key={source.id} value={source.id}>
                    {source.label}
                  </option>
                ))}
          </select>
          <p
            className={
              isCompact
                ? 'mt-1 text-[10px] leading-snug text-slate-400 light-theme:text-gray-600'
                : 'mt-1 text-xs text-gray-500 light-theme:text-gray-500'
            }
          >
            {activeCollection?.coverage ?? `${activePortal?.state ?? activeStateAbbr} statewide`}.{' '}
            {activePortal?.portalUrl && (
              <>
                Source:{' '}
                <a
                  href={activePortal.portalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan-400 hover:text-cyan-300 underline light-theme:text-cyan-700"
                >
                  {activePortal.shortName}
                </a>
                .
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
};
