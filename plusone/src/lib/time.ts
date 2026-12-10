// Every theatre is in New York, so all times and day boundaries use New York time,
// whatever time zone the phone is set to.
const TZ = 'America/New_York';

const dayKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const weekdayFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' });
const monthDayFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });

/** "2026-12-09" in New York. */
export const nyDayKey = (d: Date | string) => dayKeyFmt.format(new Date(d));

/** "7:15pm" */
export const showTime = (iso: string) => timeFmt.format(new Date(iso)).replace(' ', '').toLowerCase();

export type Day = { key: string; label: string; date: string };

/** Today plus the next `count - 1` days, labelled like the prototype: Today, Tomorrow, Fri… */
export function upcomingDays(count = 5, now = new Date()): Day[] {
  const out: Day[] = [];
  const [y, m, dd] = nyDayKey(now).split('-').map(Number);
  for (let i = 0; i < count; i++) {
    // 17:00 UTC is midday in New York in both EST and EDT, so stepping by calendar day never skips one.
    const d = new Date(Date.UTC(y, m - 1, dd + i, 17));
    out.push({
      key: nyDayKey(d),
      label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : weekdayFmt.format(d),
      date: monthDayFmt.format(d),
    });
  }
  return out;
}

/** "Today 7:15pm", "Tomorrow 4:30pm", "Fri 9:45pm" */
export function whenLabel(iso: string, now = new Date()) {
  const key = nyDayKey(iso);
  const day = upcomingDays(7, now).find((d) => d.key === key);
  return `${day ? day.label : monthDayFmt.format(new Date(iso))} ${showTime(iso)}`;
}

export const runtime = (min: number | null) => (min ? `${Math.floor(min / 60)} hr ${min % 60} min` : '');

/** The instant whose New York wall-clock time is h:m on `dayKey` (handles EST/EDT). */
export function nyWallTime(dayKey: string, h: number, m: number) {
  const [y, mo, d] = dayKey.split('-').map(Number);
  for (const offset of [5, 4]) {
    const t = new Date(Date.UTC(y, mo - 1, d, h + offset, m));
    const parts = wallFmt.formatToParts(t);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value) % 24;
    if (get('hour') === h && get('minute') === m && nyDayKey(t) === dayKey) return t;
  }
  return new Date(Date.UTC(y, mo - 1, d, h + 5, m));
}
const wallFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });

/** [start, end) of a New York day as ISO strings, for range queries. */
export function nyDayRange(dayKey: string): [string, string] {
  const [y, mo, d] = dayKey.split('-').map(Number);
  const next = new Date(Date.UTC(y, mo - 1, d + 1, 17));
  return [nyWallTime(dayKey, 0, 0).toISOString(), nyWallTime(nyDayKey(next), 0, 0).toISOString()];
}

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
