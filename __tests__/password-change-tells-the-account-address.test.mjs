/**
 * Review finding F2.13 (2026-12-08): a password change told nobody. The
 * emailed recovery link (/auth/reset-password) is the proof for the change;
 * POST /api/auth/password-changed-notice then mails the account's own Auth
 * address, durably capped at 3 an hour. Executes the real handler.
 * Run: node --experimental-vm-modules --test __tests__/password-change-tells-the-account-address.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRouteContext, loadModule, response, fakeSupabase, strictLimiter } from './helpers/api-route-vm.mjs';

const USER = '44444444-4444-4444-8444-444444444444';

async function call({ user = { id: USER, email: 'jwt-claim@example.com' }, authEmail = 'owner@example.com', failures = {}, limiter = strictLimiter(), method = 'POST', body } = {}) {
    const emails = [];
    const db = fakeSupabase({ failures, rpc: { check_rate_limit_strict: limiter }, authUsers: { [USER]: { id: USER, email: authEmail } } });
    const context = createRouteContext({ process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } }, Date });
    const route = await loadModule('pages/api/auth/password-changed-notice.js', {
        serverAuth: { getServerUserWithFallback: async () => (user ? { user, error: null } : { user: null, error: 'No token' }) },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: {
            applyDurableRateLimit: async (client, res, { key, max, windowSeconds }) => {
                const { data, error } = await client.rpc('check_rate_limit_strict', { p_key: key, p_limit: max, p_window_seconds: windowSeconds });
                if (error) { res.status(503).json({ success: false }); return false; }
                if (data !== true) { res.status(429).json({ success: false }); return false; }
                return true;
            },
        },
        transactionalEmail: {
            isDeliverableAddress: v => typeof v === 'string' && v.includes('@'),
            sendTransactionalEmail: async message => { emails.push(message); return { ok: true }; },
        },
    }, context);
    const res = response();
    await route.namespace.default({ method, headers: { authorization: 'Bearer t' }, body }, res);
    return { res, emails };
}

test('legitimate: a signed-in account is told at its own Auth address', async () => {
    const { res, emails } = await call();
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.sent, true);
    assert.equal(emails.length, 1);
    assert.equal(emails[0].to, 'owner@example.com');
    assert.match(emails[0].subject, /Password Was Changed/);
});

test('restricted: the address in the request body is ignored', async () => {
    const { emails } = await call({ body: { email: 'victim@example.com', to: 'victim@example.com' } });
    assert.deepEqual(emails.map(e => e.to), ['owner@example.com']);
});

test('restricted: no session, no mail', async () => {
    const { res, emails } = await call({ user: null });
    assert.equal(res.statusCode, 401);
    assert.equal(emails.length, 0);
});

test('restricted: a fourth notice in an hour is refused', async () => {
    const limiter = strictLimiter();
    for (let i = 0; i < 3; i += 1) assert.equal((await call({ limiter })).res.statusCode, 200);
    const { res, emails } = await call({ limiter });
    assert.equal(res.statusCode, 429);
    assert.equal(emails.length, 0);
});

test('restricted: an unreadable Auth record sends nothing', async () => {
    const { res, emails } = await call({ failures: { 'auth.admin': 'down' } });
    assert.equal(res.statusCode, 503);
    assert.equal(emails.length, 0);
});

test('the reset page sends the notice only after the new password is saved', () => {
    const page = readFileSync(new URL('../pages/auth/reset-password.js', import.meta.url), 'utf8');
    const save = page.indexOf('supabase.auth.updateUser({ password })');
    const thrown = page.indexOf('if (updErr) throw updErr;', save);
    const notice = page.indexOf("'/api/auth/password-changed-notice'", save);
    assert.ok(save > 0 && thrown > save && notice > thrown, 'notice follows a successful update');
});
