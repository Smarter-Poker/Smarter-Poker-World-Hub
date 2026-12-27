/**
 * LAW: ONLY THE PRODUCTION SITE STORES A MEASUREMENT
 * (TEST-HYGIENE-PROD-WRITES-2, 2026-12-21)
 *
 * What happened: CI builds and Vercel preview deployments are given the real
 * database address and service key so pages can render. Their browser tests
 * open the store, an invite link, Poker Near Me search, the Academy, Reels and
 * Train This Spot, and each page reports what it did. The routes stored every
 * report: store funnel events, invite funnel events, search demand (and its
 * durable counter), Academy funnel rows, reel delivery samples and training
 * events. No row says who sent it, so a test run could not be told from a
 * person and the figures the owner reads were diluted by test machines.
 *
 * How it got in: each route treated "a key is configured" as "this is the live
 * site". That was true until CI and previews were given the key. Three routes
 * were then fixed one at a time, each with its own copy of the check, and the
 * rest were left as they were.
 *
 * The rule: one function, src/lib/isProductionRuntime.mjs, and every route
 * that only measures asks it before it writes. Outside production the route
 * validates and answers with the same status; a body field that says whether a
 * row was kept says it was not.
 *
 * Each case drives the real route file with a stand-in database that records
 * every table write and every database function call.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { readFileSync } from 'node:fs';

import { loadRoute, fakeRes, ROOT } from './helpers/route-harness.mjs';
import { isProductionRuntime } from '../src/lib/isProductionRuntime.mjs';
import { nonProductionCrashReason } from '../src/lib/crashSource.mjs';
import { expectedAuthRejectionReason } from '../src/lib/expectedAuthRejections.mjs';
import * as discoverySearch from '../src/lib/poker-near-me/discoverySearch.mjs';
import * as reelsDeliveryContract from '../src/lib/reelsDeliveryContract.mjs';
import * as pacedRouteBudget from '../src/lib/requestPace/pacedRouteBudget.mjs';
import * as syntheticGuard from '../src/lib/academy/isSyntheticAnalyticsRequest.mjs';
import { noteRefusal, pendingRefusals, resetRefusalsForTest } from '../src/lib/rateLimitRefusals.mjs';

const KEYS = {
    NEXT_PUBLIC_SUPABASE_URL: 'https://db.example',
    SUPABASE_SERVICE_ROLE_KEY: 'server-key',
    CRON_SECRET: 'unit-test-cron-secret-0123456789',
};
const PRODUCTION = { ...KEYS, VERCEL_ENV: 'production', NODE_ENV: 'production' };
const NOT_PRODUCTION = [
    ['a CI build started with next start (no VERCEL_ENV)', { ...KEYS, CI: 'true', NODE_ENV: 'production' }],
    ['a preview deployment', { ...KEYS, VERCEL_ENV: 'preview', NODE_ENV: 'production' }],
    ['a development server', { ...KEYS, VERCEL_ENV: 'development' }],
];

/** Records every write a route makes: table inserts and upserts, and every database function call. */
function recordingDb(rpcAnswers = {}) {
    const writes = [];
    const table = name => ({
        insert: async row => { writes.push(`insert:${name}`); return { data: row, error: null }; },
        upsert: async row => { writes.push(`upsert:${name}`); return { data: row, error: null }; },
    });
    return {
        writes,
        from: table,
        rpc: async name => { writes.push(`rpc:${name}`); return { data: rpcAnswers[name] ?? null, error: null }; },
    };
}

/** The limiter lets everything through; the durable counter is a real database call, so it is recorded. */
const limiter = {
    applyRateLimit: () => true,
    verifiedAccountId: () => null, // routes sized for a signed-out room ask who is calling (2026-12-21)
    LIMITS: { write: { max: 30, windowMs: 60_000 }, read: { max: 120, windowMs: 60_000 } },
    durableCallerKey: () => 'a:0123456789abcdef0123456789abcdef',
    durableRateLimitAllows: async (db, { key }) => { await db.rpc('check_rate_limit_strict', { p_key: key }); return true; },
    applyDurableRateLimit: async (db, res, { key }) => { await db.rpc('check_rate_limit_strict', { p_key: key }); return true; },
};

