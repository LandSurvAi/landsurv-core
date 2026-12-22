import React from 'react';
import type { TutorialSvgFigureId } from '../../data/tutorials/tutorialContent.ts';

interface TutorialFigureProps {
  className?: string;
  titleId: string;
  descId: string;
}

const FRAME = 'h-auto w-full';

/** Three source paths that end at a TIN surface. */
const SurfaceSourcesFigure: React.FC<TutorialFigureProps> = ({ className, titleId, descId }) => (
  <svg
    viewBox="0 0 760 280"
    role="img"
    aria-labelledby={titleId}
    aria-describedby={descId}
    className={className ?? FRAME}
  >
    <title id={titleId}>Three ways to a TIN surface</title>
    <desc id={descId}>
      Survey points build a Survey Points TIN directly. Contours and an imported .tin or LandXML file
      take an explicit route through TIN Surfaces.
    </desc>

    <defs>
      <marker id="ts-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0,0 L10,5 L0,10 z" className="fill-cyan-400/70" />
      </marker>
    </defs>

    {[
      { x: 24, label: 'Survey points', sub: 'CSV, TXT, canvas' },
      { x: 280, label: 'Contours', sub: 'from points' },
      { x: 536, label: 'Import file', sub: '.tin / .ait / LandXML' },
    ].map(box => (
      <g key={box.label}>
        <rect x={box.x} y="20" width="200" height="76" rx="10" className="fill-slate-900/60 stroke-slate-500/50" strokeWidth="1.5" />
        <text x={box.x + 100} y="52" textAnchor="middle" className="fill-slate-100 text-[15px] font-semibold">
          {box.label}
        </text>
        <text x={box.x + 100} y="76" textAnchor="middle" className="fill-slate-400 text-[11px]">
          {box.sub}
        </text>
        <line x1={box.x + 100} y1="96" x2={box.x + 100} y2="140" className="stroke-cyan-400/60" strokeWidth="1.5" markerEnd="url(#ts-arrow)" />
      </g>
    ))}

    <rect x="180" y="140" width="400" height="60" rx="10" className="fill-cyan-500/10 stroke-cyan-400/50" strokeWidth="1.5" />
    <text x="380" y="166" textAnchor="middle" className="fill-cyan-200 text-[14px] font-semibold">
      TIN Surfaces
    </text>
    <text x="380" y="185" textAnchor="middle" className="fill-cyan-100/70 text-[10.5px]">
      Choose the source, then build or import
    </text>

    <line x1="380" y1="200" x2="380" y2="228" className="stroke-cyan-400/60" strokeWidth="1.5" markerEnd="url(#ts-arrow)" />
    <rect x="250" y="228" width="260" height="38" rx="8" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.5" />
    <text x="380" y="252" textAnchor="middle" className="fill-slate-200 text-[12px] font-medium">
      Survey Points TIN · ready for slope bands
    </text>
  </svg>
);

