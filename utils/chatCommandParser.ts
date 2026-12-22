import { parseLabelAllRequest, type LabelAllRequest } from '../services/annotationStudio.ts';
import { parseAnnotationStyleCommand, type AnnotationStyleCommand } from './annotationStyleCommand.ts';
import {
  resolveImageryTargetFromQuery,
  type ResolvedMapBasemapTarget,
} from './stateImagerySources.ts';
import { parseAreaCommand, type AreaCommandScope } from './areaCommand.ts';

/**
 * Deterministic app-level chat commands.
 *
 * Some requests are actions, not questions. If "open settings" is sent to the
 * model, it answers with directions to the gear icon instead of opening the
 * dialog. These command-shaped phrases run locally before any API call, so the
 * UI action is guaranteed and does not depend on model behavior.
 *
 * Matching is intentionally anchored to the whole message: "open settings"
 * acts, while "where are settings?" or "open settings for point labels" still
 * flow to the agent.
 */

export type LocalChatCommand =
  | { action: 'open-settings'; replyText: string }
  | { action: 'label-all'; replyText: string; request: LabelAllRequest }
  | { action: 'style-annotations'; replyText: string; command: AnnotationStyleCommand }
  | { action: 'measure-area'; replyText: string; scope: AreaCommandScope }
  | { action: 'get-firmette'; replyText: string }
  | { action: 'get-soils-report'; replyText: string }
  | { action: 'show-soil-limitations'; replyText: string }
  | { action: 'get-soil-limitations-report'; replyText: string }
  | {
      action: 'switch-map';
      enabled: boolean;
      rawTarget?: string;
      target?: ResolvedMapBasemapTarget;
      replyText: string;
    }
  | { action: 'its-me'; replyText: string }
  | { action: 'its-not-me'; replyText: string };

/**
 * Natural-language map switching commands across all 51 jurisdictions:
 *   • "change the map to Pasda"
 *   • "switch map to KyFromAbove"
 *   • "set the basemap to NJGIN"
 *   • "use IndianaMap imagery"
 *   • "change map to Texas" / "switch to Maryland orthoimagery"
 *   • "change map to USGS topo" / "show 3DEP hillshade"
 *   • "turn off the map" / "disable basemap"
 */
const TURN_OFF_MAP_RE = new RegExp(
  '^(?:please\\s+)?(?:turn\\s+off|hide|disable|remove)\\s+(?:the\\s+)?' +
  '(?:background\\s+|aerial\\s+|satellite\\s+)?(?:map(?:\\s+imagery|\\s+overlay)?|basemap|orthoimagery|imagery(?:\\s+overlay)?)$',
  'i',
);

const TURN_ON_MAP_RE = new RegExp(
  '^(?:please\\s+)?(?:turn\\s+on|enable|show)\\s+(?:the\\s+)?' +
  '(?:background\\s+|aerial\\s+|satellite\\s+)?(?:map(?:\\s+imagery|\\s+overlay)?|basemap|imagery(?:\\s+overlay)?)$',
  'i',
);

const SWITCH_MAP_TO_RE = new RegExp(
  '^(?:please\\s+)?(?:change|switch|set|update|swap|flip)\\s+(?:the\\s+|my\\s+)?' +
  '(?:background\\s+|aerial\\s+|2d\\s+|3d\\s+|canvas\\s+)?(?:map(?:\\s+type|\\s+source|\\s+provider|\\s+imagery|\\s+overlay)?|basemap|imagery(?:\\s+source|\\s+provider)?|orthoimagery)' +
  '\\s+(?:to|into|over\\s+to|as)\\s+(.+)$',
  'i',
);

const USE_PORTAL_AS_MAP_RE = new RegExp(
  '^(?:please\\s+)?(?:use|load|show|enable|display|switch\\s+to)\\s+(?:the\\s+)?' +
  '(.+?)\\s+(?:as\\s+(?:the\\s+|my\\s+)?(?:map|basemap)|basemap|map\\s+imagery|map\\s+overlay|orthoimagery|ortho\\s+imagery|aerial\\s+imagery|aerial\\s+map)$',
  'i',
);

const BARE_SWITCH_TO_PORTAL_RE = new RegExp(
  '^(?:please\\s+)?(?:switch|change)\\s+to\\s+(.+?)(?:\\s+map|\\s+basemap|\\s+imagery|\\s+aerial|\\s+ortho)?$',
  'i',
);

