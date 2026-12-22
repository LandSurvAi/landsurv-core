// FUTURE GEMINI: This is the main entry point for the React application.
// Do not modify this file unless you are changing the root component or adding a top-level provider.
import React from 'react';
import ReactDOM from 'react-dom/client';
// Initialize error logging system
import { errorLogger } from './utils/errorLogger';
// World-wide settings (announcement banner, maintenance mode, retired agents).
// Starts a background poll so every browser stays in sync with the DevOps console.
import { startGlobalSettingsPolling } from './utils/globalSettings';
import { installGlobalLinkTracking, startAnalyticsHealthCheck } from './utils/analytics';
import { GlobalSettingsOverlay } from './components/GlobalSettingsOverlay';
import { PwaLifecycleOverlay } from './components/PwaLifecycleOverlay';
import { initializeOfflineQueue } from './services/OfflineQueue';
import { getDeviceFingerprint } from './services/deviceFingerprint';
import { installReplayNetworkGuard } from './services/recording/networkGuard';
import type { AppBoot } from './utils/recording/boot';
import { releaseBootIntroOnFatalError } from './utils/bootIntro';
// Import Tailwind CSS
import './index.css';

const isLocalhost =
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1' ||
  window.location.hostname === '::1';

const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

type LaunchQueueLike = {
  setConsumer: (consumer: (params: { files?: Array<{ getFile: () => Promise<File> }> }) => void | Promise<void>) => void;
};

const dispatchPwaLaunchFiles = (files: File[]) => {
  window.dispatchEvent(
    new CustomEvent('landsurv:pwa-launch-files', {
      detail: { files },
    })
  );
};

const registerPwaLaunchQueue = () => {
  if (isLocalhost) {
    return;
  }

  const launchQueue = (window as Window & { launchQueue?: LaunchQueueLike }).launchQueue;
  if (!launchQueue?.setConsumer) {
    return;
  }

  launchQueue.setConsumer(async (launchParams) => {
    const handles = launchParams?.files ?? [];
    if (handles.length === 0) {
      return;
    }

    const launchedFiles: File[] = [];
    for (const handle of handles) {
      try {
        const file = await handle.getFile();
        if (file) {
          launchedFiles.push(file);
        }
      } catch (error) {
        console.warn('[PWA] Failed to resolve launched file handle:', error);
      }
    }

    if (launchedFiles.length > 0) {
      console.log(`[PWA] Received ${launchedFiles.length} launched file(s)`);
      dispatchPwaLaunchFiles(launchedFiles);
    }
  });
};

const notifyPwaUpdateAvailable = (registration: ServiceWorkerRegistration) => {
  window.dispatchEvent(
    new CustomEvent('landsurv:pwa-update-available', {
      detail: { registration },
    })
  );
};

const attachInstallingWorkerListener = (registration: ServiceWorkerRegistration) => {
  const installingWorker = registration.installing;
  if (!installingWorker) {
    return;
  }

  installingWorker.addEventListener('statechange', () => {
    if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
      notifyPwaUpdateAvailable(registration);
    }
  });
};

const registerServiceWorker = () => {
  if (!('serviceWorker' in navigator) || isLocalhost) {
    return;
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        console.log('[PWA] Service Worker registered:', registration);

        if (registration.waiting) {
          notifyPwaUpdateAvailable(registration);
        }

        registration.addEventListener('updatefound', () => {
          attachInstallingWorkerListener(registration);
        });

        setInterval(() => {
          registration.update().catch((error) => {
            console.warn('[PWA] Service Worker update check failed:', error);
          });
        }, UPDATE_CHECK_INTERVAL_MS);
      })
      .catch((error) => {
        console.log('[PWA] Service Worker registration failed:', error);
      });
  });
};

// APP_VERSION is injected at build time by Vite (see vite.config.ts)
const APP_VERSION = (import.meta as any).env.VITE_APP_VERSION || 'dev';
const STORED_VERSION = localStorage.getItem('app_version');
const urlParams = new URLSearchParams(window.location.search);
const replayId = urlParams.get('replay');
const takeoverId = urlParams.get('takeover');

// Force cache clear if version changed (live app only; replay is offline).
if (!replayId && STORED_VERSION !== APP_VERSION) {
  console.log(`Version changed from ${STORED_VERSION} to ${APP_VERSION}. Clearing caches...`);
  
  // Clear all caches
  if ('caches' in window) {
    caches.keys().then(names => {
      names.forEach(name => caches.delete(name));
    });
  }
  
  // Store new version
  localStorage.setItem('app_version', APP_VERSION);
  
  // Force reload from server (bypass cache)
  if (STORED_VERSION) {
    window.location.reload();
  }
}

// A deploy replaces the hashed lazy chunks in /assets. A tab opened before the
// deploy still holds the old index.html, so its `import()` calls ask for chunks
// the new deployment no longer serves ("Failed to fetch dynamically imported
// module"). Vite emits `vite:preloadError` for exactly that. Drop the cached
// shell and worker, then reload once to pick up the current deployment. The
// session guard prevents a reload loop if an asset is genuinely missing.
const STALE_CHUNK_RELOAD_KEY = 'landsurv_stale_chunk_reload';

