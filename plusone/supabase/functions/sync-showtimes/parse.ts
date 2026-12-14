// Turns a SerpApi Google search for "<theater> showtimes" into plain showtimes.
// No Deno or Node APIs here, so it runs in the Edge Function and in `node --test`.
//
// SerpApi's `showtimes` field, for a theater search, looks like:
//   [{ day: "Tomorrow", movies: [{ name: "The Debut", showing: [{ type: "Dolby Cinema", time: ["10:00am", ...] }] }] },
//    { day: "Mon", movies: [...] }, ...]
// Google labels the first two days "Today" / "Tomorrow" and the rest by weekday, up to a week out.

export type SerpShowing = { type?: string; time?: string[] };
export type SerpDay = { day?: string; movies?: { name?: string; showing?: SerpShowing[] }[] };

export type ParsedShowtime = {
  /** The film's name with format suffixes removed ("Project Hail Mary 70MM" → "Project Hail Mary"). */
  title: string;
  /** "Standard", "IMAX", "Dolby Cinema", "IMAX 70mm"… */
  format: string;
  startsAt: Date;
};

export const DEFAULT_TZ = 'America/New_York';

const fmts = new Map<string, { day: Intl.DateTimeFormat; weekday: Intl.DateTimeFormat; wall: Intl.DateTimeFormat }>();
function fmt(tz: string) {
  let f = fmts.get(tz);
  if (!f) {
    f = {
      day: new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }),
      weekday: new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }),
      wall: new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }),
    };
    fmts.set(tz, f);
  }
  return f;
}

/** "2026-12-13" in the theater's time zone. */
export const localDayKey = (d: Date, tz = DEFAULT_TZ) => fmt(tz).day.format(d);

/** Mid-day (20:00 UTC: 3pm Eastern, 10am Hawaii) `offset` days after `from`'s local date. */
function midday(from: Date, offset: number, tz: string) {
  const [y, m, d] = localDayKey(from, tz).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset, 20));
}

/** The instant whose wall-clock time in `tz` is h:m on `dayKey` (handles daylight saving). Mirrors src/lib/time.ts. */
export function localWallTime(dayKey: string, h: number, m: number, tz = DEFAULT_TZ) {
  const [y, mo, d] = dayKey.split('-').map(Number);
  // US zones are 4 (EDT) to 10 (Hawaii) hours behind UTC.
  for (let offset = 4; offset <= 11; offset++) {
    const t = new Date(Date.UTC(y, mo - 1, d, h + offset, m));
    const parts = fmt(tz).wall.formatToParts(t);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value) % 24;
    if (get('hour') === h && get('minute') === m && localDayKey(t, tz) === dayKey) return t;
  }
  return new Date(Date.UTC(y, mo - 1, d, h + 5, m));
}

/** Day labels → local date keys, counted from when the search ran. Unknown labels are dropped. */
export function dayKeys(labels: string[], fetchedAt: Date, tz = DEFAULT_TZ): (string | null)[] {
  const relative = labels.some((l) => /^(today|tomorrow)\b/i.test(l.trim()));
  return labels.map((raw) => {
    const label = raw.trim().toLowerCase();
    if (label.startsWith('today')) return localDayKey(midday(fetchedAt, 0, tz), tz);
    if (label.startsWith('tomorrow')) return localDayKey(midday(fetchedAt, 1, tz), tz);
    const wd = label.slice(0, 3);
    // With Today/Tomorrow present, weekday names mean 2–7 days out; otherwise the next one (0–6).
    const [from, to] = relative ? [2, 7] : [0, 6];
    for (let i = from; i <= to; i++) {
      const d = midday(fetchedAt, i, tz);
      if (fmt(tz).weekday.format(d).toLowerCase() === wd) return localDayKey(d, tz);
    }
    return null;
  });
}

/** "9:00am", "12:30 PM", "9pm" → [hour, minute]; null if it isn't a time. */
export function parseClock(raw: string): [number, number] | null {
  const m = raw.trim().toLowerCase().replace(/\s+/g, '').replace(/\./g, '').match(/^(\d{1,2})(?::(\d{2}))?(am|pm|a|p)$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h < 1 || h > 12 || min > 59) return null;
  if (m[3][0] === 'a') h = h === 12 ? 0 : h;
  else h = h === 12 ? 12 : h + 12;
  return [h, min];
}

// Trailing bits Google adds to one film's name for special presentations.
const SUFFIXES: [RegExp, string][] = [
  [/\s*[-–:]\s*the imax 70mm experience$/i, 'IMAX 70mm'],
  [/\s*[-–:]\s*the imax experience$/i, 'IMAX'],
  [/\s*\(?\bimax 70mm\)?$/i, 'IMAX 70mm'],
  [/\s*\(?\b70\s?mm\)?$/i, '70mm'],
  [/\s*\(?\b35\s?mm\)?$/i, '35mm'],
  [/\s*\(?\bin imax\)?$/i, 'IMAX'],
  [/\s*\(imax\)$/i, 'IMAX'],
  // "25 Anniversary", "80th Anniversary": a re-release of the same film, no special format.
  [/\s*[-–:]?\s*\(?\d+(st|nd|rd|th)?\s+anniversary(\s+(edition|re-?release))?\)?$/i, ''],
  [/\s*\(?\b3d\)?$/i, '3D'],
];

/** Splits "Project Hail Mary 70MM" into the film's name and the presentation it names. */
export function splitTitle(name: string): { title: string; extra: string | null } {
  let title = name.trim();
  let extra: string | null = null;
  for (const [re, label] of SUFFIXES) {
    if (re.test(title)) {
      title = title.replace(re, '').trim();
      extra = label || null;
      break;
    }
  }
  return { title, extra };
}

/** "(70mm)" → "70mm", "IMAX (70mm)" → "IMAX 70mm"; adds the name's suffix when the type doesn't already say it. */
export function formatLabel(type: string | undefined, extra: string | null) {
  let f = (type ?? '').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim() || 'Standard';
  if (extra) {
    if (f === 'Standard') f = extra;
    else if (!f.toLowerCase().includes(extra.toLowerCase())) f = extra.toLowerCase().includes(f.toLowerCase()) ? extra : `${f} ${extra}`;
  }
  return f;
}

/** For matching names across Google and TMDB: lower case, no accents, punctuation or extra spaces. */
export const normTitle = (s: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

/** Every showtime in the search result, after `notBefore`. Times are the theater's local times (`tz`). */
export function parseShowtimes(days: SerpDay[] | undefined, fetchedAt: Date, notBefore = fetchedAt, tz = DEFAULT_TZ): ParsedShowtime[] {
  if (!Array.isArray(days)) return [];
  const keys = dayKeys(days.map((d) => d.day ?? ''), fetchedAt, tz);
  const out: ParsedShowtime[] = [];
  days.forEach((day, i) => {
    const key = keys[i];
    if (!key) return;
    for (const movie of day.movies ?? []) {
      if (!movie.name) continue;
      const { title, extra } = splitTitle(movie.name);
      for (const showing of movie.showing ?? []) {
        const format = formatLabel(showing.type, extra);
        for (const t of showing.time ?? []) {
          const hm = parseClock(t);
          if (!hm) continue;
          // Shows listed after midnight (12:15am) belong to the night they're listed under.
          const dayKey = hm[0] < 4 ? localDayKey(midday(localWallTime(key, 12, 0, tz), 1, tz), tz) : key;
          const startsAt = localWallTime(dayKey, hm[0], hm[1], tz);
          if (startsAt > notBefore) out.push({ title, format, startsAt });
        }
      }
    }
  });
  return out;
}
