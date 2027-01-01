/**
 * A PASS IS BOUGHT ON THE SERVER
 *
 * WHY THIS LAW EXISTS (2026-12-23)
 * --------------------------------
 * The pass purchase ran in the browser: it debited Diamonds with a price the
 * browser chose, wrote the premium_feature_access row itself and refunded when
 * that failed. Browser roles were rightly stripped of those powers on
 * 2026-08-03, and from then on nobody could buy a pass. The wrong repair is to
 * grant them back. The right one is POST /api/gates/purchase-pass, which names
 * the buyer from the session and calls one database transaction.
 *
 * This fails if browser code debits Diamonds or writes a pass, if a pass price
 * is written in browser code, or if the route or the client stops behaving.
 * Run: node --test __tests__/a-pass-is-bought-on-the-server.law.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const SHARED_GATE = 'vendor/commander-shared/src/lib/gates/premiumFeatureGate.js';
const POPUP = 'src/components/gates/FeatureGatePopup.jsx';
const ROUTE = 'pages/api/gates/purchase-pass.js';
const USER = '22222222-2222-4222-8222-222222222222';
const REQUEST = '11111111-1111-4111-8111-111111111111';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function walk(dir, out = []) {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = path.posix.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === 'node_modules' || entry.name === '__tests__' || rel === 'pages/api') continue;
            walk(rel, out);
        } else if (/\.(js|jsx|ts|tsx|mjs)$/.test(entry.name) && !/\.test\./.test(entry.name)) out.push(rel);
    }
    return out;
}

/** Everything a browser bundle can be built from. API routes are the server. */
const BROWSER_CODE = [...walk('pages'), ...walk('src'), ...walk('vendor/commander-shared/src')];

/**
 * A module under src/ that API routes and getServerSideProps hand a service
 * client to. Asserted below to hold no browser client of its own, so the call
 * can only be made with the client the server gave it.
 */
const SERVER_CLIENT_GIVEN = [
    'src/lib/promoCampaigns/welcomeBackOffer.mjs',
    // Earn Diamonds conversion and the featured-day bonus. API routes and the
    // postback path hand these a service client. They import no browser client.
    'src/lib/offerwall/convertChips.mjs',
    'src/lib/offerwall/featuredOfferOfTheDay.mjs',
];

