// What a player can trust on a Home Game listing (2026-12-30), run against the real
// routes and pages with a database double:
//   1. the public page gets the host's house rules, tables, tournaments, schedule and
//      time zone again, as named fields; raw settings never leave the server;
//   2. a block in either direction hides the listing and refuses follow, vouch, seat
//      request and message; an unreadable block list never counts as "not blocked";
//   3. the advance payment warnings;
//   4. "Ran 11 Of 12 Scheduled Games" counts only games with proof;
//   5. the embedded schedule shows what is published and nothing else;
//   6. the export before a delete holds totals and no names or addresses.
// To see 1 and 2 fail on the code before the fix: ROUTE_SOURCE_REF=e2deb7c74
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { loadRoute } from './helpers/route-harness.mjs';
import * as blocks from '../src/lib/home-games/playerBlocks.server.mjs';
import * as reliability from '../src/lib/home-games/hostReliability.mjs';
import * as profile from '../src/lib/home-games/publicProfile.mjs';
import * as schedule from '../src/lib/home-games/publicScheduleServer.mjs';
import * as embed from '../src/lib/home-games/scheduleEmbed.mjs';
import * as discovery from '../src/lib/home-games/discoverServer.mjs';
import * as followPrivacy from '../src/lib/home-games/socialFollowPrivacy.mjs';
import * as hostVerification from '../src/lib/home-games/hostVerification.mjs';
import * as playerSchedule from '../src/lib/home-games/playerSchedule.mjs';
import * as geoPrivacy from '../src/lib/home-games/geoPrivacy.js';
import * as locationUtils from '../src/lib/home-games/locationUtils.js';
import * as venueProjection from '../src/lib/home-games/publicVenueProjection.mjs';
import { paymentWordingWarning, PAYMENT_SAFETY } from '../src/lib/home-games/paymentSafety.mjs';
import { REPORT_TOPICS } from '../src/lib/home-games/trustMessages.mjs';
import { sweepSavedSearchAlerts } from '../src/lib/home-games/savedSearchAlerts.mjs';
import { exportGames, exportGroup } from '../src/lib/home-games/groupExport.mjs';
import { campaignDiscord, campaignEmail } from '../src/lib/home-games/promotion.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

