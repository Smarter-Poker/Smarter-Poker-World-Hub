/**
 * LAW: a cap that protects money or a stranger's inbox is counted where a new
 * server cannot forget it (2026-12-21).
 *
 * What was wrong. Three routes had only the in-memory limiter in front of
 * something that costs money or mails an address the caller types. That
 * limiter's counters live inside one server instance and name a signed-in
 * caller by the unverified tail of the Bearer token plus the network address:
 * a new instance, or a new token, starts the caller at zero.
 *
 *   POST /api/email/verify-code (resend)   signed in: mails the account's
 *                                          address, which `newEmail` rewrites
 *                                          to anything; each send is a new
 *                                          6-digit code with five fresh guesses
 *   POST /api/news/subscribe               signed out: adds any address to the
 *                                          list and mails it a welcome message
 *   POST /api/social/geocode-locations     signed in: ten lookups a request,
 *                                          each reaching billed Google Geocoding
 *
 * The law, proved for each by running the REAL route file with the REAL
 * src/lib/apiRateLimit.js against a stand-in check_rate_limit_strict:
 *   1. requests beyond the cap are refused with 429 even though every request
 *      is served by a NEW instance (fresh in-memory counters) and carries a
 *      DIFFERENT token (and, for the per-account routes, a different address);
 *   2. once refused, the send / list write / billed lookup is NOT reached;
 *   3. ordinary use inside the cap answers exactly as before;
 *   4. a counter that cannot be read refuses (503) and nothing is reached.
 *
 * Run: node --experimental-vm-modules --test __tests__/money-and-mail-caps-are-counted-across-servers.law.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { createRouteContext, loadModule, response, strictLimiter } from './helpers/api-route-vm.mjs';
import * as emailVerifyCode from '../src/lib/email/emailVerifyCode.mjs';
import * as welcomeAndPreferences from '../src/lib/newsletter/welcomeAndPreferences.mjs';
import * as frontDoorGate from '../src/lib/security/frontDoorGate.mjs';

// The module under test is absent on the tree before the fix; the routes then
// load without it and the behaviour tests below fail on their own assertions.
const caps = await import('../src/lib/security/crossServerCaps.mjs').catch(() => ({
    EMAIL_CODE_SENDS_PER_WINDOW: 10, EMAIL_CODE_SEND_WINDOW_SECONDS: 3600,
    NEWSLETTER_SIGNUPS_PER_WINDOW: 20, NEWSLETTER_SIGNUP_WINDOW_SECONDS: 3600,
    PAGE_GEOCODE_REQUESTS_PER_WINDOW: 20, PAGE_GEOCODE_WINDOW_SECONDS: 3600,
}));

const ENV = {
    SUPABASE_SERVICE_ROLE_KEY: 'unit-test',
    NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid',
    CRON_SECRET: 'unit-test-cron-secret-0123456789',
    NEXT_PUBLIC_GOOGLE_MAPS_KEY: 'unit-test-maps-key',
};
// The generic in-memory caps (src/lib/apiRateLimit.js LIMITS on main).
const LIMITS = { write: { max: 30, windowMs: 60_000 }, read: { max: 120, windowMs: 60_000 } };
const USER = '33333333-3333-4333-8333-333333333333';
const ATTACKER = '203.0.113.9';

const brokenCounter = async () => ({ data: null, error: { message: 'counter down' } });

let seq = 0;
/** A different session token on every request, long enough to get its own in-memory bucket. */
const freshToken = () => `Bearer ${nodeCrypto.randomBytes(24).toString('hex')}${++seq}`;
/** A different address on every call. */
const freshAddress = () => `198.51.100.${(++seq % 250) + 1}`;

/**
 * A recording database double. `answer(table, op, state)` supplies the rows;
 * every chain method PostgREST offers is accepted, and each finished query is
 * recorded in `queries` so a test can prove what was and was not reached.
 */