/** Terrain cross-section with the three default bands. */
const SlopeBandsFigure: React.FC<TutorialFigureProps> = ({ className, titleId, descId }) => (
  <svg
    viewBox="0 0 760 300"
    role="img"
    aria-labelledby={titleId}
    aria-describedby={descId}
    className={className ?? FRAME}
  >
    <title id={titleId}>How percent slope is banded</title>
    <desc id={descId}>
      A terrain cross-section split into 0 to 15 percent, 15 to 30 percent, and 30 percent and above
      bands, with the formula rise divided by run times 100.
    </desc>

    <line x1="60" y1="228" x2="700" y2="228" className="stroke-slate-600" strokeWidth="1.5" />
    <line x1="60" y1="228" x2="60" y2="52" className="stroke-slate-600" strokeWidth="1.5" />
    <text x="40" y="60" textAnchor="end" className="fill-slate-400 text-[10px]">elev.</text>
    <text x="700" y="250" textAnchor="end" className="fill-slate-400 text-[10px]">distance</text>

    <path d="M60 218 L222 200 L384 158 L546 96 L700 60 L700 228 L60 228 Z" className="fill-slate-800/50" />
    <path d="M60 218 L700 60" fill="none" className="stroke-slate-300" strokeWidth="2" />

    <path d="M60 218 L222 200 L384 158 L546 96 L700 60 L700 228 L60 228 Z" className="fill-emerald-500/10" />
    <path d="M222 200 L384 158 L546 96 L700 60 L700 228 L222 228 Z" className="fill-amber-500/15" />
    <path d="M384 158 L546 96 L700 60 L700 228 L384 228 Z" className="fill-rose-500/20" />

    <line x1="222" y1="200" x2="222" y2="228" className="stroke-emerald-400/70" strokeWidth="1.2" strokeDasharray="3 3" />
    <line x1="384" y1="158" x2="384" y2="228" className="stroke-amber-400/70" strokeWidth="1.2" strokeDasharray="3 3" />
    <line x1="546" y1="96" x2="546" y2="228" className="stroke-rose-400/70" strokeWidth="1.2" strokeDasharray="3 3" />

    <text x="128" y="268" textAnchor="middle" className="fill-emerald-300 text-[11px] font-semibold">0–15%</text>
    <text x="303" y="268" textAnchor="middle" className="fill-amber-300 text-[11px] font-semibold">15–30%</text>
    <text x="465" y="268" textAnchor="middle" className="fill-rose-300 text-[11px] font-semibold">30% +</text>

    <rect x="560" y="182" width="180" height="44" rx="8" className="fill-slate-900/80 stroke-slate-600/70" strokeWidth="1.2" />
    <text x="650" y="200" textAnchor="middle" className="fill-slate-300 text-[10.5px]">percent slope</text>
    <text x="650" y="217" textAnchor="middle" className="fill-cyan-200 text-[13px] font-semibold">rise ÷ run × 100</text>

    <text x="70" y="72" className="fill-slate-500 text-[10px]">Band edges are slope values, not contours.</text>
  </svg>
);

/** Two import routes into the point workspace. */
const PointImportFlowFigure: React.FC<TutorialFigureProps> = ({ className, titleId, descId }) => (
  <svg
    viewBox="0 0 760 300"
    role="img"
    aria-labelledby={titleId}
    aria-describedby={descId}
    className={className ?? FRAME}
  >
    <title id={titleId}>Two import routes, one workspace</title>
    <desc id={descId}>
      Point files enter through the Point Editor intake and land in Unsaved Points for naming, or through
      Point Workspace Import, which creates a list named after the file.
    </desc>

    <defs>
      <marker id="pi-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0,0 L10,5 L0,10 z" className="fill-cyan-400/70" />
      </marker>
    </defs>

    <rect x="20" y="36" width="210" height="104" rx="11" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.4" />
    <text x="125" y="64" textAnchor="middle" className="fill-slate-100 text-[13px] font-semibold">Point Editor intake</text>
    <text x="125" y="86" textAnchor="middle" className="fill-slate-400 text-[10.5px]">Drop .csv / .txt</text>
    <text x="125" y="104" textAnchor="middle" className="fill-slate-400 text-[10.5px]">or a whole folder</text>

    <line x1="232" y1="88" x2="286" y2="88" className="stroke-cyan-400/70" strokeWidth="1.5" markerEnd="url(#pi-arrow)" />

    <rect x="292" y="36" width="196" height="104" rx="11" className="fill-cyan-500/10 stroke-cyan-400/50" strokeWidth="1.4" />
    <text x="390" y="64" textAnchor="middle" className="fill-cyan-100 text-[13px] font-semibold">Unsaved Points</text>
    <text x="390" y="86" textAnchor="middle" className="fill-cyan-100/70 text-[10.5px]">All dropped files</text>
    <text x="390" y="104" textAnchor="middle" className="fill-cyan-100/70 text-[10.5px]">land together</text>

    <line x1="390" y1="142" x2="390" y2="180" className="stroke-cyan-400/70" strokeWidth="1.5" markerEnd="url(#pi-arrow)" />

    <rect x="292" y="184" width="196" height="76" rx="10" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.3" />
    <text x="390" y="210" textAnchor="middle" className="fill-slate-200 text-[11.5px] font-semibold">Name + Save</text>
    <text x="390" y="230" textAnchor="middle" className="fill-slate-400 text-[10px]">or Merge into a list</text>

    <rect x="534" y="36" width="206" height="104" rx="11" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.4" />
    <text x="637" y="64" textAnchor="middle" className="fill-slate-100 text-[13px] font-semibold">Point Workspace</text>
    <text x="637" y="86" textAnchor="middle" className="fill-cyan-200 text-[11px] font-semibold">Import</text>
    <text x="637" y="104" textAnchor="middle" className="fill-slate-400 text-[10px]">list named after the file</text>

    <line x1="637" y1="142" x2="637" y2="180" className="stroke-cyan-400/70" strokeWidth="1.5" markerEnd="url(#pi-arrow)" />

    <rect x="534" y="184" width="206" height="76" rx="10" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.3" />
    <text x="637" y="210" textAnchor="middle" className="fill-slate-200 text-[11.5px] font-semibold">Named list</text>
    <text x="637" y="230" textAnchor="middle" className="fill-slate-400 text-[10px]">visible on the canvas</text>
  </svg>
);

