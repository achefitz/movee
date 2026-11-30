import { awardWinners, type AwardId } from './awards';
import { tmdbJson } from '../lib/tmdb';
import { fromListResult } from '../recsys/catalog';
import type { RecsService } from '../recsys/service';
import { DEFAULT_FILTERS, type CatalogItem, type DeckFilters, type MediaType } from '../recsys/types';
import { hasStructure, parseQuery, type Parsed } from './parse';

/**
 * Smart search without an AI service: `parseQuery` turns the request into filters, then one
 * source answers it (similar titles, award winners, a person's filmography, the user's own
 * recommender, or TMDB discover), followed by the shared filters and ordering.
 */
export const MAX_RESULTS = 30;

// TMDB genre ids by canonical name; TV uses different ids for some.
const GENRES: Record<string, { movie: number[]; tv: number[] }> = {
  action: { movie: [28], tv: [10759] },
  adventure: { movie: [12], tv: [10759] },
  animation: { movie: [16], tv: [16] },
  comedy: { movie: [35], tv: [35] },
  crime: { movie: [80], tv: [80] },
  documentary: { movie: [99], tv: [99] },
  drama: { movie: [18], tv: [18] },
  family: { movie: [10751], tv: [10751] },
  fantasy: { movie: [14], tv: [10765] },
  history: { movie: [36], tv: [] },
  horror: { movie: [27], tv: [] },
  music: { movie: [10402], tv: [] },
  mystery: { movie: [9648], tv: [9648] },
  romance: { movie: [10749], tv: [] },
  science_fiction: { movie: [878], tv: [10765] },
  thriller: { movie: [53], tv: [] },
  war: { movie: [10752], tv: [10768] },
  western: { movie: [37], tv: [37] },
};

export type SmartResult = {
  /** 'titles' = plain title matches; 'smart' = the request was understood as filters. */
  mode: 'titles' | 'smart';
  headline?: string;
  understood: string[];
  keys: string[];
};

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const yearOf = (it: CatalogItem) => Number((it.releaseDate ?? '').slice(0, 4)) || 0;
const listResults = (data: any, type?: MediaType): CatalogItem[] =>
  (data?.results ?? []).flatMap((r: any) => {
    const t = (type ?? r.media_type) as MediaType;
    return t === 'movie' || t === 'tv' ? fromListResult(r, t) ?? [] : [];
  });

/** A well-known person whose name is (nearly) exactly this text, or null. */
async function findPerson(name: string): Promise<{ id: number; name: string; dept: string } | null> {
  const n = norm(name);
  if (n.split(' ').length < 2 && n.length < 5) return null;
  const data = await tmdbJson('/search/person', { query: name, include_adult: 'false', language: 'en-US' }).catch(() => null);
  const hit = (data?.results ?? []).find((p: any) => norm(p.name) === n || (n.split(' ').length >= 2 && norm(p.name).endsWith(n)));
  return hit && (hit.popularity ?? 0) >= 1 ? { id: hit.id, name: hit.name, dept: hit.known_for_department ?? '' } : null;
}

async function personTitles(ids: number[], role?: 'actor' | 'director'): Promise<CatalogItem[]> {
  const credits = await Promise.all(ids.map(id => tmdbJson(`/person/${id}/combined_credits`, { language: 'en-US' }).catch(() => null)));
  const sets = credits.map(c => {
    const rows = [
      ...(role === 'director' ? [] : (c?.cast ?? [])
        // Talk shows, award shows and "himself" appearances aren't really their work.
        .filter((x: any) => !/himself|herself|themselves|self\b|narrator/i.test(x.character ?? ''))
        // A one-off guest spot on a show isn't their show.
        .filter((x: any) => x.media_type !== 'tv' || (x.episode_count ?? 0) >= 3)),
      ...(role === 'actor' ? [] : (c?.crew ?? []).filter((x: any) => x.job === 'Director' || (!role && ['Screenplay', 'Writer', 'Creator'].includes(x.job)))),
    ];
    const m = new Map<string, any>();
    for (const r of rows) if (r.media_type === 'movie' || r.media_type === 'tv') m.set(`${r.media_type}:${r.id}`, r);
    return m;
  });
  const keys = [...sets[0].keys()].filter(k => sets.every(s => s.has(k)));
  return keys.flatMap(k => fromListResult(sets[0].get(k), k.split(':')[0] as MediaType) ?? []).filter(i => i.voteCount >= 20);
}

