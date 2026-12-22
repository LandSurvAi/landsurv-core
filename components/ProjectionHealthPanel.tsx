import React, { useEffect, useMemo, useState } from 'react';
import type { ProjectionSetting } from '../types.ts';
import {
  combinedGridFactor,
  gridDistanceToGround,
  heightToMeters,
  metersToHeight,
  type HeightUnit,
} from '../utils/crs/distortion.ts';
import { lookupElevationAt } from '../services/elevationLookup.ts';
import {
  ensureCrsRegistered,
  getCrsDefinition,
  isCrsRegistered,
} from '../utils/crs/registry.ts';
import { authoritativeEpsgForProjection, projectionDisplayCode, projectionStates, projectionZones } from '../utils/projections.ts';
import {
  buildProjectionHealth,
  formatProjectionNotation,
  projectWgs84,
  projectionCodeLabel,
  scaleFactorAt,
  unprojectToWgs84,
  type ProjectionHealthCheck,
} from '../utils/projectionHealth.ts';

interface ProjectionHealthPanelProps {
  projection?: ProjectionSetting | null;
  bbox?: [number, number, number, number] | null;
  gpsPosition?: { latitude: number; longitude: number } | null;
  onApplyZone?: (epsg: number, zoneName: string) => void;
}

const inputClass =
  'w-full rounded-md border border-white/[0.1] bg-[#060d17] px-2.5 py-1.5 text-[11px] text-slate-100 outline-none transition-colors focus:border-sky-400/60';

const CHECK_TONE: Record<ProjectionHealthCheck['status'], string> = {
  ok: 'bg-emerald-400',
  warn: 'bg-amber-400',
  error: 'bg-rose-500',
  info: 'bg-sky-400',
};

const formatNumber = (value: number): string =>
  value.toLocaleString(undefined, { maximumFractionDigits: 3, minimumFractionDigits: 3 });

const formatPpm = (scale: number): string => {
  const ppm = (scale - 1) * 1e6;
  return `${ppm >= 0 ? '+' : ''}${ppm.toFixed(0)} ppm`;
};

const unitAbbreviation = (label: string | null | undefined): string => {
  if (label === 'U.S. Survey Foot') return 'ftUS';
  if (label === 'International Foot') return 'ift';
  if (label === 'Meters') return 'm';
  return 'units';
};

