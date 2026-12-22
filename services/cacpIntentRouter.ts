/**
 * CACP Intent Router
 *
 * Classifies a natural-language request against the AgentRegistry's manifests and
 * decides which agent should handle it — the core of "consider intent before
 * acting / ask around before doing the wrong thing."
 *
 * Design:
 *  - Deterministic, offline, fast: keyword + phrase scoring with weighted matches,
 *    no model call. (A model can refine later; the bus needs a fast local answer.)
 *  - Read-only over the registry: scores are computed from each CACP-enabled
 *    agent's skills + displayName + a curated capability-phrase table below.
 *  - Pure functions, unit-testable; consumed by the message-dispatch layer and by
 *    the chat agents (Point Agent, etc.) to detect "this isn't my job".
 *
 * This mirrors the same intent table used for the C3D connector's CACP routing so
 * both ends agree on who owns what.
 */

import { AgentType } from '../types.ts';
import { agentRegistry, type AgentManifest } from './AgentRegistry.ts';
import { isExperimentalAgentEnabled } from '../utils/experimentalAgents.ts';

export interface IntentMatch {
  agent: AgentType;
  displayName: string;
  /** Weighted score; higher = stronger match. 0 = no match. */
  score: number;
  /** The specific keywords/phrases that matched (for explainability/logging). */
  matchedOn: string[];
}

export interface IntentRoute {
  /** Best-matching agent, or null when nothing scores above the threshold. */
  primary: IntentMatch | null;
  /** Runner-up matches (score > 0, sorted desc) — candidates for "ask around". */
  alternates: IntentMatch[];
  /** True when the active agent is NOT the primary match (a handoff is suggested). */
  isMismatched: boolean;
  /** Human-readable routing explanation, e.g. for the fieldbook / CACP log. */
  explanation: string;
}

/**
 * Capability phrases per agent — the "what I'm good at" signal that pure skill-id
 * matching can't express. Weighted 2-3x over raw skill-id hits because they capture
 * domain intent (e.g. "road", "alignment", "pipe") rather than command names.
 *
 * Only CACP-enabled agents matter; the table is keyed by AgentType so it stays in
 * sync with the registry. Keep entries lowercase; matching is case-insensitive.
 */
