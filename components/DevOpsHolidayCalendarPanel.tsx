/**
 * DevOps → Holiday calendar.
 *
 * A year-at-a-glance calendar for the annual seasonal windows. The operator
 * picks a theme, arms Start or Stop, and clicks a day; the schedule publishes
 * through Global Settings so every browser resolves the same theme. The local
 * mirror keeps offline/OSS boots on the last published windows.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  HOLIDAY_THEME_META,
  countOverlappingDays,
  describeHolidayWindow,
  getDefaultHolidaySchedule,
  getHolidaySchedule,
  getHolidayThemeForDate,
  getHolidayThemeForMonthDay,
  getHolidayWindow,
  monthDayFromDate,
  normalizeHolidaySchedule,
  readHolidayThemeOverride,
  writeLocalHolidaySchedule,
  type HolidaySchedule,
  type HolidayThemeId,
  type HolidayWindow,
} from '../utils/holidaySchedule';
import {
  getGlobalSettingsEnvelope,
  loadAdminGlobalSettings,
  saveGlobalSettings,
} from '../utils/globalSettings';

const CALENDAR_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

interface ThemeStyle {
  dot: string;
  text: string;
  day: string;
  selectedDay: string;
  card: string;
}

/** Static class strings so Tailwind keeps every variant. */
const THEME_STYLES: Record<HolidayThemeId, ThemeStyle> = {
  halloween: {
    dot: 'bg-orange-400',
    text: 'text-orange-300',
    day: 'border-orange-500/25 bg-orange-500/10 text-orange-200/90 hover:border-orange-400/60 hover:bg-orange-500/20',
    selectedDay: 'border-orange-400/70 bg-orange-500/30 text-white',
    card: 'border-orange-500/40 bg-orange-500/[0.07]',
  },
  thanksgiving: {
    dot: 'bg-amber-300',
    text: 'text-amber-200',
    day: 'border-amber-500/25 bg-amber-500/10 text-amber-100/90 hover:border-amber-400/60 hover:bg-amber-500/20',
    selectedDay: 'border-amber-300/70 bg-amber-500/30 text-white',
    card: 'border-amber-400/40 bg-amber-400/[0.07]',
  },
  christmas: {
    dot: 'bg-emerald-400',
    text: 'text-emerald-300',
    day: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-100/90 hover:border-emerald-400/60 hover:bg-emerald-500/20',
    selectedDay: 'border-emerald-300/70 bg-emerald-500/30 text-white',
    card: 'border-emerald-400/40 bg-emerald-400/[0.07]',
  },
  nye: {
    dot: 'bg-cyan-400',
    text: 'text-cyan-300',
    day: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-100/90 hover:border-cyan-400/60 hover:bg-cyan-500/20',
    selectedDay: 'border-cyan-300/70 bg-cyan-500/30 text-white',
    card: 'border-cyan-400/40 bg-cyan-400/[0.07]',
  },
};

function StatCard({
  label,
  value,
  detail,
  valueClass = 'text-white',
}: {
  label: string;
  value: string;
  detail: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-700 bg-slate-800 p-4">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1.5 text-base font-semibold ${valueClass}`}>{value}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{detail}</p>
    </div>
  );
}

interface DevOpsHolidayCalendarPanelProps {
  sessionToken?: string;
}

