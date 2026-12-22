/**
 * Help topic registry.
 *
 * This module is intentionally data-only: no React, no UI imports. The A2UI
 * help surfaces, the docs article, the surface console, the command line, and
 * the agent all resolve topics here, so adding help for a new surface is a
 * data change rather than a new panel.
 *
 * Every topic carries a documentation.landsurv.ai slug. The public article is
 * the canonical long-form destination; the registry owns the short explainer
 * and the shared how-to strings the article imports.
 */

import type { A2UIWidgetType } from '../../types.ts';

export type HelpTopicId = string;
export type HelpAudience = 'workspace' | 'public';

export type HelpGroupId =
  | 'getting-started'
  | 'capture'
  | 'workspace'
  | 'design'
  | 'system';

export interface HelpDocRef {
  /** Article id in DOC_ARTICLES, used as ?doc=<slug>. */
  slug: string;
  /** Optional override for the CTA label. */
  label?: string;
}

export type HelpBlock =
  | { kind: 'prose'; title?: string; paragraphs: string[] }
  | { kind: 'steps'; title?: string; steps: Array<{ title: string; detail: string }> }
  | { kind: 'checklist'; title?: string; items: string[] }
  | { kind: 'callout'; tone: 'info' | 'tip' | 'warning'; title: string; text: string }
  | { kind: 'related'; title?: string; topicIds: HelpTopicId[] };

export interface HelpRecordingChapter {
  id: string;
  title: string;
  description?: string;
  /** Shown only when known; never fabricated. */
  durationLabel?: string;
  /** When absent, the row renders disabled with "Recording coming soon". */
  videoUrl?: string;
  posterUrl?: string;
  provider?: 'youtube' | 'vimeo' | 'self';
}

export interface HelpTopic {
  id: HelpTopicId;
  title: string;
  /** Small label above the title, e.g. "Area of Interest". */
  eyebrow: string;
  /** One sentence used by the index, search, and agent card. Max 140 chars. */
  summary: string;
  group: HelpGroupId;
  audiences: HelpAudience[];
  /** A2UI catalog definition ids this topic answers for. */
  surfaceIds: string[];
  /** Optional widget-level mapping for inline/chat surfaces. */
  widgetTypes?: A2UIWidgetType[];
  keywords: string[];
  doc: HelpDocRef;
  /**
   * Numeric dotted comparison against APP_VERSION (YY.MM.DD.patch).
   * Missing segments default to 0. No caret/tilde ranges.
   */
  appliesTo?: { minAppVersion?: string; maxAppVersion?: string };
  /** ISO date (YYYY-MM-DD) of the last human review. */
  reviewedAt: string;
  blocks: HelpBlock[];
  /** Declared now; URLs added when recordings exist. */
  chapters?: HelpRecordingChapter[];
}

export const HELP_GROUP_LABELS: Record<HelpGroupId, string> = {
  'getting-started': 'Getting started',
  capture: 'Capture',
  workspace: 'Workspace',
  design: 'Design',
  system: 'System',
};

export const HELP_DOCS_BASE = 'https://documentation.landsurv.ai';

/** Canonical public documentation URL for a help topic slug. */
export function helpDocUrl(slug: string): string {
  return `${HELP_DOCS_BASE}?doc=${encodeURIComponent(slug)}`;
}

/**
 * Shared copy consumed by the docs article so the public page and the in-app
 * explainer cannot describe different steps.
 */
