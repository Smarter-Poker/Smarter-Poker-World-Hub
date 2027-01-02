// The saved search alert sweep (2026-12-22), run against a database double
// that keeps the contract of hg_claim_saved_search_alerts and
// hg_finish_saved_search_alert (the SQL itself is proven on PostgreSQL 17 in
// home-game-saved-searches-postgres.test.mjs). Discovery is the REAL
// discoverHomeGames, in-process, over the double's rows: the same code the
// public route answers with.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { sweepSavedSearchAlerts, readListedGroups, SWEEP_CLAIM_LIMIT, SWEEP_BUDGET_MS, SWEEP_MAX_PAGES, SWEEP_MAX_FRESH } from '../src/lib/home-games/savedSearchAlerts.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const HOUR = 3600000;
const value = (over = {}) => ({ search: '', sortBy: 'default', prefs: {},
  filters: { radius: 'Any', gameType: 'all', format: 'all', selectedState: 'IL' }, ...over });
const future = (days) => new Date(Date.now() + days * 24 * HOUR).toISOString().slice(0, 10);

function database({ searches = [], groups = [], games = [], rsvps = [], members = [], paused = false } = {}) {
  const state = {
    clock: Date.now(), paused, notifications: [], finishes: [], claims: 0, failTable: null, failRpc: null,
    searches: searches.map((s, i) => ({ id: 's' + (i + 1), user: 'ann', name: 'Search ' + (i + 1), value: value(), seen: [], alerts: true,
      baselined: true, lat: null, lng: null, checkedAt: null, claim: null, alertedAt: null, ...s })),
    tables: {
      commander_home_groups: groups.map((g) => ({ is_active: true, is_private: false, state: 'IL', city: 'Joliet', member_count: 5,
        created_at: new Date().toISOString(), last_activity_at: new Date().toISOString(), timezone: 'America/Chicago', requires_approval: true, owner_id: 'host', inactivity_hidden_sent_at: null, ...g })),
      social_pages: groups.map((g) => ({ linked_entity_type: 'home_group', linked_entity_id: String(g.id), slug: g.slug ?? 'page-' + g.id, is_public: true })),
      commander_home_games: games.map((e) => ({ status: 'scheduled', start_time: '19:00:00', timezone: 'America/Chicago', max_players: 9, ...e })),
      commander_home_rsvps: rsvps,
      hg_feature_switches: [],
    },
  };
  class Query {
    constructor(table) { this.table = table; this.filters = []; this.start = 0; this.end = null; }
    select() { return this; }
    eq(key, v) { this.filters.push((row) => row[key] === v); return this; }
    in(key, values) { this.filters.push((row) => values.map(String).includes(String(row[key]))); return this; }
    gte(key, v) { if (key === 'scheduled_date') this.filters.push((row) => row[key] >= v); return this; }
    lte() { return this; } not() { return this; } is() { return this; } or() { return this; } order() { return this; } ilike() { return this; }
    range(start, end) { this.start = start; this.end = end; return this; }
    then(resolve, reject) {
      if (state.failTable === this.table) return Promise.resolve({ data: null, error: { message: 'Sensitive Database Detail' } }).then(resolve, reject);
      let rows = this.table === 'hg_feature_switches'
        ? [{ key: 'saved_search_alerts', enabled: !state.paused }]
        : (state.tables[this.table] || []).filter((row) => this.filters.every((f) => f(row)));
      rows = rows.slice(this.start, this.end === null ? undefined : this.end + 1);
      return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
    }
  }
  const rpc = async (name, args) => {
    if (state.failRpc === name) return { data: null, error: { message: 'down' } };
    if (name === 'hg_hosts_verified') return { data: {}, error: null };
    if (name === 'hg_claim_saved_search_alerts') {
      state.claims += 1;
      if (state.paused) return { data: [], error: null };
      const due = state.searches.filter((s) => s.alerts && (s.checkedAt == null || s.checkedAt < state.clock - 30 * 60000))
        // As installed: ORDER BY checked_at NULLS FIRST, id.
        .sort((a, b) => (a.checkedAt ?? -1) - (b.checkedAt ?? -1) || a.id.localeCompare(b.id, 'en', { numeric: true }))
        .slice(0, Math.min(Math.max(args.p_limit, 1), 50));
      // One statement: the stamp and the token are set as the rows are taken.
      return { data: due.map((s) => { s.checkedAt = state.clock; s.claim = 'claim-' + state.claims + '-' + s.id;
        return { search_id: s.id, claim_id: s.claim, owner_id: s.user, search_name: s.name, search_value: s.value, seen_marks: [...s.seen],
          point_lat: s.lat, point_lng: s.lng }; }), error: null };
    }
    if (name === 'hg_finish_saved_search_alert') {
      state.finishes.push(args);
      const s = state.searches.find((x) => x.id === args.p_id && x.claim === args.p_claim);
      if (!s) return { data: { ok: false, reason: 'claim_lost' }, error: null };
      s.claim = null;
      const sent = args.p_fresh.filter((f) => !s.seen.includes(f.fp) && !members.some((m) => m.group === f.group && m.user === s.user));
      if (!sent.length) { s.baselined = true; return { data: { ok: true, alerted: false, matches: 0 }, error: null }; }
      if (!s.baselined) { s.baselined = args.p_more !== true; s.seen = [...sent.map((f) => f.fp), ...s.seen]; return { data: { ok: true, alerted: false, matches: sent.length, reason: 'baseline' }, error: null }; }
      if (s.alertedAt != null && s.alertedAt > state.clock - 12 * HOUR) return { data: { ok: true, alerted: false, matches: sent.length, reason: 'recently_alerted' }, error: null };
      state.notifications.push({ user: s.user, search: s.id, groups: sent.map((f) => f.group) });
      s.alertedAt = state.clock; s.seen = [...sent.map((f) => f.fp), ...s.seen];
      return { data: { ok: true, alerted: true, matches: sent.length }, error: null };
    }
    throw new Error('Unexpected RPC ' + name);
  };
  return { state, db: { from: (table) => new Query(table), rpc } };
}
const listed = () => ({
  groups: [{ id: 'g1', name: 'Friday Game', slug: 'friday-game' }, { id: 'g2', name: 'Texas Game', slug: 'texas-game', state: 'TX' }],
  games: [{ id: 'e1', group_id: 'g1', scheduled_date: future(3) }, { id: 'e2', group_id: 'g2', scheduled_date: future(3) }],
});
const sweep = (db, state, options) => sweepSavedSearchAlerts(db, { clock: () => state.clock, ...options });

