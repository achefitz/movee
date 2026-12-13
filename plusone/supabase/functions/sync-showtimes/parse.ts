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

const TZ = 'America/New_York';
const dayKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const weekdayFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' });
const wallFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });

/** "2026-12-13" in New York. */
export const nyDayKey = (d: Date) => dayKeyFmt.format(d);

/** Midday in New York `offset` days after `from`'s New York date. */
function nyNoon(from: Date, offset: number) {
  const [y, m, d] = nyDayKey(from).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset, 17));
}

/** The instant whose New York wall-clock time is h:m on `dayKey` (handles EST/EDT). Mirrors src/lib/time.ts. */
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

/** Day labels → New York date keys, counted from when the search ran. Unknown labels are dropped. */
export function dayKeys(labels: string[], fetchedAt: Date): (string | null)[] {
  const relative = labels.some((l) => /^(today|tomorrow)\b/i.test(l.trim()));
  return labels.map((raw) => {
    const label = raw.trim().toLowerCase();
    if (label.startsWith('today')) return nyDayKey(nyNoon(fetchedAt, 0));
    if (label.startsWith('tomorrow')) return nyDayKey(nyNoon(fetchedAt, 1));
    const wd = label.slice(0, 3);
    // With Today/Tomorrow present, weekday names mean 2–7 days out; otherwise the next one (0–6).
    const [from, to] = relative ? [2, 7] : [0, 6];
    for (let i = from; i <= to; i++) {
      const d = nyNoon(fetchedAt, i);
      if (weekdayFmt.format(d).toLowerCase() === wd) return nyDayKey(d);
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

/** Every showtime in the search result, after `notBefore`. */
export function parseShowtimes(days: SerpDay[] | undefined, fetchedAt: Date, notBefore = fetchedAt): ParsedShowtime[] {
  if (!Array.isArray(days)) return [];
  const keys = dayKeys(days.map((d) => d.day ?? ''), fetchedAt);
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
          const dayKey = hm[0] < 4 ? nyDayKey(nyNoon(nyWallTime(key, 12, 0), 1)) : key;
          const startsAt = nyWallTime(dayKey, hm[0], hm[1]);
          if (startsAt > notBefore) out.push({ title, format, startsAt });
        }
      }
    }
  });
  return out;
}
