// Late shows belong to the night before (AMC-style listings): npm run test:time
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayRange, isLateShow, showDayKey, showWallTime, upcomingDays, whenLabel } from '../src/lib/time.ts';

const NY = 'America/New_York';
const LA = 'America/Los_Angeles';

test('a 2am show is listed on the day before; 4am and later on its own day', () => {
  assert.equal(showDayKey('2026-12-19T07:00:00Z', NY), '2026-12-18'); // Sat 2:00am NY → Fri
  assert.equal(showDayKey('2026-12-19T08:59:00Z', NY), '2026-12-18'); // 3:59am
  assert.equal(showDayKey('2026-12-19T09:00:00Z', NY), '2026-12-19'); // 4:00am
  assert.equal(showDayKey('2026-12-19T04:59:00Z', NY), '2026-12-18'); // Fri 11:59pm
  assert.equal(showDayKey('2026-12-19T07:00:00Z', LA), '2026-12-18'); // Fri 11pm in LA
});

test('late shows read as the night they belong to', () => {
  const fri6pm = new Date('2026-12-18T23:00:00Z');
  assert.equal(whenLabel('2026-12-19T07:00:00Z', fri6pm, NY), 'Tonight 2:00am');
  assert.equal(whenLabel('2026-12-19T03:00:00Z', fri6pm, NY), 'Today 10:00pm');
  assert.equal(whenLabel('2026-12-20T06:30:00Z', fri6pm, NY), 'Tomorrow night 1:30am');
  assert.equal(whenLabel('2026-12-21T07:00:00Z', fri6pm, NY), 'Sun night 2:00am');
  assert.ok(isLateShow('2026-12-19T07:00:00Z', NY));
  assert.ok(!isLateShow('2026-12-19T09:00:00Z', NY));
});

test('at 1am "Today" is still the evening before', () => {
  const sat1am = new Date('2026-12-19T06:00:00Z');
  assert.equal(upcomingDays(2, sat1am, NY)[0].key, '2026-12-18');
  assert.equal(whenLabel('2026-12-19T07:00:00Z', sat1am, NY), 'Tonight 2:00am');
});

test('a typed late time goes on the next calendar day; a listing day runs 4am to 4am', () => {
  assert.equal(showWallTime('2026-12-18', 2, 0, NY).toISOString(), '2026-12-19T07:00:00.000Z');
  assert.equal(showWallTime('2026-12-18', 19, 30, NY).toISOString(), '2026-12-19T00:30:00.000Z');
  assert.deepEqual(dayRange('2026-12-18', NY), ['2026-12-18T09:00:00.000Z', '2026-12-19T09:00:00.000Z']);
  assert.deepEqual(dayRange('2026-12-31', NY), ['2026-12-31T09:00:00.000Z', '2027-01-01T09:00:00.000Z']);
});
