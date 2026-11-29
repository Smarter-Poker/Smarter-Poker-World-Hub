import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  currentOrUpcomingSeriesFilter,
  isCurrentOrUpcomingSeries,
} from '../src/lib/poker-near-me/seriesWindow.mjs';

// 2026-11-29: the Series tab asked for upcoming=true, which the API read as
// start_date >= today and so hid 22 series that were already running.

test('a running series counts as upcoming; an ended or undated one does not', () => {
  const today = '2026-11-29';
  assert.equal(isCurrentOrUpcomingSeries({ start_date: '2026-11-16', end_date: '2026-12-23' }, today), true);
  assert.equal(isCurrentOrUpcomingSeries({ start_date: '2026-11-29', end_date: '2026-11-29' }, today), true);
  assert.equal(isCurrentOrUpcomingSeries({ start_date: '2026-12-03', end_date: '2026-12-06' }, today), true);
  assert.equal(isCurrentOrUpcomingSeries({ start_date: '2026-11-01', end_date: '2026-11-28' }, today), false);
  assert.equal(isCurrentOrUpcomingSeries({ start_date: '2026-12-10' }, today), true);
  assert.equal(isCurrentOrUpcomingSeries({}, today), false);
});

test('the PostgREST filter says the same thing and refuses a malformed day', () => {
  assert.equal(
    currentOrUpcomingSeriesFilter('2026-11-29'),
    'end_date.gte.2026-11-29,and(end_date.is.null,start_date.gte.2026-11-29)',
  );
  assert.throws(() => currentOrUpcomingSeriesFilter("2026-11-29,id.gt.0"));
});

test('both series tables use the rule when upcoming=true', () => {
  const api = readFileSync(new URL('../pages/api/poker/series.js', import.meta.url), 'utf8');
  assert.match(api, /query = query\.or\(currentOrUpcomingSeriesFilter\(today\)\)/);
  assert.match(api, /psQuery = psQuery\.or\(currentOrUpcomingSeriesFilter\(today\)\)/);
  assert.doesNotMatch(api, /\.gte\('start_date', today\)/);
});