const PUBLIC_HOST = { host: 'smarter.poker', 'content-type': 'application/json' };

const ROUTES = [
    {
        path: 'pages/api/store/analytics-events.js',
        imports: db => ({
            'node:crypto': nodeCrypto,
            apiRateLimit: limiter,
            supabaseServerClient: { createClient: () => db },
            privateCommerceResponse: { setPrivateCommerceResponse() {} },
        }),
        request: { method: 'POST', headers: PUBLIC_HOST, body: {
            eventId: '11111111-1111-4111-8111-111111111111', sessionId: '22222222-2222-4222-8222-222222222222',
            eventName: 'store_viewed', route: 'diamonds', properties: { source: 'menu' },
        } },
        stores: ['upsert:marketplace_funnel_events'],
        live: [202, { success: true }],
        quiet: [202, { success: true }],
    },
    {
        path: 'pages/api/analytics/invite-funnel.js',
        imports: db => ({
            'node:crypto': nodeCrypto,
            apiRateLimit: limiter,
            clubInvite: { isInviteCode: code => /^[A-Z0-9]{7}$/.test(code), normalizeInviteCode: raw => String(raw || '').trim().toUpperCase() },
            capiServer: { getMetaServiceSupabase: () => db, readMetaCookiesFromRequest: () => ({ attr: null }) },
            metaLeadPipelineSummary: { encodeFunnelBrowserSessionHash: (agent, hash) => hash },
        }),
        request: { method: 'POST', headers: PUBLIC_HOST, body: { inviteCode: 'ZG9YGMZ', step: 'click', sessionKey: 'browser-1' } },
        stores: ['insert:club_invite_funnel_events'],
        live: [200, { ok: true, recorded: true }],
        quiet: [200, { ok: true, recorded: false }],
    },
    {
        path: 'pages/api/poker/search-telemetry.js',
        imports: db => ({ 'supabase-js': { createClient: () => db }, apiRateLimit: limiter, discoverySearch }),
        request: { method: 'POST', headers: PUBLIC_HOST, body: { event_type: 'zero_results', query_bucket: 'stud in fargo', surface: 'global_search' } },
        // The durable counter is a database write too: a test run must not use up a real address's allowance.
        stores: ['rpc:check_rate_limit_strict', 'rpc:pnm_record_search_gap'],
        live: [204, undefined],
        quiet: [204, undefined],
    },
    {
        path: 'pages/api/poker/search-gaps.js',
        rpc: { pnm_record_search_gap: 3 },
        imports: db => ({ 'supabase-js': { createClient: () => db }, apiRateLimit: limiter, apiErrorHandler: { reportApiError() {} }, discoverySearch }),
        request: { method: 'POST', headers: PUBLIC_HOST, body: { surface: 'global-search', query: 'omaha in boise' } },
        stores: ['rpc:check_rate_limit_strict', 'rpc:pnm_record_search_gap'],
        live: [202, { success: true, recorded: true, count: 3 }],
        quiet: [202, { success: true, recorded: false }],
    },
    {
        path: 'pages/api/training/academy/telemetry.js',
        imports: db => ({
            supabaseServerClient: { createClient: () => db },
            apiRateLimit: limiter,
            trainingApiUtils: { withTiming() {}, withTrainingQueryTimeout: promise => promise },
            apiErrorHandler: { reportApiError() {} },
            isSyntheticAnalyticsRequest: syntheticGuard,
        }),
        request: { method: 'POST', headers: PUBLIC_HOST, body: { eventType: 'lesson_view', lessonId: 'lesson-1-1-1' } },
        stores: ['insert:academy_funnel_events'],
        live: [200, { success: true, recorded: true, persisted: true }],
        quiet: [200, { success: true, recorded: true, persisted: false }],
        // The route's older CI check answers first there; that answer is unchanged.
        quietFor: { 'a CI build started with next start (no VERCEL_ENV)': [200, { success: true, skipped: 'synthetic' }] },
    },
    {
        path: 'pages/api/reels/delivery-metrics.js',
        imports: db => ({ supabaseServerClient: { createClient: () => db }, apiRateLimit: limiter, reelsDeliveryContract, pacedRouteBudget }),
        request: { method: 'POST', headers: PUBLIC_HOST, body: { surface: 'standalone', feed_mode: 'for-you', playback_type: 'native', event_kind: 'startup', viewport_width: 390, startup_ms: 420 } },
        stores: ['insert:reels_delivery_metrics'],
        live: [202, { success: true }],
        quiet: [202, { success: true }],
    },
    {
        path: 'pages/api/training/log-request.js',
        imports: db => ({
            serverAuth: { getServerUserWithFallback: async () => ({ user: null, error: 'none' }) },
            supabaseServerClient: { createClient: () => db },
            apiRateLimit: limiter,
            trainingApiUtils: { withTiming() {}, withTrainingQueryTimeout: promise => promise },
        }),
        request: { method: 'POST', headers: PUBLIC_HOST, body: { ref: 'reels', vid: 'v1' } },
        stores: ['rpc:check_rate_limit_strict', 'insert:training_events'],
        live: [200, { ok: true }],
        quiet: [200, { ok: true, recorded: false }],
    },
    {
        path: 'pages/api/auth/log-client-error.js',
        imports: (db, env) => ({
            apiRateLimit: limiter,
            supabaseServerClient: { createClient: () => db },
            // The real rule, judged by the environment this route was given
            // (the route leaves the env to the rule's default, the server's own).
            crashSource: { nonProductionCrashReason: ({ url }) => nonProductionCrashReason({ url, env }) },
            expectedAuthRejections: { expectedAuthRejectionReason },
        }),
        request: { method: 'POST', headers: PUBLIC_HOST, body: { flow: 'signup_oauth_callback', message: 'server_error', code: 'server_error', url: 'https://smarter.poker/auth/callback' } },
        stores: ['insert:client_crash_log'],
        live: [200, { ok: true }],
        quiet: [200, { ok: false, reason: 'non-production-server' }],
    },
];

