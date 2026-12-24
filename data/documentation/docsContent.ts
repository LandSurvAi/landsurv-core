/**
 * LandSurv.ai Documentation Registry
 * Authoritative content store for documentation.landsurv.ai and staging-documentation.landsurv.ai.
 * Structured across the 5 core platform pillars.
 */

import { AOI_HELP_COPY, AOI_RECORDING_CHAPTERS } from '../help/helpContent.ts';

export type DocPillarId =
  | 'getting-started'
  | 'tutorials'
  | 'agents'
  | 'civil3d'
  | 'api-gateway'
  | 'specs';

export interface DocPillar {
  id: DocPillarId;
  title: string;
  badge: string;
  description: string;
  iconName: string;
}

export interface DocParameter {
  name: string;
  type: string;
  required?: boolean;
  default?: string;
  description: string;
}

export interface DocCallout {
  type: 'info' | 'warning' | 'tip';
  title: string;
  text: string;
}

export interface DocCodeBlock {
  language: string;
  caption?: string;
  code: string;
}

export interface DocArticleSection {
  title: string;
  content: string[];
  callout?: DocCallout;
  codeBlock?: DocCodeBlock;
  parameters?: DocParameter[];
}

export interface DocArticle {
  id: string; // URL slug e.g. "quickstart", "c3d-live-sync"
  pillarId: DocPillarId;
  title: string;
  description: string;
  readTimeMinutes: number;
  lastUpdated: string;
  statusBadge?: string;
  tags: string[];
  sections: DocArticleSection[];
  relatedDocs?: string[]; // IDs of related articles
  externalLinks?: { label: string; url: string }[];
  /** When set, the article renders the matching tutorial registry entry. */
  tutorialId?: string;
}

export const DOC_PILLARS: DocPillar[] = [
  {
    id: 'getting-started',
    title: 'Platform Overview & Getting Started',
    badge: 'Core Essentials',
    description: 'Learn the architectural foundations of LandSurv.ai, workspace layout, project persistence, and security controls.',
    iconName: 'Compass',
  },
  {
    id: 'tutorials',
    title: 'Tutorials & Guides',
    badge: 'Task Recipes',
    description: 'Reviewed, task-shaped walkthroughs for real survey and civil deliverables, from point import and list management to deed processing and steep-slope analysis.',
    iconName: 'BookOpen',
  },
  {
    id: 'agents',
    title: 'Agent Guides & Survey Workflows',
    badge: 'AI Agents',
    description: 'Field-to-finish workflows spanning deed analysis, plan review, redline resolution, COGO math, point clouds, RINEX GNSS, contouring, and corridor design.',
    iconName: 'Bot',
  },
  {
    id: 'civil3d',
    title: 'Civil 3D Integration & CAD Connector',
    badge: 'CAD Bridge',
    description: 'Bi-directional live synchronization, LandsurvConnector DLL/MSI, layer mapping, and CAD chat drafting engine.',
    iconName: 'Layers',
  },
  {
    id: 'api-gateway',
    title: 'AI Gateway & REST API Reference',
    badge: 'Developers',
    description: 'OpenAI, Claude, and Grok model interfaces, MCP relay tools, JWT authorization, and boundary calculation endpoints.',
    iconName: 'Terminal',
  },
  {
    id: 'specs',
    title: 'Open Specs & File Formats',
    badge: 'Open Standards',
    description: 'CC BY 4.0 specifications for .lsvz v1.5 project archives, CACP v1.3 inter-agent protocol, A2UI surfaces, and geodetic coordinate engines.',
    iconName: 'FileCode',
  },
];