const AGENT_CAPABILITY_PHRASES: Partial<Record<AgentType, string[]>> = {
  [AgentType.COGO_AGENT]: [
    'divide line', 'divide a line', 'divide lines', 'divide arc', 'divide an arc',
    'divide selected line', 'divide selected arc', 'divide into points',
    'divide into segments', 'subdivide line', 'segment a line', 'points along a line',
  ],
  [AgentType.ROADING_AGENT]: [
    'road', 'roads', 'roadway', 'roading', 'street', 'alignment', 'centerline profile',
    'curb', 'gutter', 'sidewalk', 'pavement', 'draw a road', 'draw the road', 'draw road',
    'design a road', 'design road', 'road design', 'road corridor', 'corridor',
    'typical section', 'cul-de-sac', 'cul de sac', 'crown slope', 'lane width',
    'edge of pavement', 'right of way', 'right-of-way', 'driveway apron',
    'synthesize road', 'existing road', 'proposed road', 'highway',
  ],
  [AgentType.REDLINE_AGENT]: [
    'redline', 'redlines', 'marked-up plan', 'marked up plan', 'markup', 'markups',
    'reviewer comments', 'reviewer markup', 'review comments', 'address the markups',
    'process the redline', 'redline package', 'reviewer cloud', 'revision cloud',
    'annotated plan', 'annotated pdf', 'drafting comments', 'backcheck comments',
  ],
  [AgentType.CIVIL_DRAFTER]: [
    'pipe', 'sewer', 'storm', 'drain', 'culvert', 'utility trench',
    'grading', 'subdivision', 'plan and profile', 'plan set', 'cross section',
    'easement plat', 'civil plan', 'construction plan',
    'linework', 'polyline', 'new linework', 'stream', 'streams', 'stream bed', 'stream beds',
    'stream-bed', 'stream-beds', 'creek', 'creeks', 'watercourse', 'watercourses', 'drainageway',
    'breakline', 'breaklines', 'top of bank', 'toe of slope',
    'ditch', 'swale', 'tree line', 'fence line', 'connect the shots', 'connect the points',
    'point studio', 'point style', 'point styles', 'point appearance', 'point symbols',
    'point labels', 'annotation style', 'drafting style', 'symbol style', 'label style',
  ],
  [AgentType.CENTERLINE_STATIONING]: [
    'station', 'stationing', 'baseline', 'centerline', 'offset point', 'chainage',
    'stake out station', 'stakeout station', 'station offset', 'station and offset',
    'pc ', 'pt ', 'spiral', 'curve table', 'along the centerline',
  ],
  [AgentType.POINT_EDITOR]: [
    'cogo point', 'cogo points', 'survey point', 'survey points', 'point number', 'point numbers',
    'renumber', 'delete point', 'delete points', 'remove point', 'remove points',
    'move point', 'move points', 'edit point', 'edit points', 'elevation of point',
    'list points', 'list the points', 'count points', 'count the points', 'how many points',
    'add point', 'add points', 'place point', 'place points',
    'coordinate', 'coordinates', 'northing', 'easting', 'topo shot',
    'control point', 'benchmark',
  ],
  [AgentType.DEED_READER]: [
    'deed', 'metes and bounds', 'boundary', 'parcel', 'parcels', 'legal description', 'closure',
    'bearing and distance', 'grantor', 'grantee', 'plot the deed', 'deed call',
    'tract', 'subdivide', 'lot split', 'gis tax map', 'gis tax maps', 'tax map', 'tax maps',
    'tax parcel', 'tax parcels', 'county parcel', 'county parcels', 'parcel map', 'parcel lines',
    'tax lines', 'cadastral',
  ],
  [AgentType.CONTOURING_AGENT]: [
    'contour', 'contours', 'elevation surface', 'terrain', 'tin', 'topo surface',
    'grade the surface', 'existing ground',
  ],
  [AgentType.GIS_AGENT]: [
    'gis', 'shapefile', 'geojson', 'arcgis', 'feature layer', 'county gis',
    'nfhl', 'usgs', 'census', 'orthoimagery', 'plss', 'gcdb', 'cadnsdi',
    'section lines', 'township and range', 'quarter section', 'wfs', 'wmts', 'geotiff', 'kml', 'kmz',
  ],
  [AgentType.GPS_STAKEOUT]: [
    'gps', 'gnss', 'stake out', 'stakeout', 'rtk', 'receiver', 'navigate to point',
    'gps rover', 'rover', 'collect a point', 'collect point', 'rover fix',
  ],
  [AgentType.LSVZ_AGENT]: [
    'project location', 'project footprint', 'project extent', 'where is the project',
    'where does the project', 'where is my project', 'where are my points', 'point cluster',
    'point clusters', 'multiple sites', 'what county', 'what state', 'what municipality',
    'what township', 'which county', 'which state', 'what jurisdiction', 'jurisdiction of',
    'drawing extent', 'point extent', 'linework extent',
  ],
  [AgentType.ZONING_AGENT]: [
    'zoning', 'setback', 'zoning district', 'land use', 'permitted use', 'ordinance',
    'height limit', 'lot coverage',
  ],
  [AgentType.STEEP_SLOPE_AGENT]: [
    'steep slope', 'slope analysis', 'percent slope', 'slope map', '15%', '25%',
    'disturbance', 'slope area',
  ],
  [AgentType.CIVIL_PLAN_EXPERT]: [
    'plan review', 'read the plan', 'what does the plan say', 'plan sheet', 'plan sheets',
    'detail sheet', 'typical section', 'notes on the plan', 'general notes', 'sheet notes',
    'coordinate table', 'work point', 'work points', 'point schedule', 'curve table', 'line table',
    'sanitary manhole', 'storm drain network', 'invert elevation', 'rim elevation',
    'from the plan', 'on the plan', 'on the sheet', 'from the sheet',
  ],
  [AgentType.STANDARDS_COMPLIANCE]: [
    'compliance', 'standards check', 'drafting standard', 'layer standard', 'linetype standard',
    'title block', 'audit the drawing', 'usace', 'aec standard',
  ],
  [AgentType.CAD_MANAGER]: [
    'cad standard', 'description key', 'field to finish', 'layer mapping', 'code set',
    'figure prefix',
  ],
  [AgentType.VOICE_AGENT]: [
    'voice', 'speak', 'microphone', 'hands free', 'talk to',
  ],
  [AgentType.AR_AGENT]: [
    'smart glass', 'augmented reality', 'heads up display', 'glasses', 'field view',
  ],
  [AgentType.DXF_ANALYZER]: [
    'dxf', 'import dxf', 'read dxf', 'analyze dxf',
  ],
  [AgentType.DRONE_AGENT]: [
    'drone', 'uas', 'photogrammetry', 'orthomosaic', 'point cloud', 'lidar',
  ],
  [AgentType.TITLE_SEARCH]: [
    'title', 'title search', 'chain of title', 'deed book', 'county records',
  ],
  [AgentType.DIRT_VOLUME_AGENT]: [
    'earth volume', 'dirt volume', 'earthwork', 'cut and fill', 'cut/fill', 'cut fill', 'volume calculation',
    'cubic yards', 'excavation', 'grading quantities', 'stockpile', 'mass haul', 'haul balance',
    'borrow', 'site balance', 'end area', 'section area', 'tin comparison', 'volume report',
  ],
  [AgentType.STORMWATER_AGENT]: [
    'stormwater', 'storm water', 'runoff', 'peak runoff', 'peak flow', 'rational method',
    'time of concentration', 'drainage area', 'design storm', 'cfs', 'detention', 'conveyance',
  ],
  [AgentType.FLOOD_AGENT]: [
    'flood', 'fema', 'floodplain', 'base flood elevation', 'flood insurance', 'flood zone',
  ],
  [AgentType.SOILS_AGENT]: [
    'soil', 'soils', 'soil survey', 'nrcs', 'hydrologic', 'permeability',
  ],
  [AgentType.GNSS_AGENT]: [
    'rinex', 'static observation', 'opus', 'post process', 'baseline processing', 'gnss',
  ],
  [AgentType.PROFILE_AGENT]: [
    'profile', 'vertical curve', 'profile view', 'elevation profile', 'cut sheet',
  ],
  [AgentType.STRUCTURES_AGENT]: [
    'structure', 'building footprint', 'building', 'foundation', 'roof',
  ],
};

