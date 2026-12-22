/**
 * Raw Replay scene settings commands.
 *
 * Raw Replay is a deterministic viewer, so plain-language scene changes should
 * not spend a model turn. This resolver maps a request such as "turn off the
 * clouds" or "make it night time" to the same style settings the tool panel
 * writes, and returns null for ordinary conversation so the agent pipeline is
 * untouched.
 */

import type { RawReplayStyleSettings } from '../../components/rawReplay/useRawReplayController';

export interface RawReplaySceneToggles {
  showGrid?: boolean;
  showProjectLines?: boolean;
  showSurveyLines?: boolean;
  showTraverse?: boolean;
  showSightRays?: boolean;
  showTower?: boolean;
  showTin?: boolean;
  showContours?: boolean;
  showBasemap?: boolean;
  showVegetation?: boolean;
  showTrees?: boolean;
  showWildlife?: boolean;
  /** Labels are a mode, not a visibility bit. */
  pointLabelMode?: 'off' | 'recent';
}

export interface RawReplaySceneSettingsCommand {
  kind: 'apply' | 'choices';
  replyText: string;
  /** Plain-text confirmation for the compact Quick Thought card. */
  quickThoughtText?: string;
  settings?: Partial<RawReplayStyleSettings>;
  toggles?: RawReplaySceneToggles;
  /** Clickable next steps when the command opened the settings chooser. */
  options?: string[];
  suggestedQuestions: string[];
}

const SETTINGS_OPTIONS = [
  'Make it night time',
  'Turn off the clouds',
  'Turn off the grid',
  'Use the recorded time',
] as const;

const SUGGESTIONS = [...SETTINGS_OPTIONS];

const ACTION_RE =
  /\b(?:turn|switch|set|make|change|adjust|enable|disable|hide|show|remove|bring|restore|put|use|go|lock|force|clear)\b/i;
const ON_RE = /\b(?:on|enable|enabled|show|bring\s+back|back|restore|include|add)\b/i;
const OFF_RE = /\b(?:off|disable|disabled|hide|hidden|remove|kill|stop|clear|without|no)\b/i;

const HELP_RE =
  /\b(?:(?:what|which)\s+(?:raw\s+replay\s+)?(?:settings|options|controls|things)\s+(?:can\s+i|do\s+i|are\s+there)|what\s+can\s+i\s+(?:change|adjust|control)|(?:list|show)\s+(?:the\s+)?(?:raw\s+replay|scene|display)\s+(?:settings|options|controls)|raw\s+replay\s+(?:settings|options|controls)|scene\s+(?:settings|options|controls))\b/i;

const CLOUD_RE = /\b(?:clouds?|cloud\s+deck|overcast)\b/i;
const LABEL_RE = /\b(?:callouts?|labels?|badges?)\b/i;
const FUTURE_POINTS_RE = /\b(?:future\s+(?:points?|shots?)|upcoming\s+(?:points?|shots?)|points?\s+ahead\s+of\s+the\s+playhead)\b/i;

const RECORDED_TIME_RE =
  /\b(?:(?:use|show|restore|back\s+to)\s+(?:the\s+)?(?:recorded|file|field|original)\s+(?:time|clock)|recorded\s+(?:time|clock)|(?:reset|clear)\s+(?:the\s+)?(?:sky|scene)\s+(?:time|clock))\b/i;

const PHASE_RULES: ReadonlyArray<{
  pattern: RegExp;
  hours: number;
  minutes: number;
}> = [
  { pattern: /\bmidnight\b/i, hours: 0, minutes: 0 },
  { pattern: /\bnight(?:time)?\b/i, hours: 21, minutes: 30 },
  { pattern: /\bsunrise\b|\bdawn\b|\bdaybreak\b/i, hours: 6, minutes: 30 },
  { pattern: /\bsunset\b|\bdusk\b/i, hours: 18, minutes: 30 },
  { pattern: /\bnoon\b|\bmidday\b/i, hours: 12, minutes: 0 },
  { pattern: /\bmorning\b/i, hours: 8, minutes: 0 },
  { pattern: /\bafternoon\b/i, hours: 15, minutes: 0 },
  { pattern: /\bevening\b/i, hours: 19, minutes: 30 },
  { pattern: /\b(?:day(?:time)?|daylight)\b/i, hours: 12, minutes: 0 },
];

