/**
 * Raw Replay landing-page launch contract.
 *
 * raw-replay.landsurv.ai is a hostname-routed marketing page; the app itself is
 * served from landsurv.ai. The public "Open Raw Replay" CTA carries this
 * one-shot query flag so the app opens the Raw Replay workspace instead of the
 * welcome screen.
 */
export const RAW_REPLAY_LAUNCH_PARAM = 'launch';
export const RAW_REPLAY_LAUNCH_VALUE = 'raw-replay';
export const RAW_REPLAY_APP_URL =
  `https://landsurv.ai/?${RAW_REPLAY_LAUNCH_PARAM}=${RAW_REPLAY_LAUNCH_VALUE}`;

/**
 * Remove the one-shot launch flag from the address bar and report whether the
 * page was opened through it. Removing it before the workspace opens keeps a
 * refresh or back-navigation from forcing Raw Replay again.
 */
export function consumeRawReplayLaunch(): boolean {
  if (typeof window === 'undefined') return false;

  const url = new URL(window.location.href);
  if (url.searchParams.get(RAW_REPLAY_LAUNCH_PARAM) !== RAW_REPLAY_LAUNCH_VALUE) {
    return false;
  }

  url.searchParams.delete(RAW_REPLAY_LAUNCH_PARAM);
  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  return true;
}
