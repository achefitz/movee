#!/usr/bin/env node
// Snapshot of what's in US theaters now, from TMDB, for the demo backend.
//   TMDB_READ_ACCESS_TOKEN=... node scripts/fetch-tmdb.mjs
// Writes src/data/tmdb-now-playing.json. Showtimes are NOT included: TMDB has none.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'tmdb-now-playing.json');
const COUNT = 12;
const token = process.env.TMDB_READ_ACCESS_TOKEN;
const headers = token ? { Authorization: `Bearer ${token}`, accept: 'application/json' } : { accept: 'application/json' };

async function tmdb(path) {
  const res = await fetch(`https://api.themoviedb.org/3${path}`, { headers });
  if (!res.ok) throw new Error(`TMDB ${path}: HTTP ${res.status}`);
  return res.json();
}

// Gradient behind each poster while it loads, picked from the film's main genre.
const PALETTE = {
  Action: ['#3a0f1e', '#ff4f6d'], Adventure: ['#1f3b73', '#f08a5d'], Animation: ['#2b1a4a', '#ffb3c7'],
  Comedy: ['#43260e', '#ffcf5c'], Crime: ['#1a1a24', '#8a8fa8'], Drama: ['#1f3b73', '#f08a5d'],
  Family: ['#2b1a4a', '#ffb3c7'], Fantasy: ['#2b1a4a', '#9b7bff'], Horror: ['#120a0a', '#b3261e'],
  Music: ['#2b1a4a', '#ff9ccf'], Mystery: ['#0d0d2b', '#5b6cff'], Romance: ['#3a0f1e', '#ff9ccf'],
  'Science Fiction': ['#0d0d2b', '#5b6cff'], Thriller: ['#3a0f1e', '#ff4f6d'], War: ['#2f4a2b', '#d8c36a'],
  Western: ['#43260e', '#d8a35c'], History: ['#2f4a2b', '#d8c36a'], Documentary: ['#2f4a2b', '#d8c36a'],
};
const SHORT_GENRE = { 'Science Fiction': 'Sci-fi' };

const today = new Date();
const daysAgo = (d) => (today - new Date(d)) / 86_400_000;

const pages = await Promise.all([1, 2, 3].map((p) => tmdb(`/movie/now_playing?region=US&language=en-US&page=${p}`)));
const listed = [...new Map(pages.flatMap((p) => p.results).map((m) => [m.id, m])).values()]
  .filter((m) => m.poster_path && !m.adult)
  .sort((a, b) => b.popularity - a.popularity);

const movies = [];
for (const m of listed) {
  if (movies.length >= COUNT) break;
  const d = await tmdb(`/movie/${m.id}?language=en-US&append_to_response=release_dates`);
  const us = d.release_dates?.results?.find((r) => r.iso_3166_1 === 'US')?.release_dates ?? [];
  const theatrical = us.filter((r) => r.type === 2 || r.type === 3).map((r) => r.release_date).sort();
  // In theaters now: a US theatrical release in the last 75 days. Drops old re-releases and streaming-only titles.
  const latest = theatrical.at(-1);
  if (!latest || daysAgo(latest) > 75 || daysAgo(latest) < -1) continue;
  const genre = d.genres?.[0]?.name ?? null;
  const [colorA, colorB] = PALETTE[genre] ?? ['#24232c', '#ff6a4d'];
  movies.push({
    id: `tmdb-${d.id}`,
    title: d.title,
    genre: genre ? SHORT_GENRE[genre] ?? genre : null,
    rating: us.map((r) => r.certification).find((c) => c) ?? null,
    runtimeMin: d.runtime || null,
    posterUrl: `https://image.tmdb.org/t/p/w342${d.poster_path}`,
    backdropUrl: d.backdrop_path ? `https://image.tmdb.org/t/p/w780${d.backdrop_path}` : null,
    colorA,
    colorB,
    // First US theatrical run over a year ago: it's back in theaters, not new.
    rerelease: daysAgo(theatrical[0]) > 365,
  });
}

writeFileSync(OUT, JSON.stringify({ source: 'TMDB now_playing, region US', fetchedAt: today.toISOString(), movies }, null, 2) + '\n');
console.log(`Wrote ${movies.length} films to ${OUT}`);
for (const m of movies) console.log(`  ${m.title} · ${m.genre} · ${m.rating ?? 'NR'} · ${m.runtimeMin ?? '?'} min${m.rerelease ? ' · back in theaters' : ''}`);
