/**
 * LAW: a guess at a secret is counted where a new server cannot forget it
 * (2026-12-20).
 *
 * What was wrong. Seven routes let a caller repeat GUESSES with only the
 * in-memory limiter in front of them. That limiter's counters live inside one
 * server instance and name a signed-in caller by the unverified tail of the
 * Bearer token plus the network address: a new instance, or a new token, starts
 * the guesser at zero.
 *
 *   POST /api/auth/lead-phone-match      signed out: any phone number answers
 *                                        with a lead's name and email
 *   POST /api/auth/mfa/challenge         backup-code guesses, password-level session
 *   POST /api/auth/mfa/disable           the same
 *   POST /api/auth/mfa/authenticator     the same (action 'remove')
 *   POST /api/promo/validate-promo-code  signed out: says whether a code exists
 *   POST /api/promo/redeem               signed in: the same, and pays
 *   POST /api/promo/redeem-promo-code    the same
 *
 * The law, proved for each by running the REAL route file with the REAL
 * src/lib/apiRateLimit.js against a stand-in check_rate_limit_strict:
 *   1. guesses beyond the cap are refused with 429 even though every request
 *      is served by a NEW instance (fresh in-memory counters) and carries a
 *      DIFFERENT token (and, for the per-account routes, a different address);
 *   2. once refused, the lookup / consume call is NOT reached;
 *   3. a legitimate use inside the cap answers exactly as before;
 *   4. a counter that cannot be read refuses (503) and nothing is looked up.
 *
 * Run: node --experimental-vm-modules --test __tests__/sensitive-guessing-is-durably-counted.law.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRouteContext, loadModule, loadSmsStack, response, fakeSupabase, strictLimiter } from './helpers/api-route-vm.mjs';
import * as leadPhoneMatch from '../src/lib/meta/leadPhoneMatch.mjs';
import * as promoGuessLimits from '../src/lib/promo/promoGuessLimits.mjs';

const ENV = {
    SUPABASE_SERVICE_ROLE_KEY: 'unit-test',
    NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid',
    CRON_SECRET: 'unit-test-cron-secret-0123456789',
};
// The generic in-memory caps (src/lib/apiRateLimit.js LIMITS on main).
const LIMITS = { auth: { max: 10, windowMs: 60_000 }, write: { max: 30, windowMs: 60_000 } };
const USER = '33333333-3333-4333-8333-333333333333';
const EMAIL = 'holder@example.invalid';
const PHONE = '+13125550002';
const ATTACKER = '203.0.113.9';

const sha = (c) => nodeCrypto.createHash('sha256').update(c).digest('hex');
const brokenCounter = async () => ({ data: null, error: { message: 'counter down' } });
const rpcCount = (db, name) => db.calls.rpc.filter((c) => c.name === name).length;
const counterKeys = (db) => db.calls.rpc.filter((c) => c.name === 'check_rate_limit_strict').map((c) => c.args.p_key);

let tokenSeq = 0;
/** A different session token on every request, long enough to get its own in-memory bucket. */
const freshToken = () => `Bearer ${nodeCrypto.randomBytes(24).toString('hex')}${++tokenSeq}`;
/** A different address on every call. */
const freshAddress = () => `198.51.100.${(tokenSeq % 250) + 1}`;

/** A NEW server instance: a new context and a new copy of the real limiter, so every in-memory counter is zero. */
async function newInstance(env = ENV) {
    const context = createRouteContext({
        process: { env, getBuiltinModule: (name) => (name === 'node:crypto' ? nodeCrypto : null) },
        Date, JSON, Object, Number, String, Array, Set, Map, Math, parseInt, parseFloat, Promise, Boolean, RegExp, Error, RangeError,
    });
    const apiRateLimit = await loadModule('src/lib/apiRateLimit.js', { apiRateLimit: { LIMITS } }, context);
    return { context, apiRateLimit };
}

/** Wraps a fake database so reads of `table` are counted. */
function countingReads(db) {
    const reads = [];
    return Object.assign(Object.create(db), { reads, from(table) { reads.push(table); return db.from(table); } });
}

// ══ 1. POST /api/auth/lead-phone-match ══════════════════════════════════════

