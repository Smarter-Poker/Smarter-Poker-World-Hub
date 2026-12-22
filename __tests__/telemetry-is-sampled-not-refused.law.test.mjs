// LAW: telemetry a page never waits on is sampled past its cap, never refused.
// RATELIMIT-SAMPLED-1
//
// 2026-12-21: the Trivia speed beacon (navigator.sendBeacon) cannot carry a
// sign-in token, so it is counted per network address: 20 tabs behind one
// address at the per-tab ceiling. At a live event with a few hundred players
// on one Wi-Fi, every beacon past that answered "too many requests", which no
// person ever sees, yet each one was recorded as a refusal a person met and
// past 100 in a batch emailed the owner a false alarm, every hour of the event.
// Past the cap a sampled request is now answered 202 "not recorded", stored
// nowhere, carries no Retry-After, and is counted under its own ":sampled"
// label, which the digest shows and the hourly alert ignores. A route that is
// not sampled still answers 429 exactly as before.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as limiter from '../src/lib/apiRateLimit.js';
import { alertWorthy, SPIKE_PER_BATCH, SAMPLED_SUFFIX } from '../src/lib/rateLimitRefusalAlert.mjs';
import { fakeRes } from './helpers/route-harness.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let serial = 0;
const request = (address) => ({ method: 'POST', url: `/api/law-sampled-${serial}`, query: {}, headers: { 'x-real-ip': address } });

test('past the cap a sampled request is answered 202, not stored, and told nothing to wait for', () => {
    serial += 1;
    const address = '203.0.113.201';
    for (let i = 0; i < 5; i += 1) {
        assert.equal(limiter.applyRateLimit(request(address), fakeRes(), { max: 5, windowMs: 60_000, sampled: true }), true);
    }
    const over = fakeRes();
    assert.equal(limiter.applyRateLimit(request(address), over, { max: 5, windowMs: 60_000, sampled: true }), false, 'the handler stops: nothing is stored');
    assert.equal(over.statusCode, 202);
    assert.deepEqual(over.body, { ok: true, recorded: false, sampled: true });
    assert.equal(over.getHeader('retry-after'), undefined);
});

test('a route that is not sampled is still refused 429 with a wait', () => {
    serial += 1;
    const address = '203.0.113.202';
    for (let i = 0; i < 5; i += 1) limiter.applyRateLimit(request(address), fakeRes(), { max: 5, windowMs: 60_000 });
    const over = fakeRes();
    assert.equal(limiter.applyRateLimit(request(address), over, { max: 5, windowMs: 60_000 }), false);
    assert.equal(over.statusCode, 429);
    assert.ok(Number(over.getHeader('retry-after')) > 0);
});

test('the hourly alert ignores sampled rows and still fires for real refusals', () => {
    const rows = [
        { route: '/api/trivia/rum-beacon', cap: `240/60000${SAMPLED_SUFFIX}`, n: 5_000 },
        { route: '/api/messenger/send-message', cap: '30/60000', n: SPIKE_PER_BATCH },
        { route: 'unavailable:promo', cap: 'counter-unreadable', n: 1 },
    ];
    assert.deepEqual(alertWorthy(rows).map((r) => r.route), ['unavailable:promo', '/api/messenger/send-message']);
});

test('wiring: the limiter labels sampled refusals, and the beacon route asks to be sampled', () => {
    assert.match(read('src/lib/apiRateLimit.js'), /\$\{sampled \? ':sampled' : ''\}/);
    assert.match(read('pages/api/trivia/rum-beacon.js'), /scope: 'trivia-rum-beacon', sampled: true/);
});