function recordingDb({ limiter = strictLimiter(), answer = () => [], user = null } = {}) {
    const queries = [];
    const rpcCalls = [];
    const authWrites = [];
    function from(table) {
        const state = { table, op: 'select', filters: [], payload: null };
        const finish = (single) => {
            queries.push({ table, op: state.op, payload: state.payload, filters: state.filters });
            const rows = answer(table, state.op, state) || [];
            return { data: single ? (rows[0] ?? null) : rows, error: null };
        };
        const api = new Proxy({}, {
            get(_t, prop) {
                if (prop === 'then') return (resolve, reject) => Promise.resolve().then(() => finish(false)).then(resolve, reject);
                if (prop === 'maybeSingle') return async () => finish(true);
                if (prop === 'insert' || prop === 'update' || prop === 'upsert' || prop === 'delete') {
                    return (payload) => { state.op = prop; state.payload = payload ?? null; return api; };
                }
                return (...args) => { if (prop !== 'select') state.filters.push([prop, ...args]); return api; };
            },
        });
        return api;
    }
    return {
        queries, rpcCalls, authWrites, limiter,
        from,
        async rpc(name, args) {
            rpcCalls.push({ name, args });
            if (name === 'check_rate_limit_strict') return limiter(args);
            return { data: null, error: { message: `function ${name} not stubbed` } };
        },
        auth: {
            async getUser() { return user ? { data: { user }, error: null } : { data: null, error: { message: 'invalid' } }; },
            admin: {
                async updateUserById(id, patch) { authWrites.push({ id, patch }); return { data: { user: { id } }, error: null }; },
                async getUserById(id) { return { data: { user: user && user.id === id ? user : null }, error: null }; },
            },
        },
    };
}
const counterKeys = (db) => db.rpcCalls.filter((c) => c.name === 'check_rate_limit_strict').map((c) => c.args.p_key);
const touched = (db, table, op) => db.queries.filter((q) => q.table === table && (!op || q.op === op)).length;

/** A NEW server instance: a new context and a new copy of the real limiter, so every in-memory counter is zero. */
async function newInstance({ env = ENV, globals = {} } = {}) {
    const context = createRouteContext({
        process: { env, getBuiltinModule: (name) => (name === 'node:crypto' ? nodeCrypto : null) },
        Date, JSON, Object, Number, String, Array, Set, Map, Math, parseInt, parseFloat, Promise, Boolean, RegExp, Error, RangeError,
        encodeURIComponent,
        ...globals,
    });
    const apiRateLimit = await loadModule('src/lib/apiRateLimit.js', { apiRateLimit: { LIMITS } }, context);
    return { context, apiRateLimit };
}
const capsModule = { ...caps };
const gateModule = { countDurable: frontDoorGate.countDurable };

// ══ 1. POST /api/email/verify-code, action resend ═══════════════════════════

const HOLDER_EMAIL = 'holder@example.org';
function emailWorld(limiter = strictLimiter()) {
    return recordingDb({
        limiter,
        user: { id: USER, email: HOLDER_EMAIL, app_metadata: {} },
        // No offer row: the account for which the 60 second cooldown does not exist.
        answer: (table) => (table === 'profiles' ? [{ id: USER, username: 'holder', phone_verified: true, email_verified: false }] : []),
    });
}

/** One request to the route on a NEW instance, with a new token and a new address. */
async function emailCall(db, body, { sends = [], method = 'POST' } = {}) {
    const inst = await newInstance();
    const route = await loadModule('pages/api/email/verify-code.js', {
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: inst.apiRateLimit,
        apiErrorHandler: { reportApiError() {} },
        antiAbuse: { isDisposableEmail: () => false },
        sendEmailVerification: { sendEmailVerification: async (message) => { sends.push(message); return { ok: true, id: 'mail-1' }; } },
        emailVerifyCode: { ...emailVerifyCode },
        kingsClubAdOfferPayout: {
            resolveUserKingsClubAdOffer: async () => null,
            seedKingsClubAdOffer: async () => ({ seeded: false }),
            attemptKingsClubAdOfferAutoPayout: async () => ({ ok: false }),
            lookupNextKingsClub35Tournament: async () => null,
            sendDuplicateAccountDenialMessengerNotice: async () => ({ sent: false }),
        },
        frontDoorGate: gateModule,
        crossServerCaps: capsModule,
    }, inst.context);
    const res = response();
    await route.namespace.default({
        method,
        headers: { authorization: freshToken(), 'x-real-ip': freshAddress() },
        url: '/api/email/verify-code',
        body,
        query: {},
        socket: {},
    }, res);
    return res;
}

