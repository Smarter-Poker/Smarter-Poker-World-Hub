/**
 * Review finding F2.9, hub half (2026-12-08). A staff claim code is 6
 * characters; the redeem route had only a per-instance memory limiter and a
 * check-then-write that two requests could both pass. These cases execute the
 * real handler against a fake service client.
 * Run: node --experimental-vm-modules --test __tests__/staff-claim-codes-lock-and-redeem-once.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, loadModule, response, fakeSupabase, strictLimiter } from './helpers/api-route-vm.mjs';

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const future = () => new Date(Date.now() + 3600_000).toISOString();

function world({ limiter = strictLimiter(), failures = {} } = {}) {
    return fakeSupabase({
        failures,
        rpc: { check_rate_limit_strict: limiter },
        tables: {
            staff_claim_tokens: [{ id: 'tok-1', token: 'AB12CD', staff_id: 'staff-1', venue_id: 7, expires_at: future(), claimed_by: null, claimed_at: null }],
            commander_staff: [{ id: 'staff-1', display_name: 'Pat', role: 'dealer', venue_id: 7, linked_user_id: null, is_active: true }],
            poker_venues: [{ id: 7, name: 'River Room' }],
        },
    });
}

async function redeemer(db, hooks = {}) {
    const context = createRouteContext({ process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test' } } });
    const route = await loadModule('pages/api/employee/claim.js', {
        serverAuth: { getServerUserWithFallback: async req => ({ user: { id: req.testUser }, error: null }) },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: {
            applyRateLimit: () => true, LIMITS: {},
            applyDurableRateLimit: async (client, res, { key, max, windowSeconds }) => {
                const { data, error } = await client.rpc('check_rate_limit_strict', { p_key: key, p_limit: max, p_window_seconds: windowSeconds });
                if (error) { res.status(503).json({ success: false }); return false; }
                if (data !== true) { res.status(429).json({ success: false }); return false; }
                return true;
            },
        },
        apiErrorHandler: { reportApiError() {} },
    }, context);
    return async (userId, code) => {
        const res = response();
        if (hooks.beforeCall) hooks.beforeCall();
        await route.namespace.default({ method: 'POST', testUser: userId, headers: { authorization: 'Bearer local-test-token-0000000000' }, body: { code } }, res);
        return res;
    };
}

test('legitimate: the invited staff member redeems the code once and is linked', async () => {
    const db = world();
    const redeem = await redeemer(db);
    const res = await redeem(ALICE, 'ab12cd');
    assert.equal(res.statusCode, 200);
    assert.equal(db.tables.commander_staff[0].linked_user_id, ALICE);
    assert.equal(db.tables.staff_claim_tokens[0].claimed_by, ALICE);
});

test('restricted: a used code never links a second account', async () => {
    const db = world();
    const redeem = await redeemer(db);
    await redeem(ALICE, 'AB12CD');
    db.tables.commander_staff[0].linked_user_id = null; // even if the position were unlinked again
    const res = await redeem(BOB, 'AB12CD');
    assert.equal(res.statusCode, 400);
    assert.equal(db.tables.commander_staff[0].linked_user_id, null);
    assert.equal(db.tables.staff_claim_tokens[0].claimed_by, ALICE);
});

test('restricted: two requests racing on one code link one account, not two', async () => {
    const db = world();
    // Both requests have read the code as unclaimed before either writes: model
    // that by making the read of staff_claim_tokens always show it unclaimed.
    const realFrom = db.from;
    db.from = table => {
        const builder = realFrom(table);
        if (table !== 'staff_claim_tokens') return builder;
        const realMaybeSingle = builder.maybeSingle;
        builder.maybeSingle = async () => {
            const result = await realMaybeSingle();
            return result.data ? { ...result, data: { ...result.data, claimed_by: null } } : result;
        };
        return builder;
    };
    const redeem = await redeemer(db);
    const first = await redeem(ALICE, 'AB12CD');
    db.tables.commander_staff[0].linked_user_id = null; // the second request also read the position as unlinked
    const second = await redeem(BOB, 'AB12CD');
    assert.equal(first.statusCode, 200);
    assert.notEqual(second.statusCode, 200);
    assert.equal(db.tables.commander_staff[0].linked_user_id, null, 'the second request linked nobody');
    assert.equal(db.tables.staff_claim_tokens[0].claimed_by, ALICE);
});

test('restricted: wrong codes lock the account, and then even the right code is refused', async () => {
    const db = world();
    const redeem = await redeemer(db);
    for (let i = 0; i < 20; i += 1) {
        const res = await redeem(BOB, `ZZ${String(i).padStart(4, '0')}`);
        assert.notEqual(res.statusCode, 200);
    }
    const res = await redeem(BOB, 'AB12CD');
    assert.equal(res.statusCode, 429);
    assert.equal(db.tables.commander_staff[0].linked_user_id, null);
});

test('fail closed: when the limiter cannot be read, nothing is redeemed', async () => {
    const db = world({ limiter: async () => ({ data: null, error: { message: 'timeout' } }) });
    const redeem = await redeemer(db);
    const res = await redeem(ALICE, 'AB12CD');
    assert.equal(res.statusCode, 503);
    assert.equal(db.tables.commander_staff[0].linked_user_id, null);
    assert.equal(db.tables.staff_claim_tokens[0].claimed_by, null);
});

test('restricted: an expired code and a code for another venue are refused', async () => {
    const expired = world();
    expired.tables.staff_claim_tokens[0].expires_at = new Date(Date.now() - 1000).toISOString();
    assert.equal((await (await redeemer(expired))(ALICE, 'AB12CD')).statusCode, 400);
    assert.equal(expired.tables.commander_staff[0].linked_user_id, null);

    const crossed = world();
    crossed.tables.staff_claim_tokens[0].venue_id = 8;
    assert.equal((await (await redeemer(crossed))(ALICE, 'AB12CD')).statusCode, 404);
    assert.equal(crossed.tables.commander_staff[0].linked_user_id, null);
});
