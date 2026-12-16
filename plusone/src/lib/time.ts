// Times show in the theater's own time zone, whatever the phone is set to. Day chips ("Today",
// "Tomorrow", "Fri") use the time zone of the area you picked (setHomeTz, from your nearest
// theater); every function takes an explicit `tz` to use a theater's instead.
const NY = 'America/New_York';
let homeTz = NY;
/** Called when your ZIP's nearest theater is known. */
export const setHomeTz = (tz: string | null | undefined) => { homeTz = tz || NY; };
export const getHomeTz = () => homeTz;

type Fmts = { day: Intl.DateTimeFormat; time: Intl.DateTimeFormat; weekday: Intl.DateTimeFormat; monthDay: Intl.DateTimeFormat; wall: Intl.DateTimeFormat; zone: Intl.DateTimeFormat };
const cache = new Map<string, Fmts>();
function fmt(tz = homeTz): Fmts {
  let f = cache.get(tz);
  if (!f) {
    f = {
      day: new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }),
      time: new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }),
      weekday: new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }),
      monthDay: new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric' }),
      wall: new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }),
      zone: new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }),
    };
    cache.set(tz, f);
  }
  return f;
}

/** "2026-12-09" in `tz` (default: your area). */
export const dayKey = (d: Date | string, tz?: string) => fmt(tz).day.format(new Date(d));
/** @deprecated name kept for older call sites; same as dayKey. */
export const nyDayKey = dayKey;

/**
 * Showtimes before 4am belong to the night before, like AMC's listings: a 2:00am show on Saturday
 * is Friday's late show. `showDayKey` is the day a showtime (or "now") is listed under.
 */
export const LATE_NIGHT_END_H = 4;
const LATE_MS = LATE_NIGHT_END_H * 3_600_000;
export const showDayKey = (d: Date | string, tz?: string) => dayKey(new Date(new Date(d).getTime() - LATE_MS), tz);
/** A showtime in the small hours (shown under the day before). */
export const isLateShow = (iso: string, tz?: string) => fmtHour(iso, tz) < LATE_NIGHT_END_H;
const fmtHour = (iso: string, tz?: string) =>
  Number(fmt(tz).wall.formatToParts(new Date(iso)).find((p) => p.type === 'hour')?.value) % 24;

/** "7:15pm" in `tz`. */
export const showTime = (iso: string, tz?: string) => fmt(tz).time.format(new Date(iso)).replace(' ', '').toLowerCase();

/** "CST", "PST": shown next to a time when the theater isn't in your area's time zone. */
export function zoneSuffix(iso: string, tz?: string | null) {
  if (!tz || tz === homeTz) return '';
  const name = fmt(tz).zone.formatToParts(new Date(iso)).find((p) => p.type === 'timeZoneName')?.value;
  return name ? ` ${name}` : '';
}

export type Day = { key: string; label: string; date: string };

/** Today plus the next `count - 1` days: Today, Tomorrow, Fri… ("Today" stays the evening before until 4am.) */
export function upcomingDays(count = 5, now = new Date(), tz?: string): Day[] {
  const out: Day[] = [];
  const f = fmt(tz);
  const [y, m, dd] = showDayKey(now, tz).split('-').map(Number);
  for (let i = 0; i < count; i++) {
    // 20:00 UTC is mid-day in every US time zone, so stepping by calendar day never skips one.
    const d = new Date(Date.UTC(y, m - 1, dd + i, 20));
    out.push({
      key: dayKey(d, tz),
      label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : f.weekday.format(d),
      date: f.monthDay.format(d),
    });
  }
  return out;
}

/**
 * "Today 7:15pm", "Tomorrow 4:30pm", "Fri 9:45pm" (and "CST" when the theater is in another time zone).
 * Late shows read as the night they belong to: "Tonight 1:30am", "Fri night 2:00am".
 */
export function whenLabel(iso: string, now = new Date(), tz?: string | null) {
  const z = tz ?? undefined;
  const key = showDayKey(iso, z);
  const day = upcomingDays(7, now, z).find((d) => d.key === key);
  const name = day ? day.label : fmt(z).monthDay.format(new Date(new Date(iso).getTime() - LATE_MS));
  const label = !isLateShow(iso, z) ? name : name === 'Today' ? 'Tonight' : `${name} night`;
  return `${label} ${showTime(iso, z)}${zoneSuffix(iso, tz)}`;
}

export const runtime = (min: number | null) => (min ? `${Math.floor(min / 60)} hr ${min % 60} min` : '');

/** The instant whose wall-clock time in `tz` is h:m on `dayKey` (handles daylight saving). */
export function wallTime(key: string, h: number, m: number, tz?: string) {
  const [y, mo, d] = key.split('-').map(Number);
  const f = fmt(tz);
  // US time zones are 4 (EDT) to 10 (Hawaii) hours behind UTC.
  for (let offset = 4; offset <= 11; offset++) {
    const t = new Date(Date.UTC(y, mo - 1, d, h + offset, m));
    const parts = f.wall.formatToParts(t);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value) % 24;
    if (get('hour') === h && get('minute') === m && dayKey(t, tz) === key) return t;
  }
  return new Date(Date.UTC(y, mo - 1, d, h + 5, m));
}
/** @deprecated same as wallTime. */
export const nyWallTime = wallTime;

/** The day after `key` ("2026-12-31" → "2027-01-01"). */
export function nextDayKey(key: string, tz?: string) {
  const [y, mo, d] = key.split('-').map(Number);
  return dayKey(new Date(Date.UTC(y, mo - 1, d + 1, 20)), tz);
}

/** [start, end) of a listing day in `tz` (4am to 4am, see showDayKey) as ISO strings, for range queries. */
export function dayRange(key: string, tz?: string): [string, string] {
  return [wallTime(key, LATE_NIGHT_END_H, 0, tz).toISOString(), wallTime(nextDayKey(key, tz), LATE_NIGHT_END_H, 0, tz).toISOString()];
}

/** The instant of h:m on a listing day: before 4am means the early hours after it (a late show). */
export function showWallTime(key: string, h: number, m: number, tz?: string) {
  return wallTime(h < LATE_NIGHT_END_H ? nextDayKey(key, tz) : key, h, m, tz);
}
export const nyDayRange = dayRange;

/**
 * A showtime typed by a person: "7:30pm", "7:30 PM", "19:30", "730p", "7". Without am/pm,
 * 1–11 means pm (evening shows are the norm; type "am" for a morning show). Returns [hour, minute] or null.
 */
export function parseShowTime(raw: string): [number, number] | null {
  const m = raw.trim().toLowerCase().replace(/\s+/g, '').replace(/\./g, '')
    .match(/^(\d{1,2})(?::?(\d{2}))?(a|am|p|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (min > 59) return null;
  const ap = m[3]?.[0];
  if (ap) {
    if (h < 1 || h > 12) return null;
    if (ap === 'a') h = h === 12 ? 0 : h;
    else h = h === 12 ? 12 : h + 12;
  } else if (h >= 1 && h <= 11) {
    h += 12;
  } else if (h > 23) {
    return null;
  }
  return [h, min];
}

/** When a chat message was sent, short, in the device's own time zone: "7:42pm", "Yesterday", "Tue", "Dec 3". */
export function chatTime(iso: string, now = new Date()) {
  const d = new Date(iso);
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (days <= 0) return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase();
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString('en-US', { weekday: 'short' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