const HOST = 'host'; const ANN = 'ann'; const BOB = 'bob';
function world({ blocked = [], failBlocks = false, fail = [], settings = null, privateGroup = false, paused = false, reviews = [], games = [], rsvps = [], tables = [], group: over = {} } = {}) {
  const group = { id: 'g1', owner_id: HOST, name: 'Friday Game', is_active: true, is_private: privateGroup, city: 'Joliet', state: 'IL',
    timezone: 'America/Chicago', member_count: 5, settings, created_at: new Date().toISOString(), last_activity_at: new Date().toISOString(), inactivity_hidden_sent_at: null,
    profiles: { id: HOST, display_name: 'Lee' }, ...over };
  const rows = {
    commander_home_groups: [group],
    social_pages: [{ id: 'p1', slug: 'friday-game', name: 'Friday Game', page_type: 'home_game', is_public: true, linked_entity_type: 'home_group',
      linked_entity_id: 'g1', home_listing: paused ? { paused: true } : null, owner_id: HOST, metadata: {} }],
    commander_home_games: [{ id: 'e1', group_id: 'g1', host_id: HOST, status: 'scheduled', scheduled_date: day(3), start_time: '19:00:00',
      timezone: 'America/Chicago', max_players: 9, title: 'Friday Night', game_type: 'nlhe', stakes: '$1/$2' }, ...games],
    commander_home_members: [{ group_id: 'g1', user_id: ANN, status: 'approved', role: 'member' }],
    commander_home_rsvps: rsvps, commander_home_game_tables: tables, commander_home_game_reviews: reviews,
    blocked_users: blocked.map(([blocker_id, blocked_id]) => ({ blocker_id, blocked_id })),
    hg_feature_switches: [{ key: 'saved_search_alerts', enabled: true }],
  };
  const writes = [];
  const calls = [];
  const from = (table) => {
    const filters = []; let window = null;
    const answer = () => {
      if ((failBlocks && table === 'blocked_users') || fail.includes(table)) return { data: null, error: { message: 'down' } };
      const found = (rows[table] || []).filter((row) => filters.every((f) => f(row)));
      return { data: window ? found.slice(window[0], window[1] + 1) : found, error: null };
    };
    const query = {
      select: () => query, order: () => query, or: () => query, is: () => query, ilike: () => query, limit: () => query, filter: () => query,
      eq(key, value) { if (!key.includes('.')) filters.push((row) => row[key] === value); return query; },
      in(key, values) { assert.ok(values.length <= 100, 'bounded list'); filters.push((row) => values.includes(row[key])); return query; },
      gte(key, value) { if (key === 'scheduled_date') filters.push((row) => row[key] >= value); return query; },
      lte(key, value) { if (key === 'scheduled_date') filters.push((row) => row[key] <= value); return query; },
      not(key, _op, value) { assert.equal(value, null); filters.push((row) => row[key] != null); return query; },
      range(start, end) { window = [start, end]; return query; },
      insert(row) { writes.push([table, 'insert', row]); return query; },
      upsert(row) { writes.push([table, 'upsert', row]); return query; },
      update(row) { writes.push([table, 'update', row]); return query; },
      delete() { writes.push([table, 'delete']); return query; },
      maybeSingle: async () => { const result = answer(); return result.error ? result : { data: result.data[0] || null, error: null }; },
      then: (done, failed) => Promise.resolve(answer()).then(done, failed),
    };
    return query;
  };
  const finishes = [];
  let claimed = false;
  const rpc = async (name, args) => {
    calls.push([name, args]);
    if (name === 'fn_players_are_blocked') {
      if (failBlocks) return { data: null, error: { message: 'down' } };
      return { data: blocked.some(([a, b]) => (a === args.p_a && b === args.p_b) || (a === args.p_b && b === args.p_a)), error: null };
    }
    if (name === 'hg_claim_saved_search_alerts') {
      if (claimed) return { data: [], error: null };
      claimed = true;
      return { data: [{ search_id: 's1', claim_id: 'c1', owner_id: ANN, seen_marks: [], point_lat: null, point_lng: null,
        search_value: { search: '', sortBy: 'default', prefs: {}, filters: { radius: 'Any', gameType: 'all', format: 'all', selectedState: 'IL' } } }], error: null };
    }
    if (name === 'hg_finish_saved_search_alert') { finishes.push(args); return { data: { ok: true, alerted: args.p_fresh.length > 0 }, error: null }; }
    if (name === 'hg_host_roster_export') return { data: { members: [{ name: 'Ann', status: 'approved' }] }, error: null };
    return { data: {}, error: null };
  };
  const auth = { getUser: async (token) => (token === 'expired' ? { data: { user: null }, error: { status: 401 } }
    : token === 'outage' ? { data: { user: null }, error: { status: 503 } } : { data: { user: { id: token } }, error: null }) };
  return { db: { from, rpc, auth }, writes, calls, finishes, rows };
}

const pure = { hostVerification, playerSchedule, geoPrivacy, locationUtils, publicVenueProjection: venueProjection, publicScheduleServer: schedule,
  publicProfile: profile, hostReliability: reliability, discoverServer: discovery, socialFollowPrivacy: followPrivacy };
