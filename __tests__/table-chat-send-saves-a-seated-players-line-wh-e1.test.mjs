/**
 * Security lane WH-E1 (2026-12-10). /api/club-arena/table-chat `send` runs for
 * real against a stand-in database that answers only what is asked.
 *
 * The defect: `send` read active_tables by its own id, selected only
 * `status`, then read `tableData.table_state.seats`. active_tables has no
 * table_state column and its id is not tables.id, so every message answered
 * 404 or 500 and no player line was ever saved.
 *
 * The fix: the live seat is a table_seats row for this table and this
 * account with left_at and terminal_closed_at both null; staff of the table's
 * own club may chat without a seat; and the line is written with the caller's
 * own token, so the database's insert rules (the author is the caller, a
 * player line, no chat ban or mute, the read rule, no anonymous table) apply.
 *
 * The cases marked FAILS before the fix fail on the previous table-chat.js:
 *   H2_SOURCE_ROOT=<checkout with the previous table-chat.js> node --experimental-vm-modules --test <this file>
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';
import { isClubStaffMembership } from '../src/lib/club-arena/clubDataAuthorization.mjs';

const ME = '11111111-1111-4111-8111-111111111111';
const CLUB = '44444444-4444-4444-8444-444444444444';
const TABLE = '55555555-5555-4555-8555-555555555555';
const ACTIVE_TABLES_ROW_ID = '66666666-6666-4666-8666-666666666666';

/** Applies the eq / is filters a query asked for to a list of rows. */
function filtered(rows, calls) {
  return rows.filter((row) => calls.every((c) => {
    if (c[0] === 'eq') return String(row[c[1]]) === String(c[2]);
    if (c[0] === 'is') return (row[c[1]] ?? null) === c[2];
    return true;
  }));
}

/**
 * One stand-in database. `client` is 'service' for the service-role client
 * and 'caller' for one built with the caller's token, so a test can see
 * which identity wrote the line.
 */
function world({ seats = [], membership = null, insertError = null, seatError = null, isAnonymous = false } = {}) {
  const queries = [];
  const make = (client) => ({
    from(table) {
      const query = { client, table, calls: [] };
      queries.push(query);
      const answer = () => {
        const calls = query.calls;
        if (table === 'tables') return { data: { id: TABLE, is_anonymous: isAnonymous, club_id: CLUB }, error: null };
        if (table === 'table_seats') {
          if (seatError) return { data: null, error: { message: seatError } };
          return { data: filtered(seats, calls).map((s) => ({ id: s.id })), error: null };
        }
        // As production: active_tables has its own id (tables.id is its
        // table_id) and no table_state column; only selected columns return.
        if (table === 'active_tables') {
          const rows = filtered([{ id: ACTIVE_TABLES_ROW_ID, table_id: TABLE, status: 'running' }], calls);
          return { data: rows[0] ? { status: rows[0].status } : null, error: null };
        }
        if (table === 'club_members') {
          const club = calls.find((c) => c[0] === 'eq' && c[1] === 'club_id')?.[2];
          return { data: club === CLUB ? membership : null, error: null };
        }
        if (table === 'table_chat_mutes') return { data: null, error: null };
        if (table === 'profiles') return { data: { display_name: 'Seat Six', avatar_url: null }, error: null };
        if (table === 'table_chat' && calls.some((c) => c[0] === 'insert')) {
          if (insertError) return { data: null, error: insertError };
          return { data: { id: 'row-1', ...calls.find((c) => c[0] === 'insert')[1] }, error: null };
        }
        return { data: null, error: null };
      };
      const builder = new Proxy({}, {
        get(_t, prop) {
          if (prop === 'then') return (resolve, reject) => Promise.resolve(answer()).then(resolve, reject);
          return (...args) => { query.calls.push([prop, ...args]); return builder; };
        },
      });
      return builder;
    },
    rpc: async () => ({ data: true, error: null }),
  });
  return { queries, make };
}