async function run(route, env) {
    const db = recordingDb(route.rpc);
    const loaded = await loadRoute(route.path, { imports: route.imports(db, env), globals: { process: { env } } });
    const res = fakeRes();
    await loaded.default(structuredClone(route.request), res);
    return { res, writes: db.writes };
}

for (const route of ROUTES) {
    test(`${route.path}: the production site stores the measurement`, async () => {
        const { res, writes } = await run(route, PRODUCTION);
        assert.deepEqual([res.statusCode, res.body], route.live);
        assert.deepEqual(writes, route.stores);
    });

    for (const [name, env] of NOT_PRODUCTION) {
        test(`${route.path}: ${name} holding the real key stores nothing and answers with the same status`, async () => {
            const { res, writes } = await run(route, env);
            assert.deepEqual(writes, [], 'no table write and no database function call');
            const expected = route.quietFor?.[name] || route.quiet;
            assert.deepEqual([res.statusCode, res.body], expected);
            assert.equal(res.statusCode, route.live[0], 'the page sees the same status as on the live site');
        });
    }

    test(`${route.path}: a bad report is still refused outside production`, async () => {
        const db = recordingDb(route.rpc);
        const loaded = await loadRoute(route.path, { imports: route.imports(db, NOT_PRODUCTION[1][1]), globals: { process: { env: NOT_PRODUCTION[1][1] } } });
        const res = fakeRes();
        await loaded.default({ method: 'GET', headers: PUBLIC_HOST, body: {} }, res);
        assert.equal(res.statusCode, 405, 'the gate sits after the checks, so a test still sees a refusal');
        assert.deepEqual(db.writes, []);
    });
}

