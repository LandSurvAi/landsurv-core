import React, { useState } from 'react';
import { getDeviceFingerprint } from '../services/deviceFingerprint.ts';
import type { TrialAcceptanceRecord } from '../services/freeCadTrial.ts';
import {
  TRIAL_TERMS_EFFECTIVE_DATE,
  TRIAL_TERMS_VERSION,
} from '../data/trialTermsContent.ts';
import {
  beaconTrialStart,
  getCampaignAttribution,
  trackEvent,
} from '../utils/analytics.ts';

export type TrialGateSurface = 'free-cad' | 'raw-replay';

/** Stable surface id shared by trial_start and trial_abandon. */
export const trialSurfaceId = (
  surface: TrialGateSurface = 'free-cad',
): 'welcome-free-cad' | 'raw-replay' =>
  surface === 'raw-replay' ? 'raw-replay' : 'welcome-free-cad';

interface TrialCopy {
  title: string;
  bullets: Array<{ label?: string; accent?: boolean; body: React.ReactNode }>;
  acceptance: string;
  startLabel: string;
}

const TRIAL_COPY: Record<TrialGateSurface, TrialCopy> = {
  'free-cad': {
    title: 'Free CAD — Trial Terms',
    bullets: [
      {
        label: 'Free CAD is and always will be free',
        accent: true,
        body: (
          <>
            {' '}— drawing, COGO, surfaces, sheets, saving, and DXF exports never expire (built on open-source{' '}
            <span className="font-mono text-[11px]">landsurv-core</span>, Apache-2.0).
          </>
        ),
      },
      {
        label: "Only AI inference isn't free",
        body: ': cloud model compute costs money, so this device includes 20 free AI inference prompts (up to 5 for deeds) for trial evaluation.',
      },
      {
        body: 'When the 20 free inferences are used, CAD drawing, editing, saving, and exports stay free — connect your own AI key or a LandSurv key anytime to keep AI running.',
      },
      { body: 'Assistant output is probabilistic and must be verified by a qualified professional.' },
    ],
    acceptance: 'I have read and agree to the Free CAD Trial Terms and the Terms of Service.',
    startLabel: 'Start Free CAD',
  },
  'raw-replay': {
    title: 'Raw Replay — Trial Terms',
    bullets: [
      {
        label: 'Raw Replay is and always will be free',
        accent: true,
        body: ' — load a raw field record, scrub setups and observations, inspect the field summary, and reconstruct the traverse in 3D before anything touches the project.',
      },
      {
        label: "Only AI inference isn't free",
        body: ': cloud model compute costs money, so this device includes 20 free AI inference prompts (up to 5 for deeds) for trial evaluation. Raw Replay itself never calls inference.',
      },
      {
        body: 'The source file stays read-only — adding field points to the canvas or project is always an explicit step.',
      },
      { body: 'Assistant output is probabilistic and must be verified by a qualified professional.' },
    ],
    acceptance: 'I have read and agree to the Raw Replay Trial Terms and the Terms of Service.',
    startLabel: 'Start Raw Replay',
  },
};

interface FreeCadTrialStepProps {
  onBack: () => void;
  onStart: (record: TrialAcceptanceRecord) => void;
  submitting?: boolean;
  surface?: TrialGateSurface;
}

/**
 * Compact trial-terms step. The checkbox is the assent act; the full agreement
 * stays one link away so the gate remains lightweight. The copy follows the
 * path that opened the gate, so Raw Replay never reads like Free CAD.
 */
