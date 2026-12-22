import React from 'react';

export const DEVOPS_DEMO_MODE_STORAGE_KEY = 'landsurv-devops-demo-mode';
const DEVOPS_DEMO_MODE_EVENT = 'landsurv-devops-demo-mode-change';

export const readDevOpsDemoMode = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(DEVOPS_DEMO_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
};

const broadcastDemoMode = (enabled: boolean) => {
  try {
    window.localStorage.setItem(DEVOPS_DEMO_MODE_STORAGE_KEY, String(enabled));
  } catch {
    /* storage may be unavailable; the in-memory state still applies */
  }
  window.dispatchEvent(new CustomEvent(DEVOPS_DEMO_MODE_EVENT, { detail: enabled }));
};

/**
 * Persisted toggle for the DevOps Demo Mode.
 *
 * Demo Mode is intentionally limited to the DevOps console: it blurs PII in
 * visitor, subscriber, key, deed, call and recording panels so the console can
 * be shared in a video call or screen recording without exposing customer
 * identities, device fingerprints, IPs or secrets.
 */
export const useDevOpsDemoMode = () => {
  const [demoMode, setDemoModeState] = React.useState<boolean>(readDevOpsDemoMode);

  React.useEffect(() => {
    const syncFromStorage = () => setDemoModeState(readDevOpsDemoMode());
    const syncFromEvent = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      setDemoModeState(typeof detail === 'boolean' ? detail : readDevOpsDemoMode());
    };
    window.addEventListener('storage', syncFromStorage);
    window.addEventListener(DEVOPS_DEMO_MODE_EVENT, syncFromEvent);
    return () => {
      window.removeEventListener('storage', syncFromStorage);
      window.removeEventListener(DEVOPS_DEMO_MODE_EVENT, syncFromEvent);
    };
  }, []);

  const setDemoMode = React.useCallback((enabled: boolean) => {
    broadcastDemoMode(enabled);
    setDemoModeState(enabled);
  }, []);

  return { demoMode, setDemoMode };
};

interface DevOpsDemoModeBannerProps {
  onDisable: () => void;
}

export const DevOpsDemoModeBanner: React.FC<DevOpsDemoModeBannerProps> = ({ onDisable }) => (
  <>
    <aside
      role="status"
      aria-live="polite"
      className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-red-500/60 bg-red-950/50 px-4 py-3 text-sm text-red-100 shadow-[0_0_34px_-12px_rgba(248,113,113,0.8)]"
    >
      <span className="inline-flex items-center gap-2 rounded bg-red-600 px-2.5 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-white">
        <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
        Demo Mode
      </span>
      <p className="min-w-0 flex-1 font-medium text-red-100">
        Sensitive people, device, key and contact data is blurred for screen sharing and recordings.
      </p>
      <button
        type="button"
        onClick={onDisable}
        className="rounded-md border border-red-400/60 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-100 transition-colors hover:border-red-300 hover:bg-red-500/20"
      >
        Turn off
      </button>
    </aside>

    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 left-4 z-[9000] flex items-center gap-2 rounded-full border border-red-400/70 bg-red-950/95 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-red-100 shadow-lg backdrop-blur"
    >
      <span className="h-2 w-2 animate-pulse rounded-full bg-red-400" />
      Demo Mode · sensitive data blurred
    </div>
  </>
);

export default DevOpsDemoModeBanner;
