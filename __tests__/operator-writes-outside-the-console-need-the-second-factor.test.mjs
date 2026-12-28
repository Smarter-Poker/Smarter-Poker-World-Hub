/**
 * Route audit WH-D4 (2026-12-10). Two operator writes live outside /api/admin
 * and /api/horses: /api/promo/admin-promo-codes (create, re-price, activate a
 * code worth up to 10,000 diamonds) and /api/store/fulfillment-operations
 * (refund an order, move its status). Neither the edge second-factor gate nor
 * withOperatorRoute ran for them, so a copied bearer token was enough even
 * for an operator who had turned a second factor on.
 *
 * Both now apply the operator console's rule before the first write
 * (requireOperatorWriteSecondFactor in src/lib/horses/operatorRoute.js).
 * These cases run the two real handlers, the real rule and the real proof
 * verifier (src/lib/adminSecondFactor.js) with a real signed cookie.
 * Run: node --experimental-vm-modules --test __tests__/operator-writes-outside-the-console-need-the-second-factor.test.mjs
 */
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import * as nodeCrypto from 'node:crypto';
import { createRouteContext, loadModule, response, fakeSupabase } from './helpers/api-route-vm.mjs';
import { mintMfaProofToken } from '../src/lib/adminMfaProof.js';
import { _setAdminSecondFactorDepsForTests, verifyOperatorSecondFactor } from '../src/lib/adminSecondFactor.js';
import * as apiEnvelope from '../src/lib/horses/apiEnvelope.js';

const OPERATOR = '66666666-6666-4666-8666-666666666666';
const SOMEONE_ELSE = '77777777-7777-4777-8777-777777777777';
const ORDER = '88888888-8888-4888-8888-888888888888';
const SIGNING_SECRET = 'unit-test-mfa-signing-secret-0123456789';

/** Install the factor record the real verifier reads. */
// `profile` is the operator's platform profile. The default is an operator
// who holds a named console permission and is NOT a platform god/admin: since
// 2026-12-10 (lane W3-B) an unenrolled platform god/admin is refused, which
// the not-enrolled case below also pins.
function factorWorld({ factor, strict = false, unreadable = false, profile = { role: 'user', is_admin: false } }) {
    _setAdminSecondFactorDepsForTests({
        env: { MFA_SESSION_SECRET: SIGNING_SECRET, ...(strict ? { HORSES_OPERATOR_REQUIRE_SECOND_FACTOR: 'true' } : {}) },
        now: () => Date.now(),
        loadFactor: async () => { if (unreadable) throw new Error('factor table unreachable'); return factor; },
        loadProfile: async () => profile,
        loadPolicy: async () => null,
    });
}
// Each test puts the real second-factor dependencies back when it ends. A
// root-level afterEach here would run after every other file's tests too when
// the files are imported into one process.
function test(name, fn) {
    return nodeTest(name, async (t) => {
        try {
            await fn(t);
        } finally {
            _setAdminSecondFactorDepsForTests(null);
        }
    });
}

const proofCookie = async (userId = OPERATOR) => `mfa_session=${await mintMfaProofToken(userId, Date.now(), SIGNING_SECRET)}`;

async function operatorRule(context) {
    return loadModule('src/lib/horses/operatorRoute.js', {
        operatorAuth: { requireOperator: async () => null },
        adminSecondFactor: { verifyOperatorSecondFactor },
        apiEnvelope: { ...apiEnvelope },
    }, context);
}

