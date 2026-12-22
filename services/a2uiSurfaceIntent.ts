/**
 * A2UI Surface Intent Resolver
 *
 * The surface catalog is a latent set of possibilities, not a menu. Agents and
 * the chat layer construct a surface only when the request calls for one.
 *
 * This resolver is deliberately narrow: it matches read-only protocol requests
 * (CACP manifests / traffic review) and returns null for everything else so
 * normal conversation and existing agent routing are untouched.
 */

import {
  AgentType,
  type A2UIContourChipId,
  type A2UIHatchStudioSpec,
  type A2UIPointStudioSpec,
  type A2UISettingsSection,
  type A2UIWorkspaceToolId,
} from '../types.ts';
import { agentRegistry } from './AgentRegistry.ts';
import { CONTOUR_CHIP_META } from './contourChips.ts';
import { resolveHatchForFeatureOrCode } from './hatchLibrary.ts';
import { resolvePointStyleIntent } from './pointStyleIntent.ts';
import {
  detectKeyEntrySource,
  isKeyEntryRequest,
  type KeySourceId,
} from './keySources.ts';
import { findHelpTopicForQuery } from '../data/help/helpContent.ts';

export type A2UISurfaceIntent =
  | {
      surface: 'cacp-manifests';
      initialAgent?: AgentType;
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'cacp-review';
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'settings';
      section: A2UISettingsSection;
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'key-entry';
      focus?: KeySourceId;
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'text-editor';
      mode: 'edit' | 'new';
      /** Prefer the loaded deed/legal description, when the request names it. */
      fileHint?: 'deed';
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'point-list';
      view: 'text' | 'spreadsheet' | 'choice';
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'spreadsheet';
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'workspace-tool';
      tool: A2UIWorkspaceToolId;
      agent: AgentType;
      pointStudio?: A2UIPointStudioSpec;
      /** Open docked in the Agent Tool Shelf instead of inline in chat. */
      dockMode?: 'toolshelf';
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'centerline-picker';
      centerlineNames: string[];
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'contour-chip';
      chip: A2UIContourChipId;
      /** Bind one born generation when the chip is a single-generation chip. */
      generationId?: string;
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'cad-standards-editor';
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'gps-rover';
      mode: 'overview' | 'stakeout' | 'collect' | 'benchmark';
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'point-editor';
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'point-entry';
      pointNumber?: string;
      /** Bare add-point requests ask how; explicit wording arms a path. */
      placement: 'quick-thought' | 'canvas' | 'form';
      /** Clickable choices when the request did not name an entry method. */
      questionOptions?: string[];
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'parcel-data';
      /** Open on the review list or straight into the record editor. */
      mode: 'view' | 'edit';
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'help-topic';
      helpTopicId: string;
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'help-index';
      /** Search text carried into the guide index. */
      helpQuery: string;
      replyText: string;
      suggestedQuestions: string[];
    }
  | {
      surface: 'hatch-studio';
      hatchStudio: A2UIHatchStudioSpec;
      replyText: string;
      suggestedQuestions: string[];
    };

