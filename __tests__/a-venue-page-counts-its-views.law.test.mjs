// LAW: a room page view is counted once, says nothing about the reader, and is shown only when real (2026-12-31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { loadRoute, fakeRes } from './helpers/route-harness.mjs';
import { countVenueView, VENUE_VIEWS_SHOWN_FROM } from '../src/lib/poker-near-me/attribution.js';
import { weekRows } from '../src/lib/dailyDigest/homeGames.mjs';
import { loadPokerNearMeWeek } from '../src/lib/dailyDigest/assemble.mjs';
import * as discoverySearch from '../src/lib/poker-near-me/discoverySearch.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const file = readdirSync(new URL('../supabase/migrations/', import.meta.url)).find((f) => f.endsWith('_a_venue_page_counts_its_views.sql'));
const sql = read(`supabase/migrations/${file}`);

const READER = { host: 'smarter.poker', 'user-agent': 'Mozilla/5.0 (iPhone)' };
async function visit(body, { production = true, allowed = true, agent = READER['user-agent'] } = {}) {
  const calls = [];
  const db = { rpc: async (name, args) => { calls.push([name, args]); return { data: 31, error: null }; } };
  const route = await loadRoute('pages/api/poker/search-telemetry.js', {
    imports: { 'supabase-js': { createClient: () => db }, discoverySearch, isProductionRuntime: { isProductionRuntime: () => production },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: {}, durableCallerKey: () => 'caller', durableRateLimitAllows: async () => allowed } },
    globals: { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k' } } },
  });
  const res = fakeRes();
  await (route.default || route)({ method: 'POST', headers: { ...READER, 'user-agent': agent }, body }, res);
  return { calls, body: res.body };
}

test('a reader is counted; a robot, a test site, a flood and a bad address are not', async () => {
  const live = await visit({ event_type: 'venue_view', venue_id: 2893 });
  assert.equal(JSON.stringify(live.calls), JSON.stringify([['pnm_count_venue_view', { p_venue: 2893 }]])); assert.equal(live.body.views, 31);
  for (const [body, site] of [[{ venue_id: 1 }, { agent: 'Googlebot/2.1' }], [{ venue_id: 1 }, { production: false }], [{ venue_id: 1 }, { allowed: false }], [{ venue_id: 'x' }, {}]]) {
    const other = await visit({ event_type: 'venue_view', ...body }, site); assert.equal(other.calls.length, 0); assert.equal(other.body.views, null);
  }
});

test('one tab counts once, and a small number is not shown', async () => {
  const kept = new Map(); let asked = 0; let answer = VENUE_VIEWS_SHOWN_FROM - 1;
  const saved = { window: globalThis.window, fetch: globalThis.fetch };
  globalThis.window = { sessionStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) } };
  globalThis.fetch = async () => { asked += 1; return Response.json({ views: answer }); };
  try {
    assert.equal(await countVenueView(5), null); assert.equal(await countVenueView(5), null); assert.equal(asked, 1);
    answer = 42; assert.equal(await countVenueView(6), 42); assert.equal(await countVenueView(6), 42); assert.equal(asked, 2);
    assert.equal(await countVenueView('no'), null);
    globalThis.fetch = async () => { throw new Error('offline'); }; assert.equal(await countVenueView(7), null);
  } finally { globalThis.window = saved.window; globalThis.fetch = saved.fetch; }
});

test('the table holds a venue, a day and a number, and no browser can read it', () => {
  const table = sql.slice(sql.indexOf('CREATE TABLE public.pnm_venue_views('), sql.indexOf('ALTER TABLE public.pnm_venue_views'));
  assert.deepEqual([...table.matchAll(/(?:^|,)\s*(\w+) (?:integer|date|text|uuid|inet|timestamptz|jsonb)/gm)].map((m) => m[1]), ['venue_id', 'day', 'views']);
  assert.match(sql, /REVOKE ALL ON TABLE public\.pnm_venue_views FROM PUBLIC,anon,authenticated,service_role/);
  assert.match(sql, /v\.is_active AND NOT coalesce\(v\.is_suppressed,false\) AND v\.home_group_id IS NULL/);
  assert.match(sql, /NOT smarter_private\.hg_is_fixture_group\(g\.group_id\)/, 'test games are not real games');
});

test('the weekly scorecard shows the week before, and an unreadable week is never a zero', async () => {
  const week = { venueViews: [310, 120], claims: [2, 0], games: [4, 1], checkins: [3, 3], reviews: [0, 0], emailsSent: [20, 0], replies: [5, 0] };
  assert.deepEqual(weekRows({ poker_near_me_week: week })[0].slice(0, 3), ['Room Pages Opened', '310', '120 the week before. By real visitors']);
  assert.equal(weekRows({ poker_near_me_week: week }).length, 7);
  assert.deepEqual(weekRows({ poker_near_me_week: { error: 'down' } })[0].slice(0, 2), ['Week Report', 'Unavailable']);
  assert.deepEqual(weekRows({}), []);
  assert.deepEqual(await loadPokerNearMeWeek({ rpc: async () => ({ data: null, error: { message: 'down' } }) }, { attempts: 1, tries: 1, delayMs: 0, baseMs: 0 }), { error: 'down' });
});
