// SettingsPlanSection.tsx
// Account plan and billing inside Settings. Reads the server entitlement (the
// same object the workspace uses) and sends the customer to the Stripe billing
// portal for cancellation, card changes, and invoices.

import React, { useEffect, useState } from 'react';
import { getDeviceFingerprint } from '../services/deviceFingerprint.ts';

interface PlanEntitlementView {
  planId: 'free' | 'byok' | 'solo_pro' | 'team' | 'legacy_lsai';
  source: 'stripe' | 'legacy_key' | 'grandfather' | 'byok_trial' | 'superuser' | 'none';
  status: string;
  seats: number;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  freePrompts?: { used: number; limit: number };
  deedPrompts?: { used: number; limit: number };
  grandfather?: { active: boolean; endsAt: string | null };
  byokTrial?: { active: boolean; endsAt: string | null };
}

const PLAN_LABELS: Record<PlanEntitlementView['planId'], string> = {
  free: 'Free CAD',
  byok: 'Business CAD (BYOK)',
  solo_pro: 'Business CAD',
  team: 'Team',
  legacy_lsai: 'Business CAD',
};

const STATUS_LABELS: Record<string, string> = {
  active: 'Active',
  trialing: 'Trial',
  past_due: 'Payment failed',
  canceled: 'Canceled',
  unpaid: 'Unpaid',
  incomplete: 'Incomplete',
  none: 'Free',
};

const PAID_PLANS = new Set(['byok', 'solo_pro', 'team', 'legacy_lsai']);

const PLAN_CHANGE_SUPPORT_EMAIL = 'support@landsurv.ai';

function formatDate(value: string | null | undefined): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function daysLeft(value: string | null | undefined): number | null {
  if (!value) return null;
  const end = new Date(value).getTime();
  if (Number.isNaN(end)) return null;
  return Math.max(0, Math.ceil((end - Date.now()) / (24 * 60 * 60 * 1000)));
}

function readBearerToken(): string | null {
  if (typeof localStorage === 'undefined') return null;
  const candidates = [
    localStorage.getItem('landsurv_service_key'),
    localStorage.getItem('landsurv_user_api_key'),
  ];
  return candidates.find((value) => value?.startsWith('lsa_')) || null;
}

export interface SettingsPlanSectionProps {
  /** Opens the plans dialog so the customer can upgrade or change plan. */
  onOpenPlans?: () => void;
}

