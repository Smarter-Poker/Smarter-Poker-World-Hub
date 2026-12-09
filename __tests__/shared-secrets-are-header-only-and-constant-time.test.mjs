/**
 * Security review F6.9 (2026-12-08): shared secrets outside the admin tree
 * were taken from the query string (venue-scraper/trigger `?key=`,
 * gen-lobby-img and gen-lobby-bg `?key=`), where Vercel, CDN and proxy access
 * logs record them, and seven cron routes compared CRON_SECRET with ===/!==.
 * Now every one is header only and constant time, and an unset secret
 * refuses everyone. These cases execute the real handlers.
 * Run: node --experimental-vm-modules --test __tests__/shared-secrets-are-header-only-and-constant-time.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';

const ROOT = process.env.API_ROUTE_VM_ROOT ? resolve(process.env.API_ROUTE_VM_ROOT) + '/' : fileURLToPath(new URL('../', import.meta.url));
const SECRET = 'unit-test-shared-secret-0123456789';
const realAlerts = await import('../src/lib/operationalAlerts.mjs');

// ── venue-scraper/trigger ──────────────────────────────────────────────
async function trigger({ env = { VENUE_SCRAPER_SECRET: SECRET }, headers = {}, query = {} } = {}) {
    const context = createRouteContext({ process: { env } });
    const route = await loadModule('pages/api/venue-scraper/trigger.js', {
        crypto: nodeCrypto,
        supabaseServerClient: { createClient: () => { throw new Error('database must not be reached'); } },
        apiErrorHandler: { reportApiError() {} },
        'poker-venue-directory-snapshot.json': { default: [] },
        scraperRunOutcome: { isTotalDispatchFailure: () => false },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'GET', headers, query }, res);
    return res;
}
// Past the gate, with MANUS_API_KEY unset, the route answers 500: that is "authorized".
const passedTriggerGate = res => assert.equal(res.statusCode, 500, JSON.stringify(res.body));

test('legitimate: the scraper workflow header passes the trigger gate', async () => {
    passedTriggerGate(await trigger({ headers: { 'x-venue-scraper-key': SECRET } }));
});

test('restricted: the trigger secret in the query string is refused', async () => {
    const res = await trigger({ query: { key: SECRET } });
    assert.equal(res.statusCode, 401);
});

test('restricted: a wrong header, and any header when the secret is unset, are refused', async () => {
    assert.equal((await trigger({ headers: { 'x-venue-scraper-key': SECRET + 'x' } })).statusCode, 401);
    assert.equal((await trigger({ env: {}, headers: { 'x-venue-scraper-key': 'undefined' } })).statusCode, 401);
    assert.equal((await trigger({ env: {}, headers: {} })).statusCode, 401);
});

// ── gen-lobby-img / gen-lobby-bg ───────────────────────────────────────
async function lobby(path, { env = { LOBBY_IMAGE_GEN_KEY: SECRET }, headers = {}, query = {} } = {}) {
    const context = createRouteContext({ process: { env } });
    const route = await loadModule(path, {
        crypto: { timingSafeEqual: nodeCrypto.timingSafeEqual },
        apiErrorHandler: { reportApiError() {} },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { ai: {} } },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'GET', headers, query }, res);
    return res;
}

for (const path of ['pages/api/poker/gen-lobby-img.js', 'pages/api/poker/gen-lobby-bg.js']) {
    test(`legitimate: ${path} accepts the key in its header`, async () => {
        // Past the gate: img answers 400 (no name), bg tries the provider (network refused here).
        const res = await lobby(path, { headers: { 'x-lobby-image-key': SECRET }, query: {} });
        assert.notEqual(res.statusCode, 401);
        assert.notEqual(res.statusCode, 503);
    });

    test(`restricted: ${path} refuses the key in the query string`, async () => {
        const res = await lobby(path, { query: { key: SECRET, name: 'search' } });
        assert.equal(res.statusCode, 401);
    });

    test(`restricted: ${path} refuses everyone when its key is unset`, async () => {
        const res = await lobby(path, { env: {}, headers: { 'x-lobby-image-key': SECRET } });
        assert.equal(res.statusCode, 503);
    });
}

// ── A cron route (live-cleanup) ────────────────────────────────────────
async function liveCleanup({ env = { CRON_SECRET: SECRET }, headers = {}, query = {} } = {}) {
    const rpcCalls = [];
    const context = createRouteContext({ process: { env } });
    const route = await loadModule('pages/api/cron/live-cleanup.js', {
        'supabase-js': { createClient: () => ({ rpc: async name => { rpcCalls.push(name); return { data: 0, error: null }; } }) },
        operationalAlerts: { authorizedAlert: realAlerts.authorizedAlert },
        cronHealth: { withCronHealth: (_name, fn) => fn },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'GET', headers, query }, res);
    return { res, rpcCalls };
}

test('legitimate: the dispatcher bearer runs the cleanup', async () => {
    const { res, rpcCalls } = await liveCleanup({ headers: { authorization: `Bearer ${SECRET}` } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(rpcCalls, ['cleanup_zombie_streams']);
});

test('restricted: a wrong bearer, a query secret or an unset CRON_SECRET runs nothing', async () => {
    for (const call of [
        { headers: { authorization: `Bearer ${SECRET.slice(0, -1)}` } },
        { query: { secret: SECRET } },
        { env: {}, headers: { authorization: 'Bearer ' } },
    ]) {
        const { res, rpcCalls } = await liveCleanup(call);
        assert.ok([401, 500].includes(res.statusCode));
        assert.equal(rpcCalls.length, 0);
    }
});

// ── Every cron route compares its secret through a constant-time helper ──
test('restricted: no cron route compares CRON_SECRET with === or !==', () => {
    const dir = resolve(ROOT, 'pages/api/cron');
    const offenders = [];
    for (const file of readdirSync(dir).filter(f => f.endsWith('.js'))) {
        const src = readFileSync(resolve(dir, file), 'utf8');
        if (/(?:===|!==)\s*(?:`Bearer \$\{)?(?:process\.env\.CRON_SECRET|CRON_SECRET|cronSecret|secret)\b/.test(src)
            || /(?:process\.env\.CRON_SECRET|cronSecret)\s*(?:===|!==)/.test(src)) offenders.push(file);
    }
    assert.deepEqual(offenders, []);
});
