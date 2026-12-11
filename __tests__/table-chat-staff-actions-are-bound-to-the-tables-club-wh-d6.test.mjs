/**
 * Security lane WH-D6 (2026-12-10). /api/club-arena/table-chat runs for real
 * against a stand-in database.
 *
 *   1. dealer_msg and mute: the staff check read club_members for the clubId
 *      the caller sent and the write went to whatever tableId the caller sent,
 *      so the owner of any club could post a Dealer line at, or mute a player
 *      at, another club's table. The table's own club_id must be that club.
 *   2. history: read with the service role, so any signed-in account could
 *      read the last 50 lines at any table. The database's read rule,
 *      fn_ca_can_read_table_chat(table_id), is now asked as the caller.
 *   3. send: the not-seated staff check had no club filter.
 *
 * The restricted cases fail on the code before the fix:
 *   H2_SOURCE_ROOT=<checkout with the previous table-chat.js> node --experimental-vm-modules --test <this file>
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';

const ME = '11111111-1111-4111-8111-111111111111';
const VICTIM = '22222222-2222-4222-8222-222222222222';
const MY_CLUB = '44444444-4444-4444-8444-444444444444';
const OTHER_CLUB = '77777777-7777-4777-8777-777777777777';
const TABLE = '55555555-5555-4555-8555-555555555555';

function fakeDb({ answer, rpc }) {
  const queries = [];
  const from = (table) => {
    const query = { table, calls: [] };
    queries.push(query);
    const builder = new Proxy({}, {
      get(_t, prop) {
        if (prop === 'then') return (resolve, reject) => Promise.resolve(answer(table, query.calls)).then(resolve, reject);
        return (...args) => { query.calls.push([prop, ...args]); return builder; };
      },
    });
    return builder;
  };
  return { queries, from, rpc: async (name, args) => { queries.push({ table: `rpc:${name}`, calls: [['rpc', args]] }); return rpc(name, args); } };
}

/**
 * The caller is owner of MY_CLUB only. The table belongs to `tableClub`.
 * `canRead` is what the database's read rule answers for the caller.
 */
async function call(body, { tableClub = OTHER_CLUB, canRead = false, seated = false } = {}) {
  const clientOptions = [];
  const db = fakeDb({
    answer: (name, calls) => {
      if (name === 'tables') return { data: { id: TABLE, is_anonymous: false, club_id: tableClub }, error: null };
      if (name === 'club_members') {
        const club = calls.find((c) => c[0] === 'eq' && c[1] === 'club_id')?.[2];
        // No club filter: a caller who is staff somewhere gets that row back.
        if (club === undefined || club === MY_CLUB) return { data: { role: 'owner', status: 'active', is_active: true }, error: null };
        return { data: null, error: null };
      }
      if (name === 'table_chat' && calls.some((c) => c[0] === 'insert')) return { data: { id: 'row-1' }, error: null };
      if (name === 'table_chat') return { data: [{ id: 'old-1', user_id: VICTIM, display_name: 'Private Talk', message: 'secret', message_type: 'player', created_at: '2026-12-01T00:00:00Z' }], error: null };
      if (name === 'table_chat_mutes' && calls.some((c) => c[0] === 'upsert')) return { data: null, error: null };
      if (name === 'table_chat_mutes') return { data: null, error: null };
      // WH-E1: the live seat is a table_seats row (active_tables carries no seats).
      if (name === 'table_seats') return { data: seated ? [{ id: 'seat-1' }] : [], error: null };
      if (name === 'profiles') return { data: { display_name: 'Me', avatar_url: null }, error: null };
      return { data: null, error: null };
    },
    rpc: (name) => (name === 'fn_ca_can_read_table_chat' ? { data: canRead, error: null } : { data: null, error: null }),
  });
  const hadRequire = Object.hasOwn(globalThis, 'require');
  const before = globalThis.require;
  globalThis.require = () => ({ checkIdempotency: () => false });
  try {
    const route = await loadRoute('pages/api/club-arena/table-chat.js', {
      doubles: {
        '../../../src/lib/club-arena/clubDataAuthorization.mjs': { isClubStaffMembership: (m) => Boolean(m && ['owner', 'admin'].includes(m.role)) },
        '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: { id: ME }, error: null }) },
        '../../../src/lib/supabaseServerClient': { createClient: (_u, _k, options) => { clientOptions.push(options || null); return db; } },
        '../../../src/lib/club-arena/sanitize': { sanitizeNote: (value, max) => String(value).slice(0, max) },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
        '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
      },
    });
    const res = fakeRes();
    await withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://unit-test.invalid', SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789' }, async () => {
      await route.default(fakeReq({ method: 'POST', headers: { authorization: 'Bearer caller-token' }, body }), res);
    });
    const writes = db.queries.filter((q) => (q.table === 'table_chat' && q.calls.some((c) => c[0] === 'insert'))
      || (q.table === 'table_chat_mutes' && q.calls.some((c) => c[0] === 'upsert')));
    return { res, writes, db, clientOptions };
  } finally {
    if (hadRequire) globalThis.require = before; else delete globalThis.require;
  }
}