async function call(path, w, { method = 'GET', query = {}, as = null, body = {}, imports = {} } = {}) {
  const { default: handler } = await loadRoute(path, {
    imports: { ...pure, supabaseServerClient: { createClient: () => w.db },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: 1, write: 1 } }, apiErrorHandler: { reportApiError: () => {} }, ...imports },
    globals: { process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'fixture' } } },
  });
  const res = { headers: {}, statusCode: 200, headersSent: false, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; },
    json(b) { this.body = JSON.parse(JSON.stringify(b)); this.headersSent = true; return this; }, end() { return this; } };
  await handler({ method, query, body, headers: as ? { authorization: 'Bearer ' + as } : {} }, res);
  return res;
}
const SLUG = 'pages/api/public/home-games/[slug].js';
const DISCOVER = 'pages/api/public/home-games/discover.js';
const FOLLOW = 'pages/api/public/home-games/[slug]/follow.js';
const VOUCH = 'pages/api/public/home-games/[slug]/vouch.js';
const SEAT = 'pages/api/public/home-games/[slug]/events/[eventId]/request-seat.js';
const page = { slug: 'friday-game' };

// ── 1. What the host wrote ──────────────────────────────────────────────────
const SETTINGS = {
  schedule_summary: 'Every Friday, 7:00 PM', house_rules: { straddles: true, payout_preset: 'cash_no_payout', note: '12 Elm Street' },
  tables: [{ game_type: 'nlhe', stakes: '$1/$2', address: '12 Elm Street' }, { game_type: 'plo', stakes: '12 Elm Street' }],
  tournaments: [{ name: 'Monthly Deepstack', buy_in: 60, day: 'saturday', scheduled_time: '18:00', host_phone: '555-0100' }, { name: 'Over', scheduled_date: day(-30) }],
  home_calendar_v1: { skip: ['2027-01-01'] }, invite_code: 'SECRET1', door_code: '4411',
};

test('the public page answers the host\'s rules, tables, tournaments, schedule, time zone and area as named fields', async () => {
  const { body } = await call(SLUG, world({ settings: SETTINGS }), { query: page });
  const { group } = body.data;
  assert.equal(group.timezone, 'America/Chicago'); assert.equal(group.city, 'Joliet'); assert.equal(group.state, 'IL');
  assert.deepEqual(Object.keys(group.settings).sort(), ['house_rules', 'schedule_summary', 'tables', 'tournaments']);
  assert.equal(group.settings.schedule_summary, 'Every Friday, 7:00 PM');
  assert.equal(group.settings.house_rules.straddles, true); assert.equal('note' in group.settings.house_rules, false);
  assert.deepEqual(group.settings.tables, [{ game_type: 'nlhe', stakes: '$1/$2' }, { game_type: 'plo', stakes: null }]);
  assert.deepEqual(group.settings.tournaments, [{ name: 'Monthly Deepstack', day: 'saturday', scheduled_time: '18:00', buy_in: 60 }]);
  assert.doesNotMatch(JSON.stringify(body), /Elm|SECRET1|4411|555-0100|home_calendar/);
});

test('a private or paused group keeps the reduced answer', async () => {
  for (const kind of [{ privateGroup: true }, { paused: true }]) {
    const { body } = await call(SLUG, world({ settings: SETTINGS, ...kind }), { query: page });
    assert.equal('settings' in body.data.group, false); assert.equal('timezone' in body.data.group, false);
    assert.equal('host_reliability' in body.data, false);
  }
});

test('settings no host could have meant are dropped, never passed through', () => {
  for (const bad of [null, 'text', [], 7]) assert.deepEqual(profile.publicProfileSettings(bad), {});
  assert.deepEqual(profile.publicProfileSettings({ tables: 'x', tournaments: [null, 'a'], house_rules: ['y'], schedule_summary: { a: 1 } }), {});
  assert.deepEqual(profile.publicProfileSettings({ tournaments: [{ name: 'A', time: '12 Elm Street', buy_in: 'free' }] }).tournaments,
    [{ name: 'A', day: null, scheduled_time: null, buy_in: null }]);
});

