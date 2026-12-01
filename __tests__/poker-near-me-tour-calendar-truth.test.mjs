import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

import { tourStopRange } from '../src/lib/poker-near-me/tourStopCalendar.mjs';

const api = readFileSync(new URL('../pages/api/poker/tours.js', import.meta.url), 'utf8');
const body = api.slice(api.indexOf('function getUpcomingSeries('), api.indexOf('// ─── Fallback city coordinates'));
// The poker day is supplied, as the platform's America/Chicago calendar day.
function upcoming(stops, today) {
  const context = vm.createContext({ tourStopRange, tourCalendarToday: () => today });
  vm.runInContext(`${body}; this.getUpcomingSeries = getUpcomingSeries;`, context);
  return JSON.parse(JSON.stringify(context.getUpcomingSeries(null, [{ tour_code: 'TEST', stops_2026: stops }])));
}

test('expired 2026 catalog stops never become invented 2027 tour stops', () => {
  assert.deepEqual(upcoming([{ dates: 'Jan 26 - Jan 31', start_date: '2026-01-26', end_date: '2026-01-31', name: 'Past' }], '2026-10-09'), []);
  assert.deepEqual(upcoming([{ dates: 'Oct 20 - Nov 1', start_date: '2026-10-20', end_date: '2026-11-01', name: 'Past' }], '2027-01-09'), []);
});

test('stops are read by their own dates: ISO dates, explicit years and December-to-January ranges survive', () => {
  const rows = upcoming([
    { dates: 'Oct 20 - Nov 1', start_date: '2026-10-20', end_date: '2026-11-01' },
    { dates: 'Dec 28 - Jan 5', start_date: '2026-12-28', end_date: '2027-01-05' },
    { dates: 'Feb 3 2027 - Feb 11 2027' },
    { dates: 'TBD' },
  ], '2026-10-09');
  assert.deepEqual(rows.map(row => [row.start_date, row.end_date]), [
    ['2026-10-20', '2026-11-01'],
    ['2026-12-28', '2027-01-05'],
    ['2027-02-03', '2027-02-11'],
  ]);
});

test('no year is assumed: a bare "Oct 20 - Nov 1" with no ISO dates is undated (2026-11-30)', () => {
  assert.deepEqual(upcoming([{ dates: 'Oct 20 - Nov 1' }], '2026-10-09'), []);
  assert.doesNotMatch(api, /const SCHEDULE_YEAR/);
});

test('a stop on its last day is still upcoming on the poker calendar day', () => {
  // 03:40 UTC on Nov 30 is Nov 29 in Chicago: the stop has not ended.
  assert.equal(upcoming([{ start_date: '2026-11-13', end_date: '2026-11-29' }], '2026-11-29').length, 1);
  assert.equal(upcoming([{ start_date: '2026-11-13', end_date: '2026-11-29' }], '2026-11-30').length, 0);
});

test('tour metadata uses the recorded update, never the registry creation date as freshness', () => {
  assert.match(api, /last_updated: tourRegistry\.metadata\?\.last_updated \|\| null/);
});