test('restricted: an owner of one club cannot post a Dealer line at another club\'s table (FAILS before the fix)', async () => {
  const r = await call({ action: 'dealer_msg', tableId: TABLE, clubId: MY_CLUB, message: 'Seat 4 is cheating' }, { tableClub: OTHER_CLUB });
  assert.equal(r.res.statusCode, 403, JSON.stringify(r.res.body));
  assert.equal(r.writes.length, 0, 'no dealer line was written');
});

test('restricted: an owner of one club cannot mute a player at another club\'s table (FAILS before the fix)', async () => {
  const r = await call({ action: 'mute', tableId: TABLE, clubId: MY_CLUB, targetUserId: VICTIM }, { tableClub: OTHER_CLUB });
  assert.equal(r.res.statusCode, 403, JSON.stringify(r.res.body));
  assert.equal(r.writes.length, 0, 'no mute was written');
});

test('restricted: a table with no club takes no club staff action (FAILS before the fix)', async () => {
  const r = await call({ action: 'dealer_msg', tableId: TABLE, clubId: MY_CLUB, message: 'hello' }, { tableClub: null });
  assert.equal(r.res.statusCode, 403);
  assert.equal(r.writes.length, 0);
});

test('restricted: history is refused when the database read rule says the caller cannot read this table (FAILS before the fix)', async () => {
  const r = await call({ action: 'history', tableId: TABLE }, { canRead: false });
  assert.equal(r.res.statusCode, 403, JSON.stringify(r.res.body));
  assert.ok(!JSON.stringify(r.res.body).includes('Private Talk'));
  assert.ok(!r.db.queries.some((q) => q.table === 'table_chat'), 'the chat rows were not read');
  const ask = r.db.queries.find((q) => q.table === 'rpc:fn_ca_can_read_table_chat');
  assert.deepEqual(ask.calls[0][1], { p_table_id: TABLE });
  // The rule reads auth.uid(), so it is asked with the caller's own token.
  assert.ok(r.clientOptions.some((o) => o?.global?.headers?.Authorization === 'Bearer caller-token'));
});

test('restricted: the not-seated staff check reads membership of the table\'s own club (FAILS before the fix)', async () => {
  const r = await call({ action: 'send', tableId: TABLE, message: 'hi' }, { tableClub: OTHER_CLUB, seated: false });
  assert.equal(r.res.statusCode, 403, JSON.stringify(r.res.body));
  assert.equal(r.writes.length, 0);
  const member = r.db.queries.find((q) => q.table === 'club_members');
  assert.ok(member.calls.some((c) => c[0] === 'eq' && c[1] === 'club_id' && c[2] === OTHER_CLUB));
});

test('legitimate: staff of the table\'s own club post the dealer line and mute', async () => {
  const dealer = await call({ action: 'dealer_msg', tableId: TABLE, clubId: MY_CLUB, message: 'Break in five minutes' }, { tableClub: MY_CLUB });
  assert.equal(dealer.res.statusCode, 201, JSON.stringify(dealer.res.body));
  assert.equal(dealer.writes.length, 1);
  const mute = await call({ action: 'mute', tableId: TABLE, clubId: MY_CLUB, targetUserId: VICTIM }, { tableClub: MY_CLUB });
  assert.equal(mute.res.statusCode, 200, JSON.stringify(mute.res.body));
  assert.equal(mute.writes.length, 1);
});

test('legitimate: a caller the read rule admits gets the history', async () => {
  const r = await call({ action: 'history', tableId: TABLE }, { canRead: true });
  assert.equal(r.res.statusCode, 200);
  assert.equal(r.res.body.messages.length, 1);
});