const LEAD_PHONE = '3125550199';
function leadWorld(limiter = strictLimiter()) {
    return countingReads(fakeSupabase({
        rpc: { check_rate_limit_strict: limiter },
        tables: {
            meta_lead_ads_intake: [{
                leadgen_id: 'lead-1', first_name: 'Mike', encrypted_prefill: 'sealed', offer_type: null, ad_name: null,
                ad_id: null, form_id: null, phone_sha256: leadPhoneMatch.hashPhoneForLeadMatch(LEAD_PHONE),
                created_at: new Date(Date.now() - 3_600_000).toISOString(),
            }],
        },
    }));
}

async function leadRoute(db, { env = ENV, instance } = {}) {
    const inst = instance || await newInstance(env);
    const cookies = [];
    const route = await loadModule('pages/api/auth/lead-phone-match.js', {
        apiRateLimit: inst.apiRateLimit,
        clubInvite: { isInviteCode: () => false, normalizeInviteCode: () => '' },
        capiServer: { getMetaServiceSupabase: () => db },
        leadPhoneMatch: { ...leadPhoneMatch },
        signupPrefill: { writePrefillCookie: (_res, _q, _o, payload) => { cookies.push(payload); } },
        signupPrefillToken: { openPrefillToken: () => ({ firstName: 'Mike', lastName: 'Rivers', email: 'mike@example.com', phone: LEAD_PHONE }) },
        signupReferralBinding: { upgradeSignupReferralOffer() {} },
    }, inst.context);
    const post = async (phone, { ip = ATTACKER, token = true } = {}) => {
        const res = response();
        const headers = { 'x-real-ip': ip };
        if (token) headers.authorization = freshToken();
        await route.namespace.default({ method: 'POST', headers, url: '/api/auth/lead-phone-match', body: { phone }, query: {} }, res);
        return res;
    };
    return { post, cookies };
}

test('lead-phone-match: one address gets the hourly allowance and no more, across new instances and new tokens; a refused guess looks nothing up', async () => {
    const cap = leadPhoneMatch.LEAD_PHONE_LOOKUPS_PER_WINDOW;
    assert.ok(cap >= 3 && cap <= 30, `small enough to stop harvesting, large enough for a shared address, got ${cap}`);
    assert.equal(leadPhoneMatch.LEAD_PHONE_LOOKUP_WINDOW_SECONDS, 3600);
    const db = leadWorld();
    const answers = [];
    let cookiesWritten = 0;
    for (let i = 0; i < cap + 5; i++) {
        const r = await leadRoute(db); // a new instance per request
        // The last guesses are the RIGHT number: over the cap even that answers nothing.
        answers.push(await r.post(i >= cap ? LEAD_PHONE : `312555${String(1000 + i)}`));
        cookiesWritten += r.cookies.length;
    }
    assert.deepEqual(answers.slice(0, cap).map((r) => r.statusCode), Array(cap).fill(200));
    assert.deepEqual(answers.slice(cap).map((r) => r.statusCode), Array(5).fill(429));
    assert.equal(db.reads.filter((t) => t === 'meta_lead_ads_intake').length, cap, 'the lookup is not reached once refused');
    assert.equal(cookiesWritten, 0, 'no prefill cookie for a refused guess');
    for (const r of answers.slice(cap)) {
        assert.equal(JSON.stringify(r.body).includes('mike@example.com'), false);
        assert.equal(r.body.error, 'Too many requests');
    }
});

test('lead-phone-match: a real lead inside the allowance gets the same answer as before, and another address is counted on its own', async () => {
    const db = leadWorld();
    const first = await leadRoute(db);
    const res = await first.post(`(312) 555-0199`, { token: false });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { matched: true, firstName: 'Mike', lastName: 'Rivers', email: 'mike@example.com', phone: LEAD_PHONE });
    assert.equal(first.cookies.length, 1, 'the prefill cookie is still written');
    const miss = await (await leadRoute(db)).post('3125550000', { token: false });
    assert.deepEqual([miss.statusCode, miss.body], [200, { matched: false }]);
    for (let i = 0; i < 10; i++) await (await leadRoute(db)).post('3125550000');
    const other = await (await leadRoute(db)).post(LEAD_PHONE, { ip: '198.51.100.77' });
    assert.equal(other.statusCode, 200);
    assert.equal(other.body.matched, true);
});