test('email/verify-code: one account gets the hourly sends and no more, across new instances, tokens and addresses; a refused resend mails nobody', async () => {
    const cap = caps.EMAIL_CODE_SENDS_PER_WINDOW;
    assert.ok(cap >= 5 && cap <= 20, `enough for resends and a typo fix, too few to mail strangers in bulk, got ${cap}`);
    assert.equal(caps.EMAIL_CODE_SEND_WINDOW_SECONDS, 3600);
    const db = emailWorld();
    const sends = [];
    const answers = [];
    for (let i = 0; i < cap + 5; i++) answers.push(await emailCall(db, { action: 'resend' }, { sends }));
    assert.deepEqual(answers.slice(0, cap).map((r) => r.statusCode), Array(cap).fill(200));
    assert.deepEqual(answers.slice(cap).map((r) => r.statusCode), Array(5).fill(429));
    assert.equal(sends.length, cap, 'the send is not reached once refused');
    for (const r of answers.slice(cap)) {
        assert.equal(r.body.ok, false);
        assert.equal(r.body.retryAfter, 3600);
        assert.equal(r.headers['Retry-After'], '3600');
        assert.equal(/[—–]/.test(r.body.error), false, 'no dash in player-facing text');
    }
    assert.deepEqual([...new Set(counterKeys(db))], [`email-code-send:${USER}`], 'one counter, named by the verified account');
});

test('email/verify-code: changing the address on every request does not get past the allowance, and a refused request rewrites no address', async () => {
    const cap = caps.EMAIL_CODE_SENDS_PER_WINDOW;
    const db = emailWorld();
    const sends = [];
    const statuses = [];
    for (let i = 0; i < cap + 4; i++) {
        statuses.push((await emailCall(db, { action: 'resend', newEmail: `stranger${i}@example.org` }, { sends })).statusCode);
    }
    assert.deepEqual(statuses.slice(0, cap), Array(cap).fill(200));
    assert.deepEqual(statuses.slice(cap), Array(4).fill(429));
    assert.equal(sends.length, cap);
    assert.deepEqual(sends.map((m) => m.email), Array.from({ length: cap }, (_v, i) => `stranger${i}@example.org`));
    assert.equal(db.authWrites.length, cap, 'the account address is not rewritten once refused');
    assert.equal(touched(db, 'profiles', 'update'), cap);
});

test('email/verify-code: a resend inside the allowance answers as before, and reading status or checking a code spends nothing', async () => {
    const db = emailWorld();
    const sends = [];
    const res = await emailCall(db, { action: 'resend' }, { sends });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { ok: true, sent: true, emailMasked: emailVerifyCode.maskEmailAddress(HOLDER_EMAIL), emailChanged: false, cooldownSec: 60 });
    assert.equal(sends.length, 1);
    assert.equal(sends[0].email, HOLDER_EMAIL);
    assert.equal(sends[0].userId, USER);
    assert.equal(counterKeys(db).length, 1);

    assert.equal((await emailCall(db, undefined, { method: 'GET' })).statusCode, 200);
    // No active code: the guess is refused by the stored attempt rules, not by this counter.
    assert.equal((await emailCall(db, { action: 'verify_code', code: '123456' })).statusCode, 400);
    assert.equal(counterKeys(db).length, 1, 'only a send is counted');
});

test('email/verify-code: a counter that cannot be read refuses and mails nobody', async () => {
    const db = emailWorld(brokenCounter);
    const sends = [];
    const res = await emailCall(db, { action: 'resend', newEmail: 'stranger@example.org' }, { sends });
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.ok, false);
    assert.equal(sends.length, 0);
    assert.equal(db.authWrites.length, 0);
});

// ══ 2. POST /api/news/subscribe ═════════════════════════════════════════════