test('the bounds are the ones the dispatcher is promised', () => {
  assert.equal(SWEEP_CLAIM_LIMIT, 20);
  // The sweep is awaited before the main push batch: three seconds is the most it may add to a minute.
  assert.equal(SWEEP_BUDGET_MS, 3000);
  assert.ok(SWEEP_MAX_PAGES >= 2 && SWEEP_MAX_PAGES <= 20);
});

test('a search with alerts off is never claimed, checked or alerted', async () => {
  const { db, state } = database({ ...listed(), searches: [{ alerts: false }] });
  assert.deepEqual(await sweep(db, state), { paused: false, claimed: 0, checked: 0, alerted: 0, failed: 0 });
  assert.equal(state.notifications.length, 0);
  assert.equal(state.finishes.length, 0);
});

test('a new listed game with an open seat is alerted once, through real discovery, and never again', async () => {
  const { db, state } = database({ ...listed(), searches: [{}] });
  assert.deepEqual(await sweep(db, state), { paused: false, claimed: 1, checked: 1, alerted: 1, failed: 0 });
  // Only the Illinois game matches the saved state filter; the sweep sends ids and fingerprints, nothing else.
  assert.deepEqual(state.finishes[0].p_fresh, [{ group: 'g1', fp: `g1:${future(3)}:19:00:00:true` }]);
  assert.deepEqual(Object.keys(state.finishes[0]).sort(), ['p_claim', 'p_fresh', 'p_id', 'p_more']);
  assert.deepEqual(state.notifications, [{ user: 'ann', search: 's1', groups: ['g1'] }]);
  // Inside 30 minutes it is not due; after it, nothing is new.
  assert.equal((await sweep(db, state)).claimed, 0);
  state.clock += 31 * 60000;
  assert.deepEqual(await sweep(db, state), { paused: false, claimed: 1, checked: 1, alerted: 0, failed: 0 });
  assert.deepEqual(state.finishes[1].p_fresh, [], 'the announced game is not sent again');
  assert.equal(state.notifications.length, 1);
});

test('a full game, closed RSVPs and a game the player already belongs to are not alerted', async () => {
  const base = listed();
  const full = database({ ...base, searches: [{}], rsvps: Array.from({ length: 9 }, (_, i) => ({ id: 'r' + i, game_id: 'e1', response: 'yes', bringing_guests: 0 })) });
  assert.equal((await sweep(full.db, full.state)).alerted, 0);
  assert.deepEqual(full.state.finishes[0].p_fresh, [], 'no open seat');
  const closed = database({ groups: base.groups, games: [{ ...base.games[0], rsvps_closed: true }], searches: [{}] });
  assert.equal((await sweep(closed.db, closed.state)).alerted, 0);
  assert.deepEqual(closed.state.finishes[0].p_fresh, []);
  const member = database({ ...base, searches: [{}], members: [{ group: 'g1', user: 'ann' }] });
  assert.equal((await sweep(member.db, member.state)).alerted, 0, 'the database drops a group the player is in');
  assert.equal(member.state.notifications.length, 0);
});

