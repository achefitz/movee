import type { AwardId } from './awards';

/**
 * Rule-based reading of a search request ("oscar winners from the last 5 years", "drama movies
 * with leonardo dicaprio", "comedies i'd like", "korean thrillers on netflix", "movies like
 * inception") into structured filters. No AI service: a vocabulary of genres, moods, award
 * names, services, languages and time phrases, plus a few sentence patterns. Whatever is left
 * over is tried as a person's name, then as a theme keyword, then as a title.
 */
export type Parsed = {
  mediaType?: 'movie' | 'tv';
  genres: string[];             // canonical names (see GENRE_WORDS values)
  keywords: string[];           // TMDB keyword searches (themes/moods)
  people: string[];             // names to look up
  role?: 'actor' | 'director';
  yearFrom?: number;
  yearTo?: number;
  award?: AwardId;
  nominees?: boolean;
  providers: number[];
  language?: string;            // ISO 639-1
  sort?: 'popular' | 'best_rated' | 'newest' | 'hidden_gems';
  maxRuntime?: number;
  personal: boolean;            // "for me", "i'd like", "based on what i watch"
  similarTo?: string;           // "like inception", "similar to the office"
  rest: string;                 // unmatched words (in order)
  understood: string[];         // human-readable chips
};

const NUM_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  fifteen: 15, twenty: 20, few: 3, couple: 2,
};

