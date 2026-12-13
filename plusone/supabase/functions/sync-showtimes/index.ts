// Pulls the next week of showtimes for PlusOne's AMC theaters into Postgres, from Google's
// showtimes box via SerpApi (one search per theater covers about 7 days).
//
// Runs every other day from pg_cron (see README, "Real showtimes"). SerpApi's free plan is 250
// searches a month: 8 theaters every 2 days is about 120. A theater synced in the last 36 hours is
// skipped, so extra calls don't burn searches; POST {"force": true} to sync anyway, or
// {"theater": "amc-empire-25"} to sync one.
//
// Secrets (supabase secrets set ...): SERPAPI_KEY, TMDB_READ_ACCESS_TOKEN, CRON_SECRET.
// Deploy with --no-verify-jwt: callers authenticate with CRON_SECRET instead.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { normTitle, parseShowtimes, type SerpDay } from './parse.ts';
import { findMovie } from './tmdb.ts';

const SKIP_IF_SYNCED_WITHIN_H = 36;

async function serpShowtimes(theaterName: string): Promise<SerpDay[] | undefined> {
  const url = new URL('https://serpapi.com/search.json');
  url.search = new URLSearchParams({
    engine: 'google', q: `${theaterName} showtimes`, location: 'New York, New York, United States', hl: 'en', gl: 'us',
    api_key: Deno.env.get('SERPAPI_KEY') ?? '',
  }).toString();
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) throw new Error(`SerpApi: ${body.error ?? `HTTP ${res.status}`}`);
  return body.showtimes;
}

async function tmdb(path: string) {
  const res = await fetch(`https://api.themoviedb.org/3${path}`, {
    headers: { Authorization: `Bearer ${Deno.env.get('TMDB_READ_ACCESS_TOKEN')}`, accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`TMDB ${path.split('?')[0]}: HTTP ${res.status}`);
  return res.json();
}

Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${Deno.env.get('CRON_SECRET')}`) {
    return new Response('unauthorized', { status: 401 });
  }
  const opts: { force?: boolean; theater?: string } = await req.json().catch(() => ({}));
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const must = <T>({ data, error }: { data: T; error: { message: string } | null }) => {
    if (error) throw new Error(error.message);
    return data;
  };

  try {
    let theaters = must(await admin.from('theaters').select('id, provider_id, name, ticket_url').order('name'));
    if (opts.theater) theaters = theaters.filter((t) => t.provider_id === opts.theater);
    if (!opts.force) {
      const since = new Date(Date.now() - SKIP_IF_SYNCED_WITHIN_H * 3_600_000).toISOString();
      const recent = must(await admin.from('showtime_syncs').select('theater_id').eq('ok', true).gt('ran_at', since));
      const done = new Set(recent.map((r) => r.theater_id));
      theaters = theaters.filter((t) => !done.has(t.id));
    }

    // Films we already know, by normalized title, so TMDB is only asked about new ones.
    const known = new Map<string, string>();
    for (const m of must(await admin.from('movies').select('id, title'))) known.set(normTitle(m.title), m.id);
    const unmatched = new Map<string, string>(); // normalized → as Google wrote it
    const movieFor = async (title: string) => {
      const key = normTitle(title);
      if (known.has(key)) return known.get(key)!;
      if (unmatched.has(key)) return null;
      const row = await findMovie(tmdb, title).catch((e) => (console.error(e), null));
      if (!row) {
        unmatched.set(key, title);
        return null;
      }
      const { id } = must(await admin.from('movies').upsert(row, { onConflict: 'provider_id' }).select('id').single());
      known.set(key, id);
      known.set(normTitle(row.title), id);
      return id;
    };

    const report: Record<string, unknown> = {};
    for (const t of theaters) {
      const fetchedAt = new Date();
      try {
        const parsed = parseShowtimes(await serpShowtimes(t.name), fetchedAt, new Date(fetchedAt.getTime() + 5 * 60_000));
        // One row per film, theater and minute (the database's rule); two formats at the same minute share it.
        const slots = new Map<string, Record<string, unknown>>();
        for (const p of parsed) {
          const movieId = await movieFor(p.title);
          if (!movieId) continue;
          const startsAt = p.startsAt.toISOString();
          const key = `${movieId} ${startsAt}`;
          const prev = slots.get(key);
          if (prev) {
            if (!String(prev.format).split(' / ').includes(p.format)) prev.format = `${prev.format} / ${p.format}`;
            continue;
          }
          slots.set(key, {
            provider_id: `serp-${t.provider_id}-${movieId}-${startsAt}`, movie_id: movieId, theater_id: t.id,
            starts_at: startsAt, format: p.format, purchase_url: t.ticket_url, is_sold_out: false, source: 'provider',
          });
        }
        const rows = [...slots.values()];
        const saved = rows.length
          ? must(await admin.from('showtimes').upsert(rows, { onConflict: 'movie_id,theater_id,starts_at' }).select('id'))
          : [];
        // Times AMC dropped (in the days this search covered) go too, unless a group is already on them.
        if (rows.length) {
          const times = rows.map((r) => r.starts_at as string).sort();
          must(await admin.rpc('prune_provider_showtimes', {
            p_theater_id: t.id, p_keep: saved.map((r) => r.id), p_from: times[0], p_to: times.at(-1),
          }));
        }
        must(await admin.from('showtime_syncs').insert({ theater_id: t.id, ok: rows.length > 0, showtimes: rows.length,
          error: rows.length ? null : 'no showtimes in the search result' }));
        report[t.name] = rows.length;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        await admin.from('showtime_syncs').insert({ theater_id: t.id, ok: false, showtimes: 0, error: message.slice(0, 500) });
        report[t.name] = `error: ${message}`;
      }
    }

    // The film list follows the showtimes (most showtimes first). Only after a clean run, so a
    // failed search never hides films.
    const failed = Object.values(report).some((v) => typeof v === 'string');
    const listed = failed ? null : must(await admin.rpc('refresh_movie_list'));

    return Response.json({ theaters: report, unmatched: [...unmatched.values()], films_listed: listed });
  } catch (e) {
    return new Response(e instanceof Error ? e.message : String(e), { status: 500 });
  }
});