test('at most one alert per search per 12 hours; a held match is announced after it', async () => {
  const { db, state } = database({ ...listed(), searches: [{ alertedAt: Date.now() - HOUR }] });
  assert.equal((await sweep(db, state)).alerted, 0);
  assert.equal(state.notifications.length, 0);
  assert.deepEqual(state.searches[0].seen, [], 'held, not marked');
  state.clock += 12 * HOUR;
  assert.equal((await sweep(db, state)).alerted, 1);
  assert.equal(state.notifications.length, 1);
});

test('the first check after an opt-in is a silent baseline', async () => {
  const { db, state } = database({ ...listed(), searches: [{ baselined: false }] });
  assert.equal((await sweep(db, state)).alerted, 0);
  assert.equal(state.notifications.length, 0);
  assert.equal(state.searches[0].seen.length, 1);
});

test('paused: nothing is claimed and nothing is sent', async () => {
  const { db, state } = database({ ...listed(), searches: [{}], paused: true });
  assert.deepEqual(await sweep(db, state), { paused: true, claimed: 0, checked: 0, alerted: 0, failed: 0 });
  assert.equal(state.claims, 0, 'the sweep stops before the claim');
  assert.equal(state.notifications.length, 0);
  state.paused = false;
  assert.equal((await sweep(db, state)).alerted, 1, 'resumed');
});

test('a discovery failure leaves the fingerprints untouched and never throws out of the sweep', async () => {
  const { db, state } = database({ ...listed(), searches: [{ seen: ['kept:1'] }, { user: 'bob' }] });
  for (const failure of [async () => { throw new Error('boom'); }, async () => ({ status: 503, body: { success: false } }),
    async () => ({ status: 200, body: { success: true } }), async () => null]) {
    state.clock += 31 * 60000;
    const stats = await sweep(db, state, { discover: failure });
    assert.deepEqual([stats.claimed, stats.checked, stats.alerted, stats.failed], [2, 0, 0, 2]);
  }
  assert.deepEqual(state.searches[0].seen, ['kept:1']);
  assert.equal(state.finishes.length, 0, 'nothing is recorded for a check that did not finish');
  assert.equal(state.notifications.length, 0);
  // A failed read inside the real discovery core is the same.
  state.clock += 31 * 60000; state.failTable = 'social_pages';
  assert.equal((await sweep(db, state)).failed, 2);
  assert.deepEqual(state.searches[0].seen, ['kept:1']);
  // The search is simply due again, and the next good check alerts.
  state.clock += 31 * 60000; state.failTable = null;
  assert.equal((await sweep(db, state)).alerted, 2);
  // Neither a refused claim, a refused switch read nor a thrown database call escapes.
  state.clock += 31 * 60000; state.failRpc = 'hg_claim_saved_search_alerts';
  assert.deepEqual(await sweep(db, state), { paused: false, claimed: 0, checked: 0, alerted: 0, failed: 1 });
  state.failRpc = 'hg_finish_saved_search_alert';
  assert.equal((await sweep(db, state)).failed, 2);
  assert.equal((await sweepSavedSearchAlerts({ from() { throw new Error('no database'); }, rpc() { throw new Error('no database'); } })).failed, 1);
  assert.equal((await sweepSavedSearchAlerts(null)).failed, 1);
});

test('two overlapping runs never alert the same search twice', async () => {
  const { db, state } = database({ ...listed(), searches: [{}, { user: 'bob' }, { user: 'cat' }] });
  const [a, b] = await Promise.all([sweep(db, state), sweep(db, state)]);
  assert.equal(a.claimed + b.claimed, 3, 'each search is held by exactly one run');
  assert.equal(a.alerted + b.alerted, 3);
  assert.deepEqual(state.notifications.map((n) => n.user).sort(), ['ann', 'bob', 'cat']);
  // A late finish from a run whose claim was replaced is refused.
  const stale = state.finishes[0];
  assert.deepEqual((await db.rpc('hg_finish_saved_search_alert', stale)).data, { ok: false, reason: 'claim_lost' });
  assert.equal(state.notifications.length, 3);
});