/** Minimum score for a confident primary match. */
const PRIMARY_THRESHOLD = 3;
/** Multiplier applied to capability-phrase hits (domain intent) vs skill-id hits. */
const CAPABILITY_WEIGHT = 3;

/** Skill-id tokens that appear in almost every request and carry no domain signal. */
const SKILL_GENERIC_TOKENS = new Set([
  'create', 'creates', 'make', 'draw', 'draws', 'drawing', 'get', 'set', 'list',
  'add', 'adds', 'remove', 'apply', 'update', 'delete', 'find', 'query', 'import',
  'export', 'load', 'save', 'compute', 'generate', 'build', 'place', 'insert',
  'show', 'read', 'parse', 'convert', 'check', 'analyze', 'sync', 'label',
  'line', 'lines', 'layer', 'layers', 'block', 'text',
  'annotation', 'symbol', 'polyline', 'boundary', 'parcel',
  // NOTE: 'point'/'points' intentionally NOT here — point-management intent is the
  // Point Editor's core domain, and its capability phrases rely on those matches.
]);

/** Normalize text for matching: lowercase, collapse whitespace. */
function norm(text: string): string {
  return ` ${text.toLowerCase().replace(/\s+/g, ' ').trim()} `;
}

const PHRASE_REGEX_CACHE = new Map<string, RegExp>();

