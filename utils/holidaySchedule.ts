/**
 * Annual holiday-theme calendar.
 *
 * Holiday windows used to be hard-coded in InitialAgentSelection. They are now
 * an operator-edited schedule: DevOps → Holiday calendar sets a start/stop
 * month-day pair per theme, publishes it through Global Settings, and every
 * browser resolves the seasonal theme from those windows.
 *
 * Month-day strings are zero-padded `MM-DD` and inclusive on both ends. A
 * window whose start sorts after its end wraps the New Year (Dec 26 → Jan 1).
 * When windows overlap, the first enabled theme in `windows` wins.
 */

import { getGlobalSettingsEnvelope } from './globalSettings';

export type HolidayThemeId = 'halloween' | 'thanksgiving' | 'christmas' | 'nye';

export interface HolidayWindow {
  theme: HolidayThemeId;
  /** Inclusive first day, `MM-DD`. */
  start: string;
  /** Inclusive last day, `MM-DD`. May sort before `start` to wrap year end. */
  end: string;
  enabled: boolean;
}

export interface HolidaySchedule {
  windows: HolidayWindow[];
}

export const HOLIDAY_OVERRIDE_STORAGE_KEY = 'landsurv-holiday-theme';
export const HOLIDAY_SCHEDULE_STORAGE_KEY = 'landsurv-holiday-schedule';
/** Fired on the window after a local schedule write, alongside `storage`. */
export const HOLIDAY_SCHEDULE_EVENT = 'landsurv-holiday-schedule-changed';

export const HOLIDAY_THEME_ORDER: HolidayThemeId[] = [
  'halloween',
  'thanksgiving',
  'christmas',
  'nye',
];

export const HOLIDAY_THEME_META: Record<HolidayThemeId, { label: string; emoji: string }> = {
  halloween: { label: 'Halloween', emoji: '🎃' },
  thanksgiving: { label: 'Thanksgiving', emoji: '🦃' },
  christmas: { label: 'Christmas', emoji: '🎄' },
  nye: { label: 'New Year’s Eve', emoji: '🎆' },
};

/** Built-in windows, matching the original hard-coded dates. */
export const DEFAULT_HOLIDAY_WINDOWS: readonly HolidayWindow[] = [
  { theme: 'halloween', start: '10-25', end: '11-01', enabled: true },
  { theme: 'thanksgiving', start: '11-02', end: '11-30', enabled: true },
  { theme: 'christmas', start: '12-01', end: '12-25', enabled: true },
  { theme: 'nye', start: '12-26', end: '01-01', enabled: true },
];

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** February allows 29 so a leap-day window survives normalization. */
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function isHolidayThemeId(value: unknown): value is HolidayThemeId {
  return value === 'halloween' || value === 'thanksgiving' || value === 'christmas' || value === 'nye';
}

export function isValidMonthDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{2}-\d{2}$/.test(value)) return false;
  const month = Number(value.slice(0, 2));
  const day = Number(value.slice(3));
  return month >= 1 && month <= 12 && day >= 1 && day <= MONTH_DAYS[month - 1];
}

export function monthDayFromDate(date: Date): string {
  return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function getDefaultHolidaySchedule(): HolidaySchedule {
  return { windows: DEFAULT_HOLIDAY_WINDOWS.map((window) => ({ ...window })) };
}

/**
 * Coerces a stored or published payload into a complete, ordered schedule.
 * Missing themes fall back to their built-in window; unknown themes, duplicate
 * themes and impossible month-days are dropped.
 */
export function normalizeHolidaySchedule(value: unknown): HolidaySchedule {
  const rawWindows: unknown[] = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { windows?: unknown }).windows)
      ? ((value as { windows: unknown[] }).windows)
      : [];

  const byTheme = new Map<HolidayThemeId, HolidayWindow>();
  for (const raw of rawWindows) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as Partial<HolidayWindow>;
    if (!isHolidayThemeId(entry.theme)) continue;
    if (!isValidMonthDay(entry.start) || !isValidMonthDay(entry.end)) continue;
    if (byTheme.has(entry.theme)) continue;
    byTheme.set(entry.theme, {
      theme: entry.theme,
      start: entry.start,
      end: entry.end,
      enabled: entry.enabled !== false,
    });
  }

  return {
    windows: HOLIDAY_THEME_ORDER.map((theme) => {
      const stored = byTheme.get(theme);
      const fallback = DEFAULT_HOLIDAY_WINDOWS.find((window) => window.theme === theme)!;
      return stored ?? { ...fallback };
    }),
  };
}

