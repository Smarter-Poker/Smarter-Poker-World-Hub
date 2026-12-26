/**
 * Route audit WH-D4 (2026-12-10). /api/promo/redeem and
 * /api/promo/redeem-promo-code read `times_used`, compared it with
 * `max_uses`, paid the reward and only then wrote `times_used + 1` from the
 * value read at the start. Accounts arriving together all passed the
 * comparison: a code capped at 2 uses paid 5 accounts and recorded 1 use.
 * The same routes wrote "now plus N days" over an existing VIP expiry, which
 * shortened a longer membership and dated a lifetime one.
 * Since 2026-12-17 a promo code grants no VIP at all (Dan: "$1 VIP ONLY COVERS
 * EVERYTHING"); the VIP cases at the end now prove the refusal.
 *
 * These cases run the two real handlers and the real helper
 * (src/lib/promo/promoRedemption.js) against a stand-in database whose every
 * call yields, so concurrent requests interleave as they do in production,
 * and whose UPDATE applies its filters atomically, as Postgres does.
 *
 * Since 2026-12-10 (lane WH-RPC) the claim is one database function,
 * fn_promo_code_claim, and the undo is fn_promo_code_release (Club Arena
 * migration 20261210071226). The stand-in implements their documented
 * semantics, and the cases below add a connection lost part way through a
 * redemption: before, the redemption row could commit without its use, which
 * locked the account out of the code for ever.
 * Run: node --experimental-vm-modules --test __tests__/promo-code-cap-and-vip-date-hold-under-concurrency.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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

/**
 * A stand-in database. Table calls through `from()` are one autocommitted
 * statement each. `rpc('fn_promo_code_claim' | 'fn_promo_code_release')`
 * implements the documented semantics of Club Arena migration
 * 20261210071226: one transaction that takes the code row lock first (every
 * claim of a code waits for the one before it), and whose writes are undone
 * together if it fails part way. `crashAtWrite: n` makes the n-th write
 * statement fail as a lost connection would: a lone statement simply does
 * not happen, and inside a function the whole transaction rolls back.
 */