function newsWorld(limiter = strictLimiter(), { user = null } = {}) {
    return recordingDb({ limiter, user });
}

/** One request to the route on a NEW instance with a new token. */
async function newsCall(db, body, { ip = ATTACKER, env = ENV, mails = [], sessionUser = null, token = true } = {}) {
    const inst = await newInstance({ env });
    const route = await loadModule('pages/api/news/subscribe.js', {
        crypto: { default: nodeCrypto },
        supabaseServerClient: { createClient: () => db },
        serverAuth: { getServerUserWithFallback: async () => ({ user: sessionUser, error: sessionUser ? null : 'none' }) },
        apiRateLimit: inst.apiRateLimit,
        apiErrorHandler: { reportApiError() {} },
        resendAccount: { resendFrom: (from) => from },
        delivery: { sendEmail: async (message) => { mails.push(message); return { ok: true }; } },
        welcomeAndPreferences: { ...welcomeAndPreferences },
        crossServerCaps: capsModule,
    }, inst.context);
    const res = response();
    const headers = { 'x-real-ip': ip };
    if (token) headers.authorization = freshToken();
    await route.namespace.default({ method: 'POST', headers, url: '/api/news/subscribe', body, query: {}, socket: {} }, res);
    return res;
}
const stranger = (i) => `stranger${i}@mailbox.org`;

test('news/subscribe: one address gets the hourly allowance and no more, across new instances and new tokens; a refused signup adds nobody and mails nobody', async () => {
    const cap = caps.NEWSLETTER_SIGNUPS_PER_WINDOW;
    assert.ok(cap >= 10 && cap <= 30, `a card room on one connection is not refused, bulk signup is, got ${cap}`);
    assert.equal(caps.NEWSLETTER_SIGNUP_WINDOW_SECONDS, 3600);
    const db = newsWorld();
    const mails = [];
    const answers = [];
    for (let i = 0; i < cap + 5; i++) answers.push(await newsCall(db, { email: stranger(i) }, { mails }));
    assert.deepEqual(answers.slice(0, cap).map((r) => r.statusCode), Array(cap).fill(200));
    assert.deepEqual(answers.slice(cap).map((r) => r.statusCode), Array(5).fill(429));
    assert.equal(mails.length, cap, 'no welcome message once refused');
    assert.equal(touched(db, 'newsletter_subscribers', 'insert'), cap, 'nobody is added once refused');
    assert.equal(touched(db, 'newsletter_subscribers'), cap * 2, 'the list is not even read once refused');
    for (const r of answers.slice(cap)) assert.equal(r.body.error, 'Too many requests');
    const keys = [...new Set(counterKeys(db))];
    assert.equal(keys.length, 1);
    assert.match(keys[0], /^newsletter-signup:a:[0-9a-f]{32}$/, 'named by an HMAC of the address');
    assert.equal(keys[0].includes(ATTACKER), false);
});

test('news/subscribe: a signup inside the allowance answers as before, signed out; another address is counted on its own; a bad address spends nothing', async () => {
    const db = newsWorld();
    const mails = [];
    const res = await newsCall(db, { email: ' Reader@Mailbox.org ', source: 'news_hub' }, { mails, token: false });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { success: true, message: 'Successfully subscribed!' });
    assert.equal(mails.length, 1);
    assert.deepEqual([...mails[0].to], ['reader@mailbox.org']);
    const added = db.queries.find((q) => q.table === 'newsletter_subscribers' && q.op === 'insert');
    assert.equal(added.payload.email, 'reader@mailbox.org');
    assert.equal(added.payload.source, 'news_hub');

    const bad = await newsCall(db, { email: 'not-an-address' });
    assert.equal(bad.statusCode, 400);
    assert.equal(counterKeys(db).length, 1, 'a rejected address is not counted');

    for (let i = 0; i < caps.NEWSLETTER_SIGNUPS_PER_WINDOW + 2; i++) await newsCall(db, { email: stranger(i) });
    assert.equal((await newsCall(db, { email: stranger(999) })).statusCode, 429);
    assert.equal((await newsCall(db, { email: stranger(1000) }, { ip: '198.51.100.201' })).statusCode, 200);
});

