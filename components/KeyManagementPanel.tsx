import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  detectKeyProvider,
  PROVIDER_LABELS,
  type ByokProvider,
} from '../services/providerKeys.ts';
import {
  BYOK_KEY_SOURCES,
  getByokKeySource,
  getKeySource,
  type KeyDetailSnapshot,
  type KeySourceId,
} from '../services/keySources.ts';

export type ServiceKeySubmitResult = boolean | 'claim_required';

export interface KeyManagementPanelProps {
  /** Modal content or the inline A2UI surface presentation. */
  variant?: 'modal' | 'surface';
  currentKeyDetails?: KeyDetailSnapshot | null;
  hasLandSurvKey?: boolean;
  hasGoogleApiKey?: boolean;
  hasServiceAccess?: boolean;
  serviceAccessExpiresAt?: string | null;
  computeCredits?: number;
  /** Pre-select a provider when the user named one in chat. */
  initialSource?: KeySourceId;
  /** Which BYOK providers currently have a stored key. */
  connectedProviders?: Partial<Record<ByokProvider, boolean>>;
  onSubmitApiKey: (apiKey: string) => boolean | Promise<boolean>;
  onSubmitServiceKey?: (
    serviceKey: string,
  ) => ServiceKeySubmitResult | Promise<ServiceKeySubmitResult>;
  /** Preferred for BYOK saves so keys land in the right provider slot. */
  onSubmitProviderKey?: (provider: ByokProvider, apiKey: string) => boolean | Promise<boolean>;
  onClearProviderKey?: (provider: ByokProvider) => void;
  onOpenUpgrade?: () => void;
  className?: string;
}

/**
 * Monochrome provider marks, adapted from Simple Icons (CC0). They are drawn
 * with currentColor so the same mark works on every card tone.
 */
const PROVIDER_MARK_PATHS: Record<ByokProvider, string> = {
  google:
    'M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81Z',
  openai:
    'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z',
  xai:
    'M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z',
  anthropic:
    'M17.3041 3.541h-3.6718l6.696 16.918H24Zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.5409Zm-.3712 10.2232 2.2914-5.9456 2.2914 5.9456Z',
};

const PROVIDER_PREFIX: Record<ByokProvider, string> = {
  google: 'AIza…',
  openai: 'sk-…',
  xai: 'xai-…',
  anthropic: 'sk-ant-…',
};

/** Brand tones so each provider mark reads as a logo, not a generic glyph. */
const PROVIDER_TONES: Record<ByokProvider, { icon: string; tile: string }> = {
  google: { icon: 'text-[#8ab4f8]', tile: 'border-[#4285f4]/40 bg-[#4285f4]/10' },
  openai: { icon: 'text-[#10a37f]', tile: 'border-[#10a37f]/40 bg-[#10a37f]/10' },
  xai: { icon: 'text-slate-100', tile: 'border-white/25 bg-white/10' },
  anthropic: { icon: 'text-[#d97757]', tile: 'border-[#d97757]/40 bg-[#d97757]/10' },
};

const ProviderMark: React.FC<{ provider: ByokProvider; className?: string }> = ({
  provider,
  className = 'h-4 w-4',
}) => (
  <svg
    aria-hidden="true"
    focusable="false"
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
  >
    <path d={PROVIDER_MARK_PATHS[provider]} />
  </svg>
);

const formatDisplayDate = (value?: string | null): string => {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const MetaLabel: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <span className={`font-mono text-[9px] font-bold uppercase tracking-[0.16em] ${className}`}>
    {children}
  </span>
);

const KeyChip: React.FC<{
  children: React.ReactNode;
  dot?: boolean;
  icon?: React.ReactNode;
  dim?: boolean;
  className?: string;
}> = ({ children, dot = false, icon, dim = false, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] ${
      dim
        ? 'border-slate-700 bg-slate-950/60 text-slate-500'
        : 'border-slate-700 bg-slate-950/60 text-slate-300'
    } ${className}`}
  >
    {dot && (
      <span
        className={`h-1.5 w-1.5 rounded-full ${dim ? 'border border-slate-600' : 'bg-emerald-400'}`}
      />
    )}
    {icon}
    {children}
  </span>
);

const StateBadge: React.FC<{
  children: React.ReactNode;
  tone?: 'emerald' | 'cyan' | 'amber' | 'slate';
}> = ({ children, tone = 'slate' }) => {
  const tones = {
    emerald: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300',
    cyan: 'border-cyan-400/40 bg-cyan-400/10 text-cyan-300',
    amber: 'border-amber-400/40 bg-amber-400/10 text-amber-300',
    slate: 'border-slate-700 bg-slate-950 text-slate-400',
  } as const;
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.1em] ${tones[tone]}`}
    >
      {children}
    </span>
  );
};

