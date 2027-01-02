/**
 * A seat answers to the key its own phone was given (2027-01-02).
 *
 * Checking in with an email address that already had a seat replaced that seat's key and handed the
 * new one to whoever typed the address; and "Pass My Seat" took a bare email or phone number as
 * proof. Anybody who knew a player's address could give their seat away. Nobody had done it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, fakeSupabase, loadModule, response } from './helpers/api-route-vm.mjs';
import * as engine from '../src/lib/growth/pokerLeadEngine.mjs';
import * as tokens from '../src/lib/growth/pokerLeadTokens.server.mjs';
import * as homeGameSolvers from '../src/lib/home-games/homeGameSolvers.mjs';

const KEY = `${'a'.repeat(32)}.${'b'.repeat(64)}`;
const HASH = tokens.hashProgressiveCaptureToken(KEY);

function database() {
  return fakeSupabase({
    tables: {
      growth_suppressions: [],
      growth_charity_events: [{ id: 'e', slug: 'a-night', table_code: 'CH-AAAAAA', organization_name: 'A Charity', event_title: 'A Night', is_public: true, listing_origin: 'organizer_verified', expected_players: 60, sponsor_slots: [] }],
      growth_live_clocks: [],
      growth_captured_leads: [
        { id: '11111111-2222-4333-8444-555555555555', vertical: 'home_games', table_code: 'HG-PASS01', parent_table_code: 'HG-TABLE1', contact_key: 'table:HG-TABLE1:email:ann@example.org', email: 'ann@example.org', display_name: 'Ann', seat_status: 'confirmed', capture_token_hash: HASH },
        { id: '22222222-2222-4333-8444-555555555555', vertical: 'charities', table_code: 'CH-PASS01', parent_table_code: 'CH-AAAAAA', contact_key: 'table:CH-AAAAAA:email:ann@example.org', email: 'ann@example.org', display_name: 'Ann', role_type: 'table_player', seat_status: 'confirmed', capture_token_hash: HASH },
      ],
    },
    rpc: { fn_growth_increment_event_counters: async () => ({ data: { ok: true }, error: null }) },
  });
}
async function post(path, body) {
  const db = database();
  const route = await loadModule(path, {
    apiSupabase: { getServiceSupabase: () => db },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
    apiErrorHandler: { reportApiError() {} },
    pokerLeadEngine: engine, 'pokerLeadTokens.server': tokens, 'growthEventLifecycle.server': { default: {} },
    'growthReceiptDelivery.server': { sendGrowthCaptureReceipt: async () => ({ ok: true }) },
    'web-push': { vapidConfig: () => null }, 'push-endpoint': { validatePushEndpoint: () => ({ ok: false }), validatePushKeys: () => ({ ok: false }) },
    homeGameSolvers,
  }, createRouteContext({ process: { env: { GROWTH_CAPTURE_SECRET: 'test-only' } } }));
  const res = response();
  await route.namespace.default({ method: 'POST', query: {}, headers: {}, body }, res);
  return { res, db, saved: db.calls.writes.filter((w) => w.table === 'growth_captured_leads' && w.op === 'insert').flatMap((w) => w.rows) };
}
const DOORS = [
  ['pages/api/growth/table-scan.js', { tableCode: 'HG-TABLE1' }],
  ['pages/api/growth/charity-event.js', { slug: 'a-night' }],
];

test('typing a seated player\'s address keeps their key, their name, and gives nothing away', async () => {
  for (const [path, where] of DOORS) {
    const { res, saved } = await post(path, { ...where, email: 'ann@example.org', displayName: 'Somebody Else' });
    assert.equal(res.statusCode, 200, `${path}: ${JSON.stringify(res.body)}`);
    for (const secret of ['captureToken', 'playerPassCode', 'leadId']) assert.equal(res.body[secret], undefined, `${path} gave ${secret}`);
    assert.equal(saved.length, 1, path);
    assert.equal(saved[0].capture_token_hash, HASH, `${path} changed the key`);
    assert.equal(saved[0].display_name, 'Ann', path);
  }
});

test('the phone that holds the key keeps using it, and a new player gets one', async () => {
  for (const [path, where] of DOORS) {
    const own = await post(path, { ...where, email: 'ann@example.org', displayName: 'Ann B', captureToken: KEY });
    assert.equal(own.res.body.captureToken, KEY, path);
    assert.equal(own.saved[0].capture_token_hash, HASH, path);
    const fresh = await post(path, { ...where, email: 'bob@example.org', displayName: 'Bob' });
    assert.match(fresh.res.body.captureToken, /^[a-f0-9]{32}\.[a-f0-9]{64}$/, path);
    assert.equal(fresh.saved[0].capture_token_hash, tokens.hashProgressiveCaptureToken(fresh.res.body.captureToken), path);
  }
});

test('a seat is passed on or declined with a key, never with an address', async () => {
  const scan = 'pages/api/growth/table-scan.js';
  for (const body of [
    { action: 'pass_seat', email: 'ann@example.org' }, { action: 'pass_seat', displayName: 'Ann' },
    { action: 'rollcall_rsvp', rsvp: 'OUT', email: 'ann@example.org' },
  ]) {
    const { res, db } = await post(scan, { tableCode: 'HG-TABLE1', ...body });
    assert.equal(res.statusCode, 403, JSON.stringify(body));
    assert.equal(db.calls.writes.length, 0, JSON.stringify(body));
  }
  const mine = await post(scan, { tableCode: 'HG-TABLE1', action: 'pass_seat', captureToken: KEY });
  assert.equal(mine.res.statusCode, 200, JSON.stringify(mine.res.body));
  assert.equal(mine.db.tables.growth_captured_leads[0].seat_status, 'declined');
});
