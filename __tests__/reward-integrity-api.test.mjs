import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';
import { snapshotFixture, syntheticCohorts } from './helpers/reward-integrity-fixture.mjs';
import * as financialIntegrity from '../src/lib/rewards/financialIntegrity.mjs';

const wraps = [];
const context = createRouteContext();
const route = await loadModule('pages/api/admin/diamond-liability.js', {
  adminSecondFactor: { withAdminSecondFactor: handler => { wraps.push(handler); return handler; }, verifiedMachineCredential: () => false },
  supabaseServerClient: { createClient: () => { throw new Error('Test must inject a service client'); } },
  serverAuth: { getServerUserWithFallback: () => { throw new Error('Test must inject authentication'); } },
  apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: 'read-limit' } },
  apiErrorHandler: { reportApiError: () => {} }, financialIntegrity,
}, context);

function harness(options = {}) {
  const calls = { rpc: [], profile: [], signals: [], auth: 0, machine: [], errors: [], clients: [] };
  const client = {
    from(table) {
      assert.equal(table, 'profiles');
      const call = { table }; calls.profile.push(call);
      const builder = {
        select(columns) { call.columns = columns; return builder; },
        eq(column, value) { call.column = column; call.value = value; return builder; },
        abortSignal(signal) { calls.signals.push(signal); return builder; },
        maybeSingle() { return options.profilePromise || Promise.resolve(options.profile || { data: { is_admin: true }, error: null }); },
      };
      return builder;
    },
    rpc(name, args) {
      calls.rpc.push({ name, args: JSON.parse(JSON.stringify(args)) });
      return { abortSignal(signal) {
        calls.signals.push(signal);
        return options.rpcPromise || Promise.resolve(options.rpcResult || { data: snapshotFixture(), error: null });
      } };
    },
  };
  const env = { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture-service-key', ...options.env };
  const handler = route.namespace.createDiamondLiabilityHandler({
    env, timeoutMs: options.timeoutMs,
    createClient: (...args) => { calls.clients.push(args); return client; },
    getUser: () => { calls.auth++; return options.authPromise || Promise.resolve(options.auth || { user: { id: 'fixture-admin' }, error: null }); },
    machineCredential: (req, kinds, suppliedEnv) => {
      calls.machine.push({ kinds: [...kinds], suppliedEnv }); return options.machine === true;
    },
    rateLimit: (req, res) => { if (options.limited) { res.status(429).json({ error: 'rate limited' }); return false; } return true; },
    reportError: (...args) => calls.errors.push(args),
  });
  const run = async (req = { method: 'GET', headers: {} }) => {
    const res = response(); await handler(req, res); return res;
  };
  return { calls, run };
}

test('the exported route retains the canonical admin second-factor gate', () => {
  assert.equal(wraps.length, 1);
  assert.equal(route.namespace.default, wraps[0]);
});

test('authorized admin reads exactly one bounded RPC with private server-side cohorts', async () => {
  const h = harness({ env: {
    REWARD_INTEGRITY_STREAK_HASHES: syntheticCohorts.p_streak_hashes.join(','),
    REWARD_INTEGRITY_MISSION_HASHES: syntheticCohorts.p_mission_hashes.join(','),
  } });
  const res = await h.run();
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Cache-Control'], 'private, no-store, max-age=0');
  assert.equal(h.calls.rpc.length, 1);
  assert.equal(h.calls.rpc[0].name, 'reward_integrity_snapshot_v1');
  assert.deepEqual(h.calls.rpc[0].args, syntheticCohorts);
  assert.deepEqual(h.calls.profile, [{ table: 'profiles', columns: 'is_admin', column: 'id', value: 'fixture-admin' }]);
  assert.equal(h.calls.signals.length, 2);
  assert.ok(h.calls.signals.every(signal => signal instanceof AbortSignal));
  assert.ok(!JSON.stringify(res.body).includes(syntheticCohorts.p_streak_hashes[0]));
  assert.equal(h.calls.clients[0][1], 'fixture-service-key');
  assert.equal(res.body.integrity.status, 'verified');
});

test('a verified canonical machine credential follows the existing machine boundary', async () => {
  const h = harness({ machine: true });
  const res = await h.run();
  assert.equal(res.statusCode, 200);
  assert.deepEqual(h.calls.machine[0].kinds, ['admin-route-secret']);
  assert.equal(h.calls.auth, 0);
  assert.equal(h.calls.profile.length, 0);
  assert.equal(h.calls.rpc.length, 1);
});

test('native historical Daily Pass debits survive API normalization after the product retires', async () => {
  const snapshot = snapshotFixture();
  snapshot.flow.debits30d = 37;
  snapshot.flow.redeemed30d = 37;
  snapshot.flow.netFlow30d = -37;
  snapshot.recirculation.leaked = 37;
  snapshot.recirculation.byType = [{ type: 'vip_daily', bucket: 'leaked', diamonds: 37 }];
  const h = harness({ rpcResult: { data: snapshot, error: null } });
  const res = await h.run();
  assert.equal(res.statusCode, 200);
  assert.equal(h.calls.rpc.length, 1);
  assert.equal(h.calls.rpc[0].name, 'reward_integrity_snapshot_v1');
  assert.equal(res.body.flow.redeemed30d, 37);
  assert.equal(res.body.flow.redeemed30dUsd, 0.37);
  assert.equal(res.body.flow.issued30d, 0);
  assert.deepEqual(res.body.recirculation.byType,
    [{ type: 'vip_daily', bucket: 'leaked', diamonds: 37, usd: 0.37 }]);
});

test('missing sessions and non-admin users cannot reach the financial aggregate', async () => {
  for (const [options, status] of [
    [{ auth: { user: null, error: 'expired' } }, 401],
    [{ auth: { user: null, error: 'down', unavailable: true } }, 503],
    [{ profile: { data: { is_admin: false }, error: null } }, 403],
    [{ profile: { data: null, error: null } }, 403],
    [{ profile: { data: { is_admin: 'true' }, error: null } }, 403],
    [{ profile: { data: { is_admin: true }, error: { message: 'permission read failed' } } }, 503],
  ]) {
    const h = harness(options); const res = await h.run();
    assert.equal(res.statusCode, status);
    assert.equal(h.calls.rpc.length, 0);
  }
});

test('method rejection, rate limiting and missing configuration stop before any DB call', async () => {
  const post = harness();
  const postRes = await post.run({ method: 'POST', headers: {} });
  assert.equal(postRes.statusCode, 405); assert.equal(postRes.headers.Allow, 'GET');
  assert.equal(post.calls.clients.length, 0);
  const limited = harness({ limited: true });
  assert.equal((await limited.run()).statusCode, 429); assert.equal(limited.calls.clients.length, 0);
  for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
    const h = harness({ env: { [key]: ' ' } });
    assert.equal((await h.run()).statusCode, 503); assert.equal(h.calls.clients.length, 0);
  }
});