/** Three point-creation paths converge on Unsaved Points. */
const PointAddPathsFigure: React.FC<TutorialFigureProps> = ({ className, titleId, descId }) => (
  <svg
    viewBox="0 0 760 300"
    role="img"
    aria-labelledby={titleId}
    aria-describedby={descId}
    className={className ?? FRAME}
  >
    <title id={titleId}>Three ways to add a point</title>
    <desc id={descId}>
      The New point form, the Add Point surface, and the canvas Point tool all feed the same CACP-numbered
      Unsaved Points store, which is then saved or merged into a list.
    </desc>

    <defs>
      <marker id="pa-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0,0 L10,5 L0,10 z" className="fill-cyan-400/70" />
      </marker>
    </defs>

    {[
      {
        x: 18,
        title: 'New point form',
        line1: 'N/E · Lat/Lon · Plus Code',
        line2: 'Add Point',
      },
      {
        x: 268,
        title: 'Add Point surface',
        line1: 'Pick on Canvas (Osnap)',
        line2: 'Add Point to Project',
      },
      {
        x: 518,
        title: 'Point tool (P)',
        line1: 'Click the canvas',
        line2: 'Esc to finish',
      },
    ].map(card => (
      <g key={card.title}>
        <rect x={card.x} y="28" width="224" height="104" rx="11" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.4" />
        <text x={card.x + 112} y="56" textAnchor="middle" className="fill-slate-100 text-[12.5px] font-semibold">{card.title}</text>
        <text x={card.x + 112} y="80" textAnchor="middle" className="fill-slate-400 text-[10px]">{card.line1}</text>
        <text x={card.x + 112} y="98" textAnchor="middle" className="fill-cyan-200/80 text-[10px]">{card.line2}</text>
        <line x1={card.x + 112} y1="134" x2={card.x + 112} y2="168" className="stroke-cyan-400/60" strokeWidth="1.4" markerEnd="url(#pa-arrow)" />
      </g>
    ))}

    <rect x="238" y="172" width="284" height="52" rx="10" className="fill-cyan-500/10 stroke-cyan-400/50" strokeWidth="1.4" />
    <text x="380" y="194" textAnchor="middle" className="fill-cyan-100 text-[12.5px] font-semibold">Unsaved Points</text>
    <text x="380" y="212" textAnchor="middle" className="fill-cyan-100/70 text-[10px]">Same CACP point-number series</text>

    <line x1="380" y1="226" x2="380" y2="252" className="stroke-cyan-400/60" strokeWidth="1.4" markerEnd="url(#pa-arrow)" />
    <rect x="238" y="256" width="284" height="32" rx="8" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.2" />
    <text x="380" y="277" textAnchor="middle" className="fill-slate-200 text-[10.5px] font-semibold">Save or Merge into a list</text>
  </svg>
);

