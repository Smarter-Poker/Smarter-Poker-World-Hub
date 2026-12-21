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

// ── ES256: what production actually issues (2026-12-21) ─────────────────────
// The first version of this rule checked HS256 only. The project signs access
// tokens with ES256, so in production nothing was ever proven and the rule did
// nothing. Found by reading the project's published key set after the merge.
import { installSigningKeys, resetSigningKeysForTest } from '../src/lib/apiRateLimit.js';

function es256Pair(kid) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwk = { ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256', use: 'sig' };
    const sign = claims => {
        const head = b64({ alg: 'ES256', typ: 'JWT', kid });
        const body = b64(claims);
        const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
        return `${head}.${body}.${sig}`;
    };
    return { jwk, sign, privateJwk: { ...privateKey.export({ format: 'jwk' }), kid } };
}
const claimsFor = n => ({ sub: account(n), role: 'authenticated', exp: Math.floor(NOW / 1000) + 3600 });

test('an ES256 token signed by a published key is proof; any other signer is not', () => {
    resetSigningKeysForTest();
    const real = es256Pair('kid-real');
    const stranger = es256Pair('kid-real'); // same key id, different key
    assert.equal(installSigningKeys({ keys: [real.jwk] }), 1);
    assert.equal(verifiedAccountId(request('/api/x', real.sign(claimsFor(900)), '203.0.113.9')), account(900));
    assert.equal(verifiedAccountId(request('/api/x', stranger.sign(claimsFor(901)), '203.0.113.9')), null, 'signed by a key that is not published');
    assert.equal(verifiedAccountId(request('/api/x', real.sign({ ...claimsFor(902), exp: Math.floor(NOW / 1000) - 1 }), '203.0.113.9')), null, 'expired');
    assert.equal(verifiedAccountId(request('/api/x', real.sign({ role: 'anon', exp: Math.floor(NOW / 1000) + 3600 }), '203.0.113.9')), null, 'no account');
    const [h, , s] = real.sign(claimsFor(903)).split('.');
    assert.equal(verifiedAccountId(request('/api/x', `${h}.${b64(claimsFor(904))}.${s}`, '203.0.113.9')), null, 'payload swapped');
    resetSigningKeysForTest();
});

test('a key set carrying private material, or a malformed key, is not installed', () => {
    resetSigningKeysForTest();
    const pair = es256Pair('kid-private');
    assert.equal(installSigningKeys({ keys: [pair.privateJwk, { kty: 'RSA', kid: 'r' }, { kty: 'EC', crv: 'P-256', kid: 'bad', x: 'no', y: 'no' }, null] }), 0);
    assert.equal(installSigningKeys(null), 0);
    resetSigningKeysForTest();
});

test('an unknown key is asked for in the background, at most once a minute, and the request never waits', async () => {
    resetSigningKeysForTest();
    const pair = es256Pair('kid-late');
    const savedFetch = globalThis.fetch;
    const savedUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://law-fixture.supabase.co';
    const asked = [];
    let release;
    globalThis.fetch = url => { asked.push(String(url)); return new Promise(resolve => { release = () => resolve({ ok: true, json: async () => ({ keys: [pair.jwk] }) }); }); };
    try {
        const bearer = pair.sign(claimsFor(950));
        const t0 = NOW;
        assert.equal(verifiedAccountId(request('/api/x', bearer, '203.0.113.9'), t0), null, 'not proven yet, and not refused');
        assert.equal(verifiedAccountId(request('/api/x', bearer, '203.0.113.9'), t0 + 5_000), null);
        assert.deepEqual(asked, ['https://law-fixture.supabase.co/auth/v1/.well-known/jwks.json'], 'asked once, not per request');
        release();
        await new Promise(resolve => setImmediate(resolve));
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(verifiedAccountId(request('/api/x', bearer, '203.0.113.9'), t0 + 6_000), account(950), 'proven once the published keys arrived');
        assert.equal(asked.length, 1);
    } finally {
        globalThis.fetch = savedFetch;
        if (savedUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = savedUrl;
        resetSigningKeysForTest();
    }
});

test('forty ES256 players in one room each play a full Nightly round and nobody is refused', () => {
    resetSigningKeysForTest();
    const pair = es256Pair('kid-room');
    installSigningKeys({ keys: [pair.jwk] });
    const cap = trivia.NIGHTLY_PLAY_LIMIT;
    const tokens = Array.from({ length: 40 }, (_, i) => pair.sign(claimsFor(1000 + i)));
    let refused = 0;
    for (let call = 0; call < 33; call++) for (const bearer of tokens) {
        if (!rateLimit(request('/api/law/room-nightly-es256', bearer, '198.51.100.41'), cap).ok) refused += 1;
    }
    assert.equal(refused, 0);
    resetSigningKeysForTest();
});
