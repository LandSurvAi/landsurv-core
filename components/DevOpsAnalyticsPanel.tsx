/**
 * DevOps → Analytics.
 *
 * Surfaces the GA4 stream configuration, browser gtag health reports and the
 * server-side Measurement Protocol sends recorded by the backend. The monitor
 * is in-memory per Cloud Run instance, so the panel is an operational pulse,
 * not a replacement for GA4 reports or DebugView.
 */

import { useCallback, useEffect, useState } from 'react';

type HealthStatus = 'ok' | 'blocked' | 'timeout' | 'unconfigured' | 'unknown';

interface AnalyticsHealthRecord {
  status: HealthStatus;
  host: string;
  reason: string;
  measurementId: string;
  receivedAt: string;
}

interface AnalyticsServerEventRecord {
  name: string;
  ok: boolean;
  receivedAt: string;
  error?: string;
}

interface WelcomeClickRecord {
  button: string;
  label: string;
  group: string;
  mode: string;
  source: string;
  receivedAt: string;
}

interface WelcomeClickSnapshot {
  totals: Array<{
    button: string;
    label: string;
    group: string;
    count: number;
    /** Clicks from unsigned devices; signed entrants skip the trial gate. */
    unsigned: number;
    lastAt: string;
  }>;
  groups: Array<{ group: string; count: number }>;
  sources: Array<{ source: string; count: number }>;
  recent: WelcomeClickRecord[];
}

interface TrialStartSnapshot {
  totals: Array<{ surface: string; count: number; lastAt: string }>;
  sources: Array<{ source: string; count: number }>;
  recent: Array<{ surface: string; termsVersion: string; source: string; receivedAt: string }>;
}

interface AnalyticsSnapshot {
  since: string;
  config: {
    measurementId: string;
    measurementProtocolEnabled: boolean;
    /** Present when the backend reports it; older instances omit the field. */
    measurementProtocolSecretPresent?: boolean;
    debugEndpoint: boolean;
    serverEvents: string[];
  };
  health: {
    totals: Record<HealthStatus, number>;
    hosts: Array<{ host: string; total: number; blocked: number; lastAt: string }>;
    /** Optional so the panel survives a backend instance without the field. */
    reasons?: Array<{ status: HealthStatus; reason: string; count: number; lastAt: string }>;
    recent: AnalyticsHealthRecord[];
  };
  serverEvents: {
    totals: Array<{ name: string; sent: number; failed: number; lastAt: string | null }>;
    recent: AnalyticsServerEventRecord[];
  };
  /** Optional so the panel survives a backend instance that predates it. */
  welcomeClicks?: WelcomeClickSnapshot;
  trialStarts?: TrialStartSnapshot;
}

const HEALTH_TONE: Record<HealthStatus, { label: string; pill: string; text: string; dot: string }> = {
  ok: {
    label: 'Healthy',
    pill: 'border-emerald-500/40 bg-emerald-500/10',
    text: 'text-emerald-300',
    dot: 'bg-emerald-400',
  },
  blocked: {
    label: 'Blocked',
    pill: 'border-red-500/40 bg-red-500/10',
    text: 'text-red-300',
    dot: 'bg-red-400',
  },
  timeout: {
    label: 'Timeout',
    pill: 'border-amber-500/40 bg-amber-500/10',
    text: 'text-amber-300',
    dot: 'bg-amber-400',
  },
  unconfigured: {
    label: 'Unconfigured',
    pill: 'border-slate-600 bg-slate-700/40',
    text: 'text-slate-300',
    dot: 'bg-slate-400',
  },
  unknown: {
    label: 'Unknown',
    pill: 'border-slate-600 bg-slate-700/40',
    text: 'text-slate-300',
    dot: 'bg-slate-500',
  },
};

const CHECKOUT_FUNNEL = [
  { event: 'view_item', step: 'Plan selected' },
  { event: 'begin_checkout', step: 'Proceed to checkout' },
  { event: 'checkout_redirect', step: 'Stripe session opened' },
  { event: 'checkout_returned', step: 'Returned to app' },
  { event: 'purchase', step: 'Purchase confirmed' },
];

