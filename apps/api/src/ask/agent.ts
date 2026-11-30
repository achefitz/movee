import Anthropic from '@anthropic-ai/sdk';
import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { logger } from '../lib/logger';
import { tmdbJson } from '../lib/tmdb';
import { fromListResult } from '../recsys/catalog';
import type { RecsService } from '../recsys/service';
import { DEFAULT_FILTERS, type CatalogItem, type DeckFilters, type MediaType } from '../recsys/types';
import { AWARD_IDS, AWARDS, awardWinners, type AwardId } from './awards';

/**
 * AI search: Claude turns a request like "Oscar winners in the last 5 years", "drama movies
 * with Leonardo DiCaprio" or "comedies I'd like" into lookups against real data (TMDB, Wikidata
 * awards, the user's own recommender and lists) and picks the titles to show. It can only return
 * titles that came back from those lookups, so it can't invent movies.
 */
const MODEL = 'claude-opus-5-5';
const MAX_RESULTS = 30;
const MAX_TOOL_ROUNDS = 8;
const LIST_LIMIT = 20;

export type AskResult = { headline: string; keys: string[]; note?: string };

// TMDB genre ids by name; TV uses different ids for some (and merges a few).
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
const GENRE_NAMES = Object.keys(GENRES);

const SYSTEM = `You are the search assistant in Movee, a movie and TV discovery app (US catalog).
The user typed a request into the Search tab. Use the tools to find real titles, then call
show_results exactly once with the best matches, ordered best first.

How to work:
- Every title you show must come from a tool result in this conversation (use its "key", like
  "movie:603"). Never invent keys.
- People: call find_person first to get the person's id, then titles_with_people.
- Awards: use award_winners. Years are ceremony years; "the last 5 years" means the 5 most recent
  ceremonies up to the current year. Award data comes from Wikidata and can have gaps: if you are
  sure a title is missing (e.g. a well-known winner), look it up with search_titles and include it.
- "For me", "I'd like", "based on my taste / history": use recommend_for_me (the user's own
  recommender). Use my_titles when the request refers to things they saved, watched or loved.
- Leave out titles the user already watched unless they ask for them; my_titles tells you which.
- Prefer fewer, accurate results over many loose ones. Up to ${MAX_RESULTS}.
- The headline is a short plain label for the list (max ~8 words), e.g. "Best Picture winners,
  2022–2026" or "Drama movies with Leonardo DiCaprio". No "Because you…" phrasing.
- If the request isn't about movies or TV, call show_results with no keys and a headline that
  says what you can help with.
Be quick: use as few tool calls as you need.`;

type Ctx = { userId: string; svc: RecsService; seen: Map<string, CatalogItem>; result?: AskResult };

/** Compact lines the model reads: key | title (year) | genres | rating. */
function lines(items: CatalogItem[]): string {
  if (!items.length) return 'No titles found.';
  return items.slice(0, LIST_LIMIT).map(it =>
    `${it.key} | ${it.title} (${(it.releaseDate ?? '').slice(0, 4) || '?'}) | genres ${it.genres.join(',')} | rating ${it.voteAverage} (${it.voteCount} votes)`,
  ).join('\n');
}

async function remember(ctx: Ctx, items: CatalogItem[]) {
  const unique = [...new Map(items.map(i => [i.key, i])).values()];
  await ctx.svc.catalog.remember(unique);
  for (const it of unique) ctx.seen.set(it.key, ctx.svc.catalog.known.get(it.key) ?? it);
  return unique;
}

const listResults = (data: any, type?: MediaType): CatalogItem[] =>
  (data?.results ?? []).flatMap((r: any) => {
    const t = (type ?? r.media_type) as MediaType;
    if (t !== 'movie' && t !== 'tv') return [];
    return fromListResult(r, t) ?? [];
  });

function genreIds(names: string[] | undefined, type: MediaType): number[] {
  return [...new Set((names ?? []).flatMap(n => GENRES[n]?.[type] ?? []))];
}