test('the work is bounded: twenty searches a run, a hard time budget, and a slow check cannot hold the run', async () => {
  const many = database({ ...listed(), searches: Array.from({ length: 30 }, (_, i) => ({ user: 'u' + i })) });
  const stats = await sweep(many.db, many.state);
  assert.deepEqual([stats.claimed, stats.checked], [20, 20]);
  // The budget is already spent after the first check: the rest are not claimed, so they are first in line next minute.
  const slow = database({ ...listed(), searches: [{}, { user: 'bob' }, { user: 'cat' }] });
  let ticks = 0;
  const spent = await sweepSavedSearchAlerts(slow.db, { clock: () => slow.state.clock + (ticks++ > 1 ? 60000 : 0), budgetMs: 1000 });
  assert.deepEqual([spent.claimed, spent.checked], [1, 1]);
  assert.deepEqual(slow.state.searches.map((s) => s.checkedAt === null), [false, true, true], 'an unreached search is not stamped as checked');
  // A check that never answers is abandoned at the budget.
  const hung = database({ ...listed(), searches: [{}] });
  const started = Date.now();
  const out = await sweepSavedSearchAlerts(hung.db, { discover: () => new Promise(() => {}), budgetMs: 150 });
  assert.deepEqual([out.claimed, out.checked, out.failed], [1, 0, 1]);
  assert.ok(Date.now() - started < 2000);
  assert.equal(hung.state.notifications.length, 0);
});

test('more searches than one run can check are all checked: none is starved', async () => {
  // Until 2026-12-22 a run claimed twenty at once and the twelve it had no time
  // for lost the same race every 30 minutes, for ever.
  for (const cost of [400, 900, 1400]) {
    const { db, state } = database({ searches: Array.from({ length: 20 }, (_, i) => ({ user: 'u' + i })) });
    const checks = new Map();
    const start = state.clock;
    const finish = db.rpc;
    db.rpc = async (name, args) => { if (name === 'hg_finish_saved_search_alert') checks.set(args.p_id, (checks.get(args.p_id) || 0) + 1); return finish(name, args); };
    for (let minute = 0; minute < 180; minute += 1) {
      state.clock = start + minute * 60000;
      const stats = await sweep(db, state, { discover: async () => { state.clock += cost; return { status: 200, body: { success: true, groups: [], pagination: { has_more: false } } }; } });
      assert.equal(stats.failed, 0);
      assert.ok(state.clock - (start + minute * 60000) <= SWEEP_BUDGET_MS, 'the minute is never held longer than the budget');
    }
    assert.equal(checks.size, 20, cost + ' ms a check: every search was checked');
    assert.ok(Math.min(...checks.values()) >= 4 && Math.max(...checks.values()) - Math.min(...checks.values()) <= 1, 'and equally often');
  }
});

test('a search matching more than one check carries never announces the rest as new', async () => {
  const ids = Array.from({ length: 180 }, (_, i) => 'g' + i);
  const { db, state } = database({ searches: [{ baselined: false }], groups: ids.map((id) => ({ id, name: id, slug: id })), games: ids.map((id) => ({ id: 'e' + id, group_id: id, scheduled_date: future(3) })) });
  await sweep(db, state);
  assert.deepEqual([state.finishes[0].p_fresh.length, state.finishes[0].p_more], [100, true]);
  assert.equal(state.searches[0].baselined, false);
  state.clock += 31 * 60000;
  await sweep(db, state);
  assert.deepEqual([state.finishes[1].p_fresh.length, state.finishes[1].p_more], [80, false]);
  assert.equal(state.searches[0].baselined, true);
  assert.equal(state.notifications.length, 0);
});

test('the silent first check marks as many listed games as the database takes', async () => {
  assert.equal(SWEEP_MAX_FRESH, 100, 'hg_finish_saved_search_alert refuses more than 100');
  const sql = read('supabase/migrations/20261222012124_home_game_saved_search_alerts.sql');
  assert.match(sql, /jsonb_array_length\(p_fresh\) > 100/);
  const ids = Array.from({ length: 90 }, (_, i) => 'g' + i);
  const { db, state } = database({ searches: [{ baselined: false }], groups: ids.map((id) => ({ id, name: id })), games: ids.map((id) => ({ id: 'e' + id, group_id: id, scheduled_date: future(3) })) });
  await sweep(db, state);
  assert.equal(state.searches[0].seen.length, 90);
  state.clock += 31 * 60000;
  await sweep(db, state);
  assert.equal(state.notifications.length, 0, 'a game listed before the opt-in is never announced as new');
});

