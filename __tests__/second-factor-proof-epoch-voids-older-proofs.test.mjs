/**
 * Finding F2.12 (2026-12-08 review, fixed 2026-12-10 by lane WH-RPC): a
 * password change, a re-enrolment or turning the factor off did not void an
 * existing `mfa_session` / `mfa_trusted_device` cookie. The cookies were a
 * local HMAC check with nothing the server could move, so a cookie copied
 * before the change kept satisfying every second-factor gate for 12 hours
 * (session) or 30 days (trusted device).
 *
 * Fix: user_mfa_factors.proof_epoch (Club Arena migration 20261210071256) is
 * signed into every proof at mint, the Node verifiers refuse a proof signed
 * with a lower epoch, and the four events raise it. These cases run the real
 * mint routes (challenge, check-trusted), the real raise routes (disable,
 * verify, password-changed-notice), the real mfaGate and the real admin
 * wrapper against a fake service client. Cookies minted before the change
 * have three parts and count as epoch 0, so the "restricted" cases use them:
 * they pass the gates on the code before the fix.
 *
 * Run: node --experimental-vm-modules --test __tests__/second-factor-proof-epoch-voids-older-proofs.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { loadSmsStack, loadModule, response, fakeSupabase, strictLimiter, createRouteContext } from './helpers/api-route-vm.mjs';
import { ADMIN, BASE_ENV, SIGNING_SECRET, fakeReq, guardDeps, withEnv } from './helpers/admin-second-factor-harness.mjs';
import { verifyAdminSecondFactor } from '../src/lib/adminSecondFactor.js';
import { mintMfaProofToken, verifyMfaProofCookies } from '../src/lib/adminMfaProof.js';

const USER = '22222222-2222-4222-8222-222222222222';
const EMAIL = 'holder@example.invalid';
const PHONE = '+15551230001';

function world({ factor = { enabled: true, secret: `sms:${PHONE}` }, failures = {} } = {}) {
    return fakeSupabase({
        failures,
        rpc: {
            check_rate_limit_strict: strictLimiter(),
            fn_consume_mfa_backup_code: async () => ({ data: [{ consumed: false }], error: null }),
        },
        authUsers: { [USER]: { id: USER, email: EMAIL, user_metadata: {} } },
        tables: {
            sms_otp_codes: [],
            profiles: [{ id: USER, phone: PHONE, phone_verified: true, created_at: '2026-12-01T00:00:00Z' }],
            user_mfa_factors: factor ? [{ id: 'factor-1', user_id: USER, backup_codes: [], ...factor }] : [],
        },
    });
}

async function routes(db) {
    const stack = await loadSmsStack({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } });
    const common = {
        ...stack.shared,
        supabaseServerClient: { createClient: () => db },
        serverAuth: { getServerUserWithFallback: async () => ({ user: { id: USER, email: EMAIL }, error: null }) },
        apiRateLimit: {
            applyRateLimit: () => true,
            LIMITS: {},
            applyDurableRateLimit: async () => true,
        },
        apiErrorHandler: { reportApiError() {} },
        mfaSmsCode: stack.mfaSmsCode,
        mfaGate: stack.mfaGate,
        adminMfaProof: stack.shared.adminMfaProof,
        transactionalEmail: stack.shared.transactionalEmail,
    };
    const loaded = {};
    for (const [name, path] of Object.entries({
        challenge: 'pages/api/auth/mfa/challenge.js',
        checkTrusted: 'pages/api/auth/mfa/check-trusted.js',
        mfaVerify: 'pages/api/auth/mfa/verify.js',
        mfaDisable: 'pages/api/auth/mfa/disable.js',
        passwordChanged: 'pages/api/auth/password-changed-notice.js',
    })) {
        const route = await loadModule(path, common, stack.context);
        loaded[name] = async (body = {}, headers = {}) => {
            const res = response();
            await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer local-test-token-0000000000', ...headers }, body, socket: {} }, res);
            return res;
        };
    }
    const gate = stack.mfaGate.namespace;
    const req = cookie => ({ headers: { cookie } });
    return {
        ...stack, ...loaded,
        enrolled: cookie => gate.requireMfaEnrolled(req(cookie), db, { id: USER }),
        recent: cookie => gate.requireRecentMfa(req(cookie), db, { id: USER }),
        ifEnrolled: cookie => gate.requireMfaIfEnrolled(req(cookie), db, { id: USER }),
        /** A code the account's phone really received. */
        async freshCode() {
            const sent = await stack.sms.sendMfaCode(db, PHONE, { userId: USER });
            return { code: stack.lastCodeTo(PHONE), challengeId: sent.challengeId };
        },
    };
}

const factor = db => db.tables.user_mfa_factors[0];
const cookieValue = (setCookie, name) => [].concat(setCookie || []).find(c => c.startsWith(`${name}=`))?.split(';')[0].slice(name.length + 1);

// ── The three events: each voids a cookie minted before it ─────────────────