export function getHolidayWindow(schedule: HolidaySchedule, theme: HolidayThemeId): HolidayWindow {
  return (
    schedule.windows.find((window) => window.theme === theme) ??
    { ...DEFAULT_HOLIDAY_WINDOWS.find((window) => window.theme === theme)! }
  );
}

export function isMonthDayInWindow(window: HolidayWindow, monthDay: string): boolean {
  return window.start <= window.end
    ? monthDay >= window.start && monthDay <= window.end
    : monthDay >= window.start || monthDay <= window.end;
}

export function getHolidayThemeForMonthDay(
  monthDay: string,
  schedule: HolidaySchedule = getHolidaySchedule(),
): HolidayThemeId | null {
  for (const window of schedule.windows) {
    if (window.enabled && isMonthDayInWindow(window, monthDay)) return window.theme;
  }
  return null;
}

export function getHolidayThemeForDate(
  date: Date,
  schedule: HolidaySchedule = getHolidaySchedule(),
): HolidayThemeId | null {
  return getHolidayThemeForMonthDay(monthDayFromDate(date), schedule);
}

export function describeHolidayWindow(window: HolidayWindow): string {
  const format = (monthDay: string) =>
    `${MONTH_LABELS[Number(monthDay.slice(0, 2)) - 1]} ${Number(monthDay.slice(3))}`;
  return `${format(window.start)} – ${format(window.end)}`;
}

/** Days in `year` claimed by more than one enabled window. */
export function countOverlappingDays(schedule: HolidaySchedule, year: number): number {
  let overlaps = 0;
  for (let month = 1; month <= 12; month += 1) {
    const days = new Date(year, month, 0).getDate();
    for (let day = 1; day <= days; day += 1) {
      const monthDay = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const hits = schedule.windows.filter(
        (window) => window.enabled && isMonthDayInWindow(window, monthDay),
      ).length;
      if (hits > 1) overlaps += 1;
    }
  }
  return overlaps;
}

export function readHolidayThemeOverride(): HolidayThemeId | 'none' | 'auto' {
  if (typeof window === 'undefined') return 'auto';
  try {
    const value = window.localStorage.getItem(HOLIDAY_OVERRIDE_STORAGE_KEY);
    if (value === 'none' || isHolidayThemeId(value)) return value;
  } catch {
    /* storage disabled — fall through to the calendar */
  }
  return 'auto';
}

/**
 * Published Global Settings win once they have loaded. Before that (first
 * paint, OSS build, offline) the local mirror from the last calendar save is
 * used, then the built-in windows.
 */
export function getHolidaySchedule(): HolidaySchedule {
  const envelope = getGlobalSettingsEnvelope();
  if (envelope.version > 0) {
    return normalizeHolidaySchedule(envelope.settings.holidaySchedule);
  }
  return readLocalHolidaySchedule() ?? getDefaultHolidaySchedule();
}

export function getHolidayThemeForNow(date: Date = new Date()): HolidayThemeId | null {
  return getHolidayThemeForDate(date, getHolidaySchedule());
}

/** Override first (Settings), then the operator calendar. */
export function getEffectiveHolidayTheme(date: Date = new Date()): HolidayThemeId | null {
  const override = readHolidayThemeOverride();
  if (override === 'none') return null;
  if (override !== 'auto') return override;
  return getHolidayThemeForNow(date);
}

export function readLocalHolidaySchedule(): HolidaySchedule | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(HOLIDAY_SCHEDULE_STORAGE_KEY);
    if (!raw) return null;
    return normalizeHolidaySchedule(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeLocalHolidaySchedule(schedule: HolidaySchedule): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      HOLIDAY_SCHEDULE_STORAGE_KEY,
      JSON.stringify(normalizeHolidaySchedule(schedule)),
    );
  } catch {
    /* quota / disabled — the published schedule still applies */
  }
  // Same-window listeners (RawReplayScene, WelcomeScreen) already listen for
  // the legacy `storage` event; the named event is for new subscribers.
  window.dispatchEvent(new Event('storage'));
  window.dispatchEvent(new CustomEvent(HOLIDAY_SCHEDULE_EVENT));
}
