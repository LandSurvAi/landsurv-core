import React from 'react';
import { ChevronRight, Sparkles } from 'lucide-react';
import { AgentType } from '../types.ts';
import { agentConfig, agentIcons, agentThemeColors } from '../constants/agents.ts';
import { HELP_TOPICS } from '../data/help/helpContent.ts';
import { TUTORIALS } from '../data/tutorials/tutorialContent.ts';
import { APP_VERSION } from '../utils/appVersion.ts';
import {
  XMarkIcon,
  BrainCircuitIcon,
  CourthouseIcon,
  LsvzIcon,
  MapIcon,
  BookOpenIcon,
  InfoIcon,
  ExclamationTriangleIcon,
  EnvelopeIcon,
  BugAntIcon,
  CpuChipIcon,
  LogClockIcon,
  LegalScaleIcon,
  ArrowUpTrayIcon,
  DownloadIcon,
  ArrowTopRightOnSquareIcon,
} from './icons.tsx';

interface HelpModalProps {
  onClose: () => void;
  activeAgent: AgentType;
  onShowAbout?: () => void;
  onShowForwardThinking?: () => void;
  onShowTech?: () => void;
  onShowDisclaimer?: () => void;
  onShowErrorConsole?: () => void;
  onShowReleaseLog?: () => void;
  onShowLsvzFormat?: () => void;
  onShowHelpGuides?: () => void;
  /** Opens the Tutorials & Guides reader surface. */
  onShowTutorials?: () => void;
}

// ---------------------------------------------------------------------------
// Agent catalogue
//
// Labels, glyphs and accents come from constants/agents.ts so this list cannot
// drift from the rest of the app. Only the help-specific one-liners live here.
// ---------------------------------------------------------------------------

interface AgentGroup {
  label: string;
  agents: AgentType[];
}

const AGENT_GROUPS: AgentGroup[] = [
  {
    label: 'Survey & field',
    agents: [
      AgentType.RAW_REPLAY,
      AgentType.DEED_READER,
      AgentType.POINT_EDITOR,
      AgentType.COGO_AGENT,
      AgentType.GNSS_AGENT,
      AgentType.GPS_STAKEOUT,
      AgentType.DRONE_AGENT,
      AgentType.AR_AGENT,
    ],
  },
  {
    label: 'Design & drafting',
    agents: [
      AgentType.CIVIL_DRAFTER,
      AgentType.CIVIL_PLAN_EXPERT,
      AgentType.DXF_ANALYZER,
      AgentType.CAD_MANAGER,
      AgentType.STANDARDS_COMPLIANCE,
      AgentType.CENTERLINE_STATIONING,
      AgentType.PROFILE_AGENT,
      AgentType.ROADING_AGENT,
      AgentType.CONTOURING_AGENT,
      AgentType.STEEP_SLOPE_AGENT,
      AgentType.DIRT_VOLUME_AGENT,
    ],
  },
  {
    label: 'Records & analysis',
    agents: [
      AgentType.GIS_AGENT,
      AgentType.ZONING_AGENT,
      AgentType.TITLE_SEARCH,
      AgentType.FLOOD_AGENT,
      AgentType.SOILS_AGENT,
      AgentType.STORMWATER_AGENT,
      AgentType.STRUCTURES_AGENT,
      AgentType.REDLINE_AGENT,
      AgentType.IMAGE_ANALYZER,
    ],
  },
];

