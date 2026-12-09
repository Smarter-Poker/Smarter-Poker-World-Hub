/**
 * Executes the real /api/auth/mfa/check-trusted handler and the real
 * src/lib/mfaGate.js verifier in one node:vm context
 * (helpers/api-route-vm.mjs). No network, no credentials.
 * Run: node --experimental-vm-modules --test __tests__/mfa-signing-secret-has-no-fallback.test.mjs
 *
 * WHY (security review F2.11, 2026-12-09). The second-factor cookies were
 * signed and verified with MFA_SESSION_SECRET || SUPABASE_JWT_SECRET ||
 * SUPABASE_SERVICE_ROLE_KEY. With the dedicated secret unset, the cookie that
 * proves a second factor was an HMAC under the database service-role key:
 * one key serving two purposes, re-keyed silently whenever the database key
 * rotated. Now only MFA_SESSION_SECRET signs or verifies; without it the mint
 * answers 503 and sets no cookie, and the verifier refuses with 503.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import nodeCrypto from 'node:crypto';
import { createRouteContext, fakeSupabase, loadModule, response } from './helpers/api-route-vm.mjs';

const USER = 'a0000000-0000-4000-8000-000000000001';
const MFA_SECRET = 'unit-test-dedicated-mfa-secret-0123';
const SERVICE_KEY = 'unit-test-service-role-key-0123456789';
const JWT_SECRET = 'unit-test-jwt-secret-0123456789abcd';
const realProof = await import('../src/lib/adminMfaProof.js');

const sign = (secret, userId, issuedAt) => `${userId}.${issuedAt}.${nodeCrypto.createHmac('sha256', secret).update(`${userId}.${issuedAt}`).digest('hex')}`;

async function stack(env) {
  const context = createRouteContext({ process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.invalid', ...env } } });
  const shared = { crypto: { default: nodeCrypto }, adminMfaProof: { ...realProof } };
  const mfaGate = await loadModule('src/lib/mfaGate.js', shared, context);
  const db = fakeSupabase({ tables: { user_mfa_factors: [{ user_id: USER, enabled: true }] } });
  const route = await loadModule('pages/api/auth/mfa/check-trusted.js', {
    ...shared,
    mfaGate,
    supabaseServerClient: { createClient: () => db },
    serverAuth: { getServerUserWithFallback: async () => ({ user: { id: USER }, error: null }) },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { auth: {} } },
    apiErrorHandler: { reportApiError() {} },
  }, context);
  return { gate: mfaGate.namespace, checkTrusted: route.namespace.default };
}

async function checkTrusted(env, cookie) {
  const { checkTrusted: handler } = await stack(env);
  const res = response();
  await handler({ method: 'POST', headers: { authorization: 'Bearer t', cookie }, body: {} }, res);
  return res;
}

const setCookie = (res) => String(res.headers['Set-Cookie'] ?? res.headers['set-cookie'] ?? '');

test('legitimate: with MFA_SESSION_SECRET set, a trusted device gets a fresh session cookie signed with it', async () => {
  const now = Date.now();
  const res = await checkTrusted({ MFA_SESSION_SECRET: MFA_SECRET, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }, `mfa_trusted_device=${sign(MFA_SECRET, USER, now)}`);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.trusted, true);
  const minted = setCookie(res).match(/mfa_session=([^;]+)/)?.[1];
  assert.ok(minted, 'a session cookie is minted');
  const [uid, issued, sig] = minted.split('.');
  assert.equal(uid, USER);
  assert.equal(sig, nodeCrypto.createHmac('sha256', MFA_SECRET).update(`${uid}.${issued}`).digest('hex'));
});

test('legitimate: the verifier accepts a cookie signed with MFA_SESSION_SECRET', async () => {
  const { gate } = await stack({ MFA_SESSION_SECRET: MFA_SECRET });
  const out = gate.verifyMfaCookie({ headers: { cookie: `mfa_session=${sign(MFA_SECRET, USER, Date.now())}` } }, USER);
  assert.equal(out.ok, true, JSON.stringify(out));
});

for (const [name, env] of [
  ['only the service-role key', { SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }],
  ['only the JWT secret', { SUPABASE_JWT_SECRET: JWT_SECRET, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY }],
]) {
  test(`restricted: with ${name} configured, the verifier refuses a cookie signed with that key (503)`, async () => {
    const key = env.SUPABASE_JWT_SECRET || env.SUPABASE_SERVICE_ROLE_KEY;
    const { gate } = await stack(env);
    const now = Date.now();
    const session = gate.verifyMfaCookie({ headers: { cookie: `mfa_session=${sign(key, USER, now)}` } }, USER);
    assert.equal(session.ok, false, 'a cookie signed with another key is not a second factor');
    assert.equal(session.status, 503);
    const trusted = gate.verifyTrustedDevice({ headers: { cookie: `mfa_trusted_device=${sign(key, USER, now)}` } }, USER);
    assert.equal(trusted.ok, false);
  });

  test(`restricted: with ${name} configured, a device cookie signed with that key is not trusted and nothing is signed`, async () => {
    const key = env.SUPABASE_JWT_SECRET || env.SUPABASE_SERVICE_ROLE_KEY;
    const res = await checkTrusted(env, `mfa_trusted_device=${sign(key, USER, Date.now())}`);
    assert.notEqual(res.body?.trusted, true, JSON.stringify(res.body));
    assert.doesNotMatch(setCookie(res), /mfa_session=[^;]/, 'no session cookie is signed with a fallback key');
  });
}

test('restricted: a short MFA_SESSION_SECRET is not a secret', async () => {
  const { gate } = await stack({ MFA_SESSION_SECRET: 'short', SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY });
  const out = gate.verifyMfaCookie({ headers: { cookie: `mfa_session=${sign('short', USER, Date.now())}` } }, USER);
  assert.equal(out.ok, false);
  assert.equal(out.status, 503);
});
