import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  XMarkIcon,
  ChevronDownIcon,
  YouTubeIcon,
  FacebookIcon,
  LinkedInIcon,
  GitHubIcon
} from './icons';
import '@fontsource-variable/inter';
import { getHolidayTheme } from './InitialAgentSelection';
import FreeCadNoSignatureGate from './FreeCadNoSignatureGate.tsx';
import type { TeamWaitlistSubmission } from './UpgradeModal.tsx';
import type { FreeCadTrialSnapshot, TrialAcceptanceRecord } from '../services/freeCadTrial.ts';
import { AgentType } from '../types.ts';
import { agentThemeColors } from '../constants/agents.ts';
import { pricingRollout } from '../constants/pricing.ts';
import {
  COPYRIGHT_YEAR,
  COMPANY_LEGAL_NAME,
  COMPANY_JURISDICTION,
  COMPANY_FORMATION_CONFIRMED,
  SHOW_PERSONAL_DONATION_CARD,
} from '../constants/legal.ts';
import {
  beaconWelcomeClick,
  getCampaignAttribution,
  trackEvent,
} from '../utils/analytics.ts';
import { markAppReadyAfterPaint } from '../utils/bootIntro.ts';

export type WelcomeMode = 'main' | 'free-code';

const FOOTER_LINK_CLASS = 'flex min-h-8 items-center justify-center whitespace-nowrap border-slate-700/70 px-4 py-2 text-center text-[11px] font-medium tracking-[0.01em] text-slate-400 transition-colors hover:bg-slate-800/50 hover:text-white focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-cyan-400/70 light-theme:border-gray-200 light-theme:text-gray-600 light-theme:hover:bg-gray-100 light-theme:hover:text-gray-900';

const FOOTER_SITE_LINKS = [
  { label: 'Sitemap', href: 'https://sitemap.landsurv.ai' },
  { label: 'TOS', href: 'https://tos.landsurv.ai' },
  { label: 'Legal', href: 'https://legal.landsurv.ai' },
  { label: 'Privacy', href: 'https://privacy.landsurv.ai' },
];

const FOOTER_POLICY_LINKS = [
  { label: 'Standards', href: 'https://standards.landsurv.ai' },
  { label: 'DPA', href: 'https://dpa.landsurv.ai' },
  { label: 'Subprocessors', href: 'https://subprocessors.landsurv.ai' },
  { label: 'Compliance', href: 'https://compliance.landsurv.ai' },
  { label: 'Corporate', href: 'https://corporate.landsurv.ai' },
  { label: 'Technologies', href: 'https://technologies.landsurv.ai' },
];

/**
 * Phone-sized viewports collapse the welcome footer to the social links plus a
 * single Compliance disclosure. Anything wider keeps the full footer grid.
 */
const PHONE_FOOTER_QUERY = '(max-width: 639px)';

const readPhoneFooter = (): boolean => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(PHONE_FOOTER_QUERY).matches;
};

const usePhoneFooter = (): boolean => {
  const [isPhone, setIsPhone] = useState(readPhoneFooter);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(PHONE_FOOTER_QUERY);
    const sync = () => setIsPhone(query.matches);
    sync();
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', sync);
      return () => query.removeEventListener('change', sync);
    }
    query.addListener?.(sync);
    return () => query.removeListener?.(sync);
  }, []);

  return isPhone;
};

const FREE_DETAIL_COPY = (
  <>
    <span className="block font-semibold text-cyan-200 light-theme:text-cyan-800">Free CAD — free now and always</span>
    <span className="mt-1 block">
      Free CAD is and always will be free. Lay out points, draw lines and parcels, build ground
      surfaces, bring in FEMA flood maps and soils, create print-ready sheets, save .lsvz projects,
      and export DXF at zero cost — built on our open-source <span className="font-mono text-cyan-200/90 light-theme:text-cyan-800">landsurv-core</span> (Apache-2.0) engine.
      Only cloud AI inference carries a real compute cost: this device includes 20 free AI inference
      prompts (up to 5 for deeds) for trial evaluation — no account or signature, and not for
      business or client work. When those 20 free inferences are used, CAD never locks; only AI
      inference pauses until you add your own key or a LandSurv key.
    </span>
  </>
);

const BUSINESS_DETAIL_COPY = (
  <>
    <span className="block font-semibold text-cyan-200 light-theme:text-cyan-800">Business CAD — full workspace</span>
    <span className="mt-1 block">
      Unlock client, permitting, and commercial production work with a one-time Terms of Service
      signature. CAD drafting, COGO, surfaces, GIS overlays, saving, print-ready sheets, and DXF
      exports remain free forever — AI inference runs on your own provider API key (Gemini, OpenAI,
      Anthropic, or xAI) or the hosted Business CAD plan. Your drawing carries straight over.
    </span>
  </>
);

const BYOK_DETAIL_COPY = (
  <>
    <span className="block font-semibold text-cyan-200 light-theme:text-cyan-800">BYOK — bring your own AI provider key</span>
    <span className="mt-1 block">
      Run AI features on your own Gemini, OpenAI, Anthropic, or xAI key. CAD drafting, COGO,
      surfaces, GIS overlays, saving, print-ready sheets, and DXF exports stay free — keys
      only cover AI inference compute. Your drawing carries straight over.
    </span>
  </>
);
const RAW_REPLAY_DETAIL_COPY = (
  <>
    <span className="block font-bold text-cyan-200 light-theme:text-cyan-800">Raw Replay is free forever — only the AI assistant's answers cost anything.</span>
    <span className="mt-1 block">
      Load a raw field record to reconstruct the survey in 3D. Scrub setups and observations,
      inspect the field summary, and review traverse geometry before anything touches the
      project. The source file stays read-only; adding its points to the canvas is always an
      explicit step. Use it to check the field work, recover a traverse, or start a new drawing
      from a record, and trace exactly how the field crew built the job.
    </span>
  </>
);

const FREE_CAD_DETAIL_COPY = (
  <>
    <span className="block font-semibold text-cyan-200 light-theme:text-cyan-800">Free CAD — free now and always</span>
    <span className="mt-1 block">
      Everything except AI inference is free — drawing, COGO, surfaces, sheets, saving .lsvz
      projects, and DXF export — on our open-source <span className="font-mono text-cyan-200/90 light-theme:text-cyan-800">landsurv-core</span>
      (Apache-2.0) engine. AI inference is the only part that costs compute: this device includes
      20 free trial prompts (up to 5 for deeds), then add your own key or a LandSurv key. No
      account or signature. Trial use only — not for business or client work.
    </span>
  </>
);

// The wave key stores the current page-load id, not a permanent "seen" flag. A
// refresh gets a new id and therefore a fresh wave; reopening the welcome card
// in the same page load does not replay it.
const WELCOME_CHOICE_WAVE_KEY = 'landsurv:welcome-choice-wave-load';
const WELCOME_PAGE_LOAD_ID = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const DEFAULT_AGENTIC_COPY = 'Free CAD, free forever: draft points, lines and parcels, build surfaces, load FEMA flood maps and soils, save projects, and export DXF on our open-source Apache-2.0 core. Only AI inference has a cost; 20 free trial prompts are included.';

