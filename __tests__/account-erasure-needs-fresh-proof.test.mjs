/**
 * Executes the real POST /api/account/delete-gdpr handler and the real
 * src/lib/accountClosureProof.mjs (helpers/route-harness.mjs and
 * helpers/api-route-vm.mjs). No network, no credentials.
 * Run: node --experimental-vm-modules --test __tests__/account-erasure-needs-fresh-proof.test.mjs
 *
 * WHY (route audit WH-D1, 2026-12-10). /api/auth/delete-account has asked for
 * fresh proof since 2026-12-08 (review finding F2.13). This second route
 * erases the same account and asked for nothing but the bearer token and
 * `confirm: true`, so a borrowed device or a copied token could anonymise the
 * profile and remove the login. Both routes now ask the same question.
 *
 * The restricted cases fail on the route before the fix:
 *   ROUTE_SOURCE_REF=<commit before the fix> node --experimental-vm-modules --test <this file>
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as recentSignInModule from '../src/lib/recentSignIn.mjs';
import { fakeRes, loadRoute } from './helpers/route-harness.mjs';
import { createRouteContext, loadModule } from './helpers/api-route-vm.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const REQUEST = '33333333-3333-4333-8333-333333333333';

function tokenSignedInSecondsAgo(seconds, sub = USER) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const amr = [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - seconds }];
  return `${part({ alg: 'HS256' })}.${part({ sub, amr })}.signature-not-checked-here`;
}

async function invoke({ token, factor = null, factorError = null, recentMfa = false, body = { confirm: true } }) {
  const calls = { rpc: [], deleted: [], mfaChecks: 0 };
  const supabase = {
    from(table) {
      if (table === 'user_mfa_factors') {
        const q = {
          select: () => q,
          eq: (column, value) => { assert.equal(column, 'user_id'); assert.equal(value, USER); return q; },
          maybeSingle: async () => ({ data: factor, error: factorError }),
        };
        return q;
      }
      return {
        delete() {
          return { eq: async () => ({ error: null }) };
        },
      };
    },
    async rpc(name, args) {
      calls.rpc.push(JSON.parse(JSON.stringify({ name, args })));
      if (name === 'fn_delete_user_gdpr') return { data: { request_id: REQUEST, user_id: USER }, error: null };
      return { data: true, error: null };
    },
    auth: { admin: { async deleteUser(id) { calls.deleted.push(id); return { error: null }; } } },
  };
  // The real rule, executed in a vm with the real recent-sign-in reader.
  const proof = await loadModule('src/lib/accountClosureProof.mjs', {
    mfaGate: {
      requireRecentMfa: async () => {
        calls.mfaChecks += 1;
        return recentMfa ? { ok: true } : { ok: false, status: 403, reason: 'Step-up confirmation required', requiresStepUp: true, maxAgeSec: 300 };
      },
    },
    recentSignIn: { ...recentSignInModule },
  }, createRouteContext({ Date, Math, JSON }));
  const route = await loadRoute('pages/api/account/delete-gdpr.js', {
    imports: {
      supabaseServerClient: { createClient: () => supabase },
      serverAuth: { getServerUserWithFallback: async () => ({ user: { id: USER }, error: null }) },
      apiRateLimit: { rateLimit: () => ({ ok: true }) },
      apiErrorHandler: { reportApiError() {} },
      accountClosureProof: { requireAccountClosureProof: proof.namespace.requireAccountClosureProof },
      earnPrivacyRows: { eraseEarnPrivacyRows: async () => ({ ok: true }) },
    },
  });
  const res = fakeRes();
  await route.default({ method: 'POST', headers: { authorization: `Bearer ${token}` }, body }, res);
  return { res, calls };
}

const erased = (calls) => calls.rpc.some((c) => c.name === 'fn_delete_user_gdpr') || calls.deleted.length > 0;

test('restricted: a token from an old sign-in, on an account with no second factor, erases nothing', async () => {
  const { res, calls } = await invoke({ token: tokenSignedInSecondsAgo(6 * 3600) });
  assert.equal(res.statusCode, 403, JSON.stringify(res.body));
  assert.equal(res.body.requiresReauth, true);
  assert.equal(erased(calls), false, 'no anonymisation and no login removal');
});

test('restricted: a token that carries no sign-in time erases nothing', async () => {
  const { res, calls } = await invoke({ token: 'not.a-readable.token' });
  assert.equal(res.statusCode, 403);
  assert.equal(erased(calls), false);
});

test('restricted: an account with a second factor needs a recent confirmation, even right after sign-in', async () => {
  const { res, calls } = await invoke({ token: tokenSignedInSecondsAgo(30), factor: { enabled: true }, recentMfa: false });
  assert.equal(res.statusCode, 403, JSON.stringify(res.body));
  assert.equal(res.body.requiresMfa, true);
  assert.equal(calls.mfaChecks, 1);
  assert.equal(erased(calls), false);
});

test('restricted: a factor record that cannot be read is "could not check", never "no factor"', async () => {
  const { res, calls } = await invoke({ token: tokenSignedInSecondsAgo(30), factorError: { message: 'timeout' } });
  assert.equal(res.statusCode, 503);
  assert.equal(erased(calls), false);
});

test('legitimate: a person who has just signed in (no second factor) can erase their account', async () => {
  const { res, calls } = await invoke({ token: tokenSignedInSecondsAgo(60) });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.success, true);
  assert.deepEqual(calls.rpc[0], { name: 'fn_delete_user_gdpr', args: { p_user_id: USER, p_requested_by: USER, p_reason: null } });
  assert.deepEqual(calls.deleted, [USER]);
});

test('legitimate: a person with a second factor and a recent confirmation can erase their account', async () => {
  const { res, calls } = await invoke({ token: tokenSignedInSecondsAgo(6 * 3600), factor: { enabled: true }, recentMfa: true });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.deepEqual(calls.deleted, [USER]);
});

test('legitimate: the confirmation flag is still asked for first', async () => {
  const { res, calls } = await invoke({ token: tokenSignedInSecondsAgo(60), body: {} });
  assert.equal(res.statusCode, 400);
  assert.equal(erased(calls), false);
});