function parseMapSwitchCommand(
  raw: string,
  projectStateAbbr?: string | null,
): Extract<LocalChatCommand, { action: 'switch-map' }> | null {
  const cleaned = raw.trim().replace(/[.!?,;:]+$/g, '').replace(/\s+/g, ' ');
  // Never hijack contour/parcel/zoning/flood/soils vector fetch commands
  if (/\b(?:contours?|parcels?|tax\s+lots?|flood\s*zones?|firmette|soils?|ssurgo|zoning|plss|sections?|townships?|ordinance|settings?)\b/i.test(cleaned)) {
    return null;
  }

  if (TURN_OFF_MAP_RE.test(cleaned)) {
    return {
      action: 'switch-map',
      enabled: false,
      replyText: 'Turned **off** the background map imagery overlay.',
    };
  }

  if (TURN_ON_MAP_RE.test(cleaned)) {
    return {
      action: 'switch-map',
      enabled: true,
      replyText: 'Turned **on** the background map imagery overlay.',
    };
  }

  const m1 = cleaned.match(SWITCH_MAP_TO_RE);
  const m2 = !m1 ? cleaned.match(USE_PORTAL_AS_MAP_RE) : null;
  const m3 = !m1 && !m2 ? cleaned.match(BARE_SWITCH_TO_PORTAL_RE) : null;
  const candidatePhrase = (m1?.[1] ?? m2?.[1] ?? m3?.[1] ?? '').trim();
  if (!candidatePhrase) return null;

  const resolved = resolveImageryTargetFromQuery(candidatePhrase, projectStateAbbr);
  if (!resolved) return null;

  return {
    action: 'switch-map',
    enabled: true,
    rawTarget: candidatePhrase,
    target: resolved,
    replyText: `Switched map imagery to **${resolved.label}**.`,
  };
}

const SETTINGS_NOUN =
  '(?:(?:the|my|project)\\s+){0,2}settings?(?:\\s+(?:window|dialog|panel|page|tab))?';

const SETTINGS_COMMAND_RE = new RegExp(
  `^(?:please\\s+)?(?:(?:open|show|bring\\s+up|pull\\s+up|launch|display)\\s+(?:me\\s+)?${SETTINGS_NOUN}|${SETTINGS_NOUN})$`,
  'i',
);

const FIRMETTE_NOUN =
  '(?:firmette|firm\\s*ette|flood\\s*map|firm\\s*map|flood\\s*insurance\\s*rate\\s*map)';
const FIRMETTE_COMMAND_RE = new RegExp(
  `^(?:please\\s+)?(?:(?:get|fetch|download|pull|grab|obtain|show|open|bring\\s+up)\\s+(?:me\\s+)?(?:the\\s+|a\\s+|my\\s+)?(?:fema\\s+)?${FIRMETTE_NOUN}|firmette)` +
  `(?:\\s+(?:pdf|as\\s+a\\s+pdf|for\\s+(?:this|my|the)\\s+(?:project|site|area)))*$`,
  'i',
);

const SOILS_REPORT_COMMAND_RE = new RegExp(
  '^(?:please\\s+)?(?:get|fetch|download|pull|grab|obtain|run|generate|build|produce)\\s+' +
  '(?:me\\s+)?(?:the\\s+|a\\s+|my\\s+)?(?:usda\\s+|nrcs\\s+|ssurgo\\s+)?soil(?:s)?\\s+report(?:s)?' +
  '(?:\\s+for\\s+(?:all\\s+)?(?:the\\s+)?map\\s+units)?(?:\\s+(?:as\\s+a\\s+)?pdf)?$',
  'i',
);

const SOIL_LIMITATIONS_REPORT_COMMAND_RE = new RegExp(
  '^(?:please\\s+)?(?:get|fetch|download|pull|grab|obtain|run|generate|build|produce|compile)\\s+' +
  '(?:me\\s+)?(?:the\\s+|a\\s+|my\\s+)?(?:(?:pa|pennsylvania|e&s|erosion\\s+and\\s+sediment)\\s+)*' +
  '(?:soil|soils)\\s+limitations?\\s+report(?:s)?' +
  '(?:\\s+(?:for|on)\\s+(?:this|the|my)\\s+(?:project|site|area|boundary))?' +
  '(?:\\s+(?:as\\s+a\\s+)?pdf)?$',
  'i',
);

const SOIL_LIMITATIONS_NOUN =
  '(?:(?:pa|pennsylvania|e&s|erosion\\s+and\\s+sediment)\\s+)*' +
  '(?:soil|soils)\\s+limitations?(?:\\s+report(?:s)?)?';

/** View the compiled report inline through A2UI instead of downloading a PDF. */
const SHOW_SOIL_LIMITATIONS_COMMAND_RE = new RegExp(
  '^(?:please\\s+)?(?:show|display|view|see|open|bring\\s+up)\\s+(?:me\\s+)?(?:the\\s+|a\\s+|my\\s+)?' +
  `${SOIL_LIMITATIONS_NOUN}` +
  '(?:\\s+(?:for|on)\\s+(?:this|the|my)\\s+(?:project|site|area|boundary|inclusion(?:\\s+area)?))?$',
  'i',
);

