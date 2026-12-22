import React, { useEffect, useState } from 'react';
import '@fontsource-variable/inter';
import { BrainCircuitIcon, GitHubIcon } from '../icons';
import { APP_VERSION } from '../../utils/appVersion';
import { RAW_REPLAY_APP_URL } from '../../services/rawReplayLaunch';
const LANDSURV_CORE = 'https://github.com/LandSurvAi/landsurv-core';
const GITHUB_ISSUES = `${LANDSURV_CORE}/issues`;
const GITHUB_RELEASES = `${LANDSURV_CORE}/releases`;

// Imported through Vite instead of public/. The hashed asset URL is part of the
// build, so the screenshots resolve on every deployment, not only in dev.
const WORKSPACE_SHOT = new URL('../../assets/raw-replay/raw-replay-workspace.png', import.meta.url).href;
const SCENE_PANEL_SHOT = new URL('../../assets/raw-replay/raw-replay-scene-panel.png', import.meta.url).href;
// The demo lives in the Playback panel and opens in a larger player.
const DEMO_VIDEO = new URL('../../assets/raw-replay/raw-replay-demo.mp4', import.meta.url).href;

type PageShot = {
  src: string;
  label: string;
  alt: string;
  caption: string;
  width: number;
  height: number;
};

const SETUP_MANAGER_SHOT: PageShot = {
  src: new URL('../../assets/raw-replay/raw-replay-setup-manager.png', import.meta.url).href,
  label: 'Setup Manager and synchronized views',
  alt: 'Raw Replay Setup Manager beside the 3D total-station setup and 2D satellite survey plan, showing equipment assignments, setup statistics and labeled field shots.',
  caption: 'Setup Manager, the 3D setup and the 2D plan in one replay. Equipment assignments and setup statistics stay in view.',
  width: 1839,
  height: 942,
};

const TOTAL_STATION_SHOT: PageShot = {
  src: new URL('../../assets/raw-replay/raw-replay-total-station.png', import.meta.url).href,
  label: 'Total-station setup in 3D',
  alt: 'Raw Replay total station on a tripod over the surveyed surface, synchronized with the labeled 2D survey plan.',
  caption: 'A total-station setup rebuilt in 3D. The tripod, occupied point, sight geometry and active shot align with the 2D plan.',
  width: 1446,
  height: 948,
};

const QUARRY_SPLIT_SHOT: PageShot = {
  src: new URL('../../assets/raw-replay/raw-replay-quarry-split-view.png', import.meta.url).href,
  label: 'Quarry field record in split view',
  alt: 'Raw Replay split view of a quarry survey: the 3D terrain with the survey trace on the left, the labeled 2D satellite plan with setup markers on the right, and the Setup Manager and transport across the bottom.',
  caption: 'A quarry field record in split view: the survey trace over the 3D surface, the labeled 2D satellite plan, and the Setup Manager and transport in one replay.',
  width: 1845,
  height: 947,
};

const EYE_LEVEL_SHOT: PageShot = {
  src: new URL('../../assets/raw-replay/raw-replay-eye-level-vegetation.png', import.meta.url).href,
  label: 'Eye-level scene with vegetation and wildlife',
  alt: 'Raw Replay free-fly view at eye level through tall grass and wildflowers with birds overhead; a survey pole and sight line rise above the vegetation, and the sky, GNSS, active-shot label and layer toggles stay visible.',
  caption: 'Free flight drops to eye level: tall grass, wildflowers and passing birds, with the sky, GNSS status and active shot label still on screen.',
  width: 844,
  height: 808,
};

const VIEW_CUBE_SHOT: PageShot = {
  src: new URL('../../assets/raw-replay/raw-replay-view-cube-controls.png', import.meta.url).href,
  label: 'View cube and camera HUD',
  alt: 'Raw Replay view cube with its camera controls: perspective toggle, orbit, free-fly, sky time, sun and moon presets, focus and undo/redo.',
  caption: 'The view cube and camera HUD: perspective or orthographic, orbit and free-fly, sky day/night presets, focus and undo/redo.',
  width: 254,
  height: 227,
};

// Interface-only crops. These show the controls themselves rather than a
// staged survey scene, so each feature section can point at the exact rail.
const LIVE_2D_SHOT: PageShot = {
  src: new URL('../../assets/raw-replay/raw-replay-live-2d-canvas.png', import.meta.url).href,
  label: 'Live 2D canvas controls',
  alt: 'Raw Replay Live 2D Canvas panel with Follow active shot enabled and TIN surface and Surface lines toggles.',
  caption: 'Live 2D Canvas: follow the active shot, drape the TIN surface and show surface lines in the 2D plan.',
  width: 440,
  height: 100,
};

const SHOTS_TAB_SHOT: PageShot = {
  src: new URL('../../assets/raw-replay/raw-replay-shots-tab.png', import.meta.url).href,
  label: 'Shots tab and Setup Manager',
  alt: 'Raw Replay Shots tab with Instrument Setups listed by setup and shot count above the searchable Field Observations list.',
  caption: 'The Shots tab: instrument setups with their shot counts, then the searchable field observation index.',
  width: 386,
  height: 745,
};

const SCENE_TOOLS_SHOT: PageShot = {
  src: new URL('../../assets/raw-replay/raw-replay-scene-tools.png', import.meta.url).href,
  label: '3D Scene Tools',
  alt: 'Raw Replay 3D Scene Tools panel with Select/Inspect, Orbit, Pan, Measure, Place Point and 3D Line buttons.',
  caption: '3D Scene Tools: inspect, orbit, pan, measure, place a point or draw a 3D line without leaving the replay.',
  width: 440,
  height: 165,
};

const SCENE_LAYERS_SHOT: PageShot = {
  src: new URL('../../assets/raw-replay/raw-replay-scene-layers.png', import.meta.url).href,
  label: '3D Scene Layers',
  alt: 'Raw Replay 3D Scene Layers panel with independent toggles for survey trace, project linework, TIN terrain, wireframe, contours, sight rays, traverse, base tower, grid, vegetation, canopies and wildlife.',
  caption: '3D Scene Layers: each trace, terrain, annotation, vegetation and wildlife layer has its own toggle.',
  width: 440,
  height: 245,
};

