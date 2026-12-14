// Pulls the next week of showtimes for AMC theaters into Postgres, from Google's showtimes box via
// SerpApi (one search per theater covers about 7 days).
//
// Which theaters: the ones marked always_sync (the Manhattan eight) plus any theater someone chose
// in the app in the last 7 days (theaters.picked_at). Each is searched at most once every 36 hours.
// pg_cron calls this hourly (cheap when nothing is due), and note_theater_pick() calls it with
// {"theater": "<provider_id>"} the first time someone picks a theater, so its times show up in a minute.
//
// SerpApi's free plan is 250 searches a month. Searches are counted in showtime_syncs; picked theaters
// stop being searched once the month's budget (SERPAPI_MONTHLY_BUDGET, default 240) minus what the
// always_sync theaters still need this month is spent. {"force": true} ignores the 36 hours (not the budget).
//
// Secrets (supabase secrets set ...): SERPAPI_KEY, TMDB_READ_ACCESS_TOKEN, CRON_SECRET.
// Deploy with --no-verify-jwt: callers authenticate with CRON_SECRET instead.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { DEFAULT_TZ, normTitle, parseShowtimes, type SerpDay } from './parse.ts';
import { findMovie } from './tmdb.ts';

const SKIP_IF_SYNCED_WITHIN_H = 36;
const PICKED_WITHIN_DAYS = 7;
const MAX_PER_RUN = 12; // keeps a run well inside the Edge Function's time limit
const MONTHLY_BUDGET = Number(Deno.env.get('SERPAPI_MONTHLY_BUDGET') ?? 240);

type Theater = {
  id: string; provider_id: string; name: string; city: string | null; state: string | null; tz: string | null;
  ticket_url: string | null; always_sync: boolean; picked_at: string | null;
};

async function serpShowtimes(t: Theater): Promise<SerpDay[] | undefined> {
  const url = new URL('https://serpapi.com/search.json');
  const place = t.city && t.state ? ` ${t.city} ${t.state}` : '';
  url.search = new URLSearchParams({
    engine: 'google', q: `${t.name}${place} showtimes`, hl: 'en', gl: 'us',
    ...(place ? {} : { location: 'New York, New York, United States' }),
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
    return data as NonNullable<T>;
  };

  try {
    const cols = 'id, provider_id, name, city, state, tz, ticket_url, always_sync, picked_at';
    const pickedSince = new Date(Date.now() - PICKED_WITHIN_DAYS * 86_400_000).toISOString();
    let theaters: Theater[] = opts.theater
      ? must(await admin.from('theaters').select(cols).eq('provider_id', opts.theater))
      : must(await admin.from('theaters').select(cols).or(`always_sync.eq.true,picked_at.gt.${pickedSince}`));

    // Last good sync per theater: skip recent ones, and do never-synced (someone is waiting) then oldest first.
    const since = new Date(Date.now() - SKIP_IF_SYNCED_WITHIN_H * 3_600_000).toISOString();
    const lastOk = new Map<string, string>();
    const ids = theaters.map((t) => t.id);
    for (let i = 0; i < ids.length; i += 200) {
      for (const r of must(await admin.from('showtime_syncs').select('theater_id, ran_at').eq('ok', true)
        .in('theater_id', ids.slice(i, i + 200)).order('ran_at', { ascending: false }).limit(2000))) {
        if (!lastOk.has(r.theater_id)) lastOk.set(r.theater_id, r.ran_at);
      }
    }
    if (!opts.force) theaters = theaters.filter((t) => !(lastOk.get(t.id)! > since));
    theaters.sort((a, b) => (lastOk.get(a.id) ?? '').localeCompare(lastOk.get(b.id) ?? '') || a.name.localeCompare(b.name));

    // Monthly budget. The always_sync theaters each need about one search every 2 days for the rest of
    // the month; picked theaters only get what's left over.
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    const { count } = await admin.from('showtime_syncs').select('id', { count: 'exact', head: true }).gte('ran_at', monthStart);
    let used = count ?? 0;
    const daysLeft = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate() - now.getUTCDate() + 1;
    const { count: alwaysCount } = await admin.from('theaters').select('id', { count: 'exact', head: true }).eq('always_sync', true);
    const reserve = (alwaysCount ?? 0) * Math.ceil(daysLeft / 2);
    const skipped: string[] = [];
    const later: string[] = [];
    theaters = theaters.filter((t) => {
      if (!(t.always_sync ? used < MONTHLY_BUDGET : used + reserve < MONTHLY_BUDGET)) return void skipped.push(t.name), false;
      if (used - (count ?? 0) >= MAX_PER_RUN) return void later.push(t.name), false;
      used++;
      return true;
    });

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
        const parsed = parseShowtimes(await serpShowtimes(t), fetchedAt, new Date(fetchedAt.getTime() + 5 * 60_000), t.tz ?? DEFAULT_TZ);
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
    const listed = failed || !theaters.length ? null : must(await admin.rpc('refresh_movie_list'));

    return Response.json({
      theaters: report, unmatched: [...unmatched.values()], films_listed: listed,
      searches_this_month: used, over_budget: skipped, next_run: later,
    });
  } catch (e) {
    return new Response(e instanceof Error ? e.message : String(e), { status: 500 });
  }
});