test('news/subscribe: a member subscribing their own address is counted by account, so a crowded address cannot refuse them', async () => {
    const member = { id: USER, email: 'member@mailbox.org' };
    const db = newsWorld(strictLimiter(), { user: member });
    for (let i = 0; i < caps.NEWSLETTER_SIGNUPS_PER_WINDOW + 1; i++) await newsCall(db, { email: stranger(i) });
    assert.equal((await newsCall(db, { email: stranger(500) })).statusCode, 429, 'the address is used up');
    const own = await newsCall(db, { email: 'member@mailbox.org' }, { sessionUser: member });
    assert.equal(own.statusCode, 200);
    assert.equal(counterKeys(db).at(-1), `newsletter-signup:u:${USER}`);
    // A session does not move a stranger's address onto the account's counter.
    const other = await newsCall(db, { email: stranger(501) }, { sessionUser: member });
    assert.equal(other.statusCode, 429);
    assert.match(counterKeys(db).at(-1), /^newsletter-signup:a:/);
});

test('news/subscribe: a counter that cannot be read, or no secret to name the address with, refuses; nobody is added or mailed', async () => {
    const down = newsWorld(brokenCounter);
    const mails = [];
    assert.equal((await newsCall(down, { email: stranger(1) }, { mails })).statusCode, 503);
    assert.equal(touched(down, 'newsletter_subscribers'), 0);

    const noSecret = newsWorld();
    assert.equal((await newsCall(noSecret, { email: stranger(1) }, { mails, env: { ...ENV, CRON_SECRET: '' } })).statusCode, 503);
    assert.equal(touched(noSecret, 'newsletter_subscribers'), 0);
    assert.equal(counterKeys(noSecret).length, 0);
    assert.equal(mails.length, 0);
});

// ══ 3. POST /api/social/geocode-locations ═══════════════════════════════════

const PAGE = 'page-1';
function geoWorld(limiter = strictLimiter()) {
    return recordingDb({
        limiter,
        answer: (table, op) => (table === 'social_pages' && op === 'select' ? [{ metadata: {}, owner_id: USER }] : []),
    });
}

/** One request to the route on a NEW instance, with a new token and a new address. */
async function geoCall(db, locations, { lookups = [] } = {}) {
    const inst = await newInstance({
        globals: {
            // The free service knows Chicago and nothing else; the billed one is asked for the rest.
            fetch: async (url) => {
                const billed = String(url).startsWith('https://maps.googleapis.com/');
                lookups.push({ billed, url: String(url) });
                if (billed) return { ok: true, json: async () => ({ status: 'ZERO_RESULTS', results: [] }) };
                const known = String(url).includes(encodeURIComponent('Chicago, IL'));
                return { ok: true, json: async () => (known ? [{ lat: '41.88', lon: '-87.63' }] : []) };
            },
            setTimeout: (fn) => { fn(); return 0; },
        },
    });
    const route = await loadModule('pages/api/social/geocode-locations.js', {
        supabaseServerClient: { createClient: () => db },
        'auth-middleware': { requireAuth: async () => ({ id: USER }) },
        apiErrorHandler: { reportApiError() {} },
        apiRateLimit: inst.apiRateLimit,
        crossServerCaps: capsModule,
    }, inst.context);
    const res = response();
    await route.namespace.default({
        method: 'POST',
        headers: { authorization: freshToken(), 'x-real-ip': freshAddress() },
        url: '/api/social/geocode-locations',
        body: { page_id: PAGE, locations },
        query: {},
        socket: {},
    }, res);
    return res;
}

