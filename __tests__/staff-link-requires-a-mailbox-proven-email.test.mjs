/**
 * Review finding F2.1 (2026-12-08). An email address on an account is not
 * proof of the mailbox: /api/reddit/start-signup creates "confirmed" accounts
 * without sending mail. These cases execute the real handlers against a fake
 * service client.
 * Run: node --experimental-vm-modules --test __tests__/staff-link-requires-a-mailbox-proven-email.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, loadModule, response, fakeSupabase, strictLimiter } from './helpers/api-route-vm.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const EMAIL = 'dealer@room.example';

function world({ emailVerified, role = 'dealer', failures = {} } = {}) {
    return fakeSupabase({
        failures,
        rpc: { check_rate_limit_strict: strictLimiter() },
        // What the Reddit start route produces: Auth says confirmed, nobody got mail.
        authUsers: { [USER]: { id: USER, email: EMAIL, email_confirmed_at: '2026-12-01T00:00:00Z', app_metadata: { email_ownership: 'unproven' } } },
        tables: {
            profiles: [{ id: USER, email_verified: emailVerified }],
            commander_staff: [
                { id: 'staff-1', display_name: 'Pat', role, venue_id: 7, email: EMAIL, linked_user_id: null, is_active: true },
            ],
            poker_venues: [{ id: 7, name: 'River Room' }],
        },
    });
}

async function call(db, { method = 'POST', body = { staff_id: 'staff-1' } } = {}) {
    const context = createRouteContext({ process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test' } } });
    const route = await loadModule('pages/api/employee/link-by-email.js', {
        serverAuth: { getServerUserWithFallback: async () => ({ user: { id: USER, email: EMAIL }, error: null }) },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: {
            applyRateLimit: () => true, LIMITS: {},
            applyDurableRateLimit: async (client, res, { key, max, windowSeconds }) => {
                const { data } = await client.rpc('check_rate_limit_strict', { p_key: key, p_limit: max, p_window_seconds: windowSeconds });
                if (data !== true) { res.status(429).json({ success: false }); return false; }
                return true;
            },
        },
        apiErrorHandler: { reportApiError() {} },
    }, context);
    const res = response();
    await route.namespace.default({ method, headers: { authorization: 'Bearer local-test-token-0000000000' }, body }, res);
    return res;
}

const staffRow = db => db.tables.commander_staff[0];

test('legitimate: a mailbox-proven address links a dealer position', async () => {
    const db = world({ emailVerified: true });
    const res = await call(db);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(staffRow(db).linked_user_id, USER);
});

test('restricted: an address nobody proved cannot link a staff position', async () => {
    const db = world({ emailVerified: false });
    const res = await call(db);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'email_not_verified');
    assert.equal(staffRow(db).linked_user_id, null);
});

for (const role of ['owner', 'manager', 'a_role_added_later']) {
    test(`restricted: the ${role} position is never linked by email, even a proven one`, async () => {
        const db = world({ emailVerified: true, role });
        const res = await call(db);
        assert.equal(res.statusCode, 403);
        assert.equal(res.body.code, 'claim_code_required');
        assert.equal(staffRow(db).linked_user_id, null);
    });
}

test('restricted: the match listing tells an unproven address nothing', async () => {
    const res = await call(world({ emailVerified: false }), { method: 'GET', body: undefined });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data.matches, []);
});

test('legitimate: the match listing offers a proven address its dealer position and hides a manager one', async () => {
    const dealer = await call(world({ emailVerified: true }), { method: 'GET', body: undefined });
    assert.deepEqual(dealer.body.data.matches.map(m => m.staff_id), ['staff-1']);
    const manager = await call(world({ emailVerified: true, role: 'manager' }), { method: 'GET', body: undefined });
    assert.deepEqual(manager.body.data.matches, []);
});

test('fail closed: an unreadable profile or auth record is a refusal, not a link', async () => {
    for (const failures of [{ profiles: 'timeout' }, { 'auth.admin': 'timeout' }]) {
        const db = world({ emailVerified: true, failures });
        const res = await call(db);
        assert.equal(res.statusCode, 503);
        assert.equal(staffRow(db).linked_user_id, null);
    }
});

test('the Reddit start route stamps the account as email-unproven in app metadata', async () => {
    let payload = null;
    const db = { auth: { admin: { createUser: async p => { payload = p; return { data: {}, error: { message: 'stop here' } }; } } } };
    const context = createRouteContext({ process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test' } } });
    const route = await loadModule('pages/api/reddit/start-signup.js', {
        'supabase-js': { createClient: () => ({}) },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: {} },
        apiErrorHandler: { reportApiError() {} },
        antiAbuse: { default: { extractClientIP: () => '0.0.0.0' } },
        passwordStrength: { validatePasswordLocal: () => ({ ok: true }) },
        signupAlias: { signupAliasAvailable: async () => true },
        signupOutcome: { isAbortedAuthRequest: () => false },
        supabaseKeys: { resolveAnonKey: () => ({ key: 'fixture-public-key' }), SUPABASE_URL_FALLBACK: 'https://upstream.invalid' },
        account: await import('../src/lib/redditStart/account.mjs'),
        redditWelcome: { redditWelcomeMetadata: () => ({}) },
        welcomeBonus: { grantRedditStartWelcomeBonus: async () => ({}), isRedditStartBonusEligible: () => false },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'POST', headers: {}, body: { alias: 'RiverAlias', email: 'new@example.invalid', password: 'MyRiver234Sigma!7' } }, res);
    assert.equal(payload.email, 'new@example.invalid');
    assert.equal(payload.app_metadata.email_ownership, 'unproven');
    assert.equal(payload.app_metadata.signup_route, 'reddit_start');
});

test('the unverified flag is generic: a caller with an invited address and one with none get byte-identical bodies', async () => {
    const invited = world({ emailVerified: false });
    const nobody = world({ emailVerified: false });
    nobody.tables.commander_staff = [];
    const a = await call(invited, { method: 'GET', body: undefined });
    const b = await call(nobody, { method: 'GET', body: undefined });
    assert.equal(a.body.data.email_verification_required, true);
    assert.equal(JSON.stringify(a.body), JSON.stringify(b.body));
    assert.equal(a.statusCode, b.statusCode);
    // A proven address is not asked to verify, with or without a match.
    const proven = await call(world({ emailVerified: true }), { method: 'GET', body: undefined });
    assert.notEqual(proven.body.data.email_verification_required, true);
});

async function openVerifyLink(db, { tokenValid = true } = {}) {
    const context = createRouteContext({ process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test' } } });
    const route = await loadModule('pages/api/email/verify.js', {
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: {} },
        apiErrorHandler: { reportApiError() {} },
        emailVerifyToken: {
            verifyEmailVerifyToken: () => (tokenValid ? { valid: true, userId: USER, emailHash: `fp:${EMAIL}` } : { valid: false }),
            emailFingerprint: email => `fp:${email}`,
        },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'GET', headers: {}, query: { t: 'signed-token' } }, res);
    return res;
}

test('opening the mailed link proves the address: email_verified is set and the unproven marker is cleared', async () => {
    const db = world({ emailVerified: false });
    db.tables.profiles[0].email_verified = false;
    const before = await call(db);
    assert.equal(before.statusCode, 403);
    const res = await openVerifyLink(db);
    assert.equal(res.statusCode, 302);
    assert.equal(db.tables.profiles[0].email_verified, true);
    const marked = db.calls.writes.find(w => w.table === 'auth.users');
    assert.equal(marked.patch.app_metadata.email_ownership, 'proven');
    // And the staff link is now offered and works, as before.
    const after = await call(db);
    assert.equal(after.statusCode, 200);
    assert.equal(staffRow(db).linked_user_id, USER);
});

test('a bad link proves nothing: no flag, no marker change', async () => {
    const db = world({ emailVerified: false });
    const res = await openVerifyLink(db, { tokenValid: false });
    assert.equal(res.statusCode, 302);
    assert.equal(db.tables.profiles[0].email_verified, false);
    assert.equal(db.calls.writes.filter(w => w.table === 'auth.users').length, 0);
});