const ProjectionHealthPanel: React.FC<ProjectionHealthPanelProps> = ({
  projection,
  bbox,
  gpsPosition,
  onApplyZone,
}) => {
  const [registrationTick, setRegistrationTick] = useState(0);
  const [direction, setDirection] = useState<'forward' | 'inverse'>('forward');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [easting, setEasting] = useState('');
  const [northing, setNorthing] = useState('');
  const [copied, setCopied] = useState(false);
  const [elevationInput, setElevationInput] = useState('');
  const [elevationSource, setElevationSource] = useState<string | null>(null);
  const [elevationError, setElevationError] = useState<string | null>(null);
  const [elevationLoading, setElevationLoading] = useState(false);
  const [gridDistanceInput, setGridDistanceInput] = useState('5280');

  const location = useMemo(() => {
    if (
      gpsPosition &&
      Number.isFinite(gpsPosition.latitude) &&
      Number.isFinite(gpsPosition.longitude)
    ) {
      return {
        latitude: gpsPosition.latitude,
        longitude: gpsPosition.longitude,
        label: 'GPS fix',
      };
    }
    if (bbox && bbox.length === 4 && bbox.every(Number.isFinite)) {
      const [west, south, east, north] = bbox;
      const lon = east >= west ? (west + east) / 2 : ((west + east + 360) / 2) % 360 - 180;
      return { latitude: (south + north) / 2, longitude: lon, label: 'project area' };
    }
    return null;
  }, [bbox, gpsPosition]);

  useEffect(() => {
    const epsg = projection?.epsg;
    if (!epsg || isCrsRegistered(epsg)) return;
    let cancelled = false;
    void ensureCrsRegistered(epsg).then(() => {
      if (!cancelled) setRegistrationTick(tick => tick + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [projection?.epsg]);

  const report = useMemo(
    () =>
      buildProjectionHealth(projection, {
        definition: projection?.epsg
          ? getCrsDefinition(authoritativeEpsgForProjection(projection.epsg) ?? -1)
          : null,
        location,
      }),
    // registrationTick forces a recompute after an on-demand definition loads.
    [projection, location, registrationTick],
  );

  const forwardResult = useMemo(() => {
    if (direction !== 'forward' || !latitude.trim() || !longitude.trim()) return null;
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return projectWgs84(lat, lon, projection?.epsg ?? null);
  }, [direction, latitude, longitude, projection?.epsg, registrationTick]);

  const inverseResult = useMemo(() => {
    if (direction !== 'inverse' || !easting.trim() || !northing.trim()) return null;
    const e = Number(easting);
    const n = Number(northing);
    if (!Number.isFinite(e) || !Number.isFinite(n)) return null;
    return unprojectToWgs84(e, n, projection?.epsg ?? null);
  }, [direction, easting, northing, projection?.epsg, registrationTick]);

  const zoneRanking = useMemo(() => {
    const stateCode = projectionStates.find(state => state.name === projection?.state)?.code;
    const zones = stateCode ? projectionZones[stateCode] ?? [] : [];
    if (!location || zones.length < 2) return [];
    return zones
      .map(zone => ({
        name: zone.name,
        epsg: zone.epsg,
        scale: scaleFactorAt(location.latitude, location.longitude, zone.epsg),
      }))
      .filter(
        (row): row is { name: string; epsg: number; scale: number } => row.scale != null,
      )
      .sort((a, b) => Math.abs(a.scale - 1) - Math.abs(b.scale - 1));
  }, [projection?.state, location, registrationTick]);

  const heightUnit: HeightUnit =
    report.unitsLabel === 'Meters'
      ? 'm'
      : report.unitsLabel === 'International Foot'
        ? 'ift'
        : 'ftUS';
  const heightUnitLabel =
    heightUnit === 'm' ? 'm' : heightUnit === 'ift' ? 'ift' : 'ftUS';

  const factorPoint = useMemo(() => {
    if (location) {
      return { latitude: location.latitude, longitude: location.longitude, label: location.label };
    }
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (
      latitude.trim() &&
      longitude.trim() &&
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lon) <= 180
    ) {
      return { latitude: lat, longitude: lon, label: 'entered coordinate' };
    }
    if (easting.trim() && northing.trim()) {
      const east = Number(easting);
      const north = Number(northing);
      if (Number.isFinite(east) && Number.isFinite(north)) {
        const back = unprojectToWgs84(east, north, projection?.epsg ?? null);
        if (back) return { ...back, label: 'entered coordinate' };
      }
    }
    return null;
    // registrationTick: a zone definition can load after the first render.
  }, [location, latitude, longitude, easting, northing, projection?.epsg, registrationTick]);

  const elevationValue = Number(elevationInput);
  const elevationMeters =
    elevationInput.trim() !== '' && Number.isFinite(elevationValue)
      ? heightToMeters(elevationValue, heightUnit)
      : null;

  const gridFactor = useMemo(() => {
    if (!factorPoint || elevationMeters == null) return null;
    return combinedGridFactor({
      latitude: factorPoint.latitude,
      longitude: factorPoint.longitude,
      epsg: projection?.epsg ?? null,
      ellipsoidHeightMeters: elevationMeters,
    });
  }, [factorPoint, elevationMeters, projection?.epsg, registrationTick]);

  const gridDistanceValue = Number(gridDistanceInput);
  const groundDistance =
    gridFactor &&
    gridDistanceInput.trim() !== '' &&
    Number.isFinite(gridDistanceValue) &&
    gridDistanceValue > 0
      ? gridDistanceToGround(gridDistanceValue, gridFactor.combinedFactor)
      : null;

  const handleLookupElevation = async () => {
    if (!factorPoint) {
      setElevationError('Set a project location or enter a coordinate first.');
      return;
    }
    setElevationLoading(true);
    setElevationError(null);
    try {
      const result = await lookupElevationAt(factorPoint.latitude, factorPoint.longitude);
      setElevationInput(metersToHeight(result.meters, heightUnit).toFixed(2));
      setElevationSource(`${result.sourceLabel} (${result.verticalDatum})`);
    } catch (err) {
      setElevationError(err instanceof Error ? err.message : 'Elevation lookup failed.');
    } finally {
      setElevationLoading(false);
    }
  };

  const summary = report.summary;
  const summaryLabel =
    summary === 'healthy'
      ? 'Healthy'
      : summary === 'review'
        ? 'Review'
        : summary === 'blocked'
          ? 'Blocked'
          : 'No CRS';
  const summaryTone =
    summary === 'healthy'
      ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
      : summary === 'review'
        ? 'border-amber-400/40 bg-amber-500/10 text-amber-200'
        : summary === 'blocked'
          ? 'border-rose-400/40 bg-rose-500/10 text-rose-200'
          : 'border-white/[0.12] bg-white/[0.04] text-slate-300';

  const facts: Array<{ label: string; value: string }> = [
    { label: 'Datum', value: report.datum ?? 'Unknown' },
    {
      label: 'Reference epoch',
      value: report.epoch != null ? report.epoch.toFixed(2) : 'Not applicable',
    },
    { label: 'Units', value: report.unitsLabel ?? 'Unknown' },
    { label: 'Projection', value: report.method ?? 'Unknown' },
    { label: 'Zone / EPSG', value: projectionCodeLabel(report.epsg) },
    { label: 'Transformation', value: report.transformation },
    {
      label: 'Grid',
      value: report.grid
        ? report.grid.loaded
          ? `${report.grid.required} (loaded)`
          : `${report.grid.required} (missing)`
        : 'None required',
    },
    {
      label: 'Scale factor',
      value:
        report.scaleFactor != null
          ? `${report.scaleFactor.toFixed(6)} (${formatPpm(report.scaleFactor)})`
          : 'Needs a location',
    },
    {
      label: 'Grid north',
      value:
        report.convergenceDegrees != null
          ? `${report.convergenceDegrees.toFixed(3)}° from true north`
          : 'Needs a location',
    },
  ];

  const notation = formatProjectionNotation(projection, report);

  const handleCopyNotation = async () => {
    try {
      await navigator.clipboard.writeText(notation);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard is unavailable outside a secure context; the text stays selectable.
    }
  };

  const handleUseLocation = () => {
    if (!location) return;
    setLatitude(location.latitude.toFixed(6));
    setLongitude(location.longitude.toFixed(6));
  };

  return (
    <section
      data-testid="a2ui-projection-health"
      className="rounded-lg border border-white/[0.08] bg-black/20 p-3 sm:col-span-2"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-400">
            Projection Health
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-500">
            What this CRS actually carries, how far it is from ground scale, and the notation it exports.
          </p>
        </div>
        <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${summaryTone}`}>
          {summaryLabel}
        </span>
      </div>

      <dl className="mt-2.5 grid grid-cols-2 gap-px overflow-hidden rounded border border-white/[0.06] bg-white/[0.04] sm:grid-cols-4">
        {facts.map(fact => (
          <div key={fact.label} className="min-w-0 bg-[#060d17] px-2 py-1.5">
            <dt className="text-[8px] font-bold uppercase tracking-[0.12em] text-slate-500">
              {fact.label}
            </dt>
            <dd className="mt-0.5 truncate font-mono text-[9.5px] text-slate-300" title={fact.value}>
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-3 rounded border border-white/[0.08] bg-black/25 p-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-400">
              Grid ↔ ground
            </p>
            <p className="mt-0.5 text-[10px] leading-snug text-slate-500">
              Combined grid factor = grid scale factor × elevation factor. Coordinates give k; the elevation gives e.
            </p>
          </div>
          <span className="shrink-0 font-mono text-[9px] text-slate-500">CF = k × e</span>
        </div>

        <div className="mt-2 flex flex-wrap items-end gap-2">
          <div className="min-w-[8.5rem] flex-1">
            <label
              htmlFor="projection-health-elevation"
              className="mb-1 block text-[9px] font-semibold uppercase tracking-wider text-slate-500"
            >
              Elevation ({heightUnitLabel}, orthometric)
            </label>
            <input
              id="projection-health-elevation"
              type="text"
              inputMode="decimal"
              value={elevationInput}
              onChange={event => {
                setElevationInput(event.target.value);
                setElevationSource(null);
              }}
              placeholder="350.00"
              className={inputClass}
            />
          </div>
          <button
            type="button"
            onClick={() => void handleLookupElevation()}
            disabled={!factorPoint || elevationLoading}
            className="rounded border border-emerald-400/30 bg-emerald-500/10 px-2 py-1.5 text-[9.5px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {elevationLoading ? 'Looking up…' : '3DEP lookup'}
          </button>
        </div>

        {!factorPoint && (
          <p className="mt-1.5 text-[9.5px] leading-snug text-amber-300/85">
            Set a project location or enter a coordinate in the transform below to compute the factor.
          </p>
        )}
        {elevationSource && (
          <p className="mt-1.5 text-[9px] leading-snug text-slate-500">
            Elevation from {elevationSource}. 3DEP is a bare-earth surface and an orthometric height, not an ellipsoid
            height; in Pennsylvania the difference is about 5 ppm.
          </p>
        )}
        {elevationError && (
          <p className="mt-1.5 text-[9px] leading-snug text-rose-300/85">{elevationError}</p>
        )}

        {gridFactor ? (
          <>
            <dl
              data-testid="projection-health-combined-factor"
              className="mt-2 grid grid-cols-2 gap-px overflow-hidden rounded border border-white/[0.06] bg-white/[0.04] sm:grid-cols-4"
            >
              {[
                { label: 'Grid k', value: gridFactor.gridScaleFactor.toFixed(8) },
                { label: 'Elevation e', value: gridFactor.elevationFactor.toFixed(8) },
                { label: 'Combined CF', value: gridFactor.combinedFactor.toFixed(8) },
                {
                  label: 'Distortion',
                  value: `${gridFactor.distortionPpm >= 0 ? '+' : ''}${gridFactor.distortionPpm.toFixed(1)} ppm`,
                },
              ].map(item => (
                <div key={item.label} className="min-w-0 bg-[#060d17] px-2 py-1.5">
                  <dt className="text-[8px] font-bold uppercase tracking-[0.12em] text-slate-500">{item.label}</dt>
                  <dd className="mt-0.5 truncate font-mono text-[9.5px] text-sky-200" title={item.value}>
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>

            <p className="mt-1 font-mono text-[9px] leading-relaxed text-slate-500">
              ground = grid ÷ {gridFactor.combinedFactor.toFixed(8)} · grid = ground ×{' '}
              {gridFactor.combinedFactor.toFixed(8)}
            </p>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label
                htmlFor="projection-health-grid-distance"
                className="text-[9px] font-semibold uppercase tracking-wider text-slate-500"
              >
                Grid distance ({unitAbbreviation(report.unitsLabel)})
              </label>
              <input
                id="projection-health-grid-distance"
                type="text"
                inputMode="decimal"
                value={gridDistanceInput}
                onChange={event => setGridDistanceInput(event.target.value)}
                className="w-24 rounded-md border border-white/[0.1] bg-[#060d17] px-2 py-1 text-[10px] text-slate-100 outline-none transition-colors focus:border-sky-400/60"
              />
              <span className="text-[10px] text-slate-600">→</span>
              <span data-testid="projection-health-ground-distance" className="font-mono text-[10px] text-sky-200">
                {groundDistance != null
                  ? `${formatNumber(groundDistance)} ${unitAbbreviation(report.unitsLabel)} ground`
                  : '—'}
              </span>
            </div>

            <p className="mt-1.5 text-[9px] leading-snug text-slate-500">
              Point value at {factorPoint?.label}. The factor changes across a large project, so compute it at the
              centroid or at each corner and report the spread.
            </p>
          </>
        ) : (
          factorPoint &&
          elevationInput.trim() !== '' && (
            <p className="mt-1.5 text-[9.5px] leading-snug text-amber-300/85">
              {projection?.epsg
                ? 'Enter a numeric elevation to compute the combined factor.'
                : 'Select a CRS first.'}
            </p>
          )
        )}
      </div>

      <ul className="mt-2.5 space-y-1">
        {report.checks.map(check => (
          <li key={check.id} className="flex items-start gap-1.5">
            <span className={`mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full ${CHECK_TONE[check.status]}`} />
            <p className="text-[10px] leading-snug text-slate-400">
              <span className="font-semibold text-slate-300">{check.label}:</span> {check.detail}
            </p>
          </li>
        ))}
      </ul>

      {zoneRanking.length > 1 && (
        <div className="mt-3 border-t border-white/[0.07] pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-400">
              Zones at {location?.label ?? 'this location'}
            </span>
            <span className="text-[9px] text-slate-500">closest to ground scale</span>
          </div>
          <div className="mt-1.5 space-y-1">
            {zoneRanking.map((row, index) => (
              <div
                key={row.epsg}
                className="flex items-center justify-between gap-2 rounded border border-white/[0.06] bg-white/[0.02] px-2 py-1"
              >
                <div className="min-w-0">
                  <span className="text-[10.5px] font-medium text-slate-200">{row.name}</span>
                  <span className="ml-1.5 font-mono text-[9px] text-slate-500">{projectionDisplayCode(row.epsg)}</span>
                  {index === 0 && (
                    <span className="ml-1.5 rounded border border-emerald-400/30 bg-emerald-500/10 px-1 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-emerald-300">
                      best
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-mono text-[9.5px] text-slate-400">{formatPpm(row.scale)}</span>
                  {onApplyZone && row.epsg !== projection?.epsg && (
                    <button
                      type="button"
                      onClick={() => onApplyZone(row.epsg, row.name)}
                      className="rounded border border-sky-400/30 bg-sky-400/10 px-1.5 py-0.5 text-[9px] font-semibold text-sky-200 transition-colors hover:bg-sky-400/20"
                    >
                      Use
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 border-t border-white/[0.07] pt-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-400">
            Coordinate transform
          </span>
          <div className="flex items-center gap-1">
            {(['forward', 'inverse'] as const).map(mode => (
              <button
                key={mode}
                type="button"
                onClick={() => setDirection(mode)}
                aria-pressed={direction === mode}
                className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold transition-colors ${
                  direction === mode
                    ? 'border-sky-400/50 bg-sky-400/20 text-sky-100'
                    : 'border-white/[0.08] bg-white/[0.03] text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode === 'forward' ? 'WGS84 → CRS' : 'CRS → WGS84'}
              </button>
            ))}
          </div>
        </div>

        {direction === 'forward' ? (
          <div className="mt-2 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="projection-health-lat" className="mb-1 block text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                  Latitude
                </label>
                <input
                  id="projection-health-lat"
                  type="text"
                  inputMode="decimal"
                  value={latitude}
                  onChange={event => setLatitude(event.target.value)}
                  placeholder="39.952600"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="projection-health-lon" className="mb-1 block text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                  Longitude
                </label>
                <input
                  id="projection-health-lon"
                  type="text"
                  inputMode="decimal"
                  value={longitude}
                  onChange={event => setLongitude(event.target.value)}
                  placeholder="-75.165200"
                  className={inputClass}
                />
              </div>
            </div>
            {location && (
              <button
                type="button"
                onClick={handleUseLocation}
                className="rounded border border-white/[0.1] bg-white/[0.03] px-2 py-1 text-[9.5px] font-semibold text-slate-300 transition-colors hover:border-sky-400/40 hover:text-sky-200"
              >
                Use {location.label}
              </button>
            )}
            <div className="rounded border border-white/[0.07] bg-black/20 px-2.5 py-1.5 font-mono text-[10px] text-slate-300">
              {forwardResult ? (
                <>
                  <span>
                    E <strong className="text-sky-200">{formatNumber(forwardResult.easting)}</strong>{' '}
                    {unitAbbreviation(forwardResult.unitLabel)}
                  </span>
                  <span className="mx-2 text-slate-600">·</span>
                  <span>
                    N <strong className="text-sky-200">{formatNumber(forwardResult.northing)}</strong>{' '}
                    {unitAbbreviation(forwardResult.unitLabel)}
                  </span>
                  {forwardResult.eastingMeters != null && forwardResult.northingMeters != null && (
                    <div className="mt-0.5 text-[9px] text-slate-500">
                      {formatNumber(forwardResult.eastingMeters)} m E ·{' '}
                      {formatNumber(forwardResult.northingMeters)} m N
                    </div>
                  )}
                </>
              ) : (
                <span className="text-slate-500">
                  {projection?.epsg
                    ? 'Enter a WGS84 coordinate to project it.'
                    : 'Select a CRS first.'}
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-2 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="projection-health-easting" className="mb-1 block text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                  Easting ({unitAbbreviation(report.unitsLabel)})
                </label>
                <input
                  id="projection-health-easting"
                  type="text"
                  inputMode="decimal"
                  value={easting}
                  onChange={event => setEasting(event.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="projection-health-northing" className="mb-1 block text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                  Northing ({unitAbbreviation(report.unitsLabel)})
                </label>
                <input
                  id="projection-health-northing"
                  type="text"
                  inputMode="decimal"
                  value={northing}
                  onChange={event => setNorthing(event.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            <div className="rounded border border-white/[0.07] bg-black/20 px-2.5 py-1.5 font-mono text-[10px] text-slate-300">
              {inverseResult ? (
                <>
                  <span>
                    Lat <strong className="text-sky-200">{inverseResult.latitude.toFixed(8)}</strong>
                  </span>
                  <span className="mx-2 text-slate-600">·</span>
                  <span>
                    Lon <strong className="text-sky-200">{inverseResult.longitude.toFixed(8)}</strong>
                  </span>
                </>
              ) : (
                <span className="text-slate-500">
                  {projection?.epsg
                    ? 'Enter a projected coordinate to convert it to WGS84.'
                    : 'Select a CRS first.'}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="mt-3 flex items-start justify-between gap-2 border-t border-white/[0.07] pt-2.5">
        <p className="min-w-0 select-all font-mono text-[9px] leading-relaxed text-slate-400">
          {notation}
        </p>
        <button
          type="button"
          onClick={() => void handleCopyNotation()}
          disabled={!projection?.epsg}
          className="shrink-0 rounded border border-white/[0.1] bg-white/[0.03] px-2 py-1 text-[9.5px] font-semibold text-slate-300 transition-colors hover:border-sky-400/40 hover:text-sky-200 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {copied ? 'Copied' : 'Copy notation'}
        </button>
      </div>
    </section>
  );
};

export default ProjectionHealthPanel;