const TERRAIN_CONTROLS_SHOT: PageShot = {
  src: new URL('../../assets/raw-replay/raw-replay-terrain-controls.png', import.meta.url).href,
  label: 'Terrain and vegetation controls',
  alt: 'Raw Replay Terrain & Vegetation panel with vegetation source, vertical exaggeration and the Open Surface Review button.',
  caption: 'Terrain & Vegetation: choose the vegetation source, set vertical exaggeration and open Surface Review.',
  width: 440,
  height: 216,
};

const CAMERA_CONTROLS_SHOT: PageShot = {
  src: new URL('../../assets/raw-replay/raw-replay-camera-controls.png', import.meta.url).href,
  label: 'Camera, instrument and transparency controls',
  alt: 'Raw Replay Camera, Instrument & Transparency panel showing Follow Active Pole tracking, auto-follow zoom and instrument model.',
  caption: 'Camera, Instrument & Transparency: follow the active pole, set auto-follow zoom and choose the instrument model.',
  width: 440,
  height: 156,
};

const QUICK_CHOICES: Array<{ label: string; href: string; color: string }> = [
  { label: 'Formats', href: '#formats', color: '#22d3ee' },
  { label: '2D Plan', href: '#views', color: '#34d399' },
  { label: '3D Scene', href: '#scene', color: '#60a5fa' },
  { label: 'Transport', href: '#transport', color: '#fbbf24' },
  { label: 'Shots', href: '#shots', color: '#a78bfa' },
  { label: 'Equipment', href: '#equipment', color: '#f472b6' },
  { label: 'GNSS / NTRIP', href: '#gnss', color: '#2dd4bf' },
  { label: 'Terrain', href: '#terrain', color: '#84cc16' },
  { label: 'Summary', href: '#summary', color: '#67e8f9' },
  { label: 'QA', href: '#qa', color: '#fb923c' },
  { label: 'Sky & Weather', href: '#sky', color: '#818cf8' },
  { label: 'Layers', href: '#layers', color: '#38bdf8' },
  { label: 'Style', href: '#style', color: '#c084fc' },
  { label: 'Free-Fly', href: '#camera', color: '#f87171' },
  { label: 'Import', href: '#import', color: '#4ade80' },
  { label: 'FAQ', href: '#faq', color: '#facc15' },
];

const SCENE_LAYERS = [
  'Survey trace', 'Project linework', 'Traverse path', 'Sight rays', 'TIN terrain',
  'TIN wireframe', 'Contour lines', 'Base tower', 'CAD grid', 'Vegetation',
  'Tree canopies', 'Wildlife', 'Surface lines',
];

const FAQ_ITEMS: Array<{ question: string; answer: string }> = [
  {
    question: 'Which raw survey formats can Raw Replay open?',
    answer: 'RW5 is the primary format. Raw Replay also opens TDS / Survey Pro (.fbk), legacy RAW point dumps, Leica GSI, and simple text survey exports (.txt).',
  },
  {
    question: 'Does Raw Replay change my coordinates?',
    answer: 'No. The field record is parsed deterministically and replayed exactly as recorded. Nothing enters the project until you explicitly choose Add to project, and that import is undoable.',
  },
  {
    question: 'Is the replay TIN a design surface?',
    answer: 'No. It is a field-review surface for checking the observations. For design or machine-control work, build the terrain from contours, breaklines, and surveyed control after import.',
  },
  {
    question: 'Does Raw Replay use AI to read the file?',
    answer: 'No. Parsing, the replay, and the Summary run without AI inference. There is no chatbot in the replay view. The separate LSAI assistant is optional, and only assistant answers are metered.',
  },
  {
    question: 'Is Raw Replay really free?',
    answer: 'Yes. Loading a file, scrubbing the survey, exploring the 3D scene, and reading or printing the Summary cost nothing. Raw Replay is free forever; only optional LSAI assistant inference is metered.',
  },
];

const Panel: React.FC<{
  id: string;
  eyebrow: string;
  title: string;
  children: React.ReactNode;
  accent?: string;
  mirrored?: boolean;
}> = ({
  id,
  eyebrow,
  title,
  children,
  accent = '#22d3ee',
  mirrored: mirroredOverride,
}) => {
  // Alternate the accent rail: 01, 03, 05… stay left; 02, 04, 06… mirror to
  // the right edge and right-justify their copy, lists, pills and figures.
  // A panel moved to the other column can opt out with mirrored={false}.
  const panelNumber = Number.parseInt(eyebrow, 10);
  const mirrored = mirroredOverride ?? (Number.isFinite(panelNumber) && panelNumber % 2 === 0);

  return (
    <section
      id={id}
      className={`relative scroll-mt-4 overflow-hidden rounded-lg border border-slate-800 bg-slate-900/60 p-4 light-theme:border-gray-300 light-theme:bg-gray-50 sm:p-5 xl:min-w-0 xl:scroll-mt-[26rem] ${
        mirrored
          ? 'pr-5 text-right sm:pr-6 [&_.panel-list_li]:flex-row-reverse [&_.panel-pills]:justify-end [&_figure]:ml-auto [&_figure]:mr-0'
          : 'pl-5 sm:pl-6'
      }`}
    >
      <span
        className={`absolute inset-y-0 w-1 ${mirrored ? 'right-0' : 'left-0'}`}
        style={{ backgroundColor: accent }}
        aria-hidden="true"
      />
      <p className="font-mono text-[9px] font-semibold uppercase tracking-[0.18em]" style={{ color: accent }}>
        {eyebrow}
      </p>
      <h3 className="mt-0.5 text-base font-bold tracking-tight text-white light-theme:text-gray-900 sm:text-lg">{title}</h3>
      <div className="mt-2 text-sm leading-6 text-slate-300 light-theme:text-gray-600">{children}</div>
    </section>
  );
};

const LEFT_COLUMN_OVERRIDES = new Set(['qa', 'settings']);