const ITS_ME_COMMAND_RE = /^(?:(?:please|hey|hi|hello)[\s,]+)?(?:it['’]?s|it\s+is)\s+me$/i;

/** Exits the owner dev session from chat without changing the DevOps claim. */
const ITS_NOT_ME_COMMAND_RE = new RegExp(
  '^(?:(?:please|hey|hi|hello)[\\s,]+)?(?:' +
    "(?:it['’]?s|it\\s+is|that['’]?s|this\\s+is)\\s+not\\s+me" +
    "|it\\s+isn['’]?t\\s+me" +
  ')(?:\\s+anymore)?$',
  'i',
);

/** Natural-language variants of "turn off dev mode" / "exit dev session". */
const DEV_MODE_OFF_COMMAND_RE = new RegExp(
  '^(?:(?:please|hey|hi|hello)[\\s,]+)?(?:' +
    '(?:turn\\s+off|disable|exit|end|stop|leave|quit|kill)\\s+(?:the\\s+|my\\s+|this\\s+)?' +
      '(?:dev|developer)(?:\\s+(?:mode|session))?' +
    '|(?:dev|developer)\\s+(?:mode|session)\\s+(?:off|disabled)' +
    '|stand\\s+down' +
  ')(?:\\s+(?:for|on)\\s+(?:this|my)\\s+device)?$',
  'i',
);

const DEV_MODE_OFF_REPLY = 'Dev mode is **off** for this device.';

/**
 * Parse a raw chat message into a local app command, or null when the message
 * should continue through the normal agent pipeline.
 */
export function parseLocalChatCommand(
  raw: string,
  options?: { projectStateAbbr?: string | null },
): LocalChatCommand | null {
  if (!raw || raw.trim().length === 0) return null;

  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[.!?,;:]+$/g, '')
    .replace(/\s+/g, ' ');

  const mapSwitch = parseMapSwitchCommand(raw, options?.projectStateAbbr);
  if (mapSwitch) return mapSwitch;

  // Secret developer handshake. Anyone can type it, so this only files a
  // pending claim; DevOps confirms it manually in the fingerprint ledger.
  if (ITS_ME_COMMAND_RE.test(normalized)) {
    return {
      action: 'its-me',
      replyText: 'Recognized. This device is tagged for DevOps review.',
    };
  }

  // Leaving the dev session is just as natural as entering it. This only
  // touches the local cosmetic flag; the approved claim stays on record.
  if (ITS_NOT_ME_COMMAND_RE.test(normalized) || DEV_MODE_OFF_COMMAND_RE.test(normalized)) {
    return { action: 'its-not-me', replyText: DEV_MODE_OFF_REPLY };
  }

  if (SETTINGS_COMMAND_RE.test(normalized)) {
    return {
      action: 'open-settings',
      replyText: 'Here are your **Project Settings**. Open fullscreen to edit them.',
    };
  }

  // "Label all inverts", "annotate every utility pole", … run locally so the
  // labels appear instantly and use the annotation manager's styles/rules.
  const labelRequest = parseLabelAllRequest(raw);
  if (labelRequest) {
    return {
      action: 'label-all',
      request: labelRequest,
      replyText: `Labeling all ${labelRequest.label} on the canvas…`,
    };
  }

  // Natural annotation styling is deterministic so "Adjust all FEMA text to
  // L80" never depends on a model round-trip.
  const annotationStyle = parseAnnotationStyleCommand(raw);
  if (annotationStyle) {
    return {
      action: 'style-annotations',
      command: annotationStyle,
      replyText: 'Applying annotation style…',
    };
  }

  // Area requests are pure local geometry. Running them here keeps the answer
  // deterministic and avoids a model/tool round-trip for a selected polyline
  // or an already-active inclusion/AOI/boundary.
  const areaCommand = parseAreaCommand(raw);
  if (areaCommand) {
    return {
      action: 'measure-area',
      scope: areaCommand.scope,
      replyText: 'Measuring the area locally…',
    };
  }

  if (FIRMETTE_COMMAND_RE.test(normalized)) {
    return {
      action: 'get-firmette',
      replyText: 'Fetching the FEMA FIRMETTE and downloading the PDF…',
    };
  }

  if (SHOW_SOIL_LIMITATIONS_COMMAND_RE.test(normalized)) {
    return {
      action: 'show-soil-limitations',
      replyText: 'Compiling the PA E&S Table E.1 soil limitations report…',
    };
  }

  if (SOIL_LIMITATIONS_REPORT_COMMAND_RE.test(normalized)) {
    return {
      action: 'get-soil-limitations-report',
      replyText: 'Compiling the PA E&S Table E.1 soil limitations report and downloading the PDF…',
    };
  }

  if (SOILS_REPORT_COMMAND_RE.test(normalized)) {
    return {
      action: 'get-soils-report',
      replyText: 'Fetching the USDA SSURGO soil report and downloading the PDF…',
    };
  }

  return null;
}
