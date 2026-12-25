/**
 * LAW: search growth is reported once a month, by a job that already runs.
 *
 * The SEO work of December 2026 ended with "nothing checks this by itself; ask
 * me next month". A result nobody is told is a result nobody acts on, so the
 * daily digest now carries it on the first of each month.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { countSearchGrowth, isSearchGrowthDay, loadSearchGrowth, searchGrowthRows } from '../src/lib/dailyDigest/searchGrowth.mjs';
import { buildHtml, buildText } from '../src/lib/dailyDigest/render.mjs';

const user = (id, meta) => ({ id, username: `secret-${id}`, display_name: `Real Name ${id}`, user_metadata: meta });
const USERS = [
  user('a', { acquisition_utm_source: 'google', acquisition_utm_medium: 'organic', acquisition_landing_path: '/learn/hud-stats' }),
  user('b', { acquisition_utm_source: 'google', acquisition_utm_medium: 'organic', acquisition_landing_path: '/learn/hud-stats' }),
  user('c', { acquisition_utm_source: 'chatgpt.com', acquisition_landing_path: '/freerolls' }),
  user('d', { acquisition_utm_source: 'fb', acquisition_utm_medium: 'paid', acquisition_landing_path: '/start' }),
  user('e', {}),
];
const DAY = '2026-12-31';
const NOW = Date.parse('2027-01-01T13:00:00Z');

function database({ data = { counts: { prior_7d: 78 }, users: USERS }, error = null, saved = null, readError = null } = {}) {
  const asked = [];
  return {
    asked,
    rpc: async (name, args) => { asked.push([name, args]); return { data, error }; },
    from: (table) => ({ select: () => ({ eq: (column, value) => {
      asked.push([table, column, value]);
      return { maybeSingle: async () => ({ data: saved, error: readError }) };
    } }) }),
  };
}

test('it is due on the last day of every month and on no other', () => {
  const days = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i, 12)).toISOString().slice(0, 10));
  const due = days.filter(isSearchGrowthDay);
  assert.equal(due.length, 12);
  assert.ok(due.includes('2027-02-28') && due.includes('2027-12-31'));
  assert.equal(isSearchGrowthDay('2028-02-28'), false);
  assert.equal(isSearchGrowthDay('2028-02-29'), true);
  for (const bad of [null, undefined, '', '2027-1-31', 'x']) assert.equal(isSearchGrowthDay(bad), false);
});

test('a page that won a search signup is counted; a paid landing is not', () => {
  const counted = countSearchGrowth({ users: USERS });
  assert.equal(counted.total, 5);
  assert.equal(counted.channels.organic_google, 2);
  assert.equal(counted.channels.organic_ai, 1);
  assert.deepEqual(counted.ai_engines, { chatgpt: 1 });
  assert.deepEqual(counted.search_pages, [{ path: '/learn/hud-stats', count: 2 }, { path: '/freerolls', count: 1 }]);
});

test('the digest of the first carries it beside last month, with nobody named', async () => {
  const sb = database({ saved: { digest: { search_growth: { channels: { organic_google: 16, organic_ai: 14 } } } } });
  const growth = await loadSearchGrowth(sb, DAY, { now: NOW });
  assert.deepEqual(sb.asked, [
    ['fn_real_human_signup_activity', { p_window_days: 30, p_recent_limit: 1 }],
    ['sp_daily_digest_runs', 'day', '2026-11-30'],
  ]);
  assert.doesNotMatch(JSON.stringify(growth), /secret|Real Name/);
  const digest = { day: DAY, metrics: {}, attention: [], search_growth: growth };
  const text = buildText(digest, {});
  assert.match(text, /SEARCH GROWTH, LAST 30 DAYS\nNew Players: 5 {2}\(78 In The 30 Days Before\)\nGoogle Search: 2 {2}\(16 Last Month\)\nAI Assistants: 1 {2}\(14 Last Month · ChatGPT 1\)/);
  assert.match(text, /Pages That Won Them: 2 {2}\(\/learn\/hud-stats \(2\), \/freerolls \(1\)\)/);
  assert.match(buildHtml(digest, {}), /Search Growth, Last 30 Days/);
  assert.doesNotMatch(buildHtml({ ...digest, search_growth: null }, {}), /Search Growth/);
});

test('the first month has nothing to compare by source, and says nothing false', async () => {
  const growth = await loadSearchGrowth(database(), DAY, { now: NOW });
  assert.equal(growth.prior, null);
  assert.doesNotMatch(JSON.stringify(searchGrowthRows({ search_growth: growth })), /Last Month/);
});

test('a failed read says so, never a zero, and never throws', async () => {
  const refused = await loadSearchGrowth(database({ data: null, error: { message: 'refused' } }), DAY, { now: NOW });
  assert.deepEqual(searchGrowthRows({ search_growth: refused }), [['Search Growth', 'Unavailable', 'refused', true]]);
  assert.deepEqual(await loadSearchGrowth(database({ data: null }), DAY, { now: NOW }), { error: 'Report unavailable' });
  const thrown = await loadSearchGrowth({ rpc: async () => { throw new Error('down'); } }, DAY, { now: NOW });
  assert.deepEqual(thrown, { error: 'down' });
});

test('an old day run again by hand is not given today\'s players', async () => {
  const sb = database();
  assert.equal(await loadSearchGrowth(sb, DAY, { now: NOW + 5 * 86_400_000 }), null);
  assert.equal(await loadSearchGrowth(sb, '2026-12-30', { now: NOW }), null);
  assert.deepEqual(sb.asked, []);
});

test('the digest job loads it, and saves it for next month to read', () => {
  const assemble = fs.readFileSync(new URL('../src/lib/dailyDigest/assemble.mjs', import.meta.url), 'utf8');
  assert.match(assemble, /await loadSearchGrowth\(sb, day\)/);
  assert.match(assemble, /digest\.search_growth = searchGrowth/);
  assert.match(fs.readFileSync(new URL('../pages/api/cron/daily-digest.js', import.meta.url), 'utf8'), /p_digest: out\.digest/);
});
