import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ScoutWordmark } from './ScoutWordmark.tsx';
import {
  findScoutCredentialPortal,
  type ScoutCredentialPortal,
} from '../constants/scoutCredentialPortals.ts';
import {
  DEFAULT_SCOUT_CREDENTIAL_FIELDS,
  forgetScoutUsername,
  markScoutPortalAuthenticated,
  readRememberedScoutUsername,
  rememberScoutUsername,
  scoutCredentialFollowUp,
  signInToScoutPortal,
} from '../services/scoutCredentials.ts';
import { scoutActivityStore } from '../services/scoutActivityStore.ts';
import type { ScoutCredentialField } from '../types.ts';
import { getClawSessionId } from '../utils/clawClient.ts';

interface CredentialFieldMeta {
  label: string;
  type: 'text' | 'email' | 'password';
  autoComplete: string;
  testId: string;
  placeholder?: string;
}

function credentialFieldMeta(
  field: ScoutCredentialField,
  portal: ScoutCredentialPortal | null,
): CredentialFieldMeta {
  switch (field) {
    case 'email':
      return { label: 'Email', type: 'email', autoComplete: 'email', testId: 'scout-credential-email' };
    case 'password':
      return {
        label: 'Password',
        type: 'password',
        autoComplete: 'current-password',
        testId: 'scout-credential-password',
      };
    case 'code':
      return {
        label: 'Verification code',
        type: 'text',
        autoComplete: 'one-time-code',
        testId: 'scout-credential-code',
        placeholder: 'Code from the email',
      };
    default:
      return {
        label: portal?.identityLabel ?? 'Username',
        type: 'text',
        autoComplete: 'username',
        testId: 'scout-credential-username',
      };
  }
}

/**
 * Scout's sign-in request, rendered in Quick Thought. One card at a time, one
 * portal at a time, asking for exactly the inputs the portal's current screen
 * needs — username/email and password, or the verification code it emailed.
 * The values live in component state only; the password is cleared after every
 * attempt and never persisted.
 */
