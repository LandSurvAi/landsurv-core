import React from 'react';
import { createPortal } from 'react-dom';
import FreeCadTrialStep, { trialSurfaceId, type TrialGateSurface } from './FreeCadTrialStep.tsx';
import type { TrialAcceptanceRecord } from '../services/freeCadTrial.ts';
import { trackEvent } from '../utils/analytics.ts';

interface FreeCadNoSignatureGateProps {
  isOpen: boolean;
  onClose: () => void;
  onAccepted: (record: TrialAcceptanceRecord) => void;
  /** The path that opened the gate; Raw Replay gets its own framing. */
  surface?: TrialGateSurface;
}

const GATE_META: Record<TrialGateSurface, { dialogLabel: string; header: string; closeLabel: string }> = {
  'free-cad': {
    dialogLabel: 'Free CAD trial terms',
    header: 'Free CAD · no signature required',
    closeLabel: 'Close Free CAD trial gate',
  },
  'raw-replay': {
    dialogLabel: 'Raw Replay trial terms',
    header: 'Raw Replay · no signature required',
    closeLabel: 'Close Raw Replay trial gate',
  },
};

/**
 * Lightweight no-signature gate for unsigned users entering through the Home
 * agent directory, the welcome screen's Draft Deed card, or Raw Replay.
 * Accepting this gate records the trial acceptance against the device
 * fingerprint; the full legal signature is reserved for Business CAD.
 */
const FreeCadNoSignatureGate: React.FC<FreeCadNoSignatureGateProps> = ({
  isOpen,
  onClose,
  onAccepted,
  surface = 'free-cad',
}) => {
  if (!isOpen || typeof document === 'undefined') return null;

  const meta = GATE_META[surface];

  // Every way out without accepting the terms is a drop-off worth seeing. The
  // reason says whether the visitor used Cancel, the X, or the backdrop.
  const reportDismiss = (reason: 'backdrop' | 'close' | 'cancel') => {
    trackEvent('trial_abandon', { surface: trialSurfaceId(surface), reason });
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[21000] flex items-center justify-center overflow-y-auto bg-gray-950/88 p-3 backdrop-blur-md animate-fade-in sm:p-5"
      onClick={event => {
        event.stopPropagation();
        reportDismiss('backdrop');
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={meta.dialogLabel}
        onClick={event => event.stopPropagation()}
        className="relative flex max-h-[94vh] w-full max-w-lg flex-col overflow-y-auto rounded-xl border border-slate-700/80 bg-slate-950 text-gray-200 shadow-[0_24px_70px_rgba(0,0,0,0.85)]"
      >
        <div className="h-[2px] w-full shrink-0 bg-cyan-500/70" />
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-4 py-2.5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-300">
            {meta.header}
          </p>
          <button
            type="button"
            onClick={() => reportDismiss('close')}
            aria-label={meta.closeLabel}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="p-4 sm:p-5">
          <FreeCadTrialStep
            onBack={() => reportDismiss('cancel')}
            onStart={onAccepted}
            surface={surface}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default FreeCadNoSignatureGate;
