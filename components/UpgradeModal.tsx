// UpgradeModal.tsx
// Plans picker for the recurring pricing model: BYOK, Business CAD, Team (waitlist).
// Uses the Welcome screen's chrome — cyan-rimmed navy panel, slash header,
// accent-bar cards, cyan CTA — with a denser plan-row layout.
// The Terms of Service signature is captured here, before payment.

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Mail,
  PenLine,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAppState } from '../contexts/AppStateContext.tsx';
import { getAnalyticsClientId, trackEvent } from '../utils/analytics.ts';
import { executeCheckoutRecaptcha } from '../utils/recaptcha.ts';
import { CHECKOUT_TOS_VERSION, persistCheckoutSignature } from '../services/checkoutSignature.ts';
import { registerByokKey } from '../services/byokRegistration.ts';
import { pricingRollout } from '../constants/pricing.ts';
import { PlanRecoveryPanel } from './PlanRecoveryPanel.tsx';

export type CheckoutPlanId = 'byok' | 'solo_pro';
type SelectedPlanId = CheckoutPlanId | 'team';

export interface CheckoutSignature {
  accepted: true;
  name: string;
  version: string;
  signedAt: string;
}

export interface CheckoutSelection {
  planId: CheckoutPlanId;
  customerEmail: string;
  tos: CheckoutSignature;
}

export interface TeamWaitlistSubmission {
  email: string;
  company: string;
  seatEstimate: number;
  source: 'pricing_modal' | 'welcome';
}

interface PlanCatalogItem {
  planId: 'byok' | 'solo_pro' | 'team';
  name: string;
  unitAmount: number;
  currency: 'usd';
  interval: 'month';
  seats: number;
  minSeats?: number;
  maxSeats?: number;
  available: boolean;
  comingSoon?: boolean;
  requiresByokKey?: boolean;
  hostedInference: 'none' | 'trial' | 'unlimited_fair_use' | 'shared_pool';
  unavailableReason: 'not_configured' | 'price_invalid' | 'coming_soon' | null;
}

interface PlanCatalogResponse {
  stripeMode: 'test' | 'live';
  checkoutMode: 'disabled' | 'canary' | 'live';
  checkoutEnabled: boolean;
  plansReady?: boolean;
  plans: PlanCatalogItem[];
  grandfatherEndsAt?: string | null;
  tosAgreementVersion?: string;
  teamWaitlistEnabled?: boolean;
}

export interface UpgradeModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onProceedWithCheckout?: (selection: CheckoutSelection) => void | Promise<void>;
  onJoinTeamWaitlist?: (submission: TeamWaitlistSubmission) => Promise<{ seatEstimate: number } | void>;
  onOpenKeyModal?: () => void;
  onSubmitApiKey?: (apiKey: string) => boolean | Promise<boolean>;
  customerEmail?: string | null;
  /** Contextual banner, e.g. the free-deed allowance running out. */
  notice?: { title: string; message: string } | null;
  /** Set when the device already holds an active subscription. */
  activePlanId?: CheckoutPlanId | null;
  currentPeriodEnd?: string | null;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TEAM_MIN_SEATS = 5;
const TEAM_MAX_SEATS = 50;

const PLAN_EYEBROWS = { byok: 'Bring your own key', solo_pro: 'Hosted AI', team: '' } as const;

// The catalog's plan names are short codes; the picker shows the product names
// instead, with the key model called out only where it differs.
const PLAN_DISPLAY_NAMES: Record<'byok' | 'solo_pro' | 'team', string> = {
  byok: 'Business CAD (BYOK)',
  solo_pro: 'Business CAD',
  team: 'Business CAD (Team)',
};

const PLAN_EYEBROW_CLASS: Record<'byok' | 'solo_pro' | 'team', string> = {
  byok: 'text-amber-300/90',
  solo_pro: 'text-cyan-300/90',
  team: 'text-violet-300/90',
};

// The welcome screen's edge chase runs 2.4s, so one step per row walks the
// flare down all four buttons in order.
const PLAN_CHASE_DELAY: Record<'byok' | 'solo_pro' | 'team' | 'free', string> = {
  free: '0s',
  byok: '2.4s',
  solo_pro: '4.8s',
  team: '7.2s',
};

const PLAN_DESCRIPTIONS: Record<'byok' | 'solo_pro' | 'team', string> = {
  byok: 'Use your own AI provider key. No hosted inference.',
  solo_pro: 'Unlimited hosted AI.',
  team: 'Five seats or more, with shared standards and a shared inference pool.',
};


const INPUT_CLASS = 'w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-600 outline-none transition-colors focus:border-cyan-400/70 focus:ring-1 focus:ring-cyan-400/20';

