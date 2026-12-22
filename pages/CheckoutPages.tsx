import React, { useEffect, useRef, useState } from 'react';
import { trackEvent } from '../utils/analytics.ts';
import './CheckoutPages.css';

interface CheckoutSuccessPageProps {
  onClose?: () => void;
}

const CheckoutBrand: React.FC = () => (
  <header className="checkout-brand" aria-label="LandSurv.ai">
    <div className="checkout-wordmark">
      Land<span className="brand-surv">Surv</span><span className="brand-ai">.ai</span><sup>™</sup>
    </div>
    <p>AI-powered land surveying &amp; civil engineering</p>
  </header>
);

const SERVICE_LABELS: Record<string, string> = {
  '1M': '1 month of service access',
  '3M': '3 months of service access',
  '6M': '6 months of service access',
  '1Y': '1 year of service access',
};

const COMPUTE_LABELS: Record<string, string> = {
  '1K': '2,250 hosted compute units',
  '5K': '4,500 hosted compute units',
  '10K': '6,750 hosted compute units',
};

const PLAN_LABELS: Record<string, string> = {
  byok: 'Business CAD (BYOK)',
  solo_pro: 'Business CAD',
  team: 'Team',
};

export function getCheckoutSuccessContent(search: string) {
  const params = new URLSearchParams(search);
  const purchaseType = params.get('type');
  const service = SERVICE_LABELS[params.get('service') || ''] || 'Service access';
  const compute = COMPUTE_LABELS[params.get('credits') || ''] || 'Hosted compute credits';

  if (purchaseType === 'extension') {
    return {
      message: 'Payment received. Your extra month is now credit on your plan.',
      purchases: ['One prepaid month'],
      nextSteps: [
        'The credit applies automatically to your next invoice',
        'Your plan keeps renewing normally, so access does not lapse',
        'Review invoices or manage billing in Settings',
      ],
    };
  }

  if (purchaseType === 'subscription') {
    const plan = PLAN_LABELS[params.get('plan') || ''] || 'Your plan';
    return {
      message: `${plan} is active. A receipt has been sent to the address used at checkout.`,
      purchases: [`${plan} · monthly subscription`],
      nextSteps: [
        'Open the workspace — your plan unlocks automatically',
        'Manage billing, invoices, or cancellation in Settings',
        'Cancel anytime; access continues until the end of the billing period',
      ],
    };
  }

  if (purchaseType === 'bundle') {
    return {
      message: 'Thank you! Your service access and hosted compute are being added to your account.',
      purchases: [service, compute],
      nextSteps: [
        'Check your email for your Enabling Key and purchase summary',
        'Enter your Enabling Key in the Service Access tab',
        'Your hosted compute balance will update automatically',
      ],
    };
  }

  if (purchaseType === 'service') {
    return {
      message: 'Thank you! Your service access is being activated.',
      purchases: [service],
      nextSteps: [
        'Check your email for your Enabling Key and purchase summary',
        'Enter your Enabling Key in the Service Access tab',
        'Use your own Google key or add hosted compute whenever you need it',
      ],
    };
  }

  return {
    message: 'Thank you! Your hosted compute is being added to your account.',
    purchases: [compute],
    nextSteps: [
      'Your hosted compute balance will update automatically',
      'Open the usage dashboard to view your updated balance',
      'You can add service access separately at any time',
    ],
  };
}

type CheckoutStatus = 'paid' | 'processing' | 'fulfilled' | 'failed';

export function getCheckoutStatusPresentation(status: CheckoutStatus) {
  if (status === 'fulfilled') {
    return {
      title: 'Purchase Confirmed',
      message: 'Payment and account fulfillment are complete.',
      icon: '✓',
    };
  }
  if (status === 'failed') {
    return {
      title: 'Fulfillment Needs Review',
      message: 'Your payment status needs manual review. No additional purchase is needed right now.',
      icon: '!',
    };
  }
  return {
    title: status === 'paid' ? 'Payment Received' : 'Finalizing Purchase',
    message: 'Stripe is confirming payment and LandSurv is applying your purchase.',
    icon: '…',
  };
}

