import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface UserMapLocation {
  country: string;
  countryCode: string;
  region: string;
  city: string;
  latitude: number;
  longitude: number;
  visitors: number;
  pageViews: number;
}

interface UserMapTotals {
  visitors: number;
  pageViews: number;
  mappedVisitors: number;
  mappedPageViews: number;
  uniqueIps: number;
  resolvedIps: number;
  unresolvedIps: number;
}

interface UserMapGeoStats {
  provider: string;
  uniqueIps: number;
  lookups: number;
  cached: number;
  skipped: number;
  resolved: number;
  degraded: boolean;
}

interface UserMapSnapshot {
  locations: UserMapLocation[];
  totals: UserMapTotals;
  includeDeveloper: boolean;
  developerExcluded: { visitors: number };
  geo: UserMapGeoStats;
  generatedAt: string;
}

interface DevOpsUserMapPanelProps {
  apiBase?: string;
  sessionToken?: string;
  /** Approved "it's me" devices are excluded while this is false. */
  includeDeveloper: boolean;
  onToggleDeveloper: () => void;
}

const number = (value: number): string => Math.round(value).toLocaleString();

/** Leaflet renders tooltip/popup strings as HTML. */
const esc = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const locationLabel = (location: UserMapLocation): string => {
  const city = location.city || location.region || location.country;
  const region = location.region && location.region !== city ? location.region : '';
  return [city, region].filter(Boolean).join(', ');
};

const readError = async (response: Response): Promise<string> => {
  try {
    const body = await response.json();
    return String(body?.error || body?.message || `Request failed (${response.status}).`);
  } catch {
    return `Request failed (${response.status}).`;
  }
};