test('restricted: turning the factor off voids every proof minted before, on every browser (FAILS before the fix)', async () => {
    const db = world();
    const r = await routes(db);
    // Another browser's 30-day trusted device and 12-hour session, minted earlier.
    const trusted = r.signCookie('mfa_trusted_device', USER);
    const session = r.signCookie('mfa_session', USER);
    assert.equal((await r.enrolled(trusted)).ok, true, 'valid before the change');

    const res = await r.mfaDisable(await r.freshCode());
    assert.equal(res.statusCode, 200);
    assert.equal(factor(db).proof_epoch, 1);
    for (const cookie of [trusted, session, `${trusted}; ${session}`]) {
        assert.equal((await r.enrolled(cookie)).ok, false, cookie);
        assert.equal((await r.recent(cookie)).ok, false, cookie);
    }
});

test('restricted: re-enrolment voids every proof minted before (FAILS before the fix)', async () => {
    const db = world({ factor: { enabled: false, secret: 'sms', proof_epoch: 3 } });
    const r = await routes(db);
    const before = r.signCookie('mfa_trusted_device', USER, Date.now(), 3);
    assert.equal((await r.enrolled(before)).ok, true);
    const res = await r.mfaVerify(await r.freshCode());
    assert.equal(res.statusCode, 200);
    assert.equal(factor(db).enabled, true);
    assert.equal(factor(db).proof_epoch, 4);
    assert.equal((await r.enrolled(before)).ok, false);
    assert.equal((await r.recent(before)).ok, false);
    assert.equal((await r.ifEnrolled(before)).ok, false);
});

test('restricted: a password change voids every proof minted before, at the gates and the admin wrapper (FAILS before the fix)', async () => {
    const db = world();
    const r = await routes(db);
    const trusted = r.signCookie('mfa_trusted_device', USER);
    const res = await r.passwordChanged();
    assert.equal(res.statusCode, 200);
    assert.equal(factor(db).proof_epoch, 1);
    assert.equal((await r.enrolled(trusted)).ok, false);
    assert.equal((await r.recent(trusted)).ok, false);
    assert.equal((await r.ifEnrolled(trusted)).ok, false);

    // The admin wrapper: a pre-epoch (three-part) proof is epoch 0.
    await withEnv(BASE_ENV, async () => {
        const issuedAt = Date.now();
        const legacy = `${ADMIN}.${issuedAt}.${crypto.createHmac('sha256', SIGNING_SECRET).update(`${ADMIN}.${issuedAt}`).digest('hex')}`;
        const req = fakeReq({ method: 'POST', headers: { cookie: `mfa_trusted_device=${legacy}` } });
        const raised = await verifyAdminSecondFactor(req, ADMIN, guardDeps({ factors: { [ADMIN]: { enabled: true, proof_epoch: 1 } } }));
        assert.equal(raised.ok, false);
        assert.equal(raised.status, 403);
        assert.match(raised.body.error, /Reset/);
    });
});

test('restricted: check-trusted never mints a fresh session from a trusted device the epoch has voided (FAILS before the fix)', async () => {
    const db = world({ factor: { enabled: true, secret: `sms:${PHONE}`, proof_epoch: 2 } });
    const r = await routes(db);
    const res = await r.checkTrusted({}, { cookie: r.signCookie('mfa_trusted_device', USER) });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.trusted, false);
    assert.equal(res.headers['Set-Cookie'], undefined, 'no session cookie was minted');
});

// ── Legitimate flows keep working ──────────────────────────────────────────

test('legitimate: a proof minted before the epoch existed keeps working until the first raise', async () => {
    for (const proof_epoch of [null, 0, undefined]) {
        const db = world({ factor: { enabled: true, secret: `sms:${PHONE}`, proof_epoch } });
        const r = await routes(db);
        const legacy = r.signCookie('mfa_trusted_device', USER);
        assert.equal((await r.enrolled(legacy)).ok, true, String(proof_epoch));
        assert.equal((await r.recent(legacy)).ok, true);
        assert.equal((await r.ifEnrolled(legacy)).ok, true);
    }
    await withEnv(BASE_ENV, async () => {
        const issuedAt = Date.now();
        const legacy = `${ADMIN}.${issuedAt}.${crypto.createHmac('sha256', SIGNING_SECRET).update(`${ADMIN}.${issuedAt}`).digest('hex')}`;
        const req = fakeReq({ method: 'POST', headers: { cookie: `mfa_session=${legacy}` } });
        assert.equal((await verifyAdminSecondFactor(req, ADMIN, guardDeps({ factors: { [ADMIN]: { enabled: true, proof_epoch: null } } }))).ok, true);
        assert.equal((await verifyAdminSecondFactor(req, ADMIN, guardDeps())).ok, true, 'a row read before the column existed');
    });
});

