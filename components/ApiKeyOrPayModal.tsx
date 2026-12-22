// ApiKeyOrPayModal.tsx
// Blocking key-entry dialog. The body is the literal A2UI `key-entry` surface,
// so the dialog and the in-chat surface share one component and one design.
// The shell borrows the Welcome screen / Plans picker chrome: cyan-rimmed navy
// panel, slash header, colored-edge chips and black-hole actions.
// Payments and plan upgrades remain separated into UpgradeModal.

import React from 'react';
import { A2UIHostContext, A2UISurface, type A2UIKeyEntryStatus } from './A2UISurface.tsx';
import type { KeyDetailSnapshot } from '../services/keySources.ts';
import type { ByokProvider } from '../services/providerKeys.ts';
import {
  AgentType,
  type A2UIKeySourceId,
  type A2UIPayload,
} from '../types.ts';

export type CurrentKeyDetails = KeyDetailSnapshot;

export interface CheckoutSelection {
  creditPackage?: '1K' | '5K' | '10K';
  servicePlan?: '1M' | '3M' | '6M' | '1Y';
  customerEmail?: string;
}

interface ApiKeyOrPayModalProps {
  isOpen: boolean;
  onSubmitApiKey: (apiKey: string) => boolean | Promise<boolean>;
  onSubmitServiceKey?: (
    serviceKey: string,
  ) => boolean | 'claim_required' | Promise<boolean | 'claim_required'>;
  onProceedWithPayment?: (creditPackage: '1K' | '5K' | '10K') => void;
  onProceedWithServicePayment?: (servicePlan: '1M' | '3M' | '6M' | '1Y') => void;
  onProceedWithCheckout?: (selection: CheckoutSelection) => void | Promise<void>;
  onOpenUpgrade?: () => void;
  onClose?: () => void;
  onGoHome?: () => void;
  onDismiss?: () => void;
  computeCredits?: number;
  hasGoogleApiKey?: boolean;
  hasLandSurvKey?: boolean;
  hasServiceAccess?: boolean;
  serviceAccessExpiresAt?: string | null;
  isPremium?: boolean; // Show premium feature message
  trigger?: 'apikey' | 'rinex' | 'lsvz'; // Which feature triggered the modal
  isFreeTierLocked?: boolean;
  remainingTime?: number;
  timeUntilAvailable?: number;
  currentKeyDetails?: CurrentKeyDetails | null;
  customerEmail?: string | null;
  initialTab?: 'apikey' | 'service' | 'payment';
  /** Which providers already have a BYOK key, for the shared surface status chips. */
  connectedProviders?: Partial<Record<ByokProvider, boolean>>;
}

const STATUS_TONES = {
  emerald: {
    dot: 'bg-emerald-400',
    title: 'text-emerald-100',
    panel: 'border-emerald-500/30 bg-emerald-500/[0.08]',
    body: 'text-emerald-100/75',
  },
  amber: {
    dot: 'bg-amber-400',
    title: 'text-amber-100',
    panel: 'border-amber-500/30 bg-amber-500/[0.08]',
    body: 'text-amber-100/75',
  },
  cyan: {
    dot: 'bg-cyan-400',
    title: 'text-cyan-100',
    panel: 'border-cyan-500/30 bg-cyan-500/[0.08]',
    body: 'text-cyan-100/75',
  },
} as const;

type StatusTone = keyof typeof STATUS_TONES;