test('a game that already started is never announced, and does not hide the real next one', async () => {
  // Tonight's game began an hour ago, nobody pressed Start, and a player just
  // withdrew: its open seat is not news. Next week's game is.
  const at = new Date(Date.now() - HOUR);
  const [date, time] = [at.toISOString().slice(0, 10), at.toISOString().slice(11, 19)];
  const tonight = { id: 'e0', group_id: 'g1', scheduled_date: date, start_time: time, timezone: 'UTC' };
  const alone = database({ groups: [listed().groups[0]], games: [tonight], searches: [{}] });
  assert.equal((await sweep(alone.db, alone.state)).alerted, 0);
  assert.deepEqual(alone.state.finishes[0].p_fresh, []);
  const both = database({ groups: [listed().groups[0]], games: [tonight, { id: 'e1', group_id: 'g1', scheduled_date: future(7) }], searches: [{}] });
  assert.equal((await sweep(both.db, both.state)).alerted, 1);
  assert.deepEqual(both.state.finishes[0].p_fresh.map((f) => f.fp), [`g1:${future(7)}:19:00:00:true`]);
});

test('a radius search is checked from its coarse point only', async () => {
  const seen = [];
  const { db, state } = database({ searches: [{ value: value({ filters: { radius: 25, gameType: 'all', format: 'all', selectedState: 'all' } }), lat: 41.88, lng: -87.63 },
    { user: 'bob', value: value({ filters: { radius: 25, gameType: 'all', format: 'all', selectedState: 'all' } }) },
    { user: 'cat', value: value({ prefs: { friends: true } }) }] });
  const stats = await sweep(db, state, { discover: async (_db, params) => { seen.push(params); return { status: 200, body: { success: true, groups: [], pagination: { has_more: false } } }; } });
  assert.deepEqual(seen, [{ limit: '100', lat: '41.88', lng: '-87.63', radius_miles: '25', offset: '0' }]);
  // A radius search with no point and a search with a personal filter are released without a discovery read.
  assert.deepEqual([stats.claimed, stats.checked, stats.alerted], [3, 3, 0]);
  assert.deepEqual(state.finishes.map((f) => f.p_fresh), [[], [], []]);
});

test('discovery is read page by page, and a refusal or a broken cursor is an error', async () => {
  const pages = [];
  const paged = async (_db, params) => { pages.push(params.offset); const more = Number(params.offset) < 200;
    return { status: 200, body: { success: true, groups: [{ id: 'p' + params.offset }], pagination: { has_more: more, next_offset: more ? Number(params.offset) + 100 : null } } }; };
  assert.deepEqual(await readListedGroups({}, { limit: '100' }, paged), { groups: [{ id: 'p0' }, { id: 'p100' }, { id: 'p200' }], complete: true });
  assert.deepEqual(pages, ['0', '100', '200']);
  const endless = async (_db, params) => ({ status: 200, body: { success: true, groups: [], pagination: { has_more: true, next_offset: Number(params.offset) + 100 } } });
  assert.equal((await readListedGroups({}, {}, endless)).complete, false, 'bounded pages');
  await assert.rejects(readListedGroups({}, {}, async () => ({ status: 200, body: { success: true, groups: [], pagination: { has_more: true, next_offset: 0 } } })), /Paging/);
  await assert.rejects(readListedGroups({}, {}, async () => ({ status: 400, body: { success: false, error: 'x' } })), /Unavailable/);
});

test('the sweep rides the existing minute dispatcher, isolated, with no schedule of its own', () => {
  const dispatch = read('pages/api/cron/push-dispatch.js');
  assert.match(dispatch, /import \{ sweepSavedSearchAlerts \} from '\.\.\/\.\.\/\.\.\/src\/lib\/home-games\/savedSearchAlerts\.mjs';/);
  assert.match(dispatch, /sweepSavedSearchAlerts\(supabase\)\.catch\(\(\) => \(\{ failed: 1 \}\)\)/, 'a rejection can never reach the dispatcher');
  assert.match(dispatch, /\[stats\.homeEmails, stats\.joinEmails, stats\.homeSavedSearches, stats\.hostNotices, stats\.savedPokerNights, stats\.askedAfterGames, stats\.newPokerNights, stats\.pokerWeek\] = await Promise\.all\(\[/);
  const sweepSource = read('src/lib/home-games/savedSearchAlerts.mjs');
  assert.doesNotMatch(sweepSource, /\bfetch\s*\(|https?:\/\//, 'the server never calls its own HTTP endpoint');
  assert.match(sweepSource, /import \{ discoverHomeGames \} from '\.\/discoverServer\.mjs';/);
  assert.doesNotMatch(read('vercel.json'), /saved-search/);
  assert.doesNotMatch(read('scripts/openclaw-cron-dispatcher.py'), /saved.search/i);
});
