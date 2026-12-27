/**
 * AN ANONYMOUS HAND REACHES A PLAYER ALIASED (security review F4.3, 2026-12-08).
 *
 * Club Arena migration 20261208201041 adds public.hand_history_for_viewer:
 * for a hand from an anonymous table, every OTHER seat's account id becomes
 * md5("<secret>:<hand id>:<account id>") as a uuid and every player name
 * becomes "Player <seat>". A World Hub route that reads hand_history with the
 * service role is not covered by RLS, so it passes the rows through
 * src/lib/club-arena/handHistoryForViewer.mjs, the same rule in JavaScript.
 *
 * Restricted cases run the real route (engine hand history GET and the
 * Personal Assistant data export) and prove no other seat's real id or name
 * leaves. To see them fail on the code before the fix:
 *   git show origin/main:pages/api/poker/engine/hand-history.js > /tmp/old/pages/api/poker/engine/hand-history.js
 *   git show origin/main:pages/api/assistant/data-controls.js > /tmp/old/pages/api/assistant/data-controls.js
 *   API_ROUTE_VM_ROOT=/tmp/old node --experimental-vm-modules --test __tests__/anonymous-hands-reach-players-aliased.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import nodeCrypto from 'node:crypto';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';
import * as viewer from '../src/lib/club-arena/handHistoryForViewer.mjs';
import * as dataLifecycle from '../src/lib/personal-assistant/dataLifecycle.mjs';

const HERO = '11111111-1111-4111-8111-111111111111';
const VILLAIN = '22222222-2222-4222-8222-222222222222';
const HORSE = '33333333-3333-4333-8333-333333333333';
const HAND = 'aaaaaaaa-0000-4000-8000-000000000001';
const ORDINARY_HAND = 'aaaaaaaa-0000-4000-8000-000000000002';
const ANON_TABLE = 'bbbbbbbb-0000-4000-8000-000000000001';
const OPEN_TABLE = 'bbbbbbbb-0000-4000-8000-000000000002';
const SECRET = '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b';

/** md5(secret:hand:id)::uuid, computed here independently of the module. */
function expectedAlias(handId, accountId) {
  const h = createHash('md5').update(`${SECRET}:${handId}:${accountId}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function anonymousHand(overrides = {}) {
  return {
    id: HAND,
    table_id: ANON_TABLE,
    hand_number: 7,
    created_at: '2026-12-08T10:00:00Z',
    pot_size: 40,
    winner_name: 'villain_real_name',
    summary: JSON.stringify({ players: [{ id: VILLAIN, displayName: 'villain_real_name' }] }),
    players: [
      { userId: HERO, username: 'hero_real_name', seat: 1, stack: 100, avatar_url: 'https://x/hero.png' },
      { userId: VILLAIN, username: 'villain_real_name', seat: 4, stack: 80, avatar_url: 'https://x/v.png', equipped_frame: 'gold' },
      { userId: HORSE, username: 'horse_real_name', seat: 6, stack: 120 },
    ],
    actions: [
      { userId: VILLAIN, street: 'preflop', action: 'raise', amount: 3 },
      { userId: HERO, street: 'preflop', action: 'call', amount: 3 },
      { userId: HORSE, street: 'preflop', action: 'fold' },
    ],
    winners: [{ userId: VILLAIN, amount: 40, name: 'villain_real_name' }],
    hole_cards: { [HERO]: ['As', 'Kd'], [VILLAIN]: ['Qh', 'Qc'] },
    ...overrides,
  };
}

function fakeDb({ hands = [], tables = [], secret = SECRET, failures = {} } = {}) {
  const store = {
    hand_history: hands,
    tables,
    ca_hand_alias_secret: secret ? [{ id: true, secret }] : [],
  };
  const reads = [];
  return {
    reads,
    from(table) {
      reads.push(table);
      const filters = [];
      let range = null;
      let inserted = null;
      const run = () => {
        if (failures[table]) return { data: null, error: { message: failures[table] }, count: null };
        if (inserted) return { data: [inserted], error: null, count: 1 };
        const hit = (store[table] || []).filter((row) => filters.every((fn) => fn(row)));
        const data = range ? hit.slice(range[0], range[1] + 1) : hit;
        return { data: structuredClone(data), error: null, count: hit.length };
      };
      const api = {
        select() { return api; },
        insert(row) { inserted = { id: `${table}-1`, created_at: '2026-12-08T00:00:00Z', ...row }; return api; },
        eq(col, val) { filters.push((row) => row[col] === val); return api; },
        in(col, vals) { filters.push((row) => (vals || []).map(String).includes(String(row[col]))); return api; },
        contains(col, json) {
          const [needle] = JSON.parse(json);
          const [key, val] = Object.entries(needle)[0];
          filters.push((row) => Array.isArray(row[col]) && row[col].some((p) => String(p?.[key]) === String(val)));
          return api;
        },
        order() { return api; },
        limit(n) { range = [0, n - 1]; return api; },
        range(from, to) { range = [from, to]; return api; },
        async maybeSingle() { const r = run(); return { ...r, data: r.data?.[0] ?? null }; },
        then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
      };
      return api;
    },
  };
}

// ---------------------------------------------------------------------------
// The rule itself, against values derived independently.
// ---------------------------------------------------------------------------

test('alias: every other seat becomes md5(secret:hand:id) as a uuid; the viewer keeps their own id', () => {
  const players = anonymousHand().players;
  const out = viewer.aliasHandJsonForViewer({ handId: HAND, players, viewerId: HERO, secret: SECRET, value: players });
  assert.equal(out[0].userId, HERO, 'the viewer keeps their own id, as the live table does');
  assert.equal(out[1].userId, expectedAlias(HAND, VILLAIN));
  assert.equal(out[2].userId, expectedAlias(HAND, HORSE), 'a horse is aliased exactly like a person');
  assert.equal(viewer.handAlias(SECRET, HAND, VILLAIN), expectedAlias(HAND, VILLAIN));
  assert.notEqual(viewer.handAlias(SECRET, ORDINARY_HAND, VILLAIN), viewer.handAlias(SECRET, HAND, VILLAIN),
    'a different hand gives a different alias, so nothing links two hands');
});

test('names: every object that describes a player is "Player <seat>" with no picture or cosmetics', () => {
  const out = viewer.anonymousHandNames([
    { userId: VILLAIN, username: 'v', seat: 4, avatar_url: 'a', equipped_frame: 'f', aura: 'x', stack: 3 },
    { userId: HERO, name: 'h', seat_number: '2' },
    { playerId: HORSE, displayName: 'horse', seatNumber: 'not-a-number' },
    { street: 'flop', name: 'not a player object' },
  ]);
  assert.deepEqual(out[0], { userId: VILLAIN, username: 'Player 4', seat: 4, stack: 3 });
  assert.deepEqual(out[1], { userId: HERO, name: 'Player 2', seat_number: '2' });
  assert.deepEqual(out[2], { playerId: HORSE, displayName: 'Player', seatNumber: 'not-a-number' });
  assert.deepEqual(out[3], { street: 'flop', name: 'not a player object' }, 'only player objects are renamed');
});

test('a whole anonymous row: ids aliased in every identity column (hole_cards keys too); winner_name and summary withheld', async () => {
  const db = fakeDb({ tables: [{ id: ANON_TABLE, is_anonymous: true }] });
  const { rows, withheld } = await viewer.maskHandRowsForViewer(db, [anonymousHand()], HERO);
  assert.equal(withheld, 0);
  const [row] = rows;
  const text = JSON.stringify(row);
  for (const leak of [VILLAIN, HORSE, 'villain_real_name', 'horse_real_name', 'hero_real_name', 'https://x/']) {
    assert.ok(!text.includes(leak), `${leak} must not survive the viewer rule`);
  }
  assert.equal(row.winner_name, null);
  assert.equal(row.summary, null);
  assert.deepEqual(row.hole_cards[HERO], ['As', 'Kd'], 'the viewer still finds their own cards');
  assert.deepEqual(row.hole_cards[expectedAlias(HAND, VILLAIN)], ['Qh', 'Qc']);
  assert.equal(row.winners[0].userId, row.players[1].userId, 'winners still join to players within the hand');
  assert.equal(row.actions[0].userId, expectedAlias(HAND, VILLAIN));
  assert.equal(row.pot_size, 40, 'ordinary columns are untouched');
});

test('an engine-stamped hand is anonymous even when its table row says otherwise', async () => {
  const hand = anonymousHand({ table_id: OPEN_TABLE });
  hand.players[1].anonymous = true;
  const db = fakeDb({ tables: [{ id: OPEN_TABLE, is_anonymous: false }] });
  const { rows } = await viewer.maskHandRowsForViewer(db, [hand], HERO);
  assert.ok(!JSON.stringify(rows[0]).includes(VILLAIN));
});

test('legitimate: an ordinary hand passes through unchanged and never asks for the secret', async () => {
  const hand = anonymousHand({ id: ORDINARY_HAND, table_id: OPEN_TABLE });
  const db = fakeDb({ tables: [{ id: OPEN_TABLE, is_anonymous: false }], secret: null });
  const { rows, withheld } = await viewer.maskHandRowsForViewer(db, [hand], HERO);
  assert.equal(withheld, 0);
  assert.deepEqual(rows[0], hand);
  assert.ok(!db.reads.includes('ca_hand_alias_secret'));
});

test('fail closed: no alias secret withholds an anonymous hand instead of returning real ids', async () => {
  const db = fakeDb({ tables: [{ id: ANON_TABLE, is_anonymous: true }], secret: null });
  const { rows, withheld } = await viewer.maskHandRowsForViewer(db, [anonymousHand()], HERO);
  assert.equal(rows.length, 0);
  assert.equal(withheld, 1);
});

test('fail closed: a tables lookup that errors treats the hand as anonymous', async () => {
  const db = fakeDb({ failures: { tables: 'boom' } });
  const { rows } = await viewer.maskHandRowsForViewer(db, [anonymousHand({ table_id: OPEN_TABLE })], HERO);
  assert.equal(rows.length, 1);
  assert.ok(!JSON.stringify(rows[0]).includes(VILLAIN));
});

test('fail closed: a row read without table_id is treated as anonymous; one without players loses its identity columns', async () => {
  const noTable = anonymousHand();
  delete noTable.table_id;
  const db = fakeDb({});
  const first = await viewer.maskHandRowsForViewer(db, [noTable], HERO);
  assert.ok(!JSON.stringify(first.rows[0]).includes(VILLAIN));

  const noPlayers = anonymousHand();
  delete noPlayers.players;
  const second = await viewer.maskHandRowsForViewer(fakeDb({ tables: [{ id: ANON_TABLE, is_anonymous: true }] }), [noPlayers], HERO);
  assert.equal(second.rows[0].actions, null);
  assert.equal(second.rows[0].hole_cards, null);
  assert.ok(!JSON.stringify(second.rows[0]).includes(VILLAIN));
});

// ---------------------------------------------------------------------------
// The real routes.
// ---------------------------------------------------------------------------

async function loadEngineHandHistoryRoute(db) {
  const context = createRouteContext({ process: { env: {} } });
  const mod = await loadModule('pages/api/poker/engine/hand-history.js', {
    serverAuth: { getServerUserWithFallback: async () => ({ user: { id: HERO }, error: null }) },
    supabaseServerClient: { createClient: () => db },
    apiErrorHandler: { reportApiError() {} },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
    growthServer: { settleArenaReferrals: async () => {} },
    handHistoryForViewer: { ...viewer },
    serverFeatureGate: { readVipEntitlement: async () => ({ state: 'vip' }) },
  }, context);
  return mod.namespace.default;
}

test('engine hand history GET (restricted): an anonymous hand names no other seat', async () => {
  const db = fakeDb({ hands: [anonymousHand()], tables: [{ id: ANON_TABLE, is_anonymous: true }] });
  const handler = await loadEngineHandHistoryRoute(db);
  const res = response();
  await handler({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { tableId: ANON_TABLE } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.hands.length, 1);
  const text = JSON.stringify(res.body);
  assert.ok(!text.includes(VILLAIN), 'another seat\'s account id must not leave the route');
  assert.ok(!text.includes('villain_real_name'), 'another seat\'s name must not leave the route');
  assert.equal(res.body.hands[0].players[1].userId, expectedAlias(HAND, VILLAIN));
});

test('engine hand history GET (legitimate): an ordinary hand is returned exactly as stored', async () => {
  const hand = anonymousHand({ id: ORDINARY_HAND, table_id: OPEN_TABLE });
  const db = fakeDb({ hands: [hand], tables: [{ id: OPEN_TABLE, is_anonymous: false }] });
  const handler = await loadEngineHandHistoryRoute(db);
  const res = response();
  await handler({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { tableId: OPEN_TABLE } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.hands, [hand]);
});

async function exportFor(db) {
  const context = createRouteContext({ process: { env: {} } });
  const mod = await loadModule('pages/api/assistant/data-controls.js', {
    'node:crypto': { createHash: nodeCrypto.createHash },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
    dataLifecycle: { ...dataLifecycle },
    serverAuth: { getServerUserWithFallback: async () => ({ user: { id: HERO }, error: null, status: 200 }) },
    supabaseServerClient: { createClient: () => db },
    handHistoryForViewer: { ...viewer },
    serverFeatureGate: { readVipEntitlement: async () => ({ state: 'vip' }) },
  }, context);
  mod.namespace._setSupabaseForTesting(db);
  const res = response();
  await mod.namespace.default({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { action: 'export' } }, res);
  return res;
}

function exportDb(hands, tables) {
  // Every other owner table the export reads is simply empty.
  return { ...fakeDb({ hands, tables }), rpc: async () => ({ data: null, error: null }) };
}

test('data export (restricted): an exported anonymous hand names no other seat', async () => {
  const res = await exportFor(exportDb([anonymousHand()], [{ id: ANON_TABLE, is_anonymous: true }]));
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  const hands = res.body.data.clubArena.hands;
  assert.ok(Array.isArray(hands) && hands.length === 1, 'the hand is exported');
  const text = JSON.stringify(hands);
  assert.ok(!text.includes(VILLAIN));
  assert.ok(!text.includes('villain_real_name'));
  assert.ok(text.includes(HERO), 'the owner still finds their own seat');
});

test('data export (legitimate): an ordinary hand keeps its stored ids', async () => {
  const hand = anonymousHand({ id: ORDINARY_HAND, table_id: OPEN_TABLE });
  const res = await exportFor(exportDb([hand], [{ id: OPEN_TABLE, is_anonymous: false }]));
  assert.equal(res.statusCode, 200);
  const hands = res.body.data.clubArena.hands;
  assert.equal(hands[0].players[1].userId, VILLAIN);
});

// ---------------------------------------------------------------------------
// The single-hand audit route (Personal Assistant) keeps reading the raw
// table with the service role: its response is hero-relative (positions,
// isHero), never another seat's id or name. This pins that classification;
// if the response ever starts carrying seat identities, this fails and the
// route must pass its rows through the viewer rule like the routes above.
// ---------------------------------------------------------------------------

async function auditHand(tables, handOverrides = {}) {
  const { executeSingleHandAudit } = await import('../src/lib/personal-assistant/handAuditRouteCore.mjs');
  const hand = anonymousHand({
    game_variant: 'nlh',
    small_blind: 1,
    big_blind: 2,
    button_seat: 1,
    source: 'manual',
    community_cards: [],
    ...handOverrides,
  });
  const base = fakeDb({ tables });
  const db = {
    ...base,
    async rpc() {
      return { data: { found: true, hand, fact: null, decisions: [], leaks: [] }, error: null };
    },
  };
  const res = {
    statusCode: 200, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = JSON.parse(JSON.stringify(payload)); return this; },
  };
  await executeSingleHandAudit({ method: 'GET', query: { hand: HAND }, headers: {} }, res, {
    getDb: () => db,
    applyRateLimit: () => true,
    getUser: async () => ({ user: { id: HERO }, error: null, status: 200 }),
    checkAccess: async () => ({ allowed: true, accessLevel: 'full_access' }),
    auditHands: async () => ({ analyses: [], persisted: true }),
  });
  return res;
}

test('hand audit (raw read kept): the response of an anonymous hand carries no other seat\'s id or name', async () => {
  const res = await auditHand([{ id: ANON_TABLE, is_anonymous: true }]);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.ok(Array.isArray(res.body.streetTimeline) && res.body.streetTimeline.length > 0, 'the timeline is built');
  const text = JSON.stringify(res.body);
  assert.ok(!text.includes(VILLAIN), 'another seat\'s account id must not leave the route');
  assert.ok(!text.includes(HORSE), 'a horse seat\'s account id must not leave the route');
  assert.ok(!text.includes('villain_real_name'), 'another seat\'s name must not leave the route');
});