function database({ promo, profiles, failRpc = false, crashAtWrite = null }) {
    const tables = { promo_codes: [promo], promo_code_redemptions: [], profiles };
    const paid = [];
    const calls = [];
    let writes = 0;
    const write = () => {
        writes += 1;
        if (crashAtWrite !== null && writes === crashAtWrite) throw Object.assign(new Error('connection lost'), { code: 'ECONNRESET' });
    };
    const locks = new Map();
    async function withRowLock(key, fn) {
        const before = locks.get(key) || Promise.resolve();
        let release;
        const mine = new Promise(resolve => { release = resolve; });
        locks.set(key, before.then(() => mine));
        await before;
        try { return await fn(); } finally { release(); }
    }
    function from(table) {
        const state = { op: 'select', eq: [], or: null, patch: null, row: null };
        const match = row => state.eq.every(([c, v]) => (row[c] ?? null) === v) && (!state.or || orMatches(state.or, row));
        async function run() {
            await tick();
            calls.push({ table, op: state.op });
            const rows = tables[table];
            // A lost connection: the statement does not happen and the
            // client's await rejects.
            if (state.op !== 'select') write();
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

    /** One transaction: a snapshot is restored if the body throws. */
    async function transaction(body) {
        const snapshot = {
            promo_codes: tables.promo_codes.map(r => ({ ...r })),
            promo_code_redemptions: tables.promo_code_redemptions.map(r => ({ ...r })),
        };
        try {
            return { data: await body(), error: null };
        } catch (error) {
            tables.promo_codes.splice(0, Infinity, ...snapshot.promo_codes);
            tables.promo_code_redemptions = snapshot.promo_code_redemptions;
            return { data: null, error: { message: error.message } };
        }
    }

    const functions = {
        async fn_promo_code_claim({ p_code, p_account_id }) {
            const code = String(p_code ?? '').trim().toUpperCase();
            if (!p_account_id) return { data: { ok: false, reason: 'account_required' }, error: null };
            if (!code) return { data: { ok: false, reason: 'not_found' }, error: null };
            return withRowLock(`code:${code}`, () => transaction(async () => {
                const row = tables.promo_codes.find(r => r.code === code);
                await tick();
                if (!row) return { ok: false, reason: 'not_found' };
                if (row.is_active !== true) return { ok: false, reason: 'inactive', promo_code_id: row.id };
                if (row.expires_at && new Date(row.expires_at) < new Date()) return { ok: false, reason: 'expired', promo_code_id: row.id };
                if (tables.promo_code_redemptions.some(r => r.promo_code_id === row.id && r.user_id === p_account_id)) {
                    return { ok: false, reason: 'already_redeemed', promo_code_id: row.id };
                }
                if (row.max_uses !== null && row.times_used >= row.max_uses) return { ok: false, reason: 'cap_reached', promo_code_id: row.id };
                write();
                const redemption = { id: `r-${tables.promo_code_redemptions.length + 1}-${p_account_id}`, promo_code_id: row.id, user_id: p_account_id, reward_applied: null };
                tables.promo_code_redemptions.push(redemption);
                await tick();
                write();
                row.times_used += 1;
                return {
                    ok: true, redemption_id: redemption.id, promo_code_id: row.id, code: row.code, description: row.description,
                    reward_type: row.reward_type, reward_value: row.reward_value, times_used: row.times_used, max_uses: row.max_uses,
                };
            }));
        },
        async fn_promo_code_release({ p_promo_code_id, p_account_id }) {
            if (!p_promo_code_id || !p_account_id) return { data: { ok: false, reason: 'code_and_account_required' }, error: null };
            const row = tables.promo_codes.find(r => r.id === p_promo_code_id);
            if (!row) return { data: { ok: false, reason: 'not_found' }, error: null };
            return withRowLock(`code:${row.code}`, () => transaction(async () => {
                const redemption = tables.promo_code_redemptions.find(r => r.promo_code_id === p_promo_code_id && r.user_id === p_account_id);
                if (!redemption) return { ok: false, reason: 'not_redeemed' };
                if (redemption.reward_applied && Object.keys(redemption.reward_applied).length) return { ok: false, reason: 'reward_already_recorded' };
                write();
                tables.promo_code_redemptions = tables.promo_code_redemptions.filter(r => r !== redemption);
                await tick();
                write();
                row.times_used = Math.max(row.times_used - 1, 0);
                return { ok: true, promo_code_id: row.id, times_used: row.times_used };
            }));
        },
    };

    return {
        tables, paid, calls, from,
        async rpc(name, args) {
            await tick();
            calls.push({ rpc: name });
            if (functions[name]) {
                const answer = await functions[name](args);
                // The transaction rolled back; the client sees the lost connection.
                if (answer?.error?.message === 'connection lost') throw Object.assign(new Error('connection lost'), { code: 'ECONNRESET' });
                return answer;
            }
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
        // 2026-12-20: the redeem routes also count attempts per account in the
        // database (sensitive-guessing-is-durably-counted.law.test.mjs proves
        // that cap). This suite is about the claim under concurrency, so the
        // counter always allows here.
        apiRateLimit: { applyRateLimit: () => true, applyDurableRateLimit: async () => true, LIMITS: { write: {} } },
        promoGuessLimits: { ...(await import('../src/lib/promo/promoGuessLimits.mjs')) },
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

    test(`restricted: ${name} pays a large code only to a verified phone, and gives the use back`, async () => {
        // Settings had no such check, so it was the way around the one at sign-up.
        const db = database({ promo: diamondsCode({ reward_value: 500, max_uses: 1 }), profiles: players(1, { phone_verified: false }) });
        const redeem = await loadRoute(path, db);
        const refused = await redeem(userId(1), 'FIVER');
        assert.deepEqual([refused.statusCode, refused.body.requiresPhoneVerification, db.paid.length], [403, true, 0]);
        assert.deepEqual([db.tables.promo_codes[0].times_used, db.tables.promo_code_redemptions.length], [0, 0]);
        db.tables.profiles[0].phone_verified = true;
        assert.equal((await redeem(userId(1), 'FIVER')).statusCode, 200);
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
    test(`restricted: ${name} never leaves a redemption without its use when the connection is lost part way`, async () => {
        // The second write statement of the redemption fails as a lost
        // connection would. Before: the redemption row was its own statement
        // and committed, the use was not taken, and the account could never
        // redeem the code. After: the claim is one transaction and rolls back.
        const db = database({ promo: diamondsCode({ max_uses: 1 }), profiles: players(1), crashAtWrite: 2 });
        const redeem = await loadRoute(path, db);
        const lost = await redeem(userId(1), 'FIVER');
        assert.ok(lost.statusCode >= 500, `a lost connection is not a success: ${lost.statusCode}`);
        assert.equal(db.paid.length, 0);
        assert.equal(db.tables.promo_code_redemptions.length, 0, 'no redemption row survives without its use');
        assert.equal(db.tables.promo_codes[0].times_used, 0, 'the counter agrees with the rows');
        const retry = await redeem(userId(1), 'FIVER');
        assert.equal(retry.statusCode, 200, JSON.stringify(retry.body));
        assert.equal(db.paid.length, 1);
        assert.equal(db.tables.promo_codes[0].times_used, 1);
        assert.equal(db.tables.promo_code_redemptions.length, 1);
    });

    test(`restricted: ${name} records what it granted on the redemption the claim made, so it can never be released`, async () => {
        const db = database({ promo: diamondsCode({ max_uses: 3 }), profiles: players(1) });
        const redeem = await loadRoute(path, db);
        const res = await redeem(userId(1), 'FIVER');
        assert.equal(res.statusCode, 200, JSON.stringify(res.body));
        const [row] = db.tables.promo_code_redemptions;
        assert.equal(row.reward_applied?.type, 'diamonds');
        assert.equal(row.reward_applied?.value, 100);
        assert.ok(db.calls.some(c => c.rpc === 'fn_promo_code_claim'), 'the claim is the database function');
        const release = await db.rpc('fn_promo_code_release', { p_promo_code_id: 'promo-1', p_account_id: userId(1) });
        assert.equal(release.data.reason, 'reward_already_recorded');
        assert.equal(db.tables.promo_codes[0].times_used, 1);
    });

    test(`legitimate: ${name} answers an expired, inactive and unknown code as before`, async () => {
        const expired = database({ promo: diamondsCode({ expires_at: new Date(Date.now() - DAY).toISOString() }), profiles: players(1) });
        const e = await (await loadRoute(path, expired))(userId(1), 'FIVER');
        assert.equal(e.statusCode, 400); assert.match(e.body.error, /expired/i);
        const inactive = database({ promo: diamondsCode({ is_active: false }), profiles: players(1) });
        const i = await (await loadRoute(path, inactive))(userId(1), 'FIVER');
        assert.equal(i.statusCode, 400); assert.match(i.body.error, /no longer active/i);
        const unknown = database({ promo: diamondsCode(), profiles: players(1) });
        const u = await (await loadRoute(path, unknown))(userId(1), 'NOPE');
        assert.equal(u.statusCode, 404); assert.match(u.body.error, /Invalid promo code/);
        for (const db of [expired, inactive, unknown]) {
            assert.equal(db.tables.promo_code_redemptions.length, 0);
            assert.equal(db.paid.length, 0);
        }
    });
}

for (const path of ROUTES) {
    test(`restricted: ${path.split('/').at(-1)} refuses a reward nothing pays, and gives the use back`, async () => {
        for (const reward_type of ['lifetime_commander_charity', 'commander_discount', 'a_type_nobody_wrote']) {
            const db = database({ promo: diamondsCode({ reward_type, max_uses: 1 }), profiles: players(1) });
            const res = await (await loadRoute(path, db))(userId(1), 'FIVER');
            assert.deepEqual([res.statusCode, res.body.success], [400, false], reward_type);
            assert.match(res.body.error, /No Reward To Give/);
            assert.deepEqual([db.paid.length, db.tables.promo_code_redemptions.length, db.tables.promo_codes[0].times_used], [0, 0, 0], reward_type);
        }
    });
}

test('restricted: a sign-up code nothing pays is refused when it is typed, and none can be made', async () => {
    const { PAID_PROMO_REWARD_TYPES } = await import('../src/lib/promo/promoRedemption.js');
    assert.deepEqual([...PAID_PROMO_REWARD_TYPES], ['signup_bonus', 'diamonds']);
    const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(await read('pages/api/promo/admin-promo-codes.js'), /const VALID_REWARD_TYPES = \[\.\.\.PAID_PROMO_REWARD_TYPES\];/);
    assert.match(await read('pages/api/promo/validate-promo-code.js'), /if \(!PAID_PROMO_REWARD_TYPES\.includes\(data\.reward_type\)\)[\s\S]+valid: true/);
    const premade = [...(await read('pages/api/promo/seed-premade.js')).matchAll(/^\s*\{ code: '.*reward_type: '([a-z_]+)'/gm)].map((m) => m[1]);
    assert.ok(premade.length > 0 && premade.every((type) => PAID_PROMO_REWARD_TYPES.includes(type)), `pre-made codes pay: ${premade}`);
});

test('legitimate: redeem-promo-code.js keeps the phone gate for a large diamond code, and writes nothing when it refuses', async () => {
    const db = database({ promo: diamondsCode({ reward_value: 500 }), profiles: players(1, { phone_verified: false }) });
    const res = await (await loadRoute('pages/api/promo/redeem-promo-code.js', db))(userId(1), 'FIVER');
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.requiresPhoneVerification, true);
    assert.equal(db.tables.promo_code_redemptions.length, 0);
    assert.equal(db.tables.promo_codes[0].times_used, 0);
    assert.equal(db.paid.length, 0);
});


// ── No VIP from a promo code ───────────────────────────────────────────────
//
// Until 2026-12-17 these cases proved a VIP promo code (vip_days, free_trial)
// never shortened or dated an existing membership while it granted its days.
// Dan, 2026-12-17: "$1 VIP ONLY COVERS EVERYTHING" - VIP is only ever bought,
// so a promo code grants no VIP at all. A code still carrying a VIP reward is
// refused with 410, its use is given back (no redemption row, times_used
// unchanged) and the profile is untouched, whatever VIP it already holds.
// Pinned also by __tests__/vip-is-only-ever-bought.law.test.mjs.
const vipCode = (reward_type, days) => diamondsCode({ id: 'promo-vip', code: 'VIPCODE', reward_type, reward_value: days, max_uses: null });
const VIP_ROUTES = ROUTES;
const VIP_REWARD_TYPES = ['vip_days', 'vip_trial', 'free_trial', 'lifetime_commander_club_vip'];
const START_STATES = [
    ['a non-member', { is_vip: false, vip_expires_at: null }],
    ['a lapsed member', { is_vip: false, vip_expires_at: new Date(Date.now() - 30 * DAY).toISOString() }],
    ['a current member', { is_vip: true, vip_expires_at: new Date(Date.now() + 20 * DAY).toISOString() }],
    ['a lifetime member', { is_vip: true, vip_expires_at: null }],
];

for (const path of VIP_ROUTES) {
    for (const rewardType of VIP_REWARD_TYPES) {
        const name = `${path.split('/').at(-1)} ${rewardType}`;
        test(`restricted: ${name} grants no VIP, gives the use back and leaves every membership exactly as it was`, async () => {
            for (const [label, start] of START_STATES) {
                const db = database({ promo: vipCode(rewardType, 7), profiles: players(1, start) });
                const before = { ...db.tables.profiles[0] };
                const res = await (await loadRoute(path, db))(userId(1), 'VIPCODE');
                assert.equal(res.statusCode, 410, `${label}: ${JSON.stringify(res.body)}`);
                assert.equal(res.body.success, false);
                assert.equal(res.body.vipIsOnlyBought, true);
                assert.equal(db.tables.profiles[0].is_vip, before.is_vip, `${label}: is_vip unchanged`);
                assert.equal(db.tables.profiles[0].vip_expires_at, before.vip_expires_at, `${label}: expiry unchanged`);
                assert.equal(db.tables.promo_code_redemptions.length, 0, `${label}: the claim is given back`);
                assert.equal(db.tables.promo_codes[0].times_used, 0, `${label}: no use is spent`);
            }
        });
    }
}