export function tools(ctx: Ctx) {
  const mediaType = { type: 'string', enum: ['movie', 'tv'] } as const;
  const genres = { type: 'array', items: { type: 'string', enum: GENRE_NAMES }, description: 'All must match.' } as const;

  return [
    betaTool({
      name: 'search_titles',
      description: 'Find movies or TV shows by (part of) their title.',
      inputSchema: {
        type: 'object',
        properties: { query: { type: 'string' }, media_type: mediaType },
        required: ['query'],
        additionalProperties: false,
      },
      run: async ({ query, media_type }) => {
        const data = await tmdbJson(media_type ? `/search/${media_type}` : '/search/multi', { query, include_adult: 'false', language: 'en-US' });
        return lines(await remember(ctx, listResults(data, media_type as MediaType | undefined)));
      },
    }),

    betaTool({
      name: 'find_person',
      description: 'Look up an actor, director or other person by name. Returns ids to use with titles_with_people.',
      inputSchema: {
        type: 'object', properties: { name: { type: 'string' } }, required: ['name'], additionalProperties: false,
      },
      run: async ({ name }) => {
        const data = await tmdbJson('/search/person', { query: name, include_adult: 'false', language: 'en-US' });
        const people = (data?.results ?? []).slice(0, 5);
        if (!people.length) return 'No one found with that name.';
        return people.map((p: any) =>
          `person ${p.id} | ${p.name} | ${p.known_for_department ?? '?'} | known for: ${(p.known_for ?? []).map((k: any) => k.title ?? k.name).filter(Boolean).slice(0, 3).join(', ')}`,
        ).join('\n');
      },
    }),

    betaTool({
      name: 'titles_with_people',
      description: 'Titles a person (or every one of several people) worked on, from their full filmography. Filter by type, genre, role and years.',
      inputSchema: {
        type: 'object',
        properties: {
          person_ids: { type: 'array', items: { type: 'integer' }, description: 'From find_person. Titles must include all of them.' },
          media_type: mediaType,
          genres,
          role: { type: 'string', enum: ['any', 'actor', 'director'], description: 'Default any.' },
          year_from: { type: 'integer' },
          year_to: { type: 'integer' },
          sort: { type: 'string', enum: ['popular', 'best_rated', 'newest'], description: 'Default popular.' },
        },
        required: ['person_ids'],
        additionalProperties: false,
      },
      run: async ({ person_ids, media_type, genres: g, role = 'any', year_from, year_to, sort = 'popular' }) => {
        if (!person_ids.length) return 'Give at least one person id.';
        const credits = await Promise.all(person_ids.slice(0, 4).map(id => tmdbJson(`/person/${id}/combined_credits`, { language: 'en-US' })));
        const perPerson = credits.map(c => {
          const rows = [
            ...(role === 'director' ? [] : (c?.cast ?? [])),
            ...(role === 'actor' ? [] : (c?.crew ?? []).filter((x: any) => role !== 'director' || x.job === 'Director')),
          ];
          const out = new Map<string, any>();
          for (const r of rows) if (r.media_type === 'movie' || r.media_type === 'tv') out.set(`${r.media_type}:${r.id}`, r);
          return out;
        });
        let keys = [...perPerson[0].keys()].filter(k => perPerson.every(m => m.has(k)));
        let items = keys.flatMap(k => fromListResult(perPerson[0].get(k), k.split(':')[0] as MediaType) ?? []);
        if (media_type) items = items.filter(i => i.type === media_type);
        for (const name of g ?? []) items = items.filter(i => (GENRES[name]?.[i.type] ?? []).some(id => i.genres.includes(id)));
        items = items.filter(i => {
          const y = Number((i.releaseDate ?? '').slice(0, 4));
          return (!year_from || y >= year_from) && (!year_to || (y > 0 && y <= year_to));
        });
        // Talk-show and award-show cameos pad filmographies; require a real audience.
        items = items.filter(i => i.voteCount >= 20);
        items.sort((a, b) => sort === 'newest' ? (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '')
          : sort === 'best_rated' ? b.voteAverage - a.voteAverage : b.voteCount - a.voteCount);
        keys = items.map(i => i.key);
        return lines(await remember(ctx, items));
      },
    }),

    betaTool({
      name: 'discover',
      description: 'Browse movies or TV by genre, years, language, keyword and rating (no people; use titles_with_people for that).',
      inputSchema: {
        type: 'object',
        properties: {
          media_type: mediaType,
          genres,
          year_from: { type: 'integer' },
          year_to: { type: 'integer' },
          keyword: { type: 'string', description: 'A theme or subject, e.g. "heist", "time travel", "based on novel".' },
          original_language: { type: 'string', description: 'ISO 639-1, e.g. "ko", "fr".' },
          min_rating: { type: 'number', description: '0–10 audience rating.' },
          sort: { type: 'string', enum: ['popular', 'best_rated', 'newest'], description: 'Default popular.' },
        },
        required: ['media_type'],
        additionalProperties: false,
      },
      run: async ({ media_type, genres: g, year_from, year_to, keyword, original_language, min_rating, sort = 'popular' }) => {
        const t = media_type as MediaType;
        const dateField = t === 'movie' ? 'primary_release_date' : 'first_air_date';
        let withKeywords: string | undefined;
        if (keyword) {
          const k = await tmdbJson('/search/keyword', { query: keyword });
          const ids = (k?.results ?? []).slice(0, 3).map((x: any) => x.id);
          if (!ids.length) return `No TMDB keyword matches "${keyword}". Try another word, or search_titles.`;
          withKeywords = ids.join('|');
        }
        const data = await tmdbJson(`/discover/${t}`, {
          include_adult: 'false',
          language: 'en-US',
          with_genres: genreIds(g, t).join(',') || undefined,
          [`${dateField}.gte`]: year_from ? `${year_from}-01-01` : undefined,
          [`${dateField}.lte`]: year_to ? `${year_to}-12-31` : undefined,
          with_keywords: withKeywords,
          with_original_language: original_language,
          'vote_average.gte': min_rating,
          'vote_count.gte': sort === 'best_rated' ? 300 : 20,
          sort_by: sort === 'best_rated' ? 'vote_average.desc' : sort === 'newest' ? `${dateField}.desc` : 'popularity.desc',
        });
        return lines(await remember(ctx, listResults(data, t)));
      },
    }),

    betaTool({
      name: 'award_winners',
      description: `Titles that won (optionally, were nominated for) an award, by ceremony year. Awards: ${AWARD_IDS.map(a => `${a} = ${AWARDS[a].label}`).join('; ')}.`,
      inputSchema: {
        type: 'object',
        properties: {
          award: { type: 'string', enum: AWARD_IDS },
          year_from: { type: 'integer' },
          year_to: { type: 'integer' },
          include_nominees: { type: 'boolean' },
        },
        required: ['award', 'year_from', 'year_to'],
        additionalProperties: false,
      },
      run: async ({ award, year_from, year_to, include_nominees }) => {
        const from = Math.max(1927, Math.min(year_from, year_to)), to = Math.max(year_from, year_to);
        const rows = (await awardWinners(award as AwardId, from, Math.min(to, from + 30), !!include_nominees)).slice(0, 60);
        if (!rows.length) return 'No award data found for those years.';
        const found = await Promise.all(rows.map(async r => {
          const f = await tmdbJson(`/find/${r.imdbId}`, { external_source: 'imdb_id', language: 'en-US' }).catch(() => null);
          const hit = f?.movie_results?.[0] ? fromListResult(f.movie_results[0], 'movie')
            : f?.tv_results?.[0] ? fromListResult(f.tv_results[0], 'tv') : null;
          return hit ? { item: hit, r } : null;
        }));
        const ok = found.filter(Boolean) as Array<{ item: CatalogItem; r: typeof rows[number] }>;
        await remember(ctx, ok.map(x => x.item));
        return ok.map(({ item, r }) => `${r.won ? 'won' : 'nominated'} ${r.year} | ${lines([item])}`).join('\n')
          + '\n(Award data from Wikidata; it may be incomplete.)';
      },
    }),

    betaTool({
      name: 'recommend_for_me',
      description: "The user's personal recommendations from their swipes, ratings and saved titles, optionally narrowed by type, genres or era. Excludes titles they already swiped.",
      inputSchema: {
        type: 'object',
        properties: {
          media_type: mediaType,
          genres,
          era: { type: 'string', enum: ['any', 'new', 'classic'], description: 'new = last 2 years, classic = before 2000.' },
        },
        additionalProperties: false,
      },
      run: async ({ media_type, genres: g, era = 'any' }) => {
        const ids = [...new Set((g ?? []).flatMap(n => GENRES[n]?.movie ?? []))];
        const f: DeckFilters = {
          ...DEFAULT_FILTERS,
          contentType: (media_type as MediaType | undefined) ?? 'all',
          genres: ids,
          era: era === 'any' ? 'all' : era as 'new' | 'classic',
        };
        const deck = await ctx.svc.deck(ctx.userId, f, [], LIST_LIMIT, [], { logImpressions: false });
        const items = (await ctx.svc.catalog.getItems(deck.map(d => `${d.type}:${d.id}`)));
        return lines(await remember(ctx, [...items.values()]));
      },
    }),

    betaTool({
      name: 'my_titles',
      description: "Titles in the user's own lists: watchlist (saved to watch), watched, loved (rated 4–5 stars or thumbs up), disliked.",
      inputSchema: {
        type: 'object',
        properties: { list: { type: 'string', enum: ['watchlist', 'watched', 'loved', 'disliked'] } },
        required: ['list'],
        additionalProperties: false,
      },
      run: async ({ list }) => {
        const lists = await ctx.svc.myLists(ctx.userId);
        const keys = lists[list as keyof typeof lists].slice(0, 40);
        const got = await ctx.svc.catalog.getItems(keys);
        return lines(await remember(ctx, keys.flatMap(k => got.get(k) ?? [])));
      },
    }),

    betaTool({
      name: 'show_results',
      description: 'Finish: the titles to show, best first, and a short headline. Call exactly once, last.',
      inputSchema: {
        type: 'object',
        properties: {
          headline: { type: 'string' },
          keys: { type: 'array', items: { type: 'string' }, description: `Up to ${MAX_RESULTS} keys from tool results.` },
        },
        required: ['headline', 'keys'],
        additionalProperties: false,
      },
      run: async ({ headline, keys }) => {
        const valid = [...new Set(keys)].filter(k => ctx.seen.has(k)).slice(0, MAX_RESULTS);
        const dropped = keys.length - valid.length;
        ctx.result = { headline: headline.slice(0, 120), keys: valid };
        return dropped ? `Shown ${valid.length}; ignored ${dropped} keys that didn't come from a tool.` : `Shown ${valid.length}.`;
      },
    }),
  ];
}

