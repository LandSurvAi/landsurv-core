import React, { useEffect } from 'react';

const NOTICE_SEEN_KEY = 'landsurv_free_cad_exhaustion_notice_seen_v1';
const AUTO_DISMISS_MS = 8000;

export interface FreeCadExhaustionNoticeProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * The one and only free-prompt exhaustion notice.
 *
 * Shown once per device, as an inline status banner with no button, no modal,
 * and no auto-opened pricing. It dismisses itself after 8 seconds. Drawing,
 * editing, surfaces, saving, and exports keep working, and the copy says so.
 */
export const FreeCadExhaustionNotice: React.FC<FreeCadExhaustionNoticeProps> = ({ isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return;
    const storage = typeof localStorage !== 'undefined' ? localStorage : null;
    if (storage?.getItem(NOTICE_SEEN_KEY) === '1') {
      onClose();
      return;
    }
    storage?.setItem(NOTICE_SEEN_KEY, '1');
    const timer = window.setTimeout(onClose, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 left-1/2 z-[9600] w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 rounded-lg border border-cyan-400/30 bg-slate-950/95 px-4 py-3 text-left shadow-[0_16px_40px_rgba(0,0,0,0.5)] backdrop-blur"
    >
      <p className="text-[12px] font-bold text-white">Free CAD AI prompts are used up.</p>
      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
        Drawing, editing, surfaces, saving, and exports still work exactly as before.
      </p>
    </div>
  );
};

export default FreeCadExhaustionNotice;
