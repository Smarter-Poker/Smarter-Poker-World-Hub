/**
 * Route audit WH-D4 (2026-12-10). /api/promo/redeem and
 * /api/promo/redeem-promo-code read `times_used`, compared it with
 * `max_uses`, paid the reward and only then wrote `times_used + 1` from the
 * value read at the start. Accounts arriving together all passed the
 * comparison: a code capped at 2 uses paid 5 accounts and recorded 1 use.
 * The same routes wrote "now plus N days" over an existing VIP expiry, which
 * shortened a longer membership and dated a lifetime one.
 *
 * These cases run the two real handlers and the real helper
 * (src/lib/promo/promoRedemption.js) against a stand-in database whose every
 * call yields, so concurrent requests interleave as they do in production,
 * and whose UPDATE applies its filters atomically, as Postgres does.
 * Run: node --experimental-vm-modules --test __tests__/promo-code-cap-and-vip-date-hold-under-concurrency.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';

const DAY = 24 * 60 * 60 * 1000;
const tick = () => new Promise(resolve => setImmediate(resolve));
const userId = n => `00000000-0000-4000-8000-00000000000${n}`;

/** One condition of a PostgREST `or=(...)` string, evaluated against a row. */
function orMatches(expression, row) {
    const parts = [];
    let depth = 0; let current = '';
    for (const ch of expression) {
        if (ch === '(') depth += 1;
        if (ch === ')') depth -= 1;
        if (ch === ',' && depth === 0) { parts.push(current); current = ''; } else current += ch;
    }
    parts.push(current);
    const one = term => {
        if (term.startsWith('and(')) return term.slice(4, -1).split(',').every(one);
        const [col, op, ...rest] = term.split('.');
        const value = rest.join('.');
        const actual = row[col] ?? null;
        if (op === 'is') return value === 'null' ? actual === null : actual === (value === 'true');
        if (op === 'lt') return actual !== null && new Date(actual).getTime() < new Date(value).getTime();
        throw new Error(`unsupported filter in test double: ${term}`);
    };
    return parts.some(one);
}

function database({ promo, profiles, failRpc = false }) {
    const tables = { promo_codes: [promo], promo_code_redemptions: [], profiles };
    const paid = [];
    function from(table) {
        const state = { op: 'select', eq: [], or: null, patch: null, row: null };
        const match = row => state.eq.every(([c, v]) => (row[c] ?? null) === v) && (!state.or || orMatches(state.or, row));
        async function run() {
            await tick();
            const rows = tables[table];
            if (state.op === 'insert') {
                if (table === 'promo_code_redemptions'
                    && rows.some(r => r.promo_code_id === state.row.promo_code_id && r.user_id === state.row.user_id)) {
                    return { data: null, error: { code: '23505', message: 'duplicate key' } };
                }
                const added = { id: `r-${rows.length + 1}`, ...state.row };
                rows.push(added);
                return { data: [added], error: null };
            }
            // Filter and write in one step, with no yield between: one statement.
            const hit = rows.filter(match);
            if (state.op === 'update') { hit.forEach(r => Object.assign(r, state.patch)); return { data: hit.map(r => ({ ...r })), error: null }; }
            if (state.op === 'delete') { tables[table] = rows.filter(r => !hit.includes(r)); return { data: hit, error: null }; }
            return { data: hit.map(r => ({ ...r })), error: null };
        }
        const api = {
            select() { return api; },
            insert(row) { state.op = 'insert'; state.row = row; return api; },
            update(patch) { state.op = 'update'; state.patch = patch; return api; },
            delete() { state.op = 'delete'; return api; },
            eq(c, v) { state.eq.push([c, v]); return api; },
            or(expression) { state.or = expression; return api; },
            async maybeSingle() { const r = await run(); return { ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data }; },
            then(resolve, reject) { return run().then(resolve, reject); },
        };
        return api;
    }
    return {
        tables, paid, from,
        async rpc(name, args) {
            await tick();
            if (failRpc) return { data: null, error: { message: 'ledger unavailable' } };
            paid.push({ name, ...args });
            return { data: { success: true }, error: null };
        },
    };
}