const PanelMasonry: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const panels = React.Children.toArray(children).filter(
    (child): child is React.ReactElement<{ id?: string }> => React.isValidElement(child)
  );

  // The even-numbered cards are much taller. Keep the default alternating
  // columns, but pull QA and Settings into the left column so both columns
  // finish together at the bottom. The wrappers use CSS order on narrow
  // screens so the visual reading order remains 01, 02, 03…
  const columnForPanel = (panel: React.ReactElement<{ id?: string }>, index: number) =>
    panel.props.id && LEFT_COLUMN_OVERRIDES.has(panel.props.id) ? 0 : index % 2;

  return (
    <div className="flex flex-col gap-3 xl:grid xl:grid-cols-2 xl:items-start xl:gap-3">
      {[0, 1].map(column => (
        <div key={column} className="contents xl:flex xl:flex-col xl:gap-3">
          {panels.map((panel, index) =>
            columnForPanel(panel, index) === column ? (
              <div key={index} style={{ order: index }} className="min-w-0">
                {panel}
              </div>
            ) : null
          )}
        </div>
      ))}
    </div>
  );
};

const DotList: React.FC<{ items: string[]; color?: string }> = ({ items, color = '#22d3ee' }) => (
  <ul className="panel-list mt-2.5 space-y-1.5">
    {items.map(item => (
      <li key={item} className="flex gap-2">
        <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
        <span>{item}</span>
      </li>
    ))}
  </ul>
);

const ShotPreview: React.FC<{
  shot: PageShot;
  accent: string;
  onOpen: (shot: PageShot) => void;
  maxWidthClassName?: string;
}> = ({
  shot,
  accent,
  onOpen,
  maxWidthClassName = 'max-w-[420px]',
}) => (
  <figure className={`mx-auto mt-3 w-full ${maxWidthClassName}`}>
    <button
      type="button"
      onClick={() => onOpen(shot)}
      className="group relative block w-full overflow-hidden rounded-md border border-slate-800 bg-slate-950 text-left transition-colors hover:border-cyan-400/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 light-theme:border-gray-300"
      aria-label={`Enlarge screenshot: ${shot.label}`}
      aria-haspopup="dialog"
    >
      <img
        src={shot.src}
        alt={shot.alt}
        width={shot.width}
        height={shot.height}
        loading="lazy"
        decoding="async"
        className="block h-auto w-full"
      />
      <span
        className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded border bg-slate-950/90 px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-[0.12em] text-white shadow"
        style={{ borderColor: `${accent}99` }}
      >
        Enlarge <span aria-hidden="true">⤢</span>
      </span>
    </button>
    <figcaption className="mt-1.5 text-center text-[10px] leading-4 text-slate-500 light-theme:text-gray-500">
      {shot.caption}
    </figcaption>
  </figure>
);

const VideoPreview: React.FC<{ onOpen: () => void }> = ({ onOpen }) => (
  <figure className="mx-auto mt-3 w-full max-w-[420px]">
    <button
      type="button"
      onClick={onOpen}
      className="group relative block w-full overflow-hidden rounded-md border border-slate-800 bg-slate-950 text-left transition-colors hover:border-amber-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 light-theme:border-gray-300"
      aria-label="Open the Raw Replay 47-second demo video in a larger player"
      aria-haspopup="dialog"
    >
      <img
        src={WORKSPACE_SHOT}
        alt=""
        width={1600}
        height={1000}
        loading="lazy"
        decoding="async"
        className="block h-auto w-full"
      />
      <span className="absolute inset-0 flex items-center justify-center bg-slate-950/25 transition-colors group-hover:bg-slate-950/40" aria-hidden="true">
        <span className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-300/70 bg-slate-950/85 pl-0.5 text-lg text-white shadow-[0_0_24px_rgba(251,191,36,0.25)]">
          ▶
        </span>
      </span>
      <span className="absolute right-2 top-2 rounded border border-amber-400/60 bg-slate-950/90 px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-[0.12em] text-white shadow">
        Demo video · 47s
      </span>
      <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded border border-amber-400/60 bg-slate-950/90 px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-[0.12em] text-white shadow">
        Enlarge <span aria-hidden="true">⤢</span>
      </span>
    </button>
    <figcaption className="mt-1.5 text-center text-[10px] leading-4 text-slate-500 light-theme:text-gray-500">
      The 47-second walkthrough in split 3D and 2D. Click to open the larger player.
    </figcaption>
  </figure>
);

const PillRow: React.FC<{ items: string[]; color?: string }> = ({ items, color = '#22d3ee' }) => (
  <div className="panel-pills mt-2.5 flex flex-wrap gap-1.5">
    {items.map(item => (
      <span
        key={item}
        className="rounded border border-slate-700/80 bg-slate-950/60 px-2 py-0.5 text-[10px] font-medium text-slate-300 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-700"
        style={{ borderColor: `${color}44` }}
      >
        {item}
      </span>
    ))}
  </div>
);

/**
 * `raw-replay.landsurv.ai` landing surface.
 *
 * It deliberately mirrors the in-app welcome screen chrome: the same wordmark
 * header, top specular rule, reticle watermark, cyan-railed primary panel,
 * black-hole path button, and colorful quick-choice rail. Raw Replay replaces
 * Agentic CAD as the single destination; every quick choice anchors to a
 * Raw Replay feature instead of another agent. The site footer menu is omitted.
 */