test('social/geocode-locations: one account gets the hourly allowance and no more, across new instances, tokens and addresses; a refused request makes no lookup', async () => {
    const cap = caps.PAGE_GEOCODE_REQUESTS_PER_WINDOW;
    assert.ok(cap >= 10 && cap <= 30, `an owner editing a page is not refused, a billing run is, got ${cap}`);
    assert.equal(caps.PAGE_GEOCODE_WINDOW_SECONDS, 3600);
    const db = geoWorld();
    const lookups = [];
    const statuses = [];
    for (let i = 0; i < cap + 5; i++) statuses.push((await geoCall(db, [`Nowhere ${i}, ZZ`], { lookups })).statusCode);
    assert.deepEqual(statuses.slice(0, cap), Array(cap).fill(200));
    assert.deepEqual(statuses.slice(cap), Array(5).fill(429));
    assert.equal(lookups.filter((l) => l.billed).length, cap, 'the billed lookup is not reached once refused');
    assert.equal(lookups.length, cap * 2, 'nor the free one');
    assert.equal(touched(db, 'social_pages', 'update'), cap, 'and the page is not written');
    assert.deepEqual([...new Set(counterKeys(db))], [`page-geocode:${USER}`], 'one counter, named by the verified account');
});

test('social/geocode-locations: a request inside the allowance answers as before', async () => {
    const db = geoWorld();
    const lookups = [];
    const res = await geoCall(db, ['Chicago, IL', 'Nowhere, ZZ'], { lookups });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, {
        success: true,
        geocoded: { 'Chicago, IL': { lat: 41.88, lng: -87.63 } },
        results: [
            { location: 'Chicago, IL', status: 'geocoded', lat: 41.88, lng: -87.63 },
            { location: 'Nowhere, ZZ', status: 'failed' },
        ],
    });
    assert.equal(lookups.filter((l) => l.billed).length, 1, 'only the place the free service could not find is billed');
    assert.equal(counterKeys(db).length, 1);
});

test('social/geocode-locations: a counter that cannot be read refuses and makes no lookup', async () => {
    const db = geoWorld(brokenCounter);
    const lookups = [];
    const res = await geoCall(db, ['Nowhere, ZZ'], { lookups });
    assert.equal(res.statusCode, 503);
    assert.equal(lookups.length, 0);
    assert.equal(touched(db, 'social_pages', 'update'), 0);
});

// ══ Shared ══════════════════════════════════════════════════════════════════

test('the in-memory limiter still answers first, so a flood inside one instance stops reaching the database', async () => {
    const db = newsWorld();
    const inst = await newInstance();
    const route = await loadModule('pages/api/news/subscribe.js', {
        crypto: { default: nodeCrypto },
        supabaseServerClient: { createClient: () => db },
        serverAuth: { getServerUserWithFallback: async () => ({ user: null }) },
        apiRateLimit: inst.apiRateLimit,
        apiErrorHandler: { reportApiError() {} },
        resendAccount: { resendFrom: (from) => from },
        delivery: { sendEmail: async () => ({ ok: true }) },
        welcomeAndPreferences: { ...welcomeAndPreferences },
        crossServerCaps: capsModule,
    }, inst.context);
    const statuses = [];
    for (let i = 0; i < LIMITS.write.max + 5; i++) {
        const res = response();
        await route.namespace.default({ method: 'POST', headers: { 'x-real-ip': ATTACKER }, url: '/api/news/subscribe', body: { email: stranger(i) }, query: {}, socket: {} }, res);
        statuses.push(res.statusCode);
    }
    assert.equal(statuses.filter((s) => s === 200).length, caps.NEWSLETTER_SIGNUPS_PER_WINDOW);
    assert.equal(counterKeys(db).length, LIMITS.write.max, 'the last five never reached the durable counter');
});

test('a caller that cannot be named cannot be counted: every helper answers a null key, which both limiters refuse', async () => {
    assert.equal(typeof caps.emailCodeSendLimit, 'function', 'src/lib/security/crossServerCaps.mjs exists');
    assert.equal(caps.emailCodeSendLimit(null).key, null);
    assert.equal(caps.pageGeocodeLimit(undefined).key, null);
    assert.equal(caps.newsletterSignupLimit({}).key, null);
    assert.equal(caps.newsletterSignupLimit({ ownerId: USER, callerKey: 'a:ignored' }).key, `newsletter-signup:u:${USER}`);
    assert.equal(await frontDoorGate.countDurable(recordingDb(), null, { max: 1, windowSeconds: 1 }), 'error');
});