const ROUTES = ['pages/api/promo/redeem.js', 'pages/api/promo/redeem-promo-code.js'];

async function loadRoute(path, db) {
    const context = createRouteContext({
        process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } },
        Date, JSON, Object, Number, String, Array, Promise,
    });
    const dependencies = {
        serverAuth: { getServerUserWithFallback: async req => ({ user: { id: req.headers['x-test-user'] }, error: null }) },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
        apiErrorHandler: { reportApiError() {} },
    };
    try {
        dependencies.promoRedemption = await loadModule('src/lib/promo/promoRedemption.js', {}, context);
    } catch (error) {
        // The tree before the fix has no such module and its routes do not import it.
        if (error?.code !== 'ENOENT') throw error;
    }
    const route = await loadModule(path, dependencies, context);
    return async (user, code) => {
        const res = response();
        await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer t', 'x-test-user': user }, body: { code } }, res);
        return res;
    };
}

const diamondsCode = (overrides = {}) => ({ id: 'promo-1', code: 'FIVER', description: 'Test', reward_type: 'diamonds', reward_value: 100, is_active: true, expires_at: null, max_uses: 2, times_used: 0, ...overrides });
const players = (count, extra = {}) => Array.from({ length: count }, (_, i) => ({ id: userId(i + 1), is_vip: false, vip_expires_at: null, phone_verified: true, ...extra }));

for (const path of ROUTES) {
    const name = path.split('/').at(-1);

    test(`restricted: ${name} never pays more accounts than max_uses, however many arrive together`, async () => {
        const db = database({ promo: diamondsCode({ max_uses: 2 }), profiles: players(5) });
        const redeem = await loadRoute(path, db);
        const answers = await Promise.all(players(5).map(p => redeem(p.id, 'fiver')));
        const paid = answers.filter(r => r.statusCode === 200 && r.body.success === true);
        assert.equal(db.paid.length, 2, 'two accounts are credited, not five');
        assert.equal(paid.length, 2);
        assert.equal(db.tables.promo_codes[0].times_used, 2, 'the counter is exactly the number paid');
        assert.equal(db.tables.promo_code_redemptions.length, 2, 'a refused account keeps no redemption row and may use another code');
        for (const refused of answers.filter(r => r.statusCode !== 200)) {
            assert.equal(refused.statusCode, 400);
            assert.match(refused.body.error, /maximum redemptions|limit reached/i);
        }
    });

    test(`restricted: ${name} counts every use of an uncapped code (no lost updates)`, async () => {
        const db = database({ promo: diamondsCode({ max_uses: null }), profiles: players(5) });
        const redeem = await loadRoute(path, db);
        const answers = await Promise.all(players(5).map(p => redeem(p.id, 'FIVER')));
        assert.equal(answers.filter(r => r.statusCode === 200).length, 5);
        assert.equal(db.paid.length, 5);
        assert.equal(db.tables.promo_codes[0].times_used, 5);
    });

    test(`legitimate: ${name} redeems once per account and refuses the last-use-plus-one`, async () => {
        const db = database({ promo: diamondsCode({ max_uses: 1 }), profiles: players(2) });
        const redeem = await loadRoute(path, db);
        const first = await redeem(userId(1), 'FIVER');
        assert.equal(first.statusCode, 200, JSON.stringify(first.body));
        assert.equal(db.paid[0].p_user_id, userId(1));
        assert.equal(db.paid[0].p_amount, 100);
        const again = await redeem(userId(1), 'FIVER');
        assert.equal(again.statusCode, 400);
        const second = await redeem(userId(2), 'FIVER');
        assert.equal(second.statusCode, 400);
        assert.equal(db.paid.length, 1);
        assert.equal(db.tables.promo_codes[0].times_used, 1);
    });

    test(`legitimate: ${name} gives the use back when the reward cannot be applied, so a retry works`, async () => {
        const db = database({ promo: diamondsCode({ max_uses: 1 }), profiles: players(1), failRpc: true });
        const redeem = await loadRoute(path, db);
        const res = await redeem(userId(1), 'FIVER');
        assert.equal(res.statusCode, 500);
        assert.equal(db.tables.promo_codes[0].times_used, 0, 'the single use is still available');
        assert.equal(db.tables.promo_code_redemptions.length, 0);
    });
}