/** Whole-phrase regex with word boundaries on alphanumeric edges. */
function getPhraseRegex(phrase: string): RegExp {
  const key = phrase.toLowerCase().trim();
  let re = PHRASE_REGEX_CACHE.get(key);
  if (!re) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const prefix = /^[a-z0-9]/i.test(key) ? '\\b' : '';
    const suffix = /[a-z0-9]$/i.test(key) ? '\\b' : '';
    re = new RegExp(`${prefix}${escaped}${suffix}`, 'gi');
    PHRASE_REGEX_CACHE.set(key, re);
  }
  return re;
}

/** Count non-overlapping whole-word/phrase occurrences of `needle` in `hay`. */
function countOccurrences(hay: string, needle: string): number {
  const trimmed = needle.trim();
  if (!trimmed) return 0;
  const re = getPhraseRegex(trimmed);
  re.lastIndex = 0;
  let count = 0;
  while (re.exec(hay) !== null) {
    count++;
  }
  return count;
}

/** Score one agent's manifest against the request text. */
function scoreAgent(request: string, manifest: AgentManifest): IntentMatch {
  const hay = norm(request);
  const matchedOn: string[] = [];
  let score = 0;

  // 1. Capability phrases (domain intent) — highest weight. Whole-word/phrase
  //    matching prevents substring double-counting (e.g. "point" inside "points"
  //    or "stake" inside "stakeout").
  const phrases = AGENT_CAPABILITY_PHRASES[manifest.agent] ?? [];
  for (const phrase of phrases) {
    const hits = countOccurrences(hay, phrase);
    if (hits > 0) {
      score += hits * CAPABILITY_WEIGHT;
      matchedOn.push(phrase);
    }
  }

  // 2. Skill ids + displayName tokens — direct command/identity matches.
  const displayTokens = norm(manifest.displayName).trim().split(' ').filter(t => t.length > 2);
  for (const token of displayTokens) {
    if (countOccurrences(hay, token) > 0) { score += 1; matchedOn.push(token); }
  }
  for (const skill of manifest.skills) {
    // skill id like "cl_create_from_points" → match on meaningful tokens.
    // Skip generic verbs (create/make/draw/get/set/list/add/remove/apply/etc.) —
    // they match every request and swamp the domain signal.
    for (const token of skill.id.split('_').filter(t => t.length > 3)) {
      if (SKILL_GENERIC_TOKENS.has(token)) continue;
      if (countOccurrences(hay, token) > 0) { score += 1; matchedOn.push(skill.id); break; }
    }
  }

  return { agent: manifest.agent, displayName: manifest.displayName, score, matchedOn };
}

/**
 * Deed / legal-description geometry belongs to the Boundary Agent. This takes
 * priority over the generic drafting routes so a deed parse or plot is never
 * handed to the Civil Drafter.
 */
const DEED_REQUEST_RE =
  /\b(?:deeds?|metes[\s-]+and[\s-]+bounds|legal\s+descriptions?|deed\s+calls?|bearing[\s-]+and[\s-]+distance|plot\s+the\s+deed|tracts?)\b/i;

const PARCEL_REQUEST_RE =
  /\b(?:parcels|gis\s+tax\s+maps?|tax\s+maps?|tax\s+parcels?|county\s+parcels?|parcel\s+(?:lines?|maps?|boundaries?|layer)|tax\s+lines?|cadastral)\b/i;

export function isDeedBoundaryRequest(request: string): boolean {
  return DEED_REQUEST_RE.test(request || '');
}

export function isParcelBoundaryRequest(request: string): boolean {
  return PARCEL_REQUEST_RE.test(request || '');
}

/**
 * Route a natural-language request to the best agent. When `currentAgent` is
 * provided, the result reports whether that agent is actually the right one
 * (isMismatched) so the caller can hand off or ask around before acting.
 */