test('missing migration and malformed snapshots fail closed without legacy table fallbacks or private errors', async () => {
  const malformed = snapshotFixture(); malformed.notes = [{}];
  for (const rpcResult of [
    { data: null, error: { code: 'PGRST202', message: 'private database internals' } },
    { data: null, error: null }, { data: malformed, error: null },
  ]) {
    const h = harness({ rpcResult }); const res = await h.run();
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.code, 'snapshot_unavailable');
    assert.equal(h.calls.rpc.length, 1);
    assert.equal(h.calls.profile.length, 1);
    assert.ok(!JSON.stringify(res.body).includes('private database internals'));
    assert.equal(res.body.integrity, undefined);
  }
});

test('missing incident config remains explicit unknown and malformed config makes no RPC', async () => {
  const snapshot = snapshotFixture();
  snapshot.integrity.outstandingEarned = { cases: null, diamonds: null, reviewCases: null, totalComplete: false };
  snapshot.integrity.checks.find(c => c.key === 'historical_missions').status = 'unknown';
  snapshot.integrity.checks.find(c => c.key === 'historical_missions').count = null;
  const absent = harness({ rpcResult: { data: snapshot, error: null } });
  const res = await absent.run();
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.integrity.status, 'unknown');
  assert.deepEqual(absent.calls.rpc[0].args, { p_streak_hashes: null, p_mission_hashes: null });
  const secret = 'invalid-private-selector';
  const malformed = harness({ env: { REWARD_INTEGRITY_STREAK_HASHES: secret } });
  const failed = await malformed.run();
  assert.equal(failed.statusCode, 503); assert.equal(malformed.calls.rpc.length, 0);
  assert.ok(!JSON.stringify(failed.body).includes(secret));
  assert.ok(!malformed.calls.errors[0][0].message.includes(secret));
});

test('late authentication cannot continue to permissions or the financial RPC after the deadline', async () => {
  const h = harness({ timeoutMs: 5, authPromise: delay(40).then(() => ({ user: { id: 'late-admin' }, error: null })) });
  const res = await h.run();
  assert.equal(res.statusCode, 503);
  await delay(50);
  assert.equal(h.calls.profile.length, 0); assert.equal(h.calls.rpc.length, 0);
  assert.equal(h.calls.errors[0][2].tags.route, '/api/admin/diamond-liability');
});

test('slow permission and aggregate reads are bounded and cannot overwrite the unavailable response', async () => {
  const permissions = harness({ timeoutMs: 5, profilePromise: delay(40).then(() => ({ data: { is_admin: true }, error: null })) });
  const denied = await permissions.run(); assert.equal(denied.statusCode, 503);
  await delay(50); assert.equal(permissions.calls.rpc.length, 0);
  const rpc = harness({ timeoutMs: 5, rpcPromise: delay(40).then(() => ({ data: snapshotFixture(), error: null })) });
  const unavailable = await rpc.run(); assert.equal(unavailable.statusCode, 503);
  await delay(50); assert.equal(unavailable.statusCode, 503); assert.equal(unavailable.body.integrity, undefined);
  assert.equal(rpc.calls.signals.at(-1).aborted, true);
});