function formatCurrency(amount: number): string {
  return `$${(amount / 100).toFixed(2)}`;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

const PrimaryCta: React.FC<{
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  label: string;
  trailing?: string;
  className?: string;
  variant?: 'outline' | 'purchase';
}> = ({ onClick, type = 'button', disabled = false, label, trailing = '→', className = '', variant = 'outline' }) => (
  <button
    type={type}
    onClick={onClick}
    disabled={disabled}
    className={`group/cta relative flex w-full items-center justify-between gap-2 overflow-hidden rounded-lg border px-3.5 py-2 text-left text-[12.5px] transition-all ${
      variant === 'purchase' ? 'font-black' : 'font-semibold'
    } ${
      disabled
        ? variant === 'purchase'
          ? 'cursor-not-allowed border-green-300/30 bg-green-400/20 text-green-100/40 shadow-none'
          : 'cursor-not-allowed border-slate-800 bg-slate-950/60 text-slate-600'
        : variant === 'purchase'
          ? 'border-green-300 bg-green-400 text-green-950 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.45),0_8px_30px_-6px_rgba(74,222,128,0.7)] hover:-translate-y-px hover:border-green-200 hover:bg-green-300 hover:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.55),0_10px_36px_-6px_rgba(74,222,128,0.9)] active:translate-y-0'
          : 'border-cyan-400/60 bg-slate-950 text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_6px_22px_-4px_rgba(6,182,212,0.3)] hover:border-cyan-300 hover:bg-slate-900'
    } ${className}`}
  >
    <span className="truncate">{label}</span>
    <span
      className={`shrink-0 transition-transform duration-200 ${
        disabled ? '' : 'group-hover/cta:translate-x-1'
      } ${
        disabled
          ? variant === 'purchase' ? 'text-green-100/30' : 'text-slate-700'
          : variant === 'purchase' ? 'text-green-950' : 'text-cyan-400'
      }`}
      aria-hidden="true"
    >
      {trailing}
    </span>
  </button>
);

export const UpgradeModal: React.FC<UpgradeModalProps> = ({
  isOpen,
  onClose,
  onProceedWithCheckout,
  onJoinTeamWaitlist,
  customerEmail = null,
  notice = null,
  activePlanId = null,
  currentPeriodEnd = null,
}) => {
  const initialEmail = (customerEmail && customerEmail !== 'msersen@gmail.com')
    ? customerEmail
    : (typeof localStorage !== 'undefined' ? (localStorage.getItem('landsurv_last_purchased_email') || '') : '');

  const [catalog, setCatalog] = useState<PlanCatalogResponse | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<SelectedPlanId | null>(null);
  const [view, setView] = useState<'plans' | 'checkout' | 'team' | 'recovery'>('plans');
  const [email, setEmail] = useState(initialEmail);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [emailStep, setEmailStep] = useState<'entry' | 'confirm'>(() => (initialEmail ? 'confirm' : 'entry'));

  const [tosName, setTosName] = useState('');
  const [tosAcknowledged, setTosAcknowledged] = useState(false);

  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutErrorCode, setCheckoutErrorCode] = useState<string | null>(null);
  const [planChangeStatus, setPlanChangeStatus] = useState<'idle' | 'sending' | 'error'>('idle');
  // The 409 came from an email match, so this device has no plan-change path.
  const [emailMatchedError, setEmailMatchedError] = useState(false);
  const [planChangeError, setPlanChangeError] = useState<string | null>(null);
  const [extendOfferOpen, setExtendOfferOpen] = useState(false);
  const [extendTosAccepted, setExtendTosAccepted] = useState(false);
  const [extendStatus, setExtendStatus] = useState<'idle' | 'sending'>('idle');
  const [extendError, setExtendError] = useState<string | null>(null);

  const [teamEmail, setTeamEmail] = useState(initialEmail);
  const [teamCompany, setTeamCompany] = useState('');
  const [teamSeats, setTeamSeats] = useState(TEAM_MIN_SEATS);
  const [teamStatus, setTeamStatus] = useState<'idle' | 'submitting' | 'done'>('idle');
  const [teamError, setTeamError] = useState<string | null>(null);
  const [teamMessage, setTeamMessage] = useState<string | null>(null);

  const { addNotification } = useAppState();

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setCatalog(null);
    setCatalogError(false);
    // Every open starts on the generic plans view; a plan is only selected by
    // clicking its row here.
    setView('plans');
    setSelectedPlanId(null);
    setCheckoutError(null);
    setCheckoutErrorCode(null);
    setEmailMatchedError(false);
    setPlanChangeStatus('idle');
    setPlanChangeError(null);
    setExtendOfferOpen(false);
    setExtendTosAccepted(false);
    setExtendStatus('idle');
    setExtendError(null);

    fetch('/api/billing/plans')
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<PlanCatalogResponse>;
      })
      .then((result) => {
        if (cancelled) return;
        setCatalog(result);
      })
      .catch(() => {
        if (!cancelled) setCatalogError(true);
      });

    trackEvent('pricing_view', { surface: 'upgrade_modal' });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || view !== 'team' || !pricingRollout.teamPlan) return;
    trackEvent('team_waitlist_view', { surface: 'pricing_modal' });
  }, [isOpen, view]);

  const plans = useMemo<PlanCatalogItem[]>(() => {
    if (!catalog) return [];
    return catalog.plans || [];
  }, [catalog]);

  const checkoutEnabled = catalog?.checkoutEnabled === true;
  const selectedPlan = plans.find((plan) => plan.planId === selectedPlanId) || null;
  const teamPlan = plans.find((plan) => plan.planId === 'team');
  const teamView = pricingRollout.teamPlan
    && catalog?.teamWaitlistEnabled !== false
    && Boolean(teamPlan?.comingSoon);
  const checkoutConfigured = plans.some((plan) => plan.planId !== 'team' && plan.available);

  const trimmedEmail = email.trim();
  const emailValid = EMAIL_PATTERN.test(trimmedEmail);
  const emailsMatch = Boolean(
    trimmedEmail && confirmEmail.trim() && trimmedEmail.toLowerCase() === confirmEmail.trim().toLowerCase()
  );
  const emailVerified = emailValid && emailsMatch;

  const signatureReady = tosAcknowledged && tosName.trim().length >= 2;
  const checkoutReady = Boolean(
    selectedPlan
    && selectedPlan.available
    && checkoutEnabled
    && emailVerified
    && signatureReady
    && !isCheckingOut
  );

  const renewalLabel = formatDate(currentPeriodEnd);
  const grandfatherDate = formatDate(catalog?.grandfatherEndsAt);

  const resetCheckoutFailure = () => {
    setCheckoutError(null);
    setCheckoutErrorCode(null);
    setEmailMatchedError(false);
    setPlanChangeStatus('idle');
    setPlanChangeError(null);
  };

  const handleSelectPlan = (plan: PlanCatalogItem) => {
    if (isCheckingOut) return;
    if (plan.planId === 'team') {
      setSelectedPlanId('team');
      setExtendOfferOpen(false);
      resetCheckoutFailure();
      return;
    }
    if (activePlanId === plan.planId) {
      setSelectedPlanId(plan.planId);
      setExtendOfferOpen((open) => !open);
      setExtendTosAccepted(false);
      setExtendError(null);
      resetCheckoutFailure();
      return;
    }
    const planId = plan.planId as CheckoutPlanId;
    setSelectedPlanId(planId);
    setExtendOfferOpen(false);
    setExtendError(null);
    resetCheckoutFailure();
    trackEvent('view_item', {
      currency: 'USD',
      value: plan.unitAmount / 100,
      items: [{
        item_id: `plan_${planId}_monthly`,
        item_name: plan.name,
        item_category: 'plan',
        price: plan.unitAmount / 100,
        quantity: 1,
      }],
    });
  };

  /** The selected row's sub-button is the only way into the checkout step. */
  const handleContinueToCheckout = () => {
    if (!selectedPlan || selectedPlan.planId === 'team' || isCheckingOut) return;
    // A device that still knows its active plan changes it in Stripe instead of
    // entering checkout, which would only return SUBSCRIPTION_EXISTS.
    if (activePlanId && selectedPlan.planId !== activePlanId) {
      void handleOpenBillingPortal(selectedPlan);
      return;
    }
    setView('checkout');
    resetCheckoutFailure();
  };

  const handleCheckout = async () => {
    if (!selectedPlan || !selectedPlan.available) return;
    if (!checkoutEnabled) {
      setCheckoutError('Checkout is temporarily unavailable');
      return;
    }
    if (!emailValid) {
      setCheckoutError('Enter a valid email address for your receipt and license');
      setEmailStep('entry');
      return;
    }
    if (!emailsMatch) {
      setCheckoutError('Confirm your email so both entries match');
      setEmailStep('confirm');
      return;
    }
    if (!signatureReady) {
      setCheckoutError('Sign the Terms of Service to continue');
      return;
    }

    const planId = selectedPlan.planId as CheckoutPlanId;
    try {
      resetCheckoutFailure();
      setIsCheckingOut(true);
      const normalizedEmail = trimmedEmail.toLowerCase();
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('landsurv_last_purchased_email', normalizedEmail);
        localStorage.setItem('landsurv_customer_email', normalizedEmail);
      }

      const tos = {
        accepted: true as const,
        name: tosName.trim(),
        version: catalog?.tosAgreementVersion || CHECKOUT_TOS_VERSION,
        signedAt: new Date().toISOString(),
      };

      persistCheckoutSignature({ name: tos.name, email: normalizedEmail });

      trackEvent('begin_checkout', {
        currency: 'USD',
        value: selectedPlan.unitAmount / 100,
        checkout_type: 'subscription',
        plan_id: planId,
        seats: 1,
        items: [{
          item_id: `plan_${planId}_monthly`,
          item_name: selectedPlan.name,
          item_category: 'plan',
          price: selectedPlan.unitAmount / 100,
          quantity: 1,
        }],
      });

      if (!onProceedWithCheckout) throw new Error('Checkout is unavailable');
      await Promise.resolve(onProceedWithCheckout({
        planId,
        customerEmail: normalizedEmail,
        tos,
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to start checkout';
      const code = (error as { code?: unknown } | null)?.code;
      setCheckoutErrorCode(typeof code === 'string' ? code : null);
      setEmailMatchedError((error as { emailMatch?: unknown } | null)?.emailMatch === true);
      trackEvent('checkout_error', {
        checkout_type: 'subscription',
        plan_id: planId,
        error_message: message.slice(0, 120),
      });
      setCheckoutError(message);
      addNotification({ kind: 'usage-dashboard', severity: 'error', title: 'Checkout', message });
    } finally {
      setIsCheckingOut(false);
    }
  };

  /**
   * A top-up is a one-time payment on the existing Stripe customer. The webhook
   * turns it into account credit, so the next invoice is covered without a
   * second subscription, a second account, or turning off auto-renew.
   */
  const handleAddPlanMonth = async () => {
    if (!activePlanId || !extendTosAccepted || extendStatus === 'sending') return;
    const userId = typeof localStorage !== 'undefined'
      ? (localStorage.getItem('landsurv_user_id') || '')
      : '';
    if (!userId) {
      setExtendError('This browser has no device identity. Reload and try again.');
      return;
    }

    try {
      setExtendStatus('sending');
      setExtendError(null);
      const recaptchaToken = await executeCheckoutRecaptcha();
      const response = await fetch('/api/billing/extend-plan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-idempotency-key': crypto?.randomUUID
            ? crypto.randomUUID()
            : `extend_${Date.now()}_${Math.random().toString(36).slice(2)}`,
          'x-recaptcha-token': recaptchaToken,
        },
        body: JSON.stringify({
          userId,
          tosAccepted: true,
          gaClientId: getAnalyticsClientId(),
          successUrl: `${window.location.origin}/checkout/success?type=extension`,
          cancelUrl: `${window.location.origin}/checkout/cancel?type=extension`,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(typeof result?.error === 'string' ? result.error : `HTTP ${response.status}`);
      }
      if (typeof result?.url !== 'string') {
        throw new Error('Checkout session was created but no redirect URL was returned');
      }
      trackEvent('begin_checkout', {
        currency: 'USD',
        value: (plans.find((plan) => plan.planId === activePlanId)?.unitAmount || 0) / 100,
        checkout_type: 'plan_extension',
        plan_id: activePlanId,
      });
      window.location.assign(result.url);
    } catch (error) {
      setExtendError(error instanceof Error ? error.message : 'Unable to add a month');
    } finally {
      setExtendStatus('idle');
    }
  };

  /**
   * Existing plans switch in Stripe's portal, not through a support email. The
   * device id resolves the ledger row the plan was paid under; Stripe handles
   * the proration and the webhook updates the ledger when the customer returns.
   */
  const handleOpenBillingPortal = async (plan: PlanCatalogItem | null = selectedPlan) => {
    if (!plan || plan.planId === 'team' || planChangeStatus === 'sending') return;
    const userId = typeof localStorage !== 'undefined' ? (localStorage.getItem('landsurv_user_id') || '') : '';
    if (!userId) {
      setPlanChangeStatus('error');
      setPlanChangeError('This browser has no device identity. Reload and try again.');
      return;
    }

    try {
      setPlanChangeStatus('sending');
      setPlanChangeError(null);
      const response = await fetch('/api/billing/guest-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, returnUrl: '/settings' }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || typeof result?.url !== 'string') {
        throw new Error(typeof result?.error === 'string' ? result.error : `HTTP ${response.status}`);
      }
      trackEvent('billing_portal_open', {
        plan_id: plan.planId,
        currency: 'USD',
      });
      window.location.assign(result.url);
    } catch (error) {
      setPlanChangeStatus('error');
      setPlanChangeError(error instanceof Error ? error.message : 'Unable to open billing');
    }
  };

  const submitTeamWaitlist = async () => {
    const waitlistEmail = (teamEmail.trim() || trimmedEmail).toLowerCase();
    if (!EMAIL_PATTERN.test(waitlistEmail)) {
      setTeamError('Enter a valid work email');
      return;
    }
    if (!onJoinTeamWaitlist) {
      setTeamError('The waitlist is temporarily unavailable');
      return;
    }

    try {
      setTeamError(null);
      setTeamStatus('submitting');
      await Promise.resolve(onJoinTeamWaitlist({
        email: waitlistEmail,
        company: teamCompany.trim(),
        seatEstimate: Math.min(TEAM_MAX_SEATS, Math.max(TEAM_MIN_SEATS, teamSeats)),
        source: 'pricing_modal',
      }));
      setTeamStatus('done');
      setTeamMessage("You're on the list. We'll email you when Team launches.");
      trackEvent('team_waitlist_submit', { seats: teamSeats });
    } catch (error) {
      setTeamStatus('idle');
      setTeamError(error instanceof Error ? error.message : 'Unable to join the waitlist');
    }
  };

  const handleTeamWaitlist = (event: React.FormEvent) => {
    event.preventDefault();
    void submitTeamWaitlist();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-y-auto p-2 sm:p-4"
      style={{
        backgroundColor: '#03070d',
        backgroundImage: [
          'radial-gradient(circle at 50% 0%, rgba(34,211,238,0.10), transparent 55%)',
          'radial-gradient(circle at 12% 18%, rgba(52,211,153,0.07), transparent 45%)',
          'linear-gradient(rgba(34,211,238,0.05) 1px, transparent 1px)',
          'linear-gradient(90deg, rgba(34,211,238,0.05) 1px, transparent 1px)',
        ].join(', '),
        backgroundSize: '100% 100%, 100% 100%, 32px 32px, 32px 32px',
        backgroundAttachment: 'fixed',
      }}
    >
      <div className="my-auto flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-cyan-400/45 bg-[#070d18] shadow-[0_0_60px_-14px_rgba(34,211,238,0.5),0_24px_70px_rgba(0,0,0,0.7)]">

        {/* Header — welcome chrome */}
        <header className="relative flex shrink-0 items-center justify-between gap-3 border-b border-cyan-400/20 bg-[#050b13] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-baseline gap-2.5">
            <p className="whitespace-nowrap text-lg font-extrabold tracking-tighter text-white sm:text-xl">
              Land<span className="text-cyan-400">Surv</span><span className="text-emerald-400">.ai</span>
              <sup className="ml-0.5 align-super text-[0.5em] font-medium tracking-normal text-slate-500">™</sup>
            </p>
            <span className="hidden text-slate-700 sm:inline" aria-hidden="true">/</span>
            <span className="hidden text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400 sm:inline">
              Plans<span className="tracking-normal text-slate-600"> &amp; pricing</span>
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {catalog && (!checkoutEnabled || !checkoutConfigured) && (
              <span
                title="Stripe recurring Prices are not configured in this environment"
                className="hidden items-center gap-1 rounded border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-amber-300/90 sm:inline-flex"
              >
                <span className="h-1 w-1 rounded-full bg-amber-400" aria-hidden="true" />
                checkout not configured
              </span>
            )}
            {onClose && (
              <button
                onClick={onClose}
                aria-label="Close"
                className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
          {view !== 'plans' && (
            <button
              type="button"
              onClick={() => setView('plans')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-slate-950/60 px-2.5 py-1 text-[10.5px] font-semibold text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-cyan-200"
            >
              <span aria-hidden="true">←</span> All plans
            </button>
          )}

          {notice && (
            <div role="status" className="rounded-md border border-cyan-500/40 bg-cyan-500/10 px-3 py-2.5">
              <p className="text-[11.5px] font-bold text-cyan-100">{notice.title}</p>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-cyan-100/80">{notice.message}</p>
            </div>
          )}

          {view === 'recovery' && (
            <PlanRecoveryPanel
                              initialEmail={initialEmail}
              onCancel={() => setView('plans')}
              onRecovered={() => {
                if (typeof window !== 'undefined') window.location.reload();
              }}
            />
          )}

          {!catalog && !catalogError && (
            <div className="space-y-2" aria-busy="true">
              <div className="h-28 animate-pulse rounded-lg border border-slate-800 bg-slate-900/50" />
              {[0, 1, 2].map((index) => (
                <div key={index} className="h-[86px] animate-pulse rounded-lg border border-slate-800 bg-slate-900/40" />
              ))}
            </div>
          )}

          {catalogError && (
            <p role="alert" className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11.5px] text-rose-200">
              Plans are temporarily unavailable. Check your connection and reopen this dialog.
            </p>
          )}

          {catalog && (
            <>
              {view === 'plans' && (<>
              {/* Hero — welcome primary card, mixed with a free-prompts stat */}
              <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-slate-900/60 p-4 pl-5">
                <span className="absolute inset-y-0 left-0 w-1 bg-cyan-400" aria-hidden="true" />
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                        {selectedPlan ? PLAN_DISPLAY_NAMES[selectedPlan.planId] : 'Pick your plan'}
                      </h2>
                      <span className={`font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ${selectedPlan ? 'text-cyan-300/90' : 'text-emerald-400/90'}`}>
                        {selectedPlan
                          ? `${formatCurrency(selectedPlan.unitAmount)} / month`
                          : 'Free CAD forever'}
                      </span>
                    </div>
                    <p className="mt-1.5 max-w-lg text-[12.5px] leading-relaxed text-slate-300">
                      {selectedPlan ? (
                        selectedPlan.planId === 'team' ? (
                          <>
                            {PLAN_DESCRIPTIONS.team}{' '}
                            {teamView ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setView('team')}
                                  className="font-semibold text-violet-200 underline decoration-violet-400/50 underline-offset-2 transition-colors hover:text-white"
                                >
                                  Sign up for the team waitlist
                                </button>{' '}
                                — no payment required, we'll email you at launch.
                              </>
                            ) : (
                              'Contact us to join the waitlist.'
                            )}
                          </>
                        ) : (
                          `${PLAN_DESCRIPTIONS[selectedPlan.planId]} Billed monthly; cancel at period end.`
                        )
                      ) : (
                        'Select a plan to see what is included. Every CAD tool and export is free — points, parcels, surfaces, DXF, Civil 3D and PDF. AI is the paid part: Free CAD includes 20 lifetime prompts plus 5 deed prompts; paid plans cover the AI after that.'
                      )}
                    </p>
                    <p className="mt-1.5 font-mono text-[10px] text-slate-500">
                      landsurv-core · Apache-2.0
                      {activePlanId ? ` · ${activePlanId === 'byok' ? 'Business CAD (BYOK)' : 'Business CAD'} active${renewalLabel ? ` · renews ${renewalLabel}` : ''}` : ''}
                    </p>
                  </div>
                  {/* Black-hole chips with a bold colored left edge, matching the
                      top-of-app banner pills. They describe the selected plan, or
                      the free-tier facts before anything is selected. */}
                  <div className="grid shrink-0 gap-1.5 sm:w-[214px]">
                    {selectedPlan ? (
                      <>
                        <span className="rounded-lg border border-white/15 border-l-4 border-l-emerald-500 bg-[#05080d] px-3 py-2 text-[11.5px] font-bold text-emerald-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                          Every CAD tool
                        </span>
                        <span className="rounded-lg border border-white/15 border-l-4 border-l-cyan-500 bg-[#05080d] px-3 py-2 text-[11.5px] font-bold text-cyan-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                          Deeds &amp; AI agents
                        </span>
                        <span className="rounded-lg border border-white/15 border-l-4 border-l-violet-600 bg-[#05080d] px-3 py-2 text-[11.5px] font-bold text-violet-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                          {selectedPlan.planId === 'byok' ? 'Your own AI key' : 'Unlimited · fair use'}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="rounded-lg border border-white/15 border-l-4 border-l-red-500 bg-[#05080d] px-3 py-2 text-[11.5px] font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                          20 Free AI Prompts
                        </span>
                        <span className="rounded-lg border border-white/15 border-l-4 border-l-blue-500 bg-[#05080d] px-3 py-2 text-[11.5px] font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                          Process 5 Deeds for Free
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setView('recovery')}
                  className="text-[10px] font-semibold text-slate-400 underline decoration-slate-600 underline-offset-2 transition-colors hover:text-cyan-200"
                >
                  Already paid on another browser? Restore your plan
                </button>
              </div>

              {/* Plan rows — the welcome screen's blackhole buttons with the staggered edge chase */}
              <div className="space-y-1.5">
                {/* Free CAD — first blackhole button, starting the chase */}
                <button
                  type="button"
                  onClick={onClose}
                  disabled={!onClose}
                  className="group/btn relative flex w-full flex-col gap-3 overflow-visible rounded-lg border border-cyan-400/60 bg-slate-950 px-4 py-3 text-left text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_6px_22px_-4px_rgba(6,182,212,0.3)] transition-all hover:border-cyan-300 hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span
                    className="free-cad-chase"
                    aria-hidden="true"
                    style={{ '--free-cad-chase-delay': PLAN_CHASE_DELAY.free } as React.CSSProperties}
                  />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-[13.5px] font-bold leading-none text-white">Free CAD</span>
                      <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-emerald-300/90">
                        No card needed
                      </span>
                    </span>
                    <span className="mt-1 block text-[12px] leading-relaxed text-white">
                      $0 · 20 AI prompts + 5 deed prompts · all CAD tools, DXF export included
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end sm:justify-center">
                    <span className="flex items-baseline gap-1 text-white">
                      <span className={`w-[58px] whitespace-nowrap text-[17px] font-extrabold leading-none tabular-nums`}>
                        {formatCurrency(0)}
                      </span>
                      <span className="w-[46px] text-[9.5px] font-medium text-slate-500">/mo</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-cyan-200">
                      Continue with Free CAD
                      <span aria-hidden="true" className="transition-transform duration-200 group-hover/btn:translate-x-1">→</span>
                    </span>
                  </span>
                </button>

                {plans
                  .filter((plan) => pricingRollout.teamPlan || plan.planId !== 'team')
                  .map((plan) => {
                  const isTeam = plan.planId === 'team';
                  const isSelected = selectedPlanId === plan.planId;
                  const isCurrent = activePlanId === plan.planId;
                  const isPlanChange = Boolean(activePlanId && !isCurrent);
                  // Rows stay selectable even when checkout is not configured so the
                  // brief description and Purchase sub-button can be inspected. Only
                  // an in-flight checkout blocks interaction.
                  const disabled = isCheckingOut;
                  const actionLabel = isCurrent
                    ? 'Add a plan'
                    : isTeam
                      ? isSelected ? 'Selected' : `Choose ${PLAN_DISPLAY_NAMES[plan.planId]}`
                      : !plan.available
                        ? 'Checkout soon'
                        : isSelected ? 'Selected' : `Choose ${PLAN_DISPLAY_NAMES[plan.planId]}`;

                  return (
                    <React.Fragment key={plan.planId}>
                    <div
                      role="button"
                      tabIndex={disabled ? -1 : 0}
                      aria-disabled={disabled || undefined}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectPlan(plan)}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' && event.key !== ' ') return;
                        event.preventDefault();
                        handleSelectPlan(plan);
                      }}
                      className={`group/btn relative flex w-full flex-col gap-3 overflow-visible rounded-lg border px-4 py-3 text-left transition-all sm:flex-row sm:items-center sm:justify-between ${
                        !isTeam && !plan.available && !isSelected
                          ? 'cursor-pointer border-slate-800 bg-slate-950 text-slate-500 shadow-none'
                          : isSelected
                            ? 'cursor-pointer border-cyan-300 bg-slate-900 ring-1 ring-cyan-300/70 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_6px_22px_-4px_rgba(6,182,212,0.45)]'
                            : 'cursor-pointer border-cyan-400/60 bg-slate-950 text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_6px_22px_-4px_rgba(6,182,212,0.3)] hover:border-cyan-300 hover:bg-slate-900'
                      }`}
                    >
                      <span
                        className="free-cad-chase"
                        aria-hidden="true"
                        style={{ '--free-cad-chase-delay': PLAN_CHASE_DELAY[plan.planId] } as React.CSSProperties}
                      />

                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-[13.5px] font-bold leading-none text-white">
                            {PLAN_DISPLAY_NAMES[plan.planId]}
                          </span>
                          {PLAN_EYEBROWS[plan.planId] && (
                            <span className={`font-mono text-[9px] font-semibold uppercase tracking-[0.14em] ${PLAN_EYEBROW_CLASS[plan.planId]}`}>
                              {PLAN_EYEBROWS[plan.planId]}
                            </span>
                          )}
                          {isTeam && (
                            <span className="rounded border border-violet-400/40 bg-violet-400/10 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.1em] text-violet-300">
                              Coming soon
                            </span>
                          )}
                          {isCurrent && (
                            <span className="rounded border border-emerald-400/40 bg-emerald-400/10 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.1em] text-emerald-300">
                              Active
                            </span>
                          )}
                        </span>
                        <span className="mt-1 block text-[12px] leading-relaxed text-white">{PLAN_DESCRIPTIONS[plan.planId]}</span>
                        {plan.planId === 'byok' && grandfatherDate && (
                          <span className="mt-1 block text-[9.5px] text-amber-300/80">
                            Existing keys stay free until {grandfatherDate}. After that, Business CAD (BYOK) is {formatCurrency(plan.unitAmount)}/mo.
                          </span>
                        )}
                      </span>

                      <span className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end sm:justify-center">
                        <span className="flex items-baseline gap-1 text-white">
                          <span className={`w-[58px] whitespace-nowrap text-[17px] font-extrabold leading-none tabular-nums`}>
                            {formatCurrency(plan.unitAmount)}
                          </span>
                          <span className="w-[46px] text-[9.5px] font-medium text-slate-500">{isTeam ? '/seat/mo' : '/mo'}</span>
                        </span>
                        {isSelected && !isCurrent ? (
                          isTeam ? (
                            <button
                              type="button"
                              aria-label="Join the waitlist"
                              onClick={(event) => {
                                event.stopPropagation();
                                setView('team');
                              }}
                              onKeyDown={(event) => event.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded-md border border-violet-400/50 bg-[#05080d] px-2.5 py-1 text-[10.5px] font-bold text-violet-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] transition-colors hover:border-violet-300 hover:bg-violet-400/10"
                            >
                              Join the waitlist
                              <span aria-hidden="true" className="transition-transform duration-200 group-hover/btn:translate-x-1">→</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-label={isPlanChange ? `Change plan to ${PLAN_DISPLAY_NAMES[plan.planId]}` : `Purchase ${PLAN_DISPLAY_NAMES[plan.planId]}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                handleContinueToCheckout();
                              }}
                              onKeyDown={(event) => event.stopPropagation()}
                              className="inline-flex items-center gap-1.5 rounded-md border border-green-300 bg-green-400 px-3.5 py-1.5 text-[11.5px] font-black text-green-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_0_0_1px_rgba(34,197,94,0.25),0_6px_22px_-4px_rgba(74,222,128,0.8)] transition-all hover:-translate-y-px hover:border-green-200 hover:bg-green-300 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_0_0_1px_rgba(34,197,94,0.35),0_8px_28px_-4px_rgba(74,222,128,0.95)] active:translate-y-0"
                            >
                              {isPlanChange ? 'Change plan' : 'Purchase'}
                              <span aria-hidden="true" className="transition-transform duration-200 group-hover/btn:translate-x-1">→</span>
                            </button>
                          )
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 text-[10.5px] font-semibold ${
                              !plan.available && !isTeam ? 'text-slate-600' : isSelected || isCurrent ? 'text-cyan-300' : 'text-cyan-200'
                            }`}
                          >
                            {actionLabel}
                            <span aria-hidden="true" className="transition-transform duration-200 group-hover/btn:translate-x-1">→</span>
                          </span>
                        )}
                      </span>
                    </div>

                    {isCurrent && extendOfferOpen && (
                      <div className="mt-1.5 rounded-lg border border-cyan-400/45 bg-cyan-400/[0.06] p-3">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <p className="text-[11.5px] font-bold text-cyan-100">
                              Add another month of {PLAN_DISPLAY_NAMES[plan.planId]}
                            </p>
                            <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-300">
                              {formatCurrency(plan.unitAmount)} is added as credit and covers your next invoice. This stays on your current plan and receipt email; auto-renew stays on, so there is no second account or double charge.
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Add a month of ${PLAN_DISPLAY_NAMES[plan.planId]}`}
                            onClick={() => { void handleAddPlanMonth(); }}
                            disabled={!extendTosAccepted || extendStatus === 'sending'}
                            className="shrink-0 rounded-md border border-green-300 bg-green-400 px-3 py-1.5 text-[10.5px] font-black text-green-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] transition-colors hover:bg-green-300 disabled:cursor-not-allowed disabled:border-green-300/30 disabled:bg-green-400/20 disabled:text-green-100/40"
                          >
                            {extendStatus === 'sending'
                              ? 'Opening checkout…'
                              : `Add a month · ${formatCurrency(plan.unitAmount)}`}
                          </button>
                        </div>
                        <label className="mt-2 flex items-start gap-1.5 text-[9.5px] leading-snug text-slate-400">
                          <input
                            type="checkbox"
                            checked={extendTosAccepted}
                            onChange={(event) => setExtendTosAccepted(event.target.checked)}
                            className="mt-0.5 h-3 w-3 shrink-0 accent-emerald-400"
                          />
                          <span>
                            I accept the{' '}
                            <a
                              href="https://legal.landsurv.ai"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-cyan-300 underline hover:text-cyan-200"
                            >
                              Terms of Service
                            </a>{' '}
                            for this prepayment. The credit is used on the next invoice and is not refundable.
                          </span>
                        </label>
                        {extendError && (
                          <p role="alert" className="mt-2 rounded-md border border-rose-500/40 bg-rose-500/10 p-2 text-[10px] text-rose-200">
                            {extendError}
                          </p>
                        )}
                      </div>
                    )}
                    </React.Fragment>
                  );
                })}

              </div>
              </>)}

              {/* Team waitlist — the checkout step's two-card layout, in violet */}
              {view === 'team' && teamView && (
                <form
                  id="team-waitlist-form"
                  onSubmit={handleTeamWaitlist}
                  className="grid grid-cols-1 gap-1.5 sm:grid-cols-2"
                >
                  <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-slate-900/40 p-3 pl-4">
                    <span className="absolute inset-y-0 left-0 w-1 bg-violet-400" aria-hidden="true" />
                    <div className="flex items-center justify-between">
                      <label htmlFor="teamWaitlistEmail" className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-200">
                        <Mail className="h-3 w-3 text-violet-400" aria-hidden="true" />
                        Work email
                      </label>
                      <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-violet-300/80">
                        5+ seats
                      </span>
                    </div>
                    <input
                      id="teamWaitlistEmail"
                      type="email"
                      value={teamEmail}
                      onChange={(event) => setTeamEmail(event.target.value)}
                      placeholder="you@company.com"
                      className={`${INPUT_CLASS} mt-1.5`}
                    />
                    <input
                      type="text"
                      aria-label="Company"
                      value={teamCompany}
                      onChange={(event) => setTeamCompany(event.target.value)}
                      placeholder="Company (optional)"
                      className={`${INPUT_CLASS} mt-1.5`}
                    />
                    <p className="mt-1.5 text-[9px] leading-snug text-slate-500">
                      We'll only use this to contact you when Team launches.
                    </p>
                  </div>

                  <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-slate-900/40 p-3 pl-4">
                    <span className="absolute inset-y-0 left-0 w-1 bg-violet-400" aria-hidden="true" />
                    <div className="flex items-center justify-between">
                      <label htmlFor="teamSeats" className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-200">
                        <Users className="h-3 w-3 text-violet-400" aria-hidden="true" />
                        Seats
                      </label>
                      <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-slate-500">
                        No payment now
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        id="teamSeats"
                        type="range"
                        min={TEAM_MIN_SEATS}
                        max={TEAM_MAX_SEATS}
                        step={1}
                        value={teamSeats}
                        onChange={(event) => setTeamSeats(Number(event.target.value))}
                        className="min-w-[110px] flex-1 accent-violet-400"
                      />
                      <span className="text-[15px] font-bold leading-none text-white">{teamSeats}</span>
                    </div>
                    <p className="mt-1.5 text-[9px] leading-snug text-slate-500">
                      {teamSeats} × {formatCurrency(teamPlan?.unitAmount ?? 4500)} ={' '}
                      <span className="font-semibold text-slate-300">
                        {formatCurrency((teamPlan?.unitAmount ?? 4500) * teamSeats)}/mo
                      </span>{' '}
                      estimate, not billed.
                    </p>
                  </div>
                </form>
              )}

              {view === 'checkout' && (<>
              {/* One step at a time: the email card, then its confirmation,
                  then the signature. The two never share a row. */}
              <div className="grid grid-cols-1 gap-1.5">
                {!emailVerified && (
                <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-slate-900/40 p-3 pl-4">
                  <span className="absolute inset-y-0 left-0 w-1 bg-cyan-400" aria-hidden="true" />
                  <div className="flex items-center justify-between">
                    <label htmlFor="checkoutEmail" className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-200">
                      <Mail className="h-3 w-3 text-cyan-400" aria-hidden="true" />
                      {emailStep === 'entry' ? 'Your email' : 'Confirm email'}
                    </label>
                    {emailStep === 'confirm' && (
                      <button
                        type="button"
                        onClick={() => setEmailStep('entry')}
                        className="text-[9.5px] text-cyan-300 underline hover:text-cyan-200"
                      >
                        Edit
                      </button>
                    )}
                  </div>

                  {emailStep === 'entry' ? (
                    <div className="mt-1.5 flex gap-1.5">
                      <input
                        type="email"
                        id="checkoutEmail"
                        value={email}
                        onChange={(event) => {
                          setEmail(event.target.value);
                          if (confirmEmail) setConfirmEmail('');
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            if (emailValid) setEmailStep('confirm');
                          }
                        }}
                        placeholder="surveyor@company.com"
                        className={INPUT_CLASS}
                      />
                      <button
                        type="button"
                        onClick={() => setEmailStep('confirm')}
                        disabled={!emailValid}
                        className="shrink-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] font-semibold text-white transition-colors hover:border-cyan-400/60 disabled:text-slate-600"
                      >
                        Next →
                      </button>
                    </div>
                  ) : (
                    <div className="mt-1.5 flex gap-1.5">
                      <input
                        type="email"
                        id="checkoutEmail"
                        aria-label="Confirm Email"
                        value={confirmEmail}
                        onChange={(event) => setConfirmEmail(event.target.value)}
                        placeholder="Re-type to confirm"
                        className={`${INPUT_CLASS} ${
                          confirmEmail.trim() && !emailsMatch
                            ? 'border-rose-400/60'
                            : emailVerified ? 'border-emerald-400/50' : ''
                        }`}
                      />
                      {emailVerified && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-400/10 px-1.5 text-[10px] font-bold text-emerald-300">
                          <Check className="h-2.5 w-2.5" aria-hidden="true" strokeWidth={3} /> Match
                        </span>
                      )}
                    </div>
                  )}
                  {confirmEmail.trim() && !emailsMatch && (
                    <p className="mt-1 text-[9.5px] text-rose-300">Emails do not match.</p>
                  )}
                  <p className="mt-1.5 text-[9px] leading-snug text-slate-500">Receipt, license and renewal notices go here.</p>
                </div>
                )}

                {emailVerified && (
                <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-slate-900/40 p-3 pl-4">
                  <span className="absolute inset-y-0 left-0 w-1 bg-emerald-400" aria-hidden="true" />
                  <div className="flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-200">
                      <PenLine className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                      Terms signature
                    </p>
                    <span className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEmailStep('entry');
                          setConfirmEmail('');
                        }}
                        className="text-[9.5px] text-slate-400 underline hover:text-slate-200"
                      >
                        Edit email
                      </button>
                      <a
                        href="https://legal.landsurv.ai"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[9.5px] text-cyan-300 underline hover:text-cyan-200"
                      >
                        Read →
                      </a>
                    </span>
                  </div>
                  <input
                    type="text"
                    aria-label="Full legal name"
                    value={tosName}
                    onChange={(event) => setTosName(event.target.value)}
                    placeholder="Type your full legal name"
                    autoComplete="name"
                    className={`${INPUT_CLASS} mt-1.5`}
                  />
                  <div className="mt-1 flex items-end justify-between gap-2 border-b border-dashed border-slate-700 pb-0.5">
                    <span
                      className={`min-h-[20px] truncate text-[17px] leading-none ${tosName.trim() ? 'text-emerald-100' : 'text-slate-700'}`}
                      style={{ fontFamily: "'Segoe Script', 'Brush Script MT', 'Apple Chancery', cursive" }}
                      aria-hidden="true"
                    >
                      {tosName.trim() || 'your signature'}
                    </span>
                    <span className="shrink-0 font-mono text-[8px] uppercase tracking-[0.12em] text-slate-600">
                      {catalog.tosAgreementVersion || CHECKOUT_TOS_VERSION}
                    </span>
                  </div>
                  <label className="mt-1.5 flex items-start gap-1.5 text-[9.5px] leading-snug text-slate-400">
                    <input
                      type="checkbox"
                      checked={tosAcknowledged}
                      onChange={(event) => setTosAcknowledged(event.target.checked)}
                      className="mt-0.5 h-3 w-3 shrink-0 accent-emerald-400"
                    />
                    <span>I accept the Terms of Service and Professional Practice Disclosures.</span>
                  </label>
                </div>
                )}
              </div>
              </>
              )}
            </>
          )}
        </div>

        {/* Footer — only on the checkout step */}
        {view === 'checkout' && (
        <footer className="shrink-0 border-t border-cyan-400/20 bg-[#050b13] px-4 py-3 sm:px-5">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold text-slate-200">
                {selectedPlan
                  ? `${PLAN_DISPLAY_NAMES[selectedPlan.planId]} · ${formatCurrency(selectedPlan.unitAmount)} / month`
                  : 'Choose a plan to continue'}
              </p>
              <p className="mt-0.5 text-[9.5px] text-slate-500">Monthly · cancel at period end · no refunds</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-xl font-extrabold leading-none text-white">
                {selectedPlan ? formatCurrency(selectedPlan.unitAmount) : '—'}
              </p>
              <p className="mt-0.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate-500">per month</p>
            </div>
          </div>

          {checkoutError && (
            <p role="alert" className="mt-2 rounded-md border border-rose-500/40 bg-rose-500/10 p-2 text-[10.5px] text-rose-200">
              {checkoutError}
            </p>
          )}

          {checkoutErrorCode === 'SUBSCRIPTION_EXISTS' && emailMatchedError && (
            <div className="mt-2 rounded-md border border-cyan-500/30 bg-cyan-500/[0.06] px-2.5 py-2">
              <p role="status" className="text-[10.5px] leading-relaxed text-cyan-100">
                We found an existing plan for this email. Restore it on this browser with a one-time
                code to change plans.
              </p>
              <button
                type="button"
                onClick={() => setView('recovery')}
                className="mt-2 rounded-md border border-cyan-400/50 bg-slate-950 px-2.5 py-1 text-[10.5px] font-semibold text-cyan-100 transition-colors hover:border-cyan-300 hover:bg-slate-900"
              >
                Restore with an email code
              </button>
            </div>
          )}

          {checkoutErrorCode === 'SUBSCRIPTION_EXISTS' && !emailMatchedError && (
            <div className="mt-2 rounded-md border border-cyan-500/30 bg-cyan-500/[0.06] px-2.5 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => { void handleOpenBillingPortal(); }}
                  disabled={planChangeStatus === 'sending'}
                  className="rounded-md border border-cyan-400/50 bg-slate-950 px-2.5 py-1 text-[10.5px] font-semibold text-cyan-100 transition-colors hover:border-cyan-300 hover:bg-slate-900 disabled:opacity-50"
                >
                  {planChangeStatus === 'sending' ? 'Opening billing…' : 'Change plan in Stripe'}
                </button>
                <span className="text-[9.5px] text-slate-400">Switch plans, cancel, or update your card.</span>
              </div>
              {planChangeStatus === 'error' && planChangeError && (
                <p role="alert" className="mt-1.5 text-[9.5px] leading-relaxed text-rose-300">
                  {planChangeError}
                </p>
              )}
            </div>
          )}

          <PrimaryCta
            className="mt-2"
            variant="purchase"
            onClick={handleCheckout}
            disabled={!checkoutReady}
            label={
              isCheckingOut
                ? 'Opening Secure Checkout…'
                : !checkoutEnabled
                  ? 'Checkout temporarily unavailable'
                  : selectedPlan
                    ? `Proceed to Checkout · ${formatCurrency(selectedPlan.unitAmount)}/mo`
                    : 'Select a plan'
            }
          />

          <p className="mt-1.5 flex items-center justify-center gap-1 text-[9.5px] text-slate-500">
            <ShieldCheck className="h-3 w-3 text-emerald-400/70" aria-hidden="true" />
            Stripe · 256-bit · signature captured before payment
          </p>
        </footer>
        )}

        {/* Team waitlist footer — mirrors the checkout step's total + CTA */}
        {view === 'team' && teamView && (
        <footer className="shrink-0 border-t border-cyan-400/20 bg-[#050b13] px-4 py-3 sm:px-5">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold text-slate-200">
                {PLAN_DISPLAY_NAMES.team} · 5+ seats
              </p>
              <p className="mt-0.5 text-[9.5px] text-slate-500">No payment now · we'll email you at launch</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-xl font-extrabold leading-none text-white">
                {formatCurrency((teamPlan?.unitAmount ?? 4500) * teamSeats)}
              </p>
              <p className="mt-0.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-slate-500">per month · estimate</p>
            </div>
          </div>

          {teamError && (
            <p role="alert" className="mt-2 rounded-md border border-rose-500/40 bg-rose-500/10 p-2 text-[10.5px] text-rose-200">
              {teamError}
            </p>
          )}

          {teamMessage && (
            <p role="status" className="mt-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 p-2 text-[10.5px] text-emerald-200">
              {teamMessage}
            </p>
          )}

          <PrimaryCta
            className="mt-2"
            onClick={() => { void submitTeamWaitlist(); }}
            disabled={teamStatus === 'submitting' || teamStatus === 'done'}
            label={teamStatus === 'done' ? "You're on the list" : teamStatus === 'submitting' ? 'Joining…' : 'Join the team waitlist'}
          />

          <p className="mt-1.5 flex items-center justify-center gap-1 text-[9.5px] text-slate-500">
            <ShieldCheck className="h-3 w-3 text-violet-400/70" aria-hidden="true" />
            No card required · we'll only email you when Team launches
          </p>
        </footer>
        )}

      </div>
    </div>
  );
};

export default UpgradeModal;
