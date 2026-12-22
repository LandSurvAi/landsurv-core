/**
 * DevOps → Billing.
 *
 * The subscription ledger, MRR/churn pulse and the Team waitlist. Reads the
 * authenticated DevOps routes so it shows the same records the Stripe webhook
 * writes, not a separate projection.
 */

import { useCallback, useEffect, useState } from 'react';

interface SubscriptionRecord {
  userId: string;
  customerEmail?: string | null;
  planId: 'byok' | 'solo_pro' | 'team';
  status: string;
  seats: number;
  currency: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  updatedAt: string;
}

interface BillingMetrics {
  mrrCents: number;
  activeSubscriptions: number;
  activeSeats: number;
  activeByPlan: { byok: number; solo_pro: number; team: number };
  upgrades: number;
  downgrades: number;
  trialConversions: number;
  canceledThisPeriod: number;
  churnRate: number;
  /** Start of the append-only transition ledger; earlier moves are unknown. */
  historySince?: string;
  generatedAt: string;
}

interface TransitionRecord {
  id: string;
  userId: string;
  type: string;
  direction: 'upgrade' | 'downgrade' | 'flat';
  fromPlanId: string | null;
  toPlanId: string;
  fromStatus: string | null;
  toStatus: string;
  fromSeats: number | null;
  toSeats: number;
  occurredAt: string;
}

interface WaitlistEntry {
  id: string;
  email: string;
  company: string | null;
  seatEstimate: number;
  source: string;
  createdAt: string;
}

interface LegacyDiscountEntry {
  id: string;
  couponId: string;
  amount: number;
  currency: 'usd' | 'aed';
  userId: string;
  computedAt: string;
  expiresAt: string;
  expired: boolean;
  redemptions: number | null;
  valid: boolean | null;
}

interface LegacyDiscountTotals {
  mintedCount: number;
  mintedAmount: number;
  redeemedCount: number;
  redeemedAmount: number;
  expiredCount: number;
}

interface LegacyDiscountReport {
  entries: LegacyDiscountEntry[];
  totals: Record<'usd' | 'aed', LegacyDiscountTotals>;
  redemptionsChecked: boolean;
  generatedAt: string;
}

interface BillingDriftItem {
  kind: string;
  userId: string | null;
  stripeSubscriptionId: string | null;
  stripeStatus: string | null;
  ledgerStatus: string | null;
  detail: string;
}

interface BillingReconciliationReport {
  status: 'ok' | 'drift' | 'unavailable';
  stripeConfigured: boolean;
  stripeActiveSubscriptions: number;
  ledgerSubscriptions: number;
  drift: BillingDriftItem[];
  driftCount: number;
  error: string | null;
  checkedAt: string;
}

interface DevOpsBillingPanelProps {
  apiBase?: string;
  sessionToken?: string;
}

const PLAN_LABELS: Record<string, string> = {
  byok: 'Business CAD (BYOK)',
  solo_pro: 'Business CAD',
  team: 'Team',
};

const TRANSITION_LABELS: Record<string, string> = {
  created: 'Subscription created',
  trial_started: 'Trial started',
  trial_converted: 'Trial converted',
  plan_changed: 'Plan changed',
  cancel_scheduled: 'Cancellation scheduled',
  cancel_unscheduled: 'Cancellation reversed',
  canceled: 'Canceled',
  past_due: 'Payment failed',
  reactivated: 'Reactivated',
  seats_changed: 'Seats changed',
  status_changed: 'Status changed',
};

const DIRECTION_TONE: Record<string, string> = {
  upgrade: 'text-emerald-300',
  downgrade: 'text-amber-300',
  flat: 'text-slate-300',
};

const STATUS_TONE: Record<string, string> = {
  active: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  trialing: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
  past_due: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  canceled: 'border-slate-600 bg-slate-700/40 text-slate-300',
  unpaid: 'border-red-500/40 bg-red-500/10 text-red-300',
};

const DRIFT_LABELS: Record<string, string> = {
  missing_ledger: 'Stripe sub missing from ledger',
  missing_stripe: 'Ledger active without a live Stripe sub',
  status_mismatch: 'Status mismatch',
  plan_mismatch: 'Plan mismatch',
  subscription_mismatch: 'Ledger points at another subscription',
};