test('legitimate: a code confirmed after the raise mints proofs at the new epoch, and they pass every gate', async () => {
    const db = world({ factor: { enabled: true, secret: `sms:${PHONE}`, proof_epoch: 7 } });
    const r = await routes(db);
    const res = await r.challenge(await r.freshCode());
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    const session = cookieValue(res.headers['Set-Cookie'], 'mfa_session');
    const trusted = cookieValue(res.headers['Set-Cookie'], 'mfa_trusted_device');
    assert.equal(session.split('.')[2], '7');
    assert.equal(trusted.split('.')[2], '7');
    assert.equal((await r.enrolled(`mfa_session=${session}`)).ok, true);
    assert.equal((await r.recent(`mfa_trusted_device=${trusted}`)).ok, true);

    // check-trusted renews the session from a current trusted device, at the current epoch.
    const renewed = await r.checkTrusted({}, { cookie: `mfa_trusted_device=${trusted}` });
    assert.equal(renewed.body.trusted, true);
    const fresh = cookieValue(renewed.headers['Set-Cookie'], 'mfa_session');
    assert.equal(fresh.split('.')[2], '7');
    assert.equal((await r.enrolled(`mfa_session=${fresh}`)).ok, true);

    // The admin wrapper accepts the same proof at the same epoch.
    await withEnv({ ...BASE_ENV, MFA_SESSION_SECRET: 'unit-test-mfa-secret' }, async () => {
        const req = fakeReq({ method: 'POST', headers: { cookie: `mfa_session=${session}` } });
        const deps = guardDeps({ factors: { [USER]: { enabled: true, proof_epoch: 7 } } });
        deps.env = { ...process.env };
        assert.equal((await verifyAdminSecondFactor(req, USER, deps)).ok, true);
        const raised = guardDeps({ factors: { [USER]: { enabled: true, proof_epoch: 8 } } });
        raised.env = { ...process.env };
        assert.equal((await verifyAdminSecondFactor(req, USER, raised)).ok, false);
    });
});

// ── Fail closed, and which layer checks ────────────────────────────────────

test('fail closed: an unreadable factor record refuses a valid cookie with 503, never passes', async () => {
    const db = world({ failures: { 'user_mfa_factors:select': 'timeout' } });
    const r = await routes(db);
    const cookie = r.signCookie('mfa_trusted_device', USER);
    for (const gate of [r.enrolled, r.recent, r.ifEnrolled]) {
        const answer = await gate(cookie);
        assert.equal(answer.ok, false);
        assert.equal(answer.status, 503);
    }
    await withEnv(BASE_ENV, async () => {
        const req = fakeReq({ method: 'POST', headers: { cookie: `mfa_session=${await mintMfaProofToken(ADMIN, Date.now(), SIGNING_SECRET)}` } });
        const down = await verifyAdminSecondFactor(req, ADMIN, guardDeps({ factors: { [ADMIN]: new Error('timeout') } }));
        assert.equal(down.status, 503);
    });
});

test('the edge layer checks signature, user and lifetime only; the epoch is the Node layer', async () => {
    const now = Date.now();
    const token = await mintMfaProofToken(ADMIN, now, SIGNING_SECRET, 2);
    const opts = { secret: SIGNING_SECRET, expectedUserId: ADMIN, now };
    // What middleware.ts calls: no minEpoch, so a four-part token verifies.
    assert.equal((await verifyMfaProofCookies({ sessionToken: token }, opts)).ok, true);
    // What adminSecondFactor.js calls after reading the row.
    assert.equal((await verifyMfaProofCookies({ sessionToken: token }, { ...opts, minEpoch: 2 })).ok, true);
    assert.equal((await verifyMfaProofCookies({ sessionToken: token }, { ...opts, minEpoch: 3 })).code, 'superseded');
    // The epoch is signed: moving it breaks the signature.
    const parts = token.split('.');
    const bumped = [parts[0], parts[1], '9', parts[3]].join('.');
    assert.equal((await verifyMfaProofCookies({ sessionToken: bumped }, opts)).code, 'bad_signature');
    // The edge mint and the Node mint sign the same bytes.
    const stack = await loadSmsStack();
    assert.equal(stack.mfaGate.namespace.signMfaProofToken(ADMIN, now, SIGNING_SECRET, 2), token);
});

test('the raise only moves the counter up, and two raises at once both count', async () => {
    const context = createRouteContext();
    const { namespace: epoch } = await loadModule('src/lib/mfaProofEpoch.js', {}, context);
    const db = world({ factor: { enabled: true, secret: 'sms', proof_epoch: null } });
    const [a, b] = await Promise.all([epoch.raiseMfaProofEpoch(db, USER), epoch.raiseMfaProofEpoch(db, USER)]);
    assert.equal(a.ok && b.ok, true);
    assert.equal(factor(db).proof_epoch, 2);
    const none = await epoch.raiseMfaProofEpoch(world({ factor: null }), USER);
    assert.deepEqual([none.ok, none.raised], [true, false]);
    const down = await epoch.raiseMfaProofEpoch(world({ failures: { 'user_mfa_factors:update': 'timeout' } }), USER);
    assert.equal(down.ok, false);
});