export const SettingsPlanSection: React.FC<SettingsPlanSectionProps> = ({ onOpenPlans }) => {
  const [entitlement, setEntitlement] = useState<PlanEntitlementView | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [showSupportFallback, setShowSupportFallback] = useState(false);
  const [isOpeningPortal, setIsOpeningPortal] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const userId = typeof localStorage !== 'undefined' ? localStorage.getItem('landsurv_user_id') : null;
        const fingerprint = await getDeviceFingerprint().catch(() => null);
        const params = new URLSearchParams();
        if (userId) params.set('userId', userId);
        // A cleared browser loses the device id, so the checkout email is the
        // only way to show the plan the customer already pays for.
        const purchasedEmail = typeof localStorage !== 'undefined'
          ? (localStorage.getItem('landsurv_last_purchased_email') || '').trim().toLowerCase()
          : '';
        if (purchasedEmail) params.set('customerEmail', purchasedEmail);
        const response = await fetch(`/api/billing/entitlements?${params.toString()}`, {
          cache: 'no-store',
          headers: fingerprint?.id ? { 'x-device-fingerprint': fingerprint.id } : undefined,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json() as PlanEntitlementView;
        if (!cancelled) setEntitlement(data);
      } catch {
        if (!cancelled) setEntitlement(null);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleManageBilling = async () => {
    setBillingError(null);
    setShowSupportFallback(false);
    const token = readBearerToken();
    const userId = typeof localStorage !== 'undefined' ? (localStorage.getItem('landsurv_user_id') || '') : '';
    if (!token && !userId) {
      setShowSupportFallback(true);
      setBillingError(`This plan is tied to this device. Email ${PLAN_CHANGE_SUPPORT_EMAIL} and we'll make the billing change for you.`);
      return;
    }

    try {
      setIsOpeningPortal(true);
      // A device-owned plan has no account, but it does have the device id the
      // ledger row was paid under, which is all Stripe needs for the portal.
      const response = await fetch(token ? '/api/billing/portal' : '/api/billing/guest-portal', {
        method: 'POST',
        headers: token
          ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
          : { 'Content-Type': 'application/json' },
        body: JSON.stringify(token ? { returnUrl: '/settings' } : { userId, returnUrl: '/settings' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.url !== 'string') {
        throw new Error(typeof data.error === 'string' ? data.error : 'Unable to open the billing portal');
      }
      window.location.assign(data.url);
    } catch (error) {
      // Only reached when the device cannot be matched to a customer, e.g. after
      // a storage wipe with no recovery yet; support is the last resort.
      setShowSupportFallback(true);
      setBillingError(error instanceof Error ? error.message : 'Unable to open the billing portal');
    } finally {
      setIsOpeningPortal(false);
    }
  };

  const planId = entitlement?.planId ?? 'free';
  const planLabel = PLAN_LABELS[planId] || 'Free CAD';
  const isPaid = PAID_PLANS.has(planId);
  const isPastDue = entitlement?.status === 'past_due';
  const renewal = formatDate(entitlement?.currentPeriodEnd);
  const grandfatherDays = entitlement?.grandfather?.active ? daysLeft(entitlement.grandfather.endsAt) : null;
  const trialDays = entitlement?.byokTrial?.active ? daysLeft(entitlement.byokTrial.endsAt) : null;
  const promptsUsed = entitlement?.freePrompts?.used ?? 0;
  const promptsLimit = entitlement?.freePrompts?.limit ?? 20;

  // The email is the only thread back after a storage wipe, so it leads.
  const purchasedEmail = typeof localStorage !== 'undefined'
    ? (localStorage.getItem('landsurv_last_purchased_email') || '')
    : '';
  const supportMailto = `mailto:${PLAN_CHANGE_SUPPORT_EMAIL}?subject=${encodeURIComponent(
    `Billing change: ${planLabel}`
  )}&body=${encodeURIComponent([
    `Account email: ${purchasedEmail || 'unknown'}`,
    '',
    'Please help me change the billing on my LandSurv.ai plan.',
    '',
    `Device id: ${typeof localStorage !== 'undefined' ? (localStorage.getItem('landsurv_user_id') || 'unknown') : 'unknown'}`,
    `Current plan: ${planLabel}`,
  ].join('\n'))}`;

  return (
    <div>
      <h3 id="settings-plan" className="mb-2 scroll-mt-4 text-lg font-semibold text-gray-100 light-theme:text-gray-800">
        Plan &amp; Billing
      </h3>
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-4 light-theme:border-gray-300 light-theme:bg-gray-50">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[15px] font-bold text-white light-theme:text-gray-900">
                {isLoading ? 'Checking plan…' : planLabel}
              </p>
              {!isLoading && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] ${
                    isPastDue
                      ? 'border-rose-400/40 bg-rose-400/10 text-rose-300'
                      : isPaid
                        ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300'
                        : 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300'
                  }`}
                >
                  {STATUS_LABELS[entitlement?.status || 'none'] || entitlement?.status}
                </span>
              )}
              {entitlement?.grandfather?.active && (
                <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-amber-300">
                  Grandfathered{grandfatherDays !== null ? ` · ${grandfatherDays} days left` : ''}
                </span>
              )}
              {entitlement?.byokTrial?.active && (
                <span className="rounded-full border border-violet-400/40 bg-violet-400/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-violet-300">
                  Business CAD (BYOK) trial{trialDays !== null ? ` · ${trialDays} days left` : ''}
                </span>
              )}
            </div>

            <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-400 light-theme:text-gray-600">
              {isPastDue
                ? 'Payment failed — update your card to keep hosted inference running.'
                : isPaid && renewal
                  ? entitlement?.cancelAtPeriodEnd
                    ? `Access continues until ${renewal}, then the plan ends.`
                    : `Renews ${renewal}. Cancel anytime, effective at period end.`
                  : entitlement?.grandfather?.active
                    ? 'Your existing key keeps working without a subscription until the grandfather date.'
                    : entitlement?.byokTrial?.active
                      ? 'Your key is on its 30-day BYOK trial. Subscribe to keep using it afterward.'
                      : `Free CAD includes every CAD tool and ${promptsUsed}/${promptsLimit} lifetime AI prompts used.`}
            </p>

            {!isPaid && entitlement && (
              <p className="mt-1 text-[10.5px] text-slate-500 light-theme:text-gray-500">
                Deed prompts: {entitlement.deedPrompts?.used ?? 0}/{entitlement.deedPrompts?.limit ?? 5} used · DXF, Civil 3D and PDF export included.
              </p>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {isPaid && (
              <button
                type="button"
                onClick={handleManageBilling}
                disabled={isOpeningPortal}
                className="rounded-lg border border-cyan-400/50 bg-slate-950 px-3 py-1.5 text-[11px] font-semibold text-cyan-100 transition-colors hover:border-cyan-300 hover:bg-slate-900 disabled:opacity-50"
              >
                {isOpeningPortal ? 'Opening…' : 'Manage billing'}
              </button>
            )}
            {onOpenPlans && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="rounded-lg border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-cyan-200"
              >
                {isPaid ? 'Change plan' : 'See plans'}
              </button>
            )}
          </div>
        </div>

        {billingError && (
          <p role="alert" className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-2 text-[10.5px] leading-relaxed text-amber-200">
            {billingError}{' '}
            {showSupportFallback && (
              <a
                href={supportMailto}
                className="font-semibold underline decoration-amber-400/50 underline-offset-2 hover:text-amber-100"
              >
                Open the email
              </a>
            )}
          </p>
        )}

        <p className="mt-3 border-t border-white/[0.07] pt-2.5 text-[10px] text-slate-500 light-theme:border-gray-200 light-theme:text-gray-500">
          Monthly billing · no refunds · receipts are emailed to your checkout address.
        </p>
      </div>
    </div>
  );
};

export default SettingsPlanSection;
