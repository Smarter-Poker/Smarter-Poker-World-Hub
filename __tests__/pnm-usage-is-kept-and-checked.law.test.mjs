/**
 * Poker Near Me sent an event for every search, call and directions tap, and the route
 * only logged it, so nobody could say what players use. Three buttons sent events the
 * route refused. Counts are kept now, with nothing in them about a person (2026-12-31).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadRoute, fakeRes } from './helpers/route-harness.mjs';
import * as discoverySearch from '../src/lib/poker-near-me/discoverySearch.mjs';
import { pnmPageName } from '../src/lib/poker-near-me/attribution.js';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const PHONE = 'Mozilla/5.0 (iPhone)';

async function send(body, { production = true, allowed = true, agent = PHONE } = {}) {
  const calls = [];
  const db = { rpc: async (name, args) => { calls.push([name, { ...args }]); return { data: null, error: null }; } };
  const route = await loadRoute('pages/api/poker/search-telemetry.js', {
    imports: { 'supabase-js': { createClient: () => db }, discoverySearch, isProductionRuntime: { isProductionRuntime: () => production },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: {}, durableCallerKey: () => 'caller', durableRateLimitAllows: async () => allowed } },
    globals: { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k' } }, console: { info() {}, warn() {} } },
  });
  const res = fakeRes();
  await (route.default || route)({ method: 'POST', headers: { 'user-agent': agent }, body }, res);
  return { status: res.statusCode, usage: calls.filter(([name]) => name === 'pnm_count_usage').map(([, args]) => args) };
}

test('a page, a button and an empty search are each counted, with no person in the count', async () => {
  assert.deepEqual((await send({ event_type: 'page_view', surface: 'map', device: 'phone' })).usage,
    [{ p_event: 'page_view', p_surface: 'map', p_device: 'phone', p_empty: false }]);
  const empty = await send({ event_type: 'search_executed', surface: 'global-search', query_bucket: 'dan@example.com', result_count: 0 });
  assert.equal(empty.usage[0].p_empty, true);
  assert.doesNotMatch(JSON.stringify(empty.usage), /dan@|example/);
  assert.deepEqual(Object.keys(empty.usage[0]).sort(), ['p_device', 'p_empty', 'p_event', 'p_surface']);
});

test('a robot, a test site and a flood are not counted', async () => {
  for (const site of [{ agent: 'Googlebot/2.1' }, { production: false }, { allowed: false }]) {
    assert.deepEqual((await send({ event_type: 'page_view', surface: 'map' }, site)).usage, []);
  }
});

test('every event the pages send is one the route accepts', () => {
  const accepted = new Set([...read('pages/api/poker/search-telemetry.js').split('const ALLOWED_EVENTS')[1].split(']);')[0].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]));
  const helper = new Set([...read('src/lib/poker-near-me/attribution.js').split('ALLOWED_ATTRIBUTION_EVENTS = new Set([')[1].split(']);')[0].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]));
  const walk = (dir) => fs.readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}${e.name}/`) : [`${dir}${e.name}`]));
  const sent = new Set();
  for (const file of [...walk('src/components/poker-near-me/'), ...walk('pages/hub/poker-near-me/'), ...walk('pages/hub/venues/')]) {
    const source = read(file);
    for (const m of source.matchAll(/trackPnmAttribution\(\s*'([a-z_]+)'/g)) { sent.add(m[1]); assert.ok(helper.has(m[1]), `${file} sends ${m[1]}, which the helper drops`); }
  }
  assert.ok(sent.size >= 8 && sent.has('page_view'));
  for (const event of [...sent, ...helper]) assert.ok(accepted.has(event), `the route refuses ${event}`);
});

test('a page is counted by what it is, never by the city or room in its address', () => {
  assert.equal(pnmPageName('/hub/poker-near-me/map?x=1'), 'map');
  assert.equal(pnmPageName('/hub/poker-near-me/in/il/chicago'), 'locations');
  assert.equal(pnmPageName('/hub/venues/3096'), 'venue-page');
  assert.equal(pnmPageName('/hub/series/12'), 'series-page');
  assert.equal(pnmPageName('/hub/tours/MSPT'), 'tour-page');
  assert.equal(pnmPageName('/hub/home-games'), 'home-games');
  assert.match(read('src/components/poker-near-me/PokerNearMeFamilyNav.jsx'), /trackPnmAttribution\('page_view', \{ surface: pnmPageName\(path\) \}\)/);
});

test('the table cannot hold a person and no browser can read it', () => {
  const sql = read('supabase/migrations/20270101042818_poker_near_me_keeps_its_usage_counts.sql');
  const table = sql.slice(sql.indexOf('CREATE TABLE'), sql.indexOf('COMMENT ON TABLE'));
  assert.deepEqual([...table.matchAll(/^ (\w+) (?:date|text|integer)/gm)].map((m) => m[1]), ['day', 'event', 'surface', 'device', 'uses', 'empty']);
  assert.match(sql, /REVOKE ALL ON TABLE public\.pnm_usage_daily FROM PUBLIC,anon,authenticated,service_role/);
  assert.match(read('pages/hub/admin/pnm-search-gaps.js'), /<PnmUsage rows=\{state\.usage\}/);
});

test('Poker Near Me is opened on a phone every four hours, and a failure raises an alert', () => {
  const flow = read('.github/workflows/hub-live-check.yml');
  const job = flow.slice(flow.indexOf('\n  poker-near-me:'));
  assert.match(job, /node scripts\/qualification\/pokerNearMeLive\.mjs/);
  assert.match(job, /gh issue create --title "\$title" --label pnm-live/);
  const check = read('scripts/qualification/pokerNearMeLive.mjs');
  for (const name of ['Rooms appear on the map', 'A tapped map fills the screen', 'Search finds rooms in a named city', 'Today has tournaments', 'A room page answers on its first screen', 'The front page names a place to play', 'The Live Games map has pins on a first visit']) assert.ok(check.includes(name), name);
  assert.match(check, /search-telemetry\|search-gaps/, 'the check must not count itself as a player');
});