async function keywordIds(words: string[]): Promise<string | undefined> {
  const ids: number[] = [];
  for (const w of words.slice(0, 4)) {
    const k = await tmdbJson('/search/keyword', { query: w }).catch(() => null);
    const exact = (k?.results ?? []).find((x: any) => norm(x.name) === norm(w)) ?? k?.results?.[0];
    if (exact) ids.push(exact.id);
  }
  return ids.length ? ids.join('|') : undefined;
}

async function discover(p: Parsed, type: MediaType, keywords?: string): Promise<CatalogItem[]> {
  const dateField = type === 'movie' ? 'primary_release_date' : 'first_air_date';
  const genreIds = [...new Set(p.genres.flatMap(g => GENRES[g]?.[type] ?? []))];
  const sort = p.sort === 'best_rated' || p.sort === 'hidden_gems' ? 'vote_average.desc'
    : p.sort === 'newest' ? `${dateField}.desc` : 'popularity.desc';
  const pages = await Promise.all([1, 2].map(page => tmdbJson(`/discover/${type}`, {
    include_adult: 'false',
    language: 'en-US',
    page,
    with_genres: genreIds.join(',') || undefined,
    [`${dateField}.gte`]: p.yearFrom ? `${p.yearFrom}-01-01` : undefined,
    [`${dateField}.lte`]: p.yearTo ? `${p.yearTo}-12-31` : (p.sort === 'newest' ? new Date().toISOString().slice(0, 10) : undefined),
    with_keywords: keywords,
    with_original_language: p.language,
    with_watch_providers: p.providers.join('|') || undefined,
    watch_region: p.providers.length ? 'US' : undefined,
    with_watch_monetization_types: p.providers.length ? 'flatrate' : undefined,
    'with_runtime.lte': p.maxRuntime,
    'vote_count.gte': p.sort === 'hidden_gems' ? 100 : p.sort === 'best_rated' ? 300 : 20,
    'vote_count.lte': p.sort === 'hidden_gems' ? 3000 : undefined,
    sort_by: sort,
  }).catch(() => null)));
  return pages.flatMap(d => listResults(d, type));
}

async function awardTitles(award: AwardId, p: Parsed): Promise<CatalogItem[]> {
  const year = new Date().getFullYear();
  // "Oscar winners" with no years: the last 10 ceremonies.
  const to = Math.min(p.yearTo ?? year, year), from = Math.max(1927, p.yearFrom ?? to - 9);
  const rows = (await awardWinners(award, from, Math.min(to, from + 30), !!p.nominees)).slice(0, 80);
  const found = await Promise.all(rows.map(async r => {
    const f = await tmdbJson(`/find/${r.imdbId}`, { external_source: 'imdb_id', language: 'en-US' }).catch(() => null);
    return f?.movie_results?.[0] ? fromListResult(f.movie_results[0], 'movie')
      : f?.tv_results?.[0] ? fromListResult(f.tv_results[0], 'tv') : null;
  }));
  return found.filter((x): x is CatalogItem => !!x);
}

/**
 * "Movies like X": candidates from TMDB's recommendations, titles sharing X's themes (keywords)
 * and its director's/creator's other work; ranked mostly by shared themes, then genre, same
 * maker, shared cast and quality. TMDB's own recommendation order alone is noisy.
 */
