/**
 * Route audit WH-D4 (2026-12-10), review finding F6.9 continued. Four more
 * routes compared a machine secret with `===` / `!==`, which answers sooner
 * the earlier a guess goes wrong: /api/video/tag (cron secret; writes video
 * tags and spends model calls), /api/store/webhooks/stripe-ensure (cron or
 * admin secret; rewrites the live Stripe webhook) and the cron branch of
 * /api/video/analyze (cron secret; regenerates the shared analysis row).
 * A fourth was found in the same audit: POST /api/poker/results (cron or admin
 * secret; publishes a tournament result). Its signed-in admin branch needed a
 * bearer token only and now asks for the operator second factor.
 *
 * Each now decides through authorizedAlert (src/lib/operationalAlerts.mjs,
 * node:crypto timingSafeEqual). A string comparison cannot be told from a
 * constant-time one by its answer, so the "before" proof is structural and
 * runs the real handler: the comparison helper is replaced by one that
 * refuses the CORRECT secret. A route that still compares by itself accepts
 * it (and fails here); a route that asks the helper refuses.
 * Run: node --experimental-vm-modules --test __tests__/machine-secrets-are-compared-in-constant-time-wh-d4.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, loadModule, response, fakeSupabase } from './helpers/api-route-vm.mjs';
import { authorizedAlert } from '../src/lib/operationalAlerts.mjs';

const CRON = 'cron-secret-for-unit-tests-0001';
const ADMIN = 'admin-route-secret-for-tests-01';

function stripeDouble(calls) {
    return function Stripe() {
        return {
            webhookEndpoints: {
                list: async () => { calls.push('list'); return { data: [] }; },
                update: async () => { calls.push('update'); return {}; },
            },
        };
    };
}

const ROUTES = {
    'video/tag': async (headers, compare, env) => {
        const db = fakeSupabase({ tables: { video_library_videos: [{ id: 'v1', youtube_video_id: 'abcdefghijk', tags: [] }] } });
        const context = createRouteContext({ process: { env }, JSON, Math, parseInt, Promise });
        const route = await loadModule('pages/api/video/tag.js', {
            supabaseServerClient: { createClient: () => db },
            operationalAlerts: { authorizedAlert: compare },
        }, context);
        const res = response();
        await route.namespace.default({ method: 'POST', headers, body: { videoId: 'abcdefghijk', title: 'Phil Ivey High Stakes Cash Game' }, query: {} }, res);
        return { res, reached: db.calls.writes.length > 0 };
    },
    'store/webhooks/stripe-ensure': async (headers, compare, env) => {
        const calls = [];
        const context = createRouteContext({ process: { env: { ...env, STRIPE_SECRET_KEY: 'sk_test_unit' } }, Set, Array });
        const route = await loadModule('pages/api/store/webhooks/stripe-ensure.js', {
            stripe: { default: stripeDouble(calls) },
            operationalAlerts: { authorizedAlert: compare },
        }, context);
        const res = response();
        await route.namespace.default({ method: 'POST', headers, body: {}, query: {} }, res);
        return { res, reached: calls.length > 0 };
    },
};

const RESULT_BODY = { series_id: 12, event_name: 'Event 1', event_date: '2026-12-01', buy_in: 400, winner_name: 'A Winner', winner_prize: 10000 };

async function postResult(headers, { compare = authorizedAlert, env = ENV, user = null, role = 'player', secondFactor = async () => true } = {}) {
    const db = fakeSupabase({ tables: { tournament_results: [], profiles: user ? [{ id: user, role }] : [] } });
    const asked = [];
    const context = createRouteContext({
        process: { env }, JSON, Number, parseInt, parseFloat, isNaN,
        require(name) { if (name.endsWith('cors')) return { applyCors: () => true }; throw new Error(`unexpected require: ${name}`); },
    });
    const route = await loadModule('pages/api/poker/results.js', {
        serverAuth: { getServerUserWithFallback: async () => (user ? { user: { id: user }, error: null } : { user: null, error: 'no session' }) },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
        apiErrorHandler: { reportApiError() {} },
        seriesRouteIdentity: { fromPokerSeriesRouteId: () => null },
        httpCache: { sendJsonWithEtag() {} },
        operationalAlerts: { authorizedAlert: compare },
        operatorRoute: { requireOperatorWriteSecondFactor: async (req, res, id) => { asked.push(id); const ok = await secondFactor(); if (!ok) res.status(403).json({ success: false, requiresMfa: true }); return ok; } },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'POST', headers, body: RESULT_BODY, query: {} }, res);
    return { res, reached: db.calls.writes.length > 0, asked };
}

ROUTES['poker/results'] = async (headers, compare, env) => postResult(headers, { compare, env });

const CASES = [
    ['poker/results', { authorization: `Bearer ${CRON}` }],
    ['poker/results', { 'x-admin-secret': ADMIN }],
    ['video/tag', { 'x-cron-secret': CRON }],
    ['video/tag', { authorization: `Bearer ${CRON}` }],
    ['store/webhooks/stripe-ensure', { 'x-cron-secret': CRON }],
    ['store/webhooks/stripe-ensure', { authorization: `Bearer ${CRON}` }],
    ['store/webhooks/stripe-ensure', { 'x-admin-secret': ADMIN }],
];
const ENV = { CRON_SECRET: CRON, ADMIN_ROUTE_SECRET: ADMIN, SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' };

for (const [name, headers] of CASES) {
    const via = Object.keys(headers)[0];

    test(`legitimate: ${name} accepts the right secret in ${via}`, async () => {
        const { res, reached } = await ROUTES[name](headers, authorizedAlert, ENV);
        assert.notEqual(res.statusCode, 401, JSON.stringify(res.body));
        assert.equal(reached, true);
    });

    test(`restricted: ${name} decides ${via} through the constant-time helper, not its own comparison`, async () => {
        const asked = [];
        const refuseEverything = (req, expected, header) => { asked.push([expected, header || 'authorization']); return false; };
        const { res, reached } = await ROUTES[name](headers, refuseEverything, ENV);
        assert.equal(res.statusCode, 401, 'the helper said no, so the route says no');
        assert.equal(reached, false);
        assert.ok(asked.length > 0);
    });

    test(`restricted: ${name} refuses a wrong value, a prefix of the secret, and everyone when the secret is unset (${via})`, async () => {
        const [[header, value]] = Object.entries(headers);
        for (const wrong of [value.slice(0, -1), `${value}x`, value.replace(/.$/, '0'), '']) {
            const { res, reached } = await ROUTES[name]({ [header]: wrong }, authorizedAlert, ENV);
            assert.equal(res.statusCode, 401);
            assert.equal(reached, false);
        }
        const unset = { ...ENV, CRON_SECRET: '', ADMIN_ROUTE_SECRET: '' };
        for (const sent of [headers, { 'x-cron-secret': '' }, { authorization: 'Bearer ' }, { authorization: 'Bearer undefined' }]) {
            const { res, reached } = await ROUTES[name](sent, authorizedAlert, unset);
            assert.equal(res.statusCode, 401);
            assert.equal(reached, false);
        }
    });
}

// ── /api/video/analyze, cron branch ────────────────────────────────────────
async function analyze(headers, compare) {
    const db = fakeSupabase({ tables: { video_analysis: [], video_library_videos: [] } });
    let sessionChecked = false;
    const context = createRouteContext({
        process: { env: ENV },
        fetch: async () => ({ ok: false, text: async () => '', json: async () => ({}) }),
        JSON, Date, Math,
    });
    const route = await loadModule('pages/api/video/analyze.js', {
        serverAuth: { getServerUserWithFallback: async () => { sessionChecked = true; return { user: null, error: 'no session' }; } },
        grokClient: { getGrokClient: () => null },
        supabaseServerClient: { createClient: () => db },
        apiErrorHandler: { reportApiError() {} },
        operationalAlerts: { authorizedAlert: compare },
        apiRateLimit: { applyDurableRateLimit: async () => true },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'GET', headers, query: { videoId: 'abcdefghijk' } }, res);
    return { res, sessionChecked };
}

for (const headers of [{ 'x-cron-secret': CRON }, { authorization: `Bearer ${CRON}` }]) {
    const via = Object.keys(headers)[0];

    test(`legitimate: video/analyze treats the right cron secret in ${via} as the scheduled job`, async () => {
        const { res, sessionChecked } = await analyze(headers, authorizedAlert);
        assert.notEqual(res.statusCode, 401);
        assert.equal(sessionChecked, false, 'the scheduled job is not asked for a player session');
    });

    test(`restricted: video/analyze decides the cron secret in ${via} through the constant-time helper`, async () => {
        const { res, sessionChecked } = await analyze(headers, () => false);
        assert.equal(res.statusCode, 401, 'not the job, and no player session either');
        if (via === 'authorization') assert.equal(sessionChecked, true);
    });
}

test('restricted: video/analyze does not treat a wrong or near-miss secret as the scheduled job', async () => {
    for (const headers of [{ 'x-cron-secret': CRON.slice(0, -1) }, { authorization: `Bearer ${CRON}x` }, { 'x-cron-secret': '' }]) {
        const { res } = await analyze(headers, authorizedAlert);
        assert.equal(res.statusCode, 401);
    }
});

// ── /api/poker/results: the signed-in admin branch ─────────────────────────
const ADMIN_USER = '12121212-1212-4212-8212-121212121212';

test('restricted: publishing a tournament result as a signed-in admin asks for the operator second factor and obeys a refusal', async () => {
    const { res, reached, asked } = await postResult({ authorization: 'Bearer admin-session-token' }, { user: ADMIN_USER, role: 'admin', secondFactor: async () => false });
    assert.deepEqual(asked, [ADMIN_USER]);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.requiresMfa, true);
    assert.equal(reached, false, 'nothing was inserted');
});

test('legitimate: an admin who passes the second factor publishes the result; a non-admin is refused before it is asked', async () => {
    const admin = await postResult({ authorization: 'Bearer admin-session-token' }, { user: ADMIN_USER, role: 'admin' });
    assert.equal(admin.res.statusCode, 201);
    assert.equal(admin.reached, true);
    const player = await postResult({ authorization: 'Bearer player-session-token' }, { user: ADMIN_USER, role: 'player' });
    assert.equal(player.res.statusCode, 403);
    assert.deepEqual(player.asked, []);
    assert.equal(player.reached, false);
});

test('legitimate: the scheduled job publishing a result with the cron secret is not asked for a second factor', async () => {
    const { res, reached, asked } = await postResult({ authorization: `Bearer ${CRON}` });
    assert.equal(res.statusCode, 201);
    assert.equal(reached, true);
    assert.deepEqual(asked, []);
});