export function routeIntent(request: string, currentAgent?: AgentType): IntentRoute {
  // Dividing a line/arc is a COGO operation, not a point-management task. The
  // generic "point" keywords would otherwise outscore COGO in the normal table.
  if (/\bdivide\b[\s\S]*\b(?:line|lines|arc|arcs|polyline|polylines)\b/i.test(request)) {
    return {
      primary: {
        agent: AgentType.COGO_AGENT,
        displayName: 'COGO',
        score: 99,
        matchedOn: ['divide line/arc'],
      },
      alternates: [],
      isMismatched: currentAgent !== undefined && currentAgent !== AgentType.COGO_AGENT,
      explanation: 'Divide line/arc request routed to COGO.',
    };
  }

  // Deed work is the Boundary Agent's. Check before the linework authoring
  // route so "extract the tract calls / draw the deed" cannot become a Civil
  // Drafter request just because it mentions lines or a boundary.
  if (isDeedBoundaryRequest(request)) {
    return {
      primary: {
        agent: AgentType.DEED_READER,
        displayName: 'Boundary Agent',
        score: 99,
        matchedOn: ['deed / legal description'],
      },
      alternates: [],
      isMismatched: currentAgent !== undefined && currentAgent !== AgentType.DEED_READER,
      explanation: 'Deed / legal-description request routed to Boundary Agent.',
    };
  }

  // Parcel / GIS tax map / county parcel requests belong to the Boundary Agent.
  if (isParcelBoundaryRequest(request)) {
    return {
      primary: {
        agent: AgentType.DEED_READER,
        displayName: 'Boundary Agent',
        score: 99,
        matchedOn: ['parcels / tax map'],
      },
      alternates: [],
      isMismatched: currentAgent !== undefined && currentAgent !== AgentType.DEED_READER,
      explanation: 'Parcel / tax-map request routed to Boundary Agent.',
    };
  }

  // Roading owns existing-road drawing again. When the experimental gate is
  // enabled, send road requests to the Roading Agent; when disabled, keep the
  // Civil Drafter's direct-from-points path. Check before generic linework so
  // road-from-points requests honor the experimental gate consistently.
  const isRoadDrawingRequest =
    /\b(?:draw|draft|trace|design|model|synthesi[sz]e|extract|create|build|plot|generate)\w*\b/i.test(request) &&
    /\b(?:road|roads|roadway|street|corridor|pavement|curb|gutter|sidewalk|right[\s-]?of[\s-]?way|centerline|cul[\s-]?de[\s-]?sac)\b/i.test(request);
  if (isRoadDrawingRequest) {
    const roadingEnabled = isExperimentalAgentEnabled(AgentType.ROADING_AGENT);
    const targetAgent = roadingEnabled ? AgentType.ROADING_AGENT : AgentType.CIVIL_DRAFTER;
    const isMismatched = currentAgent !== undefined && currentAgent !== targetAgent;
    return {
      primary: {
        agent: targetAgent,
        displayName: roadingEnabled ? 'Roading Agent' : 'Civil Drafter',
        score: 95,
        matchedOn: [roadingEnabled ? 'road drawing/synthesis' : 'road drawing (Roading disabled)'],
      },
      alternates: [],
      isMismatched,
      explanation: roadingEnabled
        ? 'Road request routed to Roading Agent (existing-road synthesis or parametric model)' +
          (isMismatched ? `, but current agent is ${currentAgent}.` : '.')
        : 'Road request routed to Civil Drafter because the Roading Agent is disabled.',
    };
  }

  // Linework & feature authoring belongs to the Civil Drafter (excluding
  // contour surfaces and elevation profiles, which have dedicated specialists).
  // Check this before generic scoring so "draw features from points" or
  // "draw fence/pipes/driveway from points" is never hijacked by Point Editor.
  const isSpecialistNonDrafterDomain =
    /\b(?:contours?|elevation\s+profiles?|vertical\s+curves?|profile\s+views?)\b/i.test(request);
  if (!isSpecialistNonDrafterDomain && isDraftingAuthoringRequest(request)) {
    return {
      primary: {
        agent: AgentType.CIVIL_DRAFTER,
        displayName: 'Civil Drafter',
        score: 99,
        matchedOn: ['feature / linework drafting'],
      },
      alternates: [],
      isMismatched: currentAgent !== undefined && currentAgent !== AgentType.CIVIL_DRAFTER,
      explanation: 'Feature / linework drafting request routed to Civil Drafter.',
    };
  }

  const manifests = agentRegistry.listCacpEnabled()
    .filter(m => isExperimentalAgentEnabled(m.agent));
  const matches = manifests
    .map(m => scoreAgent(request, m))
    .filter(m => m.score > 0)
    .sort((a, b) => b.score - a.score);

  const primary = matches.length > 0 && matches[0].score >= PRIMARY_THRESHOLD ? matches[0] : null;
  const alternates = matches.filter(m => m !== primary).slice(0, 4);

  let isMismatched = false;
  let explanation: string;
  if (primary) {
    isMismatched = currentAgent !== undefined && currentAgent !== primary.agent;
    explanation = isMismatched
      ? `Request matches ${primary.displayName} (score ${primary.score}) but current agent is ${currentAgent}. Suggest handoff.`
      : `Request routed to ${primary.displayName} (score ${primary.score}: ${primary.matchedOn.slice(0, 3).join(', ')}).`;
  } else {
    explanation = `No confident agent match${matches.length > 0 ? ` (best: ${matches[0].displayName}, score ${matches[0].score})` : ''}. Broadcasting for a volunteer.`;
    isMismatched = false;
  }

  return { primary, alternates, isMismatched, explanation };
}