test('lead-phone-match: the counter is named by an HMAC of the address, never the address, and a mistyped number spends nothing', async () => {
    const db = leadWorld();
    const r = await leadRoute(db);
    const bad = await r.post('12');
    assert.equal(bad.statusCode, 400);
    assert.equal(rpcCount(db, 'check_rate_limit_strict'), 0);
    await r.post(LEAD_PHONE);
    const [key] = counterKeys(db);
    assert.match(key, /^lead-phone-match:a:[0-9a-f]{32}$/);
    assert.equal(key.includes(ATTACKER), false);
});

test('lead-phone-match: a counter that cannot be read, or no secret to name the address with, refuses and looks nothing up', async () => {
    const down = leadWorld(brokenCounter);
    const res = await (await leadRoute(down)).post(LEAD_PHONE);
    assert.equal(res.statusCode, 503);
    assert.equal(down.reads.length, 0);

    const noSecret = leadWorld();
    const res2 = await (await leadRoute(noSecret, { env: { ...ENV, CRON_SECRET: '' } })).post(LEAD_PHONE);
    assert.equal(res2.statusCode, 503);
    assert.equal(noSecret.reads.length, 0);
    assert.equal(rpcCount(noSecret, 'check_rate_limit_strict'), 0);
});

test('lead-phone-match: the in-memory limiter still answers first, so a flood inside one instance stops reaching the database', async () => {
    const db = leadWorld();
    const r = await leadRoute(db); // ONE instance, one address, no token
    const statuses = [];
    for (let i = 0; i < LIMITS.write.max + 5; i++) statuses.push((await r.post(LEAD_PHONE, { token: false })).statusCode);
    assert.equal(statuses.filter((s) => s === 429).length, statuses.length - leadPhoneMatch.LEAD_PHONE_LOOKUPS_PER_WINDOW);
    assert.equal(rpcCount(db, 'check_rate_limit_strict'), LIMITS.write.max, 'the last five never reached the durable counter');
});

// ══ 2. Backup-code guesses on the three second-factor routes ════════════════

const GOOD = 'A1B2C3D4';
function mfaWorld({ secret = `sms:${PHONE}`, apps = [], limiter = strictLimiter(), codes = [GOOD] } = {}) {
    const left = new Set(codes.map((c) => sha(c)));
    return fakeSupabase({
        rpc: {
            check_rate_limit_strict: limiter,
            fn_consume_mfa_backup_code: async ({ p_user_id, p_hashed_code }) => {
                const ok = p_user_id === USER && left.delete(p_hashed_code);
                return { data: [{ consumed: ok, remaining_count: left.size }], error: null };
            },
        },
        authUsers: { [USER]: { id: USER, email: EMAIL, user_metadata: {} } },
        authFactors: { [USER]: apps },
        tables: {
            sms_otp_codes: [],
            profiles: [{ id: USER, phone: PHONE, phone_verified: true }],
            user_mfa_factors: [{
                id: 'factor-1', user_id: USER, enabled: true, secret, proof_epoch: 1,
                backup_codes: codes.map((c) => sha(c)), updated_at: new Date(Date.now() - 3_600_000).toISOString(),
            }],
        },
    });
}
const APP = [{ id: '44444444-4444-4444-8444-444444444444', factor_type: 'totp', status: 'verified' }];

const MFA_ROUTES = {
    challenge: { path: 'pages/api/auth/mfa/challenge.js', body: (code) => ({ code, isBackupCode: true }), world: () => ({}) },
    disable: { path: 'pages/api/auth/mfa/disable.js', body: (code) => ({ code }), world: () => ({}) },
    authenticator: { path: 'pages/api/auth/mfa/authenticator.js', body: (code) => ({ action: 'remove', backupCode: code }), world: () => ({ secret: 'totp', apps: [...APP] }) },
};

/** One request to an MFA route on a NEW instance, with a new token and a new address. */
async function mfaCall(name, db, code) {
    const stack = await loadSmsStack({ env: ENV });
    const apiRateLimit = await loadModule('src/lib/apiRateLimit.js', { apiRateLimit: { LIMITS } }, stack.context);
    const route = await loadModule(MFA_ROUTES[name].path, {
        ...stack.shared,
        supabaseServerClient: { createClient: () => db },
        serverAuth: {
            getServerUserWithFallback: async () => ({ user: { id: USER, email: EMAIL }, error: null }),
            verifySupabaseJwt: async () => null, // a password-level session: no authenticator proof
        },
        apiRateLimit,
        apiErrorHandler: { reportApiError() {} },
        mfaSmsCode: stack.mfaSmsCode,
        mfaGate: stack.mfaGate,
    }, stack.context);
    const res = response();
    await route.namespace.default({
        method: 'POST',
        headers: { authorization: freshToken(), 'x-real-ip': freshAddress() },
        url: `/api/auth/mfa/${name}`,
        body: MFA_ROUTES[name].body(code),
        socket: {},
    }, res);
    return res;
}
const wrongCode = (i) => (0x10000000 + i).toString(16).toUpperCase();