const ApiKeyOrPayModal: React.FC<ApiKeyOrPayModalProps> = ({
  isOpen,
  onSubmitApiKey,
  onSubmitServiceKey,
  onOpenUpgrade,
  onClose,
  onGoHome,
  onDismiss,
  computeCredits = 0,
  hasGoogleApiKey = false,
  hasLandSurvKey = false,
  hasServiceAccess = false,
  serviceAccessExpiresAt = null,
  isPremium = false,
  trigger = 'apikey',
  isFreeTierLocked = false,
  timeUntilAvailable = 0,
  currentKeyDetails = null,
  initialTab = 'apikey',
  connectedProviders,
}) => {
  if (!isOpen) return null;

  const handleClose = () => {
    if (onClose) onClose();
  };

  const hasActiveKey = Boolean(
    hasGoogleApiKey ||
      hasLandSurvKey ||
      hasServiceAccess ||
      (currentKeyDetails && currentKeyDetails.status === 'active'),
  );

  const getAgentName = (): string => {
    switch (trigger) {
      case 'rinex':
        return 'RINEX Post-Processor';
      case 'lsvz':
        return 'LSVZ Premium';
      default:
        return 'Premium Feature';
    }
  };

  const formatCountdown = (seconds: number): string => {
    const safeSeconds = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const secs = safeSeconds % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const tone: StatusTone =
    isFreeTierLocked || isPremium ? 'amber' : hasActiveKey || computeCredits > 0 ? 'emerald' : 'cyan';
  const toneStyles = STATUS_TONES[tone];

  // The key-entry panel below already reports a connected key, so the strip
  // only earns its space when it adds a state the panel cannot show.
  const showStatusStrip = !hasActiveKey || isFreeTierLocked || isPremium;

  let statusTitle = 'Connect a key to run AI';
  let statusBody: React.ReactNode =
    'Connect your LandSurv Enabling Key or AI provider key to run features. Free CAD is always free — keys only cover AI inference compute.';

  if (isFreeTierLocked) {
    statusTitle = 'Free Access Paused';
    statusBody = (
      <>
        Continuous Service Access disables the 4h on / 4h off schedule. Available again in{' '}
        <span className="font-mono font-bold text-amber-200">
          {formatCountdown(timeUntilAvailable)}
        </span>
        .
      </>
    );
  } else if (hasActiveKey) {
    statusTitle = 'Active Key Connected';
    statusBody = 'Inference is active and running with your connected key.';
  } else if (isPremium) {
    statusTitle = 'Premium Feature Access Required';
    statusBody = `${getAgentName()} needs an inference source. Enter your LandSurv Enabling Key or bring your own AI key.`;
  } else if (computeCredits > 0) {
    // Legacy hosted balances still grant access, but plans are the only thing
    // we sell now, so this surface never advertises a credit balance.
    statusTitle = 'Hosted inference active';
    statusBody = 'Hosted inference is active on this account. Manage your plan from Settings → Plan & Billing.';
  }

  const focus: A2UIKeySourceId | undefined =
    initialTab === 'service' ? 'landsurv' : undefined;

  const keyEntryPayload: A2UIPayload = {
    kind: 'key-entry',
    agent: AgentType.LSVZ_AGENT,
    widgetType: 'key-entry',
    status: 'expanded',
    keyEntry: { focus },
  };

  const keyEntryStatus: A2UIKeyEntryStatus = {
    hasLandSurvKey,
    hasGoogleApiKey,
    hasServiceAccess,
    serviceAccessExpiresAt,
    computeCredits,
    connectedProviders,
    currentKeyDetails,
  };

  const hostValue = {
    keyEntryStatus,
    onSubmitApiKey,
    onSubmitServiceKey,
    onOpenKeyUpgrade: onOpenUpgrade,
  };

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
      <section
        role="dialog"
        aria-modal="true"
        aria-label="API and enabling keys"
        data-testid="api-key-a2ui-dialog"
        className="my-auto flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-cyan-400/45 bg-[#070d18] text-slate-200 shadow-[0_0_60px_-14px_rgba(34,211,238,0.5),0_24px_70px_rgba(0,0,0,0.7)]"
      >
        {/* Header — welcome/plans chrome with the slash lockup */}
        <header
          data-testid="key-dialog-brand"
          className="relative flex shrink-0 items-center justify-between gap-3 border-b border-cyan-400/20 bg-[#050b13] px-4 py-3 sm:px-5"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/favicon-192.png"
              alt="LandSurv.ai logo"
              className="h-6 w-6 shrink-0 rounded border border-cyan-400/25 object-cover"
            />
            <p className="whitespace-nowrap text-base font-extrabold tracking-tighter text-white sm:text-xl">
              Land<span className="text-cyan-400">Surv</span><span className="text-emerald-400">.ai</span>
              <sup className="ml-0.5 align-super text-[0.5em] font-medium tracking-normal text-slate-500">™</sup>
            </p>
            <span className="hidden text-slate-700 sm:inline" aria-hidden="true">/</span>
            <h2 className="hidden text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400 sm:inline">
              API &amp; Enabling Keys
            </h2>

          </div>
          <div className="flex shrink-0 items-center gap-2">
            {onOpenUpgrade && (
              <button
                type="button"
                onClick={onOpenUpgrade}
                aria-label="Upgrade Plans →"
                className="black-hole-btn black-hole-btn--static black-hole-btn--emerald inline-flex h-7 items-center gap-1 rounded-md px-2 text-[9.5px] font-bold uppercase tracking-[0.08em] text-white sm:px-2.5"
              >
                <span className="hidden sm:inline">Upgrade Plans</span>
                <span className="sm:hidden">Upgrade</span>
                <span aria-hidden="true">→</span>
              </button>
            )}
            {onClose && (
              <button
                type="button"
                aria-label="Close"
                onClick={handleClose}
                className="black-hole-btn black-hole-btn--neutral inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[12px] font-semibold text-slate-300"
              >
                ✕
              </button>
            )}
          </div>
        </header>

        {/* Live credential status — suppressed when the panel below already
            reports the same connected key. */}
        {showStatusStrip && (
          <div
            data-testid="key-dialog-status"
            className={`shrink-0 border-b px-4 py-2.5 sm:px-5 ${toneStyles.panel}`}
          >
            <div className="flex items-start gap-2.5">
              <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${toneStyles.dot}`} />
              <div className="min-w-0">
                <p className={`text-[10.5px] font-bold uppercase tracking-[0.08em] ${toneStyles.title}`}>
                  {statusTitle}
                </p>
                <p className={`mt-0.5 text-[10px] leading-snug ${toneStyles.body}`}>{statusBody}</p>
              </div>
            </div>
          </div>
        )}

        {/* The dialog body is the canonical A2UI key-entry surface. Its own
            vault bar is suppressed here because this header already covers it. */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <A2UIHostContext.Provider value={hostValue}>
            <A2UISurface payload={keyEntryPayload} presentation="floating" keyEntryChrome={false} />
          </A2UIHostContext.Provider>
        </div>

        {(onGoHome || onDismiss) && (
          <div className="flex shrink-0 flex-col gap-1.5 border-t border-cyan-400/20 bg-[#050b13] p-2.5">
            {isPremium && onGoHome && (
              <button
                type="button"
                onClick={onGoHome}
                className="black-hole-btn black-hole-btn--neutral w-full rounded-md px-3 py-2 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-300"
              >
                ← Return to Agent Selection
              </button>
            )}
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                className="black-hole-btn black-hole-btn--red w-full rounded-md px-3 py-2 text-[10px] font-bold uppercase tracking-[0.1em] text-rose-100"
              >
                {isFreeTierLocked ? 'Browse Workspace and Open Files' : 'Browse Interface Without a Key'}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

export default ApiKeyOrPayModal;