test('a rating is answered from three different reviewers, not three reviews by one', async () => {
  const review = (reviewer_id, rating, over = {}) => ({ reviewer_id, rating, is_hidden: false, ...over });
  const ask = async (reviews) => (await call(SLUG, world({ reviews }), { query: page })).body.data.rating_summary;
  assert.equal(await ask([review('a', 5), review('a', 5), review('a', 5), review('b', 5)]), undefined);
  assert.equal(await ask([review('a', 5), review('b', 5), review('c', 1, { is_hidden: true })]), undefined);
  assert.deepEqual(await ask([review('a', 5), review('b', 4), review('c', 4)]), { count: 3, average: 4.3 });
  assert.match(read('pages/hub/home-games/[slug].js'), /\{rating && <span><strong>\{rating\.average\}<\/strong> Average From \{rating\.count\} Player Reviews<\/span>\}/);
});

// ── 2. Blocks ───────────────────────────────────────────────────────────────
test('discovery hides a host from a player on either side of a block, and from nobody else', async () => {
  const ids = async (options, as) => { const r = await call(DISCOVER, world(options), { as }); assert.equal(r.statusCode, 200); assert.equal(r.body.count, r.body.groups.length); return r.body.groups.map((g) => g.id); };
  for (const blocked of [[[HOST, ANN]], [[ANN, HOST]]]) {
    assert.deepEqual(await ids({ blocked }, ANN), []);
    assert.deepEqual(await ids({ blocked }, BOB), ['g1']);
    assert.deepEqual(await ids({ blocked }, null), ['g1']);
    assert.deepEqual(await ids({ blocked }, 'expired'), ['g1']);
  }
});

test('a guest list never reads blocks, and no answer may be stored for the next caller', async () => {
  const guest = await call(DISCOVER, world({ failBlocks: true }));
  assert.equal(guest.statusCode, 200);
  assert.equal(guest.headers['Cache-Control'], 'private, no-store'); assert.equal(guest.headers.Vary, 'Authorization');
});

test('a signed-in list whose blocks cannot be read is unavailable, not unfiltered', async () => {
  assert.equal((await call(DISCOVER, world({ failBlocks: true }), { as: ANN })).statusCode, 503);
  assert.equal((await call(DISCOVER, world(), { as: 'outage' })).statusCode, 503);
});

const quiet = { pushNotifications: { sendPushNotification: async () => {} }, messenger: { sendDirectMessageBetweenUsers: async () => {} },
  seatNotificationId: { homeGameSeatNotificationId: () => 'n1' } };
const act = (path, w) => call(path, w, { method: 'POST', as: ANN, query: { ...page, eventId: 'e1' }, imports: { ...quiet,
  rpcBridge: { mapRpcError: () => ({ status: 400 }), getUserScopedClient: () => ({ rpc: async () => { w.writes.push(['rpc', 'seat']);
    return { data: { success: true, rsvp: { response: 'yes' }, membership: { status: 'pending' } }, error: null }; } }) } } });

test('follow, vouch and seat requests are refused in both directions, before anything is written', async () => {
  for (const path of [FOLLOW, VOUCH, SEAT]) {
    for (const blocked of [[[HOST, ANN]], [[ANN, HOST]]]) {
      const w = world({ blocked });
      const res = await act(path, w);
      assert.equal(res.statusCode, 403, path); assert.deepEqual(w.writes, [], path);
      assert.doesNotMatch(JSON.stringify(res.body), /block/i, 'the refusal does not say why');
    }
    const open = world();
    assert.ok([200, 201].includes((await act(path, open)).statusCode), path);
    assert.ok(open.writes.length > 0, path);
  }
});

test('the same writes fail closed when the block list cannot be read', async () => {
  for (const path of [FOLLOW, VOUCH, SEAT]) {
    const w = world({ failBlocks: true });
    assert.equal((await act(path, w)).statusCode, 500, path); assert.deepEqual(w.writes, [], path);
  }
});

test('the night\'s own host counts as well as the group owner', async () => {
  const w = world({ blocked: [['cohost', ANN]] });
  w.rows.commander_home_games[0].host_id = 'cohost';
  assert.equal((await act(SEAT, w)).statusCode, 403); assert.deepEqual(w.writes, []);
});

