/**
 * LAW: A PERSONAL SIGNUP LINK PREFILLS WHAT THE LEAD ALREADY GAVE (2026-12-19, Route A)
 *
 * Meta does not pass lead-form answers through the Thank You button, so a
 * personal link per lead carries them: fn, ln, email, phone (or name).
 * Regressions this pins:
 *   - /i/<code> must forward the params; it redirects to /auth/signup and
 *     dropping them would silently lose the prefill (the redirect is the only hop).
 *   - signup fills First/Last/Email only, never overwrites typed values, and
 *     never submits; the phone goes to the verify step because signup collects none.
 *   - hostile values (markup, scripts, junk numbers) are dropped, never rendered.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    PREFILL_PHONE_TTL_MS, buildPersonalSignupLink, cleanPrefillPhone, parseSignupPrefill,
    prefillSearchParams, readPrefillPhone, rememberPrefillPhone, withSignupPrefill,
} from '../src/lib/signupPrefill.mjs';
import { buildLeadRecoverySignupUrl } from '../src/lib/meta/leadAdsWebhook.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
function memoryStore() {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test('the exact Route A parameter names parse to the signup fields', () => {
    assert.deepEqual(parseSignupPrefill({ fn: 'Jane', ln: 'Doe', email: ' Jane@Example.COM ', phone: '(512) 555-0100' }),
        { firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com', phone: '+15125550100' });
    assert.deepEqual(parseSignupPrefill({ name: 'José María López' }),
        { firstName: 'José', lastName: 'María López', email: '', phone: '' });
    assert.deepEqual(parseSignupPrefill({}), { firstName: '', lastName: '', email: '', phone: '' });
});

test('hostile or malformed values are dropped, never passed through', () => {
    const p = parseSignupPrefill({ fn: '<script>alert(1)</script>Jane', email: 'x@y', phone: '12345' });
    assert.equal(p.firstName, 'scriptalertscriptJane');
    assert.doesNotMatch(p.firstName, /[<>()]/);
    assert.equal(p.email, '');
    assert.equal(p.phone, '');
    assert.equal(cleanPrefillPhone('+447700900123'), '+447700900123');
    assert.equal(cleanPrefillPhone('15125550100'), '+15125550100');
    assert.equal(cleanPrefillPhone('+1'), '');
    assert.equal(parseSignupPrefill({ email: 'a"b@x.com' }).email, '');
});

test('the generated link keeps the invite code and all four details, and /i forwarding keeps them', () => {
    const link = buildPersonalSignupLink({ inviteCode: 'zg9ygmz', firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com', phone: '5125550100' });
    const url = new URL(link);
    assert.equal(url.pathname, '/i/ZG9YGMZ');
    assert.deepEqual(Object.fromEntries(url.searchParams), { fn: 'Jane', ln: 'Doe', email: 'jane@example.com', phone: '+15125550100' });
    assert.equal(new URL(buildPersonalSignupLink({ inviteCode: 'bad', email: 'a@b.com' })).pathname, '/auth/signup');

    const forwarded = new URL(withSignupPrefill('/auth/signup?invite=ZG9YGMZ&ref=1&redirect=%2Fhub%2Fclub-arena%2Fx', Object.fromEntries(url.searchParams)), 'https://smarter.poker');
    assert.equal(forwarded.searchParams.get('invite'), 'ZG9YGMZ');
    assert.equal(forwarded.searchParams.get('ref'), '1');
    assert.equal(forwarded.searchParams.get('fn'), 'Jane');
    assert.equal(forwarded.searchParams.get('phone'), '+15125550100');
    // Forwarding never adds unrecognized keys and never overrides an existing one.
    assert.equal(withSignupPrefill('/auth/signup?invite=A', { evil: '1', redirect: 'https://x' }), '/auth/signup?invite=A');
    assert.equal([...prefillSearchParams({ fn: 'J', redirect: '//evil' }).keys()].join(), 'fn');
});

test('the phone is held 30 minutes for the verify step, then expires', () => {
    const store = memoryStore();
    assert.equal(rememberPrefillPhone('5125550100', 1000, store), true);
    assert.equal(readPrefillPhone(1000 + 60_000, store), '+15125550100');
    assert.equal(readPrefillPhone(1000 + PREFILL_PHONE_TTL_MS + 1, store), '');
    assert.equal(store.getItem('sp-signup-prefill-phone'), null, 'expired record is removed');
    assert.equal(rememberPrefillPhone('junk', 1000, store), false);
});

test('the pages are wired: /i forwards, signup fills and keeps the phone, verify-phone fills it', () => {
    const invite = read('pages/i/[code].js');
    assert.match(invite, /signupHref: withSignupPrefill\(signupHrefForBinding\(referral\), bot \? \{\} : query\)/,
        '/i must forward prefill params (but never for link-preview bots)');

    const signup = read('pages/auth/signup.js');
    assert.match(signup, /const prefill = parseSignupPrefill\(router\.query\)/);
    assert.match(signup, /if \(prefill\.phone\) rememberPrefillPhone\(prefill\.phone\)/);
    assert.match(signup, /firstName: prev\.firstName && prev\.firstName\.trim\(\) \? prev\.firstName : \(safeFirst/,
        'a value the person already typed is never overwritten');
    assert.match(signup, /data-testid="signup-prefill-notice"/);
    assert.doesNotMatch(signup, /type="tel"/, 'signup still collects no phone');

    const verify = read('pages/hub/verify-phone.js');
    assert.match(verify, /const linked = typeof readPrefillPhone === 'function' \? readPrefillPhone\(\) : ''/);
    assert.match(verify, /setPhone\(\(current\) => current \|\| split\.localPhone\)/);
    assert.match(verify, /clearPrefillPhone\(\)/);
});

test('the lead recovery email link carries the lead first name as fn', () => {
    const url = new URL(buildLeadRecoverySignupUrl({ leadgenId: '4455667788', email: 'jane@example.com', firstName: 'Jane' }));
    assert.equal(url.searchParams.get('fn'), 'Jane');
    assert.equal(url.searchParams.get('email'), 'jane@example.com');
    assert.equal(new URL(buildLeadRecoverySignupUrl({ email: 'a@b.com' })).searchParams.has('fn'), false);
});
