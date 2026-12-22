// LAW: the Home Games join relay tells Commander who is guessing, signed.
// HG-RELAY-CLIENT-ADDRESS-1
//
// 2026-12-21: Commander counts wrong join codes per caller in Postgres. Every
// lookup this site relays reached Commander from this site's own address, so
// 30 wrong codes from anyone on smarter.poker would have locked the lookup for
// everyone on it for 15 minutes. The relay now sends the caller's address
// (Vercel's x-real-ip, never a browser-set header), signed with a key derived
// from SUPABASE_JWT_SECRET, bound to the code and 60 seconds. Commander
// (src/lib/home-games/relayClientAddress.js there) verifies the same bytes:
// both laws pin one fixed vector.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRoute, fakeRes } from './helpers/route-harness.mjs';
import * as joinCodeRelayBudget from '../src/lib/home-games/joinCodeRelayBudget.mjs';
import * as relay from '../src/lib/commander/relayClientAddress.mjs';

const SECRET = 'test-only-relay-secret-0123456789';
const START = Date.UTC(2026, 11, 21, 18, 0, 0);
const VECTOR = 'v1.1797876000.MjAzLjAuMTEzLjk.4437fc5d2434945ef7e373835aeb77f698eff7352413f901f9cffac9c6e5320d';

test('the signature matches Commander byte for byte (fixed vector)', () => {
    assert.equal(relay.signRelayClient({ address: '203.0.113.9', code: 'ZZ0001', nowMs: START, secret: SECRET }), VECTOR);
    const req = { headers: { [relay.RELAY_CLIENT_HEADER]: VECTOR }, query: { code: 'ZZ0001' } };
    assert.equal(relay.verifiedRelayClient(req, { nowMs: START, secret: SECRET }), '203.0.113.9');
    assert.equal(relay.verifiedRelayClient({ ...req, query: { code: 'ZZ0002' } }, { nowMs: START, secret: SECRET }), null);
    assert.equal(relay.verifiedRelayClient(req, { nowMs: START + 61_000, secret: SECRET }), null);
    assert.equal(relay.signRelayClient({ address: '203.0.113.9', code: 'ZZ0001', secret: 'short' }), null);
});

async function relayOnce(headers, method = 'GET') {
    const sent = [];
    // The signer reads this process's environment; set the test key and put it back.
    const before = Object.prototype.hasOwnProperty.call(process.env, 'SUPABASE_JWT_SECRET') ? process.env.SUPABASE_JWT_SECRET : undefined;
    process.env.SUPABASE_JWT_SECRET = SECRET;
    try { return await relayWith(headers, method, sent); }
    finally { if (before === undefined) delete process.env.SUPABASE_JWT_SECRET; else process.env.SUPABASE_JWT_SECRET = before; }
}

async function relayWith(headers, method, sent) {
    const { default: handler } = await loadRoute('pages/api/commander/home-games/join/[code].js', {
        imports: {
            apiRateLimit: { applyRateLimit: () => true, verifiedAccountId: () => null },
            joinCodeRelayBudget,
            relayClientAddress: relay,
        },
        globals: {
            process: { env: { SUPABASE_JWT_SECRET: SECRET } },
            fetch: async (url, init) => {
                sent.push({ url, init });
                return { status: 404, headers: { get: () => null }, text: async () => '{"error":"Club Not Found."}' };
            },
            console,
        },
    });
    const res = fakeRes();
    await handler({ method, query: { code: 'ZZ0001' }, headers, body: {} }, res);
    return { res, sent };
}

test('the relay sends the caller address Vercel saw, signed for this code', async () => {
    const { res, sent } = await relayOnce({ 'x-real-ip': '203.0.113.9', 'x-forwarded-for': '6.6.6.6' });
    assert.equal(res.statusCode, 404, 'the upstream answer is passed through');
    assert.equal(sent.length, 1);
    const header = sent[0].init.headers[relay.RELAY_CLIENT_HEADER];
    const verified = relay.verifiedRelayClient({ headers: { [relay.RELAY_CLIENT_HEADER]: header }, query: { code: 'ZZ0001' } }, { secret: SECRET });
    assert.equal(verified, '203.0.113.9', 'the address is x-real-ip, never the browser-set x-forwarded-for');
});

test('a browser cannot pass its own signature through, and no address means no header', async () => {
    const forged = relay.signRelayClient({ address: '198.51.100.1', code: 'ZZ0001', secret: SECRET });
    const { sent } = await relayOnce({ [relay.RELAY_CLIENT_HEADER]: forged });
    assert.equal(sent[0].init.headers[relay.RELAY_CLIENT_HEADER], undefined, 'only the relay signs; a browser value is never forwarded');
});