const formatMoney = (cents: number): string => `$${(cents / 100).toLocaleString(undefined, {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})}`;

const formatCurrency = (amount: number, currency: string): string => currency === 'aed'
  ? `AED ${(amount / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
  : formatMoney(amount);

const formatDate = (value?: string | null): string => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};

const formatDateTime = (value?: string | null): string => {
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

export const DevOpsBillingPanel: React.FC<DevOpsBillingPanelProps> = ({ apiBase, sessionToken }) => {
  const base = String(apiBase || '').trim().replace(/\/+$/, '');
  const [section, setSection] = useState<'subscriptions' | 'activity' | 'legacy' | 'waitlist'>('subscriptions');
  const [metrics, setMetrics] = useState<BillingMetrics | null>(null);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [transitions, setTransitions] = useState<TransitionRecord[]>([]);
  const [historySince, setHistorySince] = useState<string | null>(null);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [legacy, setLegacy] = useState<LegacyDiscountReport | null>(null);
  const [reconciliation, setReconciliation] = useState<BillingReconciliationReport | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [reconcileError, setReconcileError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const headers = sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {};
    try {
      const [metricsResponse, subscriptionsResponse, transitionsResponse, waitlistResponse, legacyResponse] = await Promise.all([
        fetch(`${base}/api/devops/billing/metrics`, { cache: 'no-store', credentials: 'include', headers }),
        fetch(`${base}/api/devops/billing/subscriptions?limit=100`, { cache: 'no-store', credentials: 'include', headers }),
        fetch(`${base}/api/devops/billing/transitions?limit=100`, { cache: 'no-store', credentials: 'include', headers }),
        fetch(`${base}/api/devops/team-waitlist`, { cache: 'no-store', credentials: 'include', headers }),
        fetch(`${base}/api/devops/billing/legacy-discounts?limit=100`, { cache: 'no-store', credentials: 'include', headers }),
      ]);
      if (!metricsResponse.ok) {
        setError(await readError(metricsResponse));
        return;
      }
      const metricsBody = await metricsResponse.json() as BillingMetrics;
      setMetrics(metricsBody);
      setHistorySince(metricsBody.historySince ?? null);
      if (subscriptionsResponse.ok) {
        const body = await subscriptionsResponse.json() as { subscriptions?: SubscriptionRecord[] };
        setSubscriptions(body.subscriptions ?? []);
      }
      if (transitionsResponse.ok) {
        const body = await transitionsResponse.json() as { transitions?: TransitionRecord[] };
        setTransitions(body.transitions ?? []);
      }
      if (waitlistResponse.ok) {
        const body = await waitlistResponse.json() as { entries?: WaitlistEntry[] };
        setWaitlist(body.entries ?? []);
      }
      if (legacyResponse.ok) {
        setLegacy(await legacyResponse.json() as LegacyDiscountReport);
      }
      setCheckedAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Billing ledger unavailable');
    } finally {
      setLoading(false);
    }
  }, [base, sessionToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const runReconcile = useCallback(async () => {
    setReconciling(true);
    setReconcileError(null);
    const headers = sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {};
    try {
      const response = await fetch(`${base}/api/devops/billing/reconcile`, {
        cache: 'no-store',
        credentials: 'include',
        headers,
      });
      if (!response.ok) {
        setReconcileError(await readError(response));
        return;
      }
      setReconciliation(await response.json() as BillingReconciliationReport);
    } catch (err) {
      setReconcileError(err instanceof Error ? err.message : 'Reconciliation failed');
    } finally {
      setReconciling(false);
    }
  }, [base, sessionToken]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Billing</h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-400">
            Subscription ledger, MRR pulse and Team waitlist. Plan changes and cancellations
            land here from the Stripe webhook.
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
            onClick={() => { void runReconcile(); }}
            disabled={reconciling}
            className="rounded-lg border border-cyan-600/60 px-3 py-1.5 text-sm font-medium text-cyan-200 transition-colors hover:border-cyan-500 hover:bg-cyan-500/10 disabled:opacity-50"
          >
            {reconciling ? 'Reconciling…' : 'Reconcile now'}
          </button>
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">MRR</p>
          <p className="mt-2 text-2xl font-bold text-white">{metrics ? formatMoney(metrics.mrrCents) : '—'}</p>
          <p className="mt-1 text-xs text-slate-500">Active + trialing, USD list prices</p>
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Active subscriptions</p>
          <p className="mt-2 text-2xl font-bold text-white">{metrics?.activeSubscriptions ?? '—'}</p>
          <p className="mt-1 text-xs text-slate-500">
            {metrics
              ? `BYOK ${metrics.activeByPlan.byok} · Business CAD ${metrics.activeByPlan.solo_pro} · Team ${metrics.activeByPlan.team}`
              : 'Waiting for ledger'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Active seats</p>
          <p className="mt-2 text-2xl font-bold text-white">{metrics?.activeSeats ?? '—'}</p>
          <p className="mt-1 text-xs text-slate-500">Seats across active plans</p>
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Churn · 30d</p>
          <p className={`mt-2 text-2xl font-bold ${(metrics?.canceledThisPeriod ?? 0) > 0 ? 'text-amber-300' : 'text-white'}`}>
            {metrics ? `${Math.round(metrics.churnRate * 100)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {metrics ? `${metrics.canceledThisPeriod} canceled in the last 30 days` : 'Waiting for ledger'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Plan moves · 30d</p>
          <p className="mt-2 text-xl font-bold text-white">
            {metrics
              ? <><span className="text-emerald-300">↑ {metrics.upgrades}</span> · <span className="text-amber-300">↓ {metrics.downgrades}</span></>
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Upgrades · downgrades</p>
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-800 p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Trial conversions · 30d</p>
          <p className={`mt-2 text-2xl font-bold ${(metrics?.trialConversions ?? 0) > 0 ? 'text-emerald-300' : 'text-white'}`}>
            {metrics?.trialConversions ?? '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Trialing → active</p>
        </div>
      </div>

      {historySince && (
        <p className="text-xs text-slate-500">
          Plan moves and trial conversions are counted from {formatDate(historySince)}. The
          transition ledger is append-only and does not reconstruct earlier changes.
        </p>
      )}

      {reconcileError && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200">
          {reconcileError}
        </div>
      )}

      {reconciliation && (
        <div className={`rounded-lg border px-4 py-3 text-sm ${
          reconciliation.status === 'ok'
            ? 'border-emerald-500/40 bg-emerald-950/20 text-emerald-200'
            : reconciliation.status === 'drift'
              ? 'border-amber-500/40 bg-amber-950/20 text-amber-200'
              : 'border-slate-600 bg-slate-800/60 text-slate-300'
        }`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">
              {reconciliation.status === 'ok'
                ? 'Stripe and the ledger agree'
                : reconciliation.status === 'drift'
                  ? `${reconciliation.driftCount} entitlement drift ${reconciliation.driftCount === 1 ? 'issue' : 'issues'}`
                  : 'Reconciliation unavailable'}
            </p>
            <span className="font-mono text-xs opacity-70">
              checked {new Date(reconciliation.checkedAt).toLocaleTimeString()}
            </span>
          </div>
          <p className="mt-1 text-xs opacity-80">
            {reconciliation.status === 'unavailable'
              ? reconciliation.error || 'Stripe is not configured in this environment.'
              : `Compared ${reconciliation.stripeActiveSubscriptions} live Stripe subscriptions with ${reconciliation.ledgerSubscriptions} ledger records.`}
          </p>
          {reconciliation.drift.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs">
              {reconciliation.drift.slice(0, 12).map((item, index) => (
                <li key={`${item.kind}:${item.stripeSubscriptionId || item.userId || index}`}>
                  <span className="font-semibold">{DRIFT_LABELS[item.kind] ?? item.kind}</span>
                  {' · '}{item.userId || 'unknown user'}
                  {item.detail ? ` · ${item.detail}` : ''}
                </li>
              ))}
              {reconciliation.drift.length > 12 && (
                <li>…and {reconciliation.drift.length - 12} more.</li>
              )}
            </ul>
          )}
        </div>
      )}

      <div className="flex gap-2">
        {(['subscriptions', 'activity', 'legacy', 'waitlist'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setSection(tab)}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              section === tab
                ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-200'
                : 'border-slate-700 text-slate-400 hover:border-slate-600 hover:text-slate-200'
            }`}
          >
            {tab === 'subscriptions'
              ? `Subscriptions (${subscriptions.length})`
              : tab === 'activity'
                ? `Activity (${transitions.length})`
                : tab === 'legacy'
                  ? `Legacy conversions (${legacy?.entries.length ?? 0})`
                  : `Team waitlist (${waitlist.length})`}
          </button>
        ))}
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-800">
        {section === 'subscriptions' ? (
          subscriptions.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-500">
              {loading ? 'Loading ledger…' : 'No subscription records yet.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px]">
                <thead className="bg-slate-900/50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">User</th>
                    <th className="px-5 py-2.5 font-medium">Plan</th>
                    <th className="px-5 py-2.5 font-medium">Status</th>
                    <th className="px-5 py-2.5 font-medium">Seats</th>
                    <th className="px-5 py-2.5 font-medium">Period end</th>
                    <th className="px-5 py-2.5 font-medium">MRR</th>
                    <th className="px-5 py-2.5 font-medium">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {subscriptions.map((record) => {
                    const unit = record.planId === 'byok' ? 1900 : record.planId === 'solo_pro' ? 4900 : 4500;
                    const active = record.status === 'active' || record.status === 'trialing';
                    return (
                      <tr key={record.userId} className="border-t border-slate-700/60 text-sm text-slate-300">
                        <td className="px-5 py-2.5 font-mono text-xs">
                          {record.userId}
                          {record.customerEmail && (
                            <span className="mt-0.5 block font-sans text-[11px] text-slate-500">{record.customerEmail}</span>
                          )}
                        </td>
                        <td className="px-5 py-2.5">{PLAN_LABELS[record.planId] ?? record.planId}</td>
                        <td className="px-5 py-2.5">
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${STATUS_TONE[record.status] ?? STATUS_TONE.canceled}`}>
                            {record.status}
                          </span>
                        </td>
                        <td className="px-5 py-2.5 tabular-nums">{record.seats}</td>
                        <td className="px-5 py-2.5 text-xs">{formatDate(record.currentPeriodEnd)}</td>
                        <td className="px-5 py-2.5 tabular-nums">
                          {active ? formatMoney(unit * (record.planId === 'team' ? Math.max(1, record.seats) : 1)) : '—'}
                        </td>
                        <td className="px-5 py-2.5 text-xs text-slate-400">{formatDate(record.updatedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : section === 'activity' ? (
          transitions.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-500">
              {loading
                ? 'Loading activity…'
                : historySince
                  ? `No subscription transitions since ${formatDate(historySince)}.`
                  : 'No subscription transitions yet.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px]">
                <thead className="bg-slate-900/50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Event</th>
                    <th className="px-5 py-2.5 font-medium">User</th>
                    <th className="px-5 py-2.5 font-medium">Plan</th>
                    <th className="px-5 py-2.5 font-medium">Status</th>
                    <th className="px-5 py-2.5 font-medium">Seats</th>
                    <th className="px-5 py-2.5 font-medium">When</th>
                  </tr>
                </thead>
                <tbody>
                  {transitions.map((entry) => {
                    const plan = entry.fromPlanId && entry.fromPlanId !== entry.toPlanId
                      ? `${PLAN_LABELS[entry.fromPlanId] ?? entry.fromPlanId} → ${PLAN_LABELS[entry.toPlanId] ?? entry.toPlanId}`
                      : PLAN_LABELS[entry.toPlanId] ?? entry.toPlanId;
                    const status = entry.fromStatus && entry.fromStatus !== entry.toStatus
                      ? `${entry.fromStatus} → ${entry.toStatus}`
                      : entry.toStatus;
                    const seats = entry.fromSeats !== null && entry.fromSeats !== entry.toSeats
                      ? `${entry.fromSeats} → ${entry.toSeats}`
                      : String(entry.toSeats);
                    return (
                      <tr key={entry.id} className="border-t border-slate-700/60 text-sm text-slate-300">
                        <td className={`px-5 py-2.5 font-medium ${DIRECTION_TONE[entry.direction] ?? DIRECTION_TONE.flat}`}>
                          {TRANSITION_LABELS[entry.type] ?? entry.type}
                        </td>
                        <td className="px-5 py-2.5 font-mono text-xs">{entry.userId}</td>
                        <td className="px-5 py-2.5">{plan}</td>
                        <td className="px-5 py-2.5 text-xs">{status}</td>
                        <td className="px-5 py-2.5 tabular-nums">{seats}</td>
                        <td className="px-5 py-2.5 text-xs text-slate-400">{formatDateTime(entry.occurredAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : section === 'legacy' ? (
          !legacy || legacy.entries.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-500">
              {loading ? 'Loading legacy coupons…' : 'No legacy conversion coupons minted yet.'}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-700 px-5 py-3 text-xs text-slate-400">
                <span>
                  Minted USD {formatMoney(legacy.totals.usd.mintedAmount)} · {legacy.totals.usd.mintedCount}
                  {legacy.totals.usd.redeemedCount > 0 && ` · redeemed ${formatMoney(legacy.totals.usd.redeemedAmount)}`}
                </span>
                {legacy.totals.aed.mintedCount > 0 && (
                  <span>
                    Minted AED {formatCurrency(legacy.totals.aed.mintedAmount, 'aed')} · {legacy.totals.aed.mintedCount}
                    {legacy.totals.aed.redeemedCount > 0 && ` · redeemed ${formatCurrency(legacy.totals.aed.redeemedAmount, 'aed')}`}
                  </span>
                )}
                {!legacy.redemptionsChecked && (
                  <span className="text-amber-300">Stripe unavailable — redemption state unknown.</span>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px]">
                  <thead className="bg-slate-900/50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Coupon</th>
                      <th className="px-5 py-2.5 font-medium">User</th>
                      <th className="px-5 py-2.5 font-medium">Value</th>
                      <th className="px-5 py-2.5 font-medium">Status</th>
                      <th className="px-5 py-2.5 font-medium">Issued</th>
                      <th className="px-5 py-2.5 font-medium">Expires</th>
                    </tr>
                  </thead>
                  <tbody>
                    {legacy.entries.map((entry) => {
                      const redeemed = (entry.redemptions ?? 0) >= 1;
                      const status = redeemed ? 'Redeemed' : entry.expired ? 'Expired' : 'Open';
                      const tone = redeemed
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : entry.expired
                          ? STATUS_TONE.canceled
                          : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300';
                      return (
                        <tr key={entry.id} className="border-t border-slate-700/60 text-sm text-slate-300">
                          <td className="px-5 py-2.5 font-mono text-xs">{entry.couponId}</td>
                          <td className="px-5 py-2.5 font-mono text-xs">{entry.userId || '—'}</td>
                          <td className="px-5 py-2.5 tabular-nums">{formatCurrency(entry.amount, entry.currency)}</td>
                          <td className="px-5 py-2.5">
                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${tone}`}>
                              {status}
                            </span>
                          </td>
                          <td className="px-5 py-2.5 text-xs text-slate-400">{formatDate(entry.computedAt)}</td>
                          <td className="px-5 py-2.5 text-xs text-slate-400">{formatDate(entry.expiresAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )
        ) : waitlist.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">
            {loading ? 'Loading waitlist…' : 'No Team waitlist entries yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead className="bg-slate-900/50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Email</th>
                  <th className="px-5 py-2.5 font-medium">Company</th>
                  <th className="px-5 py-2.5 font-medium">Seats</th>
                  <th className="px-5 py-2.5 font-medium">Source</th>
                  <th className="px-5 py-2.5 font-medium">Joined</th>
                </tr>
              </thead>
              <tbody>
                {waitlist.map((entry) => (
                  <tr key={entry.id} className="border-t border-slate-700/60 text-sm text-slate-300">
                    <td className="px-5 py-2.5">{entry.email}</td>
                    <td className="px-5 py-2.5">{entry.company || '—'}</td>
                    <td className="px-5 py-2.5 tabular-nums">{entry.seatEstimate}</td>
                    <td className="px-5 py-2.5 text-xs text-slate-400">{entry.source}</td>
                    <td className="px-5 py-2.5 text-xs text-slate-400">{formatDate(entry.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-slate-700 bg-slate-900/40 px-5 py-2.5 text-[11px] text-slate-500">
          MRR uses USD list prices: BYOK $19, Business CAD $49, Team $45 × seats. Month-only release;
          no annual billing. Plan moves and trial conversions come from the append-only transition history.
          Legacy conversions list one-time migration coupons; totals are minted value, with redeemed value
          read back from Stripe.
        </p>
      </section>
    </div>
  );
};

export default DevOpsBillingPanel;