type WelcomeChoice =
  | { label: string; action: 'home' | 'deeds' | 'open-source' }
  | { label: string; agent: AgentType };

const WELCOME_CHOICES: WelcomeChoice[] = [
  { label: 'Home', action: 'home' },
  { label: 'Plot Deeds', action: 'deeds' },
  { label: 'Plot Points', agent: AgentType.POINT_EDITOR },
  { label: 'Contouring', agent: AgentType.CONTOURING_AGENT },
  { label: 'Plot FEMA', agent: AgentType.FLOOD_AGENT },
  { label: 'Plot Soils', agent: AgentType.SOILS_AGENT },
  { label: 'Plot GIS', agent: AgentType.GIS_AGENT },
  { label: 'Plot Parcels', agent: AgentType.DEED_READER },
  { label: 'Slope Analysis', agent: AgentType.STEEP_SLOPE_AGENT },
  { label: 'Stationing', agent: AgentType.CENTERLINE_STATIONING },
  { label: 'Profiling', agent: AgentType.PROFILE_AGENT },
  { label: 'Zoning', agent: AgentType.ZONING_AGENT },
  { label: 'Rover', agent: AgentType.GPS_STAKEOUT },
  { label: 'Earth Volume', agent: AgentType.DIRT_VOLUME_AGENT },
  { label: 'Mapping', agent: AgentType.LSVZ_AGENT },
  { label: 'Agentic Drafting', agent: AgentType.CIVIL_DRAFTER },
  { label: 'Open Source', action: 'open-source' },
];

const choiceColor = (choice: WelcomeChoice): string => {
  if ('agent' in choice) return agentThemeColors[choice.agent] ?? '#22d3ee';
  if (choice.action === 'home') return '#ef4444';
  if (choice.action === 'deeds') return agentThemeColors[AgentType.DEED_READER] ?? '#34d399';
  return '#f59e0b';
};

/** Stable GA4 id for a welcome destination, e.g. "quick_plot_points". */
const welcomeClickId = (prefix: string, label: string): string =>
  `${prefix}_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`;

export interface WelcomeScreenProps {
  onClose: () => void;
  version: string;
  onLaunchAgenticCad?: (mode?: 'blank' | 'sample' | 'existing') => void;
  onGoHome?: () => void;
  /** Opens the deed upload screen (Boundary Agent input) directly. */
  onOpenDeedUpload?: () => void;
  /** Opens a specific agent workspace from a compact destination choice. */
  onSelectAgent?: (agent: AgentType) => void;
  /** Opens Raw Replay through the no-signature shortcut path. */
  onOpenRawReplay?: () => void;
  /** Opens the Tutorials & Guides reader surface from the given entry point. */
  onOpenTutorials?: (source: 'welcome_header' | 'welcome_footer') => void;
  /** Free deeds left on this device (fingerprint ledger); null while loading. */
  freeDeedsRemaining?: number | null;
  /** Total free deeds granted per device. */
  freeDeedsLimit?: number;
  /** True when the user holds a key and deeds are not metered. */
  freeDeedsUnlimited?: boolean;
  hasExistingPoints?: boolean;
  existingPointCount?: number;
  initialMode?: WelcomeMode;
  /** 'free' means the workspace is currently a trial; 'business' means the full path. */
  cadEntryMode?: 'unset' | 'free' | 'business';
  /** Signed devices never see Free CAD. */
  hasLegalSignature?: boolean;
  /** A paid plan replaces the Free CAD option with the Business CAD path. */
  hasActivePaidPlan?: boolean;
  /** Active plan, so the paid path is labelled BYOK, Team, or Business CAD. */
  activePlanId?: 'byok' | 'solo_pro' | 'team' | 'legacy_lsai' | 'free' | null;
  /** True when the device already accepted the current trial terms. */
  trialAccepted?: boolean;
  trialSnapshot?: FreeCadTrialSnapshot | null;
  onStartFreeCad?: () => void;
  onStartBusinessCad?: () => void;
  onTrialTermsAccepted?: (record: TrialAcceptanceRecord) => void;
  /** A blocked trial capability asked the welcome to highlight Business CAD. */
  onRequestBusiness?: (feature: 'deed', notice: string) => void;
  blockNotice?: string | null;
  /** Team is waitlist-only this release; the Welcome card submits inline. */
  onJoinTeamWaitlist?: (submission: TeamWaitlistSubmission) => Promise<{ seatEstimate: number } | void>;
}