let client: Anthropic | null = null;
export const aiSearchAvailable = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

/** Run one AI search for a signed-in user. Throws on API errors; the route maps them. */
export async function ask(svc: RecsService, userId: string, query: string): Promise<AskResult> {
  client ??= new Anthropic();
  const ctx: Ctx = { userId, svc, seen: new Map() };
  const today = new Date().toISOString().slice(0, 10);
  const runner = client.beta.messages.toolRunner({
    model: MODEL,
    max_tokens: 4096,
    max_iterations: MAX_TOOL_ROUNDS,
    // Low effort: this is a lookup, and people are waiting on the search screen.
    output_config: { effort: 'low' },
    // If a request is ever declined by a safety classifier, retry it on a fallback model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    tools: tools(ctx),
    messages: [{ role: 'user', content: `Today is ${today}.\n\nSearch request: ${query}` }],
  });
  const final = await runner.runUntilDone();
  if (final.stop_reason === 'refusal') return { headline: "Can't help with that search", keys: [] };
  if (ctx.result) return ctx.result;
  // The model stopped without calling show_results: show what its lookups found.
  logger.warn({ stop: final.stop_reason }, 'ask ended without show_results');
  return { headline: 'Results', keys: [...ctx.seen.keys()].slice(0, MAX_RESULTS), note: 'partial' };
}
