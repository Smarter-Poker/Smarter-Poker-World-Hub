/**
 * PLAYER PROTECTION (2026-12-11): new-device sign-in notice, Sign Out
 * Everywhere and "Where You're Signed In".
 *
 * Executes the REAL route files and the REAL device library in a node:vm
 * context (helpers/api-route-vm.mjs). Every case fails on main, where the
 * three routes and src/lib/security/ do not exist, and passes on this branch.
 * Database side: Club Arena migration 20261211200557 (its own native proof).
 * Run: node --experimental-vm-modules --test __tests__/player-protection-sign-in-devices.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRouteContext, loadModule, response, fakeSupabase, strictLimiter } from './helpers/api-route-vm.mjs';

const ME = '0f8fad5b-d9cb-469f-a165-70867728950e';
const OTHER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const SESSION = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const TOKEN = `${b64({ alg: 'none' })}.${b64({ sub: ME, session_id: SESSION })}.sig`;
const COOKIE_ID = 'A'.repeat(43);

async function stack({ user = { id: ME, email: 'claim@example.com' }, record, limiter = strictLimiter(), signOut, failures = {}, list = [] } = {}) {
    const calls = { notices: [], emails: [], deferred: [], signOuts: [] };
    const db = fakeSupabase({
        failures,
        tables: { user_mfa_factors: [{ id: 'f1', user_id: ME, enabled: true, proof_epoch: 2 }] },
        authUsers: { [ME]: { id: ME, email: 'owner@example.com' } },
        rpc: {
            check_rate_limit_strict: limiter,
            fn_account_sign_in_device_record: record || (() => ({ data: { device_id: 'dev-1', is_new: true, notify: false, other_devices: 0 }, error: null })),
            fn_account_sign_in_device_notice_result: () => ({ data: true, error: null }),
            fn_account_sign_out_everywhere_record: () => ({ data: 1, error: null }),
            fn_account_sign_in_devices_list: () => ({ data: list, error: null }),
        },
    });
    db.auth.admin.signOut = async (jwt, scope) => {
        calls.signOuts.push({ jwt, scope });
        return signOut ? signOut(jwt, scope) : { data: null, error: null };
    };
    const context = createRouteContext({ process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } }, Date, Intl });
    const signInDevice = await loadModule('src/lib/security/signInDevice.mjs', { 'node:crypto': { default: nodeCrypto } }, context);
    const playerSessionAccess = await loadModule('src/lib/horses/playerSessionAccess.mjs', {}, context);
    const authAnomalyAlerts = {
        record2faFailureAndAlert: async () => ({ alerted: false, count: 0 }),
        recordSignOutEverywhereAndAlert: async () => ({ alerted: false, events: [] }),
        recordDeviceAccountSightingAndAlert: async () => ({ alerted: false, distinctAccounts: 0 }),
    };
    const recordSignInDevice = await loadModule('src/lib/security/recordSignInDevice.mjs', {
        signInDevice,
        playerSessionAccess,
        authAnomalyAlerts,
        notify: { notify: async (_db, args) => { calls.notices.push(args); return { ok: true, notificationId: 'n1', push: { sent: true } }; } },
        transactionalEmail: {
            isDeliverableAddress: (v) => typeof v === 'string' && v.includes('@'),
            sendTransactionalEmail: async (m) => { calls.emails.push(m); return { ok: true }; },
        },
    }, context);
    const mfaProofEpoch = await loadModule('src/lib/mfaProofEpoch.js', {}, context);
    const shared = {
        signInDevice,
        recordSignInDevice,
        mfaProofEpoch,
        authAnomalyAlerts,
        functions: { waitUntil: (p) => { calls.deferred.push(p); } },
        serverAuth: { getServerUserWithFallback: async () => (user ? { user, error: null } : { user: null, error: 'No token', status: 401 }) },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: {
            LIMITS: { read: {} },
            applyRateLimit: () => true,
            applyDurableRateLimit: async (client, res, { key, max, windowSeconds }) => {
                const { data, error } = await client.rpc('check_rate_limit_strict', { p_key: key, p_limit: max, p_window_seconds: windowSeconds });
                if (error) { res.status(503).json({ success: false }); return false; }
                if (data !== true) { res.status(429).json({ success: false }); return false; }
                return true;
            },
        },
    };
    const route = async (path, req) => {
        const mod = await loadModule(path, shared, context);
        const res = response();
        res.getHeader = (n) => res.headers[n];
        await mod.namespace.default({ method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'user-agent': UA }, body: {}, ...req }, res);
        await Promise.all(calls.deferred);
        return res;
    };
    return { db, calls, route, signInDevice: signInDevice.namespace };
}

const rpcArgs = (db, name) => db.calls.rpc.filter((c) => c.name === name).map((c) => c.args);

// ── New-device sign-in ───────────────────────────────────────────────────────
test('restricted: a signed-out caller is refused and nothing is recorded or set', async () => {
    const { db, route } = await stack({ user: null });
    const res = await route('pages/api/auth/sign-in-device.js', {});
    assert.equal(res.statusCode, 401);
    assert.equal(rpcArgs(db, 'fn_account_sign_in_device_record').length, 0);
    assert.equal(res.headers['Set-Cookie'], undefined);
});

test('a first sign-in names the browser with an HttpOnly, Secure cookie and records it for the verified caller only', async () => {
    const { db, route, calls } = await stack();
    const res = await route('pages/api/auth/sign-in-device.js', { body: { reason: 'sign_in', user_id: OTHER, userId: OTHER } });
    assert.equal(res.statusCode, 200);
    const cookie = [].concat(res.headers['Set-Cookie'])[0];
    assert.match(cookie, /^sp_device=[A-Za-z0-9_-]{43}; Path=\/; Max-Age=34560000; HttpOnly; Secure; SameSite=Lax$/);
    const [args] = rpcArgs(db, 'fn_account_sign_in_device_record');
    assert.equal(args.p_user_id, ME, 'the account is the verified caller, never the body');
    assert.match(args.p_device_key, /^[0-9a-f]{64}$/);
    assert.ok(!cookie.includes(args.p_device_key), 'the database never sees the cookie value');
    assert.equal(args.p_device_label, 'Chrome On macOS');
    assert.equal(args.p_session_id, SESSION);
    assert.equal(args.p_is_sign_in, true);
    assert.ok(!JSON.stringify(args).match(/\d+\.\d+\.\d+\.\d+/), 'no IP address is sent');
    assert.equal(calls.notices.length, 0, 'the baseline device sends no notice');
});

test('a sign-in from a new device tells the player in the bell, by push and at their own Auth address, in Central time', async () => {
    const { db, route, calls } = await stack({ record: () => ({ data: { device_id: 'dev-9', is_new: true, notify: true }, error: null }) });
    const res = await route('pages/api/auth/sign-in-device.js', { headers: { authorization: `Bearer ${TOKEN}`, 'user-agent': UA, cookie: `sp_device=${COOKIE_ID}` }, body: { email: 'attacker@example.com' } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.noticeSent, true);
    assert.equal(res.headers['Set-Cookie'], undefined, 'a browser with a device id keeps it');
    assert.equal(calls.notices.length, 1);
    const n = calls.notices[0];
    assert.equal(n.userId, ME);
    assert.equal(n.title, 'New Sign-In To Your Account');
    assert.match(n.body, /^Chrome On macOS Signed In On [A-Z][a-z]{2} \d{1,2}, \d{4} At \d{1,2}:\d{2} [AP]M C[SD]T\./);
    assert.match(n.body, /Not You\? Sign Out Everywhere/);
    assert.equal(n.url, '/hub/settings?section=account&protect=sign-out-everywhere');
    assert.ok(!/[\u2014]/.test(n.body + n.title), 'no em dash');
    assert.deepEqual(calls.emails.map((e) => e.to), ['owner@example.com'], 'mail goes to the Auth address, never the body');
    assert.match(calls.emails[0].html, /Not You\? Sign Out Everywhere/);
    const [outcome] = rpcArgs(db, 'fn_account_sign_in_device_notice_result');
    assert.deepEqual({ ...outcome, p_channels: { ...outcome.p_channels } }, { p_user_id: ME, p_device_id: 'dev-9', p_delivered: true, p_channels: { in_app: true, push: true, email: true } });
});

test('the notice runs after the response (waitUntil), so sign-in never waits for mail', async () => {
    const { route, calls } = await stack({ record: () => ({ data: { device_id: 'dev-9', is_new: true, notify: true }, error: null }) });
    await route('pages/api/auth/sign-in-device.js', {});
    assert.equal(calls.deferred.length, 1);
});

test("'seen' records a browser and never notifies", async () => {
    const { db, route } = await stack();
    await route('pages/api/auth/sign-in-device.js', { body: { reason: 'seen' } });
    assert.equal(rpcArgs(db, 'fn_account_sign_in_device_record')[0].p_is_sign_in, false);
});

test('rate limit: a 31st report in an hour is refused and records nothing', async () => {
    const limiter = strictLimiter();
    const { db, route } = await stack({ limiter });
    for (let i = 0; i < 30; i += 1) assert.equal((await route('pages/api/auth/sign-in-device.js', {})).statusCode, 200);
    const res = await route('pages/api/auth/sign-in-device.js', {});
    assert.equal(res.statusCode, 429);
    assert.equal(rpcArgs(db, 'fn_account_sign_in_device_record').length, 30);
    assert.equal(limiter.counts.get(`sign-in-device:${ME}`), 31);
});

test('one browser gives each account a different, stable key', async () => {
    const { signInDevice } = await stack();
    assert.equal(signInDevice.deviceKey(ME, COOKIE_ID), signInDevice.deviceKey(ME, COOKIE_ID));
    assert.notEqual(signInDevice.deviceKey(ME, COOKIE_ID), signInDevice.deviceKey(OTHER, COOKIE_ID));
    assert.equal(signInDevice.readDeviceId({ headers: { cookie: 'a=1; sp_device=not valid' } }), null);
    assert.equal(signInDevice.describeDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'), 'Safari On iPhone');
    assert.equal(signInDevice.describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'), 'Edge On Windows');
    assert.equal(signInDevice.describeDevice('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'), 'Chrome On Android');
});

test('a database failure answers 503 and sends no notice', async () => {
    const { route, calls } = await stack({ record: () => ({ data: null, error: { message: 'down' } }) });
    const res = await route('pages/api/auth/sign-in-device.js', {});
    assert.equal(res.statusCode, 503);
    assert.equal(calls.notices.length + calls.emails.length, 0);
});

// ── Sign Out Everywhere ──────────────────────────────────────────────────────
test('restricted: a signed-out caller cannot sign anyone out', async () => {
    const { calls, route } = await stack({ user: null });
    const res = await route('pages/api/auth/sign-out-everywhere.js', { body: { userId: ME } });
    assert.equal(res.statusCode, 401);
    assert.equal(calls.signOuts.length, 0);
});

test('Sign Out Everywhere ends every session of the verified caller only, with their own token, and is audited', async () => {
    const { db, calls, route } = await stack();
    const res = await route('pages/api/auth/sign-out-everywhere.js', { body: { userId: OTHER, user_id: OTHER, token: 'someone-elses' } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.deepEqual(calls.signOuts, [{ jwt: TOKEN, scope: 'global' }]);
    const [audit] = rpcArgs(db, 'fn_account_sign_out_everywhere_record');
    assert.equal(audit.p_user_id, ME);
    assert.equal(audit.p_outcome, 'revoked');
    assert.equal(audit.p_device_label, 'Chrome On macOS');
    assert.equal(db.tables.user_mfa_factors[0].proof_epoch, 3, 'two-factor trust is ended on every browser');
    assert.equal(res.body.proofsRevoked, true);
});

test('rate limit: a sixth Sign Out Everywhere in an hour is refused before Auth is asked', async () => {
    const { calls, route } = await stack();
    for (let i = 0; i < 5; i += 1) assert.equal((await route('pages/api/auth/sign-out-everywhere.js', {})).statusCode, 200);
    const res = await route('pages/api/auth/sign-out-everywhere.js', {});
    assert.equal(res.statusCode, 429);
    assert.equal(calls.signOuts.length, 5);
});

test('a failed global sign-out is reported, audited as failed, and never claimed', async () => {
    const { db, route } = await stack({ signOut: () => ({ data: null, error: { message: 'gotrue down', status: 500 } }) });
    const res = await route('pages/api/auth/sign-out-everywhere.js', {});
    assert.equal(res.statusCode, 502);
    assert.equal(res.body.success, false);
    assert.equal(rpcArgs(db, 'fn_account_sign_out_everywhere_record')[0].p_outcome, 'failed');
});

test('Sign Out Everywhere accepts POST only', async () => {
    const { calls, route } = await stack();
    const res = await route('pages/api/auth/sign-out-everywhere.js', { method: 'GET' });
    assert.equal(res.statusCode, 405);
    assert.equal(calls.signOuts.length, 0);
});

// ── Where You're Signed In ───────────────────────────────────────────────────
test("restricted: the device list answers a signed-out caller with 401", async () => {
    const { db, route } = await stack({ user: null });
    const res = await route('pages/api/auth/sign-in-devices.js', { method: 'GET' });
    assert.equal(res.statusCode, 401);
    assert.equal(rpcArgs(db, 'fn_account_sign_in_devices_list').length, 0);
});

test("the device list is the verified caller's, flags this browser by its cookie and never returns a key", async () => {
    const list = [{ id: 'd1', device_label: 'Chrome On macOS', first_seen_at: 'x', last_seen_at: 'y', last_sign_in_at: null, signed_in: true, this_device: true, device_key: 'f'.repeat(64) }];
    const { db, route, signInDevice } = await stack({ list });
    const res = await route('pages/api/auth/sign-in-devices.js', { method: 'GET', headers: { authorization: `Bearer ${TOKEN}`, cookie: `sp_device=${COOKIE_ID}` }, query: { userId: OTHER } });
    assert.equal(res.statusCode, 200);
    const [args] = rpcArgs(db, 'fn_account_sign_in_devices_list');
    assert.equal(args.p_user_id, ME);
    assert.equal(args.p_this_device_key, signInDevice.deviceKey(ME, COOKIE_ID));
    assert.deepEqual(res.body.devices, [{ id: 'd1', label: 'Chrome On macOS', firstSeenAt: 'x', lastSeenAt: 'y', lastSignInAt: null, signedIn: true, thisDevice: true }]);
});

// ── Wiring ───────────────────────────────────────────────────────────────────
const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('every sign-in point reports the device, fire-and-forget', () => {
    const login = src('pages/auth/login.js');
    const ok = login.indexOf('if (authError) throw authError;');
    const report = login.indexOf('reportSignInDevice(data?.session?.access_token)', ok);
    assert.ok(ok > 0 && report > ok && report < login.indexOf('needsMfaChallenge(', ok), 'password: after success, before the second factor');
    const callback = src('pages/auth/callback.js');
    assert.ok(callback.indexOf('reportSignInDevice(session.access_token)') > callback.indexOf("goLogin('No active session found."), 'callback: once a session exists');
    assert.ok(callback.indexOf('reportSignInDevice(rec?.session?.access_token)') > 0, 'callback: recovery links too');
    assert.match(src('pages/auth/signup.js'), /reportSignInDevice\(data\?\.session\?\.access_token\)/);
    assert.match(src('pages/horses/index.js'), /reportSignInDevice\(data\?\.session\?\.access_token\)/);
    assert.match(src('pages/api/auth/commander-sso.js'), /recordSignInDevice\(admin, \{[\s\S]*mint: false/);
    const client = src('src/lib/security/reportSignInDevice.js');
    assert.match(client, /keepalive: true/);
    assert.doesNotMatch(client, /await fetch/);
});

test('Settings shows the card, and a notice link only opens the confirmation', () => {
    const settings = src('pages/hub/settings.js');
    assert.match(settings, /<SignInDevicesCard[\s\S]*onSignedOutEverywhere=\{handleLogout\}/);
    assert.match(settings, /params\.get\('protect'\) === 'sign-out-everywhere'/);
    const card = src('src/components/settings/SignInDevicesCard.js');
    assert.ok(card.indexOf("'/api/auth/sign-out-everywhere'") > card.indexOf('const signOutEverywhere = async'), 'the POST lives only in the confirmed handler');
    assert.doesNotMatch(card, /#FFD700|#FFA500|gold|yellow/i, 'no yellow');
    assert.doesNotMatch(card + src('src/lib/security/signInDevice.mjs'), /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u2014]/u, 'no emoji, no em dash');
});