test('the other two ways to reach a host ask the same question', () => {
  assert.match(read('pages/api/social/pages/follow.js'), /homeContext\.denied\s*\|\| await playersBlocked\(getSupabase\(\), user_id, \[homeContext\.ownerId\]\)/);
  const message = read('pages/api/home-games/message-host.js');
  assert.ok(message.indexOf('await playersBlocked(getSupabase(), userId, [host_id])') < message.indexOf(".insert({ is_group: false })"));
  assert.ok(message.includes('await playersBlocked('));
});

test('a saved search never alerts about a blocked host, and an unreadable list is a failed check', async () => {
  const run = async (options) => { const w = world(options); const stats = await sweepSavedSearchAlerts(w.db); return { stats, sent: w.finishes[0]?.p_fresh.length }; };
  assert.equal((await run()).sent, 1);
  assert.equal((await run({ blocked: [[HOST, ANN]] })).sent, 0);
  const failed = await run({ failBlocks: true });
  assert.equal(failed.sent, undefined); assert.equal(failed.stats.failed, 1);
});

test('every screen in this lane that lists games says who is asking, and a player\'s list skips the URL cache', async () => {
  for (const path of ['src/components/home-games/NightDirectory.jsx', 'src/components/home-games/OpenSeatsNearby.jsx', 'src/components/poker-near-me/lobby/PodHomeGames.jsx'])
    assert.match(read(path), /headers: viewerHeaders\(|, 0, viewerHeaders\(\)\)/, path);
  const { cachedFetch } = await import('../src/components/poker-near-me/lobby/PnmApiCache.js');
  const before = globalThis.fetch; let sent = 0;
  globalThis.fetch = async (_url, init) => ({ ok: true, json: async () => ({ n: ++sent, as: init?.headers?.Authorization || null }) });
  try {
    const url = '/api/public/home-games/discover?x=1';
    const [ann, bob] = await Promise.all([cachedFetch(url, 60000, { Authorization: 'ann' }), cachedFetch(url, 60000, { Authorization: 'bob' })]);
    assert.deepEqual([ann.as, bob.as], ['ann', 'bob']);
    assert.equal((await cachedFetch(url, 60000)).as, null, 'a guest is never handed a player\'s list');
  } finally { globalThis.fetch = before; }
});

// ── 3. Advance payment ──────────────────────────────────────────────────────
test('listing text that asks for money ahead is flagged, and text that refuses it is not', () => {
  for (const text of ['Deposit required', 'Venmo $20 to hold your seat', 'zelle ok', 'CashApp only', 'cash app me', 'BTC accepted', 'crypto welcome', 'Please prepay',
    'pre-pay for food', 'Pay in advance', 'Pay up front', 'Send to $FridayGame', 'pay to reserve']) assert.ok(paymentWordingWarning(text), text);
  for (const text of ['', null, 'Friendly $1/$2 game', 'No deposit required', 'We never take Venmo or Zelle', 'No Venmo, Zelle, or Cash App', "Don't send a deposit",
    'Buy-in $100 - $300', 'Cash games every Friday', 'Pay at the table']) assert.equal(paymentWordingWarning(text), null, String(text));
  assert.ok(paymentWordingWarning('No Venmo. Deposit required.'), 'a refusal of one does not excuse another');
});

