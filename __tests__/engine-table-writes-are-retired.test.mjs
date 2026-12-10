/**
 * Route audit WH-D2 (2026-12-10). POST /api/poker/engine/tables passed the
 * request body to GameController.createTable, which inserts into public.tables
 * as the service role. Any signed-in account could create a table, with its
 * own blinds and rake, inside any club by naming that club's id: there was no
 * membership or role check. DELETE closed a table that had no club for any
 * signed-in account. No client calls either method (World Hub, Club Arena,
 * Commander and the workers were searched), so both are retired and answer
 * 410 before the engine or the database is touched. GET is unchanged.
 *
 * POST /api/poker/create-live-table had the same cause on one line
 * (`clubId: clubId || null` from the body). Its one caller, the lobby's Create
 * Table dialog, never sends a club, so a table made there now belongs to no
 * club whatever the body says.
 * These cases run the real handlers.
 * Run: node --experimental-vm-modules --test __tests__/engine-table-writes-are-retired.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';

const STRANGER = '44444444-4444-4444-8444-444444444444';
const SOMEONE_ELSES_CLUB = '55555555-5555-4555-8555-555555555555';

async function call(req, path = 'pages/api/poker/engine/tables.js') {
    const engine = { created: [], closed: [], authenticated: 0 };
    const controller = {
        lobby: { tables: new Map([['clubless-table', { config: { clubId: null } }]]) },
        async ensureTable() {},
        getTableInfo: id => (id === 'clubless-table' ? { id, name: 'Open Table' } : null),
        async listTables() { return [{ id: 'clubless-table' }]; },
        async createTable(config) { engine.created.push(config); return { success: true, tableId: 'new-table' }; },
        async closeTable(id) { engine.closed.push(id); return { success: true }; },
    };
    const context = createRouteContext({
        process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'unit-test' } },
        require(name) {
            if (name.endsWith('/cors')) return { applyCors: () => true };
            if (name.endsWith('/RateLimiter')) return { applyRateLimit: () => true };
            if (name.endsWith('/authMiddleware')) {
                // A valid session for an account that belongs to no club.
                return { authenticatePlayer: async () => { engine.authenticated += 1; return { userId: STRANGER, playerId: STRANGER }; } };
            }
            throw new Error(`Unexpected require: ${name}`);
        },
    });
    const route = await loadModule(path, {
        GameController: { getController: async () => controller },
        apiErrorHandler: { reportApiError() {} },
    }, context);
    const res = response();
    await route.namespace.default({ headers: { authorization: 'Bearer local-test-token' }, query: {}, body: {}, ...req }, res);
    return { res, engine };
}

test('restricted: a signed-in account cannot create a table in a club it does not run', async () => {
    const { res, engine } = await call({
        method: 'POST',
        body: { clubId: SOMEONE_ELSES_CLUB, name: 'Injected Table', smallBlind: 1, bigBlind: 2, rakePercent: 50, rakeCap: 1000 },
    });
    assert.equal(engine.created.length, 0, 'nothing reaches GameController.createTable (the public.tables insert)');
    assert.equal(res.statusCode, 410);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error, 'table_writes_retired');
});

test('restricted: a signed-in account cannot create a table with no club either', async () => {
    const { res, engine } = await call({ method: 'POST', body: { name: 'Loose Table', smallBlind: 5, bigBlind: 10 } });
    assert.equal(engine.created.length, 0);
    assert.equal(res.statusCode, 410);
});

test('restricted: a signed-in account cannot close a table', async () => {
    const { res, engine } = await call({ method: 'DELETE', query: { id: 'clubless-table' } });
    assert.equal(engine.closed.length, 0, 'nothing reaches GameController.closeTable');
    assert.equal(res.statusCode, 410);
    assert.equal(res.body.error, 'table_writes_retired');
});

test('legitimate: the lobby still lists tables and reads one table', async () => {
    const list = await call({ method: 'GET' });
    assert.equal(list.res.statusCode, 200);
    assert.deepEqual(list.res.body, { tables: [{ id: 'clubless-table' }] });
    const one = await call({ method: 'GET', query: { id: 'clubless-table' } });
    assert.equal(one.res.statusCode, 200);
    assert.equal(one.res.body.id, 'clubless-table');
    const missing = await call({ method: 'GET', query: { id: 'no-such-table' } });
    assert.equal(missing.res.statusCode, 404);
});

test('legitimate: the only client of this route reads the list and never writes', async () => {
    const { readFileSync } = await import('node:fs');
    const lobby = readFileSync(new URL('../src/components/poker/PokerLobby.jsx', import.meta.url), 'utf8');
    const calls = lobby.match(/fetch\([^)]*\/api\/poker\/engine\/tables[^)]*\)/g) || [];
    assert.ok(calls.length >= 1, 'PokerLobby reads the table list');
    for (const text of calls) assert.doesNotMatch(text, /method\s*:/, 'no write is sent from the lobby');
});

const CREATE_LIVE_TABLE = 'pages/api/poker/create-live-table.js';

test('restricted: create-live-table cannot place a table in a club by naming its id', async () => {
    const { res, engine } = await call({
        method: 'POST',
        body: { clubId: SOMEONE_ELSES_CLUB, name: 'Injected Table', smallBlind: 1, bigBlind: 2, userId: 'someone-else' },
    }, CREATE_LIVE_TABLE);
    assert.equal(res.statusCode, 200);
    assert.equal(engine.created.length, 1);
    assert.equal(engine.created[0].clubId, null, 'the club in the body is not used');
    assert.equal(engine.created[0].createdBy, STRANGER, 'the creator is the verified caller, not a body value');
});

test('legitimate: the lobby dialog still creates a table with no club', async () => {
    const { res, engine } = await call({
        method: 'POST',
        body: { name: 'Friday Game', variant: 'holdem', maxSeats: 6, smallBlind: 1, bigBlind: 2, minBuyIn: 40, maxBuyIn: 200, userId: STRANGER },
    }, CREATE_LIVE_TABLE);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { success: true, tableId: 'new-table' });
    assert.deepEqual(
        { ...engine.created[0] },
        { name: 'Friday Game', variant: 'holdem', maxSeats: 6, smallBlind: 1, bigBlind: 2, minBuyIn: 40, maxBuyIn: 200, clubId: null, createdBy: STRANGER },
    );
    const { readFileSync } = await import('node:fs');
    const lobby = readFileSync(new URL('../src/components/poker/PokerLobby.jsx', import.meta.url), 'utf8');
    assert.doesNotMatch(lobby, /clubId|club_id/, 'the only caller never sends a club');
});