const AGENT_DESCRIPTIONS: Partial<Record<AgentType, string>> = {
  [AgentType.LSVZ_AGENT]:
    'Coordinates the workspace, answers project questions and routes work to the right specialist.',
  [AgentType.RAW_REPLAY]:
    'Replays field-book raw data and checks the geometry behind the observations.',
  [AgentType.DEED_READER]:
    'Builds boundaries from deeds, scans, CSV calls, GIS parcels or hand entry.',
  [AgentType.POINT_EDITOR]:
    'Owns the project point database, point lists, COGO and stakeout.',
  [AgentType.COGO_AGENT]:
    'Coordinate geometry: inverses, curves, offsets and closure checks.',
  [AgentType.GNSS_AGENT]:
    'Post-processes RINEX observations into adjusted project coordinates.',
  [AgentType.GPS_STAKEOUT]:
    'Live rover navigation, point collection and stakeout from the device.',
  [AgentType.DRONE_AGENT]:
    'Ties drone flights and imagery to ground control.',
  [AgentType.AR_AGENT]:
    'Overlays stakeout geometry on the camera view in the field.',
  [AgentType.CIVIL_DRAFTER]:
    'Draws editable linework from project context and your CAD standards.',
  [AgentType.CIVIL_PLAN_EXPERT]:
    'Extracts geometry, dimensions and notes from multi-page civil plans.',
  [AgentType.DXF_ANALYZER]:
    'Imports, inspects and explains CAD geometry from .dxf files.',
  [AgentType.CAD_MANAGER]:
    'Owns layers, linetypes, annotation styles and the symbol library.',
  [AgentType.STANDARDS_COMPLIANCE]:
    'Checks drawings against your standards and flags conflicts.',
  [AgentType.CENTERLINE_STATIONING]:
    'Centerline geometry, stations, offsets and curve math.',
  [AgentType.PROFILE_AGENT]:
    'Centerline profiles, vertical geometry and cross sections.',
  [AgentType.ROADING_AGENT]:
    'Road geometry, corridors and road-linking workflows.',
  [AgentType.CONTOURING_AGENT]:
    'Creates TIN surfaces, contours and contour labels from point data.',
  [AgentType.STEEP_SLOPE_AGENT]:
    'Maps slope bands and flags steep-ground constraints.',
  [AgentType.DIRT_VOLUME_AGENT]:
    'Computes cut/fill and earth volume summaries between surfaces.',
  [AgentType.GIS_AGENT]:
    'Loads parcels, zoning, flood, soils and other map layers around the project.',
  [AgentType.ZONING_AGENT]:
    'Researches zoning and land-use context for the parcel.',
  [AgentType.TITLE_SEARCH]:
    'Finds title and parcel records for due diligence.',
  [AgentType.FLOOD_AGENT]:
    'Fetches FEMA flood zones for the project area.',
  [AgentType.SOILS_AGENT]:
    'Fetches SSURGO soils and drainage context.',
  [AgentType.STORMWATER_AGENT]:
    'Runs quick stormwater checks and drainage reports.',
  [AgentType.STRUCTURES_AGENT]:
    'Works culverts, inlets and other drainage structures.',
  [AgentType.REDLINE_AGENT]:
    'Turns plan markups into a tracked worklist.',
  [AgentType.IMAGE_ANALYZER]:
    'Reads site photos and ties observations to points.',
};

const AGENT_COUNT = AGENT_GROUPS.reduce((total, group) => total + group.agents.length, 0) + 1;

const SHORTCUTS: Array<{ keys: string; detail: string }> = [
  { keys: 'Space', detail: 'Focus the CAD command bar.' },
  { keys: 'Q', detail: 'Selection tool.' },
  { keys: 'S', detail: 'Scale the current selection.' },
  { keys: 'SS', detail: 'Start a timeline sketch when the timeline is enabled.' },
  { keys: 'HELP', detail: 'Open the command reference.' },
  { keys: 'HELP <topic>', detail: 'Open the matching written guide.' },
];

const WORKSPACE_EXTRAS = [
  'Sheet View',
  'CAD Standards',
  'Feature Timeline',
  'Field Book',
  'File Manager',
  'Text Editor',
] as const;

const helpTopicCount = HELP_TOPICS.filter(topic => topic.audiences.includes('workspace')).length;
const latestReview = HELP_TOPICS.reduce(
  (latest, topic) => (topic.reviewedAt > latest ? topic.reviewedAt : latest),
  '',
);

// ---------------------------------------------------------------------------
// Shell helpers
// ---------------------------------------------------------------------------

const SectionHeading: React.FC<{ title: string; meta?: string }> = ({ title, meta }) => (
  <div className="mb-2 flex items-baseline justify-between gap-3">
    <h3 className="text-[10px] font-bold uppercase tracking-[0.16em] text-stone-300 surface-light:text-gray-700">
      {title}
    </h3>
    {meta ? (
      <span className="shrink-0 font-mono text-[8.5px] tabular-nums text-stone-600 surface-light:text-gray-500">
        {meta}
      </span>
    ) : null}
  </div>
);