async function similarTitles(svc: RecsService, title: string, type?: MediaType): Promise<{ seed: CatalogItem | null; items: CatalogItem[] }> {
  const data = await tmdbJson(type ? `/search/${type}` : '/search/multi', { query: title, include_adult: 'false', language: 'en-US' }).catch(() => null);
  const found = listResults(data, type).sort((a, b) =>
    Number(norm(b.title) === norm(title)) - Number(norm(a.title) === norm(title)) || b.voteCount - a.voteCount);
  if (!found[0]) return { seed: null, items: [] };
  await svc.catalog.remember([found[0]]);
  const seed = (await svc.catalog.enrich([found[0]])).get(found[0].key) ?? found[0];
  const t = seed.type;
  const themes = (seed.keywords ?? []).slice(0, 6).join('|');
  // Directors/creators are stored after the top-billed actors (see catalog.fetchDetails).
  const makers = (seed.cast ?? []).slice(6, 8);
  const [rec, sim, byTheme, ...byMaker] = await Promise.all([
    tmdbJson(`/${t}/${seed.id}/recommendations`, { language: 'en-US' }).catch(() => null),
    tmdbJson(`/${t}/${seed.id}/similar`, { language: 'en-US' }).catch(() => null),
    themes ? tmdbJson(`/discover/${t}`, { with_keywords: themes, sort_by: 'vote_count.desc', 'vote_count.gte': 300, language: 'en-US' }).catch(() => null) : null,
    ...makers.map(id => personTitles([id], 'director').catch(() => [] as CatalogItem[])),
  ]);
  const pool = [...new Map([...listResults(rec, t), ...listResults(sim, t), ...listResults(byTheme, t), ...byMaker.flat().filter(c => c.type === t)]
    .filter(c => c.key !== seed.key).map(c => [c.key, c])).values()]
    .sort((a, b) => b.voteCount - a.voteCount).slice(0, 70);
  await svc.catalog.remember(pool);
  const enriched = await svc.catalog.enrich(pool);

  const sk = new Set(seed.keywords ?? []), sg = new Set(seed.genres), sp = new Set(seed.cast ?? []), sm = new Set(makers);
  const quality = (c: CatalogItem) =>
    Math.max(0, Math.min(1, (c.voteAverage - 5) / 3.5)) * Math.min(1, Math.log10(Math.max(1, c.voteCount)) / 4);
  const score = (c: CatalogItem) => {
    const kw = c.keywords ?? [];
    const sharedKw = kw.filter(k => sk.has(k)).length;
    const themeSim = sk.size && kw.length ? sharedKw / Math.sqrt(sk.size * kw.length) : 0;
    const genreSim = c.genres.filter(g => sg.has(g)).length / new Set([...c.genres, ...sg]).size;
    const sameMaker = (c.cast ?? []).some(x => sm.has(x)) ? 1 : 0;
    const sharedPeople = Math.min(2, (c.cast ?? []).filter(x => sp.has(x)).length);
    // Themes count most; genre alone ("any action sci-fi") counts little.
    return 3 * themeSim + 0.8 * genreSim + 0.5 * sameMaker + 0.3 * sharedPeople + 0.9 * quality(c);
  };
  const ranked = pool.map(c => enriched.get(c.key) ?? c)
    .filter(c => c.genres.some(g => sg.has(g)))
    .map(c => ({ c, s: score(c) }))
    .sort((a, b) => b.s - a.s)
    .map(x => x.c);
  // Variety: at most 3 of the same director's/creator's titles in the top 10.
  const top: CatalogItem[] = [], later: CatalogItem[] = [];
  let fromMaker = 0;
  for (const c of ranked) {
    const mine = (c.cast ?? []).some(x => sm.has(x));
    if (mine && top.length < 10 && fromMaker >= 3) { later.push(c); continue; }
    if (mine && top.length < 10) fromMaker++;
    (top.length < 10 ? top : later).push(c);
  }
  return { seed, items: [...top, ...later] };
}