const REQUEST_VERB_RE =
  /\b(?:show|open|inspect|browse|list|view|display|review|pull\s+up|what(?:'s| is)|which|any)\b/i;

const ACTION_OR_HOWTO_VERB_RE =
  /\b(?:add|create|generate|build|make|run|enter|place|drop|draw|draft|trace|render|put|show|open|inspect|browse|list|view|display|review|pull\s+up|bring\s+up|launch|edit|adjust|change|configure|set(?:\s+up)?|turn\s+(?:on|off)|enable|disable|toggle|switch|update|manage|import|georeferenc\w*|export|hatch|bhatch|fill|shade|cross[- ]?hatch|how\s+(?:do\s+i|to|can\s+i)|where\s+(?:do\s+i|can\s+i|is|are))\b/i;

const MANIFEST_RE = /\b(?:manifests?|skills?|schemas?|capabilit(?:y|ies))\b/i;
const CACCP_RE = /\bcacp\b/i;
const TRAFFIC_RE =
  /\b(?:traffic|blocked|policy|warnings?|errors?|failures?|review|activity|events?|routing)\b/i;

function detectAgent(query: string): AgentType | undefined {
  const lower = query.toLowerCase();
  const manifests = agentRegistry.listCacpEnabled();
  const match = manifests.find(manifest => {
    const displayName = manifest.displayName.toLowerCase();
    const enumName = String(manifest.agent).toLowerCase();
    return lower.includes(displayName) || lower.includes(enumName);
  });
  return match?.agent;
}

interface SettingsIntentRule {
  section: A2UISettingsSection;
  pattern: RegExp;
  replyText: string;
  suggestedQuestions: string[];
}

const SETTINGS_SECTION_RULES: readonly SettingsIntentRule[] = [
  {
    section: 'graphics',
    pattern: /\b(?:graphics?(?:\s+settings?)?|webgpu|gpu(?:\s+power|\s+acceleration|\s+settings?)?|hardware\s+acceleration|canvas\s*2d\s+fallback|discrete\s+gpu|integrated\s+gpu|rendering\s+settings?)\b/i,
    replyText:
      'Here are the live <strong>Graphics &amp; WebGPU Acceleration</strong> controls right in chat. You can toggle WebGPU hardware acceleration or switch GPU power preference immediately, dock it to the tool shelf, or pop it out.',
    suggestedQuestions: [
      'Adjust Canvas & Display settings',
      'Change State Plane coordinate system',
      'Configure Map Imagery overlay',
    ],
  },
  {
    section: 'crs',
    pattern: /\b(?:state\s+plane|coordinate\s+system|crs\b|epsg|projection\s+(?:settings?|zone)|datum|nad\s*83|utm\s+zone)\b/i,
    replyText:
      'Here is the live <strong>Coordinate System &amp; Projection</strong> surface in chat. Pick a State Plane zone or search any EPSG code below.',
    suggestedQuestions: [
      'Adjust linear units and precision',
      'Configure Map Imagery overlay',
      'Open Graphics & WebGPU settings',
    ],
  },
  {
    section: 'imagery',
    pattern: /\b(?:map\s+imagery|aerial\s+(?:imagery|overlay|map)\s+settings?|satellite\s+(?:overlay|imagery)\s+settings?|google\s+(?:static\s+)?maps?\s+(?:key|settings?|overlay)|naip\s+(?:imagery|overlay|settings?)|pasda\s+settings?|state\s+(?:map|imagery)\s+settings?|map\s+opacity|basemap\s+settings?)\b/i,
    replyText:
      'Here are the live <strong>Map Imagery Overlay</strong> controls in chat. Toggle the imagery overlay, choose NAIP, PASDA, any US State GIS clearinghouse, USGS Topo / 3DEP Hillshade, or Google Maps, and adjust opacity right here.',
    suggestedQuestions: [
      'Change State Plane coordinate system',
      'Open Graphics & WebGPU settings',
      'Open WMS & Offline Maps manager',
    ],
  },
  {
    section: 'point-labeling',
    pattern: /\b(?:point\s+label(?:ing|s)?(?:\s+settings?)?|numbering\s+style|point\s+prefix|next\s+point\s+number)\b/i,
    replyText:
      'Here are the live <strong>Point Labeling</strong> settings in chat. Adjust numbering style, point prefix, and next point number directly below.',
    suggestedQuestions: [
      'Adjust Canvas & Display settings',
      'Open Symbol Manager',
      'Open Annotate Manager',
    ],
  },
  {
    section: 'command-bar',
    pattern: /\b(?:command\s+bar(?:\s+settings?|\s+text\s+scale|\s+size)?|shortcut\s+hints|snap\s*(?:\/|\s+and\s+|\s+)?ortho\s+(?:status|badges))\b/i,
    replyText:
      'Here are the live <strong>Command Bar</strong> settings in chat. Adjust the text scale, shortcut hints, and SNAP/ORTHO badges below.',
    suggestedQuestions: [
      'Open Graphics & WebGPU settings',
      'Adjust Canvas & Display settings',
      'Change AI model settings',
    ],
  },
  {
    section: 'ai-model',
    pattern: /\b(?:ai\s+(?:model|behavior)\s+settings?|model\s+settings?|high[- ]thinking\s+model|uncertainty\s+sensitivity|(?:api|byok|openai|anthropic|claude|grok)\s+key\s+settings?|configure\s+api\s+keys?)\b/i,
    replyText:
      'Here are the live <strong>AI Behavior &amp; Model</strong> settings in chat. Switch the active model, high-thinking route, or uncertainty sensitivity below.',
    suggestedQuestions: [
      'Show CACP manifests',
      'Open Geospatial AI Engine settings',
      'Open Project Settings',
    ],
  },
  {
    section: 'geo-ai',
    pattern: /\b(?:geospatial\s+ai|samgeo|sam[- ]road|local\s+geo[- ]?ai|aerial\s+drafting\s+setting)\b/i,
    replyText:
      'Here are the live <strong>Geospatial AI Engine (SamGeo &amp; SAM-Road)</strong> settings in chat. Switch between Local Worker and Cloud Run or test your local daemon connection below.',
    suggestedQuestions: [
      'Open Graphics & WebGPU settings',
      'Change AI model settings',
      'Configure Map Imagery overlay',
    ],
  },
  {
    section: 'ntrip',
    pattern: /\b(?:ntrip(?:\s+settings?|\s+caster|\s+corrections?)?|rtcm\s+mountpoint|caster\s+host)\b/i,
    replyText:
      'Here are the live <strong>NTRIP Caster</strong> settings in chat. Enable RTK corrections and configure your host, port, and mountpoint below.',
    suggestedQuestions: [
      'Change State Plane coordinate system',
      'Open Stakeout Cut Sheet',
      'Adjust Canvas & Display settings',
    ],
  },
  {
    section: 'cutsheet',
    pattern: /\b(?:cut\s*sheet\s+(?:defaults?|settings?)|default\s+crew\s+chief|default\s+company\s+name)\b/i,
    replyText:
      'Here are the live <strong>Cut Sheet Defaults</strong> in chat. Update your default company name and crew chief below.',
    suggestedQuestions: [
      'Open Stakeout Cut Sheet',
      'Open Field Book',
      'Adjust Canvas & Display settings',
    ],
  },
  {
    section: 'notion',
    pattern: /\b(?:notion\s+(?:integration|settings?|token|workspace|sync))\b/i,
    replyText:
      'Here are the live <strong>Notion Integration</strong> controls in chat. Connect or manage your Notion workspace token below.',
    suggestedQuestions: [
      'Open Field Book',
      'Open Project Settings',
      'Show CACP manifests',
    ],
  },
  {
    section: 'a2ui',
    pattern: /\b(?:a2ui\s+settings?|default\s+surface\s+size|auto[- ]open\s+cacp\s+review)\b/i,
    replyText:
      'Here are the live <strong>Agent Surface</strong> settings in chat. Configure auto-open CACP review and the default surface size below.',
    suggestedQuestions: [
      'Show CACP manifests',
      'Review blocked CACP traffic',
      'Open Graphics & WebGPU settings',
    ],
  },
  {
    section: 'display',
    pattern: /\b(?:(?:canvas|display)\s+settings?|linear\s+units?|(?:change|set|switch)\s+units?\b|us\s+survey\s+(?:foot|feet)|international\s+(?:foot|feet)|coordinate\s+precision|decimal\s+places|north\s+arrow(?:\s+style|\s+position)?|point\s+attribute\s+scaling|enable\s+point\s+symbols|show\s+point\s+symbols|(?:dark|light)\s+(?:theme|mode)|holiday\s+theme|reduce\s+motion)\b/i,
    replyText:
      'Here are the live <strong>Canvas &amp; Display</strong> settings in chat. Adjust linear units, precision, point symbols, attribute scaling, north arrow, or theme right here.',
    suggestedQuestions: [
      'Open Graphics & WebGPU settings',
      'Change State Plane coordinate system',
      'Open Point Labeling settings',
    ],
  },
];

interface WorkspaceToolRule {
  tool: A2UIWorkspaceToolId;
  agent: AgentType;
  pattern: RegExp;
  /** Open docked in the Agent Tool Shelf instead of inline in chat. */
  dockMode?: 'toolshelf';
  replyText: string;
  suggestedQuestions: string[];
}

const WORKSPACE_TOOL_RULES: readonly WorkspaceToolRule[] = [
  {
    tool: 'symbol-manager',
    agent: AgentType.CAD_MANAGER,
    pattern: /\b(?:symbol\s+manager|custom\s+symbols?\s+(?:manager|editor|panel)|create\s+(?:a\s+)?custom\s+symbol|export\s+all\s+symbols|survey\s+symbol\s+library)\b/i,
    replyText:
      'Here is the live <strong>Symbol Manager</strong> in chat. Toggle built-in survey symbols, generate custom symbols with AI or DXF, or pop it out / dock it into the tool shelf.',
    suggestedQuestions: [
      'Open CAD Standards spreadsheet editor',
      'Open Linetype Manager',
      'Adjust Canvas & Display settings',
    ],
  },
  {
    tool: 'linetype-manager',
    agent: AgentType.CAD_MANAGER,
    pattern: /\b(?:linetype\s+manager|manage\s+linetypes?|custom\s+linetypes?\s+panel|upload\s+\.lin\s+file)\b/i,
    replyText:
      'Here is the live <strong>Linetype Manager</strong> in chat. Upload <code>.lin</code> files, generate survey linetypes with AI, or push them to Civil 3D.',
    suggestedQuestions: [
      'Open Symbol Manager',
      'Open Hatch Manager',
      'Open CAD Standards spreadsheet editor',
    ],
  },
  {
    tool: 'hatch-manager',
    agent: AgentType.CAD_MANAGER,
    pattern: /\b(?:hatch\s+manager|manage\s+hatches|custom\s+hatch(?:es)?\s+panel|hatch\s+patterns?\s+editor)\b/i,
    replyText:
      'Here is the live <strong>Hatch Manager</strong> in chat. Browse, customize, and preview CAD hatch patterns below.',
    suggestedQuestions: [
      'Open Linetype Manager',
      'Open Symbol Manager',
      'Open CAD Standards spreadsheet editor',
    ],
  },
  {
    tool: 'raster-underlay',
    agent: AgentType.CAD_MANAGER,
    pattern:
      /\b(?:georeferenc\w*|underlay\s+(?:manager|panel|surface)|(?:image|raster|pdf|scan(?:ned)?|plan)\s+(?:underlays?|overlays?|alignment)|align\s+(?:an?\s+|the\s+)?(?:image|pdf|scan(?:ned)?|raster|plan)\s+to\s+(?:project\s+|control\s+)?(?:points?|coordinates?))/i,
    replyText:
      'Here is the live <strong>Image &amp; PDF Underlays</strong> surface. Import a plan PDF or raster scan, click two image anchors, associate each with a project point, and the underlay scales and rotates into place.',
    suggestedQuestions: [
      'Open Hatch Manager',
      'Open CAD Standards spreadsheet editor',
      'Show CACP manifests',
    ],
  },
  {
    tool: 'annotate-manager',
    agent: AgentType.CIVIL_DRAFTER,
    pattern: /\b(?:annotate\s+manager|annotation\s+(?:manager|rules?|categories)\s*(?:panel|editor)?|manage\s+annotations?)\b/i,
    replyText:
      'Here is the live <strong>Annotate Manager</strong> in chat. Configure custom annotation rules, street labels, and annotation categories below.',
    suggestedQuestions: [
      'Open Point Labeling settings',
      'Open Symbol Manager',
      'Open Drafting Style Library',
    ],
  },
  {
    tool: 'stationing-controls',
    agent: AgentType.CENTERLINE_STATIONING,
    pattern: /\b(?:stationing|baseline|centerline)\s+(?:controls?|settings?)\b|\b(?:auto\s+station\s+points?|station\s+point\s+interval|station\s+labels?)\b/i,
    replyText:
      'Here are the live <strong>Stationing Controls</strong>. Auto station points follow the canvas P/L switch; adjust the interval and centerline annotations here.',
    suggestedQuestions: [
      'Open Annotate Manager',
      'Open Stationing & CL tools',
      'Turn off auto station points',
    ],
  },
  {
    tool: 'centerline-list',
    agent: AgentType.CENTERLINE_STATIONING,
    pattern:
      /\b(?:(?:list|show|open|view|display|manage)\s+(?:all\s+|my\s+|the\s+|project\s+)?(?:centerlines?|baselines?|alignments?)(?:\s+(?:list|panel|surface|manager))?|(?:centerline|baseline|alignment)\s+(?:list|manager|panel|surface))\b/i,
    replyText:
      'Here is the live <strong>Centerlines &amp; Baselines</strong> chip list. Click a chip to make that alignment active, or double-click it to open its Stationing tools.',
    suggestedQuestions: [
      'Adjust the start station of the centerline',
      'Open Stationing & CL tools',
      'Show the station points on the active baseline',
    ],
  },
  {
    tool: 'drafting-style-library',
    agent: AgentType.CAD_MANAGER,
    pattern: /\b(?:drafting\s+style\s+library|style\s+library\s+panel|manage\s+drafting\s+styles?)\b/i,
    replyText:
      'Here is the live <strong>Drafting Style Library</strong> in chat. Add or edit drafting style examples for the Civil Drafter agent.',
    suggestedQuestions: [
      'Open CAD Manager workspace',
      'Open Annotate Manager',
      'Open Symbol Manager',
    ],
  },
  {
    tool: 'layer-manager',
    agent: AgentType.CAD_MANAGER,
    pattern: /\b(?:data\s+visibility|layer\s+manager(?:\s+panel)?|layer\s+visibility\s+panel|toggle\s+layer\s+visibility)\b/i,
    replyText:
      'Here is the live <strong>Data Visibility &amp; Layer Manager</strong> in chat. Toggle point lists, CAD layers, WMS overlays, and inclusion boundaries below.',
    suggestedQuestions: [
      'Show all layers in the standards',
      'Open WMS & Offline Maps manager',
      'Open CAD Manager workspace',
    ],
  },
  {
    tool: 'compliance-summary',
    agent: AgentType.STANDARDS_COMPLIANCE,
    pattern: /\b(?:compliance\s+(?:summary|report|audit)\s+panel|standards\s+compliance\s+panel)\b/i,
    replyText:
      'Here is the live <strong>Standards Compliance Audit</strong> surface in chat. Review findings, toggle audit checks, or run a fresh compliance pass.',
    suggestedQuestions: [
      'Run compliance now.',
      'Open CAD Manager workspace',
      'Show all layers in the standards',
    ],
  },
  {
    tool: 'title-search-panel',
    agent: AgentType.TITLE_SEARCH,
    pattern: /\b(?:title\s+search\s+panel|chain\s+of\s+title\s+panel)\b/i,
    replyText:
      'Here is the live <strong>Title Search Workspace</strong> in chat. Inspect deeds, chain of title, and recorded liens below.',
    suggestedQuestions: [
      'Who is the current owner?',
      'Show me the chain of title.',
      'Open Closure Reports',
    ],
  },
  {
    tool: 'wms-manager',
    agent: AgentType.GIS_AGENT,
    pattern: /\b(?:wms\s+(?:manager|panel|services?)|offline\s+map\s+areas?\s+manager)\b/i,
    replyText:
      'Here is the live <strong>WMS &amp; Offline Maps Manager</strong> in chat. Connect a WMS endpoint, toggle imagery layers, or manage offline map caches.',
    suggestedQuestions: [
      'Configure Map Imagery overlay',
      'Open Data Visibility & Layer Manager',
      'Change State Plane coordinate system',
    ],
  },
  {
    tool: 'file-manager',
    agent: AgentType.LSVZ_AGENT,
    pattern: /\b(?:file\s+manager|project\s+files?\s+(?:manager|panel)|session\s+files?\s+manager)\b/i,
    replyText:
      'Here is the live <strong>File Manager</strong> in chat. Inspect uploaded and generated project files or open them in the Text Editor.',
    suggestedQuestions: [
      'Open Field Book',
      'Open Closure Reports',
      'Open CAD Manager workspace',
    ],
  },
  {
    tool: 'road-links',
    agent: AgentType.ROADING_AGENT,
    pattern: /\b(?:road\s+links?|road\s+objects?|linked\s+(?:road\s+)?profiles?|live\s+(?:road\s+)?profile|cross[- ]sections?\s+(?:for|along)\s+(?:the\s+)?road|station\s+sections?)\b/i,
    replyText:
      'Here is the live <strong>Road Links</strong> surface. Inspect linked baselines, existing and design profiles, and cross sections, or refresh a road.',
    suggestedQuestions: [
      'Refresh the road profiles and sections',
      'Show cross sections for Main St',
      'Unlink the road object from its baseline',
    ],
  },
  {
    tool: 'roading-panel',
    agent: AgentType.ROADING_AGENT,
    pattern: /\b(?:roading\s+(?:studio|panel|workspace|designer)|road\s+(?:typical\s+section|corridor)\s+(?:panel|designer|tool))\b/i,
    replyText:
      'Here is the live <strong>Roading Studio</strong> in chat. Synthesize existing roads from points &amp; imagery, design proposed corridors and typical sections, or generate road profiles.',
    suggestedQuestions: [
      'Synthesize existing road from points & imagery',
      'Design a 24ft road corridor with curb and sidewalk',
      'Generate road profile and cross sections',
    ],
  },
  {
    tool: 'fieldbook-panel',
    agent: AgentType.FIELD_BOOK,
    pattern: /\b(?:field\s*book(?:\s+panel|\s+notes|\s+log)?|open\s+field\s*book)\b/i,
    replyText:
      'Here is the live <strong>Survey Field Book</strong> in chat. Review logged actions, edit field notes, or export to Notion.',
    suggestedQuestions: [
      'Open Stakeout Cut Sheet',
      'Open File Manager',
      'Configure Notion integration',
    ],
  },
  {
    tool: 'cutsheet-panel',
    agent: AgentType.GPS_STAKEOUT,
    pattern: /\b(?:cut\s*sheet(?:\s+panel|\s+report|\s+table)?|stakeout\s+cut\s*sheet)\b/i,
    replyText:
      'Here is the live <strong>Stakeout Cut Sheet</strong> in chat. Review cut/fill deltas, edit header info, or export the sheet.',
    suggestedQuestions: [
      'Open Cut Sheet Defaults settings',
      'Open Field Book',
      'Open Closure Reports',
    ],
  },
  {
    tool: 'closure-report',
    agent: AgentType.DEED_READER,
    pattern: /\b(?:closure\s+reports?(?:\s+panel)?|traverse\s+closure\s+report)\b/i,
    replyText:
      'Here is the live <strong>Closure Reports</strong> surface in chat. Inspect boundary and traverse closure precision, misclosure, and area.',
    suggestedQuestions: [
      'Open Legal Description Writer',
      'What is the closure precision of the parcel?',
      'Open Field Book',
    ],
  },
  {
    tool: 'tin-surfaces',
    agent: AgentType.CONTOURING_AGENT,
    pattern:
      /\b(?:(?:tin|terrain)\s+surfaces?|surface\s+(?:manager|studio|display|view)|(?:draw|show|display|render|put)\s+(?:me\s+)?(?:the\s+|my\s+|this\s+)?(?:tin|surface|mesh)(?:\s+(?:as|in)\s+(?:a\s+)?(?:wireframe|shaded|mesh))?|(?:create|build|make)\s+(?:a\s+|the\s+)?(?:tin|surface|mesh)(?:\s+(?:from|using)\s+contours?)?|(?:wireframe|shaded)\s+(?:tin|surface|mesh)|mesh\s+(?:display|view)|import\s+(?:a\s+)?(?:\.?tin|landxml|surface)|export\s+(?:a\s+)?(?:tin|surface|landxml)|contour\s+surface)\b/i,
    dockMode: 'toolshelf',
    replyText:
      'Here is the live <strong>TIN Surfaces</strong> surface in the Agent Tool Shelf. Pick a loaded surface and draw it on the canvas as a <strong>wireframe</strong> or <strong>shaded</strong> elevation model, hide it, or zoom to it. You can also build a surface from the latest contours or import <code>.ait</code> / LandXML.',
    suggestedQuestions: [
      'Draw the surface shaded',
      'Show the surface as a wireframe',
      'Create a TIN from the latest contours',
    ],
  },
  {
    tool: 'steep-slope-report',
    agent: AgentType.STEEP_SLOPE_AGENT,
    pattern: /\b(?:steep\s+slope\s+reports?(?:\s+panel)?|slope\s+analysis\s+report)\b/i,
    replyText:
      'Here is the live <strong>Steep Slope Report</strong> in chat. Review TIN slope-band runs and area breakdowns.',
    suggestedQuestions: [
      'Open Data Visibility & Layer Manager',
      'Open File Manager',
      'Open Field Book',
    ],
  },
  {
    tool: 'legal-writer',
    agent: AgentType.DEED_READER,
    pattern: /\b(?:legal\s+(?:description\s+)?writer|write\s+legal\s+description\s+panel)\b/i,
    replyText:
      'Here is the live <strong>Legal Description Writer</strong> in chat. Edit or regenerate metes-and-bounds descriptions with custom formatting.',
    suggestedQuestions: [
      'Open Closure Reports',
      'Extract all boundary descriptions from this deed.',
      'Open Field Book',
    ],
  },
  {
    tool: 'legend',
    agent: AgentType.CAD_MANAGER,
    pattern: /\b(?:open|show|edit|launch|manage|update)\s+(?:the\s+|my\s+)?(?:drawing\s+|sheet\s+|paperspace\s+)?(?:legend|symbol\s+key|key\s+map)\b/i,
    replyText:
      'Here is the live <strong>Legend</strong> surface. It is the same legend as the paperspace sheet — label, color, hatch, column, and placement edits write back to the drawing.',
    suggestedQuestions: [
      'Open Sheet View',
      'Open Data Visibility & Layer Manager',
      'Open Hatch Manager',
    ],
  },
  {
    tool: 'sheet-view',
    agent: AgentType.CAD_MANAGER,
    pattern: /\b(?:sheet\s+view|paperspace\s+(?:layout|view)|24\s*x\s*36\s+(?:sheet|plot|layout)|plot\s+layout\s+view)\b/i,
    replyText:
      'Here is the live <strong>Sheet View</strong> in chat. Preview the paper-space sheet or open it fullscreen to arrange viewports, scale, and titleblock metadata.',
    suggestedQuestions: [
      'Open CAD Manager workspace',
      'Open Symbol Manager',
      'Open Linetype Manager',
    ],
  },
];

const POINT_ENTRY_RE =
  /\b(?:(?:add|create|enter|place|drop)\s+(?:a\s+|an\s+|the\s+)?(?:new\s+)?(?:survey\s+|project\s+)?point(?![a-z])(?:\s+(?:dialog|manually|by\s+coordinates|with\s+coordinates|entry))?|(?:open|show|launch)\s+(?:the\s+)?(?:add\s+point|point\s+(?:entry|dialog|surface)))\b/i;

// Coordinates, Plus Codes, a dialog/form, or a manual entry request means the
// user wants to type the point. Explicit canvas wording arms the picker.
const POINT_ENTRY_FORM_RE =
  /\b(?:coordinates?|plus\s*code|google\s*plus|dialog|form|entry|manually|manual|by\s+hand|type\s+(?:it|the\s+point|in))\b/i;
const POINT_ENTRY_CANVAS_RE =
  /\b(?:canvas|click(?:ing)?|pick(?:ing)?|point\s+and\s+click|on\s+the\s+map)\b/i;
const POINT_ENTRY_CHOICES = [
  'Place a point on the canvas',
  'Enter a point by coordinates',
  'Enter a point by Google Plus Code',
] as const;

const CAD_SPREADSHEET_EDITOR_RE =
  /\b(?:(?:edit|open|launch|modify|change|update)\s+(?:the\s+|my\s+)?(?:cad\s+)?(?:standards?\s+)?(?:spreadsheet|standards?\s+editor|full\s+editor)|(?:standards?\s+)?spreadsheet\s+editor)\b/i;

const POINT_LIST_RE =
  /\b(?:point\s+(?:list|table|grid|spreadsheet)|(?:all|my|the|project|survey|current|loaded|property|corner|boundary|parcel)\s+points?\b|(?:list|show|view|display|open|pull\s+up|bring\s+up)\s+(?:me\s+)?(?:all\s+|my\s+|the\s+|project\s+|survey\s+|current\s+|loaded\s+)*(?:property\s+)?(?:corner\s+)?(?:boundary\s+)?(?:parcel\s+)?points?\b)/i;

// Parcel records have their own A2UI dialog. They must never be reconstructed
// as a spreadsheet unless the user explicitly asks for a spreadsheet, so the
// fetch/draw/geometry forms of "parcel" stay on the normal agent pipeline.
const PARCEL_DATA_RE =
  /\b(?:(?:open|show|view|display|inspect|review|edit|export|print|download|copy|list)\s+(?:the\s+|my\s+|all\s+|these\s+|those\s+|loaded\s+|current\s+|county\s+)*(?:parcel\s+(?:data|records?|table|list|details?|information|info|report|editor)|parcels?|landowners?|property\s+records?|tax\s+roll)|(?:parcel|parcels|landowner|tax\s+roll)\s+(?:data|records?|table|list|details?|report)\b)/i;
const PARCEL_DATA_NEGATIVE_RE =
  /\b(?:fetch|draw|plot|load|import|upload|add|create|delete|remove|subdivide|split|boundar(?:y|ies)|linework|lines?|outline|map|layer|service|geometry|gis|scout|research|frontage|address)\b/i;
const PARCEL_DATA_SPREADSHEET_RE =
  /\b(?:spreadsheet|sheet|grid|excel|csv|tsv)\b/i;

const POINT_LIST_VIEW_OPTIONS = [
  'Open points in a text file',
  'Open points in a spreadsheet',
] as const;
const POINT_LIST_TEXT_VIEW_RE = /\b(?:text(?:\s+file)?|txt|text\s+editor)\b/i;

// Contour tools are split into independently addressable A2UI chips. Each rule
// is intentionally contour-specific so ordinary drawing/label phrasing keeps
// flowing through the normal agent pipeline.
const CONTOUR_CHIP_INTENT_RULES: ReadonlyArray<{
  chip: A2UIContourChipId;
  pattern: RegExp;
}> = [
  {
    chip: 'contour-generation',
    pattern:
      /\b(?:(?:open|show|pull|bring)\s+(?:up\s+)?(?:the\s+)?(?:latest|last|newest|recent)\s+contour\s+generation(?:\s+chip)?|contour\s+generation\s+chip|born\s+contour\s+generation)\b/i,
  },
  {
    chip: 'contour-generations',
    pattern:
      /\b(?:contour\s+generations?|contour\s+history|generation\s+manager|(?:manage|rename|delete|hide|show|list|open)\s+(?:my\s+|the\s+)?contour\s+generations?)\b/i,
  },
  {
    chip: 'contour-blend',
    pattern:
      /\b(?:(?:esri|gis|state|online)\s+(?:contour\s+)?blend|blend\s+(?:contours?|esri|gis|survey)|auto[- ]?join\s+(?:contours?|esri)|stitch\s+contours?|contour\s+blend|transition\s+curves?)\b/i,
  },
  {
    chip: 'contour-esri',
    pattern:
      /\b(?:(?:esri|arcgis|usgs|pasda|state\s+gis|online)\s+(?:contour\s+)?(?:services?|sources?|contours?|data)|fetch\s+(?:esri|arcgis|usgs|online)\s+contours?|contour\s+services?|contour\s+sources?\s+(?:online|esri|gis)|download\s+(?:esri|arcgis|usgs|online)\s+contours?)\b/i,
  },
  {
    chip: 'contour-ignore-points',
    pattern:
      /\b(?:ignore[sd]?\s+(?:survey\s+|contour\s+)?points?|exclude\s+(?:survey\s+|contour\s+)?points?|ignore\s+list|smart\s+match\s+(?:points?|contours?)|bad\s+survey\s+points?)\b/i,
  },
  {
    chip: 'contour-cleanup',
    pattern:
      /\b(?:(?:contour|surface)\s+cleanup|non[- ]?ground\s+(?:shots?|points?)|invert\s+shots?|ffe\s+shots?|finished[- ]floor\s+shots?|structure\s+shots?|contour\s+elevation\s+filter)\b/i,
  },
  {
    chip: 'contour-labels',
    pattern:
      /\b(?:contour\s+labels?|label\s+(?:the\s+)?contours?|re[- ]?label\s+(?:the\s+)?contours?|clear\s+contour\s+labels?|contour\s+label\s+(?:density|scale|tools?))\b/i,
  },
  {
    chip: 'contour-intervals',
    pattern:
      /\b(?:contour\s+intervals?|(?:minor|major)\s+contour\s+interval|contour\s+presets?|smoothing\s+(?:level\s+)?(?:for\s+)?contours?|contour\s+curve\s+subdivision)\b/i,
  },
  {
    chip: 'contour-scope',
    pattern:
      /\b(?:contour\s+(?:scope|breaklines?|exclusion\s+zones?)|contour\s+(?:inside|outside)\s+(?:the\s+)?(?:inclusion\s+)?boundary|(?:inside|outside)\s+(?:the\s+)?inclusion\s+boundary\s+(?:for\s+)?contours?|inclusion\s+boundary\s+(?:for\s+)?contours?)\b/i,
  },
  {
    chip: 'contour-source',
    pattern:
      /\b(?:contour\s+source|source\s+(?:for|of)\s+contours?|contours?\s+from\s+(?:survey\s+points?|(?:a\s+)?(?:loaded\s+)?tin)|(?:loaded\s+)?tin\s+contours?|contour\s+point\s+filter)\b/i,
  },
  {
    chip: 'contour-actions',
    pattern:
      /\b(?:(?:generate|build|make|run)\s+(?:the\s+)?contours?|contour\s+(?:actions?|generation\s+actions?)|generate\s+contours?\s+now|contour\s+generate)\b/i,
  },
];

function resolveContourChipIntent(query: string): A2UISurfaceIntent | null {
  const rule = CONTOUR_CHIP_INTENT_RULES.find(candidate => candidate.pattern.test(query));
  if (!rule) return null;
  const meta = CONTOUR_CHIP_META[rule.chip];
  return {
    surface: 'contour-chip',
    chip: rule.chip,
    replyText: meta.replyText,
    suggestedQuestions: meta.suggestedQuestions,
  };
}
const GENERIC_SPREADSHEET_RE =
  /\b(?:open|show|start|create|new|blank)\b[\s\S]{0,24}\bspreadsheet\b/i;

/**
 * Map a chat message to a surface intent. Returns null when the message should
 * continue through the normal agent pipeline.
 */
export interface A2UISurfaceIntentOptions {
  /** Names of alignments already loaded/drawn in the project. */
  centerlineNames?: string[];
}

const HELP_SEEKING_RE =
  /\b(?:how\s+(?:do\s+i|to|can\s+i)|what(?:'s| is| does)|explain|walk\s+me\s+through|help\s+me\s+understand|where\s+(?:do\s+i|can\s+i)|is\s+there)\b/i;

// Without a topic hit, only unambiguous help nouns may open the index. A bare
// "how do I …" question stays on the existing settings/tool routes.
const EXPLICIT_HELP_RE = /\b(?:help|guides?|tutorials?|documentation|docs|manual)\b/i;

// Concept questions never match a tool rule, so they can resolve before the
// how-to gate. How-to questions wait until after the concrete tool rules.
const CONCEPT_HELP_RE =
  /\b(?:what(?:'s| is| does)|explain|help\s+me\s+understand|is\s+there|guides?|tutorials?|documentation|docs|manual|help)\b/i;

// Action requests keep their existing routing even when they contain a help
// word. "Set my AOI to 123 Main St" is work, not a request for the guide.
const HELP_ACTION_START_RE =
  /^\s*(?:please\s+)?(?:set|draw|delete|remove|import|open|zoom|create|add|place|move|edit|update|change)\b/i;

function resolveHelpIntent(query: string): A2UISurfaceIntent | null {
  if (HELP_ACTION_START_RE.test(query)) return null;
  if (!HELP_SEEKING_RE.test(query) && !EXPLICIT_HELP_RE.test(query)) return null;

  const topic = findHelpTopicForQuery(query);
  // A how-to question that names a concrete workspace tool wants the tool, not
  // its guide. Explicit "help/guide/docs" wording still opens the guide.
  const namesWorkspaceTool = WORKSPACE_TOOL_RULES.some(rule => rule.pattern.test(query));
  if (topic && !(namesWorkspaceTool && !EXPLICIT_HELP_RE.test(query))) {
    return {
      surface: 'help-topic',
      helpTopicId: topic.id,
      replyText: `Here is the <strong>${topic.title}</strong> guide. ${topic.summary}`,
      suggestedQuestions:
        topic.id === 'aoi-overview'
          ? [
              'How do I set an AOI from an address?',
              'What does holding an AOI affect?',
              'AOI vs inclusion boundary',
            ]
          : ['Open the guide index', 'What does holding an AOI affect?'],
    };
  }

  // No topic and no explicit "guide/help/docs" wording: let the normal agent
  // and workspace-tool routes answer instead of hijacking the turn.
  if (!EXPLICIT_HELP_RE.test(query)) return null;

  return {
    surface: 'help-index',
    helpQuery: query.slice(0, 120),
    replyText:
      'I do not have a focused guide for that yet. Here is the guide index, filtered to your question. Every guide links to the full article on documentation.landsurv.ai.',
    suggestedQuestions: ['How do I set an AOI?', 'Open the guide index', 'Show me the AOI guide'],
  };
}

export function resolveA2UISurfaceIntent(
  query: string,
  options: A2UISurfaceIntentOptions = {},
): A2UISurfaceIntent | null {
  const trimmed = query.trim();
  if (trimmed.length < 6) return null;

  const hasVerb = REQUEST_VERB_RE.test(trimmed);
  const hasActionOrHowToVerb = ACTION_OR_HOWTO_VERB_RE.test(trimmed);

  // 1. Traffic review takes precedence when the message is about blocked/warned
  // traffic rather than schemas.
  if (hasVerb && CACCP_RE.test(trimmed) && TRAFFIC_RE.test(trimmed)) {
    return {
      surface: 'cacp-review',
      replyText:
        'Here is the live <strong>CACP traffic review</strong> in chat. Blocked sends and policy warnings are shown first; open fullscreen for more room, and re-dispatch always runs back through the CACP policy gate.',
      suggestedQuestions: [
        'Which CACP skills does the CAD Manager expose?',
        'Show me the CACP manifests',
        'Why was the last CACP send blocked?',
      ],
    };
  }

  // 2. Manifests require an explicit manifest/skill/schema signal plus either a
  // CACP mention, the word "manifest", or a named CACP-enabled agent.
  const initialAgent = detectAgent(trimmed);
  if (
    hasVerb &&
    MANIFEST_RE.test(trimmed) &&
    (CACCP_RE.test(trimmed) || /\bmanifests?\b/i.test(trimmed) || initialAgent !== undefined)
  ) {
    const subject = initialAgent
      ? `${initialAgent}’s manifest`
      : 'every CACP-enabled agent';
    return {
      surface: 'cacp-manifests',
      initialAgent,
      replyText: `Here is the live <strong>CACP manifest explorer</strong> for ${subject}. Skill inputs, outputs, and action/query semantics come straight from the registry — open fullscreen to browse comfortably.`,
      suggestedQuestions: [
        'Show blocked CACP traffic',
        'Which agent owns request_next_point_number?',
        'List all CACP-enabled agents',
      ],
    };
  }

  // 3. GPS Rover surface — live fix, stakeout, collect, and benchmark.
  // Project location is owned by the LSAI Agent's cluster toolset instead.
  const GPS_ROVER_RE =
    /\b(?:gps\s+(?:rover|panel|surface|status|dashboard|tools?)|rover\s+(?:panel|surface|status|dashboard)|open\s+(?:the\s+)?gps(?:\s+rover)?)\b/i;

  if (GPS_ROVER_RE.test(trimmed) && (hasActionOrHowToVerb || hasVerb)) {
    const mode = /\bstake\s?out\b/i.test(trimmed)
      ? 'stakeout'
      : /\bcollect|topo(?:graphic)?\s+shot\b/i.test(trimmed)
        ? 'collect'
        : /\bbenchmark|calibration|check\s+(?:a\s+)?(?:known\s+)?point\b/i.test(trimmed)
          ? 'benchmark'
          : 'overview';
    return {
      surface: 'gps-rover',
      mode,
      replyText:
        'Here is the live <strong>GPS Rover</strong> surface. It shows the current fix, stakeout guidance, point collection, and benchmark checks — everything is also exposed over CACP.',
      suggestedQuestions: [
        'Open GPS Rover stakeout',
        'Collect a point at the current fix',
        'Show the CACP manifests for GPS Rover',
      ],
    };
  }

  // 3. Opening the Point Editor is a UI navigation command, not a point query.
  // Resolve it before any model turn so asking any agent for the editor never
  // polls the point database first.
  if (
    /\b(?:(?:open(?:ing)?|show|launch|view)(?:\s+up)?|bring\s+up|pull\s+up|(?:go|take\s+me)\s+to)\s+(?:me\s+)?(?:the\s+|a\s+|an\s+|my\s+)?point\s+editor\b/i.test(
      trimmed
    )
  ) {
    return {
      surface: 'point-editor',
      replyText:
        'Opening the live <strong>Point Editor</strong>. Add, edit, sort, and save points directly in the workspace.',
      suggestedQuestions: [
        'Add a point by coordinates',
        'Open the point list',
        'Open Point Tools',
      ],
    };
  }

  // Credential entry gets a dedicated inline surface. The input saves through
  // the App handlers, so raw keys never become chat messages.
  if (isKeyEntryRequest(trimmed)) {
    return {
      surface: 'key-entry',
      focus: detectKeyEntrySource(trimmed),
      replyText:
        'Here is the secure <strong>key panel</strong>. Enter your key directly in the card below — it is saved in this browser and never added to the conversation.',
      suggestedQuestions: [
        'Enter my LandSurv Enabling Key',
        'Add my OpenAI API key',
        'Where are my keys stored?',
      ],
    };
  }

  if (CONCEPT_HELP_RE.test(trimmed)) {
    const conceptHelpIntent = resolveHelpIntent(trimmed);
    if (conceptHelpIntent) return conceptHelpIntent;
  }

  if (!hasActionOrHowToVerb) return null;

  // Direct appearance requests deep-link into the exact Point Studio control
  // and carry any explicit color/size/shape values with them.
  const pointStyleIntent = resolvePointStyleIntent(trimmed);
  if (pointStyleIntent) {
    return {
      surface: 'workspace-tool',
      tool: 'point-studio',
      agent: AgentType.CIVIL_DRAFTER,
      pointStudio: pointStyleIntent.spec,
      replyText: pointStyleIntent.replyText,
      suggestedQuestions: pointStyleIntent.suggestedQuestions,
    };
  }

  // 3. Point Studio: named point styles, assignments, and efficiency tuning.
  if (
    /\b(?:(?:open|show|launch|view|adjust|edit|tune|configure)\s+(?:the\s+)?point\s+studio|point\s+studios?|point\s+styles?(?:\s+settings?)?|point\s+appearance|adjust\s+(?:how\s+)?points?\s+look|efficiency\s+(?:mode\s+)?settings?|tune\s+efficiency\s+mode)\b/i.test(
      trimmed
    )
  ) {
    return {
      surface: 'workspace-tool',
      tool: 'point-studio',
      agent: AgentType.CIVIL_DRAFTER,
      replyText:
        'Here is the Civil Drafter <strong>Point Studio</strong>. Create or edit named point styles, assign them to lists, codes, layers, or points, and tune how Point Efficiency Mode looks and acts.',
      suggestedQuestions: [
        'Make points cyan and smaller',
        'Tune efficiency mode for large point files',
        'Style points by description code',
      ],
    };
  }

  // 3. Point Tools hub: one surface that presents every point workflow as an
  // independently actionable card. Individual point tools keep their own
  // surfaces; this is the manager card.
  if (
    /\b(?:(?:open|show|launch|view|manage)\s+(?:the\s+)?point\s+(?:tools?|workspace|manager)|point\s+tools?\s+(?:dock|surface|panel)|point\s+workspace)\b/i.test(
      trimmed
    )
  ) {
    return {
      surface: 'workspace-tool',
      tool: 'point-tools',
      agent: AgentType.POINT_EDITOR,
      replyText:
        'Here is the live <strong>Point Tools</strong> surface. Capture or import points, add a point, open the list, adjust point labeling, or jump into the full workspace from one place.',
      suggestedQuestions: [
        'Import points',
        'Add a point by coordinates',
        'Open the point list',
        'Open Point Tools',
      ],
    };
  }

  // 3. Contour tools are chips: one unique surface per tool part. This sits
  // before the generic workspace tools so a request for contour cleanup never
  // opens a different panel with the same word in its name.
  const contourChipIntent = resolveContourChipIntent(trimmed);
  if (contourChipIntent) return contourChipIntent;

  // 3-parcel. Parcel records open in the dedicated review/edit/export dialog.
  // No spreadsheet is built, so even a large county fetch renders instantly.
  if (
    PARCEL_DATA_RE.test(trimmed) &&
    !PARCEL_DATA_NEGATIVE_RE.test(trimmed) &&
    !PARCEL_DATA_SPREADSHEET_RE.test(trimmed)
  ) {
    const mode: 'view' | 'edit' = /\b(?:edit|update|correct|change|fix|revise)\b/i.test(trimmed)
      ? 'edit'
      : 'view';
    return {
      surface: 'parcel-data',
      mode,
      replyText:
        mode === 'edit'
          ? 'Here is the live <strong>parcel data</strong> dialog with the record editor ready. Correct ownership, legal/situs, values, taxes, or sale history in place, then save and export CSV, GeoJSON, or JSON.'
          : 'Here is the live <strong>parcel data</strong> dialog. Search and select a record, review every field and source attribute, edit it in place, and export CSV, GeoJSON, or JSON. No spreadsheet is created.',
      suggestedQuestions: [
        'Edit this parcel',
        'Export parcels as CSV',
        'Export parcels as GeoJSON',
        'Open County Parcels GIS',
      ],
    };
  }

  // 3a. Point database views ask which format to open first. Explicit text or
  // sheet/grid/table wording skips the choice and opens the requested view.
  if (
    POINT_LIST_RE.test(trimmed) &&
    !/\b(?:settings?|label(?:ing|s)?|numbering|symbols?|entry|upload|manager)\b/i.test(trimmed)
  ) {
    const view = /\b(?:spreadsheet|sheet|grid|table)\b/i.test(trimmed)
      ? 'spreadsheet'
      : POINT_LIST_TEXT_VIEW_RE.test(trimmed)
        ? 'text'
        : 'choice';
    return {
      surface: 'point-list',
      view,
      replyText:
        view === 'choice'
          ? 'How would you like to view the points? Choose a text file or a spreadsheet.'
          : view === 'spreadsheet'
            ? 'Here is the live <strong>point list</strong> in the A2UI spreadsheet. Search the grid, copy it as TSV, or download CSV; switch back to Text any time.'
            : 'Here is the live <strong>point list</strong> in the A2UI text editor. Switch to <strong>Sheet</strong> for a searchable grid with CSV/TSV export.',
      suggestedQuestions:
        view === 'choice'
          ? [...POINT_LIST_VIEW_OPTIONS]
          : view === 'spreadsheet'
            ? ['Open the point list as text', 'Open Point Tools', 'Show only working points']
            : ['Open point list as spreadsheet', 'Open Point Tools', 'Show only working points'],
    };
  }

  // 3b. Generic blank spreadsheet for tables and quick calculations. Named CAD
  // standards spreadsheets stay on their richer editor below.
  if (
    GENERIC_SPREADSHEET_RE.test(trimmed) &&
    !/\b(?:cad|standards?)\b/i.test(trimmed) &&
    // An explicit parcel-spreadsheet request stays with the agent, which can
    // build one only because the user asked; the default parcel route never does.
    !PARCEL_DATA_RE.test(trimmed)
  ) {
    return {
      surface: 'spreadsheet',
      replyText:
        'Here is a lightweight <strong>A2UI spreadsheet</strong>. Edit the scratch grid, search it, or copy/download the data. It is also available to agents through the <code>open_spreadsheet</code> CACP action.',
      suggestedQuestions: [
        'Open point list as spreadsheet',
        'Show CACP manifests',
        'Open the Text Editor',
      ],
    };
  }

  // 3c. First-class A2UI Text Editor. Show document text, deed transcripts,
  // OCR output, notes, and markdown in the same surface every agent uses.
  const TEXT_EDITOR_SUBJECT_RE =
    /(?:\b(?:text\s+editor|document\s+text|deed\s+text|cursive|transcript|transcription|ocr(?:\s+text)?|markdown|text\s+of|contents?\s+of|file\s+(?:text|content))\b|\.md\b)/i;
  const READ_DOCUMENT_RE =
    /\b(?:read|transcribe|extract|show|view|display|open)\b[\s\S]{0,40}\b(?:deed|document|description|note|transcript)\b(?!\s+(?:writer|manager|panel))/i;
  const NEW_TEXT_RE =
    /\b(?:new\s+(?:(?:markdown|md|txt|text)\s+)?(?:text|note|document)|create\s+(?:a\s+)?(?:new\s+)?(?:(?:markdown|md|txt|text)\s+)?(?:text|note|document))\b/i;
  if (TEXT_EDITOR_SUBJECT_RE.test(trimmed) || READ_DOCUMENT_RE.test(trimmed) || NEW_TEXT_RE.test(trimmed)) {
    const mode = NEW_TEXT_RE.test(trimmed) ? 'new' : 'edit';
    const fileHint = /\b(?:deed|legal\s+description|cursive|parcel|title)\b/i.test(trimmed)
      ? 'deed'
      : undefined;
    return {
      surface: 'text-editor',
      mode,
      fileHint,
      replyText:
        mode === 'new'
          ? 'Here is the live <strong>A2UI Text Editor</strong>. Start a plain <code>.txt</code> or Markdown <code>.md</code> note; it stays in the project file list and is available to every agent.'
          : fileHint === 'deed'
            ? 'Here is the live <strong>A2UI Text Editor</strong> with the deed text. Review or correct the transcript, then save it back to the project file list.'
            : 'Here is the live <strong>A2UI Text Editor</strong>. Open a project text file, edit it, or start a new <code>.txt</code> / <code>.md</code> note without leaving the conversation.',
      suggestedQuestions: [
        'Show the deed text',
        'Create a new Markdown note',
        'Open the full Text Editor',
      ],
    };
  }

  // 4. CAD Standards Spreadsheet Editor direct intent
  if (CAD_SPREADSHEET_EDITOR_RE.test(trimmed)) {
    return {
      surface: 'cad-standards-editor',
      replyText:
        'Here is the editable <strong>CAD Standards Sheet</strong> right in chat, and I have also opened the full <strong>Standards Spreadsheet Editor</strong> so you can edit codes, layers, linetypes, symbols, Team Codes, and Field-to-Finish settings.',
      suggestedQuestions: [
        'Show all layers in the standards',
        'Open Symbol Manager',
        'Open Linetype Manager',
      ],
    };
  }

  // 4. First-class A2UI point-entry dialog. A bare "add a point" is ambiguous,
  // so offer the entry methods as Quick Thought choices. Explicit coordinate,
  // Plus Code, dialog, or canvas wording takes the matching path immediately.
  if (POINT_ENTRY_RE.test(trimmed)) {
    const pointNumberMatch = trimmed.match(/\bpoint\s*#?\s*(\d+)\b/i);
    const wantsForm = POINT_ENTRY_FORM_RE.test(trimmed);
    const wantsCanvas = !wantsForm && POINT_ENTRY_CANVAS_RE.test(trimmed);
    if (!wantsForm && !wantsCanvas) {
      return {
        surface: 'point-entry',
        pointNumber: pointNumberMatch?.[1],
        placement: 'quick-thought',
        questionOptions: [...POINT_ENTRY_CHOICES],
        replyText:
          'How would you like to add the point? Pick it on the canvas, type coordinates, or use a full Google Plus Code. PointAgent CACP assigns the number.',
        suggestedQuestions: [...POINT_ENTRY_CHOICES],
      };
    }
    return {
      surface: 'point-entry',
      pointNumber: pointNumberMatch?.[1],
      placement: wantsForm ? 'form' : 'canvas',
      replyText: wantsForm
        ? 'Here is the live <strong>point-entry</strong> surface. Enter coordinates, a full Google Plus Code, elevation, and a description — PointAgent CACP keeps the number unique.'
        : 'Click on the canvas to place the point. I’ve armed the add-point tool with the next CACP number; press Esc when finished.',
      suggestedQuestions: wantsForm
        ? [
            'Place a point on the canvas',
            'Enter a point by Google Plus Code',
            'Use the next CACP point number',
            'Open Point Editor',
          ]
        : [
            'Enter a point by coordinates',
            'Enter a point by Google Plus Code',
            'Open the Add Point dialog',
          ],
    };
  }

  // 5. Granular section-scoped Settings surfaces
  for (const rule of SETTINGS_SECTION_RULES) {
    if (rule.pattern.test(trimmed)) {
      return {
        surface: 'settings',
        section: rule.section,
        replyText: rule.replyText,
        suggestedQuestions: rule.suggestedQuestions,
      };
    }
  }

  // 5. Ambiguous alignment edits. When several centerlines exist and the request
  // names none of them, collect the choice with an A2UI dropdown before the
  // turn reaches the model.
  const centerlineNames = (options.centerlineNames ?? [])
    .map(name => name.trim())
    .filter(Boolean);
  const asksForStartStation =
    /\b(?:start(?:ing)?|begin(?:ning)?|initial)\s+station\b/i.test(trimmed);
  const namesAnAlignment =
    /\b(?:centerlines?|baselines?|alignments?|cl)\b/i.test(trimmed);
  if (
    centerlineNames.length > 1 &&
    asksForStartStation &&
    (namesAnAlignment || ACTION_OR_HOWTO_VERB_RE.test(trimmed)) &&
    !centerlineNames.some(name => trimmed.toLowerCase().includes(name.toLowerCase()))
  ) {
    return {
      surface: 'centerline-picker',
      centerlineNames,
      replyText:
        'Which alignment should I adjust? Choose a centerline or baseline below, then I will continue with its start station.',
      suggestedQuestions: centerlineNames.slice(0, 3),
    };
  }

  // Help resolves after the concrete tool rules so "how do I add a point?"
  // still opens the Add Point surface instead of a guide about it.
  const helpIntent = resolveHelpIntent(trimmed);
  if (helpIntent) return helpIntent;

  // 6. Workspace Tools & Managers
  for (const rule of WORKSPACE_TOOL_RULES) {
    if (rule.pattern.test(trimmed)) {
      return {
        surface: 'workspace-tool',
        tool: rule.tool,
        agent: rule.agent,
        ...(rule.dockMode ? { dockMode: rule.dockMode } : {}),
        replyText: rule.replyText,
        suggestedQuestions: rule.suggestedQuestions,
      };
    }
  }

  // 6. Fluid Conversational Hatch Requests -> A2UI Hatch Studio
  const isHatchActionRequest =
    /\b(?:hatch|bhatch|cross[- ]?hatch)\b/i.test(trimmed) ||
    /\b(?:fill|shade)\b.*\b(?:with\s+hatch|pattern|polygon|area|building|concrete|asphalt|gravel|wetland|pond|parcel|lot|driveway|sidewalk)\b/i.test(trimmed);

  if (isHatchActionRequest && !/\b(?:standard|spreadsheet|sheet|table)\b/i.test(trimmed)) {
    const rec = resolveHatchForFeatureOrCode(trimmed);
    const scaleMatch = trimmed.match(/\bscale\s*(?:of\s*|to\s*|=\s*)?(\d+(?:\.\d+)?)/i);
    const angleMatch = trimmed.match(/\b(?:angle|rotate|rotated)\s*(?:of\s*|to\s*|=\s*)?(-?\d+(?:\.\d+)?)/i);
    const scale = scaleMatch ? Math.max(0.05, parseFloat(scaleMatch[1])) : rec.recommendedScale;
    const angleDeg = angleMatch ? parseFloat(angleMatch[1]) : rec.recommendedAngle;
    const target: 'area' | 'objects' | 'circles' = /\bcircles?\b/i.test(trimmed)
      ? 'circles'
      : /\b(?:select|objects?|polyline)\b/i.test(trimmed)
        ? 'objects'
        : 'area';
    const mode: 'pick-area' | 'select-object' =
      target === 'area' ? 'pick-area' : 'select-object';

    return {
      surface: 'hatch-studio',
      hatchStudio: {
        title: `Hatch Studio — ${rec.hatch.name}`,
        description: `${rec.hatch.description} (Layer: ${rec.recommendedLayer})`,
        patternName: rec.hatch.name,
        scale,
        angleDeg,
        opacity: 0.45,
        color: rec.hatch.previewColor || '#22d3ee',
        layer: rec.recommendedLayer,
        mode,
        target,
        targetFeature: trimmed,
      },
      replyText:
        `I matched your request to the <strong>${rec.hatch.name}</strong> pattern (${rec.hatch.description}) on layer <code>${rec.recommendedLayer}</code>. ` +
        `Adjust scale, angle, or pattern below, then click <strong>Click in Area on Canvas (H)</strong> or <strong>Select Closed Object</strong> to place it.`,
      suggestedQuestions: [
        'Open Hatch Manager',
        'Show all hatch patterns in the standard',
        'Open CAD Standards spreadsheet editor',
      ],
    };
  }

  return null;
}