const HelpSection: React.FC<{ title: string; meta?: string; children: React.ReactNode }> = ({
  title,
  meta,
  children,
}) => (
  <section className="border-t border-white/[0.06] py-4 first:border-t-0 first:pt-0 surface-light:border-gray-200">
    <SectionHeading title={title} meta={meta} />
    <div className="space-y-2.5 text-[11.5px] leading-relaxed text-stone-300 surface-light:text-gray-700">
      {children}
    </div>
  </section>
);

const Panel: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
  <div
    className={`rounded-lg border border-white/[0.07] bg-white/[0.02] surface-light:border-gray-200 surface-light:bg-white ${className}`}
  >
    {children}
  </div>
);

const ActionTile: React.FC<{
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  className?: string;
}> = ({ label, icon, onClick, className = '' }) => (
  <button
    type="button"
    onClick={onClick}
    className={`group flex items-center gap-2 rounded-md border border-white/[0.07] bg-white/[0.02] px-2.5 py-1.5 text-left transition-colors hover:border-cyan-400/30 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 surface-light:border-gray-200 surface-light:bg-white surface-light:hover:border-cyan-500/40 surface-light:hover:bg-gray-50 ${className}`}
  >
    <span className="flex h-4 w-4 shrink-0 items-center justify-center">{icon}</span>
    <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-stone-200 surface-light:text-gray-800">
      {label}
    </span>
  </button>
);

const SupportLink: React.FC<{
  label: string;
  icon: React.ReactNode;
  href?: string;
  onClick?: () => void;
}> = ({ label, icon, href, onClick }) => {
  const classes =
    'inline-flex items-center gap-1.5 text-[10px] font-semibold text-stone-500 transition-colors hover:text-stone-100 surface-light:text-gray-500 surface-light:hover:text-gray-900';

  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} className={classes}>
        {icon}
        {label}
        <ArrowTopRightOnSquareIcon className="h-2.5 w-2.5 opacity-50" aria-hidden="true" />
      </a>
    );
  }

  return (
    <button type="button" onClick={onClick} className={classes}>
      {icon}
      {label}
    </button>
  );
};