export const AOI_HELP_COPY = {
  concept: [
    'An Area of Interest is a held boundary that tells LandSurv.ai which part of the project you are working on. It is not a zoom level and it is not a drawing layer. Once held, it becomes the spatial scope for incoming data and for tools that need an extent.',
    'You can draw an AOI, create one from an address or place, or promote an existing inclusion or recorded deed boundary.',
  ],
  affects: [
    'Parcels, soils, contours, and other imports are clipped to the held AOI.',
    'Visual QA uses the AOI as its extent.',
    'The active AOI takes precedence over the inclusion boundary.',
    'The footprint card shows segment count and area for the held boundary.',
  ],
  precedence:
    'An active AOI overrides the inclusion boundary. Release it to return to normal inclusion clipping. Releasing an AOI does not delete it; removing it does.',
  ways: [
    {
      title: 'Draw it',
      detail:
        'Choose Draw AOI, then click the canvas to start the boundary. Close the loop to hold it.',
    },
    {
      title: 'Find it',
      detail:
        'Enter a street address or place and press Enter or Create AOI. Picking a suggestion fills the field and creates the AOI when the surface supports it. Zoom only moves the map; it does not hold an AOI.',
    },
    {
      title: 'Promote it',
      detail:
        'Choose Use on an inclusion boundary or a recorded deed boundary. An inclusion needs at least three visible segments; a deed boundary must close into a usable loop. The boundary is copied into a held AOI.',
    },
  ],
  holdRelease: [
    'Hold — Create one from an address, an inclusion, or a deed boundary. All three creation paths hold the new AOI automatically. You can also click any existing boundary in Held AOIs. The status pill changes from None to Held.',
    'Switch — Click another held AOI. The previous one stays in the list but is no longer active.',
    'Release — Click Release to clear the active AOI without deleting it. Click the trash control only when the boundary should be removed.',
  ],
  addressCaveat:
    'Address suggestions come from Census and OpenStreetMap data. They are suitable for scoping a search, not for establishing a legal boundary. For record geometry, use a deed boundary, an inclusion boundary, or draw from the record. Creating an address AOI also requires a project projection. If none is set, the surface reports the error instead of guessing a coordinate system.',
} as const;

export const AOI_RECORDING_CHAPTERS: readonly HelpRecordingChapter[] = [
  {
    id: 'aoi-draw',
    title: 'Draw and hold an AOI on the canvas',
  },
  {
    id: 'aoi-address',
    title: 'Create an AOI from an address or place',
  },
  {
    id: 'aoi-promote',
    title: 'Promote an inclusion or deed boundary',
  },
  {
    id: 'aoi-hold-release',
    title: 'Hold, switch, and release an AOI',
  },
] as const;

const MARKUP_PEN_RECORDING_CHAPTERS: readonly HelpRecordingChapter[] = [
  { id: 'markup-pen-mark', title: 'Mark a correction on the canvas' },
  { id: 'markup-pen-intent', title: 'Attach Change, Add, or Verify intent' },
  { id: 'markup-pen-send', title: 'Send the mark to the drafter' },
];

const REDLINE_RECORDING_CHAPTERS: readonly HelpRecordingChapter[] = [
  { id: 'redline-upload', title: 'Upload and register a marked-up plan set' },
  { id: 'redline-calibrate', title: 'Calibrate sheets with two points' },
  { id: 'redline-worklist', title: 'Review and number the worklist' },
];

const POINT_EDITOR_RECORDING_CHAPTERS: readonly HelpRecordingChapter[] = [
  { id: 'point-editor-add', title: 'Add a point from the surface or canvas' },
  { id: 'point-editor-import', title: 'Import a PNEZD or CSV point file' },
  { id: 'point-editor-organize', title: 'Organize point lists and visibility' },
];

const COMMAND_REFERENCE_RECORDING_CHAPTERS: readonly HelpRecordingChapter[] = [
  { id: 'command-reference-open', title: 'Open the command reference' },
  { id: 'command-reference-find', title: 'Find a command and its alias' },
  { id: 'command-reference-run', title: 'Run a command from the reference' },
];