function headlineOf(p: Parsed, people: string[], seed: CatalogItem | null): string {
  const g = p.genres.map(x => x === 'science_fiction' ? 'Sci-fi' : x[0].toUpperCase() + x.slice(1));
  const kind = p.mediaType === 'tv' ? 'shows' : p.mediaType === 'movie' ? 'movies' : 'titles';
  if (seed) return `${p.mediaType === 'tv' ? 'Shows' : p.mediaType === 'movie' ? 'Movies' : 'Titles'} like ${seed.title}`;
  const parts: string[] = [];
  const lead = p.sort === 'hidden_gems' ? 'Hidden gem' : p.sort === 'best_rated' ? 'Top-rated' : p.sort === 'popular' ? 'Popular' : '';
  const genreText = g.join(' ').toLowerCase();
  const lang = p.understood.find(u => /^(Korean|Japanese|French|Spanish|Italian|German|Hindi|Chinese|Danish|Swedish|Norwegian|Turkish|British)$/.test(u));
  const theme = p.keywords.length ? p.understood.find(u => !/^(Korean|Japanese|French|Spanish|Italian|German|Hindi|Chinese|Danish|Swedish|Norwegian|Turkish|British|For you|Top rated|Popular|Hidden gems|Short)$/.test(u)
    && !g.some(x => x.toLowerCase() === u.toLowerCase()) && !/\d|Oscar|Globe|Emmy|BAFTA|Palme|Lion|Netflix|Prime|Hulu|Disney|Apple|Peacock|Paramount|HBO|Under/.test(u))?.toLowerCase() : undefined;
  const head = [lead, lang, theme, genreText, kind].filter(Boolean).join(' ').replace(/\s+/g, ' ');
  // "Oscar winners · 2022–2026" reads better than "Titles · Oscar winners …".
  if (!(p.award && head === 'titles')) parts.push(head[0].toUpperCase() + head.slice(1));
  if (people.length) parts.push(`${p.role === 'director' ? 'directed by' : 'with'} ${people.join(' & ')}`);
  const services = p.understood.filter(u => /^(Netflix|Prime Video|Hulu|Disney\+|Apple TV\+|Peacock|Paramount\+|HBO Max)$/.test(u));
  if (services.length) parts.push(`on ${services.join(' or ')}`);
  if (p.award) parts.push(`${parts.length ? '· ' : ''}${p.understood.find(u => /Oscar|Globe|Emmy|BAFTA|Palme|Lion|Best Picture/.test(u)) ?? 'Award'} ${p.nominees ? 'winners & nominees' : 'winners'}`);
  if (p.yearFrom && p.yearTo) parts.push(p.yearFrom === p.yearTo ? `· ${p.yearFrom}` : `· ${p.yearFrom}–${p.yearTo}`);
  else if (p.yearTo) parts.push(`· before ${p.yearTo + 1}`);
  if (p.personal) parts.push('for you');
  return parts.join(' ');
}

