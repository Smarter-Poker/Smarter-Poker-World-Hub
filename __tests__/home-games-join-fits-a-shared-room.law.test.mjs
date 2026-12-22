// LAW (2026-12-21, HG-JOIN-FITS-A-ROOM-1): the Home Games join relay is sized
// for a room of people, counts one caller once whatever code they send, and
// never lets a made-up token open a counter of its own.
//
// Cause: the relay applied LIMITS.auth (10 a minute) to the raw request. The
// limiter names a counter by path, and the path carries the code, so ten people
// opening one invite on one Wi-Fi shared ten requests between them, while
// someone trying a new code each time was never counted twice.
//
// These tests drive the real route with the real limiter. Only the call to
// Commander is replaced.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { loadRoute, fakeRes } from './helpers/route-harness.mjs';
import * as apiRateLimit from '../src/lib/apiRateLimit.js';
import * as joinCodeRelayBudget from '../src/lib/home-games/joinCodeRelayBudget.mjs';
import * as relayClientAddress from '../src/lib/commander/relayClientAddress.mjs';

const { JOIN_RELAY_CAPS, JOIN_REQUESTS_PER_PERSON } = joinCodeRelayBudget;
const NOW = Date.UTC(2027, 0, 12, 1, 0, 0); // passed in, never the wall clock
const ROOM = '192.0.2.90';

/** The real route and limiter, with a fixed clock and empty counts before and after. */
async function withRelay(run) {
    const realNow = Date.now;
    Date.now = () => NOW;
    apiRateLimit.resetRateLimitCountsForTest();
    const upstream = [];
    try {
        const { default: handler } = await loadRoute('pages/api/commander/home-games/join/[code].js', {
            imports: { apiRateLimit, joinCodeRelayBudget, relayClientAddress },
            globals: {
                fetch: async (url, init) => {
                    upstream.push({ url, init });
                    return { status: 200, headers: { get: () => null }, text: async () => '{"status":"approved"}' };
                },
            },
        });
        const call = async ({ method = 'GET', code = 'ABC123', address = ROOM, authorization } = {}) => {
            const res = fakeRes();
            await handler({
                method, query: { code }, body: {}, url: `/api/commander/home-games/join/${code}`,
                headers: { 'x-real-ip': address, ...(authorization ? { authorization } : {}) },
            }, res);
            return res;
        };
        await run(call, upstream);
    } finally {
        Date.now = realNow;
        apiRateLimit.resetRateLimitCountsForTest();
        apiRateLimit.resetSigningKeysForTest();
    }
}

function signIn(count) {
    const kid = 'join-room-law-key';
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    apiRateLimit.resetSigningKeysForTest();
    apiRateLimit.installSigningKeys({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig' }] });
    const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');
    return Array.from({ length: count }, (_, n) => {
        const unsigned = `${b64({ alg: 'ES256', typ: 'JWT', kid })}.${b64({
            sub: `00000000-0000-4000-8000-${String(n + 1).padStart(12, '0')}`, role: 'authenticated', exp: Math.floor(NOW / 1000) + 3600,
        })}`;
        const sig = crypto.sign('sha256', Buffer.from(unsigned), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
        return `Bearer ${unsigned}.${sig}`;
    });
}

test('ten signed-out people on one Wi-Fi each look up and join one invite: nobody is refused', async () => {
    await withRelay(async (call, upstream) => {
        for (let person = 1; person <= 10; person++) {
            assert.equal((await call()).statusCode, 200, `person ${person}: lookup`);
            assert.equal((await call({ method: 'POST' })).statusCode, 200, `person ${person}: join`);
        }
        assert.equal(upstream.length, 20, 'every request reached Commander');
    });
});

test('the room cap still refuses, and a new code or a made-up token does not start a new count', async () => {
    await withRelay(async (call, upstream) => {
        const { max } = JOIN_RELAY_CAPS.roomLimit;
        for (let i = 0; i < max; i++) {
            const res = await call({ code: `CODE${i}`, authorization: `Bearer ${'f'.repeat(40)}${String(i).padStart(8, '0')}` });
            assert.equal(res.statusCode, 200, `request ${i + 1} of ${max}`);
        }
        for (const extra of [{ code: 'NEWCODE' }, { code: 'OTHER1', authorization: `Bearer ${'g'.repeat(60)}` }, { method: 'POST' }]) {
            const res = await call(extra);
            assert.equal(res.statusCode, 429, JSON.stringify(extra));
            assert.ok(Number(res.headers['retry-after']) > 0);
        }
        assert.equal(upstream.length, max, 'a refused request never reaches Commander');
        assert.equal((await call({ address: '192.0.2.91' })).statusCode, 200, 'another address is not affected');
    });
});

test('signed-in people are counted by account: a full room never shares a count, and one person past the cap is refused', async () => {
    await withRelay(async (call) => {
        const people = signIn(40);
        for (const authorization of people) {
            for (let i = 0; i < JOIN_REQUESTS_PER_PERSON; i++) {
                assert.equal((await call({ method: 'POST', authorization })).statusCode, 200);
            }
        }
        const over = await call({ method: 'POST', code: 'ANOTHER1', authorization: people[0] });
        assert.equal(over.statusCode, 429, 'one account over its own cap is refused, on any code');
    });
});

test('the counted request reads correctly over a real Node request, and never carries the code', async () => {
    const real = new http.IncomingMessage(null);
    real.url = '/api/commander/home-games/join/SECRET';
    real.headers = { 'x-real-ip': ROOM, authorization: 'Bearer made-up' };
    const signedOut = joinCodeRelayBudget.joinRelayCaller(real, null);
    assert.equal(signedOut.request.headers['x-real-ip'], ROOM);
    assert.equal(signedOut.request.headers.authorization, undefined);
    assert.equal(signedOut.limit, JOIN_RELAY_CAPS.roomLimit);
    const signedIn = joinCodeRelayBudget.joinRelayCaller(real, 'an-account');
    assert.equal(signedIn.request.headers.authorization, 'Bearer made-up');
    assert.equal(signedIn.limit, JOIN_RELAY_CAPS.limit);
    for (const { request } of [signedOut, signedIn]) assert.doesNotMatch(request.url, /SECRET/);
    assert.equal(real.url, '/api/commander/home-games/join/SECRET', 'the route still sees the real request');
});
