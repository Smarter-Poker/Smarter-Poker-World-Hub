/**
 * LAW: A PERSONAL SIGNUP LINK PREFILLS WHAT THE LEAD ALREADY GAVE (2026-12-19, Route A)
 *
 * Meta does not pass lead-form answers through the Thank You button, so a
 * personal link per lead carries them: fn, ln, email, phone (or name).
 * Regressions this pins:
 *   - A lead's details never stay in a rendered page address. The Meta pixel,
 *     PostHog and the pagehide PageView beacon all read location.href, so a page
 *     that renders with ?email=&phone= sends them to third parties. /i/<code> and
 *     /auth/signup move them into a 10-minute HttpOnly cookie and redirect clean
 *     on the server, before any script runs.
 *   - signup fills First/Last/Email only, never overwrites typed values, and
 *     never submits; the phone goes to the verify step because signup collects none.
 *   - hostile values (markup, scripts, junk numbers, tampered cookies) are dropped.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    PREFILL_COOKIE, PREFILL_PHONE_TTL_MS, buildPersonalSignupLink, cleanPrefillPhone, hasPrefillParams, parseSignupPrefill,
    prefillSearchParams, readPrefillPhone, rememberPrefillPhone, searchWithoutPrefill, takePrefillCookie, writePrefillCookie,
} from '../src/lib/signupPrefill.mjs';
import { buildLeadRecoverySignupUrl } from '../src/lib/meta/leadAdsWebhook.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
function memoryStore() {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
function fakeRes() {
    const h = new Map();
    return { setHeader: (k, v) => h.set(k, v), getHeader: (k) => h.get(k), cookies: () => [].concat(h.get('Set-Cookie') || []) };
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
    assert.doesNotMatch(p.firstName, /[<>()/]/);
    assert.equal(p.email, '');
    assert.equal(p.phone, '');
    assert.equal(cleanPrefillPhone('+447700900123'), '+447700900123');
    assert.equal(cleanPrefillPhone('15125550100'), '+15125550100');
    assert.equal(cleanPrefillPhone('+1'), '');
    assert.equal(parseSignupPrefill({ email: 'a"b@x.com' }).email, '');
});

test('the generated link keeps the invite code and all four details', () => {
    const url = new URL(buildPersonalSignupLink({ inviteCode: 'zg9ygmz', firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com', phone: '5125550100' }));
    assert.equal(url.pathname, '/i/ZG9YGMZ');
    assert.deepEqual(Object.fromEntries(url.searchParams), { fn: 'Jane', ln: 'Doe', email: 'jane@example.com', phone: '+15125550100' });
    assert.equal(new URL(buildPersonalSignupLink({ inviteCode: 'bad', email: 'a@b.com' })).pathname, '/auth/signup');
    assert.equal([...prefillSearchParams({ fn: 'J', redirect: '//evil' }).keys()].join(), 'fn');
});

test("a lead's details never stay in a page address: moved to a one-read HttpOnly cookie, query stripped", () => {
    const query = { code: 'ZG9YGMZ', fn: 'Jane', ln: 'Doe', email: 'jane@example.com', phone: '5125550100', utm_source: 'sms', first_name: 'x' };
    assert.equal(hasPrefillParams(query), true);
    assert.equal(hasPrefillParams({ invite: 'A', utm_source: 'sms' }), false);
    assert.equal(searchWithoutPrefill(query, ['code']), '?utm_source=sms', 'every detail key and the route param are removed');
    assert.equal(searchWithoutPrefill({ email: 'a@b.com' }), '');

    const res = fakeRes();
    assert.equal(writePrefillCookie(res, query, true), true);
    const [cookie] = res.cookies();
    assert.match(cookie, new RegExp(`^${PREFILL_COOKIE}=`));
    for (const attr of [/HttpOnly/, /Path=\/auth\/signup/, /Max-Age=600/, /Secure/, /SameSite=Lax/]) assert.match(cookie, attr);
    assert.doesNotMatch(cookie, /jane@example\.com/, 'the cookie value is URL-encoded, never raw');

    const res2 = fakeRes();
    const got = takePrefillCookie({ headers: { cookie: `other=1; ${cookie.split(';')[0]}` } }, res2, true);
    assert.deepEqual(got, { firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com', phone: '+15125550100' });
    assert.match(res2.cookies()[0], /Max-Age=0/, 'read once, then cleared');

    assert.equal(writePrefillCookie(fakeRes(), { email: 'not-an-email', phone: '12' }), false, 'invalid-only writes nothing');
    const tampered = encodeURIComponent(JSON.stringify({ firstName: '<>', email: 'a"b@x.com', phone: '1' }));
    assert.equal(takePrefillCookie({ headers: { cookie: `${PREFILL_COOKIE}=${tampered}` } }, fakeRes()), null, 'a tampered cookie is re-sanitized to nothing');
    assert.equal(takePrefillCookie({ headers: { cookie: `${PREFILL_COOKIE}=%E0%A4%A` } }, fakeRes()), null, 'a malformed cookie never throws');
    assert.equal(takePrefillCookie({ headers: {} }, fakeRes()), null);
});

test('the phone is held 30 minutes for the verify step, then expires', () => {
    const store = memoryStore();
    assert.equal(rememberPrefillPhone('5125550100', 1000, store), true);
    assert.equal(readPrefillPhone(1000 + 60_000, store), '+15125550100');
    assert.equal(readPrefillPhone(1000 + PREFILL_PHONE_TTL_MS + 1, store), '');
    assert.equal(store.getItem('sp-signup-prefill-phone'), null, 'expired record is removed');
    assert.equal(rememberPrefillPhone('junk', 1000, store), false);
});

test('the pages are wired: /i and signup redirect clean, signup fills from the cookie, verify-phone fills the phone', () => {
    const invite = read('pages/i/[code].js');
    const redirectIdx = invite.indexOf('if (!bot && hasPrefillParams(query))');
    assert.ok(redirectIdx > 0 && redirectIdx < invite.indexOf('resolveInviteServer(code'),
        '/i must strip details for human browsers before resolving or counting the click, while bots render the OG card directly');
    assert.match(invite, /writePrefillCookie\(res, query, undefined, decrypted\)/, 'only non-bot browsers receive the prefill cookie');
    assert.match(invite, /destination: `\/i\/\$\{code\}\$\{searchWithoutPrefill\(query, \['code'\]\)\}`/);
    assert.doesNotMatch(invite, /withSignupPrefill/, 'details are never forwarded in a URL');

    const signup = read('pages/auth/signup.js');
    const gssp = signup.slice(signup.indexOf('export async function getServerSideProps'), signup.indexOf('export default function SignUpPage'));
    assert.ok(gssp.indexOf('hasPrefillParams(query') >= 0 && gssp.indexOf('hasPrefillParams(query') < gssp.indexOf('readOrPromoteSignupReferral'),
        'signup strips before any other work');
    assert.match(gssp, /destination: `\/auth\/signup\$\{searchWithoutPrefill\(query\)\}`/);
    assert.match(gssp, /const initialPrefill = takePrefillCookie\(req, res\)/);
    assert.match(signup, /const prefill = initialPrefill \|\| \{/);
    assert.doesNotMatch(signup, /parseSignupPrefill\(router\.query\)/, 'the client never reads details from its own URL');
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