const DEBIT = /['"`](?:deduct_diamonds|add_diamonds_to_balance)['"`]/;
const PASS_WRITE = /from\(\s*['"`]premium_feature_access['"`]\s*\)\s*\.\s*(?:insert|upsert|update|delete)\s*\(/;

test('the detectors see the code this law was written for', () => {
    assert.match("await supabase.rpc('deduct_diamonds', { p_amount: cost })", DEBIT);
    assert.match('const spendRpc = "add_diamonds_to_balance";', DEBIT);
    assert.match("supabase\n    .from('premium_feature_access')\n    .insert({ user_id })", PASS_WRITE);
    assert.doesNotMatch("supabase.from('premium_feature_access').select('expires_at')", PASS_WRITE);
});

test('no browser code debits Diamonds or writes a pass', () => {
    assert.ok(BROWSER_CODE.length > 1000, `scanned only ${BROWSER_CODE.length} files`);
    assert.ok(BROWSER_CODE.includes(SHARED_GATE) && BROWSER_CODE.includes(POPUP));
    const offenders = BROWSER_CODE.filter((rel) => !SERVER_CLIENT_GIVEN.includes(rel)).filter((rel) => {
        const src = strip(read(rel));
        return DEBIT.test(src) || PASS_WRITE.test(src);
    });
    assert.deepEqual(offenders, [],
        `browser roles hold no right to do this, and must not be given one. Use an API route: ${offenders.join(', ')}`);
});

test('the exception can only use the client the server hands it', () => {
    for (const rel of SERVER_CLIENT_GIVEN) {
        const src = strip(read(rel));
        assert.doesNotMatch(src, /['"`][^'"`]*\/(?:supabase|supabaseClient)(?:\.\w+)?['"`]|\bsupabase\s*\.\s*rpc|createClient|createBrowserClient/,
            `${rel} must not reach a browser database client`);
    }
});

test('no pass price is written in browser code', () => {
    const gate = strip(read(SHARED_GATE));
    const config = gate.slice(gate.indexOf('export const FEATURE_CONFIG'), gate.indexOf('};', gate.indexOf('export const FEATURE_CONFIG')));
    assert.match(config, /daily_unlock_all/);
    assert.doesNotMatch(config, /\bcost\b/, 'FEATURE_CONFIG names the passes; the database prices them');
    assert.doesNotMatch(gate, /DAILY_UNLOCK_ALL_COST|VIP_DIAMOND_COST|purchaseVipWithDiamonds/);

    const popup = strip(read(POPUP));
    assert.match(popup, /const cost = passes\?\.feature\?\.cost \?\? null;/);
    assert.match(popup, /const allAccessCost = passes\?\.allAccess\?\.cost \?\? null;/);
    assert.match(popup, />\{cost \?\? '--'\}</);
    assert.match(popup, />\{allAccessCost \?\? '--'\}</);
    assert.doesNotMatch(popup, />\s*(?:25|100|150)\s*<|\b(?:25|100|150) diamonds/i, 'a price typed into the popup is a second copy');
    assert.match(popup, /if \(cost === null\) \{ setError\(PRICE_UNAVAILABLE\); return; \}/);
    assert.match(popup, /if \(allAccessCost === null\) \{ setError\(PRICE_UNAVAILABLE\); return; \}/);
});

// ─────────────────────────────────────────────────────────────────────────────
// The client functions, run for real
// ─────────────────────────────────────────────────────────────────────────────

function loadClient(fetchImpl) {
    const src = read(SHARED_GATE)
        .replace(/^import .*$/gm, '')
        .replace(/^export (async function|function|const)/gm, '$1');
    const spent = [];
    const events = [];
    const load = new Function('supabase', 'busEmit', 'writeVipProof', 'fetch', 'localStorage', 'window', 'CustomEvent', 'console',
        `${src}\nreturn { purchaseFeatureAccess, purchaseDailyUnlockAll };`);
    const client = load(
        new Proxy({}, { get() { throw new Error('a purchase must not touch the browser database client'); } }),
        { diamondsSpent: (...args) => spent.push(args) },
        () => {},
        fetchImpl,
        { getItem: (k) => (k === 'smarter-poker-auth' ? JSON.stringify({ access_token: 'tok' }) : null) },
        { dispatchEvent: (e) => events.push(e.type) },
        class { constructor(type) { this.type = type; } },
        { warn() {} },
    );
    return { ...client, spent, events };
}
const json = (status, body) => ({ status, ok: status < 300, json: async () => body });

test('the client sends a pass and a request id, never a price or a user', async () => {
    const seen = [];
    const expiresAt = '2026-12-24T00:00:00.000Z';
    const { purchaseFeatureAccess, purchaseDailyUnlockAll, spent, events } = loadClient(async (url, init) => {
        seen.push([url, init.method, init.headers.Authorization, JSON.parse(init.body)]);
        return json(200, { success: true, cost: 25, durationHours: 24, expiresAt, balance: 75 });
    });
    // Extra arguments are what an old caller passed: a price of 1 changes nothing.
    const result = await purchaseFeatureAccess(USER, 'lives', 1, 9999, 'free');
    assert.deepEqual(result, { success: true, cost: 25, durationHours: 24, expiresAt: new Date(expiresAt), newBalance: 75 });
    await purchaseDailyUnlockAll(USER);
    for (const [url, method, auth, body] of seen) {
        assert.deepEqual([url, method, auth], ['/api/gates/purchase-pass', 'POST', 'Bearer tok']);
        assert.deepEqual(Object.keys(body).sort(), ['featureKey', 'requestId']);
        assert.match(body.requestId, UUID);
    }
    assert.deepEqual(seen.map((s) => s[3].featureKey), ['lives', 'daily_unlock_all']);
    assert.notEqual(seen[0][3].requestId, seen[1][3].requestId);
    assert.deepEqual(spent[0], [25, 'lives Day Pass'], 'the spend announced is the one the server made');
    assert.ok(events.includes('feature-access-changed'));
});

test('a purchase nobody answered is retried under the same request id', async () => {
    const ids = [];
    const answers = [
        () => { throw new Error('network down'); },
        () => json(503, { success: false, code: 'PURCHASE_UNCONFIRMED' }),
        () => ({ status: 200, json: async () => { throw new Error('cut off'); } }),
        () => json(200, { success: true, cost: 25, balance: 0 }),
        () => json(400, { success: false, code: 'INSUFFICIENT_DIAMONDS', error: 'Insufficient Diamonds', required: 25, balance: 0 }),
        () => json(409, { success: false, code: 'PASS_ACTIVE', error: 'You Already Have This Pass' }),
    ];
    const { purchaseFeatureAccess, spent } = loadClient(async (_url, init) => {
        ids.push(JSON.parse(init.body).requestId);
        return answers.shift()();
    });
    for (let i = 0; i < 3; i++) {
        const result = await purchaseFeatureAccess(USER, 'lives');
        assert.equal(result.success, false);
        assert.equal(result.unconfirmed, true);
        assert.match(result.error, /You Will Not Be Charged Twice/);
    }
    assert.equal((await purchaseFeatureAccess(USER, 'lives')).success, true);
    assert.equal(new Set(ids).size, 1, 'four tries are one purchase');
    assert.equal(spent.length, 1);

    const short = await purchaseFeatureAccess(USER, 'lives');
    assert.equal(short.error, 'Insufficient Diamonds');
    assert.equal(short.alreadyHasAccess, false);
    const active = await purchaseFeatureAccess(USER, 'lives');
    assert.equal(active.alreadyHasAccess, true, 'the popup asks the gate again');
    assert.equal(new Set(ids).size, 3, 'an answered purchase is over; the next one is new');
});

// ─────────────────────────────────────────────────────────────────────────────
// The route, run for real
// ─────────────────────────────────────────────────────────────────────────────

/** The real handler, with every import replaced by the double given for it. */
function loadRoute(doubles) {
    const src = read(ROUTE);
    const names = [...src.matchAll(/^import \{([^}]*)\} from/gm)].flatMap((m) => m[1].split(',').map((n) => n.trim()));
    for (const name of names) assert.ok(name in doubles, `the route imports ${name}, which this test does not know`);
    const body = src.replace(/^import .*$/gm, '').replace('export default async function handler', 'async function handler');
    return new Function(...Object.keys(doubles), 'process', 'console', `${body}\nreturn handler;`)(
        ...Object.values(doubles), { env: {} }, { warn() {} });
}

async function callRoute({ method = 'POST', auth = 'Bearer t', body, user = { id: USER }, answer, rpcError = null, emailGate = { ok: true }, limited = false }) {
    const calls = [];
    const limits = [];
    const handler = loadRoute({
        PASSES_NOT_SOLD: ['custom_avatar'],
        requireServiceRoleKey: () => 'unit-test',
        sendServiceKeyMissing: () => false,
        createClient: () => ({ rpc: async (fn, args) => { calls.push([fn, args]); return { data: answer ?? null, error: rpcError }; } }),
        getServerUserWithFallback: async () => ({ user, error: null }),
        LIMITS: { write: 'WRITE' },
        applyRateLimit: (_req, res, cap) => { limits.push(cap); if (limited) res.status(429).json({ error: 'slow' }); return !limited; },
        reportApiError: () => {},
        setPrivateCommerceResponse: (res) => res.setHeader('Cache-Control', 'private, no-store, max-age=0'),
        requireEmailVerifiedFor: async () => emailGate,
    });
    const res = {
        statusCode: 200, headers: {}, body: undefined,
        setHeader(name, value) { this.headers[name] = value; },
        status(code) { this.statusCode = code; return this; },
        json(value) { this.body = JSON.parse(JSON.stringify(value)); return this; },
    };
    await handler({ method, headers: auth ? { authorization: auth } : {}, body }, res);
    return { res, calls, limits };
}
const GOOD = { featureKey: 'lives', requestId: REQUEST };

test('the route buys for the session user and calls one function', async () => {
    const { res, calls, limits } = await callRoute({
        body: GOOD,
        answer: { success: true, feature_key: 'lives', cost: 25, duration_hours: 24, expires_at: 'T', balance: 75 },
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { success: true, featureKey: 'lives', cost: 25, durationHours: 24, expiresAt: 'T', balance: 75 });
    assert.deepEqual(calls, [['fn_purchase_premium_pass', { p_user_id: USER, p_feature_key: 'lives', p_request_id: REQUEST }]]);
    assert.deepEqual(limits, ['WRITE']);
    assert.match(res.headers['Cache-Control'], /no-store/);
});

test('the route refuses before the database is asked', async () => {
    const cases = [
        [{ method: 'GET', body: GOOD }, 405],
        [{ limited: true, body: GOOD }, 429],
        [{ auth: null, body: GOOD }, 401],
        [{ user: null, body: GOOD }, 401],
        [{ body: undefined }, 400],
        [{ body: { ...GOOD, requestId: 'again' } }, 400],
        [{ body: { ...GOOD, featureKey: 'trivia_pvp' } }, 400],
        [{ body: { ...GOOD, featureKey: "lives' or 1" } }, 400],
        [{ body: { ...GOOD, cost: 1 } }, 400],
        [{ body: { ...GOOD, userId: REQUEST } }, 400],
        [{ body: GOOD, emailGate: { ok: false, status: 403, body: { success: false, code: 'email_not_verified' } } }, 403],
    ];
    for (const [input, status] of cases) {
        const { res, calls } = await callRoute(input);
        assert.equal(res.statusCode, status, JSON.stringify(input));
        assert.deepEqual(calls, [], `${status} must not reach the database`);
    }
});

test('a refusal is final and a failure is not confirmed', async () => {
    for (const [code, status] of [['INSUFFICIENT_DIAMONDS', 400], ['UNKNOWN_PASS', 400], ['PASS_ACTIVE', 409], ['VIP_INCLUDED', 409], ['FREE_WEEK_ACTIVE', 409], ['REQUEST_ID_REUSED', 409], ['CHARGE_FAILED', 409], ['USER_NOT_FOUND', 404]]) {
        const { res } = await callRoute({ body: GOOD, answer: { success: false, code, error: 'Said So', balance: 3 } });
        assert.equal(res.statusCode, status, code);
        assert.deepEqual(res.body, { success: false, code, error: 'Said So', balance: 3 });
    }
    for (const input of [{ rpcError: { message: 'timeout' } }, { answer: null }, { answer: { success: false, code: 'SOMETHING_NEW' } }]) {
        const { res } = await callRoute({ body: GOOD, ...input });
        assert.equal(res.statusCode, 503);
        assert.equal(res.body.code, 'PURCHASE_UNCONFIRMED');
    }
});

test('prices come from the database catalog, or not at all', async () => {
    const { readPassPrices } = await import(`data:text/javascript,${encodeURIComponent(read('src/lib/gates/premiumPassPrices.js'))}`);
    const rows = [
        { feature_key: 'lives', diamond_cost: 25, duration_hours: 24 },
        { feature_key: 'daily_unlock_all', diamond_cost: 150, duration_hours: 24 },
    ];
    const db = (data, error = null) => ({ rpc: async (fn) => { assert.equal(fn, 'fn_premium_pass_catalog'); return { data, error }; } });
    assert.deepEqual(await readPassPrices(db(rows), 'lives'), {
        feature: { cost: 25, durationHours: 24 }, allAccess: { cost: 150, durationHours: 24 }, allAccessWeek: null,
    });
    assert.equal((await readPassPrices(db(rows), 'hand_history')).feature, null);
    const warn = console.warn; console.warn = () => {};
    try {
        assert.equal(await readPassPrices(db(null, { message: 'PGRST202' }), 'lives'), null);
    } finally { console.warn = warn; }
    assert.match(strip(read('pages/api/gates/feature-access.js')),
        /const \[passes, diamonds\] = access\.hasAccess\s*\? \[null, null\]\s*: await Promise\.all\(\[readPassPrices\(supabase, featureKey\), readDiamonds\(supabase, user\.id\)\]\);/);
});