const AgentRow: React.FC<{ type: AgentType; currentAgent: AgentType }> = ({ type, currentAgent }) => {
  const config = agentConfig[type];
  const Icon = agentIcons[type] ?? CourthouseIcon;
  const isCurrent = type === currentAgent;

  return (
    <div
      className={`flex items-start gap-2 rounded-md border px-2 py-1.5 ${
        isCurrent
          ? 'border-cyan-400/40 bg-cyan-400/[0.07]'
          : 'border-white/[0.06] bg-white/[0.015] surface-light:border-gray-200 surface-light:bg-white'
      }`}
    >
      <Icon
        className="mt-[1px] h-4 w-4 shrink-0"
        style={{ color: agentThemeColors[type] ?? '#a8a29e' }}
        aria-hidden="true"
      />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-[11px] font-semibold text-stone-200 surface-light:text-gray-800">
            {config?.label ?? String(type)}
          </p>
          {isCurrent && (
            <span className="shrink-0 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-1.5 py-px text-[8px] font-bold uppercase tracking-[0.12em] text-cyan-200 surface-light:border-cyan-600/30 surface-light:bg-cyan-50 surface-light:text-cyan-800">
              current
            </span>
          )}
        </div>
        <p className="text-[9.5px] leading-snug text-stone-500 surface-light:text-gray-500">
          {AGENT_DESCRIPTIONS[type] ?? ''}
        </p>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Modal
// ---------------------------------------------------------------------------

const HelpModal: React.FC<HelpModalProps> = ({
  onClose,
  activeAgent,
  onShowAbout,
  onShowForwardThinking,
  onShowTech,
  onShowDisclaimer,
  onShowErrorConsole,
  onShowReleaseLog,
  onShowLsvzFormat,
  onShowHelpGuides,
  onShowTutorials,
}) => {
  // Older sessions still carry the retired RAW_CRAWLER id; show Raw Replay as
  // the current agent in that case.
  const currentAgent = activeAgent === AgentType.RAW_CRAWLER ? AgentType.RAW_REPLAY : activeAgent;

  const handleMenuAction = (action: () => void) => {
    onClose();
    action();
  };

  return (
    <div
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-[#03070c]/85 p-4 backdrop-blur-sm animate-fade-in"
      style={{ zIndex: 9990 }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-modal-title"
        data-testid="help-modal"
        className="flex flex-col max-h-[88vh] w-full max-w-5xl overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0a1017] shadow-[0_32px_90px_-24px_rgba(0,0,0,0.95)] animate-modal-panel-fade-in-down surface-light:border-gray-300 surface-light:bg-white"
        onClick={event => event.stopPropagation()}
      >
        {/* Header */}
        <header className="flex flex-shrink-0 items-start justify-between gap-4 border-b border-white/[0.07] px-5 py-4 surface-light:border-gray-200">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-cyan-300 surface-light:text-cyan-700">
                Workspace guide
              </p>
              <span className="rounded border border-white/[0.09] bg-white/[0.03] px-1.5 py-px font-mono text-[8.5px] tabular-nums text-stone-500 surface-light:border-gray-200 surface-light:bg-gray-50 surface-light:text-gray-500">
                v{APP_VERSION}
              </span>
            </div>
            <h2
              id="help-modal-title"
              className="mt-1 text-xl font-extrabold tracking-tight text-white surface-light:text-gray-900"
            >
              Help &amp; Info
            </h2>
            <p className="mt-1 text-[11.5px] leading-relaxed text-stone-400 surface-light:text-gray-600">
              A map of the workspace: layout, agents, project files and shortcuts.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.03] text-stone-400 transition-colors hover:border-white/25 hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 surface-light:border-gray-200 surface-light:bg-white surface-light:text-gray-500 surface-light:hover:border-gray-400 surface-light:hover:bg-gray-100 surface-light:hover:text-gray-900"
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        </header>

        {/* Actions */}
        <div className="flex flex-shrink-0 flex-col gap-2 border-b border-white/[0.07] px-5 py-3 surface-light:border-gray-200">
          <div className="grid gap-2 sm:grid-cols-2">
            {onShowHelpGuides && (
              <button
                type="button"
                aria-label="Guides"
                onClick={() => handleMenuAction(onShowHelpGuides)}
                className="group flex items-center gap-3 rounded-lg border border-cyan-400/20 bg-cyan-400/[0.05] px-3 py-2 text-left transition-colors hover:border-cyan-400/45 hover:bg-cyan-400/[0.09] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 surface-light:border-cyan-600/20 surface-light:bg-cyan-50 surface-light:hover:border-cyan-600/40 surface-light:hover:bg-cyan-100/60"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-cyan-400/25 bg-cyan-400/10">
                  <BookOpenIcon className="h-4 w-4 text-cyan-300 surface-light:text-cyan-700" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px] font-semibold text-stone-100 surface-light:text-gray-900">
                    Guides
                  </span>
                  <span className="block text-[9.5px] text-stone-400 surface-light:text-gray-600">
                    {helpTopicCount} focused how-tos, searchable
                  </span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-stone-600 transition-transform group-hover:translate-x-0.5 group-hover:text-cyan-300" />
              </button>
            )}
            {onShowTutorials && (
              <button
                type="button"
                aria-label="Tutorials"
                onClick={() => handleMenuAction(onShowTutorials)}
                className="group flex items-center gap-3 rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-left transition-colors hover:border-fuchsia-400/40 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-fuchsia-400 surface-light:border-gray-200 surface-light:bg-white surface-light:hover:border-fuchsia-400/50 surface-light:hover:bg-gray-50"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.03] surface-light:border-gray-200 surface-light:bg-gray-50">
                  <Sparkles className="h-4 w-4 text-fuchsia-300 surface-light:text-fuchsia-600" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px] font-semibold text-stone-100 surface-light:text-gray-900">
                    Tutorials
                  </span>
                  <span className="block text-[9.5px] text-stone-400 surface-light:text-gray-600">
                    {TUTORIALS.length} task recipes with steps and checks
                  </span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-stone-600 transition-transform group-hover:translate-x-0.5 group-hover:text-fuchsia-300" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 md:grid-cols-3 xl:grid-cols-6">
            {onShowAbout && (
              <ActionTile
                label="About"
                icon={<InfoIcon className="h-3.5 w-3.5 text-purple-300 surface-light:text-purple-700" />}
                onClick={() => handleMenuAction(onShowAbout)}
              />
            )}
            {onShowReleaseLog && (
              <ActionTile
                label="Release Log"
                icon={<LogClockIcon className="h-3.5 w-3.5 text-sky-300 surface-light:text-sky-700" />}
                onClick={() => handleMenuAction(onShowReleaseLog)}
              />
            )}
            {onShowLsvzFormat && (
              <ActionTile
                label=".lsvz Format"
                icon={<LsvzIcon className="h-3.5 w-3.5 text-emerald-300 surface-light:text-emerald-700" />}
                onClick={() => handleMenuAction(onShowLsvzFormat)}
              />
            )}
            {onShowTech && (
              <ActionTile
                label="Technologies"
                icon={<CpuChipIcon className="h-3.5 w-3.5 text-indigo-300 surface-light:text-indigo-700" />}
                onClick={() => handleMenuAction(onShowTech)}
              />
            )}
            {onShowForwardThinking && (
              <ActionTile
                label="Forward Thinking"
                icon={<BrainCircuitIcon className="h-3.5 w-3.5 text-blue-300 surface-light:text-blue-700" />}
                onClick={() => handleMenuAction(onShowForwardThinking)}
              />
            )}
            {onShowDisclaimer && (
              <ActionTile
                label="Disclaimer"
                icon={<LegalScaleIcon className="h-3.5 w-3.5 text-rose-300 surface-light:text-rose-600" />}
                onClick={() => handleMenuAction(onShowDisclaimer)}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5">
            {onShowErrorConsole && (
              <SupportLink
                label="Error console"
                icon={<ExclamationTriangleIcon className="h-3 w-3 text-orange-300 surface-light:text-orange-600" />}
                onClick={() => handleMenuAction(onShowErrorConsole)}
              />
            )}
            <SupportLink
              label="Report a bug"
              icon={<BugAntIcon className="h-3 w-3 text-yellow-300 surface-light:text-amber-600" />}
              href="https://github.com/LandSurvAi/landsurv-core/issues"
              onClick={onClose}
            />
            <SupportLink
              label="View source"
              icon={<CpuChipIcon className="h-3 w-3 text-emerald-300 surface-light:text-emerald-700" />}
              href="https://github.com/LandSurvAi/landsurv-core"
              onClick={onClose}
            />
            <SupportLink
              label="Contact"
              icon={<EnvelopeIcon className="h-3 w-3 text-teal-300 surface-light:text-teal-700" />}
              href="mailto:admin@landsurv.ai?subject=LandSurv.ai%20Inquiry"
              onClick={onClose}
            />
          </div>
        </div>

        {/* Body */}
        <main className="min-h-0 flex-grow overflow-y-auto bg-[#070c12] px-5 py-4 text-stone-300 surface-light:bg-gray-50 surface-light:text-gray-700">
          <div className="mx-auto max-w-4xl">
            <HelpSection title="Start here" meta="3 steps">
              <ol className="grid gap-2 sm:grid-cols-3">
                {[
                  {
                    title: 'Open a project',
                    detail: 'File → Open Session restores an .lsvz archive; New Project starts blank.',
                  },
                  {
                    title: 'Set the projection',
                    detail: 'Map, GIS, address lookup and GPS all place data by coordinate system.',
                  },
                  {
                    title: 'Work the canvas',
                    detail: 'Draw directly, or hand the task to the LSAI Agent in the command bar.',
                  },
                ].map((step, index) => (
                  <li
                    key={step.title}
                    className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5 surface-light:border-gray-200 surface-light:bg-white"
                  >
                    <span className="font-mono text-[9px] tabular-nums text-cyan-300 surface-light:text-cyan-700">
                      0{index + 1}
                    </span>
                    <p className="mt-1 text-[11px] font-semibold text-stone-100 surface-light:text-gray-900">
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-stone-400 surface-light:text-gray-600">
                      {step.detail}
                    </p>
                  </li>
                ))}
              </ol>
            </HelpSection>

            <HelpSection title="Set the project projection" meta="Required for map data">
              <p className="max-w-2xl text-[11.5px] leading-relaxed">
                Map imagery, GIS layers, address lookup and GPS stakeout all place data by coordinate
                system. Without a CRS the canvas has no correct origin or scale, so tiles cannot land in
                the right place.
              </p>
              <Panel className="p-2.5">
                <ol className="space-y-1.5 text-[10.5px] leading-relaxed">
                  <li className="flex gap-2">
                    <span className="font-mono text-[9px] text-stone-600">1</span>
                    <span>Open the <strong className="font-semibold text-stone-100 surface-light:text-gray-900">Map</strong> flyout in the canvas header.</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-mono text-[9px] text-stone-600">2</span>
                    <span>If it reads <strong className="font-semibold text-amber-300 surface-light:text-amber-700">Projection required</strong>, choose <strong className="font-semibold text-stone-100 surface-light:text-gray-900">Select projection</strong>.</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-mono text-[9px] text-stone-600">3</span>
                    <span>Pick a US State Plane zone, search a worldwide EPSG code, or use the GPS suggestion.</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-mono text-[9px] text-stone-600">4</span>
                    <span>The flyout then reports tile progress, imagery source and any load failure.</span>
                  </li>
                </ol>
                <p className="mt-2 border-t border-white/[0.06] pt-2 text-[9.5px] leading-relaxed text-stone-500 surface-light:border-gray-200 surface-light:text-gray-500">
                  Settings → Coordinate System sets the same value. The Map button spins while tiles load
                  and turns amber when a projection is missing.
                </p>
              </Panel>
            </HelpSection>

            <HelpSection title="The workspace" meta="4 primary areas">
              <p>The workspace has four distinct areas:</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  {
                    title: 'Agent rail',
                    detail: 'Use the rail to switch agents and their workspaces along the left edge.',
                  },
                  {
                    title: 'Canvas',
                    detail:
                      'Points, lines, centerlines, annotations, hatches, underlays, map imagery and the 3D viewer.',
                  },
                  {
                    title: 'Toolshelf',
                    detail:
                      'Holds docked tools, the Command Reference and agent panels along the right edge.'
                  },
                  {
                    title: 'Command bar',
                    detail:
                      'Owns the CAD command line, agent prompt and command feedback along the bottom.'
                  },
                ].map(area => (
                  <Panel key={area.title} className="p-2.5">
                    <p className="text-[11px] font-semibold text-stone-100 surface-light:text-gray-900">
                      {area.title}
                    </p>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-stone-400 surface-light:text-gray-600">
                      {area.detail}
                    </p>
                  </Panel>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-stone-600">
                  Also
                </span>
                {WORKSPACE_EXTRAS.map(label => (
                  <span
                    key={label}
                    className="rounded border border-white/[0.07] bg-white/[0.02] px-1.5 py-0.5 text-[9.5px] font-medium text-stone-400 surface-light:border-gray-200 surface-light:bg-white surface-light:text-gray-600"
                  >
                    {label}
                  </span>
                ))}
              </div>
              <p className="text-[9.5px] leading-relaxed text-stone-500">
                Feature Timeline is off by default; enable it in Settings → Feature Timeline.
              </p>
            </HelpSection>

            <HelpSection title="Agents" meta={`${AGENT_COUNT} in the catalog`}>
              <p className="max-w-2xl">
                Each agent keeps its own context and tools. The highlighted row is the agent you are using
                now. Availability can depend on the data, your key and the features enabled for the
                workspace.
              </p>

              <div
                className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 ${
                  currentAgent === AgentType.LSVZ_AGENT
                    ? 'border-cyan-400/40 bg-cyan-400/[0.07]'
                    : 'border-white/[0.08] bg-white/[0.025] surface-light:border-gray-200 surface-light:bg-white'
                }`}
              >
                <LsvzIcon
                  className="mt-0.5 h-5 w-5 shrink-0"
                  style={{ color: agentThemeColors[AgentType.LSVZ_AGENT] }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-[11.5px] font-semibold text-stone-100 surface-light:text-gray-900">
                      {agentConfig[AgentType.LSVZ_AGENT]?.label ?? 'LSAI Agent'}
                    </p>
                    {currentAgent === AgentType.LSVZ_AGENT && (
                      <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-1.5 py-px text-[8px] font-bold uppercase tracking-[0.12em] text-cyan-200 surface-light:border-cyan-600/30 surface-light:bg-cyan-50 surface-light:text-cyan-800">
                        current
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-stone-400 surface-light:text-gray-600">
                    {AGENT_DESCRIPTIONS[AgentType.LSVZ_AGENT]}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 pt-0.5">
                {AGENT_GROUPS.map(group => (
                  <div key={group.label} className="space-y-1.5">
                    <div className="flex items-baseline gap-2">
                      <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-stone-500">
                        {group.label}
                      </p>
                      <span className="font-mono text-[8.5px] tabular-nums text-stone-600">
                        {group.agents.length}
                      </span>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-2">
                      {group.agents.map(type => (
                        <AgentRow key={type} type={type} currentAgent={currentAgent} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </HelpSection>

            <HelpSection title="Projects & files" meta=".lsvz">
              <div className="grid gap-2 sm:grid-cols-3">
                {[
                  {
                    title: 'Save Session',
                    detail:
                      'File → Save Session writes geometry, source files, agent chats, settings and — when enabled — the feature timeline.',
                    icon: <DownloadIcon className="h-3.5 w-3.5 text-emerald-300 surface-light:text-emerald-700" />,
                  },
                  {
                    title: 'Open Session',
                    detail:
                      'File → Open Session restores an archive. Large projects can take a moment to unpack.',
                    icon: <ArrowUpTrayIcon className="h-3.5 w-3.5 text-sky-300 surface-light:text-sky-700" />,
                  },
                  {
                    title: 'Move a project',
                    detail:
                      'The projection is stored in the .lsvz. Confirm the CRS when a project crosses regions.',
                    icon: <MapIcon className="h-3.5 w-3.5 text-cyan-300 surface-light:text-cyan-700" />,
                  },
                ].map(item => (
                  <Panel key={item.title} className="p-2.5">
                    <div className="flex items-center gap-1.5">
                      {item.icon}
                      <p className="text-[11px] font-semibold text-stone-100 surface-light:text-gray-900">
                        {item.title}
                      </p>
                    </div>
                    <p className="mt-1 text-[10px] leading-relaxed text-stone-400 surface-light:text-gray-600">
                      {item.detail}
                    </p>
                  </Panel>
                ))}
              </div>
              <p className="text-[9.5px] leading-relaxed text-stone-500">
                Download DXF exports the current drawing. New Project starts a blank workspace.
              </p>
            </HelpSection>

            <HelpSection title="Shortcuts & practice" meta="Keyboard and command bar">
              <div className="grid gap-1 sm:grid-cols-2">
                {SHORTCUTS.map(item => (
                  <div
                    key={item.keys}
                    className="flex items-start gap-2 rounded-md border border-white/[0.06] bg-white/[0.015] px-2 py-1.5 surface-light:border-gray-200 surface-light:bg-white"
                  >
                    <kbd className="shrink-0 rounded border border-white/[0.12] bg-white/[0.04] px-1.5 py-px font-mono text-[9px] font-semibold text-stone-200 surface-light:border-gray-300 surface-light:bg-gray-100 surface-light:text-gray-700">
                      {item.keys}
                    </kbd>
                    <span className="text-[10px] leading-snug text-stone-400 surface-light:text-gray-600">
                      {item.detail}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-amber-400/25 bg-amber-400/[0.06] p-2.5 surface-light:border-amber-300 surface-light:bg-amber-50">
                <ExclamationTriangleIcon className="mt-[1px] h-3.5 w-3.5 shrink-0 text-amber-300 surface-light:text-amber-700" />
                <p className="text-[10.5px] leading-relaxed text-amber-100/90 surface-light:text-amber-900">
                  <strong className="font-semibold">Review before delivery.</strong> AI output — geometry,
                  calculations and reports — still needs a qualified reviewer's check.
                </p>
              </div>
            </HelpSection>
          </div>
        </main>

        {/* Footer */}
        <footer className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] bg-white/[0.02] px-5 py-3 surface-light:border-gray-200 surface-light:bg-gray-50">
          <p className="font-mono text-[9px] tabular-nums text-stone-500 surface-light:text-gray-500">
            {helpTopicCount} guides · reviewed {latestReview || 'recently'} · ? opens local help on any tool
          </p>
          <button
            type="button"
            onClick={onClose}
            className="black-hole-btn black-hole-btn--neutral rounded-lg px-5 py-1.5 text-[11px] font-semibold text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-300"
          >
            Close
          </button>
        </footer>
      </div>
    </div>
  );
};

export default HelpModal;