for (const name of Object.keys(MFA_ROUTES)) {
    test(`mfa/${name}: backup-code guesses stop at the per-account allowance across new instances, tokens and addresses, and the consume call is not reached after that`, async () => {
        const db = mfaWorld(MFA_ROUTES[name].world());
        const statuses = [];
        for (let i = 0; i < 14; i++) statuses.push((await mfaCall(name, db, wrongCode(i))).statusCode);
        assert.deepEqual(statuses.slice(0, 10), Array(10).fill(400), 'a wrong code answers as before inside the allowance');
        assert.deepEqual(statuses.slice(10), Array(4).fill(429));
        assert.equal(rpcCount(db, 'fn_consume_mfa_backup_code'), 10);
        // Even the RIGHT code is refused once the account is over, and stays unspent.
        const late = await mfaCall(name, db, GOOD);
        assert.equal(late.statusCode, 429);
        assert.equal(late.body.tooManyAttempts, true);
        assert.equal(late.headers['Retry-After'], '900');
        assert.equal(rpcCount(db, 'fn_consume_mfa_backup_code'), 10);
        assert.equal(db.tables.user_mfa_factors[0].enabled, true, 'the factor is still on');
        assert.deepEqual([...new Set(counterKeys(db))], [`backup-code-check:mfa:${USER}`], 'one counter, named by the verified account');
    });

    test(`mfa/${name}: a correct backup code inside the allowance still works`, async () => {
        const db = mfaWorld(MFA_ROUTES[name].world());
        assert.equal((await mfaCall(name, db, wrongCode(1))).statusCode, 400);
        const res = await mfaCall(name, db, GOOD.toLowerCase());
        assert.equal(res.statusCode, 200, JSON.stringify(res.body));
        assert.equal(res.body.success, true);
        assert.equal(rpcCount(db, 'fn_consume_mfa_backup_code'), 2);
        // Spent: the same code does not work twice.
        if (name === 'challenge') assert.equal((await mfaCall(name, db, GOOD)).statusCode, 400);
    });

    test(`mfa/${name}: a counter that cannot be read refuses the attempt and consumes nothing`, async () => {
        const db = mfaWorld({ ...MFA_ROUTES[name].world(), limiter: brokenCounter });
        const res = await mfaCall(name, db, GOOD);
        assert.equal(res.statusCode, 503);
        assert.equal(rpcCount(db, 'fn_consume_mfa_backup_code'), 0);
        assert.equal(db.tables.user_mfa_factors[0].enabled, true);
    });
}

test('mfa: the three routes spend ONE allowance, so a guesser cannot get ten from each', async () => {
    const db = mfaWorld({ secret: 'totp', apps: [...APP] });
    let i = 0;
    for (const name of ['challenge', 'authenticator', 'challenge', 'authenticator', 'challenge', 'authenticator', 'challenge', 'authenticator', 'challenge', 'authenticator']) {
        assert.equal((await mfaCall(name, db, wrongCode(i++))).statusCode, 400, name);
    }
    assert.equal((await mfaCall('challenge', db, wrongCode(i++))).statusCode, 429);
    assert.equal((await mfaCall('authenticator', db, GOOD)).statusCode, 429);
    assert.equal(rpcCount(db, 'fn_consume_mfa_backup_code'), 10);
});