export const DOC_ARTICLES: DocArticle[] = [
  // ───────────────────────────────────────────────────────────────────────────
  // Pillar 1: Platform Overview & Getting Started
  // ───────────────────────────────────────────────────────────────────────────
  {
    id: 'platform-overview',
    pillarId: 'getting-started',
    title: 'Platform Architecture & Vision',
    description: 'An introduction to LandSurv.ai: the AI-native workspace designed for licensed surveyors, civil drafters, and field crews.',
    readTimeMinutes: 5,
    lastUpdated: '2026-11-12',
    statusBadge: 'v26.11 Production',
    tags: ['architecture', 'overview', 'surveying', 'canvas', 'ai-brain'],
    sections: [
      {
        title: 'Executive Overview',
        content: [
          'LandSurv.ai combines deterministic coordinate geometry, automated plan recognition, and multi-agent AI assistants into a single unified workspace.',
          'Unlike legacy desktop packages that operate as isolated silos, LandSurv.ai delivers a zero-installation browser environment coupled with native desktop connectors (such as the Autodesk Civil 3D bridge) and cloud processing agents.',
        ],
        callout: {
          type: 'info',
          title: 'Professional Practice Guardrail',
          text: 'LandSurv.ai is a mathematical and drafting accelerator. It does not provide automated legal opinions or self-certifying surveys; all stamped boundary determinations remain under the direct supervision of licensed professionals.',
        },
      },
      {
        title: 'Three-Tier Architecture',
        content: [
          '1. Client Workspace (SPA): Hardware-accelerated 2D/3D WebGPU and Canvas viewport, client-side COGO calculation engine, and offline session storage.',
          '2. Agent Intelligence Layer: Specialized agents collaborating over CACP (Cross-Agent Communications Protocol) for deed parsing, contour generation, steep-slope classification, and point cloud triangulation.',
          '3. Connectors & External Bridges: The LandsurvConnector .NET bridge for Autodesk Civil 3D, QGIS GeoJSON bridge, and the AI Gateway for Claude, ChatGPT, and Grok.',
        ],
      },
    ],
    relatedDocs: ['workspace-navigation', 'lsvz-quickstart', 'api-key-configuration'],
    externalLinks: [
      { label: 'About LandSurv.ai', url: 'https://about.landsurv.ai' },
      { label: 'Public Release Log', url: 'https://release.landsurv.ai' },
    ],
  },
  {
    id: 'workspace-navigation',
    pillarId: 'getting-started',
    title: 'Workspace Navigation & Viewport Controls',
    description: 'Master the 2D CAD canvas, 3D WebGPU point cloud viewer, agent selector, and inspection inspector panels.',
    readTimeMinutes: 6,
    lastUpdated: '2026-11-28',
    statusBadge: 'Updated',
    tags: ['canvas', 'viewport', 'hotkeys', 'osnap', 'webgpu'],
    sections: [
      {
        title: 'Primary Layout Anatomy',
        content: [
          'The workspace has four distinct areas: the Agent Navigation Sidebar (left), the Interactive Drawing Canvas / 3D Viewer (center), the Command Bar (bottom), and the Toolshelf (right).',
          'The Agent Navigation Sidebar switches agents and their workspaces. The canvas is where geometry, imagery, and 3D surfaces are drawn and inspected. The Command Bar carries the CAD command line, the agent prompt, and the current command feedback. The Toolshelf docks the active agent\'s tools, panels, and references beside the canvas.',
          'Switching agents automatically updates the canvas, Command Bar, and Toolshelf to the tools, tables, and visualization overlays relevant to that workflow.',
        ],
      },
      {
        title: 'Canvas Hotkeys & Shortcuts',
        content: [
          'The LandSurv.ai CAD engine conforms to standard drafting muscle memory:',
          'Press Space to activate the CAD command line, then type a command. Manual drafting tools are command-only — no toolbar buttons are required. Run a modify or array command with nothing selected and it waits for picks: left-click to select, drag a window to box select, middle-drag to keep panning, Enter to apply, Esc to cancel.',
          'Feedback is color-coded — typed commands in amber, success in emerald, information in cyan, warnings in amber, errors in red — and results that can be inspected elsewhere carry inline links such as Open in Text Editor, Open Properties, and Copy.',
        ],
        parameters: [
          { name: 'Pan / Zoom', type: 'Mouse', description: 'Middle mouse button drag to pan; mouse wheel to zoom dynamically.' },
          { name: 'Z', type: 'Key', description: 'Enter box zoom; drag a window to frame it. Esc cancels.' },
          { name: 'Space', type: 'Key', description: 'Activate the CAD command line. Type HELP to list every command and alias.' },
          { name: 'Shift + Space', type: 'Key', description: 'Jump from the canvas to the AI agent prompt.' },
          { name: 'L / LINE / PL / PLINE / POLYLINE', type: 'Command', description: 'Draw chained line/arc segments; A toggles tangent Arc, L returns to straight segments, C closes, M mends, R resumes or sets the radius, T is tangent and U undoes.' },
          { name: 'BASELINE / BL', type: 'Command', description: 'Start a Centerline baseline with the same chained line/tangent-arc flow. The B key starts it outside SELECT; typed B runs BOX.' },
          { name: 'BK / BREAKLINE / BREAKLINES', type: 'Command', description: 'Draw surface breakline chains.' },
          { name: 'EXCL / EXCLUSION', type: 'Command', description: 'Draw an exclusion boundary.' },
          { name: 'BOUNDARY / BOUNDARYLINE', type: 'Command', description: 'Draw a manual boundary line; double-tap BB to start it from the canvas.' },
          { name: 'I / INC / INCLUSION', type: 'Command', description: 'Draw an inclusion boundary.' },
          { name: 'C / CIR / CIRCLE', type: 'Command', description: 'Activate Circle tool with Tangent-Tangent-Radius (TTR) mode and radius/diameter toggles.' },
          { name: 'TTR', type: 'Command', description: 'Start tangent-tangent-radius directly: pick two tangent entities, then type or pick the radius.' },
          { name: 'H / BH / BHATCH / HATCH', type: 'Command', description: 'Hatch inside an enclosed area (A) or a selected object (S).' },
          { name: 'D / DIM / DIMALIGNED', type: 'Command', description: 'Start an aligned dimension — pick two points, then the offset line.' },
          { name: 'TEXT / MTEXT / DTEXT / DT / TX', type: 'Command', description: 'Place annotation text with the in-canvas editor; double-tap TT, finish with Ctrl+Enter, double-click to edit.' },
          { name: 'REC / RECT / RECTANG / RECTANGLE x1,y1 x2,y2', type: 'Command', description: 'Draw a closed rectangle (polyline) from opposite corners, e.g. REC 0,0 100,60.' },
          { name: 'POL / POLYGON sides center radius', type: 'Command', description: 'Draw an inscribed regular polygon, first vertex north, e.g. POL 6 0,0 50.' },
          { name: 'P / POINT', type: 'Command', description: 'Place a survey point by clicking the canvas.' },
          { name: 'Q / SEL / SELECT', type: 'Command', description: 'Select entities individually; SS starts a timeline sketch when the timeline is enabled.' },
          { name: 'B / BOX / BOXSELECT', type: 'Command', description: 'Window or crossing box selection while SELECT is active.' },
          { name: 'In-command picking', type: 'Mouse', description: 'A modify/array command with no selection waits for picks — left-click toggles entities, drag a window to box select, MMB pan stays live, Enter applies and hands focus back to the command line, Esc cancels.' },
          { name: 'T / TR / TRIM', type: 'Command', description: 'Activate Trim tool with real-time segment hover preview.' },
          { name: 'F / FILLET', type: 'Command', description: 'Round the corner between exactly two selected straight lines; the radius prompt opens on F.' },
          { name: 'EX / EXTEND', type: 'Command', description: 'Activate Extend; click a line to extend it to the boundary.' },
          { name: 'CP / CC / COPY', type: 'Command', description: 'Copy the selection point to point; pick a base point and as many destinations as needed.' },
          { name: 'OS / OFFSET [distance]', type: 'Command', description: 'Offset a line/polyline/arc/circle by a typed distance.' },
          { name: 'M / MOVE [dx,dy]', type: 'Command', description: 'Bare M picks a snapped base point then a snapped destination with a live ghost preview; M dx,dy moves immediately in the current linear unit.' },
          { name: 'R / RO / ROTATE [angle] [pivot]', type: 'Command', description: 'Bare RO or R starts the click flow — pick a base point (snaps honored), then click a point or type the angle while a dashed ghost previews the rotation; hold Shift for 15° angle increments. RO 45 rotates immediately about the selection center.' },
          { name: 'S / SC / SCALE factor [pivot]', type: 'Command', description: 'Scale the selection about its center or a typed pivot; bare S or SC picks a snapped reference point first.' },
          { name: 'MI / MIRROR [x1,y1 x2,y2]', type: 'Command', description: 'Bare MI picks two snapped axis points and previews the mirrored result live; MI x1,y1 x2,y2 mirrors immediately.' },
          { name: 'J / JOIN', type: 'Command', description: 'Join selected line/arc segments into one polyline.' },
          { name: 'EXPLODE', type: 'Command', description: 'Explode selected polylines and hatches back into linework.' },
          { name: 'X / E / ER / ERASE / DEL / DELETE', type: 'Command', description: 'Delete the selected entities; Delete or Backspace also delete.' },
          { name: 'AR / ARRAY rows cols rowGap colGap', type: 'Command', description: 'Rectangular array of the selection, e.g. AR 3 4 20 15.' },
          { name: 'PA / PARRAY / POLAR / POLARARRAY count fillAngle [center]', type: 'Command', description: 'Polar array of the selection; defaults to the selection center, e.g. PA 8 360.' },
          { name: 'ALL / SA / SELECTALL', type: 'Command', description: 'Select all visible entities.' },
          { name: 'DS / DESELECT', type: 'Command', description: 'Clear the current selection.' },
          { name: 'DI / DIST / DISTANCE', type: 'Command', description: 'Pick two points to report ΔE, ΔN, distance, and azimuth; DI x1,y1 x2,y2 also works.' },
          { name: 'INVERSE / INV', type: 'Command', description: 'Pick two points to report the quadrant bearing and distance; INVERSE 102 105 (survey point numbers) and INVERSE x1,y1 x2,y2 also work.' },
          { name: 'AREA', type: 'Command', description: 'Measure area, perimeter, vertex count and hole count from the selection, active inclusion/AOI, deed boundary or the closed area under the view center. Type AREA for an AutoCAD-style multi-pick session with a running total, or name a scope: AREA [selection | inclusion | boundary | view]. The A key runs the same measurement from the canvas.' },
          { name: 'O / ORTHO / F8', type: 'Command', description: 'Toggle orthogonal drawing.' },
          { name: 'U / UNDO / REDO', type: 'Command', description: 'Undo or redo the last change.' },
          { name: 'ZE / ZOOM / EXTENTS / ZOOM EXTENTS', type: 'Command', description: 'Fit the drawing in view.' },
          { name: 'PROP / PROPERTIES', type: 'Command', description: 'Open (or focus) the floating Properties panel for the current selection — also available from the PROPERTIES link beside ORTHO in the command line.' },
          { name: 'KEY / KEY INFO / KEYS / APIKEY / API', type: 'Command', description: 'Show access key status, or open the key modal when no key is loaded.' },
          { name: 'CLEAR / CLS', type: 'Command', description: 'Clear the command history.' },
          { name: 'CANCEL / ESC', type: 'Command', description: 'Cancel the current command.' },
          { name: 'HELP / ?', type: 'Command', description: 'Open the command reference; every command and typed alias is listed there.' },
          { name: 'II', type: 'Key', description: 'Double-tap I to start INVERSE (bearing and distance between two picks); a single I remains INCLUSION.' },
          { name: 'TT', type: 'Key', description: 'Double-tap T to start TEXT; a single T remains TRIM.' },
          { name: 'SS', type: 'Key', description: 'Double-tap S to enter a timeline sketch when the timeline is enabled.' },
          { name: 'BB', type: 'Key', description: 'Double-tap B to start BOUNDARY LINE.' },
          { name: 'A / L', type: 'Key', description: 'Toggle between true circular Tangent Arc and Straight Line while drafting polylines; outside a chain, A measures AREA.' },
          { name: 'Escape', type: 'Key', description: 'Cancel active command or clear current geometric selection.' },
        ],
      },
      {
        title: 'WebGPU 3D Engine & Origin',
        content: [
          'For terrain surfaces, elevation contours, and dense LiDAR clouds, activate the "3D" toggle in the top header. The viewport switches to a Babylon.js WebGPUEngine with zero-copy Float32Array vertex buffers streamed directly to GPU VRAM.',
          'Use the Origin tool in the canvas toolbar (its live angle readout sits beside the axis glyph) to rotate the drafting ortho grid or pivot the entire project view without altering ground coordinate systems.',
        ],
      },
    ],
    relatedDocs: ['platform-overview', 'point-editor-guide', 'lsvz-quickstart'],
  },
  {
    id: 'api-key-configuration',
    pillarId: 'getting-started',
    title: 'API Keys & BYOK (Bring-Your-Own-Key)',
    description: 'Configure Google Gemini, Anthropic Claude, and OpenAI credentials with client-side encryption and zero-retention security.',
    readTimeMinutes: 4,
    lastUpdated: '2026-09-20',
    statusBadge: 'Security Hardened',
    tags: ['security', 'byok', 'api-keys', 'privacy', 'vertex-ai'],
    sections: [
      {
        title: 'Key Storage & Privacy Model',
        content: [
          'LandSurv.ai supports a Bring-Your-Own-Key (BYOK) paradigm. When you enter custom API keys in the Settings panel, keys are encrypted locally in your browser storage using standard WebCrypto APIs.',
          'Client-provided API keys are never persisted to long-term database tables on the LandSurv.ai backend and are never used to train foundational AI models.',
        ],
        callout: {
          type: 'tip',
          title: 'Google Vertex AI & Enterprise Hosting',
          text: 'Enterprise workspaces with private VPC Service Controls can connect through the backend proxy directly to private Vertex AI endpoints.',
        },
      },
      {
        title: 'Supported Model Providers',
        content: [
          '• Google Gemini 1.5 Pro & Flash (Native Multimodal Vision & Deed Extraction)',
          '• Anthropic Claude 3.5 Sonnet & Claude 3.7 (Complex boundary reconciliation & script drafting)',
          '• OpenAI GPT-4o (General inspection and prompt orchestration)',
        ],
      },
    ],
    relatedDocs: ['platform-overview', 'ai-gateway-reference'],
    externalLinks: [
      { label: 'Security & Compliance Trust Center', url: 'https://compliance.landsurv.ai' },
      { label: 'Privacy Policy', url: 'https://privacy.landsurv.ai' },
    ],
  },

  // ───────────────────────────────────────────────────────────────────────────
  // Pillar 2: Agent Guides & Survey Workflows
  // ───────────────────────────────────────────────────────────────────────────
  {
    id: 'boundary-agent-guide',
    pillarId: 'agents',
    title: 'Boundary Agent: Deed Analysis & Metes-and-Bounds',
    description: 'Extract legal descriptions, compute mathematical closures, handle curve parameters, and align deeds to found monumentation.',
    readTimeMinutes: 8,
    lastUpdated: '2026-09-25',
    statusBadge: 'Core Agent',
    tags: ['deeds', 'boundary', 'metes-and-bounds', 'closure', 'curves', 'monuments'],
    sections: [
      {
        title: 'Overview',
        content: [
          'The Boundary Agent (formerly Deed Reader & Plotter) ingests scanned deeds, PDFs, or typed metes-and-bounds descriptions. It parses bearings, distances, and curve parameters into structured boundary calls and calculates closure statistics.',
        ],
      },
      {
        title: 'Mathematical Closure & Error Analysis',
        content: [
          'Once calls are parsed, LandSurv.ai computes traverse closure using rigorous precision geodetic formulas:',
          '• Linear Error of Closure: $$\\text{Error} = \\sqrt{(\\Delta N)^2 + (\\Delta E)^2}$$',
          '• Relative Precision: expressed as 1 part in X (e.g. 1:15,000, 1:50,000).',
          '• Perimeter & Closed Polygon Area (Square Feet, Acres, Hectares).',
        ],
        callout: {
          type: 'warning',
          title: 'Non-Tangency in Curves',
          text: 'If a curve call is non-tangent, ensure the radial bearing or chord bearing is specified in the text. LandSurv.ai flags missing curve constraints with actionable repair suggestions.',
        },
      },
      {
        title: 'Best-Fit Alignment to Found Monuments',
        content: [
          'Field surveys rarely land on historical deed coordinates. Use the "Align to Monuments" feature to select a deed corner and pair it with a found monument point.',
          'Selecting two or more point pairs executes a rigid Helmsert transformation (translation + rotation) that preserves historical deed angles and distances while anchoring the polygon to your local control network.',
        ],
      },
    ],
    relatedDocs: ['cogo-math-engine', 'point-editor-guide', 'civil-drafter-guide'],
  },
  {
    id: 'civil-drafter-guide',
    pillarId: 'agents',
    title: 'Civil Drafter Agent & Auto-Drafting',
    description: 'Automate boundary drafting, road corridor linework, curb returns, and description-key styling directly from field codes.',
    readTimeMinutes: 7,
    lastUpdated: '2026-09-25',
    statusBadge: 'v26.09 Enhanced',
    tags: ['autodraft', 'linework', 'codes', 'curb-returns', 'cad-standards'],
    sections: [
      {
        title: 'Description-Key & Linework Processing',
        content: [
          'Civil Drafter parses raw field shots with line-control codes (e.g. "EP B", "EP", "EP PC", "EP PT", "EP E") into continuous, smoothed polyline chains.',
          'It supports Carlson, Trimble, and Leica line coding conventions with automated Tangent Arc interpolation.',
        ],
      },
      {
        title: 'Vision-Assisted Aerial & Sketch Drafting',
        content: [
          'Upload aerial orthomosaics, hand-drawn field sketches, or preliminary site development layouts. Civil Drafter extracts curb lines, building footprints, and parking geometries aligned to registered ground points.',
        ],
      },
    ],
    relatedDocs: ['boundary-agent-guide', 'cadmanager-standards', 'c3d-live-sync'],
  },
  {
    id: 'point-editor-guide',
    pillarId: 'agents',
    title: 'Point Editor & Coordinate Database',
    description: 'Central hub for managing survey points: PNEZD formatting, point lists, coordinate transformations, and symbol tagging.',
    readTimeMinutes: 5,
    lastUpdated: '2026-09-22',
    statusBadge: 'Stable',
    tags: ['points', 'pnezd', 'csv', 'transformation', 'symbols'],
    sections: [
      {
        title: 'Import & Export Formats',
        content: [
          'The Point Editor natively supports ASCII PNEZD, PENZD, NEZ, and custom CSV delimiters. Coordinates can be dynamically scaled, translated, or rotated across State Plane Coordinate zones.',
        ],
        codeBlock: {
          language: 'csv',
          caption: 'Standard PNEZD Format Sample',
          code: `PointNumber,Northing,Easting,Elevation,Description\n100,2045612.34,1423891.12,412.50,IPF 1/2 REBAR\n101,2045689.10,1424102.55,414.20,EP B\n102,2045710.45,1424150.80,415.10,EP E`,
        },
      },
      {
        title: 'Point List Organization & Symbols',
        content: [
          'Organize points into distinct logical sets (e.g., "Found Monuments", "Calculated Boundary", "Topography", "Ground Control"). Toggle visibility, assign custom block symbols, and export DXF layers with text labels.',
        ],
      },
    ],
    relatedDocs: ['cogo-math-engine', 'c3d-live-sync'],
  },
  {
    id: 'rinex-gnss-guide',
    pillarId: 'agents',
    title: 'RINEX GNSS Processing Agent',
    description: 'Post-process multi-constellation satellite observations, base-rover kinematic vectors, and verify receiver health.',
    readTimeMinutes: 6,
    lastUpdated: '2026-09-30',
    statusBadge: 'Beta',
    tags: ['rinex', 'gnss', 'rtklib', 'base-station', 'rover', 'satellite'],
    sections: [
      {
        title: 'Supported Formats & Constellations',
        content: [
          'RINEX 2.11, 3.02, 3.04, and 3.05 observation and navigation files.',
          'Constellations: GPS (NAVSTAR), GLONASS, Galileo, BeiDou, and QZSS. Carrier phase L1/L2/L5 dual and triple-frequency observations.',
        ],
        callout: {
          type: 'info',
          title: 'Upstream Engine Attribution',
          text: 'GNSS baseline solving is powered by RTKLIB (BSD-2-Clause by Tomoji Takasu) and NGS OPUS reference models.',
        },
      },
      {
        title: 'Quality Assessment & SNR Plots',
        content: [
          'Inspect signal-to-noise ratio (SNR) masks, cycle-slip indicators, satellite skyplots, and PDOP / GDOP dilution of precision charts before committing baseline vectors.',
        ],
      },
    ],
    relatedDocs: ['point-editor-guide', 'cogo-math-engine'],
    externalLinks: [
      { label: 'RINEX Subdomain Portal', url: 'https://rinex.landsurv.ai' },
    ],
  },
  {
    id: 'cogo-math-engine',
    pillarId: 'agents',
    title: 'COGO Engine & Coordinate Geometry',
    description: 'Traverse calculations, forward/inverse solvers, intersection math, and State Plane grid-to-ground scale factors.',
    readTimeMinutes: 6,
    lastUpdated: '2026-09-20',
    statusBadge: 'Verified Engine',
    tags: ['cogo', 'inverse', 'traverse', 'intersections', 'scale-factors'],
    sections: [
      {
        title: 'Analytical Coordinate Solvers',
        content: [
          '• Direct Problem: calculate coordinate from point, azimuth/bearing, and horizontal distance.',
          '• Inverse Problem: compute exact bearing and distance between two points.',
          '• Intersections: Bearing-Bearing, Distance-Distance, and Bearing-Distance with quadrant disambiguation.',
          '• Area Computations: Double meridian distance (DMD) and Green’s Theorem coordinate area.',
        ],
      },
    ],
    relatedDocs: ['boundary-agent-guide', 'point-editor-guide'],
  },

  // ───────────────────────────────────────────────────────────────────────────
  // Pillar 3: Civil 3D Integration & CAD Connector
  // ───────────────────────────────────────────────────────────────────────────
  {
    id: 'c3d-connector-setup',
    pillarId: 'civil3d',
    title: 'LandsurvConnector Installation & Pairing',
    description: 'Step-by-step installation for the Autodesk Civil 3D plugin via direct MSI installer or portable ZIP bundle.',
    readTimeMinutes: 5,
    lastUpdated: '2026-09-15',
    statusBadge: 'v26.09.07 MSI',
    tags: ['civil3d', 'connector', 'installer', 'msi', 'netload', 'autocad'],
    sections: [
      {
        title: 'Prerequisites & Compatibility',
        content: [
          '• Autodesk Civil 3D 2021, 2022, 2023, 2024, or 2025 on 64-bit Windows.',
          '• Microsoft .NET Framework 4.8 / .NET 8 Desktop Runtime.',
          '• Active LandSurv.ai account or local pairing token.',
        ],
      },
      {
        title: 'Installation Options',
        content: [
          '1. MSI Installer (Recommended): Automatically registers the plugin in the Autodesk ApplicationPlugins directory (`%APPDATA%\\Autodesk\\ApplicationPlugins\\LandsurvConnector.bundle`). The plugin auto-loads when Civil 3D starts.',
          '2. Portable ZIP: Extract DLLs to a trusted path, open Civil 3D, and type `NETLOAD` in the command prompt to select `LandsurvConnector.dll`.',
        ],
        codeBlock: {
          language: 'shell',
          caption: 'AutoCAD Command Line Verification',
          code: `Command: NETLOAD\n(Select LandsurvConnector.dll)\n✓ LandSurv.ai Connector v26.09.07 loaded.\nType LANDSURVCONNECT to open the sync center.`,
        },
      },
      {
        title: 'Device Pairing & QR Code Workflow',
        content: [
          'Click "Connect to WebApp" in the Civil 3D palette. You will receive an ephemeral pairing code or QR code.',
          'In your LandSurv.ai browser workspace, open the "Civil 3D" status modal and enter the 6-digit code or scan the QR code. The bi-directional WebSocket session links immediately.',
        ],
      },
    ],
    relatedDocs: ['c3d-live-sync', 'cadmanager-standards'],
    externalLinks: [
      { label: 'Download Connector MSI / ZIP', url: 'https://connector-download.landsurv.ai' },
      { label: 'Civil 3D Cloud Subdomain', url: 'https://civil3d.landsurv.ai' },
    ],
  },
  {
    id: 'c3d-live-sync',
    pillarId: 'civil3d',
    title: 'Bidirectional Live Sync & Intent Journaling',
    description: 'Understand how LandSurv.ai and Civil 3D reconcile points, layers, polylines, and circles without destructive collisions.',
    readTimeMinutes: 7,
    lastUpdated: '2026-09-24',
    statusBadge: 'Zero-Data-Loss',
    tags: ['sync', 'tombstones', 'c3d', 'diff', 'intent-journal', 'safety'],
    sections: [
      {
        title: 'Safe Baseline Differencing',
        content: [
          'Live Sync operates on a 3-way baseline differencing algorithm (Base, LandSurv.ai, Civil 3D).',
          '• Additions: newly created survey points or polyline features on either side propagate cleanly on debounce.',
          '• Modifications: vertex moves, description edits, or elevation adjustments are reconciled using latest timestamp resolution.',
          '• Destructive Guardrail: Deletions require explicit intent tombstones. An object deleted on one side will never be silently recreated from the other.',
        ],
        callout: {
          type: 'warning',
          title: 'Bulk Deletion Protection',
          text: 'If a sync operation would delete more than 10 entities in Civil 3D, the connector pauses Live Sync and presents an interactive review dialog requiring typed confirmation.',
        },
      },
      {
        title: 'Supported Civil 3D Entity Types',
        content: [
          '• CogoPoint / DBPoint: Point number, Northing, Easting, Elevation, Raw Description, Full Description.',
          '• Lightweight Polyline (LWPOLYLINE): 2D boundary and road centerlines with true circular arc bulges.',
          '• 3D Polyline & Feature Lines: 3D breaklines and breakline strings for surface TIN creation.',
          '• Circle & Arc: Native circle geometry captured as twin continuous arcs or single circular entities.',
          '• Layer Tables: Colors (ACI & TrueColor), linetype names, and lineweight standards.',
        ],
      },
    ],
    relatedDocs: ['c3d-connector-setup', 'cadmanager-standards'],
  },
  {
    id: 'cadmanager-standards',
    pillarId: 'civil3d',
    title: 'CAD Manager: Description Keys & Layer Standards',
    description: 'Map Carlson Field Code Libraries (.fcl), Trimble FXL, and agency layer standards to automated CAD layers.',
    readTimeMinutes: 5,
    lastUpdated: '2026-09-19',
    statusBadge: 'Production',
    tags: ['cadmanager', 'description-keys', 'fcl', 'layers', 'carlson', 'trimble'],
    sections: [
      {
        title: 'Description Key Matching',
        content: [
          'CAD Manager parses field descriptions and routes them to targeted drawing layers, point styles, and label styles.',
          'For example, code "IPF*" maps to layer `V-PROP-LINE-MONU` with an iron pin symbol, while "BLDG*" maps to `V-BLDG-LINE`.',
        ],
      },
      {
        title: 'Carlson .fcl to Trimble CSV Conversion',
        content: [
          'Upload legacy Carlson Field Code (.fcl) files directly into CAD Manager. The conversion engine translates polyline Y/N flags and feature descriptions into clean, Trimble-compatible CSV feature dictionaries.',
        ],
      },
    ],
    relatedDocs: ['civil-drafter-guide', 'c3d-connector-setup'],
  },

  // ───────────────────────────────────────────────────────────────────────────
  // Pillar 4: AI Gateway & REST API Reference
  // ───────────────────────────────────────────────────────────────────────────
  {
    id: 'ai-gateway-reference',
    pillarId: 'api-gateway',
    title: 'LandSurv AI Gateway & External Model Tools',
    description: 'Expose professional surveying tools to Claude, ChatGPT, Grok, and custom MCP clients via structured endpoints.',
    readTimeMinutes: 6,
    lastUpdated: '2026-09-20',
    statusBadge: 'Public API',
    tags: ['gateway', 'claude', 'chatgpt', 'grok', 'mcp', 'tools', 'json-schema'],
    sections: [
      {
        title: 'AI Gateway Architecture',
        content: [
          'The LandSurv.ai Gateway exposes our deterministic surveying calculators directly to frontier AI foundation models.',
          'Instead of models hallucinating trigonometric boundary math, the model invokes LandSurv.ai tools over secure HTTP or Model Context Protocol (MCP) relays.',
        ],
      },
      {
        title: 'Tool Endpoints Overview',
        content: [
          '1. `analyze_boundary_closure`: Solves metes-and-bounds closures, linear misclose, and area.',
          '2. `analyze_parcel_geometry`: Performs polygon intersection, subdivision splits, and setback verification.',
          '3. `solve_cogo_traverse`: Computes balanced traverses and coordinates from angle/distance observations.',
          '4. `stage_point_editor`: Stages candidate coordinates into an active user session.',
        ],
        codeBlock: {
          language: 'json',
          caption: 'Sample analyze_boundary_closure Tool Call',
          code: `{\n  "tool": "analyze_boundary_closure",\n  "arguments": {\n    "point_of_beginning": { "northing": 10000.0, "easting": 10000.0 },\n    "calls": [\n      { "bearing": "N 00° 00' 00\\" E", "distance": 100.0 },\n      { "bearing": "S 90° 00' 00\\" E", "distance": 150.0 },\n      { "bearing": "S 00° 00' 00\\" W", "distance": 100.0 },\n      { "bearing": "N 90° 00' 00\\" W", "distance": 150.0 }\n    ]\n  }\n}`,
        },
      },
    ],
    relatedDocs: ['boundary-agent-guide', 'cacp-spec-guide'],
    externalLinks: [
      { label: 'Interactive Gateway Sandbox', url: 'https://gateway.landsurv.ai' },
    ],
  },
  {
    id: 'rest-api-authentication',
    pillarId: 'api-gateway',
    title: 'Authentication, Scopes & Rate Limits',
    description: 'API key authorization, OAuth2 Bearer tokens, rate limiting headers, and enterprise quota allocations.',
    readTimeMinutes: 4,
    lastUpdated: '2026-09-18',
    statusBadge: 'Security Standard',
    tags: ['api-key', 'jwt', 'oauth2', 'rate-limit', 'quotas'],
    sections: [
      {
        title: 'Authorization Headers',
        content: [
          'Authenticate API requests by passing your API token in the `Authorization` header:',
        ],
        codeBlock: {
          language: 'shell',
          caption: 'Curl Request Header',
          code: `curl -X POST https://api.landsurv.ai/api/gateway/tools/analyze_boundary_closure \\\n  -H "Authorization: Bearer ls_live_xxxxxxxxxxxxxxxx" \\\n  -H "Content-Type: application/json" \\\n  -d '{"calls": [...]}'`,
        },
      },
      {
        title: 'Rate Limits & Concurrency',
        content: [
          '• Standard Developer Tier: 60 requests/minute, 5 concurrent calculations.',
          '• Enterprise Tier: 1,200 requests/minute, 50 concurrent calculations with dedicated SLA.',
          'Standard rate-limiting response headers are returned on all calls: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`.',
        ],
      },
    ],
    relatedDocs: ['ai-gateway-reference', 'api-key-configuration'],
  },

  // ───────────────────────────────────────────────────────────────────────────
  // Pillar 5: Open Specs & File Formats
  // ───────────────────────────────────────────────────────────────────────────
  {
    id: 'projections-spcs2022',
    pillarId: 'specs',
    title: 'Projections, SPCS2022 & the 2027 NSRS',
    description: 'Pennsylvania Act 52, the next State Plane system, NATRF2022 epochs, International Feet, grid transformation, and Projection Health.',
    readTimeMinutes: 10,
    lastUpdated: '2026-11-20',
    statusBadge: 'Design Spec',
    tags: ['projections', 'spcs2022', 'natrf2022', 'act-52', 'international-foot', 'geodesy'],
    sections: [
      {
        title: 'Why the baseline moved',
        content: [
          'Pennsylvania Act 52 of 2026 (HB 513), effective November 7, 2026, makes the most recent NGS State Plane system the Pennsylvania State Coordinate System. It creates a statewide layer and regional layers, permits meters or International Feet, and requires notation on land descriptions, plats, maps, and reports of survey.',
          'The practical result is not a single new EPSG code. It is a new zone model, a new datum frame, a new unit rule, and a new provenance obligation.',
        ],
        callout: {
          type: 'warning',
          title: 'SPCS2022 is still provisional',
          text: 'NGS beta definitions are available now, but the official modernized NSRS is planned for 2027. Treat zone parameters and codes as versioned data, not constants.',
        },
      },
      {
        title: 'Statewide vs regional',
        content: [
          'Every state and territory gets a statewide SPCS2022 zone. Many also get complete or partial multizone layers, special-use zones, and low-distortion alternatives. Statewide zones favor GIS continuity; regional zones reduce grid-to-ground distortion for engineering and surveying.',
          'LandSurv.ai presents the layer decision explicitly and lets the user choose based on the project. It does not silently substitute a regional zone for a statewide dataset or the reverse.',
        ],
      },
      {
        title: 'Datum and epoch rules',
        content: [
          'NAD83(2011) is the supported legacy starting point at reference epoch 2010.00. HARN, NSRS2007, PA11, and MA11 must first convert to NAD83(2011); they do not carry a survey epoch. NATRF2022 and its regional realizations use reference epoch 2020.00.',
          'The frame reference epoch is separate from the coordinate epoch of the data. A 2026 survey on NATRF2022 still has a 2026 coordinate epoch even though the frame reference epoch is 2020.00.',
        ],
        codeBlock: {
          language: 'json',
          caption: 'Epoch fields are not interchangeable',
          code: `{
  "source": { "datum": "NAD83(2011)", "referenceEpoch": 2010.0, "epoch": 2010.0 },
  "target": { "datum": "NATRF2022", "referenceEpoch": 2020.0, "epoch": 2026.5 }
}`,
        },
      },
      {
        title: 'Units and statutory notation',
        content: [
          'The International Foot is exactly 0.3048 m. The U.S. Survey Foot is 1200/3937 m and is superseded for the current Pennsylvania system. Projection choice and display units stay independent, but the CRS unit is always labeled and a mismatch produces a warning.',
          'Pennsylvania requires three items on every affected document: the Pennsylvania State Coordinate System, the zone as Statewide or regional, and the source geodetic datum plus decimal-year epoch. The app may add zone code, combined factor, convergence, and provenance, but it must not omit those three.',
        ],
      },
      {
        title: 'Transformation and Projection Health',
        content: [
          'The design uses a server-authoritative, grid-based transformation service. It selects the correct NGS grid, applies it, and returns accuracy plus provenance. The client caches results and a regional grid for offline work.',
          'If the exact grid is unavailable, the service returns GRID_UNAVAILABLE rather than silently falling back to Helmert. Beta NCAT is a validation reference, not a production transformation API.',
          'Projection Health reports the zone and layer, datum and epoch, units, transformation provenance, legacy status, and grid availability. It is designed as a first-class A2UI surface and CACP capability.',
        ],
      },
    ],
    relatedDocs: ['lsvz-quickstart', 'platform-overview'],
    externalLinks: [
      { label: 'Projections Documentation Hub', url: 'https://projections.landsurv.ai' },
      { label: 'Pennsylvania Act 52', url: 'https://www.palegis.us/statutes/unconsolidated/law-information/view-statute?ActNum=0052.&SessInd=0&SessYr=2026' },
      { label: 'NGS SPCS2022', url: 'https://beta.ngs.noaa.gov/SPCS/zone-definitions.shtml' },
    ],
  },
  {
    id: 'lsvz-quickstart',
    pillarId: 'specs',
    title: '.lsvz File Format Specification v1.5',
    description: 'Open CC BY 4.0 project archive: a ZIP container with a typed manifest.json, original source files, CACP state, A2UI conversation payloads, and Redline review records.',
    readTimeMinutes: 9,
    lastUpdated: '2026-11-24',
    statusBadge: 'Spec v1.5',
    tags: ['lsvz', 'zip', 'manifest', 'open-format', 'interoperability', 'a2ui', 'redline'],
    sections: [
      {
        title: 'Container Structure',
        content: [
          'The `.lsvz` file is a standard ZIP archive. The only reserved entry is `manifest.json` at the root; every other entry is an original source file or an agent-produced artifact.',
          'There is no proprietary index, encrypted database, or required network service. A reader can list the ZIP directory and inspect the typed manifest without LandSurv.ai running.',
        ],
        codeBlock: {
          language: 'text',
          caption: 'Archive layout',
          code: `project.lsvz
├── manifest.json          Typed SessionState + provenance
├── job123.raw             Original RAW file
├── parcel_a.pdf           Original deed
├── C-101.pdf              Original plan sheet
├── topo.dxf               Original DXF
└── photo_01.jpg           Original site photo`,
        },
      },
      {
        title: 'manifest.json Contract',
        content: [
          'The manifest is UTF-8 JSON. Its top-level groups cover project context, source and generated files, geometry, mapping, stakeout, PDF markup, CACP state, fieldbook, Redline runs, per-agent chat histories, and UI restoration state.',
          'The public schema is compile-time checked against the live `SessionState` type, so a new session field cannot silently enter the archive without being documented here. Additive optional fields do not bump the spec; a new top-level group or semantic contract change does.',
        ],
        codeBlock: {
          language: 'json',
          caption: 'Manifest identity and provenance',
          code: `{
  "version": "26.12.24.02",
  "savedAt": "2026-11-12T15:30:00.000Z",
  "sessionMetadata": {
    "author": "Jane Doe",
    "note": "60% QA package",
    "exportFileName": "oakridge_boundary.lsvz"
  },
  "jobInfo": {
    "jobName": "Oakridge Boundary Retracement",
    "jobNo": "2026-084"
  }
}`,
        },
      },
      {
        title: 'CACP, A2UI & Redline State',
        content: [
          'CACP project memory travels with the archive: point-number reservations, sourced Knowledge Base facts, description-key mappings, and event-linked keyframes. Ephemeral caches and the activity log remain runtime diagnostics.',
          'A2UI payloads ride inside each agent chat history. The restored transcript includes the typed surface descriptor, lifecycle status, and relay attribution, so the conversation and its generated surface reopen together. Redline runs add sheet calibration, markups, numbered worklist items, decisions, revision assignment, and metrics.',
        ],
      },
      {
        title: 'Compatibility & Licensing',
        content: [
          'The app normalizes older manifests before hydrating session state. Unknown keys are ignored or preserved rather than treated as fatal, and legacy `roadCorridors` records remain readable beside the v1.3 baseline-linked `road-model` contract.',
          'The specification is published under Creative Commons Attribution 4.0 International (CC BY 4.0). The application, agents, and third-party source files retain their own terms.',
        ],
      },
    ],
    relatedDocs: ['cacp-spec-guide', 'a2ui-cacp-integration', 'redline-agent-guide'],
    externalLinks: [
      { label: '.lsvz Specification Subdomain', url: 'https://lsvz.landsurv.ai' },
      { label: 'CC BY 4.0 License', url: 'https://creativecommons.org/licenses/by/4.0/' },
    ],
  },
  {
    id: 'cacp-spec-guide',
    pillarId: 'specs',
    title: 'CACP v1.3: Cross-Agent Communications Protocol',
    description: 'The typed inter-agent protocol for survey collaboration: manifests, skill dispatch, askPeer envelopes, policy gates, and the Project Knowledge Base.',
    readTimeMinutes: 9,
    lastUpdated: '2026-11-03',
    statusBadge: 'Spec v1.3',
    tags: ['cacp', 'protocol', 'agents', 'skills', 'envelope', 'open-source'],
    sections: [
      {
        title: 'Protocol Principles',
        content: [
          'CACP (Cross-Agent Communications Protocol) specifies how specialized surveying agents discover capabilities, delegate deterministic work, and exchange project state without hard-coded routing tables.',
          'Published under CC BY 4.0, the protocol is vendor-agnostic and implementable in cloud or local deployments. The registry is the source of truth for skill ownership; agents are instructed to delegate rather than guess when another agent owns the knowledge.',
        ],
      },
      {
        title: 'Message Envelope',
        content: [
          'Messages use a compact typed envelope with a stable id, sender, recipient, command, command data, optional metadata, and a millisecond timestamp. Action skills bypass the result cache; query skills use the documented 10-minute cache.',
        ],
        codeBlock: {
          language: 'json',
          caption: 'CACP v1.3 request envelope',
          code: `{
  "id": "msg_01J8Z5K4W7",
  "from": "BOUNDARY_AGENT",
  "to": "POINT_EDITOR",
  "command": "request_next_point_number",
  "data": {
    "count": 6
  },
  "metadata": {
    "traceId": "trace-4f81",
    "requiresResponse": true
  },
  "timestamp": 1762891200000
}`,
        },
      },
      {
        title: 'Policy, Caching & Knowledge',
        content: [
          'Runtime policy checks validate skill ownership, payload shape, and rate behavior. The activity log records send, handler, response, error, and no-handler phases in a 500-entry ring buffer with trace ids; cached results avoid redundant peer calls.',
          'Project Knowledge Base facts are session-scoped and persisted in `.lsvz`. Zoning facts are sourced from permissive-only hosts; commercial codification platforms whose terms prohibit automation are hard-blocked before any network call.',
        ],
      },
    ],
    relatedDocs: ['lsvz-quickstart', 'a2ui-cacp-integration', 'boundary-agent-guide'],
    externalLinks: [
      { label: 'CACP Subdomain & Live Registry', url: 'https://cacp.landsurv.ai' },
      { label: 'Open Source Initiative Portal', url: 'https://opensource.landsurv.ai' },
    ],
  },
  {
    id: 'a2ui-cacp-integration',
    pillarId: 'specs',
    title: 'A2UI Surfaces over CACP',
    description: 'How catalog-addressed A2UI surfaces are produced, relayed, rendered, and restored inside .lsvz conversations.',
    readTimeMinutes: 6,
    lastUpdated: '2026-11-12',
    statusBadge: 'Integrated',
    tags: ['a2ui', 'cacp', 'surfaces', 'chat', 'lsvz', 'integration'],
    sections: [
      {
        title: 'What A2UI Is',
        content: [
          'A2UI is the declarative surface layer for agent-generated UI. A payload names a catalog widget type and carries typed props; the host renders the corresponding React component. No remote React, HTML, or executable UI is accepted.',
          'Surfaces are used when a chat response needs a spreadsheet, settings form, hatch studio, GPS rover control, or another structured interaction that is clearer than prose.',
        ],
      },
      {
        title: 'How It Travels',
        content: [
          'A2UI messages ride inside the existing per-agent chat history as typed payloads with a lifecycle status. CACP remains the transport for deterministic peer work; A2UI is the presentation contract carried alongside the conversation.',
          'Because the payload is stored with the transcript, reopening an `.lsvz` restores the surface and the conversation together. Relay attribution identifies when a specialist composed the body returned by the LSAI Agent.',
        ],
        codeBlock: {
          language: 'json',
          caption: 'A2UI payload carried in a chat message',
          code: `{
  "kind": "a2ui",
  "agent": "LSAI_AGENT",
  "widgetType": "spreadsheet",
  "status": "completed",
  "props": {
    "title": "Point List",
    "columns": ["Point #", "Elevation"],
    "rows": [["101", 812.25]],
    "editable": false
  }
}`,
        },
      },
      {
        title: 'Safety Boundary',
        content: [
          'The catalog is allow-listed. Props are validated against the widget schema, spreadsheet cells are normalized, and unknown widget types are rejected rather than rendered.',
          'A2UI does not grant tool access. State changes still go through CACP skills and their policy checks, so a surface cannot bypass ownership, validation, or permission gates.',
        ],
      },
    ],
    relatedDocs: ['cacp-spec-guide', 'lsvz-quickstart'],
    externalLinks: [
      { label: 'A2UI/CACP Integration Plan', url: 'https://documentation.landsurv.ai' },
      { label: 'CACP Specification', url: 'https://cacp.landsurv.ai' },
    ],
  },
  {
    id: 'redline-agent-guide',
    pillarId: 'agents',
    title: 'Redline Agent: Plan Markup to Worklist',
    description: 'Upload marked-up plan sets, calibrate sheets, inventory annotations, and turn review comments into a numbered, auditable worklist.',
    readTimeMinutes: 6,
    lastUpdated: '2026-11-12',
    statusBadge: 'New in 26.11',
    tags: ['redline', 'plan-review', 'markups', 'worklist', 'revision', 'quality-control'],
    sections: [
      {
        title: 'Workflow',
        content: [
          'The Redline Agent accepts a PDF package, registers one or more sheets, and calibrates each sheet with a two-point scale. It then inventories marked-up annotations, groups them into review items, and proposes a numbered worklist.',
          'Each item carries the reviewer text, sheet reference, status, and the revision it was assigned to. The run records warnings and local metrics so a reviewer can audit what was proposed without reopening every sheet.',
        ],
      },
      {
        title: 'Persistence & Review',
        content: [
          'Redline runs are saved in the manifest as `redlineRuns`. Source PDFs remain in the project PDF store and are referenced by file name. Reopening the `.lsvz` restores the sheet registrations, markups, worklist decisions, revision block, and metrics.',
          'The agent is intentionally review-oriented: it proposes and organizes; the licensed professional remains responsible for accepting, rejecting, and revising the work.',
        ],
      },
    ],
    relatedDocs: ['lsvz-quickstart', 'platform-overview'],
    externalLinks: [
      { label: 'Platform Documentation', url: 'https://documentation.landsurv.ai' },
    ],
  },
  {
    id: 'markup-pen-guide',
    pillarId: 'agents',
    title: 'Markup Pen: Sketch a Correction, Then Let the Drafter Apply It',
    description: 'Use temporary, world-anchored ink to explain a spatial change without creating CAD geometry, exporting scribbles, or leaving a trail of micro-edits.',
    readTimeMinutes: 6,
    lastUpdated: '2026-11-28',
    statusBadge: 'New in 26.11.27',
    tags: ['markup', 'ink', 'quick-thought', 'refine', 'vision', 'redline', 'drafting'],
    sections: [
      {
        title: 'What the pen is for',
        content: [
          'The Markup Pen is a temporary redline layer for the live canvas. Describe a spatial correction by sketching on the plan, then add the instruction in the agent note on the command bar. Use it when words are slow: circle a label that is wrong, sketch where a road should continue, or arrow a segment that needs verification.',
          'The ink is not drafting data. It never becomes a survey line, annotation, hatch or CAD entity, and it stays out of DXF/PDF exports, the timeline snapshot and every other agent\'s geometry context. It exists only long enough to explain one drafting turn.',
        ],
        callout: {
          type: 'info',
          title: 'Not the Redline Agent',
          text: 'The Redline Agent works from annotations embedded in uploaded PDFs and keeps a durable, numbered worklist. The Markup Pen is ephemeral canvas ink attached to one Quick Thought send, with no worklist or revision block.',
        },
      },
      {
        title: 'Tools, colors and anchoring',
        content: [
          'The **Mark up** control sits directly left of Timeline on the command bar. Selecting it opens a tool strip above the command bar; when the timeline is also visible, the markup strip stacks directly above it so the timeline keeps the bottom rung. Pen, Line and Arrow draw ink; Eraser removes whole strokes. Line and arrow anchors use endpoint and intersection object snaps, while freehand ink never snaps.',
          'Ink color carries intent: red **Change** removes or corrects existing work, blue **Add** adds new work or moves it to the marked location, and amber **Verify** asks the agent to check the mark against the design or the field. The semantic label travels with the stroke, so meaning never depends on color alone.',
          'Strokes are stored in project coordinates. They stay glued to the plan through pan, zoom, resize and drafting-origin rotation, and their width scales with zoom like linework. A marking session is capped at 40 strokes and 20,000 points; Clear is undoable, and Ctrl/Cmd+Z while the pen is armed affects ink only, never the CAD undo stack.',
        ],
      },
      {
        title: 'Sending the mark to a drafter',
        content: [
          'Arming the pen parks the active CAD command and suppresses CAD shortcuts. Esc disarms and keeps the ink. Draw first or type the note first; the master send combines both. If the note is empty, the instruction falls back to "Apply the marked-up change."',
          'On send, the app renders two images — the full viewport and a 2x crop around the ink — and builds a summary-only stroke JSON with counts, meanings, bounds and direction. No vertex list is sent; the image carries the shape and the note carries the intent.',
          'Civil Drafter ink runs the consolidated Refine pass, which can compare the mark with the captured survey. Ink sent from Roading, Stormwater, Boundary/Deed Reader, Point Editor or Contouring goes through that agent\'s normal chat turn. The Mark up control is hidden for agents outside that set and disabled when the canvas has no points or linework to annotate. Closed tools do not lose ink: when ink is waiting, Quick Thought points back to the Mark up control.',
        ],
        parameters: [
          { name: 'Pen', type: 'Tool', description: 'Freehand ink for circling, underlining or sketching a shape.' },
          { name: 'Line', type: 'Tool', description: 'Straight two-point mark, useful for a missing or replacement segment.' },
          { name: 'Arrow', type: 'Tool', description: 'Straight shaft with an arrowhead, used to point at an entity or destination.' },
          { name: 'Change / Add / Verify', type: 'Semantic', description: 'The meaning attached to the next strokes and included in the prompt.' },
        ],
      },
      {
        title: 'Records, retries and privacy',
        content: [
          'A successful send adds one chat attachment card with a thumbnail and a stroke/semantic breakdown. If the timeline is enabled and visible, it also records one bundled event; individual strokes, tool changes, erases and undo operations never create history rows.',
          'The ink fades out after the agent finishes its response and the pen returns to idle. A failed or timed-out send keeps the ink and offers a one-click retry. Submissions time out after 90 seconds so the toolbar cannot stay frozen in "Preparing markup…" indefinitely.',
          'Unsent ink is saved with the project in `.lsvz` and restored disarmed. Starting a New Project clears it, and sent ink leaves only the chat card and optional timeline event. Nothing about the ink is written to the drawing, the timeline geometry, or an export.',
        ],
        callout: {
          type: 'warning',
          title: 'Markup views leave the browser',
          text: 'The full viewport and detail crop are sent to your configured model provider for that turn. The first use shows a one-time notice, and no backend route or server storage is added for markup. Anything visible in the viewport is part of the image, so close unrelated panels and avoid title-block content you would not send to the model.',
        },
      },
    ],
    relatedDocs: ['civil-drafter-guide', 'redline-agent-guide', 'lsvz-quickstart'],
  },
  {
    id: 'parcel-data-workspace',
    pillarId: 'agents',
    title: 'Parcel Data Workspace: Review, Edit, Print and Export County Records',
    description: 'Open a county parcel record as a complete review sheet, fix missing public-record fields, spotlight it on the canvas, and export or print the same data.',
    readTimeMinutes: 7,
    lastUpdated: '2026-11-27',
    statusBadge: 'Updated in 26.11.27',
    tags: ['parcels', 'county', 'assessor', 'ownership', 'deeds', 'csv', 'geojson', 'printing'],
    sections: [
      {
        title: 'Opening the workspace',
        content: [
          'Parcel Data is the review surface for the first-class parcel records built when the Boundary Agent fetches county parcels. Open it from chat or the Toolshelf, from the `lsvz_open_parcel_data` command, or by asking for Parcel Data. It opens as a dedicated A2UI dialog in view or edit mode — never as a spreadsheet.',
          'The header summarizes the number of records, total boundary area and how many records carry an owner. A coverage strip reports legal, value and tax completeness along with the project projection code, and every record keeps the source layer and retrieval timestamp that produced it.',
        ],
      },
      {
        title: 'What a parcel record contains',
        content: [
          'Boundary geometry: rings, holes, vertex count, centroid, area in project units and the source line ids. Ownership: owner name, co-owners and mailing address. Legal and situs: address, legal description, lot, block, unit, subdivision, municipality, county, state, zoning, acreage, lot size and frontage.',
          'Valuation and taxes: assessed, land and improvement values, market, appraised, taxable and total values, currency, assessment year, annual tax, amount due, tax year, status, paid flag and rate. Sales and deeds: latest sale date, price, grantor, grantee, book, page and instrument, plus the full sale history and deed reference set.',
          'The same record also carries building characteristics, every raw attribute the county published, any enrichment fields, and the sources with their retrieval dates. Fields the county does not publish are simply absent rather than invented.',
        ],
        callout: {
          type: 'warning',
          title: 'Assessor geometry is not a survey boundary',
          text: 'County parcel polygons are tax mapping. They can be shifted from the recorded deed and may lag recent conveyances. Use them as reference linework and verify against the deed, monuments and field evidence before relying on them for a boundary determination.',
        },
      },
      {
        title: 'Find, locate and inspect',
        content: [
          'The filter searches parcel ID, owner, deed book/page/reference, situs address, legal description, subdivision, municipality, county, zoning, mailing address and every raw attribute. Up to 300 rows render at once with a notice; CSV, GeoJSON and JSON exports always include every loaded record, not only the visible rows.',
          'Selecting a row draws a spotlight halo around that parcel on the canvas. Clicking county parcel linework focuses the matching record, and **Pick on map** arms the canvas so the next click opens the parcel under the cursor; Esc stops picking. The report also offers Print, Copy JSON and, when editing is enabled, Edit.',
        ],
      },
      {
        title: 'Editing, exporting and printing',
        content: [
          'Edit opens a form grouped into record and owner, legal and situs, valuation and taxes, and latest sale. Saving merges the edits back into the one parcel record while preserving its boundary, provenance, raw attributes and enrichment fields. That single record feeds the canvas labels, Project Knowledge Base, `.lsvz` manifest, Toolshelf summary and every export.',
          'CSV flattens the standard fields and adds every raw attribute as a `raw_` column with proper quoting. GeoJSON writes closed boundary rings, includes the project CRS, and carries the full metadata payload. JSON writes the complete record array. The paper-style report prints through a body-level print host, so app chrome and panel scroll containers never reach the printed page.',
        ],
      },
      {
        title: 'Persistence and coverage limits',
        content: [
          'Parcel records persist in the project archive and return with the rest of the session. Starting a New Project clears them. The workspace filters and edits records that are already loaded; to fetch another area or county, return to the Boundary Agent\'s County Parcels GIS or the GIS discovery flow.',
          'Coverage depends on what the publisher exposes. Statewide fabrics cover many counties in one layer, curated counties add owner and deed enrichment, and ArcGIS Online discovery or a custom server URL reaches layers outside the registry. CORS-locked servers and counties that publish only PDFs still need a different source, and owner or deed values can lag recording by weeks or months. Check the displayed source and retrieval date before treating a field as current.',
        ],
      },
    ],
    relatedDocs: ['boundary-agent-guide', 'lsvz-quickstart', 'platform-overview'],
  },
  {
    id: 'aoi-overview',
    pillarId: 'agents',
    title: 'Area of Interest (AOI): Scope Every Import',
    description:
      'Draw, locate, or promote a boundary, hold it as the active AOI, and understand how it clips imports and sets the Visual QA extent.',
    readTimeMinutes: 4,
    lastUpdated: '2026-11-28',
    statusBadge: 'v26.11',
    tags: ['aoi', 'area of interest', 'clipping', 'visual qa', 'parcels', 'soils', 'contours', 'boundary', 'inclusion'],
    sections: [
      {
        title: 'What an AOI is',
        content: [...AOI_HELP_COPY.concept],
      },
      {
        title: 'What a held AOI affects',
        content: [...AOI_HELP_COPY.affects],
      },
      {
        title: 'Three ways to set an AOI',
        content: AOI_HELP_COPY.ways.map(way => `${way.title} — ${way.detail}`),
        callout: {
          type: 'tip',
          title: 'Zoom does not hold an AOI',
          text: 'Zoom only moves the map. Use Draw AOI, Create AOI, or Use on an inclusion or deed boundary when the boundary should become the active scope.',
        },
      },
      {
        title: 'Holding, switching, and releasing',
        content: [...AOI_HELP_COPY.holdRelease],
      },
      {
        title: 'AOI versus the inclusion boundary',
        content: [
          'The inclusion boundary is the normal drawing and clipping limit. A held AOI is a more specific scope decision that temporarily takes precedence over it.',
        ],
        callout: {
          type: 'warning',
          title: 'Precedence',
          text: AOI_HELP_COPY.precedence,
        },
      },
      {
        title: 'Address lookup is a locator, not a survey',
        content: [AOI_HELP_COPY.addressCaveat],
      },
      {
        title: 'Recording walkthroughs',
        content: [
          'Walkthroughs for these AOI workflows are being produced. The written steps above are complete and do not depend on the recordings.',
          ...AOI_RECORDING_CHAPTERS.map(chapter => `• ${chapter.title}`),
        ],
      },
    ],
    relatedDocs: ['workspace-navigation', 'boundary-agent-guide', 'parcel-data-workspace'],
    externalLinks: [{ label: 'Open the workspace', url: 'https://landsurv.ai' }],
  },
  {
    id: 'data-visibility-guide',
    pillarId: 'agents',
    title: 'Data Visibility: Control What the Canvas Shows',
    description:
      'Use the Data Visibility surface to toggle CAD layers, point lists and labels, inclusion boundaries, TIN surfaces, and map overlays without deleting geometry.',
    readTimeMinutes: 3,
    lastUpdated: '2026-11-28',
    statusBadge: 'v26.11',
    tags: [
      'data visibility',
      'layer manager',
      'layers',
      'visibility',
      'point labels',
      'wms',
      'tin',
      'inclusion boundary',
      'toolshelf',
      'tool shelf',
    ],
    sections: [
      {
        title: 'One gate for everything drawn',
        content: [
          'Data Visibility is the display switchboard for the drawing. It never deletes geometry: a hidden layer, list, boundary, surface, or overlay is simply not drawn, and turning it back on restores it exactly as it was.',
          'The surface opens docked in the Toolshelf by default. Move it to Floating to keep it over the canvas, or to Chat to return the workspace to the conversation; the shelf tab and the floating window share the same state.',
        ],
        callout: {
          type: 'tip',
          title: 'Docked by default',
          text: 'Opening Data Visibility from the canvas toolbar brings its Toolshelf tab forward. No floating window is left behind.',
        },
      },
      {
        title: 'Hide or show something',
        content: [
          'Open Data Visibility from the canvas toolbar or the Panels menu, then pick a section: CAD Layers, Inclusion Boundaries, Point Data, Point Attributes, Line Work, Surface Files, or Map Overlays. Each section collapses independently so the list stays short.',
          'Each row has its own switch. Hidden rows dim and strike through, the canvas redraws immediately, and undo history is unchanged.',
        ],
      },
      {
        title: 'What each section controls',
        content: [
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
        title: 'Point attributes and the drawing layer',
        content: [
          'Point Attributes is the outer gate for labels. A Point Studio style may hide additional labels, but it cannot force a label back on once it is off here.',
          'The Drawing layer picker assigns the layer used by manually drawn linework. Leave it on AI selects layer to let agents choose the layer for their own geometry.',
        ],
      },
    ],
    relatedDocs: ['cadmanager-standards', 'workspace-navigation', 'point-editor-guide'],
    externalLinks: [{ label: 'Open the workspace', url: 'https://landsurv.ai' }],
  },

  // ───────────────────────────────────────────────────────────────────────────
  // Pillar 2: Tutorials & Guides
  // The step prose lives in data/tutorials/tutorialContent.ts. This article is
  // discovery metadata plus a short outcome summary; do not duplicate the steps.
  // ───────────────────────────────────────────────────────────────────────────
  {
    id: 'steep-slopes-tutorial',
    pillarId: 'tutorials',
    title: 'Generate Steep Slopes from Survey Points',
    description: 'Build a TIN surface from survey shots and classify 0–15%, 15–30%, and 30%+ slope bands.',
    readTimeMinutes: 7,
    lastUpdated: '2026-11-28',
    statusBadge: 'Tutorial',
    tags: ['steep slope', 'TIN', 'surface', 'slope bands', 'terrain', 'task recipe'],
    tutorialId: 'steep-slopes-from-points',
    sections: [
      {
        title: "What you'll build",
        content: [
          'A triangulated surface built from the current survey points, classified into three slope bands and drawn on the canvas with one CAD layer per band.',
          'Surface creation is included in Free CAD. AI chat is metered separately: 20 free prompts are included, then you can add your own AI provider key in Settings → API Keys.',
          'Open the Steep Slope Agent to follow the steps in the workspace, or read the guide here and work in your own project.',
        ],
        callout: {
          type: 'info',
          title: 'Free CAD includes surface creation',
          text: 'TIN creation, slope bands, and CAD layers are included in Free CAD. AI chat is metered separately: 20 free prompts, then your own AI provider key in Settings → API Keys.',
        },
      },
    ],
    relatedDocs: ['data-visibility-guide'],
  },
  {
    id: 'survey-points-tutorial',
    pillarId: 'tutorials',
    title: 'Import, Create, and Manage Survey Points',
    description: 'Load CSV or TXT point files, key in or pick new points, and organize them into clean point lists.',
    readTimeMinutes: 9,
    lastUpdated: '2026-11-28',
    statusBadge: 'Tutorial',
    tags: ['points', 'point editor', 'csv', 'txt', 'pnezd', 'point list', 'add point', 'plus code', 'task recipe'],
    tutorialId: 'points-import-create-manage',
    sections: [
      {
        title: "What you'll build",
        content: [
          'A project point set loaded from a CSV/TXT file or keyed in by coordinates, with every point in a named list.',
          'Point lists with the right canvas visibility and agent-context settings, ready to export as PNEZD or CSV.',
          'Point import, creation, list management, and export are included in Free CAD; AI chat is metered separately (20 free prompts, then your own AI provider key in Settings → API Keys).',
        ],
        callout: {
          type: 'tip',
          title: 'Start from the Point Editor',
          text: 'The intake drops files into Unsaved Points. Name and save that pile, or use Point Workspace → Import to create a list named after each file.',
        },
      },
    ],
    relatedDocs: ['point-editor-guide', 'data-visibility-guide'],
  },
  {
    id: 'deed-processing-tutorial',
    pillarId: 'tutorials',
    title: 'Process a Deed into a Boundary',
    description:
      'Paste or upload a metes-and-bounds deed, review the extracted calls, check closure, and draft CAD linework.',
    readTimeMinutes: 10,
    lastUpdated: '2026-11-28',
    statusBadge: 'Tutorial',
    tags: [
      'deed',
      'legal description',
      'metes and bounds',
      'boundary',
      'parcel',
      'closure',
      'pdf',
      'ocr',
      'draft to cad',
      'task recipe',
    ],
    tutorialId: 'process-a-deed',
    sections: [
      {
        title: "What you'll build",
        content: [
          'A saved boundary file with the deed metadata, one reviewed description, and a calls table of bearings, distances, and point numbers.',
          'Calculated area, precision ratio, and linear misclosure from the traverse, plus a printable closure report or written legal description when you need one.',
          'CAD linework with point labels and bearing and distance annotation, ready to save with the project.',
          'The screenshots in this guide show the real interface with a fictional Glimmerwood parcel, so no live party or parcel data is exposed.',
        ],
        callout: {
          type: 'info',
          title: 'The summary is a reading aid, not a title opinion',
          text: 'Compare the extracted parties, parcel identifiers, acreage, and calls with the source deed. AI extraction can misread a bearing or miss a call, and closure alone does not prove the description is correct.',
        },
      },
    ],
    relatedDocs: ['boundary-agent-guide', 'data-visibility-guide'],
  },
  {
    id: 'fema-flood-lines-tutorial',
    pillarId: 'tutorials',
    title: 'Bring In FEMA Flood Lines',
    description:
      'Hold an AOI, fetch FEMA NFHL flood zones and Base Flood Elevation lines, review the zone inventory, then hatch and report the result.',
    readTimeMinutes: 8,
    lastUpdated: '2026-11-29',
    statusBadge: 'Tutorial',
    tags: [
      'fema',
      'nfhl',
      'flood zone',
      'floodplain',
      'bfe',
      'aoi',
      'inclusion boundary',
      'flood zone agent',
      'firm panel',
      'task recipe',
    ],
    tutorialId: 'fema-flood-lines',
    sections: [
      {
        title: "What you'll build",
        content: [
          'A held AOI and the FEMA National Flood Hazard Layer linework it scoped, drawn on the canvas with one CAD layer per flood zone.',
          'Optional Base Flood Elevation lines, the wider NFHL reference stack, zone callouts, and hatches, plus a written flood-zone report and plan-sheet notes.',
          'The screenshots in this guide show the real Flood Zone Agent and Area of Interest surfaces with fictional data, so no live project or parcel data is exposed.',
        ],
        callout: {
          type: 'warning',
          title: 'Public GIS is a screening layer',
          text: 'FEMA NFHL positional accuracy is commonly 10 to 50 feet or worse relative to survey control. Treat the result as a planning and exhibit layer, verify it against the effective FIRM panel, and never present it as a surveyed flood boundary or a flood determination.',
        },
      },
    ],
    relatedDocs: ['aoi-overview', 'data-visibility-guide'],
  },
  {
    id: 'ait-surface-format',
    pillarId: 'specs',
    title: "Ai-TIN (.ait): LandSurv.ai's Proprietary Surface Format",
    description:
      "Ai-TIN is LandSurv.ai's own versioned, topology-exact triangulated surface format. It is not the Carlson or Civil 3D .tin format, and every contour-built surface is bounded to an inclusion boundary or AOI.",
    readTimeMinutes: 5,
    lastUpdated: '2026-11-29',
    statusBadge: 'Proprietary',
    tags: [
      'ait',
      'ai-tin',
      'tin',
      'surface',
      'triangulation',
      'proprietary',
      'file format',
      'landxml',
      'inclusion boundary',
      'aoi',
    ],
    sections: [
      {
        title: 'Ai-TIN is our own format',
        content: [
          'Ai-TIN (`.ait`) is LandSurv.ai’s proprietary triangulated surface format. It is defined and versioned by this application; it is not a vendor-neutral standard and it is not the Carlson or Civil 3D `.tin` format.',
          'The file carries the marker `LandSurv Ai-TIN`, `vendor: "LandSurv.ai"`, and `proprietary: true`. Treat the mesh as a LandSurv.ai artifact: keep the `.ait` original when a surface stays in this app, and choose LandXML when another package needs an open format.',
        ],
        callout: {
          type: 'warning',
          title: 'Not a Carlson .tin',
          text: 'A Carlson `.tin` is a different, vendor-specific binary container. Ai-TIN does not copy or embed that layout, and LandSurv.ai does not read or write that container. Do not rename one to the other; export LandXML for third-party surface exchange.',
        },
      },
      {
        title: 'The mesh is stored, not rebuilt',
        content: [
          'Vertices are stored as `[easting, northing, elevation]`; faces are zero-based `[a, b, c]` index triples. Import restores those tables verbatim after validation, so a surface built from contours stays on those contours instead of being re-triangulated across a convex hull.',
          'The importer rejects out-of-range indices and repeated vertices in a face rather than silently repairing them. That strictness is what makes the format dependable as an archive.',
        ],
      },
      {
        title: 'File layout',
        content: [
          'An Ai-TIN file is JSON with a format marker, a schema version, ownership fields, and the two mesh tables. A contained surface also records the boundary id, name, and kind so its scope survives the round trip. The example is abbreviated; a real file stores every vertex and every triangle from the source surface.',
        ],
        codeBlock: {
          language: 'json',
          caption: 'Ai-TIN v1 envelope',
          code: `{
  "format": "LandSurv Ai-TIN",
  "version": 1,
  "vendor": "LandSurv.ai",
  "proprietary": true,
  "name": "Parcel 12 Surface",
  "createdAt": "2026-11-29T14:32:00.000Z",
  "color": "#06b6d4",
  "boundary": { "id": "aoi-1", "name": "Parcel 12 AOI", "kind": "aoi" },
  "vertices": [[1520000.0, 410000.0, 812.4]],
  "triangles": [[0, 1, 2]]
}`,
        },
      },
      {
        title: 'Every contour-built surface is bounded',
        content: [
          'Creating a surface from contours always applies a closed inclusion boundary or AOI before the surface is saved. When the drawing has several closed boundaries, LandSurv.ai asks which one should contain the surface instead of guessing.',
          'The contour generation’s inclusion mode decides the side: inside keeps the interior of the boundary, and outside keeps the complement for the survey/GIS blend. If no closed boundary exists, creation stops with a message asking for one. The boundary id, name, and kind are stored on the surface and written into the `.ait` file, so a reloaded mesh still shows what contains it. Imported `.ait` files keep the topology they arrived with, including an unbounded mesh.',
        ],
        callout: {
          type: 'info',
          title: 'Why the boundary is mandatory',
          text: 'Delaunay triangulation fills the convex hull of the contour vertices. Clipping to the actual boundary removes bridge triangles that cross a concave parcel line, so the saved surface matches the surveyed footprint.',
        },
      },
      {
        title: 'Interoperability',
        content: [
          'LandXML 1.2 is the open handoff to Civil 3D and other packages. Ai-TIN is the native archive that preserves exact topology, vertex order, and the surface name.',
          'LandSurv.ai reads its own legacy text `.tin` meshes for older projects, but it does not read or write the Carlson/Civil 3D binary `.tin` container. Keep the `.ait` file for LandSurv.ai work; export LandXML when the next reader is not LandSurv.ai.',
        ],
      },
    ],
    relatedDocs: ['data-visibility-guide', 'steep-slopes-tutorial'],
  },
  {
    id: 'legal-safe-integrations',
    pillarId: 'civil3d',
    title: 'LandXML 1.2 Export & PennDOT Preset',
    description: 'Open-standard LandXML 1.2 handoff, the runtime-fetched PennDOT feature-code preset, DXF mapping, and the human-review gate.',
    readTimeMinutes: 5,
    lastUpdated: '2026-12-16',
    statusBadge: 'Phase 1A',
    tags: ['landxml', 'penndot', 'dxf', 'open-standards', 'review', 'preset'],
    sections: [
      {
        title: 'Open standards only',
        content: [
          'LandSurv.ai exchanges survey data through LandXML 1.2 and DXF. It never reads, writes or reverse-engineers binary Bentley `.dgn` files or other proprietary formats.',
          'LandXML export covers survey points (CgPoints), parcels/boundaries, simple centerline alignments and TIN surfaces. Coordinates are written as northing, easting, elevation in project coordinates with no datum shift or unit conversion.',
        ],
      },
      {
        title: 'Export with the shared dialog',
        content: [
          'Use File → Download DXF, the canvas export button, or the LandXML export action on a TIN surface. Each path opens the shared CAD / Open Standards export dialog.',
          'Pick DXF or LandXML, choose the point lists, boundaries, alignments and surfaces to include, and check the review acknowledgement. Export stays disabled until the acknowledgement is checked and, for LandXML, while no project projection is set.',
          'The acknowledgement time, tool version, file name and format are written into the exported file. The checkbox resets on every dialog open and after each successful export. The app never creates a seal, signature or stamped deliverable.',
        ],
      },
      {
        title: 'PennDOT preset and DXF mapping',
        content: [
          'The PennDOT feature-code preset is read-only and is populated only at runtime from official PennDOT documents through the authenticated backend, or from a table the user uploads. No PennDOT content is bundled with the app. The Modeling Standards Manual is a draft publication and is labelled as such.',
          'When the active CAD Manager standard is the PennDOT preset or a duplicate of it, DXF export uses the code point/line layers, registered linetypes and cell block names, and writes feature-code XDATA with app name `LANDSURV_AI`. Unmapped codes keep their original layer and are listed in the dialog and the result summary. Export is never blocked by unmapped codes.',
          'Linetype is not published in the PennDOT survey tables, so rows default to CONTINUOUS.',
        ],
      },
      {
        title: 'Review and verify in OpenRoads Designer',
        content: [
          'Open exported files in OpenRoads Designer and check coordinates, units, point numbers, parcel closure, surface triangles, alignment stations, layers, blocks and XDATA before use. The engineering guide is `docs/LEGAL_SAFE_INTEGRATIONS.md`.',
        ],
        callout: {
          type: 'warning',
          title: 'Not a sealed deliverable',
          text: 'Every exported file states that it is not a sealed or stamped deliverable. A licensed professional must review the output before it is used.',
        },
      },
    ],
    relatedDocs: ['cadmanager-standards', 'civil-drafter-guide', 'data-visibility-guide'],
  },
];