export const DevOpsUserMapPanel: React.FC<DevOpsUserMapPanelProps> = ({
  apiBase,
  sessionToken,
  includeDeveloper,
  onToggleDeveloper,
}) => {
  const base = String(apiBase || '').trim().replace(/\/+$/, '');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const fittedRef = useRef(false);

  const [snapshot, setSnapshot] = useState<UserMapSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!sessionToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '2000' });
      if (includeDeveloper) params.set('includeDeveloper', '1');
      const response = await fetch(`${base}/api/devops/visitor-map?${params.toString()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setSnapshot(await response.json() as UserMapSnapshot);
      setCheckedAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'User map unavailable.');
    } finally {
      setLoading(false);
    }
  }, [base, includeDeveloper, sessionToken]);

  useEffect(() => {
    void load();
  }, [load]);

  // Create the Leaflet map once; markers are replaced by the effect below.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      minZoom: 2,
      maxZoom: 12,
      worldCopyJump: true,
      zoomControl: true,
    });
    map.setView([24, 0], 2);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    fittedRef.current = false;

    // The tab mounts while the panel is still sizing; without this the map
    // can think its container is 0x0 and render blank.
    const resize = () => map.invalidateSize();
    const timer = window.setTimeout(resize, 120);
    window.addEventListener('resize', resize);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', resize);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  const locations = snapshot?.locations ?? [];

  // Replace aggregate bubbles whenever the snapshot changes.
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    if (locations.length === 0) return;

    const busiest = Math.max(...locations.map((location) => location.visitors), 1);

    for (const location of locations) {
      const radius = 7 + 24 * Math.sqrt(location.visitors / busiest);
      const marker = L.circleMarker([location.latitude, location.longitude], {
        radius,
        color: '#22d3ee',
        weight: 1.5,
        opacity: 0.9,
        fillColor: '#22d3ee',
        fillOpacity: 0.26,
      });

      marker.bindTooltip(
        `${esc(locationLabel(location))} · ${number(location.visitors)} device${location.visitors === 1 ? '' : 's'}`,
        { direction: 'top', opacity: 0.95 },
      );
      marker.bindPopup(
        `<div style="font-family:inherit;min-width:170px">`
          + `<div style="font-weight:600;font-size:13px;color:#0f172a">${esc(locationLabel(location))}</div>`
          + `<div style="margin-top:2px;font-size:11px;color:#64748b">${esc(location.country)}</div>`
          + `<div style="margin-top:8px;font-size:12px;color:#0f172a">`
          + `<strong>${number(location.visitors)}</strong> device${location.visitors === 1 ? '' : 's'}`
          + ` · <strong>${number(location.pageViews)}</strong> page views`
          + `</div>`
          + `<div style="margin-top:6px;font-size:10px;color:#94a3b8">City totals only — no individual users</div>`
          + `</div>`,
        { maxWidth: 260 },
      );
      marker.addTo(layer);
    }

    if (!fittedRef.current) {
      const bounds = L.latLngBounds(locations.map((location) => [location.latitude, location.longitude] as [number, number]));
      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.25), { maxZoom: 5 });
        fittedRef.current = true;
      }
    }
  }, [locations]);

  const countryCount = useMemo(
    () => new Set(locations.map((location) => location.countryCode || location.country)).size,
    [locations],
  );
  const cityCount = locations.length;
  const mappedShare = snapshot && snapshot.totals.visitors > 0
    ? Math.round((snapshot.totals.mappedVisitors / snapshot.totals.visitors) * 100)
    : 0;
  const topLocations = locations.slice(0, 12);
  const busiest = locations[0]?.visitors ?? 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">User map</h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-400">
            Where devices are concentrated, aggregated by city. Bubble size follows the number of
            devices, not individuals — no IP address or per-visitor point is shown.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {checkedAt && (
            <span className="font-mono text-xs text-slate-500">
              updated {new Date(checkedAt).toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={onToggleDeveloper}
            aria-pressed={includeDeveloper}
            title={
              includeDeveloper
                ? 'Approved “it’s me” devices are included in the map. Click to exclude them.'
                : 'Approved “it’s me” devices are excluded from the map so your own usage does not skew it. Click to include them.'
            }
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
              includeDeveloper
                ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200'
                : 'border-slate-700 bg-slate-900/40 text-slate-300 hover:border-slate-500 hover:text-slate-100'
            }`}
          >
            {includeDeveloper ? 'Hide my devices' : 'Show my devices'}
          </button>
          <button
            type="button"
            onClick={() => { void load(); }}
            disabled={loading}
            className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-sm text-cyan-200 transition-colors hover:bg-cyan-500/20 disabled:border-slate-700 disabled:text-slate-500"
          >
            {loading ? 'Locating…' : 'Refresh map'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-800/50 bg-rose-950/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/5 bg-white/5 sm:grid-cols-4">
        {[
          { label: 'Devices mapped', value: number(snapshot?.totals.mappedVisitors ?? 0), hint: `${mappedShare}% of visitors` },
          { label: 'Cities', value: number(cityCount), hint: 'One bubble per city' },
          { label: 'Countries', value: number(countryCount), hint: 'Distinct countries' },
          { label: 'Mapped page views', value: number(snapshot?.totals.mappedPageViews ?? 0), hint: 'From located devices' },
        ].map((metric) => (
          <div key={metric.label} className="bg-[#08131e] px-4 py-3">
            <div className="text-[10px] uppercase tracking-[0.14em] text-slate-500">{metric.label}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-slate-100">{metric.value}</div>
            <div className="mt-0.5 truncate text-[10px] text-slate-500">{metric.hint}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,1fr)]">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#08111b]">
          <div className="relative h-[460px] w-full">
            <div ref={containerRef} className="h-full w-full" aria-label="Aggregate visitor concentration map" />

            {locations.length > 0 && (
              <div
                className="pointer-events-none absolute bottom-6 left-3 rounded-lg border border-slate-700/80 bg-slate-950/85 px-3 py-2 text-[10px] text-slate-300 shadow-lg backdrop-blur"
                style={{ zIndex: 500 }}
              >
                <div className="font-semibold uppercase tracking-[0.12em] text-slate-500">Bubble size</div>
                <div className="mt-1.5 flex items-end gap-2">
                  {[8, 16, 28].map((size) => (
                    <span key={size} className="flex flex-col items-center gap-1">
                      <span
                        className="rounded-full border border-cyan-300/70 bg-cyan-400/25"
                        style={{ width: size, height: size }}
                      />
                      <span className="tabular-nums text-slate-500">
                        {size === 8 ? '1–2' : size === 16 ? '5+' : '20+'}
                      </span>
                    </span>
                  ))}
                  <span className="ml-1 text-slate-500">devices</span>
                </div>
              </div>
            )}

            {locations.length === 0 && !loading && (
              <div
                className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/50 p-6"
                style={{ zIndex: 500 }}
              >
                <div className="max-w-sm rounded-lg border border-slate-700 bg-slate-950/90 px-5 py-4 text-center shadow-xl">
                  <p className="text-sm font-semibold text-slate-200">
                    {snapshot?.totals.uniqueIps === 0
                      ? 'No routable IP addresses yet'
                      : 'No locations resolved'}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    {snapshot?.totals.uniqueIps === 0
                      ? 'Visitors need a public IP address before they can appear on the map.'
                      : 'The geolocation provider returned no city for these addresses. Refresh to retry.'}
                  </p>
                </div>
              </div>
            )}

            {loading && locations.length === 0 && (
              <div
                className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/60"
                style={{ zIndex: 500 }}
              >
                <p className="text-sm text-slate-400">Locating visitor concentrations…</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 px-4 py-3 text-[11px] text-slate-500">
            <span>
              {snapshot
                ? `${number(snapshot.totals.mappedVisitors)} of ${number(snapshot.totals.visitors)} visitors mapped · ${number(snapshot.totals.unresolvedIps)} IP${snapshot.totals.unresolvedIps === 1 ? '' : 's'} unresolved`
                : 'Building map…'}
            </span>
            {snapshot && !includeDeveloper && snapshot.developerExcluded.visitors > 0 && (
              <span className="rounded-full border border-slate-700 px-2 py-0.5 text-slate-400">
                {number(snapshot.developerExcluded.visitors)} developer device{snapshot.developerExcluded.visitors === 1 ? '' : 's'} excluded
              </span>
            )}
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#08111b]">
          <div className="border-b border-slate-800 px-4 py-3">
            <h3 className="text-sm font-semibold text-white">Top concentrations</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">Ranked by mapped devices, then page views.</p>
          </div>

          {topLocations.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-slate-500">
              {loading ? 'Loading locations…' : 'No city totals to rank yet.'}
            </p>
          ) : (
            <ol className="divide-y divide-slate-800/80">
              {topLocations.map((location, index) => (
                <li key={`${location.countryCode}-${location.region}-${location.city}-${index}`} className="px-4 py-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-slate-200">{locationLabel(location)}</div>
                      <div className="truncate text-[10px] text-slate-500">
                        {location.country}
                        {location.countryCode ? ` · ${location.countryCode}` : ''}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-semibold tabular-nums text-cyan-200">{number(location.visitors)}</div>
                      <div className="text-[10px] tabular-nums text-slate-500">{number(location.pageViews)} views</div>
                    </div>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-cyan-400/70"
                      style={{ width: `${Math.max(4, Math.round((location.visitors / busiest) * 100))}%` }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}

          <div className="border-t border-slate-800 px-4 py-3 text-[10px] leading-4 text-slate-500">
            City coordinates come from visitor IP addresses via {snapshot?.geo.provider || 'IP geolocation'}.
            Lookups are cached in memory for up to 7 days. Only aggregate city totals are returned to this page.
            {snapshot?.geo.degraded && (
              <span className="mt-1 block text-amber-300/80">
                The geolocation provider is rate limiting; some addresses will resolve on a later refresh.
              </span>
            )}
            {snapshot && snapshot.geo.skipped > 0 && (
              <span className="mt-1 block text-slate-600">
                {number(snapshot.geo.skipped)} address{snapshot.geo.skipped === 1 ? '' : 'es'} deferred to the next refresh by the lookup budget.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