const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  onClose,
  version,
  onLaunchAgenticCad,
  onGoHome,
  onOpenDeedUpload,
  onSelectAgent,
  onOpenRawReplay,
  onOpenTutorials,
  hasExistingPoints = false,
  existingPointCount = 0,
  initialMode = 'main',
  hasLegalSignature = false,
  hasActivePaidPlan = false,
  activePlanId = null,
  trialAccepted = false,
  trialSnapshot = null,
  onStartFreeCad,
  onStartBusinessCad,
  onTrialTermsAccepted,
  onRequestBusiness,
  blockNotice = null,
  onJoinTeamWaitlist,
}) => {
  const [mode, setMode] = useState<WelcomeMode>(initialMode);
  const [zelleRevealed, setZelleRevealed] = useState(false);
  const [footerLinksOpen, setFooterLinksOpen] = useState(false);
  const [activePathDetail, setActivePathDetail] = useState<'free' | 'business' | 'raw' | 'sample' | null>(null);
  const [showTrialStep, setShowTrialStep] = useState(false);
  const [showTeamWaitlist, setShowTeamWaitlist] = useState(false);
  const [teamEmail, setTeamEmail] = useState('');
  const [teamCompany, setTeamCompany] = useState('');
  const [teamSeats, setTeamSeats] = useState(5);
  const [teamStatus, setTeamStatus] = useState<'idle' | 'submitting' | 'done'>('idle');
  const [teamError, setTeamError] = useState<string | null>(null);
  const [teamMessage, setTeamMessage] = useState<string | null>(null);
  const [playChoiceWave, setPlayChoiceWave] = useState(false);
  const choiceWaveStartedRef = useRef(false);
  const descriptionRef = useRef<HTMLParagraphElement | null>(null);
  const descriptionHoveredRef = useRef(false);
  const choiceGroupRef = useRef<HTMLDivElement | null>(null);
  const choiceButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const choiceLensFrameRef = useRef<number | null>(null);
  const choiceLensPointRef = useRef<{ x: number; y: number } | null>(null);
  const isPhoneFooter = usePhoneFooter();

  // The quick-choice wave is a first-visit moment, not a recurring decoration.
  // sessionStorage keeps it to one wave per page load; the timer removes the
  // class so returning to this mode cannot replay it.
  useLayoutEffect(() => {
    if (choiceWaveStartedRef.current) return;
    choiceWaveStartedRef.current = true;
    try {
      if (window.sessionStorage.getItem(WELCOME_CHOICE_WAVE_KEY) === WELCOME_PAGE_LOAD_ID) return;
      window.sessionStorage.setItem(WELCOME_CHOICE_WAVE_KEY, WELCOME_PAGE_LOAD_ID);
    } catch {
      // Storage may be blocked; the ref still keeps this mount to one wave.
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (document.documentElement.getAttribute('data-reduced-motion') === 'true') return;
    setPlayChoiceWave(true);
  }, []);

  useEffect(() => {
    if (!playChoiceWave) return;
    const timer = window.setTimeout(() => setPlayChoiceWave(false), 1900);
    return () => window.clearTimeout(timer);
  }, [playChoiceWave]);

  // Report the first real screen to the plumb-bob boot intro once it has painted.
  useEffect(() => {
    markAppReadyAfterPaint();
  }, []);

  // Keep the card height fixed while the hover/focus copy changes. If the copy
  // overflows, drift it slowly instead of resizing the whole welcome card.
  useEffect(() => {
    const element = descriptionRef.current;
    if (!element) return;
    element.scrollTop = 0;
    if (element.scrollHeight <= element.clientHeight + 2) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    let frame = 0;
    const maxScroll = element.scrollHeight - element.clientHeight;
    const duration = 12000;
    // Hovering the feature card should make the copy crawl, not race the
    // reader; accumulate time so the slowdown can begin mid-drift.
    const hoverSpeed = 0.5;
    let progress = 0;
    let lastFrameAt = 0;
    const timer = window.setTimeout(() => {
      lastFrameAt = performance.now();
      const tick = (now: number) => {
        const elapsed = Math.max(0, now - lastFrameAt);
        lastFrameAt = now;
        progress = Math.min(
          1,
          progress + (elapsed / duration) * (descriptionHoveredRef.current ? hoverSpeed : 1),
        );
        element.scrollTop = maxScroll * progress;
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, 650);

    return () => {
      clearTimeout(timer);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [activePathDetail]);

  const resetQuickChoiceLens = () => {
    for (const button of choiceButtonRefs.current) {
      if (!button) continue;
      button.style.removeProperty('--welcome-choice-scale');
      button.style.removeProperty('--welcome-choice-lift');
      button.style.zIndex = '';
    }
  };

  const updateQuickChoiceLens = () => {
    const point = choiceLensPointRef.current;
    if (!point) return;

    for (const button of choiceButtonRefs.current) {
      if (!button) continue;
      const width = button.offsetWidth;
      const height = button.offsetHeight;
      if (!width || !height) continue;

      const offsetParent = button.offsetParent as HTMLElement | null;
      const parentRect = offsetParent?.getBoundingClientRect();
      const left = (parentRect?.left ?? 0) - (offsetParent?.scrollLeft ?? 0) + (offsetParent?.clientLeft ?? 0) + button.offsetLeft;
      const top = (parentRect?.top ?? 0) - (offsetParent?.scrollTop ?? 0) + (offsetParent?.clientTop ?? 0) + button.offsetTop;
      const dx = point.x - (left + width / 2);
      const dy = point.y - (top + height / 2);
      const radiusX = Math.max(38, width * 0.9);
      const radiusY = Math.max(14, height * 0.8);
      const influence = Math.exp(-0.5 * ((dx / radiusX) ** 2 + (dy / radiusY) ** 2));

      button.style.setProperty('--welcome-choice-scale', (1 + influence * 0.36).toFixed(3));
      button.style.setProperty('--welcome-choice-lift', `${(-influence * 1.5).toFixed(2)}px`);
      button.style.zIndex = influence > 0.02 ? String(10 + Math.round(influence * 100)) : '';
    }
  };

  const handleQuickChoicePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    if (document.documentElement.getAttribute('data-reduced-motion') === 'true') {
      if (choiceLensFrameRef.current !== null) {
        window.cancelAnimationFrame(choiceLensFrameRef.current);
        choiceLensFrameRef.current = null;
      }
      resetQuickChoiceLens();
      return;
    }

    choiceLensPointRef.current = { x: event.clientX, y: event.clientY };
    if (choiceLensFrameRef.current !== null) return;
    choiceLensFrameRef.current = window.requestAnimationFrame(() => {
      choiceLensFrameRef.current = null;
      updateQuickChoiceLens();
    });
  };

  const handleQuickChoicePointerLeave = () => {
    if (choiceLensFrameRef.current !== null) {
      window.cancelAnimationFrame(choiceLensFrameRef.current);
      choiceLensFrameRef.current = null;
    }
    choiceLensPointRef.current = null;
    resetQuickChoiceLens();
  };

  useEffect(() => () => {
    if (choiceLensFrameRef.current !== null) {
      window.cancelAnimationFrame(choiceLensFrameRef.current);
    }
  }, []);

  // Check for holiday theme
  const holidayTheme = getHolidayTheme();
  const isChristmasSeason = holidayTheme === 'christmas';

  const isSigned = Boolean(hasLegalSignature);
  const showFreeCadOption = !hasActivePaidPlan;
  const isByokPlan = hasActivePaidPlan && activePlanId === 'byok';
  const workspaceLabel = isByokPlan ? 'Business CAD (BYOK)' : 'Business CAD';
  const workspaceActiveLabel = isByokPlan ? 'Business CAD (BYOK) Active' : 'Business CAD Active';
  const trialUsed = trialSnapshot?.used;

  const startFreeCad = () => {
    if (isSigned) {
      onStartBusinessCad?.();
      return;
    }
    if (trialAccepted) {
      onStartFreeCad?.();
      return;
    }
    setShowTrialStep(true);
    setActivePathDetail('free');
  };

  const startBusinessCad = () => {
    setShowTrialStep(false);
    onStartBusinessCad?.();
  };

  // One tap starts the chosen path. Touch devices used to require a second tap
  // here, which read as an unresponsive entry button on phones.
  const handlePathChoose = (path: 'free' | 'business') => {
    setActivePathDetail(path);
    if (path === 'free') startFreeCad();
    else startBusinessCad();
  };

  const closeTrialStep = () => {
    setShowTrialStep(false);
    setActivePathDetail(null);
  };

  const handleTrialStart = (record: TrialAcceptanceRecord) => {
    closeTrialStep();
    onTrialTermsAccepted?.(record);
  };

  const handleHomeClick = () => {
    if (onGoHome) {
      onGoHome();
    } else {
      onClose();
    }
  };

  const handleDeedDraftClick = () => {
    if (onOpenDeedUpload) {
      onOpenDeedUpload();
    } else {
      onClose();
    }
  };

  const handleChoiceClick = (choice: WelcomeChoice) => {
    if ('agent' in choice) {
      onSelectAgent?.(choice.agent);
      return;
    }
    if (choice.action === 'home') {
      handleHomeClick();
      return;
    }
    if (choice.action === 'deeds') {
      handleDeedDraftClick();
      return;
    }
    setMode('free-code');
  };

  useEffect(() => {
    if (!pricingRollout.teamPlan) return;
    trackEvent('team_waitlist_view', { surface: 'welcome' });
  }, []);

  const handleTeamWaitlist = async (event: React.FormEvent) => {
    event.preventDefault();
    const waitlistEmail = teamEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(waitlistEmail)) {
      setTeamError('Enter a valid work email');
      return;
    }
    if (!onJoinTeamWaitlist) {
      setTeamError('The waitlist is temporarily unavailable');
      return;
    }

    try {
      setTeamError(null);
      setTeamStatus('submitting');
      await Promise.resolve(onJoinTeamWaitlist({
        email: waitlistEmail,
        company: teamCompany.trim(),
        seatEstimate: Math.min(500, Math.max(5, teamSeats)),
        source: 'welcome',
      }));
      setTeamStatus('done');
      setTeamMessage("You're on the list. We'll email you when Team launches.");
      trackEvent('team_waitlist_submit', { seats: teamSeats });
    } catch (error) {
      setTeamStatus('idle');
      setTeamError(error instanceof Error ? error.message : 'Unable to join the waitlist');
    }
  };

  const handleRawReplayChoose = () => {
    if (onOpenRawReplay) onOpenRawReplay();
    else if (onSelectAgent) onSelectAgent(AgentType.RAW_REPLAY);
    else onClose();
  };

  const handleSampleProjectChoose = () => {
    if (onLaunchAgenticCad) onLaunchAgenticCad('sample');
    else onClose();
  };

  const campaignParams = () => {
    const campaign = getCampaignAttribution();
    return {
      ...(campaign.source ? { campaign_source: campaign.source } : {}),
      ...(campaign.medium ? { campaign_medium: campaign.medium } : {}),
      ...(campaign.campaign ? { campaign_name: campaign.campaign } : {}),
    };
  };

  // One delegated listener records every welcome destination, so a control only
  // needs data-welcome-click to show up in GA4. The big three, the quick choices
  // and the footer links then land in one event that can be compared directly.
  // Capture phase matters: the primary CTAs stop propagation on their own click
  // handlers, so a bubble-phase listener would never see them.
  const handleWelcomeClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const element = event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-welcome-click]')
      : null;
    if (!element) return;

    const params = {
      button: element.dataset.welcomeClick ?? '',
      button_label: element.dataset.welcomeLabel ?? '',
      button_group: element.dataset.welcomeGroup ?? '',
      welcome_mode: mode,
      signed: isSigned,
      ...campaignParams(),
    };
    trackEvent('welcome_click', params);
    beaconWelcomeClick(params);
  };

  // A backdrop click closes the card without choosing anything; the X already
  // reports itself as a welcome_click, so keep the two exits distinguishable.
  const handleBackdropClick = () => {
    trackEvent('welcome_dismiss', {
      method: 'backdrop',
      welcome_mode: mode,
      signed: isSigned,
      ...campaignParams(),
    });
    onClose();
  };

  return (
    <div
      onClick={handleBackdropClick}
      className={`fixed inset-0 z-[20000] flex items-center justify-center p-3 sm:p-4 md:p-6 overflow-y-auto animate-fade-in ${
        isChristmasSeason
          ? 'bg-gradient-to-b from-red-950/40 via-gray-950/85 to-green-950/40 backdrop-blur-md'
          : 'bg-gray-950/85 backdrop-blur-md'
      }`}
    >
      {/* Modal Dialog Card */}
      <div
        onClickCapture={handleWelcomeClick}
        onClick={e => e.stopPropagation()}
        className="bg-slate-950 border border-slate-700/80 rounded-xl shadow-[0_24px_70px_rgba(0,0,0,0.85)] max-w-3xl w-full flex flex-col my-auto max-h-[92vh] animate-modal-panel-fade-in-down light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-800 text-gray-200 relative overflow-hidden antialiased"
        style={{ fontFamily: "'Inter Variable', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" }}
      >
        {/* Subtle 2px Top Specular Line */}
        <div className="h-[2px] w-full bg-cyan-500/70 shrink-0" />

        {/* Subtle Architectural CAD Reticle Watermark */}
        <svg
          className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 text-cyan-400/[0.04] light-theme:text-cyan-700/[0.04]"
          viewBox="0 0 100 100"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="50" cy="50" r="42" stroke="currentColor" strokeWidth="0.6" strokeDasharray="3 2" />
          <circle cx="50" cy="50" r="28" stroke="currentColor" strokeWidth="0.6" />
          <circle cx="50" cy="50" r="14" stroke="currentColor" strokeWidth="0.6" />
          <line x1="0" y1="50" x2="100" y2="50" stroke="currentColor" strokeWidth="0.5" />
          <line x1="50" y1="0" x2="50" y2="100" stroke="currentColor" strokeWidth="0.5" />
        </svg>

        {/* Top Header */}
        <header className="relative flex items-center justify-between px-5 py-4 sm:px-7 sm:py-4 border-b border-slate-800/90 bg-slate-950 shrink-0 light-theme:bg-gray-50/80 light-theme:border-gray-200">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {mode !== 'main' && (
              <button
                type="button"
                onClick={() => setMode('main')}
                data-welcome-click="back_to_main"
                data-welcome-label="Back"
                data-welcome-group="navigation"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-300 bg-slate-900 hover:bg-slate-800 hover:text-white border border-slate-700 transition light-theme:bg-gray-200 light-theme:text-gray-700 light-theme:hover:bg-gray-300"
                title="Back to Welcome Destinations"
              >
                <span>&larr; Back</span>
              </button>
            )}

            <div className="flex items-baseline gap-3 min-w-0">
              <h1 className="shrink-0 whitespace-nowrap text-xl sm:text-2xl font-extrabold tracking-tighter text-white light-theme:text-gray-900">
                Land<span className="text-cyan-400">Surv</span><span className="text-green-400">.ai</span>
                <sup className="ml-0.5 text-[0.55em] font-medium leading-none tracking-normal text-gray-400 light-theme:text-gray-500">™</sup>
              </h1>
              <span className="hidden sm:inline-block text-slate-700 select-none" aria-hidden="true">/</span>
              <span className="hidden sm:inline-block text-xs font-semibold uppercase tracking-[0.14em] text-slate-400 light-theme:text-gray-500 truncate">
                AI Surveying &amp; Civil Agentic CAD Suite
              </span>
              <span className="font-mono text-[10px] sm:text-xs font-medium tracking-wide text-slate-500 light-theme:text-gray-500 whitespace-nowrap">
                v{version}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onClose}
              data-welcome-click="close"
              data-welcome-label="Close"
              data-welcome-group="navigation"
              className="p-1.5 sm:p-2 rounded-lg text-gray-400 hover:text-white hover:bg-slate-800 light-theme:hover:bg-gray-200 light-theme:hover:text-gray-900 transition"
              aria-label="Close Welcome Screen"
            >
              <XMarkIcon className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          </div>
        </header>

        {/* Content Body */}
        <main className="relative flex-1 p-5 sm:p-7 overflow-y-auto space-y-5">
          {/* ============================================================== */}
          {/* MODE 1: MAIN NAVIGATION HUB                                     */}
          {/* ============================================================== */}
          {mode === 'main' && (
            <div className="space-y-5">
              {blockNotice && (
                <div
                  role="status"
                  className="rounded-md border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-xs font-medium leading-relaxed text-cyan-200 light-theme:border-cyan-600 light-theme:bg-cyan-50 light-theme:text-cyan-900"
                >
                  {blockNotice}
                </div>
              )}

              {/* PRIMARY FEATURE CARD: Agentic CAD */}
              <div
                className="relative overflow-hidden rounded-lg border border-slate-800 bg-slate-900/60 p-5 sm:p-6 light-theme:bg-gray-50 light-theme:border-cyan-500"
                onPointerEnter={() => { descriptionHoveredRef.current = true; }}
                onPointerLeave={() => { descriptionHoveredRef.current = false; }}
              >
                <span className="absolute inset-y-0 left-0 w-1 bg-cyan-400" aria-hidden="true" />
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 pl-2">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <h3 className="text-lg sm:text-xl font-bold text-white light-theme:text-gray-900 tracking-tight">
                          Agentic CAD
                        </h3>
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-400/90 light-theme:text-cyan-700">
                          {hasActivePaidPlan ? workspaceActiveLabel : 'Free CAD Forever'}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMode('free-code');
                          }}
                          aria-label="Explore the landsurv-core Apache-2.0 open-source initiative"
                          data-welcome-click="landsurv_core"
                          data-welcome-label="landsurv-core · Apache-2.0"
                          data-welcome-group="link"
                          className="font-mono text-[10px] font-medium tracking-wide text-emerald-400/80 underline-offset-2 transition-colors hover:text-emerald-300 hover:underline light-theme:text-emerald-700"
                        >
                          landsurv-core · Apache-2.0
                        </button>
                      </div>
                      <p
                        ref={descriptionRef}
                        className="welcome-copy-scroll h-[5.5rem] max-w-lg overflow-y-auto pr-1 text-sm leading-relaxed text-slate-300 light-theme:text-gray-600"
                      >
                        {activePathDetail === 'free' && showFreeCadOption ? FREE_DETAIL_COPY
                          : activePathDetail === 'business' ? (isByokPlan ? BYOK_DETAIL_COPY : BUSINESS_DETAIL_COPY)
                          : activePathDetail === 'raw' ? RAW_REPLAY_DETAIL_COPY
                          : activePathDetail === 'sample' && showFreeCadOption ? FREE_CAD_DETAIL_COPY
                          : hasActivePaidPlan ? (isByokPlan ? BYOK_DETAIL_COPY : BUSINESS_DETAIL_COPY)
                          : DEFAULT_AGENTIC_COPY}
                      </p>
                    </div>

                    <div className="flex w-full shrink-0 flex-col items-stretch gap-1.5 md:w-[238px]">
                      {showFreeCadOption && (!isSigned ? (
                        <button
                          type="button"
                          onMouseEnter={() => setActivePathDetail('free')}
                          onMouseLeave={() => setActivePathDetail(null)}
                          onFocus={() => setActivePathDetail('free')}
                          onBlur={() => setActivePathDetail(null)}
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePathChoose('free');
                          }}
                          aria-label={`Start Free CAD trial. No signature required. 20 assistant questions.${typeof trialUsed === 'number' ? ` ${trialUsed} used.` : ''}`}
                          data-welcome-click="free_cad"
                          data-welcome-label="Free CAD"
                          data-welcome-group="primary_cta"
                          className="group/btn relative flex min-h-[2.35rem] w-full items-center justify-between gap-2 overflow-visible rounded-lg border border-cyan-400/60 bg-slate-950 px-3.5 py-2 text-left text-[13px] font-semibold text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_6px_22px_-4px_rgba(6,182,212,0.3)] transition-all hover:border-cyan-300 hover:bg-slate-900 light-theme:bg-slate-900 light-theme:text-white"
                        >
                          <span className="free-cad-chase" aria-hidden="true" />
                          <span>Free CAD</span>
                          <span className="text-cyan-400 transition-transform duration-200 group-hover/btn:translate-x-1" aria-hidden="true">&rarr;</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onMouseEnter={() => setActivePathDetail('sample')}
                          onMouseLeave={() => setActivePathDetail(null)}
                          onFocus={() => setActivePathDetail('sample')}
                          onBlur={() => setActivePathDetail(null)}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSampleProjectChoose();
                          }}
                          aria-label="Open Free CAD. Starts an empty project; all manual CAD tools, saving, and DXF export are included."
                          data-welcome-click="free_cad"
                          data-welcome-label="Free CAD"
                          data-welcome-group="primary_cta"
                          className="group/btn relative flex min-h-[2.35rem] w-full items-center justify-between gap-2 overflow-visible rounded-lg border border-cyan-400/60 bg-slate-950 px-3.5 py-2 text-left text-[13px] font-semibold text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_6px_22px_-4px_rgba(6,182,212,0.3)] transition-all hover:border-cyan-300 hover:bg-slate-900 light-theme:bg-slate-900 light-theme:text-white"
                        >
                          <span className="free-cad-chase" aria-hidden="true" />
                          <span>Free CAD</span>
                          <span className="text-cyan-400 transition-transform duration-200 group-hover/btn:translate-x-1" aria-hidden="true">&rarr;</span>
                        </button>
                      ))}

                      <button
                        type="button"
                        onMouseEnter={() => setActivePathDetail('raw')}
                        onMouseLeave={() => setActivePathDetail(null)}
                        onFocus={() => setActivePathDetail('raw')}
                        onBlur={() => setActivePathDetail(null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRawReplayChoose();
                        }}
                        aria-label="Open Raw Replay. Load a raw field record and reconstruct it in 3D."
                        data-welcome-click="raw_replay"
                        data-welcome-label="Raw Replay"
                        data-welcome-group="primary_cta"
                        className="group/btn relative flex min-h-[2.35rem] w-full items-center justify-between gap-2 overflow-visible rounded-lg border border-cyan-400/60 bg-slate-950 px-3.5 py-2 text-left text-[13px] font-semibold text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_6px_22px_-4px_rgba(6,182,212,0.3)] transition-all hover:border-cyan-300 hover:bg-slate-900 light-theme:bg-slate-900 light-theme:text-white"
                      >
                        <span
                          className="free-cad-chase"
                          aria-hidden="true"
                          style={{ '--free-cad-chase-delay': '2.4s' } as React.CSSProperties}
                        />
                        <span>Raw Replay</span>
                        <span className="shrink-0 text-cyan-400 transition-transform duration-200 group-hover/btn:translate-x-1" aria-hidden="true">&rarr;</span>
                      </button>

                      <button
                        type="button"
                        onMouseEnter={() => setActivePathDetail('business')}
                        onMouseLeave={() => setActivePathDetail(null)}
                        onFocus={() => setActivePathDetail('business')}
                        onBlur={() => setActivePathDetail(null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePathChoose('business');
                        }}
                        aria-label={
                          isByokPlan
                            ? 'Open Business CAD (BYOK). Bring your own AI provider key.'
                            : isSigned
                              ? 'Open Business CAD. Terms signed.'
                              : 'Open Business CAD. Review and sign the terms first.'
                        }
                        data-welcome-click="business_cad"
                        data-welcome-label={workspaceLabel}
                        data-welcome-group="primary_cta"
                        className={`group/btn relative flex min-h-[2.35rem] w-full items-center justify-between gap-2 overflow-visible rounded-lg border bg-slate-950 px-3.5 py-2 text-left text-[13px] font-semibold text-white transition-all hover:bg-slate-900 light-theme:bg-slate-900 light-theme:text-white ${
                          blockNotice
                            ? 'border-cyan-300 ring-2 ring-cyan-300/70 ring-offset-2 ring-offset-slate-950 light-theme:ring-offset-white'
                            : 'border-cyan-400/60 hover:border-cyan-300'
                        } shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_6px_22px_-4px_rgba(6,182,212,0.3)]`}
                      >
                        <span
                          className="free-cad-chase"
                          aria-hidden="true"
                          style={{ '--free-cad-chase-delay': '4.8s' } as React.CSSProperties}
                        />
                        <span>{workspaceLabel}</span>
                        <span className="text-cyan-400 transition-transform duration-200 group-hover/btn:translate-x-1" aria-hidden="true">&rarr;</span>
                      </button>

                      {pricingRollout.teamPlan && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowTeamWaitlist((open) => !open);
                          }}
                          aria-expanded={showTeamWaitlist}
                          aria-label="Team waitlist — coming soon"
                          data-welcome-click="team_waitlist"
                          data-welcome-label="Team waitlist"
                          data-welcome-group="primary_cta"
                          className="group/btn relative flex min-h-[2.35rem] w-full items-center justify-between gap-2 overflow-visible rounded-lg border border-cyan-400/60 bg-slate-950 px-3.5 py-2 text-left text-[13px] font-semibold text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_6px_22px_-4px_rgba(6,182,212,0.3)] transition-all hover:border-cyan-300 hover:bg-slate-900 light-theme:bg-slate-900 light-theme:text-white"
                        >
                          <span
                            className="free-cad-chase"
                            aria-hidden="true"
                            style={{ '--free-cad-chase-delay': '7.2s' } as React.CSSProperties}
                          />
                          <span className="flex items-center gap-2">
                            Team
                            <span className="font-mono text-[8.5px] font-semibold uppercase tracking-[0.12em] text-violet-300/90">
                              Coming soon
                            </span>
                          </span>
                          <span className="text-violet-300 transition-transform duration-200 group-hover/btn:translate-x-1" aria-hidden="true">&rarr;</span>
                        </button>
                      )}

                      {hasExistingPoints && isSigned && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onLaunchAgenticCad?.('existing');
                          }}
                          data-welcome-click="continue_existing"
                          data-welcome-label="Continue with existing points"
                          data-welcome-group="primary_cta"
                          className="text-xs font-medium text-cyan-300/90 hover:text-cyan-200 underline-offset-4 hover:underline transition-colors light-theme:text-cyan-700"
                        >
                          Continue with {existingPointCount} existing point{existingPointCount !== 1 ? 's' : ''} &rarr;
                        </button>
                      )}
                  </div>
                </div>
              </div>

              {/* TEAM WAITLIST: opened from the Team button in the Agentic CAD stack. */}
              {pricingRollout.teamPlan && showTeamWaitlist && (
                <form
                  onSubmit={handleTeamWaitlist}
                  className="relative overflow-hidden rounded-lg border border-violet-400/25 bg-violet-400/[0.04] p-4 pl-5 sm:p-5 light-theme:bg-violet-50 light-theme:border-violet-300"
                >
                <span className="absolute inset-y-0 left-0 w-1 bg-violet-400/70" aria-hidden="true" />
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <h3 className="text-base font-bold tracking-tight text-white light-theme:text-gray-900">Team</h3>
                      <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-violet-300/90 light-theme:text-violet-700">
                        Coming soon
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12.5px] font-semibold text-slate-200 light-theme:text-gray-800">
                      5+ seats · $45/seat/mo
                    </p>
                    <p className="mt-0.5 max-w-md text-[11.5px] leading-relaxed text-slate-400 light-theme:text-gray-600">
                      Shared standards and a shared inference pool are coming soon.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTeamWaitlist(false)}
                    className="shrink-0 rounded-md border border-violet-400/50 bg-slate-950 px-3 py-1.5 text-[11px] font-semibold text-violet-100 transition-colors hover:border-violet-300 hover:bg-slate-900 light-theme:bg-white light-theme:text-violet-800"
                  >
                    Close
                  </button>
                </div>

                <div className="mt-3 border-t border-violet-400/20 pt-3">
                  {teamStatus === 'done' ? (
                      <p role="status" className="text-[11.5px] font-semibold text-emerald-300 light-theme:text-emerald-700">
                        {teamMessage}
                      </p>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          <input
                            type="email"
                            aria-label="Work email"
                            required
                            value={teamEmail}
                            onChange={(event) => setTeamEmail(event.target.value)}
                            placeholder="you@company.com"
                            className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-slate-600 focus:border-violet-400/70 focus:outline-none light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
                          />
                          <input
                            type="text"
                            aria-label="Company"
                            value={teamCompany}
                            onChange={(event) => setTeamCompany(event.target.value)}
                            placeholder="Company (optional)"
                            className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-slate-600 focus:border-violet-400/70 focus:outline-none light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
                          />
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <label htmlFor="welcomeTeamSeats" className="text-[10.5px] text-slate-400 light-theme:text-gray-600">
                            Seats:
                          </label>
                          <input
                            id="welcomeTeamSeats"
                            type="number"
                            min={5}
                            max={500}
                            step={1}
                            value={teamSeats}
                            onChange={(event) => setTeamSeats(Number(event.target.value) || 5)}
                            className="w-16 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white focus:border-violet-400/70 focus:outline-none light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-900"
                          />
                          <span className="text-[10px] text-slate-500">5–500 · no payment required</span>
                          <button
                            type="submit"
                            disabled={teamStatus === 'submitting'}
                            className="ml-auto rounded-md border border-violet-400/50 bg-violet-400/10 px-3 py-1.5 text-[11px] font-semibold text-violet-100 transition-colors hover:border-violet-300 hover:bg-violet-400/20 disabled:border-slate-800 disabled:text-slate-600"
                          >
                            {teamStatus === 'submitting' ? 'Joining…' : 'Join the waitlist'}
                          </button>
                        </div>
                        {teamError && <p role="alert" className="mt-1.5 text-[10.5px] text-rose-300">{teamError}</p>}
                      </>
                    )}
                </div>
              </form>
              )}

              {/* QUICK CHOICES: compact destinations */}
              <div
                ref={choiceGroupRef}
                role="group"
                aria-label="Quick choices"
                onPointerEnter={handleQuickChoicePointerMove}
                onPointerMove={handleQuickChoicePointerMove}
                onPointerLeave={handleQuickChoicePointerLeave}
                className="isolate flex flex-wrap gap-1.5"
              >
                {WELCOME_CHOICES.map((choice, index) => {
                  const color = choiceColor(choice);
                  return (
                    <button
                      key={choice.label}
                      ref={(node) => { choiceButtonRefs.current[index] = node; }}
                      type="button"
                      title={choice.label}
                      onClick={() => handleChoiceClick(choice)}
                      data-welcome-click={welcomeClickId('quick', choice.label)}
                      data-welcome-label={choice.label}
                      data-welcome-group="quick_choice"
                      style={{
                        borderColor: `${color}55`,
                        flex: '1 1 6.25rem',
                        transform: 'translateY(var(--welcome-choice-lift, 0px)) scale(var(--welcome-choice-scale, 1))',
                        animationDelay: playChoiceWave ? `${index * 60}ms` : undefined,
                      }}
                      className={`group relative flex min-h-7 min-w-0 items-center justify-between gap-1.5 overflow-hidden rounded-md border bg-slate-900/45 py-0.5 pl-2.5 pr-2 text-left text-[10.5px] font-semibold text-white transition-all duration-150 will-change-transform hover:bg-slate-900/80 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 light-theme:bg-gray-50 light-theme:text-gray-900 light-theme:hover:bg-gray-100${playChoiceWave ? ' welcome-choice-wave' : ''}`}
                    >
                      <span
                        className="absolute inset-y-0 left-0 w-0.5"
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{choice.label}</span>
                      <span
                        className="shrink-0 text-[10px] font-semibold transition-transform duration-150 group-hover:translate-x-0.5"
                        style={{ color }}
                        aria-hidden="true"
                      >
                        &rarr;
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* MODE 2: FREE CODE (OPEN SOURCE)                                 */}
          {/* ============================================================== */}
          {mode === 'free-code' && (
            <div className="space-y-5 animate-fade-in">
              <div className="space-y-1">
                <h3 className="text-xl font-semibold tracking-tight text-white light-theme:text-gray-900 flex items-center gap-2">
                  Open Source
                  <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 light-theme:text-emerald-700">Apache-2.0</span>
                </h3>
                <p className="text-sm text-gray-400 light-theme:text-gray-600 max-w-xl">
                  The core of LandSurv.ai is open source, free to use, study, and build on.
                </p>
              </div>

              {/* SPLIT CONTAINER: 2 Columns */}
              <div className="grid grid-cols-1 gap-5 items-stretch max-w-xl">
                {/* LEFT COLUMN: Open Source GitHub repo */}
                <div className="rounded-lg border border-gray-700 bg-gray-800/50 p-5 flex flex-col justify-between space-y-4 light-theme:bg-gray-50 light-theme:border-gray-200">
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-base font-semibold text-white light-theme:text-gray-900">
                          landsurv-core
                        </h4>
                        <span className="text-xs text-gray-400">Public on GitHub</span>
                      </div>
                      <a
                        href="https://www.apache.org/licenses/LICENSE-2.0"
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Read the Apache License 2.0"
                        data-welcome-click="apache_license"
                        data-welcome-label="Apache-2.0"
                        data-welcome-group="link"
                        className="px-2 py-0.5 rounded text-[11px] font-medium bg-gray-700/60 text-gray-300 hover:text-white hover:border-gray-400 border border-gray-600 transition-colors light-theme:bg-gray-200 light-theme:text-gray-700 light-theme:border-gray-300"
                      >
                        Apache-2.0
                      </a>
                    </div>

                    <div className="space-y-2 text-sm text-gray-300 light-theme:text-gray-700 leading-relaxed">
                      <p>
                        landsurv-core is free and open-source software (FOSS), usable for personal or commercial work at no cost. It includes the COGO/coordinate-geometry engine, boundary closure, DXF I/O, contouring/TIN, the CAD drawing canvas, point editor, and CAD Manager — runnable entirely locally with your own AI provider key (Gemini, OpenAI, Anthropic, or xAI).
                      </p>
                      <p>
                        The source code is public now — read exactly how it works, adapt it to your own workflow, and contribute improvements back to the community.
                      </p>
                      <p>
                        Released under the permissive Apache 2.0 license, which lets you use, modify, and distribute the software, including in commercial products, with very few restrictions.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2">
                    <a
                      href="https://github.com/LandSurvAi/landsurv-core"
                      target="_blank"
                      rel="noopener noreferrer"
                      data-welcome-click="github_core"
                      data-welcome-label="View on GitHub"
                      data-welcome-group="link"
                      className="w-full py-2.5 px-4 rounded-md font-semibold text-sm text-white bg-emerald-600 hover:bg-emerald-500 shadow-md shadow-emerald-900/40 transition-colors flex items-center justify-center"
                    >
                      View on GitHub
                    </a>
                  </div>
                </div>

                {/* RIGHT COLUMN: donation card, hidden until LSAI Inc. has a business payment profile */}
                {SHOW_PERSONAL_DONATION_CARD && (
                <div className="rounded-lg border border-gray-700 bg-gray-800/50 p-4 sm:p-5 flex flex-col items-center justify-between gap-3 light-theme:bg-gray-50 light-theme:border-gray-200">
                  <div className="text-center space-y-1">
                    <h4 className="text-base font-semibold text-white light-theme:text-gray-900">
                      Support the project
                    </h4>
                    <p className="text-sm text-gray-400 light-theme:text-gray-600 max-w-xs">
                      LandSurv.ai is built independently. If it saves you time, you can chip in with Zelle.
                    </p>
                  </div>

                  <div className="w-full max-w-xs" style={{ perspective: '1000px' }}>
                    {/* 3.5 turns lands on the back face; both faces share one grid cell so height fits the taller one */}
                    <div
                      className="grid"
                      style={{
                        transformStyle: 'preserve-3d',
                        transition: 'transform 1400ms cubic-bezier(0.22, 0.8, 0.3, 1)',
                        transform: zelleRevealed ? 'rotateY(1260deg)' : 'rotateY(0deg)',
                      }}
                    >
                      {/* Front: coin button */}
                      <button
                        type="button"
                        onClick={() => setZelleRevealed(true)}
                        aria-expanded={zelleRevealed}
                        tabIndex={zelleRevealed ? -1 : 0}
                        data-welcome-click="donate_zelle"
                        data-welcome-label="Support open source"
                        data-welcome-group="link"
                        className="[grid-area:1/1] flex flex-col items-center justify-center gap-4 rounded-xl border border-gray-700 hover:border-amber-400/60 bg-gray-900/60 p-6 text-center transition-colors light-theme:bg-white light-theme:border-gray-300"
                        style={{ backfaceVisibility: 'hidden' }}
                      >
                        <span className="flex items-center justify-center w-24 h-24 rounded-full bg-amber-400 ring-4 ring-amber-300/30 text-5xl font-bold text-amber-900 shadow-lg">
                          $
                        </span>
                        <span className="text-sm font-semibold text-white light-theme:text-gray-900 leading-snug">
                          Click here to support open source software
                        </span>
                      </button>

                      {/* Back: Zelle card */}
                      <div
                        className="[grid-area:1/1] bg-white text-gray-900 rounded-xl p-4 shadow-lg flex flex-col items-center text-center"
                        style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                        aria-hidden={!zelleRevealed}
                      >
                        <h4 className="text-lg sm:text-xl font-extrabold text-[#7414CA] tracking-tight">
                          Send Money with Zelle<span className="text-xs">®</span>
                        </h4>
                        <p className="text-base sm:text-lg font-bold text-gray-900 mt-2">
                          Michael Sersen
                        </p>

                        {/* The personal Zelle QR image was removed from public/ because it
                            was fetchable by anyone. Add a business payment QR here before
                            re-enabling this card. */}

                        {/* Zelle Logo Style */}
                        <div className="mt-1 flex items-center justify-center">
                          <span className="text-[#7414CA] font-extrabold text-2xl tracking-tighter">
                            żelle<span className="text-xs align-top">®</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-gray-400 light-theme:text-gray-500 text-center max-w-xs">
                    Contributions go directly toward new features and upkeep. Thank you.
                  </p>
                </div>
                )}
              </div>
            </div>
          )}
        </main>

        {/* Footer Bar */}
        <footer className="px-4 py-3 sm:px-6 sm:py-3.5 bg-gray-950/40 border-t border-gray-800 shrink-0 light-theme:bg-gray-50 light-theme:border-gray-200">
          {mode === 'main' ? (
            <>
            <div className="flex w-full flex-col overflow-hidden rounded-md border border-slate-700/70 bg-slate-950/35 md:flex-row md:items-stretch light-theme:border-gray-300 light-theme:bg-white">
              <nav
                aria-label="Site links"
                hidden={isPhoneFooter && !footerLinksOpen}
                className={`grid min-w-0 flex-1 grid-cols-2 ${
                  isPhoneFooter && footerLinksOpen
                    ? 'order-3 border-t border-slate-700/70 light-theme:border-gray-200'
                    : ''
                }`}
              >
                {FOOTER_SITE_LINKS.map((link, index) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-welcome-click={welcomeClickId('footer', link.label)}
                    data-welcome-label={link.label}
                    data-welcome-group="footer"
                    className={`${FOOTER_LINK_CLASS} ${index % 2 === 0 ? 'border-r' : ''} ${index < 2 ? 'border-b' : ''}`}
                  >
                    {link.label}
                  </a>
                ))}
                {onOpenTutorials && (
                  <button
                    type="button"
                    onClick={() => onOpenTutorials('welcome_footer')}
                    data-welcome-click="footer_tutorials_guides"
                    data-welcome-label="Tutorials & Guides"
                    data-welcome-group="footer"
                    className={`${FOOTER_LINK_CLASS} col-span-2 border-t`}
                  >
                    Tutorials &amp; Guides
                  </button>
                )}
              </nav>

              {/* Community links — equal center column with crisp rules on both sides */}
              <div
                className={`flex items-center justify-center bg-slate-900/30 light-theme:bg-gray-50 ${
                  isPhoneFooter
                    ? 'order-1 gap-3 border-b border-slate-700/70 px-4 py-1.5 light-theme:border-gray-200'
                    : 'gap-4 border-y border-slate-700/70 px-5 py-2 md:flex-1 md:basis-0 md:gap-3 md:border-x md:border-y-0 light-theme:border-gray-200'
                }`}
              >
                <a
                  href="https://www.youtube.com/@LandSurvAI"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-welcome-click="social_youtube"
                  data-welcome-label="YouTube"
                  data-welcome-group="social"
                  className="rounded-md p-1.5 text-red-500 transition-all hover:scale-110 hover:text-red-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70"
                  title="Watch tutorials on YouTube"
                  aria-label="LandSurv.ai on YouTube"
                >
                  <YouTubeIcon className="w-5 h-5" />
                </a>
                <a
                  href="https://www.facebook.com/profile.php?id=61583326114422"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-welcome-click="social_facebook"
                  data-welcome-label="Facebook"
                  data-welcome-group="social"
                  className="rounded-md p-1.5 text-[#1877F2] transition-all hover:scale-110 hover:text-[#4a9bff] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70"
                  title="Join our Facebook community"
                  aria-label="LandSurv.ai on Facebook"
                >
                  <FacebookIcon className="w-5 h-5" />
                </a>
                <a
                  href="https://www.linkedin.com/in/michael-sersen-b710a2320/"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-welcome-click="social_linkedin"
                  data-welcome-label="LinkedIn"
                  data-welcome-group="social"
                  className="rounded-md p-1.5 text-[#0A66C2] transition-all hover:scale-110 hover:text-[#3b8fd6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70"
                  title="Connect with Michael Sersen on LinkedIn"
                  aria-label="Michael Sersen on LinkedIn"
                >
                  <LinkedInIcon className="w-5 h-5" />
                </a>
                <a
                  href="https://github.com/LandSurvAi/landsurv-core"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-welcome-click="social_github"
                  data-welcome-label="GitHub"
                  data-welcome-group="social"
                  className="rounded-md p-1.5 text-gray-300 transition-all hover:scale-110 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 light-theme:text-gray-700 light-theme:hover:text-gray-900"
                  title="View the open-source landsurv-core project on GitHub"
                  aria-label="landsurv-core on GitHub"
                >
                  <GitHubIcon className="w-5 h-5" />
                </a>
              </div>

              {isPhoneFooter && (
                <button
                  type="button"
                  onClick={() => setFooterLinksOpen((open) => !open)}
                  aria-expanded={footerLinksOpen}
                  className="order-2 flex min-h-9 w-full items-center justify-center gap-1.5 px-4 py-2 text-[11px] font-semibold tracking-[0.01em] text-slate-300 transition-colors hover:bg-slate-800/50 hover:text-white focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-cyan-400/70 light-theme:text-gray-700 light-theme:hover:bg-gray-100 light-theme:hover:text-gray-900"
                >
                  <span>Compliance</span>
                  <ChevronDownIcon
                    className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${footerLinksOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              )}

              <nav
                aria-label="Policy and standards links"
                hidden={isPhoneFooter && !footerLinksOpen}
                className={`grid min-w-0 flex-1 grid-cols-2 ${
                  isPhoneFooter && footerLinksOpen
                    ? 'order-4 border-t border-slate-700/70 light-theme:border-gray-200'
                    : ''
                }`}
              >
                {FOOTER_POLICY_LINKS.map((link, index) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-welcome-click={welcomeClickId('footer', link.label)}
                    data-welcome-label={link.label}
                    data-welcome-group="footer"
                    className={`${FOOTER_LINK_CLASS} ${index % 2 === 0 ? 'border-r' : ''} ${index < 4 ? 'border-b' : ''}`}
                  >
                    {link.label}
                  </a>
                ))}
              </nav>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[10px] font-medium tracking-[0.02em] text-slate-500 light-theme:text-gray-500">
              <span>© {COPYRIGHT_YEAR} LandSurv.ai™</span>
              {COMPANY_FORMATION_CONFIRMED && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>A product of {COMPANY_LEGAL_NAME} · {COMPANY_JURISDICTION}</span>
                </>
              )}
            </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => setMode('main')}
                data-welcome-click="back_to_welcome"
                data-welcome-label="Back to Welcome"
                data-welcome-group="navigation"
                className="px-4 py-2 font-semibold text-xs sm:text-sm text-gray-300 hover:text-white bg-gray-700/60 hover:bg-gray-700 rounded-lg transition light-theme:bg-gray-200 light-theme:text-gray-800 light-theme:hover:bg-gray-300"
              >
                Back to Welcome
              </button>
            </div>
          )}
        </footer>
      </div>
      <FreeCadNoSignatureGate
        isOpen={showTrialStep}
        onClose={closeTrialStep}
        onAccepted={handleTrialStart}
      />
    </div>
  );
};

export default WelcomeScreen;