// ── VIP dates ──────────────────────────────────────────────────────────────
const vipCode = (reward_type, days) => diamondsCode({ id: 'promo-vip', code: 'VIPCODE', reward_type, reward_value: days, max_uses: null });
const VIP_GRANTS = [
    ['pages/api/promo/redeem-promo-code.js', 'vip_days'],
    ['pages/api/promo/redeem.js', 'free_trial'],
];

for (const [path, rewardType] of VIP_GRANTS) {
    const name = `${path.split('/').at(-1)} ${rewardType}`;

    test(`restricted: ${name} never shortens a longer VIP membership`, async () => {
        const longExpiry = new Date(Date.now() + 300 * DAY).toISOString();
        const db = database({ promo: vipCode(rewardType, 7), profiles: players(1, { is_vip: true, vip_expires_at: longExpiry }) });
        const res = await (await loadRoute(path, db))(userId(1), 'VIPCODE');
        assert.equal(res.statusCode, 200, JSON.stringify(res.body));
        assert.equal(db.tables.profiles[0].vip_expires_at, longExpiry);
        assert.equal(db.tables.profiles[0].is_vip, true);
    });

    test(`restricted: ${name} never puts an end date on a lifetime membership`, async () => {
        const db = database({ promo: vipCode(rewardType, 7), profiles: players(1, { is_vip: true, vip_expires_at: null }) });
        const res = await (await loadRoute(path, db))(userId(1), 'VIPCODE');
        assert.equal(res.statusCode, 200, JSON.stringify(res.body));
        assert.equal(db.tables.profiles[0].vip_expires_at, null);
        assert.equal(db.tables.profiles[0].is_vip, true);
    });

    test(`legitimate: ${name} gives a non-member the days, and replaces a lapsed date`, async () => {
        for (const start of [null, new Date(Date.now() - 30 * DAY).toISOString()]) {
            const db = database({ promo: vipCode(rewardType, 7), profiles: players(1, { is_vip: false, vip_expires_at: start }) });
            const res = await (await loadRoute(path, db))(userId(1), 'VIPCODE');
            assert.equal(res.statusCode, 200, JSON.stringify(res.body));
            const granted = new Date(db.tables.profiles[0].vip_expires_at).getTime() - Date.now();
            assert.ok(granted > 6.9 * DAY && granted < 7.1 * DAY, `about seven days, got ${granted / DAY}`);
            assert.equal(db.tables.profiles[0].is_vip, true);
        }
    });
}

test('legitimate: redeem.js vip_days still adds the days to the end of a current membership', async () => {
    const current = new Date(Date.now() + 20 * DAY).toISOString();
    const db = database({ promo: vipCode('vip_days', 7), profiles: players(1, { is_vip: true, vip_expires_at: current }) });
    const res = await (await loadRoute('pages/api/promo/redeem.js', db))(userId(1), 'VIPCODE');
    assert.equal(res.statusCode, 200);
    const added = new Date(db.tables.profiles[0].vip_expires_at).getTime() - new Date(current).getTime();
    assert.ok(Math.abs(added - 7 * DAY) < 1000);
});

test('restricted: redeem.js vip_days leaves a lifetime membership undated', async () => {
    const db = database({ promo: vipCode('vip_days', 7), profiles: players(1, { is_vip: true, vip_expires_at: null }) });
    const res = await (await loadRoute('pages/api/promo/redeem.js', db))(userId(1), 'VIPCODE');
    assert.equal(res.statusCode, 200);
    assert.equal(db.tables.profiles[0].vip_expires_at, null);
});
