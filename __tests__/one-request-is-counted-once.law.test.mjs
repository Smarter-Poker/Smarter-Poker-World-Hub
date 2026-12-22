// ONE-REQUEST-IS-COUNTED-ONCE-1
//
// A request is counted by one in-memory limiter, once. Found 2026-12-21
// (docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md, "Double counters"):
//
// - /api/rg/limits counted every save twice in the SAME counter: LIMITS.write
//   (30 a minute) for writes, then rateLimit({ max: 30, windowMs: 60_000 })
//   for every method. The limiter names a counter by path and cap, so both
//   calls bumped one count and the 16th save of a minute was refused. A
//   person setting responsible-gaming limits was told "Too many requests" at
//   half the stated allowance.
// - /api/pwa/prompt-status and /api/notifications/prompt-status counted each
//   write in the shared limiter (30 a minute) and again in a hand-made
//   per-address counter (10 a minute, read from the leftmost forwarded
//   address). The hand-made one refused first: people on one network were
//   refused at 10, while anyone could walk past it with a made-up header.
//
// This drives the real routes through the route harness with the real limiter.
// Durable (database) counters are not in scope: they exist to count across
// servers and are meant to sit beside the in-memory one.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRoute, fakeRes } from './helpers/route-harness.mjs';
import * as realLimiter from '../src/lib/apiRateLimit.js';

const ADDRESS = '203.0.113.7';
const req = (method, url, extra = {}) => ({
    method, url, query: {}, body: {}, socket: { remoteAddress: ADDRESS },
    headers: { 'x-real-ip': ADDRESS, 'x-forwarded-for': ADDRESS, ...extra },
});
const noDatabase = {
    createClient: () => ({
        from() { throw new Error('no database in this test'); },
        auth: { getUser: async () => ({ data: { user: null }, error: new Error('no session') }) },
    }),
};
const imports = {
    apiRateLimit: realLimiter,
    supabaseServerClient: noDatabase,
    apiErrorHandler: { reportApiError: () => {} },
};

async function send(handler, make, times) {
    const codes = [];
    for (let i = 0; i < times; i++) {
        const res = fakeRes();
        await handler(make(), res);
        codes.push(res.statusCode);
    }
    return codes;
}

test('a responsible-gaming save is counted once: 30 a minute, not 15', async (t) => {
    realLimiter.resetRateLimitCountsForTest();
    t.after(() => realLimiter.resetRateLimitCountsForTest());
    const { default: handler } = await loadRoute('pages/api/rg/limits.js', { imports });
    // Signed out on purpose: each allowed request stops at the sign-in check (401)
    // after the limiter has counted it, so the only 429 is the limiter's own.
    const codes = await send(handler, () => req('POST', '/api/rg/limits'), 31);
    assert.deepEqual(codes.slice(0, 30).filter((c) => c === 429), [], `refused inside the stated 30 a minute at call ${codes.indexOf(429) + 1}`);
    assert.equal(codes[30], 429, 'the 31st save in a minute is still refused');
});

for (const route of ['pages/api/pwa/prompt-status.js', 'pages/api/notifications/prompt-status.js']) {
    test(`${route}: a recorded prompt outcome is counted once, at the shared limiter's 30`, async (t) => {
        realLimiter.resetRateLimitCountsForTest();
        t.after(() => realLimiter.resetRateLimitCountsForTest());
        const { default: handler } = await loadRoute(route, { imports, globals: { setInterval: () => ({ unref() {} }) } });
        const url = `/${route.replace(/^pages\//, '').replace(/\.js$/, '')}`;
        const codes = await send(handler, () => ({ ...req('POST', url), body: { action: 'dismissed' } }), 31);
        assert.deepEqual(codes.slice(0, 30).filter((c) => c === 429), [], `refused inside the shared 30 a minute at call ${codes.indexOf(429) + 1}`);
        assert.equal(codes[30], 429, 'the 31st write in a minute is still refused');
        // A made-up forwarded address does not open a new allowance.
        const spoofed = await send(handler, () => ({ ...req('POST', url, { 'x-forwarded-for': `198.51.100.23, ${ADDRESS}` }), body: { action: 'dismissed' } }), 1);
        assert.deepEqual(spoofed, [429]);
    });
}