const TOGGLE_RULES: ReadonlyArray<{
  key: keyof RawReplaySceneToggles;
  pattern: RegExp;
  label: string;
}> = [
  { key: 'showGrid', pattern: /\b(?:grid|graticule)\b/i, label: 'CAD grid' },
  { key: 'showContours', pattern: /\b(?:contours?)\b/i, label: 'contours' },
  { key: 'showTin', pattern: /\b(?:tin|terrain|surface|mesh)\b/i, label: 'TIN surface' },
  {
    key: 'showProjectLines',
    pattern: /\b(?:project\s+lines?|project\s+linework|drawing\s+linework)\b/i,
    label: 'project linework',
  },
  {
    key: 'showSurveyLines',
    pattern: /\b(?:survey\s+lines?|shot\s+lines?|survey\s+trace)\b/i,
    label: 'survey trace',
  },
  { key: 'showTraverse', pattern: /\b(?:traverse|traverse\s+path)\b/i, label: 'traverse path' },
  {
    key: 'showSightRays',
    pattern: /\b(?:sight\s+rays?|line\s+of\s+sight|laser\s+beam|beam)\b/i,
    label: 'sight rays',
  },
  { key: 'showTower', pattern: /\b(?:tower|base\s+station|cell\s+tower)\b/i, label: 'base tower' },
  {
    key: 'showBasemap',
    pattern: /\b(?:basemap|base\s+map|aerial\s+(?:map|imagery)|imagery)\b/i,
    label: 'aerial basemap',
  },
  { key: 'showTrees', pattern: /\b(?:trees?|forest)\b/i, label: 'trees' },
  { key: 'showVegetation', pattern: /\b(?:vegetation|grass|planting)\b/i, label: 'vegetation' },
  { key: 'showWildlife', pattern: /\b(?:wildlife|animals?|birds?|bats?|turkeys?)\b/i, label: 'wildlife' },
];