const FreeCadTrialStep: React.FC<FreeCadTrialStepProps> = ({
  onBack,
  onStart,
  submitting = false,
  surface = 'free-cad',
}) => {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const disabled = !checked || busy || submitting;
  const copy = TRIAL_COPY[surface];

  const handleStart = async () => {
    if (disabled) return;
    setBusy(true);
    setError(null);
    try {
      const fingerprint = await getDeviceFingerprint();
      const record: TrialAcceptanceRecord = {
        termsVersion: TRIAL_TERMS_VERSION,
        acceptedAt: new Date().toISOString(),
        fingerprintId: fingerprint.id,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        surface: trialSurfaceId(surface),
        fingerprintSignals: fingerprint.signals,
      };

      // The trial gate lives outside the welcome card as well (Home agent
      // directory, Raw Replay), so the acceptance is its own conversion event.
      const campaign = getCampaignAttribution();
      const eventParams = {
        surface: record.surface,
        terms_version: TRIAL_TERMS_VERSION,
        ...(campaign.source ? { campaign_source: campaign.source } : {}),
        ...(campaign.medium ? { campaign_medium: campaign.medium } : {}),
        ...(campaign.campaign ? { campaign_name: campaign.campaign } : {}),
      };
      trackEvent('trial_start', eventParams);
      beaconTrialStart(eventParams);

      onStart(record);
    } catch {
      setError('Could not prepare the trial on this device. Please try again.');
      setBusy(false);
    }
  };

  return (
    <div className="animate-fade-in space-y-3">
      <div>
        <h3 className="text-lg font-bold tracking-tight text-white light-theme:text-gray-900">
          {copy.title}
        </h3>
        <p className="mt-0.5 text-[11px] text-slate-400 light-theme:text-gray-600">
          Trial use only · v{TRIAL_TERMS_VERSION} · Effective {TRIAL_TERMS_EFFECTIVE_DATE}
        </p>
      </div>

      <div className="rounded-md border border-slate-800 bg-slate-900/40 px-3.5 py-3 text-xs leading-relaxed text-slate-300 light-theme:border-gray-200 light-theme:bg-gray-50 light-theme:text-gray-700">
        <p className="font-semibold text-slate-200 light-theme:text-gray-900">
          Not for business, client, or production work.
        </p>
        <ul className="mt-2 space-y-1.5">
          {copy.bullets.map((bullet, index) => (
            <li key={index}>
              {bullet.label && (
                <strong className={bullet.accent ? 'text-cyan-200 light-theme:text-cyan-800' : 'text-slate-200 light-theme:text-gray-900'}>
                  {bullet.label}
                </strong>
              )}
              {bullet.body}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-slate-500 light-theme:text-gray-500">
          Full agreement:{' '}
          <a
            href="https://tos.landsurv.ai"
            target="_blank"
            rel="noopener noreferrer"
            className="text-cyan-400 hover:underline"
          >
            Terms of Service
          </a>
          {' · '}
          <a
            href="https://github.com/LandSurvAi/landsurv-core"
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-400/90 hover:underline"
          >
            Open-source core (Apache-2.0)
          </a>
          .
        </p>
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-slate-800 bg-slate-900/40 px-3.5 py-2.5 text-xs leading-relaxed text-slate-300 light-theme:border-gray-200 light-theme:bg-gray-50 light-theme:text-gray-700">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => setChecked(event.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-cyan-400"
        />
        <span>{copy.acceptance}</span>
      </label>

      {error && <p className="text-xs font-medium text-rose-300">{error}</p>}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-10 items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold text-slate-400 transition-colors hover:bg-slate-900 hover:text-white light-theme:text-gray-600 light-theme:hover:bg-gray-100 light-theme:hover:text-gray-900"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleStart}
          disabled={disabled}
          aria-disabled={disabled}
          className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-all ${
            disabled
              ? 'cursor-not-allowed border-slate-800 bg-slate-900/50 text-slate-500'
              : 'border-cyan-400/60 bg-slate-950 text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_6px_22px_-4px_rgba(6,182,212,0.3)] hover:border-cyan-300 hover:bg-slate-900'
          }`}
        >
          <span>{busy || submitting ? 'Starting…' : copy.startLabel}</span>
          <span aria-hidden="true">&rarr;</span>
        </button>
      </div>
    </div>
  );
};

export default FreeCadTrialStep;