export const CheckoutSuccessPage: React.FC<CheckoutSuccessPageProps> = ({ onClose }) => {
  const content = getCheckoutSuccessContent(window.location.search);
  const sessionId = new URLSearchParams(window.location.search).get('session_id');
  const [status, setStatus] = useState<CheckoutStatus>('processing');
  const [statusUnavailable, setStatusUnavailable] = useState(!sessionId);
  const [subscription, setSubscription] = useState<{
    planId: string | null;
    currentPeriodEnd: string | null;
  }>({ planId: null, currentPeriodEnd: null });
  const [purchaseTotals, setPurchaseTotals] = useState<{ amountTotal: number | null; currency: string | null }>({
    amountTotal: null,
    currency: null,
  });
  const [serverAnalytics, setServerAnalytics] = useState(false);
  const purchaseTrackedRef = useRef(false);
  const returnedTrackedRef = useRef(false);
  const returnToApp = () => onClose ? onClose() : (window.location.href = '/');

  // One checkout_returned per landing on the success page, so the funnel can
  // distinguish "Stripe sent the visitor back" from "payment was fulfilled".
  useEffect(() => {
    if (returnedTrackedRef.current) return;
    returnedTrackedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    trackEvent('checkout_returned', {
      checkout_type: params.get('type') || 'credits',
      has_session_id: Boolean(params.get('session_id')),
      ...(params.get('service') ? { service_plan: params.get('service') } : {}),
      ...(params.get('credits') ? { credit_package: params.get('credits') } : {}),
    });
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;

    const poll = async () => {
      try {
        const response = await fetch(`/api/billing/checkout-status?session_id=${encodeURIComponent(sessionId)}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = await response.json() as {
          status?: CheckoutStatus;
          amountTotal?: number | null;
          currency?: string | null;
          serverAnalytics?: boolean;
          planId?: string | null;
          currentPeriodEnd?: string | null;
        };
        if (cancelled) return;
        setSubscription({
          planId: typeof result.planId === 'string' ? result.planId : null,
          currentPeriodEnd: typeof result.currentPeriodEnd === 'string' ? result.currentPeriodEnd : null,
        });
        setPurchaseTotals({
          amountTotal: typeof result.amountTotal === 'number' ? result.amountTotal : null,
          currency: typeof result.currency === 'string' ? result.currency : null,
        });
        setServerAnalytics(result.serverAnalytics === true);
        if (result.status === 'fulfilled' || result.status === 'failed') {
          setStatus(result.status);
          setStatusUnavailable(false);
          return;
        }
        setStatus(result.status === 'paid' ? 'paid' : 'processing');
        setStatusUnavailable(false);
      } catch {
        if (!cancelled) setStatusUnavailable(true);
      }

      attempt += 1;
      if (!cancelled && attempt < 10) timeoutId = setTimeout(poll, 2000);
    };

    void poll();
    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [sessionId]);

  // Report a completed purchase exactly once per checkout session. The server
  // supplies the real amount/currency from Stripe, so GA4 revenue matches the
  // webhook ledger instead of guessing from the redirect URL.
  useEffect(() => {
    if (status !== 'fulfilled' || purchaseTrackedRef.current || !sessionId) return;
    if (serverAnalytics) {
      // The Stripe webhook already sent the GA4 purchase via the Measurement
      // Protocol; a client event here would double-count revenue.
      purchaseTrackedRef.current = true;
      return;
    }
    const guardKey = `landsurv_purchase_tracked:${sessionId}`;
    try {
      if (sessionStorage.getItem(guardKey)) return;
    } catch { /* storage blocked — fall through and track */ }
    purchaseTrackedRef.current = true;
    try { sessionStorage.setItem(guardKey, '1'); } catch { /* best effort */ }

    const params = new URLSearchParams(window.location.search);
    const purchaseType = params.get('type') || 'credits';
    const service = params.get('service');
    const credits = params.get('credits');
    const items: Array<Record<string, unknown>> = [];
    if (purchaseType === 'subscription') {
      const planId = subscription.planId || params.get('plan') || 'plan';
      items.push({
        item_id: `plan_${planId}_monthly`,
        item_name: PLAN_LABELS[planId] ? `${PLAN_LABELS[planId]} plan` : 'Plan',
        item_category: 'plan',
        quantity: 1,
      });
    }
    if (service) {
      items.push({
        item_id: `service_${service}`,
        item_name: SERVICE_LABELS[service] ?? 'Service access',
        quantity: 1,
      });
    }
    if (credits) {
      items.push({
        item_id: `compute_${credits}`,
        item_name: COMPUTE_LABELS[credits] ?? 'Hosted compute credits',
        quantity: 1,
      });
    }

    trackEvent('purchase', {
      transaction_id: sessionId,
      currency: purchaseTotals.currency ?? 'USD',
      ...(purchaseTotals.amountTotal !== null ? { value: purchaseTotals.amountTotal } : {}),
      checkout_type: purchaseType,
      items,
    });
  }, [status, sessionId, purchaseTotals, serverAnalytics, subscription.planId]);

  const presentation = getCheckoutStatusPresentation(status);
  const isSubscriptionCheckout = new URLSearchParams(window.location.search).get('type') === 'subscription';
  const confirmedPlanName = subscription.planId ? (PLAN_LABELS[subscription.planId] || 'Your plan') : 'Your plan';
  const confirmedRenewal = subscription.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  return (
    <div className="checkout-page success">
      <div className="checkout-container">
        <CheckoutBrand />
        <div className="success-icon">{presentation.icon}</div>
        <h1>{presentation.title}</h1>
        <p className="success-message">
          {status === 'fulfilled'
            ? isSubscriptionCheckout
              ? `Subscription active — ${confirmedPlanName}.${confirmedRenewal ? ` Renews ${confirmedRenewal}.` : ''}`
              : content.message
            : presentation.message}
        </p>

        <div className="details">
          <h3>Your Purchase</h3>
          <ul className="purchase-summary">
            {(status === 'fulfilled' && isSubscriptionCheckout
              ? [`${confirmedPlanName} · monthly subscription`, 'Terms of Service signature captured at checkout']
              : content.purchases
            ).map((purchase) => <li key={purchase}>{purchase}</li>)}
          </ul>
          <h3 className="next-steps-heading">What Happens Next</h3>
          <ul>
            {(status === 'fulfilled' && isSubscriptionCheckout
              ? [
                  'Open the workspace — your plan unlocks automatically',
                  'Manage billing, invoices, or cancellation in Settings',
                  'Cancel anytime; access continues until the end of the billing period',
                ]
              : content.nextSteps
            ).map((step) => <li key={step}>{step}</li>)}
          </ul>
        </div>

        <p className="checkout-note">
          {status === 'fulfilled'
            ? 'A detailed confirmation has also been sent to the address used at checkout.'
            : statusUnavailable
              ? `Status is temporarily unavailable. Keep this support reference: ${sessionId || 'missing-session-reference'}`
              : `This page updates automatically. Support reference: ${sessionId}`}
        </p>
        <button className="btn-primary" onClick={returnToApp}>
          Return to LandSurv.ai
        </button>
      </div>
    </div>
  );
};

interface CheckoutCancelPageProps {
  onClose?: () => void;
}

export const CheckoutCancelPage: React.FC<CheckoutCancelPageProps> = ({ onClose }) => {
  const cancelledTrackedRef = useRef(false);

  useEffect(() => {
    if (cancelledTrackedRef.current) return;
    cancelledTrackedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    trackEvent('checkout_cancelled', {
      checkout_type: params.get('type') || 'credits',
    });
  }, []);

  return (
    <div className="checkout-page cancel">
      <div className="checkout-container">
        <CheckoutBrand />
        <div className="cancel-icon">↩</div>
        <h1>Payment Canceled</h1>
        <p className="cancel-message">
          Your payment was not processed. You can try again or contact support if you have any
          questions.
        </p>

        <div className="details">
          <h3>What Happened?</h3>
          <ul>
            <li>• Your payment was canceled</li>
            <li>• No charges were made to your account</li>
            <li>• You can try again anytime</li>
          </ul>
        </div>

        <div className="help-section">
          <h3>Need Help?</h3>
          <p>If you encountered any issues during checkout, please:</p>
          <ul>
            <li>Check your internet connection</li>
            <li>Verify your card information</li>
            <li>Try a different payment method</li>
            <li>Contact our support team</li>
          </ul>
        </div>

        <div className="buttons">
          <button className="btn-secondary" onClick={() => (window.location.href = '/')}>
            Back to App
          </button>
          <button className="btn-primary" onClick={() => (window.location.href = '/upgrade')}>
            Try Again
          </button>
        </div>
      </div>
    </div>
  );
};

export default { CheckoutSuccessPage, CheckoutCancelPage };