export const DevOpsHolidayCalendarPanel: React.FC<DevOpsHolidayCalendarPanelProps> = ({
  sessionToken,
}) => {
  const [today] = useState(() => new Date());
  const [year, setYear] = useState(today.getFullYear());
  const [schedule, setSchedule] = useState<HolidaySchedule>(() => getHolidaySchedule());
  const [savedSchedule, setSavedSchedule] = useState<HolidaySchedule>(() => getHolidaySchedule());
  const [version, setVersion] = useState(() => getGlobalSettingsEnvelope().version);
  const [selectedTheme, setSelectedTheme] = useState<HolidayThemeId>(
    () => getHolidayThemeForDate(today, getHolidaySchedule()) ?? 'christmas',
  );
  const [endpoint, setEndpoint] = useState<'start' | 'end'>('start');
  const [override, setOverride] = useState(() => readHolidayThemeOverride());
  const [loading, setLoading] = useState(Boolean(sessionToken));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadPublished = useCallback(async () => {
    if (!sessionToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const envelope = await loadAdminGlobalSettings(sessionToken);
      const next = normalizeHolidaySchedule(envelope.settings.holidaySchedule);
      setSchedule(next);
      setSavedSchedule(next);
      setVersion(envelope.version);
      setOverride(readHolidayThemeOverride());
    } catch (err) {
      setError(
        `Could not load the published schedule: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setLoading(false);
    }
  }, [sessionToken]);

  useEffect(() => {
    void loadPublished();
  }, [loadPublished]);

  const updateWindow = (theme: HolidayThemeId, patch: Partial<HolidayWindow>) => {
    setSchedule((current) => ({
      windows: current.windows.map((window) =>
        window.theme === theme ? { ...window, ...patch } : window,
      ),
    }));
    setNotice(null);
  };

  const save = async () => {
    if (!sessionToken) {
      setError('Your DevOps session token is missing. Reload the console and sign in again.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const envelope = await saveGlobalSettings(sessionToken, { holidaySchedule: schedule }, version);
      const next = normalizeHolidaySchedule(envelope.settings.holidaySchedule);
      setSchedule(next);
      setSavedSchedule(next);
      setVersion(envelope.version);
      writeLocalHolidaySchedule(next);
      setNotice(
        `Published as global settings v${envelope.version}. Reload the app tab to apply decorations.`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not publish the holiday schedule';
      setError(message);
      if (/conflict|409/i.test(message)) void loadPublished();
    } finally {
      setSaving(false);
    }
  };

  const dirty = useMemo(
    () => JSON.stringify(schedule) !== JSON.stringify(savedSchedule),
    [schedule, savedSchedule],
  );

  const selectedWindow = getHolidayWindow(schedule, selectedTheme);
  const selectedMeta = HOLIDAY_THEME_META[selectedTheme];
  const todayMonthDay = monthDayFromDate(today);
  const viewingCurrentYear = year === today.getFullYear();
  const scheduledToday = getHolidayThemeForMonthDay(todayMonthDay, schedule);
  const publishedToday = getHolidayThemeForDate(today, savedSchedule);
  const effectiveToday =
    override === 'auto' ? publishedToday : override === 'none' ? null : override;
  const overlapDays = countOverlappingDays(schedule, year);
  const wrapsYear = selectedWindow.start > selectedWindow.end;

  const months = useMemo(
    () =>
      CALENDAR_MONTHS.map((label, index) => {
        const month = index + 1;
        const leading = new Date(year, index, 1).getDay();
        const dayCount = new Date(year, index + 1, 0).getDate();
        const cells: Array<string | null> = Array.from({ length: leading }, () => null);
        for (let day = 1; day <= dayCount; day += 1) {
          cells.push(`${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
        }
        return { label, cells };
      }),
    [year],
  );

  const handleDayClick = (monthDay: string) => {
    updateWindow(selectedTheme, endpoint === 'start' ? { start: monthDay } : { end: monthDay });
    setEndpoint(endpoint === 'start' ? 'end' : 'start');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Holiday calendar</h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-400">
            Set when each seasonal theme starts and stops. Windows repeat every year and publish
            through Global Settings, so every browser resolves the same theme.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <button
              type="button"
              onClick={() => {
                setSchedule(savedSchedule);
                setError(null);
              }}
              className="rounded-lg border border-slate-600 px-3 py-1.5 text-sm font-medium text-slate-300 transition-colors hover:border-slate-500 hover:bg-slate-700"
            >
              Discard
            </button>
          )}
          <button
            type="button"
            onClick={() => { void loadPublished(); }}
            disabled={loading || !sessionToken}
            className="rounded-lg border border-slate-600 px-3 py-1.5 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-700 disabled:opacity-50"
          >
            {loading ? 'Loading…' : 'Reload published'}
          </button>
          <button
            type="button"
            onClick={() => { void save(); }}
            disabled={!dirty || saving || !sessionToken}
            className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-sm font-semibold text-cyan-100 transition-colors hover:border-cyan-400 hover:bg-cyan-500/20 disabled:opacity-50"
          >
            {saving ? 'Publishing…' : 'Publish schedule'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="shrink-0 text-emerald-300/70 transition-colors hover:text-emerald-100"
          >
            ×
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active now"
          value={effectiveToday ? `${HOLIDAY_THEME_META[effectiveToday].emoji} ${HOLIDAY_THEME_META[effectiveToday].label}` : 'No seasonal theme'}
          detail={
            override === 'auto'
              ? 'From the published calendar'
              : override === 'none'
                ? 'Theme override is Off in Settings'
                : `${HOLIDAY_THEME_META[override].label} override in Settings wins`
          }
          valueClass={effectiveToday ? THEME_STYLES[effectiveToday].text : 'text-slate-300'}
        />
        <StatCard
          label="Calendar today"
          value={scheduledToday ? HOLIDAY_THEME_META[scheduledToday].label : 'No window'}
          detail={dirty ? 'Draft dates — publish to go live' : `${year} schedule · published`}
          valueClass={scheduledToday ? THEME_STYLES[scheduledToday].text : 'text-slate-300'}
        />
        <StatCard
          label="Published"
          value={version > 0 ? `v${version}` : 'Built-in defaults'}
          detail={
            dirty
              ? 'Unsaved changes on this calendar'
              : loading
                ? 'Checking global settings…'
                : 'World settings in sync'
          }
          valueClass={dirty ? 'text-amber-300' : 'text-white'}
        />
        <StatCard
          label="Overlaps"
          value={`${overlapDays} day${overlapDays === 1 ? '' : 's'}`}
          detail={`${year} · when windows overlap, the first enabled theme wins`}
          valueClass={overlapDays > 0 ? 'text-amber-300' : 'text-emerald-300'}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
        <section className="h-fit rounded-xl border border-slate-700 bg-slate-800 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Theme windows</h3>
            <button
              type="button"
              onClick={() => {
                setSchedule(getDefaultHolidaySchedule());
                setNotice(null);
              }}
              className="rounded-md border border-slate-600 px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-slate-500 hover:bg-slate-700"
            >
              Reset dates
            </button>
          </div>

          <div className="mt-3 space-y-2">
            {schedule.windows.map((window) => {
              const meta = HOLIDAY_THEME_META[window.theme];
              const style = THEME_STYLES[window.theme];
              const selected = window.theme === selectedTheme;
              const live = effectiveToday === window.theme;
              return (
                <div
                  key={window.theme}
                  className={`rounded-lg border p-3 transition-colors ${
                    selected ? style.card : 'border-slate-700 bg-slate-900/40'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTheme(window.theme);
                        setEndpoint('start');
                      }}
                      aria-pressed={selected}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${style.dot}`} />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-100">
                        {meta.emoji} {meta.label}
                      </span>
                      {live && (
                        <span className="shrink-0 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-300">
                          live
                        </span>
                      )}
                    </button>
                    <input
                      type="checkbox"
                      checked={window.enabled}
                      onChange={(event) => updateWindow(window.theme, { enabled: event.target.checked })}
                      aria-label={`Enable ${meta.label} theme`}
                      className="h-3.5 w-3.5 shrink-0 accent-cyan-400"
                    />
                  </div>
                  <p
                    className={`mt-1.5 font-mono text-[11px] ${
                      window.enabled ? style.text : 'text-slate-600 line-through'
                    }`}
                  >
                    {describeHolidayWindow(window)}
                    {window.start > window.end ? ' · wraps year end' : ''}
                  </p>
                </div>
              );
            })}
          </div>

          <p className="mt-4 border-t border-slate-700 pt-3 text-[11px] leading-relaxed text-slate-500">
            Windows repeat annually. A stop date before the start wraps over New Year
            (Dec 26 → Jan 1). When windows overlap, the first enabled theme in this list wins.
          </p>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 px-4 py-3">
            <div>
              <h3 className="text-sm font-semibold text-white">
                {selectedMeta.emoji} {selectedMeta.label}
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {describeHolidayWindow(selectedWindow)}
                {wrapsYear ? ' · wraps year end' : ''}
                {' · '}
                {selectedWindow.enabled ? 'enabled' : 'disabled'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Which end of the window to set"
                className="inline-flex overflow-hidden rounded-lg border border-slate-600"
              >
                {(['start', 'end'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setEndpoint(value)}
                    aria-pressed={endpoint === value}
                    className={`px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      endpoint === value
                        ? 'bg-cyan-400/15 text-cyan-100'
                        : 'text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                    }`}
                  >
                    Set {value === 'start' ? 'start' : 'stop'}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setYear((value) => value - 1)}
                  aria-label="Previous year"
                  className="grid h-7 w-7 place-items-center rounded-md border border-slate-600 text-sm text-slate-300 transition-colors hover:bg-slate-700"
                >
                  ‹
                </button>
                <span className="min-w-[4.5rem] text-center font-mono text-xs text-slate-200">
                  {year}
                </span>
                <button
                  type="button"
                  onClick={() => setYear((value) => value + 1)}
                  aria-label="Next year"
                  className="grid h-7 w-7 place-items-center rounded-md border border-slate-600 text-sm text-slate-300 transition-colors hover:bg-slate-700"
                >
                  ›
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/60 px-4 py-2">
            <p className="text-[11px] text-slate-400">
              Click a day to set the{' '}
              <span className="font-semibold text-slate-200">
                {endpoint === 'start' ? 'start' : 'stop'}
              </span>{' '}
              for {selectedMeta.label}.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {(['halloween', 'thanksgiving', 'christmas', 'nye'] as HolidayThemeId[]).map((theme) => (
                <span key={theme} className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                  <span className={`h-2 w-2 rounded-full ${THEME_STYLES[theme].dot}`} />
                  {HOLIDAY_THEME_META[theme].label}
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                <span className="h-2.5 w-2.5 rounded border border-cyan-300/90" />
                Today
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {months.map((month) => (
              <div key={month.label} className="rounded-lg border border-slate-700/70 bg-slate-900/40 p-3">
                <p className="mb-2 text-xs font-semibold text-slate-300">{month.label}</p>
                <div className="grid grid-cols-7 gap-0.5">
                  {WEEKDAY_INITIALS.map((initial, index) => (
                    <span
                      key={`${month.label}-weekday-${index}`}
                      className="pb-1 text-center text-[9px] font-semibold uppercase tracking-wide text-slate-600"
                      aria-hidden="true"
                    >
                      {initial}
                    </span>
                  ))}
                  {month.cells.map((monthDay, index) => {
                    if (!monthDay) {
                      return <span key={`${month.label}-blank-${index}`} aria-hidden="true" />;
                    }
                    const dayTheme = getHolidayThemeForMonthDay(monthDay, schedule);
                    const style = dayTheme ? THEME_STYLES[dayTheme] : null;
                    const isSelectedThemeDay = dayTheme === selectedTheme;
                    const isEndpoint =
                      monthDay === selectedWindow.start || monthDay === selectedWindow.end;
                    const isToday = viewingCurrentYear && monthDay === todayMonthDay;
                    const dayNumber = Number(monthDay.slice(3));
                    const labelParts = [`${month.label} ${dayNumber}`];
                    if (dayTheme) labelParts.push(HOLIDAY_THEME_META[dayTheme].label);
                    if (monthDay === selectedWindow.start) labelParts.push('start');
                    if (monthDay === selectedWindow.end) labelParts.push('stop');
                    const className = [
                      'relative grid h-6 place-items-center rounded border text-[10px] font-medium transition-colors',
                      style
                        ? isSelectedThemeDay
                          ? style.selectedDay
                          : style.day
                        : 'border-transparent text-slate-500 hover:border-slate-600 hover:bg-slate-700/40 hover:text-slate-200',
                      isEndpoint ? 'ring-1 ring-inset ring-white/70' : '',
                      isToday ? 'outline outline-1 outline-offset-1 outline-cyan-300/90' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <button
                        key={monthDay}
                        type="button"
                        onClick={() => handleDayClick(monthDay)}
                        title={labelParts.join(' · ')}
                        aria-label={labelParts.join(', ')}
                        className={className}
                      >
                        {dayNumber}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <p className="border-t border-slate-700 bg-slate-900/40 px-4 py-2.5 text-[11px] text-slate-500">
            The calendar is an annual preview; editing a day changes every year. Publishing updates
            Global Settings and the local fallback used before settings load.
          </p>
        </section>
      </div>
    </div>
  );
};

export default DevOpsHolidayCalendarPanel;