/**
 * Decide whether `currentAgent` should handle this request itself or defer to a
 * better-suited peer. Returns null when the current agent is fine; otherwise a
 * suggestion the caller can surface ("Civil Drafter can take this — hand off?").
 */
export function shouldDefer(
  request: string,
  currentAgent: AgentType,
  precomputedRoute?: IntentRoute,
): IntentMatch | null {
  const route = precomputedRoute ?? routeIntent(request, currentAgent);
  return route.isMismatched && route.primary ? route.primary : null;
}

/**
 * Action verbs that mean the user is asking for work to be performed, not merely
 * asking a question. Only work requests are auto-handed-off: a Point Editor user
 * who asks "how many points are along the road?" must keep their Point Editor.
 */
const HANDOFF_ACTION_VERB_RE = /\b(draw(?:ing)?|draft(?:ing)?|design(?:ing)?|creat(?:e|ing)|mak(?:e|ing)|build(?:ing)?|synthesi[sz](?:e|ing)|extract(?:ing)?|trac(?:e|ing)|plot(?:ting)?|plac(?:e|ing)|generat(?:e|ing)|model(?:ing|ling)?|add(?:ing)?|connect(?:ing)?|join(?:ing)?|lay(?:ing)?\s*out)\b/i;

/**
 * Enforced dispatch decision: the agent that should take this request before the
 * current agent acts, or null when the current agent should keep it.
 *
 * Unlike {@link shouldDefer} (advisory), this is meant to be consulted by the
 * chat dispatcher so a mismatched agent never gets to run the request itself.
 * Questions without an action verb are never hijacked.
 */
export function resolveIntentHandoff(
  request: string,
  currentAgent: AgentType,
  precomputedRoute?: IntentRoute,
): IntentMatch | null {
  if (!HANDOFF_ACTION_VERB_RE.test(request)) return null;
  const route = precomputedRoute ?? routeIntent(request, currentAgent);
  return route.isMismatched && route.primary ? route.primary : null;
}

