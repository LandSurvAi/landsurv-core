import React, { useState } from 'react';

/**
 * Restore a paid plan after a storage wipe.
 *
 * The code is emailed to the checkout address, so possession of the mailbox is
 * the proof. On success the browser adopts the ledger's original user id; the
 * server never rewrites the subscription.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface PlanRecoveryPanelProps {
  initialEmail?: string;
  /** Called after the browser id is adopted. Defaults to a full reload. */
  onRecovered?: (userId: string) => void;
  onCancel?: () => void;
}

export const PlanRecoveryPanel: React.FC<PlanRecoveryPanelProps> = ({
  initialEmail = '',
  onRecovered,
  onCancel,
}) => {
  const [step, setStep] = useState<'email' | 'code' | 'done'>('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'verifying' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const normalizedEmail = email.trim().toLowerCase();

  const requestCode = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setStatus('error');
      setMessage('Enter the email address you used at checkout.');
      return;
    }
    try {
      setStatus('sending');
      setMessage(null);
      setNotice(null);
      const response = await fetch('/api/billing/recovery/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          typeof data?.error === 'string'
            ? data.error
            : 'We could not send the recovery email. Please try again.'
        );
      }
      setStep('code');
      setStatus('idle');
      setNotice(
        typeof data?.message === 'string'
          ? data.message
          : 'If that email has a paid plan, a 6-digit code is on its way.'
      );
    } catch (error) {
      setStatus('error');
      setMessage(error instanceof Error ? error.message : 'Unable to send a recovery code');
    }
  };

  const verifyCode = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setStatus('error');
      setMessage('Enter the 6-digit code from the email.');
      return;
    }
    try {
      setStatus('verifying');
      setMessage(null);
      const response = await fetch('/api/billing/recovery/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail, code: code.trim() }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.recovered !== true || typeof data?.userId !== 'string') {
        throw new Error(
          typeof data?.error === 'string'
            ? data.error
            : 'That code is invalid or has expired. Request a new one.'
        );
      }

      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('landsurv_user_id', data.userId);
        localStorage.setItem('landsurv_last_purchased_email', normalizedEmail);
      }
      setStep('done');
      setStatus('idle');
      if (onRecovered) {
        onRecovered(data.userId);
      } else if (typeof window !== 'undefined') {
        window.location.reload();
      }
    } catch (error) {
      setStatus('error');
      setMessage(error instanceof Error ? error.message : 'Unable to verify that code');
    }
  };

  return (
    <div className="rounded-lg border border-cyan-400/30 bg-cyan-500/[0.06] p-3.5">
      <h3 className="text-[13px] font-bold text-white">Restore your paid plan</h3>
      <p className="mt-1 text-[10.5px] leading-relaxed text-slate-300">
        If the browser lost its plan, we'll email a one-time code to the address you used at
        checkout.
      </p>

      {step === 'email' && (
        <form onSubmit={requestCode} className="mt-3 space-y-2">
          <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            Checkout email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-2 text-[12px] font-normal normal-case tracking-normal text-white outline-none focus:border-cyan-400"
              placeholder="you@example.com"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={status === 'sending'}
              className="rounded-md border border-cyan-400/60 bg-cyan-400/10 px-3 py-1.5 text-[10.5px] font-semibold text-cyan-100 transition-colors hover:border-cyan-300 hover:bg-cyan-400/20 disabled:opacity-50"
            >
              {status === 'sending' ? 'Sending code…' : 'Email me a code'}
            </button>
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="text-[9.5px] text-slate-400 underline decoration-slate-600 underline-offset-2 hover:text-cyan-200"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}

      {step === 'code' && (
        <form onSubmit={verifyCode} className="mt-3 space-y-2">
          {notice && (
            <p role="status" className="text-[10px] leading-relaxed text-cyan-100/80">
              {notice}
            </p>
          )}
          <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            6-digit code
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              className="mt-1 w-32 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-[16px] tracking-[0.3em] text-white outline-none focus:border-cyan-400"
              placeholder="000000"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={status === 'verifying'}
              className="rounded-md border border-cyan-400/60 bg-cyan-400/10 px-3 py-1.5 text-[10.5px] font-semibold text-cyan-100 transition-colors hover:border-cyan-300 hover:bg-cyan-400/20 disabled:opacity-50"
            >
              {status === 'verifying' ? 'Restoring…' : 'Restore my plan'}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep('email');
                setCode('');
                setNotice(null);
                setMessage(null);
                setStatus('idle');
              }}
              className="text-[9.5px] text-slate-400 underline decoration-slate-600 underline-offset-2 hover:text-cyan-200"
            >
              Use a different email
            </button>
          </div>
        </form>
      )}

      {step === 'done' && (
        <p role="status" className="mt-3 rounded-md border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-2 text-[11px] text-emerald-200">
          Plan restored. Reloading this browser…
        </p>
      )}

      {status === 'error' && message && (
        <p role="alert" className="mt-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[10.5px] text-rose-200">
          {message}
        </p>
      )}
    </div>
  );
};

export default PlanRecoveryPanel;