const recoverFromStaleChunk = () => {
  let lastAttempt = 0;
  try {
    lastAttempt = Number(sessionStorage.getItem(STALE_CHUNK_RELOAD_KEY) || '0');
  } catch { /* storage can be blocked in sandboxed frames */ }
  if (Date.now() - lastAttempt < 60_000) return false;
  try {
    sessionStorage.setItem(STALE_CHUNK_RELOAD_KEY, String(Date.now()));
  } catch { /* private mode — the reload still works */ }

  void (async () => {
    try {
      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(names.map(name => caches.delete(name)));
      }
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map(registration => registration.unregister()));
      }
    } catch { /* best effort — a hard reload is the fallback */ }
    window.location.reload();
  })();
  return true;
};

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  recoverFromStaleChunk();
});

// Standard React app initialization for all routes.
const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);

const presenceSessionId = (): string | undefined => {
  try {
    const key = 'landsurv_presence_session';
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const generated = globalThis.crypto?.randomUUID?.()
      || `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem(key, generated);
    return generated;
  } catch {
    return undefined;
  }
};

const safeReferrer = (): string | undefined => {
  try {
    if (!document.referrer) return undefined;
    const referrer = new URL(document.referrer);
    return `${referrer.origin}${referrer.pathname}`;
  } catch {
    return undefined;
  }
};

// Report the page load so the DevOps console can chart front-end traffic and
// show every visitor in the Audience directory. The static host has no request
// counters of its own, so the shell is the sensor.
const reportPageLoad = async () => {
  const url = '/api/presence/pageview';
  const payload: Record<string, unknown> = {
    path: window.location.pathname || '/',
    referrer: safeReferrer(),
    sessionId: presenceSessionId(),
  };

  try {
    const fingerprint = await getDeviceFingerprint();
    payload.fingerprintId = fingerprint.id;
    payload.fingerprintSignals = fingerprint.signals;
  } catch {
    /* the server still records an IP + user-agent visitor */
  }

  const body = JSON.stringify(payload);
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon(url, blob)) return;
    }
  } catch {
    /* fall through to fetch */
  }
  void fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {});
};

const bootLiveApp = async (boot: AppBoot = { kind: 'live' }) => {
  registerServiceWorker();
  registerPwaLaunchQueue();

  // Initialize offline queue for request replay on reconnect
  initializeOfflineQueue();

  // Kick off the world-wide settings poll before first render so banners /
  // maintenance mode / retired-agents updates land as soon as possible.
  startGlobalSettingsPolling();

  // Journey + gtag health telemetry is live-only; replay must stay silent.
  installGlobalLinkTracking();
  startAnalyticsHealthCheck();

  // Load the live app only in live mode. Replay mode must not evaluate the
  // full app/provider graph or any of its module-level integrations.
  let App: typeof import('./App.tsx').App;
  try {
    ({ App } = await import('./App.tsx'));
  } catch (error) {
    console.error('[Boot] Failed to load the app:', error);
    releaseBootIntroOnFatalError();
    rootElement.innerHTML = `
      <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B0F14;color:#e2e8f0;font-family:system-ui,sans-serif;padding:24px;text-align:center;">
        <div style="max-width:420px;">
          <h1 style="font-size:18px;color:#fda4af;">LandSurv.ai could not start</h1>
          <p style="font-size:13px;color:#94a3b8;margin-top:12px;">The application could not be loaded. Check your connection and refresh the page.</p>
        </div>
      </div>`;
    return;
  }

  root.render(
    <React.StrictMode>
      <PwaLifecycleOverlay />
      <GlobalSettingsOverlay />
      <App boot={boot} />
    </React.StrictMode>
  );
  // The plumb-bob intro stays until the first real screen reports readiness.

  void reportPageLoad();
};

if (replayId) {
  // App playback: no polling, offline queue, service worker, presence beacon,
  // or live services. The boot guard allows only the app's own static assets,
  // then the playback session tightens it to blob/data after the first frame.
  installReplayNetworkGuard({ phase: 'boot' });
  const playbackBoot: AppBoot = { kind: 'playback', recordingId: replayId };
  void import('./App.tsx')
    .then(({ App }) => {
      root.render(
        <React.StrictMode>
          <App boot={playbackBoot} />
        </React.StrictMode>
      );
    })
    .catch((error) => {
      console.error('[Playback] Failed to load the app:', error);
      releaseBootIntroOnFatalError();
      rootElement.innerHTML = `
        <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#020617;color:#e2e8f0;font-family:system-ui,sans-serif;padding:24px;text-align:center;">
          <div style="max-width:420px;">
            <h1 style="font-size:18px;color:#fda4af;">App playback unavailable</h1>
            <p style="font-size:13px;color:#94a3b8;margin-top:12px;">The application could not be loaded for playback. Open the .lsvz that contains this training and launch it again.</p>
          </div>
        </div>`;
    });
} else if (takeoverId) {
  void bootLiveApp({ kind: 'live-takeover', handoffId: takeoverId });
} else {
  void bootLiveApp();
}