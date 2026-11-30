import { logger } from '../lib/logger';

/**
 * Award winners (and nominees) from Wikidata, for the AI search ("Oscar winners in the last
 * 5 years"). TMDB has no award data. Years are ceremony years (Wikidata's "point in time").
 * Coverage is good for the Oscars and patchy elsewhere; the agent is told so.
 *
 * Kinds:
 *  - 'title': the award goes to the film/show itself (Best Picture, Best Drama Series…)
 *  - 'person': it goes to a person "for work" (Best Actor…); we return that work
 *  - 'academy': any Oscar category (awards conferred by the Academy, Q212329)
 */
export const AWARDS = {
  oscar_any: { label: 'Any Academy Award (Oscar)', kind: 'academy', qid: 'Q212329' },
  oscar_best_picture: { label: 'Academy Award for Best Picture', kind: 'title', qid: 'Q102427' },
  oscar_best_director: { label: 'Academy Award for Best Director', kind: 'person', qid: 'Q103360' },
  oscar_best_actor: { label: 'Academy Award for Best Actor', kind: 'person', qid: 'Q103916' },
  oscar_best_actress: { label: 'Academy Award for Best Actress', kind: 'person', qid: 'Q103618' },
  oscar_best_animated_feature: { label: 'Academy Award for Best Animated Feature', kind: 'title', qid: 'Q106800' },
  oscar_best_international_feature: { label: 'Academy Award for Best International Feature Film', kind: 'title', qid: 'Q105304' },
  golden_globe_best_drama_film: { label: 'Golden Globe, Best Motion Picture – Drama', kind: 'title', qid: 'Q1011509' },
  golden_globe_best_comedy_film: { label: 'Golden Globe, Best Motion Picture – Musical or Comedy', kind: 'title', qid: 'Q670282' },
  golden_globe_best_drama_series: { label: 'Golden Globe, Best Television Series – Drama', kind: 'title', qid: 'Q1255198' },
  golden_globe_best_comedy_series: { label: 'Golden Globe, Best Television Series – Musical or Comedy', kind: 'title', qid: 'Q596294' },
  emmy_best_drama_series: { label: 'Primetime Emmy, Outstanding Drama Series', kind: 'title', qid: 'Q989438' },
  emmy_best_comedy_series: { label: 'Primetime Emmy, Outstanding Comedy Series', kind: 'title', qid: 'Q2110156' },
  bafta_best_film: { label: 'BAFTA Award for Best Film', kind: 'title', qid: 'Q139184' },
  palme_dor: { label: "Palme d'Or (Cannes)", kind: 'title', qid: 'Q179808' },
  golden_lion: { label: 'Golden Lion (Venice)', kind: 'title', qid: 'Q209459' },
} as const;

export type AwardId = keyof typeof AWARDS;
export const AWARD_IDS = Object.keys(AWARDS) as AwardId[];

const ENDPOINT = 'https://query.wikidata.org/sparql';
const TIMEOUT_MS = 12_000;
const CACHE_MS = 24 * 3600_000;
const cache = new Map<string, { at: number; rows: AwardRow[] }>();

export type AwardRow = { imdbId: string; year: number; won: boolean };

function sparql(award: AwardId, from: number, to: number, nominees: boolean): string {
  const a = AWARDS[award];
  // Winners use "award received" (P166); nominees "nominated for" (P1411).
  const props = nominees ? ['P166', 'P1411'] : ['P166'];
  const branches = props.map(p => {
    const won = p === 'P166' ? 'true' : 'false';
    if (a.kind === 'person') {
      return `{ ?who p:${p} ?st . ?st ps:${p} wd:${a.qid} . ?st pq:P585 ?t . ?st pq:P1686 ?work . BIND(${won} AS ?won) }`;
    }
    if (a.kind === 'academy') {
      return `{ ?work p:${p} ?st . ?st ps:${p} ?aw . ?aw wdt:P1027 wd:${a.qid} . ?st pq:P585 ?t . BIND(${won} AS ?won) }`;
    }
    return `{ ?work p:${p} ?st . ?st ps:${p} wd:${a.qid} . ?st pq:P585 ?t . BIND(${won} AS ?won) }`;
  }).join(' UNION ');
  return `SELECT DISTINCT ?imdb ?year ?won WHERE { ${branches}
    ?work wdt:P345 ?imdb . FILTER(STRSTARTS(?imdb, "tt"))
    BIND(YEAR(?t) AS ?year) FILTER(?year >= ${from} && ?year <= ${to}) } LIMIT 400`;
}

async function run(q: string): Promise<any> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${ENDPOINT}?query=${encodeURIComponent(q)}`, {
        headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'MoveeApp/1.0 (self-hosted movie recommender)' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return await res.json();
      logger.warn({ status: res.status }, 'Wikidata award query failed');
    } catch (err: any) {
      logger.warn({ err: err.message }, 'Wikidata award query failed');
    }
  }
  throw new Error('Award data is unavailable right now.');
}

/** IMDb ids of winners (and, if asked, nominees) by ceremony year, newest first. */
export async function awardWinners(award: AwardId, from: number, to: number, nominees = false): Promise<AwardRow[]> {
  const key = `${award}:${from}:${to}:${nominees}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.rows;
  const json = await run(sparql(award, from, to, nominees));
  const best = new Map<string, AwardRow>();
  for (const b of json?.results?.bindings ?? []) {
    const imdbId = b.imdb?.value, year = Number(b.year?.value), won = b.won?.value === 'true';
    if (!imdbId || !year) continue;
    const prev = best.get(imdbId);
    // One row per title: a win beats a nomination, then the latest year.
    if (!prev || (won && !prev.won) || (won === prev.won && year > prev.year)) best.set(imdbId, { imdbId, year, won });
  }
  const rows = [...best.values()].sort((a, b) => Number(b.won) - Number(a.won) || b.year - a.year);
  cache.set(key, { at: Date.now(), rows });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return rows;
}