const CHECKOUT_EXITS = ['checkout_cancelled', 'checkout_error'];

/** Pairs the welcome entry CTA with the trial surface it converts into. */
const TRIAL_FUNNEL = [
  { label: 'Free CAD', button: 'free_cad', surface: 'welcome-free-cad' },
  { label: 'Raw Replay', button: 'raw_replay', surface: 'raw-replay' },
] as const;

const formatMoment = (value?: string | null): string => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
};

const readError = async (response: Response): Promise<string> => {
  try {
    const body = await response.json();
    return String(body?.error || body?.message || `Request failed (${response.status}).`);
  } catch {
    return `Request failed (${response.status}).`;
  }
};

interface DevOpsAnalyticsPanelProps {
  apiBase?: string;
  sessionToken?: string;
}

export const DevOpsAnalyticsPanel: React.FC<DevOpsAnalyticsPanelProps> = ({
  apiBase,
  sessionToken,
}) => {
  const base = String(apiBase || '').trim().replace(/\/+$/, '');
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${base}/api/devops/analytics`, {
        cache: 'no-store',
        credentials: 'include',
        headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {},
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setSnapshot(await response.json() as AnalyticsSnapshot);
      setCheckedAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analytics monitor unavailable');
    } finally {
      setLoading(false);
    }
  }, [base, sessionToken]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => { void load(); }, 60_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const healthTotals = snapshot?.health.totals;
  const healthReasons = snapshot?.health.reasons ?? [];
  const welcomeClicks = snapshot?.welcomeClicks;
  const trialStarts = snapshot?.trialStarts;
  const blocked = healthTotals?.blocked ?? 0;
  const healthy = healthTotals?.ok ?? 0;
  const totalReports = healthTotals
    ? healthTotals.ok + healthTotals.blocked + healthTotals.timeout + healthTotals.unconfigured + healthTotals.unknown
    : 0;
  const healthTone: HealthStatus = !snapshot
    ? 'unknown'
    : blocked > 0
      ? 'blocked'
      : healthy > 0
        ? 'ok'
        : 'timeout';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Analytics &amp; GA4</h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-400">
            Stream configuration, browser tag health and server-side event delivery.
            GA4 remains the system of record; this is the operational pulse for the
            {' '}Measurement Protocol and the first-party relay.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {checkedAt && (
            <span className="font-mono text-xs text-slate-500">
              checked {new Date(checkedAt).toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={() => { void load(); }}
            disabled={loading}
            className="rounded-lg border border-slate-600 px-3 py-1.5 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-700 disabled:opacity-50"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {!snapshot && loading && (
        <div className="rounded-xl border border-slate-700 bg-slate-800 p-6 text-sm text-slate-400">
          Loading analytics monitor…
        </div>
      )}

      {snapshot && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">GA4 stream</p>
              <p className="mt-2 font-mono text-lg font-semibold text-white">
                {snapshot.config.measurementId || 'not configured'}
              </p>
              <p className="mt-1 text-xs text-slate-500">Web data stream</p>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Measurement Protocol</p>
              <p className={`mt-2 text-lg font-semibold ${snapshot.config.measurementProtocolEnabled ? 'text-emerald-300' : 'text-amber-300'}`}>
                {snapshot.config.measurementProtocolEnabled
                  ? 'Enabled'
                  : snapshot.config.measurementProtocolSecretPresent
                    ? 'Secret is empty'
                    : 'No API secret'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {snapshot.config.measurementProtocolEnabled
                  ? 'Server-side purchase and deed events are live.'
                  : snapshot.config.measurementProtocolSecretPresent
                    ? 'GA4_MEASUREMENT_PROTOCOL_SECRET is set but blank. Replace it with a real Measurement Protocol API secret.'
                    : 'Set GA4_MEASUREMENT_PROTOCOL_SECRET on the backend.'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Transport</p>
              <p className="mt-2 text-lg font-semibold text-white">
                {snapshot.config.debugEndpoint ? 'Debug endpoint' : 'Collect endpoint'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {snapshot.config.debugEndpoint
                  ? 'GA4 validates but does not record these events.'
                  : 'Events are recorded in the GA4 property.'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Browser health</p>
              <div className="mt-2 flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${HEALTH_TONE[healthTone].dot}`} />
                <p className={`text-lg font-semibold ${HEALTH_TONE[healthTone].text}`}>
                  {HEALTH_TONE[healthTone].label}
                </p>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {totalReports === 0
                  ? 'No browser reports this instance yet.'
                  : `${healthy} ok · ${blocked} blocked of ${totalReports} reports`}
              </p>
            </div>
          </div>

          <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 px-5 py-4">
              <div>
                <h3 className="text-lg font-semibold text-white">Browser tag health</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Reported once per status per browser session through
                  {' '}<code className="text-slate-300">/api/analytics/health</code>.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(['ok', 'blocked', 'timeout', 'unconfigured', 'unknown'] as HealthStatus[]).map((status) => (
                  <span
                    key={status}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${HEALTH_TONE[status].pill} ${HEALTH_TONE[status].text}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${HEALTH_TONE[status].dot}`} />
                    {HEALTH_TONE[status].label}
                    <span className="font-mono">{healthTotals?.[status] ?? 0}</span>
                  </span>
                ))}
              </div>
            </div>

            {snapshot.health.hosts.length > 0 && (
              <div className="overflow-x-auto border-b border-slate-700">
                <table className="w-full min-w-[560px]">
                  <thead className="bg-slate-900/50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Host</th>
                      <th className="px-5 py-2.5 font-medium">Reports</th>
                      <th className="px-5 py-2.5 font-medium">Blocked</th>
                      <th className="px-5 py-2.5 font-medium">Last report</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.health.hosts.map((host) => (
                      <tr key={host.host} className="border-t border-slate-700/60 text-sm text-slate-300">
                        <td className="px-5 py-2.5 font-mono text-xs">{host.host || 'unknown host'}</td>
                        <td className="px-5 py-2.5 tabular-nums">{host.total}</td>
                        <td className={`px-5 py-2.5 tabular-nums ${host.blocked > 0 ? 'text-red-300' : 'text-slate-400'}`}>
                          {host.blocked}
                        </td>
                        <td className="px-5 py-2.5 text-xs text-slate-400">{formatMoment(host.lastAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {healthReasons.length > 0 && (
              <div className="border-b border-slate-700 px-5 py-4">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                  Report reasons
                </p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {healthReasons.map((reason) => {
                    const tone = HEALTH_TONE[reason.status] ?? HEALTH_TONE.unknown;
                    return (
                      <li
                        key={`${reason.status}-${reason.reason}`}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/40 px-2.5 py-1 text-xs"
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
                        <span className={`font-semibold ${tone.text}`}>{tone.label}</span>
                        <span className="font-mono text-slate-300">{reason.reason}</span>
                        <span className="tabular-nums text-slate-400">{reason.count}</span>
                        <span className="text-[10px] text-slate-500">{formatMoment(reason.lastAt)}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className="px-5 py-4">
              {snapshot.health.recent.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No health reports yet. Load the live app in a browser; reports are sent
                  after gtag.js either loads, errors, or times out.
                </p>
              ) : (
                <ul className="divide-y divide-slate-700/60">
                  {snapshot.health.recent.map((report, index) => {
                    const tone = HEALTH_TONE[report.status] ?? HEALTH_TONE.unknown;
                    return (
                      <li key={`${report.receivedAt}-${index}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
                        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${tone.pill} ${tone.text}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
                          {tone.label}
                        </span>
                        <span className="font-mono text-xs text-slate-300">{report.host || 'unknown host'}</span>
                        {report.reason && <span className="text-xs text-slate-500">{report.reason}</span>}
                        <span className="ml-auto font-mono text-[11px] text-slate-500">
                          {formatMoment(report.receivedAt)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <p className="border-t border-slate-700 bg-slate-900/40 px-5 py-2.5 text-[11px] text-slate-500">
              In-memory monitor on this backend instance, since {formatMoment(snapshot.since)}.
              Multiple Cloud Run instances keep separate counters.
            </p>
          </section>

          {welcomeClicks && (
            <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-800">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-700 px-5 py-4">
                <div>
                  <h3 className="text-lg font-semibold text-white">Welcome screen clicks</h3>
                  <p className="mt-1 max-w-3xl text-xs text-slate-400">
                    First-party mirror of the <code className="text-slate-300">welcome_click</code> event,
                    covering the big three, quick choices, footer links and navigation. GA4 stays the
                    system of record; this is the per-instance pulse.
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-lg font-semibold tabular-nums text-white">
                    {welcomeClicks.totals.reduce((total, row) => total + row.count, 0)}
                  </p>
                  <p className="text-[11px] uppercase tracking-wide text-slate-500">clicks this instance</p>
                </div>
              </div>

              {welcomeClicks.groups.length > 0 && (
                <div className="flex flex-wrap gap-2 border-b border-slate-700 bg-slate-900/30 px-5 py-3">
                  {welcomeClicks.groups.map((group) => (
                    <span
                      key={group.group}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-300"
                    >
                      <span className="font-mono text-slate-400">{group.group || 'ungrouped'}</span>
                      <span className="tabular-nums text-white">{group.count}</span>
                    </span>
                  ))}
                </div>
              )}

              {trialStarts && (
                <div className="grid grid-cols-1 gap-px border-b border-slate-700 bg-slate-700 sm:grid-cols-2">
                  {TRIAL_FUNNEL.map((step) => {
                    const clicks = welcomeClicks.totals.find((row) => row.button === step.button)?.unsigned ?? 0;
                    const starts = trialStarts.totals.find((row) => row.surface === step.surface)?.count ?? 0;
                    const rate = clicks > 0 ? Math.min(100, Math.round((starts / clicks) * 100)) : 0;
                    return (
                      <div key={step.surface} className="bg-slate-800 px-5 py-3">
                        <p className="text-xs font-semibold text-white">{step.label}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          <span className="font-mono tabular-nums text-slate-200">{clicks}</span> unsigned clicks →{' '}
                          <span className="font-mono tabular-nums text-emerald-300">{starts}</span> trial starts
                          <span className="ml-1 text-slate-500">({rate}%)</span>
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {welcomeClicks.totals.length === 0 ? (
                <p className="px-5 py-6 text-sm text-slate-500">
                  No welcome clicks on this instance yet. Open the welcome screen on the live app and
                  press a destination; this counter excludes localhost and <code>?replay</code>, like GA4.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px]">
                    <thead className="bg-slate-900/50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-5 py-2.5 font-medium">Control</th>
                        <th className="px-5 py-2.5 font-medium">Group</th>
                        <th className="px-5 py-2.5 font-medium">Clicks</th>
                        <th className="px-5 py-2.5 font-medium">Last click</th>
                      </tr>
                    </thead>
                    <tbody>
                      {welcomeClicks.totals.map((row) => (
                        <tr key={`${row.group}-${row.button}`} className="border-t border-slate-700/60 text-sm text-slate-300">
                          <td className="px-5 py-2.5">
                            <span className="text-slate-200">{row.label || row.button}</span>
                            <code className="ml-2 font-mono text-[11px] text-slate-500">{row.button}</code>
                          </td>
                          <td className="px-5 py-2.5">
                            <span className="rounded border border-slate-700 bg-slate-900/60 px-1.5 py-0.5 font-mono text-[11px] text-slate-400">
                              {row.group || '—'}
                            </span>
                          </td>
                          <td className="px-5 py-2.5 tabular-nums">{row.count}</td>
                          <td className="px-5 py-2.5 text-xs text-slate-400">{formatMoment(row.lastAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {welcomeClicks.sources.length > 0 && (
                <div className="border-t border-slate-700 px-5 py-4">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    Campaign sources
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {welcomeClicks.sources.map((source) => (
                      <li
                        key={source.source}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/40 px-2.5 py-1 text-xs"
                      >
                        <span className="font-mono text-slate-300">{source.source}</span>
                        <span className="tabular-nums text-slate-400">{source.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="border-t border-slate-700 bg-slate-900/40 px-5 py-2.5 text-[11px] text-slate-500">
                Counts are in-memory per backend instance and reset on recycle. Campaign sources come
                from UTM parameters on the landing URL. Use GA4 → Explore with{' '}
                <code className="text-slate-400">welcome_click</code> for full history and unique-user breakdowns.
              </p>
            </section>
          )}

          <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-800">
            <div className="border-b border-slate-700 px-5 py-4">
              <h3 className="text-lg font-semibold text-white">Server-side event delivery</h3>
              <p className="mt-1 text-xs text-slate-400">
                Measurement Protocol sends attempted by this instance. Failures are logged
                and swallowed so they can never block fulfillment.
              </p>
            </div>

            {snapshot.serverEvents.totals.length === 0 ? (
              <p className="px-5 py-6 text-sm text-slate-500">
                No server-side events attempted yet. Purchases are sent from the Stripe
                webhook; deed completions use the same-origin relay.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-px bg-slate-700 md:grid-cols-2">
                {snapshot.serverEvents.totals.map((event) => (
                  <div key={event.name} className="bg-slate-800 p-5">
                    <p className="font-mono text-sm font-semibold text-white">{event.name}</p>
                    <div className="mt-2 flex items-baseline gap-4 text-sm">
                      <span className="text-emerald-300">{event.sent} sent</span>
                      <span className={event.failed > 0 ? 'text-red-300' : 'text-slate-500'}>
                        {event.failed} failed
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">last {formatMoment(event.lastAt)}</p>
                  </div>
                ))}
              </div>
            )}

            {snapshot.serverEvents.recent.length > 0 && (
              <ul className="divide-y divide-slate-700/60 border-t border-slate-700 px-5 py-3">
                {snapshot.serverEvents.recent.map((event, index) => (
                  <li key={`${event.receivedAt}-${index}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                    <span className={`h-1.5 w-1.5 rounded-full ${event.ok ? 'bg-emerald-400' : 'bg-red-400'}`} />
                    <span className="font-mono text-xs text-slate-200">{event.name}</span>
                    <span className={event.ok ? 'text-xs text-emerald-300' : 'text-xs text-red-300'}>
                      {event.ok ? 'accepted' : 'failed'}
                    </span>
                    {event.error && (
                      <span className="max-w-[28rem] truncate text-xs text-slate-500" title={event.error}>
                        {event.error}
                      </span>
                    )}
                    <span className="ml-auto font-mono text-[11px] text-slate-500">
                      {formatMoment(event.receivedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-slate-700 bg-slate-800 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-white">Checkout funnel</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Build the GA4 Explore funnel in this order. `purchase` can arrive through
                  the Measurement Protocol after the redirect, so it may not be adjacent to
                  the browser events in a single session.
                </p>
              </div>
              <a
                href="https://analytics.google.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-cyan-500/40 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition-colors hover:border-cyan-400 hover:bg-cyan-500/10"
              >
                Open GA4 →
              </a>
            </div>

            <ol className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-5">
              {CHECKOUT_FUNNEL.map((step, index) => (
                <li key={step.event} className="relative rounded-lg border border-slate-700 bg-slate-900/60 p-3">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-cyan-300">
                    Step {index + 1}
                  </span>
                  <p className="mt-1 text-sm font-semibold text-white">{step.step}</p>
                  <code className="mt-1 block break-all font-mono text-[11px] text-slate-400">
                    {step.event}
                  </code>
                </li>
              ))}
            </ol>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold uppercase tracking-wide">Exits</span>
              {CHECKOUT_EXITS.map((event) => (
                <code key={event} className="rounded border border-slate-700 bg-slate-900/60 px-1.5 py-0.5 font-mono text-slate-300">
                  {event}
                </code>
              ))}
            </div>

            <p className="mt-4 border-t border-slate-700 pt-3 text-xs text-slate-500">
              Server-side allowlist: {snapshot.config.serverEvents.length > 0
                ? snapshot.config.serverEvents.join(', ')
                : 'none'}.
              {' '}Setup, event catalog and troubleshooting live in
              {' '}<code className="text-slate-300">docs/ANALYTICS_GA4.md</code>.
            </p>
          </section>
        </>
      )}
    </div>
  );
};

export default DevOpsAnalyticsPanel;