/** Point Workspace list controls and the unsaved banner. */
const PointListControlsFigure: React.FC<TutorialFigureProps> = ({ className, titleId, descId }) => (
  <svg
    viewBox="0 0 760 330"
    role="img"
    aria-labelledby={titleId}
    aria-describedby={descId}
    className={className ?? FRAME}
  >
    <title id={titleId}>List controls and the unsaved banner</title>
    <desc id={descId}>
      A Point Workspace list header with total, unsaved, duplicate, and visible counts; eye, context, and
      delete controls; and an unsaved points banner with Name, Save, Merge, and a target-list dropdown.
    </desc>

    <rect x="30" y="16" width="700" height="298" rx="14" className="fill-slate-950/85 stroke-slate-600/60" strokeWidth="1.4" />
    <text x="52" y="44" className="fill-slate-300 text-[10px] font-bold uppercase tracking-[0.14em]">Point Workspace</text>

    {[
      { x: 52, w: 102, label: '1,284 total', tone: 'fill-slate-200' },
      { x: 164, w: 106, label: '0 unsaved', tone: 'fill-cyan-200' },
      { x: 280, w: 116, label: '3 duplicates', tone: 'fill-rose-200' },
      { x: 406, w: 112, label: '1,150 visible', tone: 'fill-emerald-200' },
    ].map(chip => (
      <g key={chip.label}>
        <rect x={chip.x} y="58" width={chip.w} height="22" rx="6" className="fill-slate-900/70 stroke-slate-700" strokeWidth="1" />
        <text x={chip.x + chip.w / 2} y="73" textAnchor="middle" className={`${chip.tone} text-[9.5px] font-semibold`}>{chip.label}</text>
      </g>
    ))}

    <rect x="48" y="98" width="664" height="58" rx="9" className="fill-slate-900/80 stroke-slate-600/70" strokeWidth="1.2" />
    <text x="64" y="122" className="fill-slate-100 text-[11.5px] font-semibold">TOPO_2026-11-28</text>
    <text x="64" y="140" className="fill-slate-500 text-[9.5px]">128 pts</text>

    <ellipse cx="600" cy="126" rx="9" ry="6" className="fill-none stroke-yellow-300/80" strokeWidth="1.4" />
    <circle cx="600" cy="126" r="2.5" className="fill-yellow-300/80" />
    <rect x="622" y="117" width="18" height="18" rx="5" className="fill-cyan-400/10 stroke-cyan-400/60" strokeWidth="1.2" />
    <text x="631" y="130" textAnchor="middle" className="fill-cyan-200 text-[8px] font-bold">AI</text>
    <rect x="656" y="119" width="14" height="14" rx="3" className="fill-rose-400/10 stroke-rose-400/60" strokeWidth="1.2" />
    <path d="M676 120 l6 6 -6 6" fill="none" className="stroke-slate-500" strokeWidth="1.4" />

    <text x="64" y="174" className="fill-yellow-200/80 text-[9px]">Eye = canvas visibility</text>
    <text x="226" y="174" className="fill-cyan-200/80 text-[9px]">Chip = agent context</text>
    <text x="386" y="174" className="fill-rose-200/80 text-[9px]">Eraser twice = delete</text>
    <text x="558" y="174" className="fill-slate-400 text-[9px]">Double-click name = rename</text>

    <rect x="48" y="196" width="664" height="74" rx="9" className="fill-cyan-400/[0.05] stroke-cyan-400/25" strokeWidth="1.2" />
    <text x="64" y="220" className="fill-cyan-200 text-[10.5px] font-semibold">3 unsaved</text>
    <rect x="136" y="206" width="150" height="24" rx="5" className="fill-slate-900/80 stroke-slate-600" strokeWidth="1" />
    <text x="146" y="222" className="fill-slate-500 text-[9.5px]">Name...</text>
    <rect x="294" y="206" width="54" height="24" rx="5" className="fill-cyan-500/20 stroke-cyan-400/50" strokeWidth="1.1" />
    <text x="321" y="222" textAnchor="middle" className="fill-cyan-100 text-[9.5px] font-semibold">Save</text>
    <rect x="360" y="206" width="186" height="24" rx="5" className="fill-slate-900/80 stroke-slate-600" strokeWidth="1" />
    <text x="370" y="222" className="fill-slate-300 text-[9.5px]">TOPO_2026-11-28</text>
    <rect x="554" y="206" width="62" height="24" rx="5" className="fill-blue-500/20 stroke-blue-400/50" strokeWidth="1.1" />
    <text x="585" y="222" textAnchor="middle" className="fill-blue-100 text-[9.5px] font-semibold">Merge</text>
    <text x="64" y="252" className="fill-slate-500 text-[9px]">Save creates a new list · Merge appends to the selected list · Duplicates are skipped</text>

    <text x="52" y="296" className="fill-slate-500 text-[9px]">The eye and the agent-context chip are independent settings.</text>
  </svg>
);