export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    id: 'aoi-overview',
    title: 'Scope the project with an AOI',
    eyebrow: 'Area of Interest',
    summary:
      'Hold a boundary to clip imports and set the extent for parcels, soils, contours, and Visual QA.',
    group: 'capture',
    audiences: ['workspace'],
    surfaceIds: ['area-of-interest'],
    widgetTypes: ['area-of-interest'],
    keywords: [
      'aoi',
      'area of interest',
      'area',
      'scope',
      'clip',
      'clipping',
      'inclusion',
      'boundary',
      'address',
      'parcels',
      'soils',
      'contours',
      'visual qa',
      'hold',
      'release',
    ],
    doc: { slug: 'aoi-overview' },
    appliesTo: { minAppVersion: '26.11.0' },
    reviewedAt: '2026-11-28',
    blocks: [
      {
        kind: 'prose',
        title: 'What an AOI is',
        paragraphs: [...AOI_HELP_COPY.concept],
      },
      {
        kind: 'checklist',
        title: 'What a held AOI affects',
        items: [...AOI_HELP_COPY.affects],
      },
      {
        kind: 'callout',
        tone: 'warning',
        title: 'Precedence',
        text: AOI_HELP_COPY.precedence,
      },
      {
        kind: 'steps',
        title: 'Three ways to set an AOI',
        steps: AOI_HELP_COPY.ways.map(way => ({ title: way.title, detail: way.detail })),
      },
      {
        kind: 'steps',
        title: 'Hold, switch, and release',
        steps: [
          {
            title: 'Hold',
            detail:
              'Create one from an address, an inclusion, or a deed boundary. All three creation paths hold the new AOI automatically. You can also click any existing boundary in Held AOIs. The status pill changes from None to Held.',
          },
          {
            title: 'Switch',
            detail:
              'Click another held AOI. The previous one stays in the list but is no longer active.',
          },
          {
            title: 'Release',
            detail:
              'Click Release to clear the active AOI without deleting it. Click the trash control only when the boundary should be removed.',
          },
        ],
      },
      {
        kind: 'prose',
        title: 'Address lookup is a locator, not a survey',
        paragraphs: [AOI_HELP_COPY.addressCaveat],
      },
    ],
    chapters: [...AOI_RECORDING_CHAPTERS],
  },
  {
    id: 'markup-pen-overview',
    title: 'Explain a change with temporary ink',
    eyebrow: 'Markup Pen',
    summary:
      'Sketch a spatial correction on the canvas, attach its intent, and send it to the drafter without creating CAD geometry.',
    group: 'design',
    audiences: ['workspace'],
    surfaceIds: [],
    keywords: [
      'markup pen',
      'markup',
      'ink',
      'quick thought',
      'redline sketch',
      'change add verify',
      'eraser',
      'world anchored',
    ],
    doc: { slug: 'markup-pen-guide' },
    appliesTo: { minAppVersion: '26.11.27' },
    reviewedAt: '2026-11-28',
    blocks: [
      {
        kind: 'prose',
        title: 'What the pen is for',
        paragraphs: [
          'The Markup Pen is temporary ink on the live canvas. Sketch where a change belongs, add the instruction in the agent note, and send both together. It is for explaining one drafting turn, not for producing survey geometry.',
          'Ink never becomes a line, annotation, hatch, or CAD entity. It stays out of exports, timeline geometry, and every other agent context, and it is not the same thing as an uploaded redline PDF.',
        ],
      },
      {
        kind: 'steps',
        title: 'Mark and send a change',
        steps: [
          {
            title: 'Arm the pen',
            detail:
              'Choose Mark up on the command bar. The tool strip opens above the command bar with Pen, Line, Arrow, and Eraser.',
          },
          {
            title: 'Choose the intent',
            detail:
              'Red Change corrects existing work, blue Add adds or moves work, and amber Verify asks the agent to check the mark against the design or the field.',
          },
          {
            title: 'Sketch and note',
            detail:
              'Draw on the plan, then type the instruction in the agent note. The send combines both; an empty note falls back to “Apply the marked-up change.”',
          },
          {
            title: 'Send to the drafter',
            detail:
              'The app sends the full viewport and a detail crop plus summary stroke data. Civil Drafter runs its Refine pass; other supported agents handle the mark in their normal chat turn.',
          },
        ],
      },
      {
        kind: 'checklist',
        title: 'Good to know',
        items: [
          'Line and arrow anchors snap to endpoints and intersections; freehand ink does not snap.',
          'Ink is stored in project coordinates and stays on the plan through pan, zoom, and resize.',
          'A session is capped at 40 strokes and 20,000 points; Clear is undoable.',
          'Esc disarms the pen and keeps the ink.',
        ],
      },
      {
        kind: 'callout',
        tone: 'info',
        title: 'Not the Redline Agent',
        text: 'The Redline Agent reads annotations embedded in uploaded PDFs and keeps a durable numbered worklist. The Markup Pen is ephemeral canvas ink attached to one Quick Thought send, with no worklist or revision block.',
      },
    ],
    chapters: [...MARKUP_PEN_RECORDING_CHAPTERS],
  },
  {
    id: 'redline-overview',
    title: 'Turn plan markups into a worklist',
    eyebrow: 'Redline',
    summary:
      'Upload annotated plans, calibrate the sheets, and review a numbered correction worklist with revision context.',
    group: 'capture',
    audiences: ['workspace'],
    surfaceIds: ['capture-redline'],
    widgetTypes: ['redline-upload'],
    keywords: [
      'redline',
      'annotated pdf',
      'plan markup',
      'worklist',
      'review items',
      'sheet calibration',
      'revisions',
      'quality control',
    ],
    doc: { slug: 'redline-agent-guide' },
    appliesTo: { minAppVersion: '26.11.0' },
    reviewedAt: '2026-11-28',
    blocks: [
      {
        kind: 'prose',
        title: 'What a redline run produces',
        paragraphs: [
          'The Redline Agent reads a PDF package of marked-up plans and turns reviewer annotations into a numbered correction worklist. It proposes and organizes the work; it does not approve the changes.',
          'Each run keeps its sheet registrations, calibration, inventoried markups, worklist decisions, revision block, and warnings so a reviewer can audit the proposal without reopening every sheet.',
        ],
      },
      {
        kind: 'steps',
        title: 'Run a redline review',
        steps: [
          {
            title: 'Upload the package',
            detail:
              'Open Redline review and add the marked-up PDF set. Source PDFs stay in the project PDF store.',
          },
          {
            title: 'Register the sheets',
            detail:
              'Identify each sheet in the package so every markup can be tied to the correct drawing reference.',
          },
          {
            title: 'Calibrate each sheet',
            detail:
              'Pick two known points and enter the scale so annotation positions map to the sheet reliably.',
          },
          {
            title: 'Review the worklist',
            detail:
              'Inspect the inventoried annotations, statuses, and proposed numbering. Accept, reject, or revise the items as the responsible reviewer.',
          },
        ],
      },
      {
        kind: 'checklist',
        title: 'What each item keeps',
        items: [
          'The reviewer text and the sheet it came from.',
          'A status and the revision the item belongs to.',
          'Run warnings and local metrics for audit.',
          'The saved redline run in the project manifest.',
        ],
      },
      {
        kind: 'callout',
        tone: 'warning',
        title: 'Review, not approval',
        text: 'The agent proposes and organizes corrections. The licensed professional remains responsible for accepting, rejecting, and revising the work before it is issued.',
      },
    ],
    chapters: [...REDLINE_RECORDING_CHAPTERS],
  },
  {
    id: 'point-editor-overview',
    title: 'Keep one coordinate database',
    eyebrow: 'Point Editor',
    summary:
      'Add, import, organize, and export survey points with PNEZD-compatible lists and consistent point numbering.',
    group: 'capture',
    audiences: ['workspace'],
    surfaceIds: ['point-tools'],
    widgetTypes: ['point-tools'],
    keywords: [
      'point editor',
      'point list',
      'pnezd',
      'penzd',
      'coordinate database',
      'point number',
      'elevation',
      'import points',
      'export points',
    ],
    doc: { slug: 'point-editor-guide' },
    appliesTo: { minAppVersion: '26.11.0' },
    reviewedAt: '2026-11-28',
    blocks: [
      {
        kind: 'prose',
        title: 'One place for project points',
        paragraphs: [
          'The Point Editor is the project coordinate database. Import ASCII PNEZD, PENZD, NEZ, or a custom CSV delimiter, or add points directly, and every workspace tool reads the same stored coordinates.',
          'Point numbers come from PointAgent CACP, so the surface, the canvas picker, and an agent request cannot assign the same number twice.',
        ],
      },
      {
        kind: 'steps',
        title: 'Add or import points',
        steps: [
          {
            title: 'Open Point Tools',
            detail:
              'Choose Point Tools from the surface console, the command line, or a point request in chat.',
          },
          {
            title: 'Add one point',
            detail:
              'Enter coordinates, a full Google Plus Code, elevation, and a description, or place the point on the canvas. The point number is assigned for you.',
          },
          {
            title: 'Import a file',
            detail:
              'Import a CSV or TXT point file or an entire folder. Use the PNEZD column order unless a custom delimiter is selected.',
          },
          {
            title: 'Verify the result',
            detail:
              'Check the point count, coordinate values, and descriptions before using the points for linework, surfaces, or stakeout.',
          },
        ],
      },
      {
        kind: 'checklist',
        title: 'Organize and export',
        items: [
          'Group points into lists such as Found Monuments, Calculated Boundary, Topography, or Ground Control.',
          'Toggle list visibility without deleting points.',
          'Assign point appearance and symbols so the drawing reads correctly.',
          'Export DXF layers with labels when the points leave LandSurv.ai.',
        ],
      },
      {
        kind: 'callout',
        tone: 'tip',
        title: 'Set the projection first',
        text: 'Point coordinates are interpreted in the project coordinate system. Set the project projection before importing or transforming points, otherwise the same numbers can land in the wrong place.',
      },
    ],
    chapters: [...POINT_EDITOR_RECORDING_CHAPTERS],
  },
  {
    id: 'data-visibility-overview',
    title: 'Control what the canvas shows',
    eyebrow: 'Data Visibility',
    summary:
      'Toggle CAD layers, point lists, labels, boundaries, TINs, and map overlays from one Toolshelf surface.',
    group: 'workspace',
    audiences: ['workspace'],
    surfaceIds: ['workspace-layer-manager', 'layer-manager'],
    widgetTypes: ['layer-manager'],
    keywords: [
      'data visibility',
      'layer manager',
      'layers',
      'visibility',
      'hide layer',
      'show layer',
      'point list',
      'point labels',
      'wms',
      'map overlay',
      'offline map',
      'tin',
      'inclusion boundary',
      'toolshelf',
      'tool shelf',
    ],
    doc: { slug: 'data-visibility-guide' },
    appliesTo: { minAppVersion: '26.11.0' },
    reviewedAt: '2026-11-28',
    blocks: [
      {
        kind: 'prose',
        title: 'One gate for everything drawn',
        paragraphs: [
          'Data Visibility is the display switchboard for the drawing. It never deletes geometry: a hidden layer, list, boundary, surface, or overlay is simply not drawn, and turning it back on restores it exactly as it was.',
          'The surface opens docked in the Toolshelf by default. Move it to Floating to keep it over the canvas, or to Chat to return the workspace to the conversation; the shelf tab and the floating window share the same state.',
        ],
      },
      {
        kind: 'steps',
        title: 'Hide or show something',
        steps: [
          {
            title: 'Open Data Visibility',
            detail:
              'Choose Data Visibility on the canvas toolbar or open it from the Panels menu. It opens in the Toolshelf.',
          },
          {
            title: 'Pick a section',
            detail:
              'CAD Layers, Inclusion Boundaries, Point Data, Point Attributes, Line Work, Surface Files, and Map Overlays each collapse independently so the list stays short.',
          },
          {
            title: 'Flip the switch',
            detail:
              'Each row has its own switch. Hidden rows dim and strike through; the canvas redraws immediately and undo history is unchanged.',
          },
          {
            title: 'Set the drawing layer',
            detail:
              'Use the Drawing layer picker at the top to assign the layer for manually drawn linework. Leave it on AI selects layer to let agents choose.',
          },
        ],
      },
      {
        kind: 'checklist',
        title: 'What each section controls',
        items: [
          'CAD Layers — per-layer visibility, color, and linetype from the CAD standard.',
          'Inclusion Boundaries — every named closed inclusion polyline, with segment counts.',
          'Point Data — the survey point lists in the project.',
          'Point Attributes — the global gate for point numbers, elevations, and descriptions.',
          'Line Work — all lines and centerlines at once.',
          'Surface Files — loaded .ait (Ai-TIN) and LandXML surfaces, plus contour-built surfaces, with vertex and triangle counts. .ait is LandSurv.ai’s own format, not a Carlson/Civil 3D .tin.',
          'Map Overlays — offline map areas and connected WMS layers.',
        ],
      },
      {
        kind: 'callout',
        tone: 'tip',
        title: 'Point styles can hide more, never less',
        text: 'Point Attributes is the outer gate. A Point Studio style may hide additional labels, but it cannot force a label back on once it is off here.',
      },
    ],
  },
  {
    id: 'tin-surfaces-overview',
    title: 'Create and contain a TIN surface',
    eyebrow: 'TIN Surfaces',
    summary:
      'Draw Ai-TIN or LandXML surfaces, and contain every contour-built surface to a closed inclusion boundary or area of interest.',
    group: 'workspace',
    audiences: ['workspace'],
    surfaceIds: ['tin-surfaces'],
    keywords: [
      'tin',
      'surface',
      'ait',
      'ai-tin',
      'landxml',
      'triangulation',
      'mesh',
      'wireframe',
      'shaded',
      'inclusion boundary',
      'boundary',
    ],
    doc: { slug: 'ait-surface-format' },
    appliesTo: { minAppVersion: '26.11.29' },
    reviewedAt: '2026-11-29',
    blocks: [
      {
        kind: 'prose',
        title: 'Ai-TIN is our proprietary format',
        paragraphs: [
          'Ai-TIN (`.ait`) is LandSurv.ai’s own triangulated surface format. It stores the exact vertex table and triangle table, so a mesh built from contours reloads on those contours instead of being rebuilt across the convex hull.',
          'It is not the Carlson or Civil 3D `.tin` format. Use LandXML when a surface has to move to another package.',
        ],
      },
      {
        kind: 'steps',
        title: 'Create a contained surface',
        steps: [
          {
            title: 'Create or import a surface',
            detail:
              'Open TIN Surfaces and choose Import .AIT / LandXML, or build a surface from the latest contour generation with Create from Contours.',
          },
          {
            title: 'Pick the boundary',
            detail:
              'A contour-built surface must be contained to a closed inclusion boundary or AOI. When the drawing has more than one, a picker lists every closed boundary and asks which one scopes this surface.',
          },
          {
            title: 'Verify the footprint',
            detail:
              'Draw the surface as wireframe or shaded, then compare the mesh edge with the boundary. Creation fails rather than saving an unbounded mesh when the boundary cannot trim the contours.',
          },
        ],
      },
      {
        kind: 'checklist',
        title: 'Surface rules',
        items: [
          'Open inclusion chains are not boundaries; close the ring before creating the surface.',
          'An AOI is offered first, then named inclusion boundaries.',
          'A generation set to outside keeps the complement of the boundary.',
          'Imported Ai-TIN and LandXML files keep their own topology.',
          'Ai-TIN is the native archive; LandXML is the open handoff.',
        ],
      },
      {
        kind: 'callout',
        tone: 'warning',
        title: 'Not a Carlson .tin',
        text: 'Do not rename a Carlson .tin to .ait, or the reverse. Ai-TIN is LandSurv.ai’s own JSON mesh with a LandSurv Ai-TIN marker and version number. LandSurv.ai does not read or write the Carlson binary container; export LandXML from that package when a surface has to leave it.',
      },
    ],
  },
  {
    id: 'command-reference-help',
    title: 'Look up any CAD command',
    eyebrow: 'Command Reference',
    summary:
      'Find every deterministic command and alias, see how the reference is grouped, and run one straight from the panel.',
    group: 'system',
    audiences: ['workspace'],
    surfaceIds: ['command-help'],
    keywords: [
      'command reference',
      'command help',
      'command list',
      'commands',
      'cad commands',
      'aliases',
      'alias',
      'shortcuts',
      'keyboard shortcuts',
      'palette',
    ],
    doc: { slug: 'workspace-navigation', label: 'Workspace navigation & shortcuts' },
    appliesTo: { minAppVersion: '26.11.0' },
    reviewedAt: '2026-11-28',
    blocks: [
      {
        kind: 'prose',
        title: 'What the reference lists',
        paragraphs: [
          'The Command Reference lists every deterministic command the CAD canvas accepts, grouped by workflow. Each row gives the typed command, any aliases, and the in-command keys that change how it behaves.',
          'It is the complete list, including command-only tools such as TRIM, EXTEND, FILLET, OFFSET, and the arrays that have no toolbar button. If a command is not here, the canvas does not run it; chat requests go to the agent prompt instead.',
        ],
      },
      {
        kind: 'steps',
        title: 'Open and use the reference',
        steps: [
          {
            title: 'Open it',
            detail:
              'Choose Command Reference in the Toolshelf, click the reference button on the command bar, or type HELP with no argument on the CAD line. The shelf version docks beside the tool tray; the terminal prints the same grouped cards.',
          },
          {
            title: 'Find the group',
            detail:
              'The reference is grouped into Draw, Modify, Arrays, Selection flow, Shortcuts, Utility, and Input. Scan the group first, then the command row.',
          },
          {
            title: 'Read the row',
            detail:
              'The typed command and its aliases sit on the left, with a short description and a note for in-command keys. The docked reference shows the description on hover; the terminal and text editor print it directly.',
          },
          {
            title: 'Run it',
            detail:
              'Click a command that has a run action to start it on the canvas. Gestures and context-dependent shortcuts are reference-only; type those on the CAD line.',
          },
        ],
      },
      {
        kind: 'checklist',
        title: 'What the reference covers',
        items: [
          'Draw — linework, boundaries, circles, hatch, dimensions, text, rectangles, polygons, and points.',
          'Modify — selection, trim, fillet, extend, copy, offset, move, rotate, scale, mirror, join, explode, and delete.',
          'Arrays — rectangular and polar arrays, including the on-canvas manipulators.',
          'Selection flow — pick, box, pan, apply, and cancel while a command is armed.',
          'Shortcuts — Z box zoom, double-tap TT/BB/SS, Space for the CAD line, and Shift+Space for the agent prompt.',
          'Utility — zoom extents, undo and redo, select all, deselect, distance, area, ortho, properties, keys, clear, and cancel.',
          'Input — absolute E,N coordinates in feet, plus numeric distances, radii, and spacings in the current unit.',
        ],
      },
      {
        kind: 'callout',
        tone: 'tip',
        title: 'Bare HELP is this reference',
        text: 'HELP with no argument opens the command reference. HELP followed by a guide name, such as HELP AOI, opens that guide instead; an unrecognized name opens the guide index filtered to the query.',
      },
    ],
    chapters: [...COMMAND_REFERENCE_RECORDING_CHAPTERS],
  },
  {
    id: 'legal-safe-integrations',
    title: 'Export DXF or LandXML with the review check',
    eyebrow: 'Open Standards',
    summary: 'Export DXF or LandXML from the shared dialog, use the read-only PennDOT preset, and acknowledge licensed-professional review.',
    group: 'workspace',
    audiences: ['workspace'],
    surfaceIds: [],
    keywords: [
      'landxml',
      'dxf export',
      'export dialog',
      'penndot',
      'feature codes',
      'open standards',
      'review acknowledgement',
      'disclaimer',
    ],
    doc: { slug: 'legal-safe-integrations', label: 'LandXML and PennDOT preset' },
    appliesTo: { minAppVersion: '26.12.16.01' },
    reviewedAt: '2026-12-16',
    blocks: [
      {
        kind: 'prose',
        title: 'One dialog for DXF and LandXML',
        paragraphs: [
          'File → Download DXF, the canvas export button and the TIN surface export action all open the shared CAD / Open Standards export dialog. Choose DXF or LandXML, pick the content to include, then check the review acknowledgement before Export becomes available.',
          'LandXML exports need a project projection. Without one the dialog disables LandXML export and offers Projection Settings. DXF export stays available.',
        ],
      },
      {
        kind: 'steps',
        title: 'Export a file',
        steps: [
          { title: 'Open the dialog', detail: 'Use File → Download DXF, the canvas export button, or the LandXML action on a TIN surface.' },
          { title: 'Pick the format and content', detail: 'Switch between DXF and LandXML; check point lists, boundaries, centerlines and surfaces. Visible items start checked.' },
          { title: 'Check the review box', detail: 'Tick "A licensed professional will review this exported output. This file is not a sealed or stamped deliverable." Export stays disabled until it is checked.' },
          { title: 'Review the summary', detail: 'The result summary lists counts, warnings and any unmapped PennDOT codes. The review box resets for the next export.' },
        ],
      },
      {
        kind: 'checklist',
        title: 'What the PennDOT preset changes in DXF',
        items: [
          'Mapped points and lines use the PennDOT point and line layers, with template linetypes and colours registered first.',
          'PennDOT cell names are registered as block definitions and written in XDATA.',
          'Feature-code XDATA uses app name LANDSURV_AI with the code, cell, source id and standard marker.',
          'Unmapped codes keep their original layer and are listed; export is never blocked by them.',
          'Linetypes default to CONTINUOUS because the published PennDOT survey tables do not include linetypes.',
        ],
      },
      {
        kind: 'callout',
        tone: 'warning',
        title: 'Open standards only — no seal or stamp',
        text: 'LandXML and DXF are open formats; binary Bentley .dgn files are never read or written. Exported files are not sealed or stamped deliverables and must be reviewed by a licensed professional in OpenRoads Designer or another CAD package before use.',
      },
    ],
  },
];