export async function smartSearch(svc: RecsService, userId: string, raw: string): Promise<SmartResult> {
  const p = parseQuery(raw);
  const titlesP = svc.catalog.search(raw).catch(() => [] as CatalogItem[]);
  const titleResult = async (): Promise<SmartResult> => ({ mode: 'titles', understood: [], keys: (await titlesP).map(t => t.key) });

  // Plain words: a title search, unless it is exactly a well-known person's name.
  if (!hasStructure(p)) {
    const [titles, person] = await Promise.all([titlesP, findPerson(raw)]);
    const exactTitle = titles.some(t => norm(t.title) === norm(raw));
    if (person && !exactTitle) {
      const items = (await personTitles([person.id])).sort((a, b) => b.voteCount - a.voteCount).slice(0, MAX_RESULTS);
      await svc.catalog.remember(items);
      return { mode: 'smart', headline: `Titles with ${person.name}`, understood: [person.name], keys: items.map(i => i.key) };
    }
    return { mode: 'titles', understood: [], keys: titles.map(t => t.key) };
  }

  // A title that is exactly what was typed wins ("Scary Movie", "Bee Movie", "The Lego Movie").
  if ((await titlesP).some(t => norm(t.title) === norm(raw))) return titleResult();

  // Leftover words: a person ("tom hanks comedies"), otherwise a theme keyword.
  const names = [...p.people];
  let restUsed = false;
  if (p.rest && p.rest.split(' ').length <= 4 && await findPerson(p.rest)) { names.push(p.rest); restUsed = true; }
  const people = (await Promise.all(names.map(findPerson))).filter((x): x is NonNullable<typeof x> => !!x);
  for (const person of people) p.understood.push(person.name);
  const kw = p.keywords.length ? p.keywords : (!restUsed && p.rest && p.rest.split(' ').length <= 3 ? [p.rest] : []);
  const keywords = kw.length ? await keywordIds(kw) : undefined;

  // One source answers the request…
  let items: CatalogItem[] = [];
  let seed: CatalogItem | null = null;
  let filterYears = true;
  if (p.similarTo) {
    const s = await similarTitles(svc, p.similarTo, p.mediaType);
    seed = s.seed; items = s.items;
    if (seed) p.understood.unshift(`Like ${seed.title}`);
  } else if (p.award) {
    items = await awardTitles(p.award, p);
    filterYears = false; // years were ceremony years
  } else if (people.length) {
    items = await personTitles(people.map(x => x.id), p.role ?? (people.every(x => x.dept === 'Directing') ? 'director' : undefined));
  } else if (p.personal) {
    const f: DeckFilters = {
      ...DEFAULT_FILTERS,
      contentType: p.mediaType ?? 'all',
      genres: [...new Set(p.genres.flatMap(g => GENRES[g]?.movie ?? []))],
      streaming: p.providers,
      maxRuntime: p.maxRuntime ?? null,
      era: p.yearTo && p.yearTo < 2000 ? 'classic' : p.yearFrom && p.yearFrom >= new Date().getFullYear() - 2 ? 'new' : 'all',
    };
    const deck = await svc.deck(userId, f, [], MAX_RESULTS, [], { logImpressions: false });
    const got = await svc.catalog.getItems(deck.map(d => `${d.type}:${d.id}`));
    items = deck.flatMap(d => got.get(`${d.type}:${d.id}`) ?? []);
    p.understood.push('For you');
  } else {
    const types: MediaType[] = p.mediaType ? [p.mediaType] : ['movie', 'tv'];
    const lists = await Promise.all(types.map(t => discover(p, t, keywords)));
    items = lists.length === 2 ? lists[0].flatMap((m, i) => [m, lists[1][i]].filter(Boolean)) : lists[0];
  }
  await svc.catalog.remember(items);

  // …then the shared filters.
  const wantGenre = (it: CatalogItem) => p.genres.every(g => (GENRES[g]?.[it.type] ?? []).some(id => it.genres.includes(id)));
  items = items.filter(it =>
    (!p.mediaType || it.type === p.mediaType)
    && wantGenre(it)
    && (!filterYears || ((!p.yearFrom || yearOf(it) >= p.yearFrom) && (!p.yearTo || (yearOf(it) > 0 && yearOf(it) <= p.yearTo))))
    && (!p.language || it.language === p.language || p.language === 'en'));
  // Services and runtime need details for titles that didn't come from discover.
  if ((p.providers.length || p.maxRuntime) && (p.award || people.length || p.similarTo)) {
    const enriched = await svc.catalog.enrich(items.slice(0, 80));
    items = items.slice(0, 80).map(it => enriched.get(it.key) ?? it).filter(it =>
      (!p.providers.length || (it.providers ?? []).some(x => p.providers.includes(x)))
      && (!p.maxRuntime || (it.runtime ?? 0) <= p.maxRuntime));
  }

  // Order: personal taste when asked, otherwise by the requested sort.
  const lists = await svc.myLists(userId);
  const watched = new Set(lists.watched);
  const fromRecommender = p.personal && !p.similarTo && !p.award && !people.length;
  if (p.personal && !fromRecommender) {
    // e.g. "tom hanks movies I'd like": the person's titles, ordered by this user's taste.
    items = await svc.rankForUser(userId, items);
  } else if (p.sort === 'best_rated' || p.sort === 'hidden_gems') {
    items.sort((a, b) => b.voteAverage - a.voteAverage);
  } else if (p.sort === 'newest') {
    items.sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
  } else if (!p.award && !p.similarTo && people.length) {
    items.sort((a, b) => b.voteCount - a.voteCount);
  }
  if (p.personal) items = items.filter(it => !watched.has(it.key));
  const keys = [...new Set(items.map(i => i.key))].filter(k => k !== seed?.key).slice(0, MAX_RESULTS);
  if (!keys.length) return titleResult(); // nothing fits the reading: fall back to title matches
  return { mode: 'smart', headline: headlineOf(p, people.map(x => x.name), seed), understood: [...new Set(p.understood)], keys };
}
