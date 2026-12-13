// Finds the TMDB film for a name Google lists at a theater, and builds its `movies` row.
// No Deno or Node APIs here; `fetchJson` is passed in.
import { normTitle } from './parse.ts';

export type FetchJson = (path: string) => Promise<any>;

export type MovieRow = {
  provider_id: string; title: string; genre: string | null; mpaa_rating: string | null; runtime_min: number | null;
  poster_url: string | null; backdrop_url: string | null; is_rerelease: boolean; color_a: string; color_b: string;
  release_date: string | null; in_theaters: true;
};

type SearchHit = { id: number; title: string; original_title?: string; release_date?: string; popularity?: number; poster_path?: string | null; adult?: boolean };

const DAY = 86_400_000;

/**
 * The best TMDB search result for `name`: same title (ignoring case and punctuation), preferring a
 * film released in the last two years or coming soon (so "The Cat in the Hat" is this year's), then
 * the most popular (so a re-release of an old classic still matches). Null when nothing fits.
 */
export function pickMatch(name: string, hits: SearchHit[], now = new Date()): SearchHit | null {
  const want = normTitle(name);
  const usable = hits.filter((h) => !h.adult);
  const same = usable.filter((h) => normTitle(h.title) === want || (h.original_title && normTitle(h.original_title) === want));
  const recent = (h: SearchHit) => {
    if (!h.release_date) return false;
    const age = (now.getTime() - new Date(h.release_date).getTime()) / DAY;
    return age < 730 && age > -120;
  };
  const byPopularity = (a: SearchHit, b: SearchHit) => (b.popularity ?? 0) - (a.popularity ?? 0);
  if (same.length) {
    // A recent film wins unless it's obscure next to the best-known one with that title
    // (a 2026 "The Cat in the Hat" beats 2003's; a tiny recent "Moulin Rouge" loses to 2001's).
    const top = [...same].sort(byPopularity)[0];
    const fresh = same.filter(recent).sort(byPopularity)[0];
    if (fresh && (fresh.popularity ?? 0) >= 0.3 * (top.popularity ?? 0)) return fresh;
    // Only an old, obscure film has the name, and the search's best recent result is far better
    // known: it's a new release listed under another title ("The Black Ball" = "La bola negra").
    const newer = usable.filter(recent).sort(byPopularity)[0];
    if (!recent(top) && (top.popularity ?? 0) < 2 && newer && (newer.popularity ?? 0) >= 10 * Math.max(top.popularity ?? 0, 0.5)) return newer;
    return top;
  }
  // Small differences only ("Godzilla Minus Zero" vs "Godzilla -0.0"): one name contains the other
  // and they're close in length, on a recent film.
  const close = usable.filter((h) => {
    const t = normTitle(h.title);
    const [short, long] = t.length < want.length ? [t, want] : [want, t];
    return short.length >= 4 && long.includes(short) && short.length / long.length >= 0.6 && recent(h);
  });
  return close.sort(byPopularity)[0] ?? null;
}

// Gradient behind each poster while it loads, by main genre. Same as scripts/fetch-tmdb.mjs.
const PALETTE: Record<string, [string, string]> = {
  Action: ['#3a0f1e', '#ff4f6d'], Adventure: ['#1f3b73', '#f08a5d'], Animation: ['#2b1a4a', '#ffb3c7'],
  Comedy: ['#43260e', '#ffcf5c'], Crime: ['#1a1a24', '#8a8fa8'], Drama: ['#1f3b73', '#f08a5d'],
  Family: ['#2b1a4a', '#ffb3c7'], Fantasy: ['#2b1a4a', '#9b7bff'], Horror: ['#120a0a', '#b3261e'],
  Music: ['#2b1a4a', '#ff9ccf'], Mystery: ['#0d0d2b', '#5b6cff'], Romance: ['#3a0f1e', '#ff9ccf'],
  'Science Fiction': ['#0d0d2b', '#5b6cff'], Thriller: ['#3a0f1e', '#ff4f6d'], War: ['#2f4a2b', '#d8c36a'],
  Western: ['#43260e', '#d8a35c'], History: ['#2f4a2b', '#d8c36a'], Documentary: ['#2f4a2b', '#d8c36a'],
};
const SHORT_GENRE: Record<string, string> = { 'Science Fiction': 'Sci-fi' };

/** The `movies` row for a TMDB film, built like scripts/fetch-tmdb.mjs does. */
export async function movieRow(fetchJson: FetchJson, id: number, now = new Date()): Promise<MovieRow> {
  const d = await fetchJson(`/movie/${id}?language=en-US&append_to_response=release_dates`);
  const us: { type: number; release_date: string; certification?: string }[] =
    d.release_dates?.results?.find((r: { iso_3166_1: string }) => r.iso_3166_1 === 'US')?.release_dates ?? [];
  const theatrical = us.filter((r) => r.type === 2 || r.type === 3).map((r) => r.release_date).sort();
  const first = theatrical[0] ?? d.release_date ?? null;
  const genre: string | null = d.genres?.[0]?.name ?? null;
  const [colorA, colorB] = (genre && PALETTE[genre]) || ['#24232c', '#ff6a4d'];
  return {
    provider_id: `tmdb-${d.id}`,
    title: d.title,
    genre: genre ? SHORT_GENRE[genre] ?? genre : null,
    mpaa_rating: us.map((r) => r.certification).find((c) => c) ?? null,
    runtime_min: d.runtime || null,
    poster_url: d.poster_path ? `https://image.tmdb.org/t/p/w342${d.poster_path}` : null,
    backdrop_url: d.backdrop_path ? `https://image.tmdb.org/t/p/w780${d.backdrop_path}` : null,
    // First US theatrical run over a year ago: it's back in theaters, not new.
    is_rerelease: !!first && (now.getTime() - new Date(first).getTime()) / DAY > 365,
    color_a: colorA,
    color_b: colorB,
    release_date: first ? String(first).slice(0, 10) : null,
    in_theaters: true,
  };
}

/** Looks `name` up on TMDB. Null when there's no confident match. */
export async function findMovie(fetchJson: FetchJson, name: string, now = new Date()): Promise<MovieRow | null> {
  const res = await fetchJson(`/search/movie?query=${encodeURIComponent(name)}&language=en-US&region=US&include_adult=false`);
  const hit = pickMatch(name, res.results ?? [], now);
  return hit ? movieRow(fetchJson, hit.id, now) : null;
}