const ENV = { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' };

async function promo({ method, body, query = {}, cookie }) {
    const db = fakeSupabase({
        tables: {
            profiles: [{ id: OPERATOR, role: 'admin' }],
            promo_codes: [{ id: 'code-1', code: 'WELCOME500', reward_type: 'diamonds', reward_value: 500, is_active: false, times_used: 0 }],
        },
    });
    const audits = [];
    const context = createRouteContext({ process: { env: ENV }, Date, JSON, Object, Number, String, Math, parseInt });
    const route = await loadModule('pages/api/promo/admin-promo-codes.js', {
        serverAuth: { getServerUserWithFallback: async () => ({ user: { id: OPERATOR }, error: null }) },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
        operatorAudit: { auditOperatorAction: async (_op, _req, row) => { audits.push(row); } },
        apiEnvelope: { ...apiEnvelope },
        operatorGate: { operatorHoldsPermission: async () => ({ ok: true }) },
        permissions: { PERMISSIONS: { PROMO_WRITE: 'promo.write' } },
        operatorRoute: await operatorRule(context),
        apiErrorHandler: { reportApiError() {} },
        crypto: { randomInt: nodeCrypto.randomInt },
        promoRedemption: { PAID_PROMO_REWARD_TYPES: ['signup_bonus', 'diamonds'] },
    }, context);
    const res = response();
    await route.namespace.default({
        method, body, query,
        headers: { authorization: 'Bearer operator-token', ...(cookie ? { cookie } : {}) },
    }, res);
    return { res, db, audits };
}

async function fulfillment({ method = 'PATCH', action = 'refund', cookie }) {
    const db = fakeSupabase({
        tables: { profiles: [{ id: OPERATOR, is_admin: true }], merchandise_orders: [] },
        rpc: {
            refund_diamond_merch_order_atomic_v2: async () => ({ data: { success: true }, error: null }),
            transition_merchandise_fulfillment: async () => ({ data: { success: true }, error: null }),
        },
    });
    const context = createRouteContext({ process: { env: ENV }, Date, JSON, Object, Number, String, Set });
    const route = await loadModule('pages/api/store/fulfillment-operations.js', {
        'node:crypto': { createHash: nodeCrypto.createHash },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
        apiErrorHandler: { reportApiError() {} },
        serverAuth: { getServerUserWithFallback: async () => ({ user: { id: OPERATOR }, error: null }) },
        supabaseServerClient: { createClient: () => db },
        privateCommerceResponse: { setPrivateCommerceResponse() {} },
        operatorRoute: await operatorRule(context),
    }, context);
    const res = response();
    const req = method === 'GET'
        ? { method, query: {}, headers: { authorization: 'Bearer operator-token' } }
        : { method, query: {}, body: { orderId: ORDER, expectedVersion: 1, action }, headers: { authorization: 'Bearer operator-token', ...(cookie ? { cookie } : {}) } };
    await route.namespace.default(req, res);
    return { res, db };
}

const PROMO_WRITES = [
    ['create', { method: 'POST', body: { code: 'BIGCODE1', type: 'diamonds', value: 10000 } }],
    ['re-price and activate', { method: 'PATCH', body: { id: 'code-1', reward_value: 10000, is_active: true } }],
    ['deactivate', { method: 'DELETE', query: { id: 'code-1' } }],
];

for (const [label, request] of PROMO_WRITES) {
    test(`restricted: promo ${label} by an enrolled operator with a bearer token alone is refused before any write`, async () => {
        factorWorld({ factor: { enabled: true } });
        const { res, db, audits } = await promo(request);
        assert.equal(res.statusCode, 403, JSON.stringify(res.body));
        assert.equal(res.body.requiresMfa, true);
        assert.equal(res.body.code, 'mfa_required');
        assert.equal(db.calls.writes.length, 0, 'promo_codes was not written');
        assert.equal(audits.length, 0);
    });

    test(`legitimate: promo ${label} by an enrolled operator with a signed proof goes through`, async () => {
        factorWorld({ factor: { enabled: true } });
        const { res, db } = await promo({ ...request, cookie: await proofCookie() });
        assert.ok(res.statusCode === 200 || res.statusCode === 201, JSON.stringify(res.body));
        assert.equal(db.calls.writes.length, 1);
        assert.equal(db.calls.writes[0].table, 'promo_codes');
    });
}

test('restricted: a proof signed for another account, or a made-up cookie, does not unlock a promo write', async () => {
    factorWorld({ factor: { enabled: true } });
    for (const cookie of [await proofCookie(SOMEONE_ELSE), `mfa_session=${OPERATOR}.${Date.now()}.${'ab'.repeat(32)}`]) {
        const { res, db } = await promo({ ...PROMO_WRITES[0][1], cookie });
        assert.equal(res.statusCode, 403);
        assert.equal(db.calls.writes.length, 0);
    }
});

test('restricted: a factor record that cannot be read refuses the promo write (503), never allows it', async () => {
    factorWorld({ unreadable: true });
    const { res, db } = await promo(PROMO_WRITES[0][1]);
    assert.equal(res.statusCode, 503);
    assert.equal(db.calls.writes.length, 0);
});

test('legitimate: an operator with no enrolled factor still writes, marked not-enrolled, unless the strict switch is on', async () => {
    factorWorld({ factor: null });
    const allowed = await promo(PROMO_WRITES[0][1]);
    assert.equal(allowed.res.statusCode, 201, JSON.stringify(allowed.res.body));
    assert.equal(allowed.res.headers['X-Second-Factor'], 'not-enrolled');
    factorWorld({ factor: null, strict: true });
    const refused = await promo(PROMO_WRITES[0][1]);
    assert.equal(refused.res.statusCode, 403);
    assert.equal(refused.res.body.requiresEnrollment, true);
    assert.equal(refused.db.calls.writes.length, 0);
    // A platform god/admin with no factor is refused even with the switch off.
    factorWorld({ factor: null, profile: { role: 'god', is_admin: false } });
    const admin = await promo(PROMO_WRITES[0][1]);
    assert.equal(admin.res.statusCode, 403);
    assert.equal(admin.res.body.requiresEnrollment, true);
    assert.equal(admin.db.calls.writes.length, 0);
});

test('legitimate: listing promo codes needs no second factor', async () => {
    factorWorld({ factor: { enabled: true } });
    const { res } = await promo({ method: 'GET' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.codes.length, 1);
});

for (const action of ['refund', 'mark_shipped']) {
    test(`restricted: fulfillment ${action} by an enrolled operator with a bearer token alone never reaches the database function`, async () => {
        factorWorld({ factor: { enabled: true } });
        const { res, db } = await fulfillment({ action });
        assert.equal(res.statusCode, 403, JSON.stringify(res.body));
        assert.equal(res.body.requiresMfa, true);
        assert.equal(db.calls.rpc.length, 0);
    });

    test(`legitimate: fulfillment ${action} with a signed proof runs`, async () => {
        factorWorld({ factor: { enabled: true } });
        const { res, db } = await fulfillment({ action, cookie: await proofCookie() });
        assert.equal(res.statusCode, 200, JSON.stringify(res.body));
        assert.equal(db.calls.rpc.length, 1);
        assert.equal(db.calls.rpc[0].args.p_actor_id, OPERATOR);
    });
}

test('restricted: an unreadable factor record refuses the refund (503)', async () => {
    factorWorld({ unreadable: true });
    const { res, db } = await fulfillment({ action: 'refund' });
    assert.equal(res.statusCode, 503);
    assert.equal(db.calls.rpc.length, 0);
});

test('legitimate: an operator with no enrolled factor still refunds (marked), and the queue read needs no proof', async () => {
    factorWorld({ factor: null });
    const refund = await fulfillment({ action: 'refund' });
    assert.equal(refund.res.statusCode, 200);
    assert.equal(refund.res.headers['X-Second-Factor'], 'not-enrolled');
    factorWorld({ factor: { enabled: true } });
    const queue = await fulfillment({ method: 'GET' });
    assert.notEqual(queue.res.statusCode, 403);
    assert.notEqual(queue.res.statusCode, 503);
});

// The first Printful order (2026-10-12) stayed 'processing' for eleven weeks and no
// staff screen listed it: the queue asked only for hand-fulfilled or flagged orders.
test('the staff order queue lists an automatic order the provider never reported shipped', async () => {
    const context = createRouteContext({ process: { env: ENV }, Date, JSON, Object, Number, String, Set });
    const route = await loadModule('pages/api/store/fulfillment-operations.js', {
        'node:crypto': { createHash: nodeCrypto.createHash },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
        apiErrorHandler: { reportApiError() {} },
        serverAuth: { getServerUserWithFallback: async () => ({ user: { id: OPERATOR }, error: null }) },
        privateCommerceResponse: { setPrivateCommerceResponse() {} },
        operatorRoute: await operatorRule(context),
        supabaseServerClient: {
            createClient: () => ({
                from: (table) => {
                    const chain = {
                        or(filter) { filters.push(filter); return chain; },
                        maybeSingle: async () => ({ data: { id: OPERATOR, is_admin: true }, error: null }),
                        limit: async () => ({ data: [], error: null }),
                    };
                    for (const step of ['select', 'eq', 'in', 'order']) chain[step] = () => chain;
                    assert.ok(['profiles', 'merchandise_orders'].includes(table));
                    return chain;
                },
            }),
        },
    }, context);
    const filters = [];
    const res = response();
    await route.namespace.default({ method: 'GET', query: {}, headers: { authorization: 'Bearer operator-token' } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(filters.length, 1);
    const [, before] = /and\(metadata->>fulfillment_mode\.eq\.automatic,status\.in\.\(paid,processing\),created_at\.lt\.([^)]+)\)$/.exec(filters[0]);
    const days = (Date.now() - Date.parse(before)) / 86_400_000;
    assert.ok(days >= 14 && days < 14.01, `overdue after 14 days, got ${days}`);
    assert.match(filters[0], /^metadata->>fulfillment_mode\.eq\.manual,metadata->>needs_review\.eq\.true,/);
});