const KEBAB_CASE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VERSION_RE = /^\d+(?:\.\d+)*$/;

export function isKebabCaseHelpId(value: string): boolean {
  return KEBAB_CASE_RE.test(value);
}

export function isHelpReviewDate(value: string): boolean {
  return DATE_RE.test(value);
}

export function isDottedVersion(value: string): boolean {
  return VERSION_RE.test(value);
}

export function getHelpTopic(id: string): HelpTopic | undefined {
  return HELP_TOPICS.find(topic => topic.id === id);
}

/** Primary topic for a catalog surface definition. */
export function findHelpTopicForSurface(definitionId: string): HelpTopic | undefined {
  return HELP_TOPICS.find(topic => topic.surfaceIds.includes(definitionId));
}

/** Primary topic for an inline/chat widget type. */
export function findHelpTopicForWidget(widgetType: string): HelpTopic | undefined {
  return HELP_TOPICS.find(topic => topic.widgetTypes?.includes(widgetType as A2UIWidgetType));
}

export function listHelpTopics(audience: HelpAudience = 'workspace'): HelpTopic[] {
  return HELP_TOPICS.filter(topic => topic.audiences.includes(audience));
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'do', 'does', 'for',
  'from', 'how', 'i', 'in', 'is', 'it', 'my', 'of', 'on', 'or', 'the',
  'to', 'what', 'when', 'where', 'with', 'you', 'your', 'project',
]);