/** Words → canonical genre (same names as the TMDB genre map in smart.ts). */
const GENRE_WORDS: Array<[RegExp, string[]]> = [
  [/\brom[\s-]?coms?\b|\bromantic comed(y|ies)\b/, ['romance', 'comedy']],
  [/\bsci[\s-]?fi\b|\bscience[\s-]fiction\b/, ['science_fiction']],
  [/\banimes?\b/, ['animation']],
  [/\bsitcoms?\b/, ['comedy']],
  [/\bdocs\b|\bdocumentar(y|ies)\b|\bdocuseries\b/, ['documentary']],
  [/\banimated\b|\banimations?\b|\bcartoons?\b/, ['animation']],
  [/\bcomed(y|ies)\b|\bfunny\b|\bhilarious\b|\blaugh(s|ing)?\b/, ['comedy']],
  [/\bhorrors?\b|\bscary\b|\bcreepy\b|\bspooky\b|\bterrifying\b/, ['horror']],
  [/\bthrillers?\b|\bsuspense(ful)?\b|\bedge of (my|your) seat\b/, ['thriller']],
  [/\bdramas?\b|\bdramatic\b/, ['drama']],
  [/\bactions?\b|\baction[\s-]packed\b/, ['action']],
  [/\badventures?\b/, ['adventure']],
  [/\bcrime\b|\bgangsters?\b|\bmafia\b|\bmob\b/, ['crime']],
  [/\bfantas(y|ies)\b/, ['fantasy']],
  [/\bmyster(y|ies)\b|\bwhodunn?its?\b|\bdetectives?\b/, ['mystery']],
  [/\bromances?\b|\bromantic\b|\blove stor(y|ies)\b/, ['romance']],
  [/\bwesterns?\b|\bcowboys?\b/, ['western']],
  [/\bwar\b/, ['war']],
  [/\bhistor(y|ical)\b|\bperiod pieces?\b/, ['history']],
  [/\bmusicals?\b|\bmusic\b/, ['music']],
  [/\bfamily\b|\bkids?\b|\bchildren'?s?\b/, ['family']],
];

/** Moods/themes → TMDB keyword searches (and sometimes a genre). */
const THEME_WORDS: Array<[RegExp, string[], string[]?]> = [
  [/\bmind[\s-]?(bending|blowing|fuck(ing)?)\b|\btrippy\b|\bcerebral\b/, ['twist ending', 'nonlinear timeline', 'surrealism']],
  [/\bfeel[\s-]?good\b|\bwholesome\b|\buplifting\b|\bheart[\s-]?warming\b/, ['feel-good'], ['comedy']],
  [/\b(based on (a )?)?true stor(y|ies)\b|\breal events\b/, ['based on true story']],
  [/\btime[\s-]travel(l?ing)?\b/, ['time travel']],
  [/\bheists?\b/, ['heist']],
  [/\bzombies?\b/, ['zombie']],
  [/\bvampires?\b/, ['vampire']],
  [/\bspace\b|\bouter space\b/, ['space']],
  [/\bsuperheroe?s?\b|\bmarvel\b|\bdc\b/, ['superhero']],
  [/\bdystopi(a|an)\b/, ['dystopia']],
  [/\bcoming[\s-]of[\s-]age\b/, ['coming of age']],
  [/\bserial killers?\b/, ['serial killer']],
  [/\bsports?\b/, ['sports']],
  [/\bchristmas\b|\bholiday\b/, ['christmas']],
  [/\bbased on (a )?(book|novel)s?\b/, ['based on novel or book']],
];

const AWARD_RULES: Array<[RegExp, AwardId, string]> = [
  [/\bbest picture\b/, 'oscar_best_picture', 'Best Picture'],
  [/\b(oscars?|academy awards?)\b.*\bbest actor\b|\bbest actor\b/, 'oscar_best_actor', 'Oscar, Best Actor'],
  [/\b(oscars?|academy awards?)\b.*\bbest actress\b|\bbest actress\b/, 'oscar_best_actress', 'Oscar, Best Actress'],
  [/\b(oscars?|academy awards?)\b.*\bbest director\b|\bbest director\b/, 'oscar_best_director', 'Oscar, Best Director'],
  [/\b(oscars?|academy awards?)\b.*\b(best )?animated\b|\bbest animated\b/, 'oscar_best_animated_feature', 'Oscar, Best Animated Feature'],
  [/\b(oscars?|academy awards?)\b.*\b(best )?(international|foreign)\b|\bbest (international|foreign)\b/, 'oscar_best_international_feature', 'Oscar, Best International Feature'],
  [/\boscars?\b|\bacademy awards?\b|\boscar[\s-]winning\b/, 'oscar_any', 'Oscar'],
  [/\bgolden globes?\b.*\b(comedy|musical)\b.*\b(shows?|series|tv)\b|\bgolden globes?\b.*\b(shows?|series|tv)\b.*\b(comedy|musical)\b/, 'golden_globe_best_comedy_series', 'Golden Globe, Comedy Series'],
  [/\bgolden globes?\b.*\b(shows?|series|tv)\b|\bgolden globes?\b.*\bdrama series\b/, 'golden_globe_best_drama_series', 'Golden Globe, Drama Series'],
  [/\bgolden globes?\b.*\b(comedy|musical)\b/, 'golden_globe_best_comedy_film', 'Golden Globe, Comedy/Musical'],
  [/\bgolden globes?\b/, 'golden_globe_best_drama_film', 'Golden Globe, Drama'],
  [/\bemmys?\b.*\bcomed(y|ies)\b/, 'emmy_best_comedy_series', 'Emmy, Comedy Series'],
  [/\bemmys?\b/, 'emmy_best_drama_series', 'Emmy, Drama Series'],
  [/\bbaftas?\b/, 'bafta_best_film', 'BAFTA, Best Film'],
  [/\bpalme d'?or\b|\bcannes\b/, 'palme_dor', "Palme d'Or"],
  [/\bgolden lion\b|\bvenice\b/, 'golden_lion', 'Golden Lion'],
];
// Words that belong to award phrases (removed with them).
const AWARD_NOISE = /\b(oscars?|academy awards?|oscar[\s-]winning|golden globes?|emmys?|baftas?|palme d'?or|cannes|golden lion|venice|best picture|best actor|best actress|best director|best animated( feature)?|best (international|foreign)( feature| film)?|award[\s-]?winning|awards?|winners?|winning|won|nominees?|nominated|nominations?)\b/g;

const PROVIDERS: Array<[RegExp, number, string]> = [
  [/\bnetflix\b/, 8, 'Netflix'],
  [/\b(amazon )?prime( video)?\b|\bamazon\b/, 9, 'Prime Video'],
  [/\bhulu\b/, 15, 'Hulu'],
  [/\bdisney\s?(\+|plus)?\b/, 337, 'Disney+'],
  [/\bapple\s?tv\s?(\+|plus)?\b/, 350, 'Apple TV+'],
  [/\bpeacock\b/, 386, 'Peacock'],
  [/\bparamount\s?(\+|plus)?\b/, 531, 'Paramount+'],
  [/\bhbo( max)?\b|\bmax\b/, 1899, 'HBO Max'],
];

const LANGUAGES: Array<[RegExp, string, string]> = [
  [/\bkorean\b|\bk[\s-]?dramas?\b/, 'ko', 'Korean'],
  [/\bjapanese\b|\banimes?\b/, 'ja', 'Japanese'],
  [/\bfrench\b/, 'fr', 'French'],
  [/\bspanish\b/, 'es', 'Spanish'],
  [/\bitalian\b/, 'it', 'Italian'],
  [/\bgerman\b/, 'de', 'German'],
  [/\bhindi\b|\bbollywood\b|\bindian\b/, 'hi', 'Hindi'],
  [/\bchinese\b|\bmandarin\b|\bcantonese\b/, 'zh', 'Chinese'],
  [/\bdanish\b/, 'da', 'Danish'],
  [/\bswedish\b/, 'sv', 'Swedish'],
  [/\bnorwegian\b/, 'no', 'Norwegian'],
  [/\bturkish\b/, 'tr', 'Turkish'],
  [/\bbritish\b|\bbrit\b/, 'en', 'British'],
];

const PERSONAL = /\b(for me|i'?d (like|love|enjoy)|i would (like|love|enjoy)|i might (like|love|enjoy)|i'?ll (like|love)|based on (my|what i)[\w\s']*?(watch(ed|ing)?|history|taste|likes?d?|swipes?)|my taste|recommend(ed|ations?)?( for me| me)?|suggest(ions)?( for me| me)?|picks for me)\b/;

const FILLER = new Set([
  'a', 'an', 'the', 'some', 'any', 'all', 'of', 'in', 'from', 'to', 'for', 'and', 'or', 'with', 'by', 'on',
  'that', 'which', 'are', 'is', 'were', 'was', 'me', 'i', 'my', 'show', 'give', 'find', 'want', 'watch',
  'good', 'great', 'something', 'stuff', 'things', 'about', 'please', 'list', 'what', 'whats', "what's",
  'years', 'year', 'ones', 'starring', 'featuring', 'directed', 'stream', 'streaming', 'available', 'last',
  'past', 'recent', 'new', 'latest', 'old', 'classic', 'classics', 'top', 'best', 'rated', 'highly',
]);

const titleCase = (s: string) => s.replace(/\b\w/g, c => c.toUpperCase());

export function parseQuery(raw: string, now = new Date()): Parsed {
  const year = now.getFullYear();
  let q = ` ${raw.toLowerCase().replace(/[“”"]/g, '').replace(/[^\p{L}\p{N}'+\-\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `;
  const p: Parsed = { genres: [], keywords: [], people: [], providers: [], personal: false, rest: '', understood: [] };
  const take = (re: RegExp) => { q = q.replace(re, ' '); };

  // "movies like inception" / "similar to the office" (before anything eats the title words).
  const sim = q.match(/\b(?:similar to|in the vein of|(?:movies?|films?|shows?|series|something|anything|stuff|ones?)\s+like)\s+(.+?)\s*$/);
  if (sim && !/^(i|me|that i)\b/.test(sim[1])) {
    p.similarTo = sim[1].trim();
    q = q.slice(0, sim.index!) + ' ' + (sim[0].match(/^(movies?|films?|shows?|series)/)?.[0] ?? '') + ' ';
  }

  if (PERSONAL.test(q)) { p.personal = true; take(new RegExp(PERSONAL.source, 'g')); }

  // Awards
  for (const [re, id, label] of AWARD_RULES) {
    if (re.test(q)) { p.award = id; p.understood.push(label); break; }
  }
  if (p.award) {
    if (/\bnominat|\bnominees?\b/.test(q)) { p.nominees = true; p.understood.push('incl. nominees'); }
    take(AWARD_NOISE);
    // "best drama", "best comedy series": part of the award's name, not a genre or a sort order.
    if (/^(golden_globe|emmy)/.test(p.award)) take(/\b(best\s+)?(motion picture\s+)?(drama|comed(y|ies)|musical)( series| film| picture)?\b/g);
    take(/\bbest\b/g);
  }

  // Years
  const n = '(\\d{1,2}|' + Object.keys(NUM_WORDS).join('|') + ')';
  const toN = (s: string) => NUM_WORDS[s] ?? Number(s);
  let m: RegExpMatchArray | null;
  if ((m = q.match(new RegExp(`\\b(?:last|past|previous)\\s+${n}\\s+years?\\b`)))) {
    const k = toN(m[1]); p.yearFrom = year - k + 1; p.yearTo = year; take(new RegExp(m[0]));
  } else if ((m = q.match(new RegExp(`\\b(?:last|past|previous)\\s+${n}\\s+(?:decades?)\\b`)))) {
    const k = toN(m[1]); p.yearFrom = year - 10 * k + 1; p.yearTo = year; take(new RegExp(m[0]));
  } else if ((m = q.match(/\bbetween\s+((?:19|20)\d\d)\s+(?:and|-|to)\s+((?:19|20)\d\d)\b|\b((?:19|20)\d\d)\s*(?:-|–|to)\s*((?:19|20)\d\d)\b/))) {
    p.yearFrom = Number(m[1] ?? m[3]); p.yearTo = Number(m[2] ?? m[4]); take(new RegExp(m[0]));
  } else if ((m = q.match(/\b(?:since|after|from)\s+((?:19|20)\d\d)\b/))) {
    p.yearFrom = Number(m[1]); p.yearTo = year; take(new RegExp(m[0]));
  } else if ((m = q.match(/\bbefore\s+((?:19|20)\d\d)\b/))) {
    p.yearTo = Number(m[1]) - 1; take(new RegExp(m[0]));
  } else if ((m = q.match(/\b(?:the\s+)?(?:'|19|20)?(\d)0'?s\b/))) {
    const d = Number(m[1]);
    const full = m[0].includes('20') && !m[0].includes('19') ? 2000 + d * 10 : d <= 2 && !m[0].includes('19') ? 2000 + d * 10 : 1900 + d * 10;
    p.yearFrom = full; p.yearTo = full + 9; take(new RegExp(m[0].trim()));
  } else if ((m = q.match(/\b(eighties|nineties|seventies|sixties|fifties)\b/))) {
    const d = { fifties: 1950, sixties: 1960, seventies: 1970, eighties: 1980, nineties: 1990 }[m[1]]!;
    p.yearFrom = d; p.yearTo = d + 9; take(new RegExp(m[0]));
  } else if ((m = q.match(/\b(?:in|of|from)?\s*((?:19|20)\d\d)\b/))) {
    p.yearFrom = p.yearTo = Number(m[1]); take(new RegExp(m[0].trim()));
  } else if (/\bthis year\b/.test(q)) {
    p.yearFrom = p.yearTo = year; take(/\bthis year\b/);
  } else if (/\blast year\b/.test(q)) {
    p.yearFrom = p.yearTo = year - 1; take(/\blast year\b/);
  } else if (/\b(new|newest|latest|recent|recently released)\b/.test(q) && !p.award) {
    p.yearFrom = year - 2; p.yearTo = year;
  } else if (/\b(classic|classics|old|older|vintage|golden age)\b/.test(q)) {
    p.yearTo = 1999;
  }
  if (p.yearFrom && p.yearTo) p.understood.push(p.yearFrom === p.yearTo ? String(p.yearFrom) : `${p.yearFrom}–${p.yearTo}`);
  else if (p.yearFrom) p.understood.push(`since ${p.yearFrom}`);
  else if (p.yearTo) p.understood.push(`before ${p.yearTo + 1}`);

  // Services
  for (const [re, id, label] of PROVIDERS) {
    if (re.test(q)) { p.providers.push(id); p.understood.push(label); take(new RegExp(re.source, 'g')); }
  }

  // Languages (before genres: "anime" is both)
  for (const [re, code, label] of LANGUAGES) {
    if (re.test(q)) { p.language = code; p.understood.push(label); if (code !== 'ja' || !/\banimes?\b/.test(q)) take(new RegExp(re.source, 'g')); break; }
  }

  // Type
  if (/\b(tv|shows?|series|sitcoms?|miniseries|docuseries|k[\s-]?dramas?|seasons?|episodes?)\b/.test(q)) p.mediaType = 'tv';
  else if (/\b(movies?|films?|flicks?|cinema)\b/.test(q)) p.mediaType = 'movie';
  take(/\b(tv( shows?)?|shows?|series|miniseries|seasons?|episodes?|movies?|films?|flicks?|cinema)\b/g);

  // Moods/themes, then genres
  for (const [re, kws, gs] of THEME_WORDS) {
    if (re.test(q)) {
      p.keywords.push(...kws);
      for (const g of gs ?? []) if (!p.genres.includes(g)) p.genres.push(g);
      p.understood.push(titleCase((q.match(re)![0]).trim()));
      take(new RegExp(re.source, 'g'));
    }
  }
  for (const [re, gs] of GENRE_WORDS) {
    if (re.test(q)) {
      for (const g of gs) if (!p.genres.includes(g)) p.genres.push(g);
      take(new RegExp(re.source, 'g'));
    }
  }
  for (const g of p.genres) p.understood.push(titleCase(g.replace('_', ' ')).replace('Science Fiction', 'Sci-Fi'));

  // Quality / order
  if (/\b(hidden gems?|underrated|under the radar|lesser[\s-]known)\b/.test(q)) {
    p.sort = 'hidden_gems'; p.understood.push('Hidden gems'); take(/\b(hidden gems?|underrated|under the radar|lesser[\s-]known)\b/g);
  } else if (/\b(best|top|top[\s-]rated|highest[\s-]rated|highly[\s-]rated|greatest|acclaimed|masterpieces?|must[\s-]see|must[\s-]watch)\b/.test(q)) {
    p.sort = 'best_rated'; p.understood.push('Top rated');
  } else if (/\b(popular|trending|everyone'?s watching|hot)\b/.test(q)) {
    p.sort = 'popular'; p.understood.push('Popular'); take(/\b(popular|trending|everyone'?s watching|hot)\b/g);
  } else if (/\b(newest|latest)\b/.test(q)) {
    p.sort = 'newest';
  }

  // Runtime
  if ((m = q.match(/\b(?:under|less than|shorter than)\s+(\d{2,3})\s*(?:min|mins|minutes)\b/))) {
    p.maxRuntime = Number(m[1]); p.understood.push(`Under ${m[1]} min`); take(new RegExp(m[0]));
  } else if ((m = q.match(/\b(?:under|less than)\s+(\d|two|an?)\s*hours?\b/))) {
    const h = m[1] === 'two' ? 2 : /^an?$/.test(m[1]) ? 1 : Number(m[1]);
    p.maxRuntime = h * 60; p.understood.push(`Under ${h} h`); take(new RegExp(m[0]));
  } else if (/\bshort\b/.test(q) && p.mediaType !== 'tv') {
    p.maxRuntime = 100; p.understood.push('Short'); take(/\bshort\b/g);
  }

  // People: "with X", "starring X", "directed by X", "by X", "X's movies"
  q = ` ${q.replace(/\s+/g, ' ').trim()}`;
  const stop = '(?:\\s+(?:in|from|on|that|which|and|or|since|before|after|between|during)\\b|$)';
  const who = q.match(new RegExp(`\\b(directed by|from director|by director|director)\\s+([\\p{L}'\\-]+(?:\\s+[\\p{L}'\\-]+){0,3}?)${stop}`, 'u'))
    ?? q.match(new RegExp(`\\b(starring|featuring|with|by)\\s+([\\p{L}'\\-]+(?:\\s+[\\p{L}'\\-]+){0,3}?)${stop}`, 'u'));
  if (who) {
    const name = who[2].trim().split(' ').filter(w => !FILLER.has(w)).join(' ');
    if (name) {
      p.people.push(name);
      if (/direct/.test(who[1])) p.role = 'director';
      else if (/starring|featuring|with/.test(who[1])) p.role = 'actor';
      take(new RegExp(who[0].trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
  }

  // Ordering words removed only now ("best" may have been part of an award phrase above).
  take(/\b(top[\s-]rated|highest[\s-]rated|highly[\s-]rated|greatest|acclaimed|masterpieces?|must[\s-]see|must[\s-]watch|newest|latest|recently released)\b/g);
  p.rest = q.split(' ').filter(w => w && !FILLER.has(w) && !/^'s$/.test(w)).join(' ').replace(/'s\b/g, '').trim();
  return p;
}

/** Did the request contain anything beyond plain words (so it's not just a title search)? */
export function hasStructure(p: Parsed): boolean {
  return !!(p.mediaType || p.genres.length || p.keywords.length || p.people.length || p.yearFrom || p.yearTo
    || p.award || p.providers.length || p.language || p.sort || p.maxRuntime || p.personal || p.similarTo);
}
