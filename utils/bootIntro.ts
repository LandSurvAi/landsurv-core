/**
 * Typed bridge between the React app and the plumb-bob boot intro controller
 * (public/boot-intro.js, loaded synchronously from index.html before the body
 * paints).
 *
 * The controller owns the intro DOM and its rAF timeline. React only reports
 * two things: when the first real screen has painted, and when boot fails.
 * The timing constants below mirror public/boot-intro.js — keep them in sync.
 */

export const FALL_MIN_MS = 1250;
export const TARGET_THROUGH_HOLD_MS = 2750;
export const CONTACT_LAG_MS = 1;
export const WORDMARK_REVEAL_MS = 550;
export const WORDMARK_MIN_HOLD_MS = 450;
export const POST_CONTACT_MIN_MS = WORDMARK_REVEAL_MS + WORDMARK_MIN_HOLD_MS;
export const FADE_OUT_MS = 350;
export const REDUCED_STILL_MIN_MS = 1000;
export const REDUCED_FADE_OUT_MS = 180;

export const BOOT_INTRO_ELEMENT_ID = 'plumb-intro';
export const BOOT_INTRO_LOCK_CLASS = 'plumb-boot-locked';
export const BOOT_INTRO_STATE_ATTRIBUTE = 'data-landsurv-intro';

export type BootIntroMode = 'play' | 'off';

export interface IntroSchedule {
  /** Scheduled contact timestamp, or null while waiting / in reduced-motion still mode. */
  contactAt: number | null;
  /** End of the wordmark reveal (contact + 550 ms), or null. */
  revealEnd: number | null;
  /** End of the wordmark hold, or null if no readiness signal exists yet. */
  endOfHold: number | null;
  /** End of the opacity fade. */
  fadeEnd: number | null;
}

export interface ComputeIntroScheduleInput {
  /** Timestamp of the intro's first painted frame. */
  t0: number;
  /** Timestamp of the first readiness report, or null while still loading. */
  readyAt?: number | null;
  /** True for the reduced-motion final-still path. */
  reduced?: boolean;
}

/**
 * Pure form of the controller's scheduling rules (spec section 7):
 *   contactAt = max(t0 + 1250, readyAt + 1)
 *   revealEnd = contactAt + 550
 *   endOfHold = max(t0 + 2750, contactAt + 1000)
 *   fadeEnd   = endOfHold + 350
 * Reduced motion holds the finished still for at least 1000 ms and until ready.
 */
export const computeIntroSchedule = ({
  t0,
  readyAt = null,
  reduced = false,
}: ComputeIntroScheduleInput): IntroSchedule => {
  if (reduced) {
    const endOfHold =
      readyAt == null ? t0 + REDUCED_STILL_MIN_MS : Math.max(t0 + REDUCED_STILL_MIN_MS, readyAt);
    return {
      contactAt: null,
      revealEnd: null,
      endOfHold,
      fadeEnd: endOfHold + REDUCED_FADE_OUT_MS,
    };
  }

  if (readyAt == null) {
    return { contactAt: null, revealEnd: null, endOfHold: null, fadeEnd: null };
  }

  const contactAt = Math.max(t0 + FALL_MIN_MS, readyAt + CONTACT_LAG_MS);
  const revealEnd = contactAt + WORDMARK_REVEAL_MS;
  const endOfHold = Math.max(t0 + TARGET_THROUGH_HOLD_MS, contactAt + POST_CONTACT_MIN_MS);
  return { contactAt, revealEnd, endOfHold, fadeEnd: endOfHold + FADE_OUT_MS };
};

/**
 * The intro honours both the explicit Settings flag and the OS preference.
 * (The rest of the app only follows the Settings flag.)
 */
export const isIntroReducedMotion = (): boolean => {
  if (
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-reduced-motion') === 'true'
  ) {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }
  return false;
};

export interface BootIntroStateSnapshot {
  mode: BootIntroMode;
  phase: string;
  played: boolean;
  reduced: boolean;
  t0: number | null;
  readyAt: number | null;
  contactAt: number | null;
  revealEnd: number | null;
  endOfHold: number | null;
  fadeEnd: number | null;
}

export interface LandSurvBootIntroApi {
  /** Report that the first real screen has painted. Only the first call counts. */
  ready(): void;
  /** Release the intro immediately on a fatal boot error so the error UI shows. */
  fail(): void;
  /** Read-only snapshot for tests and debugging. */
  getState(): BootIntroStateSnapshot;
}

declare global {
  interface Window {
    LandSurvBootIntro?: LandSurvBootIntroApi;
  }
}

/** Direct fallback used only when /boot-intro.js did not load. */
const forceRemoveIntroDom = (): void => {
  if (typeof document === 'undefined') return;
  document.getElementById(BOOT_INTRO_ELEMENT_ID)?.remove();
  document.documentElement.classList.remove(BOOT_INTRO_LOCK_CLASS);
  document.getElementById('root')?.removeAttribute('inert');
};

/**
 * Report app readiness after the browser has painted two frames: one for the
 * commit and one to confirm the painted frame. Safe to call from more than one
 * place; the controller ignores every call after the first.
 */
export const markAppReadyAfterPaint = (): void => {
  if (typeof window === 'undefined') return;
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      const api = window.LandSurvBootIntro;
      if (api && typeof api.ready === 'function') {
        api.ready();
        return;
      }
      forceRemoveIntroDom();
    });
  });
};

/** Release the boot intro immediately on a known fatal boot error. */
export const releaseBootIntroOnFatalError = (): void => {
  if (typeof window === 'undefined') return;
  const api = window.LandSurvBootIntro;
  if (api && typeof api.fail === 'function') {
    api.fail();
    return;
  }
  forceRemoveIntroDom();
};
