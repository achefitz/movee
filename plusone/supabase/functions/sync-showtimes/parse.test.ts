// npm run test:sync  (Node's built-in test runner; no Deno or network needed)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dayKeys, formatLabel, normTitle, parseClock, parseShowtimes, splitTitle } from './parse.ts';
import { pickMatch } from './tmdb.ts';

const fixture = JSON.parse(readFileSync(new URL('./fixture.lincoln-square.json', import.meta.url), 'utf8'));
// 2026-12-13 04:39 UTC is 11:39pm on Saturday Dec 12 in New York.
const fetchedAt = new Date(fixture.created_at.replace(' UTC', 'Z').replace(' ', 'T'));
const ny = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

test('day labels count from the New York date of the search', () => {
  assert.deepEqual(dayKeys(['Tomorrow', 'Mon', 'Tue', 'Sat'], fetchedAt), ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-19']);
  assert.deepEqual(dayKeys(['Today', 'Tomorrow', 'Mon'], fetchedAt), ['2026-12-12', '2026-12-13', '2026-12-14']);
  assert.deepEqual(dayKeys(['Someday'], fetchedAt), [null]);
});

test('clock times', () => {
  assert.deepEqual(parseClock('9:00am'), [9, 0]);
  assert.deepEqual(parseClock('12:00pm'), [12, 0]);
  assert.deepEqual(parseClock('12:15am'), [0, 15]);
  assert.deepEqual(parseClock('10:45 PM'), [22, 45]);
  assert.equal(parseClock('13:00'), null);
});

test('special presentations become formats on the same film', () => {
  assert.deepEqual(splitTitle('Project Hail Mary 70MM'), { title: 'Project Hail Mary', extra: '70mm' });
  assert.deepEqual(splitTitle('Dune: Part Three - The IMAX 70mm Experience'), { title: 'Dune: Part Three', extra: 'IMAX 70mm' });
  assert.deepEqual(splitTitle('Mars Attacks!'), { title: 'Mars Attacks!', extra: null });
  assert.deepEqual(splitTitle('The Odyssey (IMAX)'), { title: 'The Odyssey', extra: 'IMAX' });
  assert.deepEqual(splitTitle('Moulin Rouge! 25 Anniversary'), { title: 'Moulin Rouge!', extra: null });
  assert.deepEqual(splitTitle("It's a Wonderful Life 80th Anniversary"), { title: "It's a Wonderful Life", extra: null });
  assert.equal(formatLabel('(70mm)', '70mm'), '70mm');
  assert.equal(formatLabel('IMAX (70mm)', 'IMAX 70mm'), 'IMAX 70mm');
  assert.equal(formatLabel('Standard', '70mm'), '70mm');
  assert.equal(formatLabel(undefined, null), 'Standard');
});

test('a real Lincoln Square result', () => {
  const rows = parseShowtimes(fixture.showtimes, fetchedAt);
  const debut = rows.filter((r) => r.title === 'The Debut');
  assert.equal(debut.length, 11 + 4 + 9 + 5 + 12 + 2);
  assert.equal(ny.format(debut[0].startsAt), 'Sun, Dec 13, 9:00 AM');
  assert.ok(debut.some((r) => r.format === 'Dolby Cinema'));
  assert.deepEqual([...new Set(rows.filter((r) => r.title === 'Project Hail Mary').map((r) => r.format))], ['70mm']);
  assert.deepEqual([...new Set(rows.filter((r) => r.title === 'Dune: Part Three').map((r) => r.format))], ['IMAX 70mm']);
  // Times already past (or too soon) are dropped.
  assert.equal(parseShowtimes(fixture.showtimes, fetchedAt, new Date('2026-12-17T12:00:00Z')).length, 0);
});

test('shows after midnight belong to the next calendar day', () => {
  const [row] = parseShowtimes([{ day: 'Tomorrow', movies: [{ name: 'Late', showing: [{ type: 'Standard', time: ['12:30am'] }] }] }], fetchedAt);
  assert.equal(ny.format(row.startsAt), 'Mon, Dec 14, 12:30 AM');
});

test('matching names to TMDB', () => {
  const now = new Date('2026-12-13T12:00:00Z');
  assert.equal(normTitle('THIS SYMPHONY MAY CONTAIN HOPE.'), 'this symphony may contain hope');
  const cat = [
    { id: 1, title: 'The Cat in the Hat', release_date: '2003-11-21', popularity: 9 },
    { id: 2, title: 'The Cat in the Hat', release_date: '2026-11-06', popularity: 40 },
  ];
  assert.equal(pickMatch('The Cat in the Hat', cat, now)?.id, 2);
  const moulin = [
    { id: 824, title: 'Moulin Rouge!', release_date: '2001-05-18', popularity: 12 },
    { id: 9001, title: 'Moulin Rouge', release_date: '2026-03-01', popularity: 0.4 },
  ];
  assert.equal(pickMatch('Moulin Rouge!', moulin, now)?.id, 824);
  const blackBall = [
    { id: 326182, title: 'The Black Ball', original_title: 'La boule noire', release_date: '2015-02-17', popularity: 0.5 },
    { id: 1422041, title: 'LA BOLA NEGRA', original_title: 'La bola negra', release_date: '2026-10-16', popularity: 38.5 },
  ];
  assert.equal(pickMatch('The Black Ball', blackBall, now)?.id, 1422041);
  // A classic back in theaters still matches its only film.
  assert.equal(pickMatch('Mars Attacks!', [{ id: 75, title: 'Mars Attacks!', release_date: '1996-12-13', popularity: 5 }], now)?.id, 75);
  // Unrelated results don't.
  assert.equal(pickMatch('Hexed', [{ id: 9, title: 'Hexed: The Return of Everything', release_date: '2026-10-01' }], now), null);
});

test('times are read in the theater\'s own time zone', () => {
  const fetchedAt = new Date('2026-12-12T18:00:00Z');
  const days = [{ day: 'Tomorrow', movies: [{ name: 'Film', showing: [{ type: 'Standard', time: ['7:00pm'] }] }] }];
  assert.equal(parseShowtimes(days, fetchedAt, fetchedAt, 'America/Chicago')[0].startsAt.toISOString(), '2026-12-14T01:00:00.000Z');
  assert.equal(parseShowtimes(days, fetchedAt, fetchedAt, 'America/Los_Angeles')[0].startsAt.toISOString(), '2026-12-14T03:00:00.000Z');
  assert.equal(parseShowtimes(days, fetchedAt, fetchedAt, 'Pacific/Honolulu')[0].startsAt.toISOString(), '2026-12-14T05:00:00.000Z');
  assert.equal(parseShowtimes(days, fetchedAt, fetchedAt, 'America/Phoenix')[0].startsAt.toISOString(), '2026-12-14T02:00:00.000Z');
});