test('mfa: fn_consume_mfa_backup_code has exactly one caller in the app, the counted one', () => {
    const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
    for (const r of Object.values(MFA_ROUTES)) {
        const src = read(r.path);
        assert.equal(/\.rpc\(\s*['"]fn_consume_mfa_backup_code/.test(src), false, `${r.path} must go through consumeBackupCode`);
        assert.match(src, /consumeBackupCode\(/);
    }
    const lib = read('src/lib/mfaSmsCode.js');
    assert.equal((lib.match(/\.rpc\(\s*['"]fn_consume_mfa_backup_code/g) || []).length, 1);
    const fn = lib.slice(lib.indexOf('export async function consumeBackupCode'));
    assert.ok(fn.indexOf('durableAllow(') > 0 && fn.indexOf('durableAllow(') < fn.indexOf("rpc('fn_consume_mfa_backup_code'"), 'counted before the consume call');
});

// ══ 3. Promo codes ══════════════════════════════════════════════════════════

function promoWorld(limiter = strictLimiter()) {
    return countingReads(fakeSupabase({
        rpc: { check_rate_limit_strict: limiter, add_diamonds_to_balance: async () => ({ data: null, error: null }) },
        tables: {
            promo_codes: [{
                id: 'promo-1', code: 'WELCOME', description: 'Welcome Bonus', reward_type: 'diamonds', reward_value: 100,
                max_uses: null, times_used: 0, is_active: true, expires_at: null,
            }],
            promo_code_redemptions: [],
            profiles: [{ id: USER, phone_verified: true }],
        },
    }));
}

function promoRedemptionDouble(db, claims) {
    return {
        claimPromoCode: async (_db, code, userId) => {
            claims.push({ code, userId });
            const row = db.tables.promo_codes.find((p) => p.code === code);
            if (!row) return { ok: false, reason: 'not_found' };
            return { ok: true, promoCodeId: row.id, code: row.code, description: row.description, rewardType: row.reward_type, rewardValue: row.reward_value, redemptionId: 'red-1' };
        },
        releasePromoCode: async () => ({ ok: true }),
        recordRewardApplied: async () => ({ ok: true }),
        promoRewardGrantsVip: () => false,
        VIP_IS_ONLY_BOUGHT_MESSAGE: 'VIP Is Only Ever Bought',
    };
}

/** One request to a promo route on a NEW instance with a new token. */
async function promoCall(file, db, code, { ip, env = ENV, claims = [], signedIn = true } = {}) {
    const inst = await newInstance(env);
    const route = await loadModule(`pages/api/promo/${file}.js`, {
        supabaseServerClient: { createClient: () => db },
        serverAuth: { getServerUserWithFallback: async () => ({ user: { id: USER }, error: null }) },
        apiRateLimit: inst.apiRateLimit,
        apiErrorHandler: { reportApiError() {} },
        promoGuessLimits: { ...promoGuessLimits },
        promoRedemption: promoRedemptionDouble(db, claims),
    }, inst.context);
    const res = response();
    const headers = { 'x-real-ip': ip || freshAddress() };
    if (signedIn) headers.authorization = freshToken();
    await route.namespace.default({ method: 'POST', headers, url: `/api/promo/${file}`, body: { code }, query: {} }, res);
    return res;
}
const guess = (i) => `GUESS${i}`;

test('promo/validate-promo-code: one address gets the allowance and no more, across new instances and tokens; a refused check reads nothing', async () => {
    const cap = promoGuessLimits.PROMO_CHECKS_PER_WINDOW;
    const db = promoWorld();
    const statuses = [];
    for (let i = 0; i < cap + 4; i++) statuses.push((await promoCall('validate-promo-code', db, i >= cap ? 'WELCOME' : guess(i), { ip: ATTACKER })).statusCode);
    assert.deepEqual(statuses.slice(0, cap), Array(cap).fill(404), 'a wrong code answers as before inside the allowance');
    assert.deepEqual(statuses.slice(cap), Array(4).fill(429), 'even the real code answers nothing once over');
    assert.equal(db.reads.filter((t) => t === 'promo_codes').length, cap);
    const [key] = counterKeys(db);
    assert.match(key, /^promo-check:a:[0-9a-f]{32}$/);
    assert.equal(key.includes(ATTACKER), false);
});

test('promo/validate-promo-code: a real code inside the allowance answers as before, signed out, and another address is counted on its own', async () => {
    const db = promoWorld();
    const res = await promoCall('validate-promo-code', db, 'welcome', { ip: ATTACKER, signedIn: false });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { valid: true, code: 'WELCOME', description: 'Welcome Bonus', type: 'diamonds', value: 100 });
    for (let i = 0; i < promoGuessLimits.PROMO_CHECKS_PER_WINDOW + 2; i++) await promoCall('validate-promo-code', db, guess(i), { ip: ATTACKER });
    assert.equal((await promoCall('validate-promo-code', db, 'WELCOME', { ip: '198.51.100.201', signedIn: false })).statusCode, 200);
});

test('promo/validate-promo-code: a counter that cannot be read, or no secret to name the address with, refuses and reads nothing', async () => {
    const down = promoWorld(brokenCounter);
    assert.equal((await promoCall('validate-promo-code', down, 'WELCOME', { ip: ATTACKER })).statusCode, 503);
    assert.equal(down.reads.length, 0);
    const noSecret = promoWorld();
    assert.equal((await promoCall('validate-promo-code', noSecret, 'WELCOME', { ip: ATTACKER, env: { ...ENV, CRON_SECRET: '' } })).statusCode, 503);
    assert.equal(noSecret.reads.length, 0);
});

for (const file of ['redeem', 'redeem-promo-code']) {
    const reached = (db, claims) => (file === 'redeem' ? claims.length : db.reads.filter((t) => t === 'promo_codes').length);

    test(`promo/${file}: one account gets the allowance and no more, across new instances, tokens and addresses; a refused attempt looks nothing up and pays nothing`, async () => {
        const cap = promoGuessLimits.PROMO_REDEEMS_PER_WINDOW;
        const db = promoWorld();
        const claims = [];
        const statuses = [];
        for (let i = 0; i < cap + 4; i++) statuses.push((await promoCall(file, db, i >= cap ? 'WELCOME' : guess(i), { claims })).statusCode);
        assert.deepEqual(statuses.slice(0, cap), Array(cap).fill(404));
        assert.deepEqual(statuses.slice(cap), Array(4).fill(429));
        assert.equal(reached(db, claims), cap);
        assert.equal(rpcCount(db, 'add_diamonds_to_balance'), 0);
        assert.deepEqual([...new Set(counterKeys(db))], [`promo-redeem:${USER}`], 'named by the verified account');
    });

    test(`promo/${file}: a real code inside the allowance is redeemed with the same answer as before`, async () => {
        const db = promoWorld();
        const claims = [];
        assert.equal((await promoCall(file, db, guess(1), { claims })).statusCode, 404);
        const res = await promoCall(file, db, 'welcome', { claims });
        assert.equal(res.statusCode, 200, JSON.stringify(res.body));
        assert.equal(res.body.success, true);
        if (file === 'redeem') assert.deepEqual(res.body.reward, { type: 'diamonds', value: 100, code: 'WELCOME', description: 'Welcome Bonus', message: '100 diamonds added to your account!' });
        else assert.deepEqual(res.body, { success: true, message: '100 diamonds added', type: 'diamonds', value: 100 });
        assert.equal(rpcCount(db, 'add_diamonds_to_balance'), 1);
    });

    test(`promo/${file}: a counter that cannot be read refuses and looks nothing up`, async () => {
        const db = promoWorld(brokenCounter);
        const claims = [];
        const res = await promoCall(file, db, 'WELCOME', { claims });
        assert.equal(res.statusCode, 503);
        assert.equal(reached(db, claims), 0);
        assert.equal(rpcCount(db, 'add_diamonds_to_balance'), 0);
    });
}

test('promo: the two redeem routes spend ONE allowance per account', async () => {
    const db = promoWorld();
    const cap = promoGuessLimits.PROMO_REDEEMS_PER_WINDOW;
    for (let i = 0; i < cap; i++) assert.equal((await promoCall(i % 2 ? 'redeem' : 'redeem-promo-code', db, guess(i))).statusCode, 404);
    assert.equal((await promoCall('redeem', db, 'WELCOME')).statusCode, 429);
    assert.equal((await promoCall('redeem-promo-code', db, 'WELCOME')).statusCode, 429);
});

test('promo: the allowances are sized for real use, not for guessing', () => {
    // Signup checks a code once each time it is set; a card room can share one address.
    assert.ok(promoGuessLimits.PROMO_CHECKS_PER_WINDOW >= 30, 'a room of people on one connection is not refused');
    // The shortest admin code is 4 of 36 characters: the hourly allowance must be a vanishing share of that.
    const perHour = promoGuessLimits.PROMO_CHECKS_PER_WINDOW * (3600 / promoGuessLimits.PROMO_CHECK_WINDOW_SECONDS);
    assert.ok(perHour / 36 ** 4 < 0.001);
    assert.ok(promoGuessLimits.PROMO_REDEEMS_PER_WINDOW >= 5 && promoGuessLimits.PROMO_REDEEMS_PER_WINDOW <= 20);
});
