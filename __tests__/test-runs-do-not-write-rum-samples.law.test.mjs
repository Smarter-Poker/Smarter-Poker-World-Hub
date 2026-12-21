/**
 * LAW: ONLY THE PRODUCTION SITE STORES A TRIVIA SPEED SAMPLE
 * (TEST-HYGIENE-PROD-WRITES-1, 2026-12-21)
 *
 * What happened: CI builds and preview deployments are given the real database
 * address and key. Their browser tests open Trivia, the page sends its speed
 * beacon, and /api/trivia/rum-beacon stored each one in trivia_rum_samples. A
 * row holds a surface name and timings only, so a test run could not be told
 * from a player and the speed figures were diluted by CI machines.
 *
 * How it got in: the route treated "a key is configured" as "this is the live
 * site". That was true until CI was given the key so pages could render.
 *
 * This drives the real route with a stand-in database and counts the inserts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { loadRoute, fakeRes } from './helpers/route-harness.mjs';

const ROUTE = 'pages/api/trivia/rum-beacon.js';

async function post(env) {
    const inserts = [];
    const route = await loadRoute(ROUTE, {
        imports: {
            apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: { max: 30, windowMs: 60_000 } } },
            requestBudget: { RUM_BEACON_LIMIT: { max: 240, windowMs: 60_000 } },
            supabaseServerClient: {
                createClient: () => ({
                    from: table => ({ insert: async row => { inserts.push({ table, row }); return { error: null }; } }),
                }),
            },
        },
        globals: { process: { env } },
    });
    const res = fakeRes();
    await route.default({
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: { surface: 'daily', lcpMs: 820, inpMs: 42, cls: 0.01 },
    }, res);
    return { res, inserts };
}

const KEYS = { NEXT_PUBLIC_SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'server-key' };

test('the production site stores the sample', async () => {
    const { res, inserts } = await post({ ...KEYS, VERCEL_ENV: 'production' });
    assert.equal(res.statusCode, 204);
    assert.equal(inserts.length, 1);
    assert.equal(inserts[0].table, 'trivia_rum_samples');
    assert.equal(inserts[0].row.surface, 'daily');
});

for (const [name, extra] of [
    ['a CI build started with next start (no VERCEL_ENV)', { CI: 'true', NODE_ENV: 'production' }],
    ['a preview deployment', { VERCEL_ENV: 'preview', NODE_ENV: 'production' }],
    ['a development server', { VERCEL_ENV: 'development' }],
]) {
    test(`${name} holding the real key answers 204 and stores nothing`, async () => {
        const { res, inserts } = await post({ ...KEYS, ...extra });
        assert.equal(res.statusCode, 204);
        assert.deepEqual(inserts, []);
    });
}
