/**
 * A shared tournament opened a whole day's list with no picture, and there was no way
 * to see that a friend was going. Each dated tournament now has its own page, and a
 * player's friends, and only they, can see that they are going (2026-12-31).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { askAFriendHref, friendsGoingLine, tournamentPagePath, tournamentShareImage, tournamentShareText, tournamentTitle } from '../src/lib/poker-near-me/tournamentPage.mjs';
import { fetchPublicTournament } from '../src/lib/poker-near-me/intentPagesServer.mjs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const ID = '6e3d241a-bf82-4cca-8fe8-0fa1b8b3a15e';
const row = { id: ID, venue_id: 3, venue_name: 'The Venetian Resort', tournament_name: 'Nightly Mega Stack', buy_in: 120, guaranteed: 5000, event_date: '2027-01-02', start_time: '7:10PM', city: 'Las Vegas', state: 'NV' };

function table(rows) {
  const filters = [];
  const query = {
    select: () => query, limit: () => query, order: () => query,
    is: (key, value) => { filters.push((r) => (r[key] ?? null) === value); return query; },
    update: (change) => { query.change = change; return query; },
    eq: (key, value) => { filters.push((r) => r[key] === value); return query; },
    in: (key, values) => { filters.push((r) => values.includes(r[key])); return query; },
    upsert: (value) => { rows.push(value); return Promise.resolve({ error: null }); },
    delete: () => { query.removing = true; return query; },
    then: (done) => {
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (query.change) hit.forEach((r) => Object.assign(r, query.change));
      if (query.removing) hit.forEach((r) => rows.splice(rows.indexOf(r), 1));
      return Promise.resolve({ data: hit, error: null }).then(done);
    },
  };
  return query;
}

async function route(tables, user) {
  const code = ts.transpileModule(read('pages/api/poker/tournament-going.js'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const real = await import('../src/lib/home-games/playerBlocks.server.mjs');
  const today = await import('../src/lib/poker-near-me/pnmToday.mjs');
  const schema = await import('../src/lib/poker-near-me/eventSchema.mjs');
  const daily = await import('../src/lib/poker-near-me/dailyTournamentData.mjs');
  const mod = { exports: {} };
  const db = { from: (name) => table(tables[name] || []) };
  vm.runInNewContext(code, { module: mod, exports: mod.exports, process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'test' } }, Date, Set, Map, Promise, String, Object, Array,
    require: (name) => (name.endsWith('supabaseServerClient') ? { createClient: () => db }
      : name.endsWith('apiRateLimit') ? { applyRateLimit: () => true, LIMITS: {} }
        : name.endsWith('serverAuth') ? { getServerUserWithFallback: async () => ({ user }) }
          : name.endsWith('apiErrorHandler') ? { reportApiError: (e) => { throw e; } }
            : name.endsWith('pnmToday.mjs') ? today
              : name.endsWith('eventSchema.mjs') ? schema : name.endsWith('dailyTournamentData.mjs') ? daily : real) });
  return async (req) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = JSON.parse(JSON.stringify(b)); return this; } };
    await mod.exports.default({ query: {}, headers: {}, ...req }, res);
    return res;
  };
}

test('only accepted friends are named, in either direction, and never one who is blocked', async () => {
  const going = ['me', 'ana', 'ben', 'stranger', 'asked', 'blocked'].map((user_id) => ({ user_id, tournament_id: ID }));
  const tables = {
    pnm_tournament_going: going,
    friendships: [
      { user_id: 'me', friend_id: 'ana', status: 'accepted' }, { user_id: 'ben', friend_id: 'me', status: 'accepted' },
      { user_id: 'asked', friend_id: 'me', status: 'pending' }, { user_id: 'me', friend_id: 'blocked', status: 'accepted' },
    ],
    blocked_users: [{ blocker_id: 'blocked', blocked_id: 'me' }],
    profiles: ['ana', 'ben', 'stranger', 'asked', 'blocked'].map((id) => ({ id, username: id })),
  };
  const res = await (await route(tables, { id: 'me' }))({ method: 'GET', query: { tournaments: ID } });
  assert.equal(res.code, 200);
  assert.deepEqual(res.body, { success: true, going: [ID], only_me: [], friends: { [ID]: ['ana', 'ben'] } }, 'no stranger, no total');
  assert.match(res.headers['Cache-Control'], /private, no-store/);
});

test('Just Me hides a plan from friends and keeps it for the player', async () => {
  const tables = {
    pnm_tournament_going: [{ user_id: 'me', tournament_id: ID }, { user_id: 'ana', tournament_id: ID }],
    friendships: [{ user_id: 'me', friend_id: 'ana', status: 'accepted' }], blocked_users: [], profiles: [{ id: 'ana', username: 'Ana' }, { id: 'me', username: 'Me' }],
  };
  const mine = await route(tables, { id: 'me' });
  const hers = await route(tables, { id: 'ana' });
  const seen = async (call) => (await call({ method: 'GET', query: { tournaments: ID } })).body;
  assert.deepEqual((await seen(hers)).friends, { [ID]: ['Me'] });
  assert.equal((await mine({ method: 'POST', body: { tournament: ID, only_me: true } })).body.only_me, true);
  assert.deepEqual((await seen(hers)).friends, {});
  assert.deepEqual(await seen(mine), { success: true, going: [ID], only_me: [ID], friends: { [ID]: ['Ana'] } });
  assert.equal(tables.pnm_tournament_going[1].only_me, undefined, 'only the asker changes');
  assert.equal((await mine({ method: 'POST', body: { tournament: ID, going: true, only_me: true } })).code, 400, 'one thing at a time');
});

test('Ask A Friend lists accepted friends only, and writes an invitation the player still has to send', async () => {
  const tables = {
    friendships: [{ user_id: 'me', friend_id: 'ana', status: 'accepted' }, { user_id: 'ben', friend_id: 'me', status: 'accepted' }, { user_id: 'me', friend_id: 'cy', status: 'pending' }, { user_id: 'me', friend_id: 'dee', status: 'accepted' }],
    blocked_users: [{ blocker_id: 'dee', blocked_id: 'me' }], profiles: ['ana', 'ben', 'cy', 'dee'].map((id) => ({ id, username: id })),
  };
  const res = await (await route(tables, { id: 'me' }))({ method: 'GET', query: { friends: '1' } });
  assert.deepEqual(res.body.friends.map((f) => f.name), ['ana', 'ben']);
  const long = { ...row, tournament_name: 'The Extremely Long Name Of A Festival Event '.repeat(4), venue_name: 'A Very Long Casino Name Resort And Spa' };
  for (const event of [row, long]) {
    const href = new URL(askAFriendHref('ana', event), 'https://x');
    assert.equal(href.searchParams.get('recipientId'), 'ana');
    const text = href.searchParams.get('suggest');
    assert.ok(text.length <= 200, String(text.length));
    assert.ok(text.endsWith(`https://smarter.poker/hub/poker-near-me/tournament/${ID}`), 'the link is never cut');
    assert.match(text, /^Want To Play\? Sat, Jan 2 7:10 PM At /);
  }
});

test('How Did It Go asks once, two hours after the start and for a week', async () => {
  const day = (ms) => new Date(Date.now() + ms).toISOString().slice(0, 10);
  const ids = ['1', '2', '3'].map((n) => ID.replace('6', n));
  const event = (id, event_date) => ({ ...row, id, event_date, start_time: '12:00 AM', tournament_name: "No Limit Hold'em 12:00AM $120 Buy In" });
  const tables = {
    pnm_tournament_going: ids.map((tournament_id) => ({ user_id: 'me', tournament_id })),
    venue_daily_tournaments: [event(ids[0], day(-3 * 864e5)), event(ids[1], day(3 * 864e5)), event(ids[2], day(-20 * 864e5))],
    poker_venues: [{ id: 3, name: 'The Venetian', slug: 'venetian', timezone: 'America/Los_Angeles' }],
  };
  const call = await route(tables, { id: 'me' });
  const ask = async () => (await call({ method: 'GET', query: { recent: '1' } })).body.recent;
  const [only, ...rest] = await ask();
  assert.deepEqual([only.id, only.tournament_name, only.venue_slug, rest.length], [ids[0], "No Limit Hold'em", 'venetian', 0]);
  await call({ method: 'POST', body: { tournament: ids[0], answered: true } });
  assert.deepEqual(await ask(), []);
});

test('Was This Right needs a check-in, and an alert is suggested only to a player without one', async () => {
  const api = read('pages/api/poker/room-confirmation.js');
  assert.match(api, /venue_checkins[\s\S]*user\.id[\s\S]*Check In At The Room First[\s\S]*upsert/);
  assert.match(read('pages/hub/venues/[id].js'), /checkinConfirm && <WasThisRight venueId=\{id\}/);
  assert.match(read('pages/hub/venues/[id].js'), /<RoomConfirmed venueId=/);
  const explore = read('src/components/poker-near-me/lobby/LobbyOverlay.jsx');
  assert.match(explore, /<HowDidItGo\/>/); assert.match(explore, /<AlertPrompt\/>/);
  const { rememberAlerts, suggestAlerts } = await import('../src/lib/poker-near-me/alertPrompt.mjs');
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  try {
    assert.equal(suggestAlerts(null), false);
    assert.equal(suggestAlerts('me'), true);
    rememberAlerts('me', 'no', 1000); rememberAlerts('me', null);
    assert.equal(suggestAlerts('me', 2000), false, 'no thanks holds');
    assert.equal(suggestAlerts('me', 1000 + 31 * 864e5), true, 'for a month');
    rememberAlerts('me', 'on'); assert.equal(suggestAlerts('me', Date.now() + 1e12), false);
    rememberAlerts('me', null); assert.equal(suggestAlerts('me'), true, 'alerts turned off again');
  } finally { delete globalThis.window; }
});

test('going is saved once for a listed tournament and can be taken back', async () => {
  const tables = { pnm_tournament_going: [], venue_daily_tournaments: [{ id: ID, event_date: '2999-01-01', is_active: true, is_suppressed: false }] };
  const call = await route(tables, { id: 'me' });
  assert.equal((await call({ method: 'POST', body: { tournament: ID, going: true } })).body.going, true);
  assert.equal(tables.pnm_tournament_going.length, 1);
  assert.equal((await call({ method: 'POST', body: { tournament: ID, going: false } })).body.going, false);
  assert.equal(tables.pnm_tournament_going.length, 0);
  tables.venue_daily_tournaments[0].event_date = '2020-01-01';
  assert.equal((await call({ method: 'POST', body: { tournament: ID, going: true } })).code, 404);
  for (const body of [{}, { tournament: 'x', going: true }, { tournament: ID }, { tournament: `${ID},${ID}`, going: true }]) {
    assert.equal((await call({ method: 'POST', body })).code, 400);
  }
  assert.equal((await (await route(tables, null))({ method: 'GET', query: { tournaments: ID } })).code, 401);
});

test('the table is closed to every signed-in and signed-out reader', () => {
  const sql = read('supabase/migrations/20270101050349_friends_see_who_is_going_to_a_tournament.sql');
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.pnm_tournament_going from public, anon, authenticated, service_role/);
  assert.match(sql, /grant select, insert, delete on public\.pnm_tournament_going to service_role/);
});

test('a share says what, where and when, and carries its own picture', () => {
  assert.equal(tournamentShareText(row), '$120 Nightly Mega Stack, At The Venetian Resort, Sat, Jan 2 7:10 PM');
  assert.equal(tournamentTitle({ ...row, tournament_name: '$120 Turbo' }), '$120 Turbo');
  assert.equal(tournamentPagePath(ID), `/hub/poker-near-me/tournament/${ID}`);
  assert.equal(tournamentPagePath('42'), null);
  const image = new URL(tournamentShareImage(row));
  assert.equal(image.pathname, '/api/og/plan-card');
  assert.equal(image.searchParams.get('gtd'), '$5,000');
  assert.equal(friendsGoingLine(['Ana']), 'Ana Is Going');
  assert.equal(friendsGoingLine(['Ana', 'Ben', 'Cy', 'Di']), 'Ana, Ben And 2 More Friends Are Going');
  assert.equal(friendsGoingLine([]), '');
});

test('the page shows only what the public schedule lists, and says try again when it cannot tell', async () => {
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => { assert.match(String(url), /exact_date=2027-01-02&venue_id=3/); return { ok: true, json: async () => ({ success: true, tournaments: [row] }) }; };
    const found = { venue_id: 3, event_date: '2027-01-02' };
    assert.equal((await fetchPublicTournament({ origin: 'https://x', id: ID, lookup: async () => found })).row, row);
    assert.deepEqual(await fetchPublicTournament({ origin: 'https://x', id: ID.replace('6', '7'), lookup: async () => found }), { ok: true, row: null }, 'known but not listed is not shown');
    assert.deepEqual(await fetchPublicTournament({ origin: 'https://x', id: ID, lookup: async () => null }), { ok: false, row: null });
    assert.deepEqual(await fetchPublicTournament({ origin: 'https://x', id: ID, lookup: async () => undefined }), { ok: true, row: null });
  } finally { globalThis.fetch = real; }
  const page = read('pages/hub/poker-near-me/tournament/[id].js');
  for (const part of ['GoingButton', 'TournamentReminderButton', 'ShareTournamentButton', 'Directions', 'Add To Calendar', 'Log In Bankroll', 'lastCheckedCopy', 'Is This Right?', 'noindex']) assert.ok(page.includes(part), part);
});