test('players see the warning beside join, message and seat request; it names a real report reason', () => {
  assert.equal(PAYMENT_SAFETY.title, 'Never Send Money Before You Arrive');
  assert.ok(REPORT_TOPICS.some((topic) => PAYMENT_SAFETY.report.includes(`"${topic.label}"`)));
  assert.equal(read('pages/hub/home-games/[slug].js').match(/<PaymentSafetyNotice \/>/g).length, 2);
  assert.match(read('pages/hub/commander/home-games/[id].js'), /<PaymentSafetyNotice \/>/);
  for (const path of ['pages/hub/commander/home-games/create.js', 'src/components/home-games/manage/ScheduleEventModal.jsx', 'src/components/home-games/manage/SettingsTab.jsx'])
    assert.match(read(path), /<PaymentWordingWarning texts=\{\[/, path);
  const Notice = component('src/components/home-games/PaymentSafetyNotice.jsx').default;
  assert.match(renderToStaticMarkup(React.createElement(Notice)), /Never Send Money Before You Arrive/);
});

// ── 4. Host reliability ─────────────────────────────────────────────────────
const past = (n, status, from = 10) => Array.from({ length: n }, (_, i) => ({ id: `${status}-${from + i}`, group_id: 'g1', status, scheduled_date: day(-(from + i)) }));
test('only games with proof count as run, and games the clock closed count as neither', async () => {
  const completed = past(11, 'completed');
  const proof = completed.slice(0, 6).map((g) => ({ id: 'r' + g.id, game_id: g.id, checked_in_at: 'x' }));
  const tables = completed.slice(6, 10).map((g) => ({ id: 't' + g.id, game_id: g.id, started_at: 'x' }));
  const w = world({ games: [...completed, ...past(1, 'cancelled', 40), { id: 'soon', group_id: 'g1', status: 'cancelled', scheduled_date: day(5) },
    { id: 'old', group_id: 'g1', status: 'cancelled', scheduled_date: day(-500) }],
    rsvps: [...proof, { id: 'never', game_id: completed[10].id, checked_in_at: null }], tables });
  assert.deepEqual((await reliability.readHostHistory(w.db, ['g1'])).get('g1').reliability, { ran: 10, scheduled: 11 });
});

test('below five known games nothing is said, on the listing or the page', async () => {
  const unproven = world({ games: past(20, 'completed') });
  assert.deepEqual((await reliability.readHostHistory(unproven.db, ['g1'])).get('g1'), { hosted: 0, recent: 0, reliability: null });
  assert.equal((await reliability.readHostHistory(world({ games: past(4, 'cancelled') }).db, ['g1'])).get('g1').reliability, null);
  const Chip = component('src/components/home-games/HostReliabilityChip.jsx').default;
  const html = (value) => renderToStaticMarkup(React.createElement(Chip, { reliability: value }));
  assert.match(html({ ran: 11, scheduled: 12 }), /Ran 11 Of 12 Scheduled Games/);
  for (const none of [null, undefined, { ran: 4, scheduled: 4 }, { ran: 9, scheduled: 8 }]) assert.equal(html(none), '');
});

test('a host is never judged on cancellations while played games go unrecorded', async () => {
  const say = async (options) => (await reliability.readHostHistory(world(options).db, ['g1'])).get('g1').reliability;
  const seen = (games) => games.map((g) => ({ id: 'r' + g.id, game_id: g.id, checked_in_at: 'x' }));
  // The live listing that read "Ran 0 Of 6" beside "25 Hosted".
  assert.equal(await say({ games: [...past(3, 'completed'), ...past(6, 'cancelled', 40)] }), null);
  // Check-in used five times out of ten: the other five are unknown, so nothing is claimed.
  const ten = past(10, 'completed');
  assert.equal(await say({ games: [...ten, ...past(6, 'cancelled', 40)], rsvps: seen(ten.slice(0, 5)) }), null);
  // Everything recorded: the cancellations are then fair, and shown.
  assert.deepEqual(await say({ games: [...ten, ...past(6, 'cancelled', 40)], rsvps: seen(ten) }), { ran: 10, scheduled: 16 });
  assert.equal(reliability.reliabilityLabel({ ran: 0, scheduled: 6 }), '');
});

test('discovery and the page answer the same record, and a history that cannot be read hides it without failing the list', async () => {
  const games = [...past(5, 'completed'), ...past(1, 'cancelled', 40)];
  const rsvps = games.slice(0, 5).map((g) => ({ id: 'r' + g.id, game_id: g.id, checked_in_at: 'x' }));
  const w = () => world({ games, rsvps });
  assert.deepEqual((await call(DISCOVER, w())).body.groups[0].host_reliability, { ran: 5, scheduled: 6 });
  assert.deepEqual((await call(SLUG, w(), { query: page })).body.data.host_reliability, { ran: 5, scheduled: 6 });
  const broken = await call(DISCOVER, world({ games, rsvps, fail: ['commander_home_game_tables'] }));
  assert.equal(broken.statusCode, 200); assert.equal(broken.body.groups[0].host_reliability, null);
});

test('Games Hosted counts only games with a checked-in player or a started table, all time, and never the counter', async () => {
  const games = [...past(3, 'completed'), ...past(2, 'completed', 500), ...past(6, 'cancelled', 40)];
  const w = (over = {}) => world({ games, group: { games_hosted: 25, club_code: 'FRIDAY' }, ...over });
  const seen = { rsvps: [{ id: 'r', game_id: games[0].id, checked_in_at: 'x' }], tables: [{ id: 't', game_id: games[3].id, started_at: 'x' }] };
  const CODE = 'pages/api/public/home-game/[code].js';
  const said = async (over) => [(await call(DISCOVER, w(over))).body.groups[0].games_hosted,
    (await call(SLUG, w(over), { query: page })).body.data.group.games_hosted];
  assert.deepEqual(await said({}), [0, 0], 'a counter of 25 with nothing proven is not 25');
  assert.deepEqual(await said(seen), [2, 2], 'one check-in this month and one table started last year');
  assert.deepEqual(await said({ ...seen, fail: ['commander_home_game_tables'] }), [null, null], 'unread is unknown, never the counter');
  const { group, stats } = (await call(CODE, w(seen), { query: { code: 'FRIDAY' }, imports: { publicOrigin: { canonicalPublicUrl: (path) => path } } })).body.data;
  assert.deepEqual([group.games_hosted, stats.total_games_hosted, stats.games_last_90_days], [2, 2, 1]);
});

// ── 5. The embedded schedule ────────────────────────────────────────────────
function component(path, doubles = {}) {
  const js = ts.transpileModule(read(path), { compilerOptions: { jsx: 2, target: 9, module: 1, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'React', js)((name) => {
    if (name === 'next/head') return { __esModule: true, default: () => null };
    const key = Object.keys(doubles).find((k) => name.endsWith(k));
    return key ? doubles[key] : require(name.startsWith('.') ? '../' + new URL(name, 'file:///' + path).pathname.slice(1) : name);
  }, module, module.exports, React);
  return module.exports;
}
const embedPage = (w) => component('pages/embed/home-game/[slug].js', { supabaseServerClient: { createClient: () => w.db } });
const serve = async (w, slug = 'friday-game') => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; } };
  return { res, ...(await embedPage(w).getServerSideProps({ params: { slug }, res })) };
};

test('the embedded schedule shows upcoming games with seats, uncached, and nothing private', async () => {
  const w = world({ settings: SETTINGS, rsvps: [{ id: 'r1', game_id: 'e1', response: 'yes', bringing_guests: 1 }] });
  const { props, res } = await serve(w);
  assert.equal(res.headers['Cache-Control'], 'private, no-store');
  assert.deepEqual(Object.keys(props.schedule).sort(), ['area', 'games', 'name', 'slug']);
  assert.deepEqual(Object.keys(props.schedule.games[0]).sort(), ['details', 'id', 'open', 'seats', 'title', 'when']);
  assert.equal(props.schedule.games[0].seats, '7 Open Seats');
  const html = renderToStaticMarkup(React.createElement(embedPage(w).default, props));
  assert.match(html, /Friday Night/); assert.match(html, /NLHE · \$1\/\$2/);
  assert.match(html, /href="https:\/\/smarter\.poker\/hub\/home-games\/friday-game\?seatEvent=e1" target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(html, /Elm|SECRET1|Lee/);
});

test('a private, paused or unknown group does not embed, and an outage is not a missing page', async () => {
  for (const w of [world({ privateGroup: true }), world({ paused: true })]) assert.equal((await serve(w)).notFound, true);
  assert.equal((await serve(world(), 'nobody')).notFound, true);
  const down = await serve(world({ fail: ['social_pages'] }));
  assert.equal(down.res.statusCode, 503); assert.equal(down.props.schedule, null);
});

test('the code a host copies frames only their own page', () => {
  assert.match(embed.scheduleEmbedCode('friday-game'), /^<iframe src="https:\/\/smarter\.poker\/embed\/home-game\/friday-game" title="Home Game Schedule" .*><\/iframe>$/);
  for (const bad of ['', null, 'a"onload="x', '../x', 'a b']) assert.equal(embed.scheduleEmbedCode(bad), '');
  assert.match(read('next.config.js'), /source: '\/embed\/:path\*'/);
  assert.match(read('src/components/home-games/manage/SettingsTab.jsx'), /status === 'Listed' && pageSlug[\s\S]*Copy Website Schedule Code/);
});

test('the announcements carry the verified public fields only', () => {
  const facts = { name: 'Friday *Game*', area: 'Joliet, IL', format: 'NLH · $1/$2', when: 'Fri, Jan 8', url: 'https://smarter.poker/hub/home-games/friday-game', phone: '555-0100' };
  assert.match(campaignEmail(facts), /^Subject: Friday \*Game\* · Fri, Jan 8\n\nHi Everyone,/);
  assert.ok(campaignDiscord(facts).startsWith('**Friday \\*Game\\***\n'));
  for (const text of [campaignEmail(facts), campaignDiscord(facts)]) { assert.ok(text.includes(facts.url)); assert.doesNotMatch(text, /555-0100|undefined/); }
  assert.doesNotMatch(campaignEmail({ ...facts, when: '', area: '' }), /When:|Area:|undefined/);
});

// ── 6. Export before delete ─────────────────────────────────────────────────
test('the export holds every game with totals, and names nobody outside the roster file', async () => {
  const w = world({ rsvps: [{ id: '1', game_id: 'e1', response: 'yes', bringing_guests: 2, checked_in_at: 'x', user_id: ANN, message: 'private' }, { id: '2', game_id: 'e1', response: 'waitlist', user_id: BOB }] });
  const asked = [];
  const db = { ...w.db, from: (table) => { const query = w.db.from(table); const select = query.select; query.select = (columns) => { asked.push(columns); return select(); }; return query; } };
  await exportGames(db, 'g1');
  assert.doesNotMatch(asked.join(' '), /address|location|notes|user_id|guest_names|message|special_rules/);
  const [[gamesName, games], [rosterName, roster]] = await exportGroup(w.db, 'g1');
  assert.deepEqual([gamesName, rosterName], ['games-and-attendance', 'roster']);
  const [head, row] = games.trim().split('\r\n').map((line) => line.split(','));
  const cell = Object.fromEntries(head.map((name, i) => [name, row[i]]));
  assert.deepEqual([cell.going, cell.guests, cell.waitlist, cell.checked_in], ['1', '2', '1', '1']);
  assert.match(roster, /Ann/);
});

test('half an export is a failure, and the button sits above Delete Group', async () => {
  await assert.rejects(exportGroup(world({ fail: ['commander_home_rsvps'] }).db, 'g1'));
  assert.match(read('src/components/home-games/manage/SettingsTab.jsx'), /<DangerZone /);
  const tab = read('src/components/home-games/manage/DangerZone.jsx');
  const button = tab.indexOf('<ExportEverything groupId={id}');
  assert.ok(button > tab.indexOf('Danger Zone') && button < tab.indexOf("title: 'Delete This Group?'"));
});

test('the main Home Games directory says who is asking and shows real host history', () => {
  const page = readFileSync(new URL('../pages/hub/home-games.js', import.meta.url), 'utf8');
  assert.match(page, /home-games\/discover[\s\S]{0,200}headers: viewerHeaders\(\)/);
  const matcher = readFileSync(new URL('../src/lib/home-games/savedSearchMatch.mjs', import.meta.url), 'utf8');
  assert.match(matcher, /host_reliability: g\.host_reliability/);
  assert.match(page, /<HostReliabilityChip reliability=\{venue\.host_reliability\} \/>/);
});