test('the phone lookup keeps its invite funnel event on the production site only; the lookup and its counter run everywhere', async () => {
    const lookup = async env => {
        const db = recordingDb();
        const route = await loadRoute('pages/api/auth/lead-phone-match.js', {
            imports: {
                apiRateLimit: limiter,
                clubInvite: { isInviteCode: code => /^[A-Z0-9]{7}$/.test(code), normalizeInviteCode: raw => String(raw || '').trim().toUpperCase() },
                capiServer: { getMetaServiceSupabase: () => db },
                leadPhoneMatch: {
                    hashPhoneForLeadMatch: () => 'hash',
                    lookupLeadPrefillByPhone: async () => { db.writes.push('lookup'); return { matched: false }; },
                    LEAD_PHONE_LOOKUPS_PER_WINDOW: 10,
                    LEAD_PHONE_LOOKUP_WINDOW_SECONDS: 600,
                },
                signupPrefill: { writePrefillCookie() {} },
                signupPrefillToken: { openPrefillToken: () => null },
                signupReferralBinding: { upgradeSignupReferralOffer() {} },
            },
            globals: { process: { env } },
        });
        const res = fakeRes();
        await route.default({ method: 'POST', headers: PUBLIC_HOST, body: { phone: '+1 (702) 555-0142', inviteCode: 'ZG9YGMZ' } }, res);
        return { res, writes: db.writes };
    };
    const live = await lookup(PRODUCTION);
    assert.deepEqual([live.res.statusCode, live.res.body], [200, { matched: false }]);
    assert.deepEqual(live.writes, ['rpc:check_rate_limit_strict', 'lookup', 'insert:club_invite_funnel_events']);
    for (const [name, env] of NOT_PRODUCTION) {
        const quiet = await lookup(env);
        assert.deepEqual([quiet.res.statusCode, quiet.res.body], [200, { matched: false }], name);
        assert.deepEqual(quiet.writes, ['rpc:check_rate_limit_strict', 'lookup'], `${name}: product behaviour is exercised, the funnel event is not kept`);
    }
});

test('the refusal counter keeps a refusal on the production site only', () => {
    const counted = env => {
        resetRefusalsForTest();
        noteRefusal('/api/trivia/rum-beacon', 'write', { env, defer: null, sleep: () => new Promise(() => {}) });
        const size = pendingRefusals().size;
        resetRefusalsForTest();
        return size;
    };
    // The counter is server-only and returns at once where a `window` exists. Another file in the same
    // process may have left one behind, so take it away for this test and put it back afterwards.
    const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
    const savedWindow = globalThis.window;
    delete globalThis.window;
    try {
        assert.equal(counted(PRODUCTION), 1);
        for (const [name, env] of NOT_PRODUCTION) assert.equal(counted(env), 0, name);
    } finally {
        if (hadWindow) globalThis.window = savedWindow;
    }
});

test('one function decides, and it says production only for the live site', () => {
    assert.equal(isProductionRuntime({ VERCEL_ENV: 'production' }), true);
    for (const env of [{}, { VERCEL_ENV: 'preview' }, { VERCEL_ENV: 'development' }, { NODE_ENV: 'production' }, { CI: 'true' }, { VERCEL: '1' }, { VERCEL_ENV: 'Production' }, null]) {
        assert.equal(isProductionRuntime(env), false, JSON.stringify(env));
    }
});

test('wiring: no gated file carries its own copy of the check', () => {
    const files = [
        ...ROUTES.map(route => route.path).filter(path => !path.endsWith('log-client-error.js')),
        'pages/api/auth/lead-phone-match.js',
        'pages/api/trivia/rum-beacon.js',
        'src/lib/rateLimitRefusals.mjs',
        'src/lib/crashSource.mjs',
    ];
    for (const file of files) {
        const source = readFileSync(`${ROOT}/${file}`, 'utf8');
        assert.match(source, /import \{ isProductionRuntime \} from '[^']*isProductionRuntime\.mjs'/, `${file} asks the shared function`);
        assert.doesNotMatch(source, /VERCEL_ENV\s*[!=]==?\s*'production'/, `${file} has no inline copy`);
    }
});
