import { trackEvent } from './analytics.ts';

type PwaEventName =
  | 'pwa_install_prompt_shown'
  | 'pwa_install_clicked'
  | 'pwa_install_accepted'
  | 'pwa_install_dismissed'
  | 'pwa_install_completed'
  | 'pwa_update_available'
  | 'pwa_update_apply_clicked'
  | (string & {});

type TelemetryParams = Record<string, string | number | boolean | null | undefined>;

/**
 * PWA lifecycle telemetry. Delegates to the shared GA4 wrapper so events fired
 * before gtag.js finishes loading are buffered instead of dropped.
 */
export const trackPwaEvent = (eventName: PwaEventName, params: TelemetryParams = {}): void => {
  trackEvent(eventName, params, 'pwa');
};