const KeyFact: React.FC<{ label: string; value: string; mono?: boolean }> = ({
  label,
  value,
  mono = false,
}) => (
  <div className="rounded-md border border-slate-800 bg-slate-950/60 px-2.5 py-2">
    <div className="font-mono text-[8.5px] font-bold uppercase tracking-[0.16em] text-slate-500">
      {label}
    </div>
    <div className={`mt-1 break-all text-[11.5px] font-medium text-slate-100 ${mono ? 'font-mono' : ''}`}>
      {value}
    </div>
  </div>
);

const CurrentKeyCard: React.FC<{ details: KeyDetailSnapshot }> = ({ details }) => {
  const statusLabel =
    details.status === 'active' ? 'Active' : details.status === 'expired' ? 'Expired' : 'Unknown';

  return (
    <details className="group relative overflow-hidden rounded-md border border-slate-800/80 bg-slate-950/50">
      <span className="absolute inset-y-0 left-0 w-0.5 bg-slate-600/70" aria-hidden="true" />
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3 py-2 pl-3.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-slate-800 bg-slate-950 text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5" />
          </span>
          <span className="min-w-0">
            <MetaLabel className="block text-slate-500">Current key</MetaLabel>
            <span className="block truncate text-[11.5px] font-bold text-slate-200">
              {details.keyType}
            </span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <KeyChip dot dim={details.status !== 'active'}>
            {statusLabel}
          </KeyChip>
          <ChevronDown className="h-3.5 w-3.5 text-slate-500 transition-transform group-open:rotate-180" />
        </span>
      </summary>

      <div className="space-y-2 border-t border-slate-800/80 p-2.5 pl-3.5">
        <div className="flex flex-wrap gap-1.5">
          <KeyChip>{details.source === 'service' ? 'LandSurv' : details.source}</KeyChip>
          {details.tier && <KeyChip>Tier · {details.tier}</KeyChip>}
          {details.accessProfile && <KeyChip>Access · {details.accessProfile}</KeyChip>}
        </div>

        <div className="grid gap-1.5 sm:grid-cols-2">
          {details.keyName && <KeyFact label="Key name" value={details.keyName} />}
          {details.keyId && <KeyFact label="Key ID" value={details.keyId} mono />}
          {details.ownerUserId && <KeyFact label="User ID" value={details.ownerUserId} mono />}
          {details.ownerEmail && <KeyFact label="Owner email" value={details.ownerEmail} />}
          {details.recipientEmail && <KeyFact label="Recipient email" value={details.recipientEmail} />}
          {details.tier && <KeyFact label="Tier" value={details.tier} />}
          <KeyFact label="Status" value={statusLabel} />
          {details.accessProfile && <KeyFact label="Access profile" value={details.accessProfile} />}
          {details.createdAt && <KeyFact label="Created" value={formatDisplayDate(details.createdAt)} />}
          {details.expiresAt && <KeyFact label="Expires" value={formatDisplayDate(details.expiresAt)} />}
          {details.activatedAt && <KeyFact label="Activated" value={formatDisplayDate(details.activatedAt)} />}
        </div>

        {details.permissions && details.permissions.length > 0 && (
          <div className="rounded-md border border-slate-800 bg-slate-950/60 px-2.5 py-2">
            <MetaLabel className="text-slate-500">Permissions</MetaLabel>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {details.permissions.map(permission => (
                <KeyChip key={permission}>{permission}</KeyChip>
              ))}
            </div>
          </div>
        )}

        {details.source === 'google' && (
          <p className="text-[10.5px] leading-relaxed text-slate-500">
            Stored only in this browser and associated with your signed account or current session.
          </p>
        )}
      </div>
    </details>
  );
};