const DRAFTING_ACTION_RE = /\b(?:draw|draft|sketch|plot|trace|connect|join|render|lay\s?out|design|model|synthesi[sz]e|generate|create|build|extract|make|add|put|place|construct|pave|widen|realign|label|annotate|hatch)\w*\b/i;
const DRAFTING_OBJECT_RE = /\b(?:line|lines|linework|polyline|polylines|feature|features|shot|shots|edge|edges|bank|toe|breakline|breaklines|stream[\s-]?beds?|creeks?|watercourses?|curb|curbs|gutter|gutters|ditch|ditches|swale|swales|fence|fences|treeline|tree\s?line|road|roads|roadway|street|streets|corridor|corridors|centerline|centerlines|boundary|boundaries|contour|contours|pavement|sidewalk|sidewalks|building|buildings|footprint|footprints|parcel|parcels|lot|lots|utility|utilities|pipe|pipes|sewer|culvert|profile|profiles|driveway|driveways|wall|walls|circle|circles|arc|arcs|polygon|polygons|star|stars|symbol|symbols|label|labels|annotation|annotations|hatch|hatches|right[\s-]?of[\s-]?way)\b/i;

/**
 * A short "draw it" follow-up. The object is a pronoun because the figure was
 * described or computed on the previous turn; the shape is known even though
 * this message names no object. It is still drafting work.
 */
const DRAW_FOLLOW_UP_RE =
  /^(?:please\s+|can\s+you\s+|could\s+you\s+|now\s+|go\s+ahead\s+and\s+|just\s+)*(?:draw|plot|sketch|draft|render)\s+(?:it|that|this|these|those|them|the\s+(?:figure|shape|parcel|trapezoid|polygon|result|drawing))\b/i;

export function isDrawFollowUpRequest(request: string): boolean {
  const text = (request || '').trim();
  return text.length > 0 && text.length <= 80 && DRAW_FOLLOW_UP_RE.test(text);
}

/** True when the request asks for drawing geometry rather than point-data work. */
export function isDraftingAuthoringRequest(request: string): boolean {
  const text = (request || '').trim();
  if (!text) return false;
  // Deed parsing/plotting is Boundary Agent work, not CAD linework authoring.
  if (isDeedBoundaryRequest(text)) return false;
  // "draw it" after a computed figure names no object but is drafting work;
  // the layer/report/point exclusions below still apply.
  if (!isDrawFollowUpRequest(text) && (!DRAFTING_ACTION_RE.test(text) || !DRAFTING_OBJECT_RE.test(text))) return false;
  // These are CAD-management or reporting tasks even when they mention a
  // drafting object (e.g. "create a layer for roads", "road cost report").
  if (/\b(?:layer|layers|linetype|line\s?type|color|colour|text\s?style|drafting\s?style|symbol\s?library|report|summary|schedule|estimate|quantity|cost|analysis|table)\b/i.test(text)) {
    return false;
  }
  // Point placement is point-data work: "draw points at the line corners",
  // "add points along the road". Do not hijack those to the drafter.
  if (
    /\b(?:place|add|draw|put|set|insert)\s+(?:new\s+)?points?\b/i.test(text) &&
    !/\b(?:symbol|style|label|annotation|linework|geometry)\b/i.test(text)
  ) {
    return false;
  }
  return true;
}

/** LSAI must never delegate drafting to Point Editor (or any non-drafter). */
export function resolveDraftingDelegateTarget(
  request: string,
  requestedTarget: AgentType,
): AgentType {
  if (requestedTarget === AgentType.DEED_READER && isDeedBoundaryRequest(request)) {
    return AgentType.DEED_READER;
  }
  return isDraftingAuthoringRequest(request) ? AgentType.CIVIL_DRAFTER : requestedTarget;
}

/** LSAI drafting requests are handed off before LSAI runs a single token. */
export function shouldHandoffLsvzDrafting(
  agent: AgentType,
  request: string,
  isInternalFollowUp: boolean,
  isAutoDraftTurn: boolean,
): boolean {
  return (
    agent === AgentType.LSVZ_AGENT &&
    !isInternalFollowUp &&
    !isAutoDraftTurn &&
    isDraftingAuthoringRequest(request)
  );
}