export function tokenizeHelpQuery(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map(token => token.trim())
    .filter(token => token.length > 1 && !STOP_WORDS.has(token));
}

/** Search title, eyebrow, summary, keywords, group label, and topic id. */
export function searchHelpTopics(
  query: string,
  audience: HelpAudience = 'workspace',
): HelpTopic[] {
  const topics = listHelpTopics(audience);
  const tokens = tokenizeHelpQuery(query);
  if (tokens.length === 0) return topics;
  return topics.filter(topic => {
    const haystack = [
      topic.id,
      topic.title,
      topic.eyebrow,
      topic.summary,
      HELP_GROUP_LABELS[topic.group],
      ...topic.keywords,
      ...topic.surfaceIds,
    ]
      .join(' ')
      .toLowerCase();
    return tokens.every(token => haystack.includes(token));
  });
}

/**
 * Best topic for free text such as "HELP AOI" or "how do I scope a project".
 * Scores keyword/title/id hits and returns the strongest positive match.
 */
export function findHelpTopicForQuery(
  query: string,
  audience: HelpAudience = 'workspace',
): HelpTopic | undefined {
  const tokens = tokenizeHelpQuery(query);
  if (tokens.length === 0) return undefined;
  let best: { topic: HelpTopic; score: number } | undefined;
  for (const topic of listHelpTopics(audience)) {
    const keywordText = topic.keywords.join(' ').toLowerCase();
    const titleText = `${topic.id} ${topic.title} ${topic.eyebrow} ${topic.surfaceIds.join(' ')}`.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (keywordText.includes(token)) score += 3;
      if (titleText.includes(token)) score += 2;
      if (topic.summary.toLowerCase().includes(token)) score += 1;
    }
    if (score > 0 && (!best || score > best.score)) best = { topic, score };
  }
  return best?.topic;
}

function versionSegments(value: string): number[] {
  return value.split('.').map(part => Number.parseInt(part, 10) || 0);
}

/** Numeric dotted comparison. Returns <0 when a < b, 0 when equal, >0 when a > b. */
export function compareAppVersions(a: string, b: string): number {
  const left = versionSegments(a);
  const right = versionSegments(b);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0);
    if (delta !== 0) return delta;
  }
  return 0;
}

/** True when the app version falls inside the topic's declared range. */
export function isHelpTopicCurrent(topic: HelpTopic, appVersion: string): boolean {
  const min = topic.appliesTo?.minAppVersion;
  const max = topic.appliesTo?.maxAppVersion;
  if (min && compareAppVersions(appVersion, min) < 0) return false;
  if (max && compareAppVersions(appVersion, max) > 0) return false;
  return true;
}

/** Short human label for the version range, used by the staleness warning. */
export function helpTopicVersionLabel(topic: HelpTopic): string {
  const min = topic.appliesTo?.minAppVersion;
  const max = topic.appliesTo?.maxAppVersion;
  if (min && max) return `${min}–${max}`;
  if (min) return min;
  if (max) return max;
  return 'this release';
}