const SectionHeading: React.FC<{
  number: string;
  eyebrow: string;
  eyebrowTone: 'emerald' | 'cyan';
  title: string;
  description: string;
  badge?: React.ReactNode;
}> = ({ number, eyebrow, eyebrowTone, title, description, badge }) => (
  <div className="flex items-start justify-between gap-3">
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <MetaLabel className="text-slate-600">{number}</MetaLabel>
        <span className="h-px w-4 bg-slate-700" aria-hidden="true" />
        <MetaLabel className={eyebrowTone === 'emerald' ? 'text-emerald-300/90' : 'text-cyan-300/90'}>
          {eyebrow}
        </MetaLabel>
      </div>
      <h3 className="mt-1 text-[13.5px] font-bold leading-none tracking-tight text-white">{title}</h3>
      <p className="mt-1.5 max-w-lg text-[12px] leading-relaxed text-slate-300">{description}</p>
    </div>
    {badge && <div className="shrink-0">{badge}</div>}
  </div>
);

const KeyInput: React.FC<{
  id: string;
  label: string;
  value: string;
  placeholder: string;
  visible: boolean;
  onToggleVisibility: () => void;
  onChange: (value: string) => void;
  describedBy?: string;
  accent?: 'emerald' | 'cyan';
}> = ({ id, label, value, placeholder, visible, onToggleVisibility, onChange, describedBy, accent = 'cyan' }) => (
  <div className="relative flex-1">
    <label htmlFor={id} className="sr-only">
      {label}
    </label>
    <input
      type={visible ? 'text' : 'password'}
      id={id}
      value={value}
      onChange={event => onChange(event.target.value)}
      placeholder={placeholder}
      aria-describedby={describedBy}
      className={`w-full rounded-md border border-slate-700 bg-slate-950 py-2 pl-2.5 pr-10 font-mono text-[11.5px] text-slate-100 outline-none transition-colors placeholder:text-slate-600 hover:border-slate-600 focus:ring-1 ${
        accent === 'emerald'
          ? 'focus:border-emerald-400/70 focus:ring-emerald-400/20'
          : 'focus:border-cyan-400/70 focus:ring-cyan-400/20'
      }`}
      autoComplete="off"
      spellCheck={false}
    />
    <button
      type="button"
      onClick={onToggleVisibility}
      className="absolute right-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-800 hover:text-slate-200"
      aria-label={visible ? `Hide ${label}` : `Show ${label}`}
    >
      {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
    </button>
  </div>
);

const PrimaryButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'emerald' | 'cyan' }
> = ({ children, tone = 'cyan', className = '', ...props }) => (
  <button
    {...props}
    className={`black-hole-btn black-hole-btn--static ${
      tone === 'emerald' ? 'black-hole-btn--emerald' : 'black-hole-btn--cyan'
    } inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md px-3.5 py-2 text-[11px] font-bold text-white disabled:cursor-wait ${className}`}
  >
    {children}
  </button>
);

