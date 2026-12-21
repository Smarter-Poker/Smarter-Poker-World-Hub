// LAW (2026-12-21, RATELIMIT-VERIFIED-ACCOUNT-1): a signed-in player is never
// refused because of how many OTHER signed-in players share their network.
//
// What happened: the limiter counts every request by network address as well
// as by token, with 5x headroom when a token is present. Every signed-in
// person in one card room, home game or carrier-shared address drew on that
// one allowance. At the pages' own designed paces the 14th player in a room
// was refused on Nightly Trivia and the 7th on Time Attack, each well inside
// their own cap.
//
// The rule now: a Bearer token whose signature verifies (HS256,
// SUPABASE_JWT_SECRET), is unexpired and names an account is counted by that
// account alone. Anything else is counted exactly as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { rateLimit, verifiedAccountId } from '../src/lib/apiRateLimit.js';
import * as trivia from '../src/lib/trivia/requestBudget.mjs';

const SECRET = 'law-fixture-jwt-secret-0123456789abcdef';
const NOW = Date.now();
const b64 = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
function token(claims, { secret = SECRET, alg = 'HS256' } = {}) {
    const head = b64({ alg, typ: 'JWT' });
    const body = b64(claims);
    const sig = alg === 'none' ? '' : crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
    return `${head}.${body}.${sig}`;
}
const account = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const signedIn = (n, extra = {}) => token({ sub: account(n), role: 'authenticated', exp: Math.floor(NOW / 1000) + 3600, ...extra });
const request = (path, bearer, ip) => ({ url: path, headers: { ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), 'x-real-ip': ip } });

async function withSecret(run) {
    const saved = process.env.SUPABASE_JWT_SECRET;
    process.env.SUPABASE_JWT_SECRET = SECRET;
    try { await run(); } finally {
        if (saved === undefined) delete process.env.SUPABASE_JWT_SECRET; else process.env.SUPABASE_JWT_SECRET = saved;
    }
}

test('only a signed, unexpired token naming an account is proof of who is calling', () => withSecret(() => {
    const good = signedIn(1);
    assert.equal(verifiedAccountId(request('/api/x', good, '203.0.113.1')), account(1));
    const refused = {
        'made-up text': 'x'.repeat(80),
        'wrong secret': token({ sub: account(1), role: 'authenticated', exp: Math.floor(NOW / 1000) + 3600 }, { secret: 'another-secret-another-secret-00' }),
        'expired': signedIn(1, { exp: Math.floor(NOW / 1000) - 5 }),
        'no expiry': token({ sub: account(1), role: 'authenticated' }),
        'algorithm none': token({ sub: account(1), role: 'authenticated', exp: Math.floor(NOW / 1000) + 3600 }, { alg: 'none' }),
        'the anon key (no account)': token({ role: 'anon', exp: Math.floor(NOW / 1000) + 3600 }),
        'service role (no account)': token({ role: 'service_role', exp: Math.floor(NOW / 1000) + 3600 }),
        'account is not an id': signedIn(1, { sub: 'admin' }),
        'payload swapped under a real signature': (() => { const [h, , s] = good.split('.'); return `${h}.${b64({ sub: account(2), role: 'authenticated', exp: Math.floor(NOW / 1000) + 3600 })}.${s}`; })(),
    };
    for (const [why, bearer] of Object.entries(refused)) {
        assert.equal(verifiedAccountId(request('/api/x', bearer, '203.0.113.1')), null, why);
    }
    assert.equal(verifiedAccountId(request('/api/x', null, '203.0.113.1')), null);
}));

test('with no secret configured nothing is treated as proven', () => {
    const saved = process.env.SUPABASE_JWT_SECRET;
    delete process.env.SUPABASE_JWT_SECRET;
    try {
        assert.equal(verifiedAccountId(request('/api/x', signedIn(700), '203.0.113.1')), null);
    } finally { if (saved !== undefined) process.env.SUPABASE_JWT_SECRET = saved; }
});

test('forty players in one room each play a full Nightly round and nobody is refused', () => withSecret(() => {
    const cap = trivia.NIGHTLY_PLAY_LIMIT;
    const perRound = 33; // the page's own worst case, pinned in trivia-play-is-never-throttled
    assert.ok(perRound <= cap.max);
    let refused = 0;
    for (let call = 0; call < perRound; call++) {
        for (let player = 100; player < 140; player++) {
            if (!rateLimit(request('/api/law/room-nightly', signedIn(player), '198.51.100.40'), cap).ok) refused += 1;
        }
    }
    assert.equal(refused, 0, 'before this rule the 14th player onward was refused (address allowance 5x one cap)');
}));

test('an account over its own cap is refused, wherever it calls from and however many tokens it mints', () => withSecret(() => {
    const cap = { max: 10, windowMs: 60_000 };
    let allowed = 0;
    for (let i = 0; i < 40; i++) {
        // a fresh token and a fresh address on every request
        const bearer = signedIn(200, { iat: Math.floor(NOW / 1000) + i, session_id: `s${i}` });
        if (rateLimit(request('/api/law/one-account', bearer, `198.51.100.${i + 1}`), cap).ok) allowed += 1;
    }
    assert.equal(allowed, 10);
}));

test('unproven callers are counted exactly as before: by token and by address', () => withSecret(() => {
    const cap = { max: 10, windowMs: 60_000 };
    // a new made-up token on every request: the address allowance (5x) still stops it
    let allowed = 0;
    for (let i = 0; i < 80; i++) {
        const bearer = `${'f'.repeat(50)}${String(i).padStart(30, '0')}`;
        if (rateLimit(request('/api/law/made-up', bearer, '198.51.100.77'), cap).ok) allowed += 1;
    }
    assert.equal(allowed, 50);
    // no token at all: the address cap is the route cap
    allowed = 0;
    for (let i = 0; i < 30; i++) if (rateLimit(request('/api/law/signed-out', null, '198.51.100.78'), cap).ok) allowed += 1;
    assert.equal(allowed, 10);
    // a forged token naming a real account gets no account allowance
    allowed = 0;
    const forged = token({ sub: account(300), role: 'authenticated', exp: Math.floor(NOW / 1000) + 3600 }, { secret: 'another-secret-another-secret-00' });
    for (let i = 0; i < 30; i++) if (rateLimit(request('/api/law/forged', forged, `198.51.100.${100 + i}`), cap).ok) allowed += 1;
    assert.equal(allowed, 10, 'one forged token is one token bucket, not an account');
}));

test('a proven account does not spend the allowance of signed-out callers on the same address', () => withSecret(() => {
    const cap = { max: 10, windowMs: 60_000 };
    for (let i = 0; i < 10; i++) assert.equal(rateLimit(request('/api/law/mixed', signedIn(400), '198.51.100.90'), cap).ok, true);
    for (let i = 0; i < 10; i++) assert.equal(rateLimit(request('/api/law/mixed', null, '198.51.100.90'), cap).ok, true, 'signed-out caller keeps its own cap');
    assert.equal(rateLimit(request('/api/law/mixed', null, '198.51.100.90'), cap).ok, false);
}));