async function send(options = {}, body = { action: 'send', tableId: TABLE, message: 'nice hand' }) {
  const w = world(options);
  const hadRequire = Object.hasOwn(globalThis, 'require');
  const before = globalThis.require;
  globalThis.require = () => ({ checkIdempotency: () => false });
  try {
    const route = await loadRoute('pages/api/club-arena/table-chat.js', {
      doubles: {
        '../../../src/lib/club-arena/clubDataAuthorization.mjs': { isClubStaffMembership },
        '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: { id: ME }, error: null }) },
        '../../../src/lib/supabaseServerClient': {
          createClient: (_u, _k, opts) => w.make(opts?.global?.headers?.Authorization === 'Bearer caller-token' ? 'caller' : 'service'),
        },
        '../../../src/lib/club-arena/sanitize': { sanitizeNote: (value, max) => String(value).slice(0, max) },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
        '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
      },
    });
    const res = fakeRes();
    await withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://unit-test.invalid', SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789' }, async () => {
      await route.default(fakeReq({ method: 'POST', headers: { authorization: 'Bearer caller-token' }, body }), res);
    });
    const inserts = w.queries.filter((q) => q.table === 'table_chat' && q.calls.some((c) => c[0] === 'insert'));
    return { res, inserts, queries: w.queries };
  } finally {
    if (hadRequire) globalThis.require = before; else delete globalThis.require;
  }
}

const SEATED = { seats: [{ id: 'seat-1', table_id: TABLE, user_id: ME, left_at: null, terminal_closed_at: null }] };

test('legitimate: a seated player\'s message is saved (FAILS before the fix: every send answered 404 or 500)', async () => {
  const r = await send(SEATED);
  assert.equal(r.res.statusCode, 201, JSON.stringify(r.res.body));
  assert.equal(r.inserts.length, 1);
  const row = r.inserts[0].calls.find((c) => c[0] === 'insert')[1];
  assert.deepEqual(
    { table_id: row.table_id, user_id: row.user_id, message: row.message, message_type: row.message_type, display_name: row.display_name },
    { table_id: TABLE, user_id: ME, message: 'nice hand', message_type: 'player', display_name: 'Seat Six' },
  );
});

test('restricted: the player line is written as the caller, never by the service role (FAILS before the fix)', async () => {
  const r = await send(SEATED);
  assert.equal(r.inserts.length, 1);
  assert.equal(r.inserts[0].client, 'caller', 'the database insert rules bind the write');
});

test('legitimate: an active co-owner of the table\'s club chats without a seat (FAILS before the fix)', async () => {
  const r = await send({ membership: { role: 'co_owner', status: 'active', is_active: true } });
  assert.equal(r.res.statusCode, 201, JSON.stringify(r.res.body));
  assert.equal(r.inserts.length, 1);
});

test('restricted: a spectator with no seat and no staff role cannot chat', async () => {
  const r = await send({ membership: { role: 'member', status: 'active', is_active: true } });
  assert.equal(r.res.statusCode, 403, JSON.stringify(r.res.body));
  assert.equal(r.inserts.length, 0);
});

test('restricted: a seat the player has left, or one closed by the engine, is not a seat', async () => {
  for (const seat of [{ left_at: '2026-12-10T00:00:00Z', terminal_closed_at: null }, { left_at: null, terminal_closed_at: '2026-12-10T00:00:00Z' }]) {
    const r = await send({ seats: [{ id: 'seat-1', table_id: TABLE, user_id: ME, ...seat }] });
    assert.equal(r.res.statusCode, 403, JSON.stringify(r.res.body));
    assert.equal(r.inserts.length, 0);
  }
});

test('restricted: a seat at another table does not admit the caller', async () => {
  const r = await send({ seats: [{ id: 'seat-1', table_id: '99999999-9999-4999-8999-999999999999', user_id: ME, left_at: null, terminal_closed_at: null }] });
  assert.equal(r.res.statusCode, 403);
  assert.equal(r.inserts.length, 0);
});

test('restricted: a refusal by the database\'s insert rules (chat ban, mute, read rule, restriction) is a 403, not a 500 (FAILS before the fix)', async () => {
  const r = await send({ ...SEATED, insertError: { code: '42501', message: 'new row violates row-level security policy for table "table_chat"' } });
  assert.equal(r.res.statusCode, 403, JSON.stringify(r.res.body));
  assert.equal(r.res.body.code, 'chat_refused');
  assert.ok(!JSON.stringify(r.res.body).includes('row-level'));
});

test('restricted: a seat that cannot be read is refused, never assumed (FAILS before the fix)', async () => {
  const r = await send({ ...SEATED, seatError: 'canceling statement due to statement timeout' });
  assert.equal(r.res.statusCode, 503, JSON.stringify(r.res.body));
  assert.equal(r.inserts.length, 0);
});

test('restricted: an anonymous table still takes no chat line, even from a seated player', async () => {
  const r = await send({ ...SEATED, isAnonymous: true });
  assert.equal(r.res.statusCode, 403);
  assert.equal(r.res.body.code, 'anonymous_table_chat_refused');
  assert.equal(r.inserts.length, 0);
});