export const KeyManagementPanel: React.FC<KeyManagementPanelProps> = ({
  variant = 'modal',
  currentKeyDetails = null,
  hasLandSurvKey = false,
  hasGoogleApiKey = false,
  hasServiceAccess = false,
  serviceAccessExpiresAt = null,
  initialSource,
  connectedProviders,
  onSubmitApiKey,
  onSubmitServiceKey,
  onSubmitProviderKey,
  onClearProviderKey,
  onOpenUpgrade,
  className = '',
}) => {
  const initialByok =
    initialSource && initialSource !== 'landsurv' ? initialSource : ('google' as ByokProvider);
  const [activeProvider, setActiveProvider] = useState<ByokProvider>(initialByok);
  const [serviceKey, setServiceKey] = useState('');
  const [inferenceKey, setInferenceKey] = useState('');
  const [showServiceKey, setShowServiceKey] = useState(false);
  const [showInferenceKey, setShowInferenceKey] = useState(false);
  const [validating, setValidating] = useState<'service' | 'inference' | null>(null);
  const [serviceMessage, setServiceMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [inferenceMessage, setInferenceMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [claimEmail, setClaimEmail] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [claimMessage, setClaimMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [sharingKeyClaimed, setSharingKeyClaimed] = useState(false);
  const [replacingServiceKey, setReplacingServiceKey] = useState(false);

  const providerConnected: Record<ByokProvider, boolean> = {
    google: Boolean(connectedProviders?.google || hasGoogleApiKey),
    openai: Boolean(connectedProviders?.openai),
    xai: Boolean(connectedProviders?.xai),
    anthropic: Boolean(connectedProviders?.anthropic),
  };
  const connectedCount = BYOK_KEY_SOURCES.filter(source => providerConnected[source.id as ByokProvider]).length;
  const activeSource = getByokKeySource(activeProvider);
  const detectedProvider = inferenceKey.trim() ? detectKeyProvider(inferenceKey) : null;
  const detectedByok =
    detectedProvider && detectedProvider !== 'landsurv' ? (detectedProvider as ByokProvider) : null;
  const saveProvider = detectedByok ?? activeProvider;
  const shareKeyPending = Boolean(currentKeyDetails?.requiresRecipientEmail) && !sharingKeyClaimed;
  const serviceConnected = Boolean(hasLandSurvKey) && !shareKeyPending;
  const showServiceForm = !serviceConnected || replacingServiceKey;
  const anyKeyConnected = Boolean(hasLandSurvKey || hasServiceAccess || connectedCount > 0);

  const handleServiceSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setServiceMessage(null);
    if (!serviceKey.trim()) {
      setServiceMessage({ tone: 'error', text: 'Enter the LandSurv Enabling Key from your purchase email.' });
      return;
    }
    setValidating('service');
    try {
      const result = await Promise.resolve(
        (onSubmitServiceKey ?? onSubmitApiKey)(serviceKey.trim()),
      );
      if (result === 'claim_required') {
        setServiceMessage({
          tone: 'error',
          text: 'This is a shared guest key. Enter the recipient email below to claim it.',
        });
      } else if (result) {
        setServiceKey('');
        setReplacingServiceKey(false);
        setServiceMessage({ tone: 'success', text: 'LandSurv key verified and connected.' });
      } else {
        setServiceMessage({
          tone: 'error',
          text: 'That Enabling Key could not be verified. Check the key and try again.',
        });
      }
    } catch {
      setServiceMessage({ tone: 'error', text: 'The key could not be verified right now. Try again.' });
    } finally {
      setValidating(null);
    }
  };

  const handleClaimSharingKey = async (event: React.FormEvent) => {
    event.preventDefault();
    setClaimMessage(null);
    const email = claimEmail.trim();
    if (!email) {
      setClaimMessage({ tone: 'error', text: 'Enter your email address to claim this guest key.' });
      return;
    }
    const storedKey = typeof window !== 'undefined'
      ? (localStorage.getItem('landsurv_service_key') || localStorage.getItem('landsurv_user_api_key') || '')
      : '';
    if (!storedKey.startsWith('lsa_')) {
      setClaimMessage({
        tone: 'error',
        text: 'The shared key is no longer stored in this browser. Paste it in the field above again.',
      });
      return;
    }

    setClaiming(true);
    try {
      const response = await fetch('/api/auth/sharing/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: storedKey, email }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setClaimMessage({
          tone: 'error',
          text: typeof payload?.error === 'string'
            ? payload.error
            : 'The shared key could not be claimed. Check the email and try again.',
        });
        return;
      }

      setSharingKeyClaimed(true);
      setClaimEmail('');
      setClaimMessage({ tone: 'success', text: 'Shared key claimed. Your 72-hour guest access is active.' });
      await Promise.resolve((onSubmitServiceKey ?? onSubmitApiKey)(storedKey));
    } catch {
      setClaimMessage({ tone: 'error', text: 'The shared key could not be claimed right now. Try again.' });
    } finally {
      setClaiming(false);
    }
  };

  const handleInferenceSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setInferenceMessage(null);
    if (!inferenceKey.trim()) {
      setInferenceMessage({
        tone: 'error',
        text: 'Enter your AI provider API key (Google, OpenAI, xAI, or Anthropic).',
      });
      return;
    }
    if (detectedProvider === 'landsurv') {
      setInferenceMessage({
        tone: 'error',
        text: 'That is a LandSurv key. Paste it in the Enabling Key field above instead.',
      });
      return;
    }

    setValidating('inference');
    try {
      const success = await Promise.resolve(
        onSubmitProviderKey
          ? onSubmitProviderKey(saveProvider, inferenceKey.trim())
          : onSubmitApiKey(inferenceKey.trim()),
      );
      if (success) {
        setInferenceKey('');
        setInferenceMessage({
          tone: 'success',
          text: `${PROVIDER_LABELS[saveProvider]} key saved for this browser.`,
        });
      } else {
        setInferenceMessage({
          tone: 'error',
          text: 'That API key is not valid. Check the format and try again.',
        });
      }
    } catch {
      setInferenceMessage({ tone: 'error', text: 'The key could not be saved right now. Try again.' });
    } finally {
      setValidating(null);
    }
  };

  return (
    <section
      data-testid="key-management-panel"
      className={`overflow-hidden text-slate-200 ${
        variant === 'surface'
          ? 'rounded-lg border border-cyan-400/25 bg-[#070d18] shadow-[0_0_40px_-18px_rgba(34,211,238,0.4)]'
          : ''
      } ${className}`}
    >
      {variant === 'surface' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-400/20 bg-[#050b13] px-4 py-2">
          <span className="inline-flex items-center gap-1.5 text-emerald-300/80">
            <LockKeyhole className="h-3 w-3" />
            <MetaLabel>Local credential vault</MetaLabel>
          </span>
          {onOpenUpgrade && (
            <button
              type="button"
              onClick={onOpenUpgrade}
              className="black-hole-btn black-hole-btn--static black-hole-btn--emerald inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-white"
            >
              Upgrade Plans →
            </button>
          )}
        </div>
      )}

      <div className="space-y-3 p-3 sm:p-4">
        {/* Hero — the welcome screen's primary card */}
        <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-slate-900/60 p-4 pl-5">
          <span className="absolute inset-y-0 left-0 w-1 bg-cyan-400" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                {anyKeyConnected ? 'Inference connected' : 'Connect a key'}
              </h2>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-400/90">
                Free CAD forever
              </span>
            </div>
            <p className="mt-1.5 max-w-2xl text-[12px] leading-relaxed text-slate-400">
              Keys cover AI inference only — every CAD tool and export stays free, and nothing
              leaves this browser.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10.5px] font-semibold">
              {anyKeyConnected ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-300">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  {serviceConnected
                    ? 'Service + hosted inference active'
                    : hasServiceAccess
                      ? 'Service access active'
                      : hasLandSurvKey
                        ? 'LandSurv key pending claim'
                        : 'AI provider key linked'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full border border-slate-600"
                  />
                  No key linked yet
                </span>
              )}
              <a
                href="#landsurv-panel-enabling-key"
                className="text-slate-400 underline decoration-slate-600 underline-offset-2 transition-colors hover:text-emerald-200"
              >
                {serviceAccessExpiresAt
                  ? 'Plan renews ' + formatDisplayDate(serviceAccessExpiresAt)
                  : 'LandSurv Enabling Key'}
              </a>
              <a
                href="#landsurv-panel-ai-provider"
                className="text-slate-400 underline decoration-slate-600 underline-offset-2 transition-colors hover:text-cyan-200"
              >
                {connectedCount > 0
                  ? connectedCount + ' BYOK linked'
                  : 'Add an AI provider key'}
              </a>
            </div>
          </div>
        </div>

        {currentKeyDetails && currentKeyDetails.source !== 'service' && (
          <CurrentKeyCard details={currentKeyDetails} />
        )}

        {/* 01 — AI provider key */}
        <section
          id="landsurv-panel-ai-provider"
          className="relative scroll-mt-4 overflow-hidden rounded-lg border border-slate-800 bg-slate-900/40 p-3.5 pl-5"
        >
          <span className="absolute inset-y-0 left-0 w-1 bg-cyan-400" aria-hidden="true" />
          <SectionHeading
            number="01"
            eyebrow="Optional"
            eyebrowTone="cyan"
            title="AI Provider Key"
            description="Already pay a model provider? Paste that key and we route the matching models through it. The key stays in this browser."
            badge={
              connectedCount > 0 ? (
                <StateBadge tone="cyan">{connectedCount} linked</StateBadge>
              ) : (
                <StateBadge tone="slate">Optional</StateBadge>
              )
            }
          />

          <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="AI provider">
            {BYOK_KEY_SOURCES.map(source => {
              const provider = source.id as ByokProvider;
              const isActive = provider === activeProvider;
              return (
                <button
                  key={provider}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={source.shortLabel}
                  onClick={() => setActiveProvider(provider)}
                  className={
                    'inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.08em] transition-colors ' +
                    (isActive
                      ? 'border-cyan-300/70 bg-cyan-400/10 text-white'
                      : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200')
                  }
                >
                  <ProviderMark
                    provider={provider}
                    className={'h-3.5 w-3.5 ' + PROVIDER_TONES[provider].icon}
                  />
                  {source.shortLabel}
                  <span
                    aria-hidden="true"
                    className={
                      'h-1.5 w-1.5 rounded-full ' +
                      (providerConnected[provider]
                        ? 'bg-emerald-400'
                        : 'border border-slate-600')
                    }
                  />
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded border ' +
                  PROVIDER_TONES[activeProvider].tile
                }
              >
                <ProviderMark
                  provider={activeProvider}
                  className={'h-4 w-4 ' + PROVIDER_TONES[activeProvider].icon}
                />
              </span>
              <p className="truncate text-[11.5px] font-bold text-white">{activeSource.label}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {activeSource.docsUrl && (
                <a
                  href={activeSource.docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.08em] text-cyan-300 underline decoration-cyan-400/40 underline-offset-2 transition-colors hover:text-cyan-200"
                >
                  Get key <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
              {onClearProviderKey && providerConnected[activeProvider] && (
                <button
                  type="button"
                  onClick={() => onClearProviderKey(activeProvider)}
                  className="black-hole-btn black-hole-btn--static black-hole-btn--neutral inline-flex items-center gap-1 rounded-md px-2 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-slate-300"
                >
                  <Trash2 className="h-2.5 w-2.5" />
                  Remove
                </button>
              )}
            </div>
          </div>

          <form onSubmit={handleInferenceSubmit} className="mt-2 flex flex-col gap-2 sm:flex-row">
            <KeyInput
              id="inferenceKey"
              label="AI Provider API Key"
              value={inferenceKey}
              placeholder={activeSource.placeholder}
              visible={showInferenceKey}
              onToggleVisibility={() => setShowInferenceKey(value => !value)}
              onChange={setInferenceKey}
              describedBy="inference-key-hint"
              accent="cyan"
            />
            <PrimaryButton type="submit" tone="cyan" disabled={validating !== null}>
              {validating === 'inference' && <Loader2 className="h-3 w-3 animate-spin" />}
              {validating === 'inference' ? 'Saving…' : 'Save AI Key'}
            </PrimaryButton>
          </form>

          <p id="inference-key-hint" className="mt-2 text-[10px] leading-snug text-slate-500">
            {detectedByok
              ? 'This key will be saved to ' + PROVIDER_LABELS[detectedByok] + '.'
              : 'Paste the ' + PROVIDER_PREFIX[activeProvider] + ' key above.'}{' '}
            Keys are stored only in this browser.
          </p>

          {inferenceMessage && (
            <p
              role={inferenceMessage.tone === 'error' ? 'alert' : 'status'}
              className={
                'mt-2 text-[10.5px] ' +
                (inferenceMessage.tone === 'error' ? 'text-rose-300' : 'text-cyan-200')
              }
            >
              {inferenceMessage.text}
            </p>
          )}
        </section>

        <div className="flex items-center gap-3" aria-hidden="true">
          <span className="h-px flex-1 bg-slate-800" />
          <span className="font-mono text-[8.5px] font-bold uppercase tracking-[0.2em] text-slate-500">
            or / use a LandSurv key
          </span>
          <span className="h-px flex-1 bg-slate-800" />
        </div>

        {/* 02 — LandSurv Enabling Key */}
        <section
          id="landsurv-panel-enabling-key"
          className="relative scroll-mt-4 overflow-hidden rounded-lg border border-slate-800 bg-slate-900/40 p-3.5 pl-5"
        >
          <span className="absolute inset-y-0 left-0 w-1 bg-emerald-400" aria-hidden="true" />
          <SectionHeading
            number="02"
            eyebrow="Service + hosted AI"
            eyebrowTone="emerald"
            title="LandSurv Enabling Key"
            description="The key sent to your email after any subscription or credit purchase. One key covers both service access and hosted inference."
            badge={
              serviceConnected ? <StateBadge tone="emerald">Connected</StateBadge> : undefined
            }
          />

          {serviceConnected && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/[0.07] px-3 py-2">
              <p
                role="status"
                className="flex min-w-0 items-start gap-1.5 text-[11px] leading-snug text-emerald-100/85"
              >
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
                <span>
                  <span className="font-bold text-emerald-100">
                    Your LandSurv key is connected.
                  </span>{' '}
                  Service access and LandSurv-hosted AI inference are enabled.
                  {serviceAccessExpiresAt && (
                    <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-[0.08em] text-emerald-200/60">
                      Renews {formatDisplayDate(serviceAccessExpiresAt)}
                    </span>
                  )}
                </span>
              </p>
              <button
                type="button"
                onClick={() => {
                  setReplacingServiceKey(value => !value);
                  setServiceKey('');
                  setServiceMessage(null);
                }}
                className="black-hole-btn black-hole-btn--static black-hole-btn--neutral inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-slate-300"
              >
                {replacingServiceKey ? 'Cancel' : 'Replace key'}
              </button>
            </div>
          )}

          {currentKeyDetails?.source === 'service' && (
            <div className="mt-2">
              <CurrentKeyCard details={currentKeyDetails} />
            </div>
          )}

          {showServiceForm && (
            <>
              <form onSubmit={handleServiceSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row">
                <KeyInput
                  id="serviceKey"
                  label="LandSurv Enabling Key"
                  value={serviceKey}
                  placeholder={getKeySource('landsurv').placeholder}
                  visible={showServiceKey}
                  onToggleVisibility={() => setShowServiceKey(value => !value)}
                  onChange={setServiceKey}
                  describedBy="service-key-hint"
                  accent="emerald"
                />
                <PrimaryButton type="submit" tone="emerald" disabled={validating !== null}>
                  {validating === 'service' && <Loader2 className="h-3 w-3 animate-spin" />}
                  {validating === 'service' ? 'Checking…' : 'Save LandSurv Key'}
                </PrimaryButton>
              </form>

              <p
                id="service-key-hint"
                className="mt-2 font-mono text-[9.5px] uppercase tracking-[0.08em] text-slate-500"
              >
                Starts with <span className="text-emerald-300/90">lsa_</span> · paste from your
                purchase email
              </p>
            </>
          )}

          {serviceMessage && (
            <p
              role={serviceMessage.tone === 'error' ? 'alert' : 'status'}
              className={`mt-2 text-[10.5px] ${
                serviceMessage.tone === 'error' ? 'text-rose-300' : 'text-emerald-200'
              }`}
            >
              {serviceMessage.text}
            </p>
          )}

          {shareKeyPending && (
            <div className="mt-3 rounded-lg border border-cyan-400/40 bg-cyan-400/[0.07] p-3">
              <p className="text-[11.5px] font-bold text-cyan-100">Claim this shared guest key</p>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-cyan-100/75">
                This key was shared with you. Add your email to unlock the 72-hour guest trial — one
                recipient only, and the clock starts when you claim it.
              </p>
              <form onSubmit={handleClaimSharingKey} className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  type="email"
                  value={claimEmail}
                  onChange={event => setClaimEmail(event.target.value)}
                  placeholder="you@company.com"
                  aria-label="Your email address"
                  autoComplete="email"
                  className="w-full flex-1 rounded-md border border-cyan-400/30 bg-slate-950 px-2.5 py-2 text-[11.5px] text-slate-100 outline-none transition-colors placeholder:text-slate-600 hover:border-cyan-300/50 focus:border-cyan-300/80 focus:ring-1 focus:ring-cyan-400/20"
                />
                <PrimaryButton type="submit" tone="cyan" disabled={claiming}>
                  {claiming && <Loader2 className="h-3 w-3 animate-spin" />}
                  {claiming ? 'Claiming…' : 'Claim guest key'}
                </PrimaryButton>
              </form>
              {claimMessage && (
                <p
                  role={claimMessage.tone === 'error' ? 'alert' : 'status'}
                  className={`mt-2 text-[10.5px] ${
                    claimMessage.tone === 'error' ? 'text-rose-300' : 'text-emerald-200'
                  }`}
                >
                  {claimMessage.text}
                </p>
              )}
            </div>
          )}
        </section>

        <div className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2.5">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400/70" />
          <p className="text-[10px] leading-snug text-slate-400">
            Keys are saved directly to this browser. They are never added to the conversation or
            sent as chat text. Clear a key any time with Remove.
          </p>
        </div>
      </div>
    </section>
  );
};

export default KeyManagementPanel;