/** AOI scope versus the geocoded description route. */
const FemaAoiScopeFigure: React.FC<TutorialFigureProps> = ({ className, titleId, descId }) => (
  <svg
    viewBox="0 0 760 310"
    role="img"
    aria-labelledby={titleId}
    aria-describedby={descId}
    className={className ?? FRAME}
  >
    <title id={titleId}>The AOI is the query and the clip</title>
    <desc id={descId}>
      A held AOI or inclusion boundary feeds a clipped NFHL query that returns flood zones and BFE
      lines trimmed to the project. The AI Description route geocodes a wider envelope and returns
      unclipped zones.
    </desc>

    <defs>
      <marker id="fa-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0,0 L10,5 L0,10 z" className="fill-cyan-400/70" />
      </marker>
    </defs>

    <text x="20" y="18" className="fill-emerald-300 text-[10px] font-bold uppercase tracking-[0.14em]">
      Inclusion Area route
    </text>

    <rect x="20" y="28" width="220" height="72" rx="10" className="fill-emerald-500/10 stroke-emerald-400/45" strokeWidth="1.4" />
    <text x="130" y="54" textAnchor="middle" className="fill-emerald-100 text-[13px] font-semibold">Held AOI</text>
    <text x="130" y="74" textAnchor="middle" className="fill-emerald-100/70 text-[10px]">drawn · address · deed · inclusion</text>
    <text x="130" y="90" textAnchor="middle" className="fill-emerald-100/50 text-[9.5px]">overrides the inclusion selector</text>

    <line x1="242" y1="64" x2="286" y2="64" className="stroke-cyan-400/70" strokeWidth="1.5" markerEnd="url(#fa-arrow)" />

    <rect x="292" y="28" width="180" height="72" rx="10" className="fill-cyan-500/10 stroke-cyan-400/50" strokeWidth="1.4" />
    <text x="382" y="52" textAnchor="middle" className="fill-cyan-100 text-[12.5px] font-semibold">NFHL query</text>
    <text x="382" y="70" textAnchor="middle" className="fill-cyan-100/70 text-[10px]">AOI bbox + clip mask</text>
    <text x="382" y="86" textAnchor="middle" className="fill-cyan-100/50 text-[9.5px]">reprojected to the project CRS</text>

    <line x1="474" y1="64" x2="518" y2="64" className="stroke-cyan-400/70" strokeWidth="1.5" markerEnd="url(#fa-arrow)" />

    <rect x="524" y="28" width="216" height="72" rx="10" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.4" />
    <text x="632" y="52" textAnchor="middle" className="fill-slate-100 text-[12.5px] font-semibold">Flood zones + BFEs</text>
    <text x="632" y="70" textAnchor="middle" className="fill-slate-400 text-[10px]">FEMA-FLOOD-&lt;ZONE&gt; and FEMA-BFE</text>
    <text x="632" y="86" textAnchor="middle" className="fill-emerald-200/80 text-[9.5px]">trimmed to the held boundary</text>

    <line x1="20" y1="122" x2="740" y2="122" className="stroke-slate-700/70" strokeWidth="1" strokeDasharray="4 4" />

    <text x="20" y="146" className="fill-amber-300 text-[10px] font-bold uppercase tracking-[0.14em]">
      AI Description route
    </text>

    <rect x="20" y="156" width="220" height="72" rx="10" className="fill-amber-500/[0.07] stroke-amber-400/40" strokeWidth="1.4" />
    <text x="130" y="182" textAnchor="middle" className="fill-amber-100 text-[13px] font-semibold">Address or place</text>
    <text x="130" y="200" textAnchor="middle" className="fill-amber-100/70 text-[10px]">Census / OpenStreetMap</text>
    <text x="130" y="216" textAnchor="middle" className="fill-amber-100/50 text-[9.5px]">typed into the panel</text>

    <line x1="242" y1="192" x2="286" y2="192" className="stroke-amber-400/60" strokeWidth="1.5" markerEnd="url(#fa-arrow)" />

    <rect x="292" y="156" width="180" height="72" rx="10" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.4" />
    <text x="382" y="180" textAnchor="middle" className="fill-slate-100 text-[12.5px] font-semibold">Envelope</text>
    <text x="382" y="198" textAnchor="middle" className="fill-slate-400 text-[10px]">minimum ~11 km area</text>
    <text x="382" y="214" textAnchor="middle" className="fill-slate-500 text-[9.5px]">no project clip</text>

    <line x1="474" y1="192" x2="518" y2="192" className="stroke-amber-400/60" strokeWidth="1.5" markerEnd="url(#fa-arrow)" />

    <rect x="524" y="156" width="216" height="72" rx="10" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.4" />
    <text x="632" y="180" textAnchor="middle" className="fill-slate-100 text-[12.5px] font-semibold">Flood zones</text>
    <text x="632" y="198" textAnchor="middle" className="fill-slate-400 text-[10px]">unclipped regulatory map</text>
    <text x="632" y="214" textAnchor="middle" className="fill-amber-200/80 text-[9.5px]">locator, not an exhibit limit</text>

    <text x="20" y="258" className="fill-slate-500 text-[9.5px]">
      A held AOI beats the Inclusion Boundary selector in the Flood Zone Agent.
    </text>
    <text x="20" y="276" className="fill-slate-500 text-[9.5px]">
      Clip before drawing, so the returned polygons never extend past the scope you chose.
    </text>
    <text x="20" y="296" className="fill-slate-600 text-[9px]">
      NFHL is a public screening layer — verify the effective FIRM panel before relying on it.
    </text>
  </svg>
);

