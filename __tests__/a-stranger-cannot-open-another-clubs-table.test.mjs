/**
 * Security attack-copy scan (2026-12-11): POST /api/poker/engine/club-connect
 * loaded ANY Club Arena table into the in-process engine for ANY signed-in
 * account and then, with the service role, set that table's status to
 * 'running'. On a local copy of the platform a player with no membership in
 * club B reopened club B's closed private table (closed -> running) and got
 * its name back.
 *
 * The route now reads the table first: a closed or deleted table is refused
 * with 409, and a caller who is not an active member of the table's club is
 * refused with 403, both before the engine is touched. A member still
 * connects as before.
 *
 * Shown failing on the old code with
 *   H2_SOURCE_ROOT=<origin/main checkout> node --experimental-vm-modules --test <this file>
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, SOURCE_ROOT, fakeReq, fakeRes, loadRoute } from './helpers/admin-second-factor-harness.mjs';

const MEMBER = '33333333-3333-4333-8333-333333333333';
const STRANGER = '44444444-4444-4444-8444-444444444444';
const CLUB_B = 'bbbbbbbb-0000-4000-8000-00000000000b';
const OPEN_TABLE = 'bbbbbbbb-1111-4000-8000-00000000000b';
const CLOSED_TABLE = 'bbbbbbbb-3333-4000-8000-00000000000b';

function fakeDb() {
  const rows = {
    tables: [
      { id: OPEN_TABLE, club_id: CLUB_B, status: 'waiting', is_deleted: false },
      { id: CLOSED_TABLE, club_id: CLUB_B, status: 'closed', is_deleted: false },
    ],
    club_members: [{ club_id: CLUB_B, user_id: MEMBER, status: 'active', is_active: true, role: 'player' }],
    table_sessions: [],
  };
  const writes = [];
  return {
    writes,
    from(table) {
      const filters = [];
      const chain = {
        select() { return chain; },
        eq(column, value) { filters.push([column, value]); return chain; },
        update(values) { writes.push({ table, values }); return chain; },
        insert(values) { writes.push({ table, values }); return chain; },
        async maybeSingle() {
          const hit = (rows[table] || []).find((row) => filters.every(([c, v]) => row[c] === v));
          return { data: hit || null, error: null };
        },
        then(resolve) { return resolve({ data: null, error: null }); },
      };
      return chain;
    },
  };
}

async function run({ caller, tableId }) {
  const db = fakeDb();
  const connected = [];
  const controller = {
    async connectToClubTable(id) { connected.push(id); return { success: true, tableId: id, name: 'Table' }; },
    lobby: { getTable: () => null },
  };
  const required = {
    '../../../../src/lib/cors': { applyCors: () => true },
    '../../../../src/lib/poker-engine/RateLimiter': { applyRateLimit: () => true },
    '../../../../src/lib/poker-engine/authMiddleware': {
      authenticatePlayer: async (_req, res) => (caller ? { userId: caller } : (res.status(401).json({ error: 'no token' }), null)),
    },
  };
  const previousRequire = globalThis.require;
  globalThis.require = (specifier) => {
    if (Object.hasOwn(required, specifier)) return required[specifier];
    throw new Error(`Unexpected require: ${specifier}`);
  };
  try {
    const route = await loadRoute('pages/api/poker/engine/club-connect.js', {
      doubles: {
        '../../../../src/lib/poker-engine/GameController': { getController: async () => controller },
        '../../../../src/lib/supabaseServerClient': { createClient: () => db },
        '../../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
        '../../../../src/lib/club-arena/clubDataAuthorization.mjs': await import(
          pathToFileURL(join(ROOT, 'src/lib/club-arena/clubDataAuthorization.mjs')).href
        ),
      },
    });
    const res = fakeRes();
    await route.default(fakeReq({ method: 'POST', body: { tableId }, headers: { authorization: 'Bearer x' } }), res);
    return { status: res.statusCode, body: res.body, connected, writes: db.writes };
  } finally {
    if (previousRequire === undefined) delete globalThis.require;
    else globalThis.require = previousRequire;
  }
}

test('a player outside the club cannot load or reopen its table', async () => {
  const out = await run({ caller: STRANGER, tableId: OPEN_TABLE });
  assert.equal(out.status, 403, JSON.stringify(out.body));
  assert.equal(out.body?.code, 'NOT_CLUB_MEMBER');
  assert.deepEqual(out.connected, [], 'the engine must not be touched for a stranger');
});

test('a closed table is never reopened, even for a member', async () => {
  const out = await run({ caller: MEMBER, tableId: CLOSED_TABLE });
  assert.equal(out.status, 409, JSON.stringify(out.body));
  assert.equal(out.body?.code, 'TABLE_CLOSED');
  assert.deepEqual(out.connected, []);
});

test('a stranger cannot reopen a closed table either', async () => {
  const out = await run({ caller: STRANGER, tableId: CLOSED_TABLE });
  assert.ok([403, 409].includes(out.status), JSON.stringify(out.body));
  assert.deepEqual(out.connected, []);
});

test('an active member still connects to an open table of their club', async () => {
  const out = await run({ caller: MEMBER, tableId: OPEN_TABLE });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.deepEqual(out.connected, [OPEN_TABLE]);
});

test('connecting never writes status over a closed table in the engine controller', () => {
  const source = readFileSync(join(SOURCE_ROOT, 'src/lib/poker-engine/GameController.js'), 'utf8');
  const at = source.indexOf(".update({ status: 'running' })");
  assert.ok(at > 0);
  const statement = source.slice(at, source.indexOf(';', at));
  assert.match(statement, /\.in\('status', \['waiting', 'active', 'paused'\]\)/);
});