const formatClock = (hours: number, minutes: number): string =>
  `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;

/** Reads an explicit clock from "set the time to 6:15 pm" or "make it 8 pm". */
const parseExplicitClock = (text: string): { hours: number; minutes: number } | null => {
  const meridiemMatch = text.match(
    /\b(?:at|to|for|around)?\s*(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)\b/i,
  );
  const clockMatch =
    meridiemMatch ?? text.match(/\b(?:time|clock|sky\s+clock)\b[^\d]{0,14}(\d{1,2})(?::([0-5]\d))?\b/i);
  if (!clockMatch) return null;

  let hours = Number(clockMatch[1]);
  const minutes = Number(clockMatch[2] ?? 0);
  const meridiem = clockMatch[3]?.toLowerCase().replace(/\./g, '');
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (meridiem === 'pm' ? 12 : 0);
  }
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return { hours, minutes };
};

const visibility = (text: string): boolean | null => {
  if (OFF_RE.test(text)) return false;
  if (ON_RE.test(text)) return true;
  return null;
};

const applyToggle = (
  key: keyof RawReplaySceneToggles,
  visible: boolean,
  label: string,
): RawReplaySceneSettingsCommand => ({
  kind: 'apply',
  settings: undefined,
  toggles: { [key]: visible } as RawReplaySceneToggles,
  replyText: `<strong>${label}</strong> ${visible ? 'is now visible' : 'is hidden'} in Raw Replay.`,
  quickThoughtText: `${label} ${visible ? 'shown' : 'hidden'}.`,
  suggestedQuestions: SUGGESTIONS,
});

/**
 * Resolve one Raw Replay scene-settings request. Returns null when the message
 * is ordinary conversation, so the normal agent pipeline handles it.
 */
export function resolveRawReplaySceneSettingsCommand(
  query: string,
): RawReplaySceneSettingsCommand | null {
  const text = query.trim();
  if (text.length < 6) return null;

  if (HELP_RE.test(text)) {
    return {
      kind: 'choices',
      replyText:
        'I can change the scene right here: <strong>clouds</strong>, <strong>time of day</strong>, grid, linework, TIN, contours, basemap, trees, wildlife, and labels. Pick one below or just say it.',
      quickThoughtText: 'Ask for a scene change — clouds, time of day, grid, or layers.',
      options: [...SETTINGS_OPTIONS],
      suggestedQuestions: SUGGESTIONS,
    };
  }

  // Require a change verb so questions like "what day was this survey?"
  // continue to the model.
  if (!ACTION_RE.test(text)) return null;

  // Clouds first: the deck and its precipitation are one weather layer.
  if (CLOUD_RE.test(text) || /\bclear\s+(?:the\s+)?(?:sky|skies)\b/i.test(text)) {
    const visible = /\bclear\s+(?:the\s+)?(?:sky|skies)\b/i.test(text)
      ? false
      : visibility(text);
    if (visible !== null) {
      return {
        kind: 'apply',
        settings: { showClouds: visible },
        replyText: visible
          ? 'The <strong>cloud deck</strong> is back on. Cover follows the recorded weather for this hour.'
          : 'The <strong>cloud deck</strong> and its precipitation are hidden. The scene uses a clear sky.',
        quickThoughtText: visible ? 'Cloud deck restored.' : 'Cloud deck turned off.',
        suggestedQuestions: visible
          ? ['Turn off the clouds', 'Make it night time', 'Use the recorded time']
          : ['Turn the clouds back on', 'Make it night time', 'Use the recorded time'],
      };
    }
  }

  if (RECORDED_TIME_RE.test(text)) {
    return {
      kind: 'apply',
      settings: { skyTimeMode: 'recorded' },
      replyText:
        'The sky clock is back on the <strong>recorded file time</strong>. The sun, stars, and scene lighting follow the field record again.',
      quickThoughtText: 'Sky time reset to the recorded field time.',
      suggestedQuestions: ['Make it night time', 'Make it daytime', 'Turn off the clouds'],
    };
  }

  const phase = PHASE_RULES.find(rule => rule.pattern.test(text));
  const explicitClock = phase ? null : parseExplicitClock(text);
  const clock = phase ?? explicitClock;
  if (clock) {
    const clockText = formatClock(clock.hours, clock.minutes);
    return {
      kind: 'apply',
      settings: { skyTimeMode: 'fixed', skyTime: clockText },
      replyText: `Sky clock locked to <strong>${clockText}</strong>. The file date is kept; the sun, stars, sky gradient, and scene lighting follow that hour.`,
      quickThoughtText: `Sky time set to ${clockText}.`,
      suggestedQuestions: ['Use the recorded time', 'Turn off the clouds', 'Turn off the grid'],
    };
  }

  if (FUTURE_POINTS_RE.test(text)) {
    const visible = visibility(text);
    if (visible !== null) {
      return {
        kind: 'apply',
        settings: { showFuturePoints: visible },
        replyText: `<strong>Future shot markers</strong> ${visible ? 'are shown ahead of the playhead' : 'are hidden ahead of the playhead'}.`,
        quickThoughtText: `Future shots ${visible ? 'shown' : 'hidden'}.`,
        suggestedQuestions: SUGGESTIONS,
      };
    }
  }

  if (LABEL_RE.test(text)) {
    const visible = visibility(text);
    if (visible !== null) {
      return {
        kind: 'apply',
        toggles: { pointLabelMode: visible ? 'recent' : 'off' },
        replyText: `<strong>3D callout badges</strong> are ${visible ? 'on (recent shots only)' : 'off'}.`,
        quickThoughtText: `Callout badges ${visible ? 'on' : 'off'}.`,
        suggestedQuestions: SUGGESTIONS,
      };
    }
  }

  for (const rule of TOGGLE_RULES) {
    if (!rule.pattern.test(text)) continue;
    const visible = visibility(text);
    if (visible !== null) return applyToggle(rule.key, visible, rule.label);
  }

  return null;
}