/** NFHL response mapped onto CAD layers. */
const FemaLayerMapFigure: React.FC<TutorialFigureProps> = ({ className, titleId, descId }) => (
  <svg
    viewBox="0 0 760 340"
    role="img"
    aria-labelledby={titleId}
    aria-describedby={descId}
    className={className ?? FRAME}
  >
    <title id={titleId}>What lands on the canvas</title>
    <desc id={descId}>
      Flood zones become one FEMA-FLOOD zone layer each, BFE lines become FEMA-BFE, and optional
      reference layers become FEMA-NFHL layers. Hatches and callouts share the same layers and record.
    </desc>

    <defs>
      <marker id="fl-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M0,0 L10,5 L0,10 z" className="fill-cyan-400/70" />
      </marker>
    </defs>

    <rect x="250" y="14" width="260" height="56" rx="10" className="fill-cyan-500/10 stroke-cyan-400/50" strokeWidth="1.4" />
    <text x="380" y="38" textAnchor="middle" className="fill-cyan-100 text-[13px] font-semibold">FEMA NFHL response</text>
    <text x="380" y="56" textAnchor="middle" className="fill-cyan-100/70 text-[10px]">clipped to the AOI, reprojected to the project CRS</text>

    {[
      { x: 380, y: 70, x2: 130, label: 'Flood zones' },
      { x: 380, y: 70, x2: 380, label: 'BFE lines' },
      { x: 380, y: 70, x2: 630, label: 'Reference layers' },
    ].map(branch => (
      <line
        key={branch.label}
        x1={branch.x}
        y1={branch.y}
        x2={branch.x2}
        y2="112"
        className="stroke-cyan-400/50"
        strokeWidth="1.4"
        markerEnd="url(#fl-arrow)"
      />
    ))}

    <rect x="20" y="116" width="220" height="52" rx="9" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.3" />
    <text x="130" y="138" textAnchor="middle" className="fill-slate-100 text-[12px] font-semibold">Flood zones</text>
    <text x="130" y="154" textAnchor="middle" className="fill-slate-400 text-[9.5px]">one layer per zone code</text>

    <rect x="270" y="116" width="220" height="52" rx="9" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.3" />
    <text x="380" y="138" textAnchor="middle" className="fill-slate-100 text-[12px] font-semibold">BFE lines</text>
    <text x="380" y="154" textAnchor="middle" className="fill-slate-400 text-[9.5px]">dashed, with elevation callouts</text>

    <rect x="520" y="116" width="220" height="52" rx="9" className="fill-slate-900/70 stroke-slate-500/50" strokeWidth="1.3" />
    <text x="630" y="138" textAnchor="middle" className="fill-slate-100 text-[12px] font-semibold">Reference layers</text>
    <text x="630" y="154" textAnchor="middle" className="fill-slate-400 text-[9.5px]">optional · off by default</text>

    {[
      { x: 20, y: 186, w: 220, rows: ['FEMA-FLOOD-AE', 'FEMA-FLOOD-X', 'FEMA-FLOOD-<ZONE>'] },
      { x: 270, y: 186, w: 220, rows: ['FEMA-BFE'] },
      { x: 520, y: 186, w: 220, rows: ['FEMA-NFHL-XS', 'FEMA-NFHL-JURISDICTION', 'FEMA-NFHL-*'] },
    ].map(group => (
      <g key={group.x}>
        {group.rows.map((row, index) => (
          <g key={row}>
            <rect
              x={group.x}
              y={group.y + index * 30}
              width={group.w}
              height="24"
              rx="5"
              className="fill-slate-950/80 stroke-slate-600/60"
              strokeWidth="1"
            />
            <text
              x={group.x + group.w / 2}
              y={group.y + index * 30 + 16}
              textAnchor="middle"
              className="fill-cyan-200/90 font-mono text-[10px]"
            >
              {row}
            </text>
          </g>
        ))}
      </g>
    ))}

    <text x="20" y="306" className="fill-slate-500 text-[9.5px]">
      Hatch, boundary line, and centroid callout share the zone layer; Data Visibility can hide one zone at a time.
    </text>
    <text x="20" y="324" className="fill-slate-500 text-[9.5px]">
      The linked generation stores the query, BFE choice, clipping state, and result counts for the next run.
    </text>
  </svg>
);

export const TUTORIAL_FIGURE_COMPONENTS: Record<
  TutorialSvgFigureId,
  React.FC<{ className?: string; titleId: string; descId: string }>
> = {
  'surface-sources': SurfaceSourcesFigure,
  'slope-bands': SlopeBandsFigure,
  'point-import-flow': PointImportFlowFigure,
  'point-add-paths': PointAddPathsFigure,
  'point-list-controls': PointListControlsFigure,
  'fema-aoi-scope': FemaAoiScopeFigure,
  'fema-layer-map': FemaLayerMapFigure,
};