export const ScoutCredentialQuickThought: React.FC<{
  /** Continuation hand-off once the user is signed in (usually the agent send box). */
  onContinue?: (query: string) => void;
}> = ({ onContinue }) => {
  const request = React.useSyncExternalStore(
    scoutActivityStore.subscribe,
    scoutActivityStore.getCredentialRequest,
    scoutActivityStore.getCredentialRequest,
  );
  const [values, setValues] = useState<Record<string, string>>({});
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestId = request?.id ?? null;
  const requestStatus = request?.status ?? null;
  const portalId = request?.portalId ?? null;

  useEffect(() => {
    if (!requestId || !portalId) return;
    setValues({ username: readRememberedScoutUsername(portalId) });
    setError(null);
    setBusy(false);
    // Reset only when a different request replaces this one; status and field
    // changes during a submit are handled by the submit handler.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId, portalId]);

  if (!request || requestStatus === 'dismissed') return null;

  const portal = findScoutCredentialPortal(request.portalId);
  const authenticated = request.status === 'authenticated';
  const requestedFields = request.fields?.length
    ? request.fields
    : portal?.fields?.length
      ? portal.fields
      : DEFAULT_SCOUT_CREDENTIAL_FIELDS;
  // A verification step asks for the emailed code only: the password was
  // already accepted and Scout's browser is still on that screen.
  const codeOnly = requestedFields.includes('code');
  const fields: ScoutCredentialField[] = codeOnly ? ['code'] : requestedFields;
  const stageLabel = authenticated
    ? 'signed in'
    : request.status === 'failed'
      ? 'sign-in failed'
      : codeOnly
        ? 'verification code'
        : request.status === 'authenticating'
          ? 'signing in'
          : 'sign-in needed';

  const setValue = (field: string, value: string) => {
    setValues(previous => ({ ...previous, [field]: value }));
  };

  const dismiss = () => {
    scoutActivityStore.dismissCredentialRequest(request.id);
    scoutActivityStore.narrate(
      request.runId ?? request.id,
      `${request.label} sign-in skipped. Scout will stay on public sources.`,
      'info',
    );
  };

  const startOver = () => {
    scoutActivityStore.setCredentialRequestPrompt(request.id, {
      fields: portal?.fields?.length ? portal.fields : DEFAULT_SCOUT_CREDENTIAL_FIELDS,
      notice: '',
    });
    scoutActivityStore.setCredentialRequestStatus(request.id, 'pending');
    setValues(previous => ({ ...previous, password: '', code: '' }));
    setError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!portal || busy) return;
    const identity = (values.username ?? '').trim() || (values.email ?? '').trim();
    const password = values.password ?? '';
    const code = (values.code ?? '').trim();

    if (codeOnly) {
      if (!code) {
        setError('Enter the code from the email.');
        return;
      }
    } else if (!identity || !password) {
      setError('Enter both your username and password.');
      return;
    }

    setError(null);
    setBusy(true);
    scoutActivityStore.setCredentialRequestStatus(request.id, 'authenticating');

    const result = await signInToScoutPortal({
      portal,
      username: codeOnly ? undefined : identity,
      password: codeOnly ? undefined : password,
      code: codeOnly ? code : undefined,
      session: getClawSessionId(),
    });

    setValues(previous => ({ ...previous, password: '', code: '' }));
    setBusy(false);

    if (result.loggedIn) {
      if (!codeOnly && identity) {
        if (remember) rememberScoutUsername(portal.id, identity);
        else forgetScoutUsername(portal.id);
      }
      markScoutPortalAuthenticated(portal.id);
      scoutActivityStore.setCredentialRequestStatus(
        request.id,
        'authenticated',
        result.message || 'Signed in.',
      );
      scoutActivityStore.narrate(
        request.runId ?? request.id,
        `Signed in to ${portal.label}. Scout can search its records now.`,
        'success',
      );
      return;
    }

    const followUp = scoutCredentialFollowUp(result);
    if (followUp) {
      scoutActivityStore.setCredentialRequestPrompt(request.id, followUp);
      scoutActivityStore.setCredentialRequestStatus(request.id, 'pending');
      scoutActivityStore.narrate(
        request.runId ?? request.id,
        `${portal.label} needs a verification code. Check the email on the account, then enter the code in Quick Thought.`,
        'warn',
      );
      return;
    }

    const message = result.message || 'The portal did not accept that sign-in.';
    scoutActivityStore.setCredentialRequestStatus(request.id, 'failed', message);
    setError(message);
  };

  const continueWithScout = () => {
    const prompt = request.continuePrompt || portal?.continuePrompt;
    scoutActivityStore.dismissCredentialRequest(request.id);
    if (prompt && onContinue) onContinue(prompt);
  };

  return (
    <div
      data-testid="scout-credential-quick-thought"
      data-status={request.status}
      className="mb-2 overflow-hidden rounded-lg border border-amber-300/35 bg-[#0b1016]/95"
    >
      <div className="flex items-center justify-between gap-2 px-2.5 pt-2">
        <div className="flex min-w-0 items-center gap-2">
          <ScoutWordmark size="xs" />
          <KeyRound className="h-2.5 w-2.5 shrink-0 text-amber-200" />
          <span className="truncate font-mono text-[8.5px] uppercase tracking-[0.16em] text-amber-200/80">
            {stageLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss sign-in request"
          className="rounded border border-white/10 p-0.5 text-slate-400 transition-colors hover:border-white/25 hover:text-white"
        >
          <X className="h-2.5 w-2.5" />
        </button>
      </div>

      <div className="px-2.5 pt-1">
        <div className="text-[11.5px] font-semibold leading-snug text-white/90">{request.label}</div>
        <div className="mt-0.5 text-[10.5px] leading-snug text-white/60">
          {authenticated
            ? `Scout's browser session can now search ${portal?.unlocks ?? 'these records'}.`
            : request.reason}
        </div>
      </div>

      {authenticated ? (
        <div className="px-2.5 pb-2 pt-2">
          <div className="flex items-start gap-1.5 rounded border border-emerald-300/25 bg-emerald-300/[0.07] px-2 py-1.5">
            <CheckCircle2 className="mt-px h-3 w-3 shrink-0 text-emerald-300" />
            <span className="text-[10.5px] leading-snug text-emerald-100/90">
              {request.message || 'Signed in.'} Nothing was saved to this device except your username.
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={continueWithScout}
              className="inline-flex items-center gap-1 rounded border border-cyan-300/35 bg-cyan-300/10 px-2 py-1 text-[10px] font-semibold text-cyan-100 transition-colors hover:bg-cyan-300/20"
            >
              {onContinue && request.continuePrompt ? 'Continue with Scout' : 'Done'}
            </button>
            <a
              href={request.loginUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-[10px] text-white/70 transition-colors hover:border-white/25 hover:text-white"
            >
              <ExternalLink className="h-2.5 w-2.5" />
              Open portal
            </a>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-1.5 px-2.5 pb-2 pt-2">
          {request.notice && (
            <div
              data-testid="scout-credential-notice"
              className="flex items-start gap-1.5 rounded border border-amber-300/25 bg-amber-300/[0.06] px-2 py-1.5"
            >
              <Mail className="mt-px h-3 w-3 shrink-0 text-amber-200" />
              <span className="text-[10px] leading-snug text-amber-100/90">{request.notice}</span>
            </div>
          )}

          {fields.map(field => {
            const meta = credentialFieldMeta(field, portal);
            return (
              <label key={field} className="block">
                <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-slate-500">
                  {meta.label}
                </span>
                <input
                  data-testid={meta.testId}
                  type={meta.type}
                  value={values[field] ?? ''}
                  placeholder={meta.placeholder}
                  onChange={event => setValue(field, event.target.value)}
                  autoComplete={meta.autoComplete}
                  spellCheck={false}
                  className="mt-0.5 w-full rounded border border-white/10 bg-black/40 px-2 py-1 text-[11.5px] text-white/90 outline-none focus:border-amber-300/50"
                />
              </label>
            );
          })}

          {error && (
            <div
              data-testid="scout-credential-error"
              className="flex items-start gap-1 text-[10px] leading-snug text-rose-200"
            >
              <AlertTriangle className="mt-px h-2.5 w-2.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!codeOnly && (
            <label className="flex items-center gap-1.5 text-[10px] text-white/60">
              <input
                type="checkbox"
                checked={remember}
                onChange={event => setRemember(event.target.checked)}
                className="h-2.5 w-2.5 accent-amber-300"
              />
              Remember my username on this device
            </label>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="submit"
              disabled={busy}
              data-testid="scout-credential-submit"
              className="inline-flex items-center gap-1 rounded border border-amber-300/40 bg-amber-300/10 px-2 py-1 text-[10px] font-semibold text-amber-100 transition-colors hover:bg-amber-300/20 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <KeyRound className="h-3 w-3" />}
              {busy ? (codeOnly ? 'Checking code…' : 'Signing in…') : codeOnly ? 'Submit code' : 'Sign Scout in'}
            </button>
            <a
              href={request.loginUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-[10px] text-white/70 transition-colors hover:border-white/25 hover:text-white"
            >
              <ExternalLink className="h-2.5 w-2.5" />
              Open portal
            </a>
            {codeOnly && (
              <button
                type="button"
                onClick={startOver}
                data-testid="scout-credential-start-over"
                className="rounded px-1 py-1 text-[10px] text-slate-400 underline-offset-2 transition-colors hover:text-white hover:underline"
              >
                Use username &amp; password
              </button>
            )}
          </div>

          <div className="flex items-start gap-1 text-[9.5px] leading-snug text-slate-500">
            <ShieldCheck className="mt-px h-2.5 w-2.5 shrink-0 text-cyan-300/70" />
            <span>
              Goes straight to Scout&apos;s server-side browser session — not to the model, chat, or logs.
              Passwords and codes are never saved.
            </span>
          </div>
          {portal?.note && <div className="text-[9.5px] leading-snug text-slate-500">{portal.note}</div>}
          {portal?.accountUrl && (
            <a
              href={portal.accountUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[9.5px] text-cyan-200/80 hover:text-cyan-100"
            >
              <ExternalLink className="h-2.5 w-2.5" />
              Need an account? Create one on the portal
            </a>
          )}
        </form>
      )}
    </div>
  );
};

export default ScoutCredentialQuickThought;