export const RawReplayAgentContent: React.FC = () => {
  const [expandedShot, setExpandedShot] = useState<PageShot | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);

  useEffect(() => {
    if (!expandedShot && !demoOpen) return;
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setExpandedShot(null);
        setDemoOpen(false);
      }
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [expandedShot, demoOpen]);
  useEffect(() => {
    const schemas = [
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: 'Raw Replay',
        description:
          'Replay RW5, TDS, legacy RAW and Leica GSI field records as a synchronized 2D plan and 3D survey scene with shot-by-shot transport, equipment models, TIN terrain, deterministic QA summary, and an explicit Add to project step. Free forever.',
        url: 'https://raw-replay.landsurv.ai',
        image: `https://raw-replay.landsurv.ai${WORKSPACE_SHOT}`,
        brand: { '@type': 'Brand', name: 'LandSurv.ai' },
        manufacturer: { '@type': 'Organization', name: 'LandSurv.ai', url: 'https://landsurv.ai' },
        sameAs: [LANDSURV_CORE],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          description: 'Raw Replay is free forever; only optional LSAI assistant inference is metered.',
        },
        featureList: [
          'RW5, TDS / Survey Pro, legacy RAW, Leica GSI and text survey parsing',
          'Synchronized 2D plan and 3D field scene with one playhead',
          'Play, pause, stop, step, loop, scrub and 0.5x to 8x speed',
          '3D total station, prism pole, GNSS base and GNSS rover',
          'Survey trace, traverse path, sight rays and base tower',
          'TIN terrain, wireframe, contour lines and vertical exaggeration',
          'Recorded-time sky, sun, moon, stars, weather and atmosphere',
          'Deterministic field summary and quality-control review',
          'Explicit, undoable Add to project import step',
          'Free forever with no AI required for parsing or summary',
        ],
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'LandSurv.ai', item: 'https://landsurv.ai' },
          { '@type': 'ListItem', position: 2, name: 'Agents', item: 'https://agents.landsurv.ai' },
          { '@type': 'ListItem', position: 3, name: 'Raw Replay', item: 'https://raw-replay.landsurv.ai' },
        ],
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: FAQ_ITEMS.map(item => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: { '@type': 'Answer', text: item.answer },
        })),
      },
    ];

    const scripts = schemas.map((schema) => {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.textContent = JSON.stringify(schema);
      document.head.appendChild(script);
      return script;
    });

    return () => {
      scripts.forEach((script) => script.parentNode?.removeChild(script));
    };
  }, []);

  // The subdomain carries the Raw Replay identity in the browser tab.
  useEffect(() => {
    const existing = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
    const created: HTMLLinkElement[] = [];
    if (existing.length === 0) {
      const link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
      existing.push(link);
      created.push(link);
    }
    const previous = existing.map(link => ({
      link,
      href: link.getAttribute('href'),
      type: link.getAttribute('type'),
      sizes: link.getAttribute('sizes'),
    }));

    existing.forEach((link) => {
      link.setAttribute('href', '/favicon-raw-replay.svg');
      link.setAttribute('type', 'image/svg+xml');
      link.setAttribute('sizes', 'any');
    });

    return () => {
      previous.forEach(({ link, href, type, sizes }) => {
        if (href) link.setAttribute('href', href); else link.removeAttribute('href');
        if (type) link.setAttribute('type', type); else link.removeAttribute('type');
        if (sizes) link.setAttribute('sizes', sizes); else link.removeAttribute('sizes');
      });
      created.forEach(link => link.remove());
    };
  }, []);

  return (
    <div
      className="relative min-h-screen w-full bg-[#030712] px-3 py-3 text-gray-200 sm:px-4 sm:py-6"
      style={{ fontFamily: "'Inter Variable', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" }}
    >
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(8,145,178,0.11),transparent_58%)]" aria-hidden="true" />

      <div className="relative mx-auto w-full max-w-3xl overflow-visible rounded-xl border border-slate-700/80 bg-slate-950 shadow-[0_24px_70px_rgba(0,0,0,0.85)] antialiased light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-800 xl:max-w-7xl">
        <div className="relative h-[2px] w-full shrink-0 overflow-hidden rounded-t-xl" aria-hidden="true">
          <div className="h-full w-full bg-cyan-500/70" />
        </div>
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl" aria-hidden="true">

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
        </div>

        <div className="relative border-b border-slate-800/90 bg-slate-950 light-theme:border-gray-200 light-theme:bg-white xl:sticky xl:top-0 xl:z-40 xl:shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)]">
          <header className="relative flex items-center justify-between gap-3 border-b border-slate-800/90 bg-slate-950 px-5 py-4 light-theme:border-gray-200 light-theme:bg-gray-50/80 sm:px-7">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="shrink-0 whitespace-nowrap text-xl font-extrabold tracking-tighter text-white light-theme:text-gray-900 sm:text-2xl">
              Land<span className="text-cyan-400">Surv</span><span className="text-green-400">.ai</span>
              <sup className="ml-0.5 text-[0.55em] font-medium leading-none tracking-normal text-gray-400 light-theme:text-gray-500">™</sup>
            </h1>
            <span className="hidden text-slate-700 light-theme:text-gray-300 sm:inline" aria-hidden="true">/</span>
            <span className="min-w-0 truncate text-xs font-semibold uppercase tracking-[0.14em] text-slate-400 light-theme:text-gray-500">
              Raw Replay · Field-record review
            </span>
            <span className="font-mono text-[10px] font-medium tracking-wide text-slate-500 light-theme:text-gray-500 sm:text-xs">
              v{APP_VERSION}
            </span>
          </div>
          <a
            href={LANDSURV_CORE}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 rounded-lg p-2 text-gray-400 transition-colors hover:bg-slate-800 hover:text-white light-theme:hover:bg-gray-200 light-theme:hover:text-gray-900"
            aria-label="Open the landsurv-core repository on GitHub"
            title="landsurv-core on GitHub"
          >
            <GitHubIcon className="h-5 w-5 sm:h-6 sm:w-6" />
          </a>
        </header>

        <div className="relative space-y-5 px-5 pb-4 pt-5 light-theme:bg-white sm:px-7 sm:pb-5 sm:pt-7">
          <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-slate-900/60 p-5 light-theme:border-cyan-500 light-theme:bg-gray-50 sm:p-6">
            <span className="absolute inset-y-0 left-0 w-1 bg-cyan-400" aria-hidden="true" />
            <div className="flex flex-col justify-between gap-5 pl-2 md:flex-row md:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 className="text-lg font-bold tracking-tight text-white light-theme:text-gray-900 sm:text-xl">Raw Replay</h2>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-400/90 light-theme:text-cyan-700">
                    Free forever
                  </span>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-400/90 light-theme:text-emerald-700">
                    No AI required
                  </span>
                </div>
                <p className="mt-1 font-mono text-[10px] font-medium tracking-wide text-emerald-400/80 light-theme:text-emerald-700">
                  Deterministic parse · Read-only until you import
                </p>
                <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-300 light-theme:text-gray-600">
                  Turn a raw field record into a moving picture of the field day. Raw Replay reconstructs
                  every setup and shot as a synchronized 2D plan and 3D survey scene, then wraps the record
                  in a deterministic, printable field summary.
                </p>
              </div>

              <div className="flex w-full shrink-0 flex-col items-stretch gap-1.5 md:w-[238px]">
                <a
                  href={RAW_REPLAY_APP_URL}
                  aria-label="Open Raw Replay. Load a raw field record and reconstruct it in 2D and 3D."
                  className="group/btn relative flex min-h-[2.75rem] w-full items-center justify-between gap-2 overflow-visible rounded-lg border border-cyan-400/60 bg-slate-950 px-3.5 py-2 text-left text-[13px] font-semibold text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_6px_22px_-4px_rgba(6,182,212,0.3)] transition-all hover:border-cyan-300 hover:bg-slate-900 light-theme:bg-slate-900 light-theme:text-white"
                >
                  <span className="free-cad-chase" aria-hidden="true" />
                  <span>Open Raw Replay</span>
                  <span className="shrink-0 text-cyan-400 transition-transform duration-200 group-hover/btn:translate-x-1" aria-hidden="true">→</span>
                </a>
                <p className="text-center text-[9px] leading-4 text-slate-500 light-theme:text-gray-500">
                  No signature required · RW5, TDS, RAW, GSI and TXT
                </p>
              </div>
            </div>
          </div>

          <div role="group" aria-label="Raw Replay features" className="isolate flex flex-wrap gap-1.5">
            {QUICK_CHOICES.map((choice, index) => (
              <a
                key={choice.label}
                href={choice.href}
                title={choice.label}
                style={{
                  borderColor: `${choice.color}55`,
                  flex: '0 0 auto',
                  animationDelay: `${index * 45}ms`,
                }}
                className="group relative flex min-h-7 min-w-0 items-center justify-between gap-1.5 overflow-hidden rounded-md border bg-slate-900/45 py-0.5 pl-2.5 pr-2 text-left text-[10.5px] font-semibold text-white transition-all duration-150 will-change-transform welcome-choice-wave hover:bg-slate-900/80 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 light-theme:bg-gray-50 light-theme:text-gray-900 light-theme:hover:bg-gray-100"
              >
                <span className="absolute inset-y-0 left-0 w-0.5" style={{ backgroundColor: choice.color }} aria-hidden="true" />
                <span className="whitespace-nowrap">{choice.label}</span>
                <span
                  className="shrink-0 text-[10px] font-semibold transition-transform duration-150 group-hover:translate-x-0.5"
                  style={{ color: choice.color }}
                  aria-hidden="true"
                >
                  →
                </span>
              </a>
            ))}
          </div>
          </div>
        </div>

        <main className="relative space-y-5 p-5 pt-3 light-theme:bg-white sm:p-7 sm:pt-4">
          <figure className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950 light-theme:border-gray-300">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5 light-theme:border-gray-200">
              <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-cyan-300/80 light-theme:text-cyan-700">
                Live 3D field replay + deterministic summary
              </span>
              <span className="rounded border border-slate-700/70 bg-slate-900/60 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-slate-500 light-theme:border-gray-300 light-theme:bg-gray-100">
                Built-in demo survey
              </span>
            </div>
            <img
              src={WORKSPACE_SHOT}
              alt="Raw Replay showing a 3D survey scene with a GNSS base tower, survey trace, terrain and the live deterministic field summary beside the replay transport."
              width={1600}
              height={1000}
              loading="eager"
              decoding="async"
              className="block w-full"
            />
            <figcaption className="border-t border-slate-800 px-4 py-3 text-xs leading-5 text-slate-500 light-theme:border-gray-200 light-theme:text-gray-500">
              A Raw Replay session in the 3D field view: the trace, TIN terrain, base-station tower, transport,
              and the live Summary. The 2D plan and 3D scene share one playhead.
            </figcaption>
          </figure>

          <figure className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950 light-theme:border-gray-300">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5 light-theme:border-gray-200">
              <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-emerald-300/80 light-theme:text-emerald-700">
                Field record · split 3D and 2D
              </span>
              <span className="rounded border border-slate-700/70 bg-slate-900/60 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-slate-500 light-theme:border-gray-300 light-theme:bg-gray-100">
                Setup Manager + transport
              </span>
            </div>
            <button
              type="button"
              onClick={() => setExpandedShot(QUARRY_SPLIT_SHOT)}
              className="group relative block w-full cursor-zoom-in text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
              aria-label={`Enlarge screenshot: ${QUARRY_SPLIT_SHOT.label}`}
              aria-haspopup="dialog"
            >
              <img
                src={QUARRY_SPLIT_SHOT.src}
                alt={QUARRY_SPLIT_SHOT.alt}
                width={QUARRY_SPLIT_SHOT.width}
                height={QUARRY_SPLIT_SHOT.height}
                loading="lazy"
                decoding="async"
                className="block w-full"
              />
              <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded border border-cyan-400/60 bg-slate-950/90 px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-[0.12em] text-white shadow">
                Enlarge <span aria-hidden="true">⤢</span>
              </span>
            </button>
            <figcaption className="border-t border-slate-800 px-4 py-3 text-xs leading-5 text-slate-500 light-theme:border-gray-200 light-theme:text-gray-500">
              {QUARRY_SPLIT_SHOT.caption}
            </figcaption>
          </figure>

          <PanelMasonry>
            <Panel id="formats" eyebrow="01 · Intake" title="Drop in the field record" accent="#22d3ee">
              <p>
                RW5 is the primary format; TDS / Survey Pro, legacy RAW, Leica GSI and generic text exports
                also open. Parsing is local, deterministic, and does not adjust coordinates.
              </p>
              <PillRow items={['.rw5', '.raw', '.fbk', '.gsi', '.txt', 'RW5 first']} />
            </Panel>

            <Panel id="views" eyebrow="02 · Twin views" title="One playhead, two synchronized views" accent="#34d399">
              <p>
                The parsed observation sequence drives the live 2D plan and the true 3D scene together.
                Step one shot and the instrument, pole, sight ray, trace, Summary counters and field clock
                all move with it.
              </p>
              <DotList
                color="#34d399"
                items={[
                  'Split, 3D-only and 2D-only layouts with a draggable divider',
                  '2D canvas follows the active shot, with optional TIN and surface lines',
                  'Project linework, boundaries, contours, annotations and underlays as context',
                  'Scrubbing either view moves both — the record cannot drift',
                ]}
              />
              <ShotPreview shot={LIVE_2D_SHOT} accent="#34d399" onOpen={setExpandedShot} />
              <ShotPreview shot={SETUP_MANAGER_SHOT} accent="#34d399" onOpen={setExpandedShot} />
            </Panel>

            <Panel id="transport" eyebrow="03 · Playback" title="Watch the survey happen, shot by shot" accent="#fbbf24">
              <p>
                Raw Replay has its own transport, separate from the project timeline. Observation order is
                authoritative; timestamps label events and compress idle gaps.
              </p>
              <DotList
                color="#fbbf24"
                items={[
                  'Play, pause, stop, rewind, step back/forward, setup jumps, loop and scrub',
                  '0.5× to 8× replay speed without moving the project timeline',
                  'Steady, field-clock and pause-on-setup timing models',
                  'Scrubber markers for setups, traverse legs, reflectorless shots, GNSS float epochs and height warnings',
                  'Live telemetry: point, description, setup, equipment, fix quality, clock and field window',
                ]}
              />
              <VideoPreview onOpen={() => setDemoOpen(true)} />
            </Panel>

            <Panel id="shots" eyebrow="04 · Inspection" title="Shots and setups, indexed" accent="#a78bfa">
              <p>
                The Shots tab lists the field observations and setups. Filter by setup, jump to an
                observation, and read the point number, description, elevation, GNSS quality, satellites and
                recorded field time. A final QA view covers the whole file.
              </p>
              <ShotPreview shot={SHOTS_TAB_SHOT} accent="#a78bfa" onOpen={setExpandedShot} />
            </Panel>

            <Panel id="scene" eyebrow="05 · The record in 3D" title="A survey scene, not a game" accent="#60a5fa">
              <p>
                An articulated total station, prism or GNSS pole, sight rays, traverse path and terrain
                explain what the crew did and where. Optional vegetation and ambient wildlife add scale.
              </p>
              <PillRow items={SCENE_LAYERS} color="#60a5fa" />
              <ShotPreview shot={EYE_LEVEL_SHOT} accent="#60a5fa" onOpen={setExpandedShot} />
              <ShotPreview shot={SCENE_TOOLS_SHOT} accent="#60a5fa" onOpen={setExpandedShot} />
            </Panel>

            <Panel id="equipment" eyebrow="06 · Equipment" title="Instruments switch per setup" accent="#f472b6">
              <DotList
                color="#f472b6"
                items={[
                  'Total station',
                  'Prism pole and target at each shot, with height-of-rod context',
                  'GNSS rover at each epoch; base setup and distant tower for network rovers',
                  'Auto inference per setup, with an explicit equipment override',
                  'Auto or 2×–12× instrument scale, ground/instrument opacity and pole motion',
                ]}
              />
              <ShotPreview shot={TOTAL_STATION_SHOT} accent="#f472b6" onOpen={setExpandedShot} />
            </Panel>

            <Panel id="gnss" eyebrow="07 · GNSS" title="Fix quality, NTRIP bases and field conditions" accent="#2dd4bf">
              <p>
                Epoch quality, satellite count and float/fixed state flow into Shots, transport markers and
                QA. The resolved base or mountpoint is identified with bearing and distance to the tower,
                labelled from file or approximate.
              </p>
              <DotList
                color="#2dd4bf"
                items={[
                  'Network rover base tower uses a real bearing when the base coordinate is known',
                  'Deterministic plausible bearing when it is not',
                  'GNSS float epochs and missing coordinates surface as review flags',
                ]}
              />
            </Panel>

            <Panel id="terrain" eyebrow="08 · Terrain" title="TIN, contours and surface QA" accent="#84cc16">
              <DotList
                color="#84cc16"
                items={[
                  'Project TIN, TIN wireframe, contour lines and surface boundaries',
                  'Vertical exaggeration for banks, drainage and elevation change',
                  'Surface-height outlier check before building the review TIN',
                  'Satellite/NAIP, hybrid, roadmap or terrain basemap with adjustable opacity',
                  'CAD grid with independent visibility, spacing and opacity',
                ]}
              />
              <ShotPreview shot={TERRAIN_CONTROLS_SHOT} accent="#84cc16" onOpen={setExpandedShot} />
            </Panel>

            <Panel id="summary" eyebrow="09 · Summary & QA" title="A deterministic field report" accent="#67e8f9">
              <p>
                The Summary is the same for the same file and playhead every time: no AI-generated
                measurements, no chat and no invented narrative. It is built to be printed or attached to the
                project record.
              </p>
              <DotList
                color="#67e8f9"
                items={[
                  'Job, format, units, field window, equipment mix and instrument setups',
                  'Production counts, unique points, traverse legs, observation rate and replay duration',
                  'Quality score and tone with field notes listed by severity',
                  'Stacked-shot detection, height-rule checks, GNSS float flags and surface outliers',
                  'Live summary updates with the playhead; final QA covers the whole file',
                  'Print-ready white report stylesheet',
                ]}
              />
            </Panel>

            <Panel id="qa" eyebrow="10 · QA deep dive" title="Catch the record before it becomes a deliverable" accent="#fb923c" mirrored={false}>
              <p>
                Jumpable warnings take you to the observation that triggered them. Surface review flags are
                advisory and can be included or excluded from the generated review surface without removing
                the shots from the point list.
              </p>
            </Panel>

            <Panel id="sky" eyebrow="11 · Conditions" title="Sky, weather and time of day" accent="#818cf8">
              <DotList
                color="#818cf8"
                items={[
                  'Sky clock follows the recorded field time or a fixed time you choose',
                  'Sun, moon, stars, clouds, fog, rain and atmosphere respond to that clock',
                  'Historical weather at the recorded date and coordinates',
                  'Day birds and nocturnal bats add site context; atmosphere can be disabled',
                ]}
              />
            </Panel>

            <Panel id="layers" eyebrow="12 · Scene control" title="Every layer independent" accent="#38bdf8">
              <p>
                Survey trace, project linework, traverse, TIN, wireframe, contours, sight rays, base tower,
                CAD grid, vegetation, canopies, wildlife and surface lines each have their own toggle.
              </p>
              <ShotPreview shot={SCENE_LAYERS_SHOT} accent="#38bdf8" onOpen={setExpandedShot} />
            </Panel>

            <Panel id="style" eyebrow="13 · Styling" title="Trace, markers and linework" accent="#c084fc">
              <DotList
                color="#c084fc"
                items={[
                  'Trace color by equipment, setup, elevation or custom color',
                  'Line types, line weights, direction arrows and marker shapes',
                  'Callout labels: active shot, recent, all past, or off',
                  'Reset Style to Defaults; settings stay scoped to Raw Replay',
                ]}
              />
            </Panel>

            <Panel id="camera" eyebrow="14 · Camera" title="CAD orbit, follow and free flight" accent="#f87171">
              <DotList
                color="#f87171"
                items={[
                  'Right-drag or Ctrl+drag orbit; wheel zoom; Alt+drag pan',
                  'View cube, perspective/orthographic projection and focus-shot action',
                  'Free fly, follow-pole and instrument-POV camera modes',
                  'WASD + Q/E free flight with walk/hover and persisted travel speed',
                  '3D tools: select/inspect, orbit, pan, measure, place point and 3D line',
                ]}
              />
              <ShotPreview shot={CAMERA_CONTROLS_SHOT} accent="#f87171" onOpen={setExpandedShot} />
              <ShotPreview shot={VIEW_CUBE_SHOT} accent="#f87171" onOpen={setExpandedShot} maxWidthClassName="max-w-[254px]" />
            </Panel>

            <Panel id="import" eyebrow="15 · Import" title="Read-only until you choose" accent="#4ade80">
              <p>
                Loading a file never changes the project. Add to project is a separate, explicit write step
                that runs through project history so the entire import can be undone as one action.
              </p>
              <DotList
                color="#4ade80"
                items={[
                  'Shot point list with point number, description and elevation',
                  'Traverse linework between located setups',
                  'Optional review TIN built from the located shots',
                  'Attach the raw file to the project for later review',
                ]}
              />
              <p className="mt-2 text-xs leading-5 text-slate-500">
                The review TIN is not design-grade terrain. Build design surfaces from contours, breaklines
                and surveyed control after import.
              </p>
            </Panel>

          <Panel id="settings" eyebrow="16 · Settings" title="Scene, Style and Shots" accent="#c084fc" mirrored={false}>
            <p>
              Scene gives you 3D tools, layer toggles, live-canvas controls, terrain and vegetation, camera
              tracking, instrument scale, opacity, sky, atmosphere and CAD grid settings. Style controls the visual
              language; Shots controls the index.
            </p>
            <figure className="mt-3 overflow-hidden rounded-lg border border-slate-800 bg-slate-950 light-theme:border-gray-300">
              <img
                src={SCENE_PANEL_SHOT}
                alt="Raw Replay Scene settings rail showing 3D scene tools, scene layers, live 2D canvas controls, terrain and vegetation, and camera and instrument options."
                width={470}
                height={1000}
                loading="lazy"
                decoding="async"
                className="mx-auto block w-full max-w-[300px]"
              />
              <figcaption className="border-t border-slate-800 px-4 py-2.5 text-xs leading-5 text-slate-500 light-theme:border-gray-200 light-theme:text-gray-500">
                The Scene rail: tools, layers, terrain, camera, sky and grid.
              </figcaption>
            </figure>
          </Panel>

          <Panel id="workflow" eyebrow="17 · Workflow" title="From raw file to reviewed project" accent="#22d3ee">
            <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ['01', 'Load', 'RW5, TDS, RAW, GSI or TXT. Local parse.'],
                ['02', 'Scrub', 'Play, step or jump setups. Watch both views build.'],
                ['03', 'Review', 'Live Summary, QA flags and printable report.'],
                ['04', 'Import', 'Choose points, traverse, TIN and raw file.'],
              ].map(([number, title, copy]) => (
                <div key={number} className="rounded-md border border-slate-800 bg-slate-950/50 p-2.5 light-theme:border-gray-300 light-theme:bg-white">
                  <div className="font-mono text-[9px] text-cyan-400 light-theme:text-cyan-700">{number}</div>
                  <div className="mt-0.5 text-xs font-semibold text-gray-100 light-theme:text-gray-900">{title}</div>
                  <p className="mt-0.5 text-[10px] leading-4 text-slate-500">{copy}</p>
                </div>
              ))}
            </div>
          </Panel>

          <Panel id="shortcuts" eyebrow="18 · Controls" title="Keyboard and camera shortcuts" accent="#fbbf24">
            <div className="mt-1 divide-y divide-slate-800/80 overflow-hidden rounded-md border border-slate-800 light-theme:divide-gray-200 light-theme:border-gray-300">
              {[
                ['Space', 'Play or pause the replay'],
                ['← / →', 'Step one observation backward or forward'],
                ['Home / End', 'First or last observation'],
                ['Esc', 'Close the import dialog, then the replay'],
                ['Right-drag / Ctrl+drag', 'Orbit the 3D scene'],
                ['Alt + drag', 'Pan in the screen plane'],
                ['Mouse wheel', 'Zoom toward the cursor'],
                ['W A S D', 'Fly or walk through the scene'],
                ['Q / E', 'Descend or ascend while flying'],
              ].map(([control, action]) => (
                <div key={control} className="grid grid-cols-[8.5rem_1fr] gap-2 px-3 py-1.5 text-xs">
                  <span className="font-mono text-[10px] text-cyan-200 light-theme:text-cyan-800">{control}</span>
                  <span className="text-slate-400 light-theme:text-gray-600">{action}</span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel id="faq" eyebrow="19 · FAQ" title="Raw Replay questions" accent="#facc15">
            <div className="mt-1 space-y-1.5">
              {FAQ_ITEMS.map(item => (
                <details key={item.question} className="group rounded-md border border-slate-800 bg-slate-950/40 p-2.5 light-theme:border-gray-300 light-theme:bg-white">
                  <summary className="cursor-pointer list-none text-xs font-semibold text-gray-100 marker:hidden light-theme:text-gray-900">
                    <span className="mr-2 inline-block text-cyan-400 transition-transform group-open:rotate-90" aria-hidden="true">▸</span>
                    {item.question}
                  </summary>
                  <p className="mt-1.5 pl-5 text-xs leading-5 text-slate-400 light-theme:text-gray-600">{item.answer}</p>
                </details>
              ))}
            </div>
          </Panel>

          <Panel id="github" eyebrow="20 · Source" title="GitHub and release links" accent="#34d399">
            <p>
              Raw Replay is part of the LandSurv.ai platform. Every link here opens the open-source drawing
              and COGO core: browse the repository, follow its releases, or file an issue.
            </p>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              {[
                { label: 'Repository', detail: 'LandSurvAi/landsurv-core', href: LANDSURV_CORE },
                { label: 'Releases', detail: 'Core changelogs and tagged builds', href: GITHUB_RELEASES },
                { label: 'Issue tracker', detail: 'Core bugs, requests and questions', href: GITHUB_ISSUES },
                { label: 'landsurv-core', detail: 'Open-source Apache-2.0 core', href: `${LANDSURV_CORE}#readme` },
              ].map(link => (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="welcome-chrome-btn flex items-center justify-between gap-2 rounded-md border border-dashed border-slate-600/50 bg-slate-950/55 px-3 py-2 text-left text-xs transition-colors hover:border-emerald-400/40 hover:text-emerald-200 light-theme:border-gray-300 light-theme:bg-white light-theme:hover:text-emerald-800"
                >
                  <span className="flex items-center gap-2">
                    <GitHubIcon className="h-4 w-4 text-emerald-400" />
                    <span>
                      <span className="block font-semibold text-gray-100 light-theme:text-gray-900">{link.label}</span>
                      <span className="block text-[10px] text-slate-500">{link.detail}</span>
                    </span>
                  </span>
                  <span className="text-emerald-400" aria-hidden="true">↗</span>
                </a>
              ))}
            </div>
          </Panel>
          </PanelMasonry>

          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-2 pb-1 pt-1 text-center text-[10px] text-slate-600">
            <BrainCircuitIcon className="h-4 w-4 text-cyan-500/70" />
            <span>Raw Replay is free forever.</span>
            <span className="text-slate-700" aria-hidden="true">·</span>
            <span>No AI required to parse or summarize.</span>
            <span className="text-slate-700" aria-hidden="true">·</span>
            <span>Read-only until you import.</span>
          </div>
        </main>
      </div>

      {expandedShot && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/90 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="raw-replay-shot-dialog-title"
          onClick={() => setExpandedShot(null)}
        >
          <div
            className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950 shadow-[0_30px_100px_rgba(0,0,0,0.8)] sm:max-h-[calc(100dvh-3rem)]"
            onClick={event => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/80 px-3 py-2 sm:px-4">
              <div className="min-w-0">
                <p className="font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-cyan-300/80">Raw Replay screenshot</p>
                <p id="raw-replay-shot-dialog-title" className="truncate text-xs font-semibold text-white">{expandedShot.label}</p>
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => setExpandedShot(null)}
                className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
                aria-label="Close enlarged screenshot"
              >
                Close ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-black/40 p-2 sm:p-3">
              <img
                src={expandedShot.src}
                alt={expandedShot.alt}
                width={expandedShot.width}
                height={expandedShot.height}
                className="mx-auto block h-auto max-h-[calc(100dvh-10rem)] w-auto max-w-full object-contain"
              />
            </div>
            <p className="border-t border-slate-800 px-3 py-2 text-[11px] leading-4 text-slate-400 sm:px-4">
              {expandedShot.caption}
            </p>
          </div>
        </div>
      )}

      {demoOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/90 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="raw-replay-demo-dialog-title"
          onClick={() => setDemoOpen(false)}
        >
          <div
            className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950 shadow-[0_30px_100px_rgba(0,0,0,0.8)] sm:max-h-[calc(100dvh-3rem)]"
            onClick={event => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/80 px-3 py-2 sm:px-4">
              <div className="min-w-0">
                <p className="font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-amber-300/80">Raw Replay demo</p>
                <p id="raw-replay-demo-dialog-title" className="truncate text-xs font-semibold text-white">47-second field-record walkthrough</p>
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => setDemoOpen(false)}
                className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-300 transition-colors hover:border-amber-400/50 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                aria-label="Close demo video"
              >
                Close ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-black/40 p-2 sm:p-3">
              <video
                controls
                autoPlay
                muted
                playsInline
                poster={WORKSPACE_SHOT}
                className="mx-auto block max-h-[calc(100dvh-10rem)] w-full rounded bg-black object-contain"
                aria-label="Raw Replay 47-second demo video: a raw field record replayed in synchronized 3D and 2D views."
              >
                <source src={DEMO_VIDEO} type="video/mp4" />
                Your browser does not support embedded video.
              </video>
            </div>
            <p className="border-t border-slate-800 px-3 py-2 text-[11px] leading-4 text-slate-400 sm:px-4">
              A 47-second screen recording of the built-in demo survey. It starts muted; use the player controls to unmute.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default RawReplayAgentContent;
