// OWNER EMERGENCY MONEY FREEZE ROUTE (2026-12-11, incident runbook step A).
//
// pages/api/emergency/money-freeze.js is the door to
// fn_ca_emergency_money_freeze_open / _clear (Club Arena migration
// 20261211141935). Pinned here: it is exported through withAdminSecondFactor
// with NO machine credential, it calls the database with the caller's own JWT
// (never the service role), it validates action and reason before calling,
// it maps the database's refusals to their status codes, and an RPC error is
// "outcome unknown" (503), never success.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = 'pages/api/emergency/money-freeze.js';
const source = readFileSync(join(ROOT, FILE), 'utf8');
const { makeMoneyFreezeHandler } = await import(join(ROOT, FILE));
const { withAdminSecondFactor } = await import(join(ROOT, 'src/lib/adminSecondFactor.js'));

function mockRes() {
  return {
    statusCode: 0,
    body: undefined,
    headers: {},
    headersSent: false,
    writableEnded: false,
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      this.writableEnded = true;
      return this;
    },
  };
}

function fakeClient(answer) {
  const calls = [];
  return {
    calls,
    client: {
      rpc: async (fn, args) => {
        calls.push({ fn, args });
        return typeof answer === 'function' ? answer(fn, args) : answer;
      },
    },
  };
}

const req = (method, body, token = 'caller-jwt') => ({
  method,
  body,
  headers: token ? { authorization: `Bearer ${token}` } : {},
});

test('the route is exported through the admin wrapper with no machine credential and uses the caller JWT', () => {
  assert.match(source, /^export default withAdminSecondFactor\(makeMoneyFreezeHandler\(\), \{ machine: \[\] \}\);$/m);
  assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY|service_role/);
  assert.match(source, /NEXT_PUBLIC_SUPABASE_ANON_KEY/);
  assert.match(source, /Authorization: `Bearer \$\{accessToken\}`/);
  assert.doesNotMatch(source, /\.single\(\)/);
});

test('open calls the open function with the trimmed reason, as the caller', async () => {
  const f = fakeClient({ data: { ok: true, freeze_id: 'f1', already_open: false }, error: null });
  let token;
  const h = makeMoneyFreezeHandler({ clientFor: (t) => ((token = t), f.client) });
  const res = mockRes();
  await h(req('POST', { action: 'open', reason: '  service key leaked, stop money  ' }), res);
  assert.equal(token, 'caller-jwt');
  assert.deepEqual(f.calls, [{ fn: 'fn_ca_emergency_money_freeze_open', args: { p_reason: 'service key leaked, stop money' } }]);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('clear calls the clear function; GET reads the state', async () => {
  const f = fakeClient((fn) => (fn === 'fn_ca_emergency_money_freeze_active' ? { data: true, error: null } : { data: { ok: true }, error: null }));
  const h = makeMoneyFreezeHandler({ clientFor: () => f.client });
  const a = mockRes();
  await h(req('POST', { action: 'clear', reason: 'keys rotated, verified clean' }), a);
  assert.equal(a.statusCode, 200);
  const b = mockRes();
  await h(req('GET'), b);
  assert.deepEqual(b.body, { success: true, active: true });
  assert.deepEqual(f.calls.map((c) => c.fn), ['fn_ca_emergency_money_freeze_clear', 'fn_ca_emergency_money_freeze_active']);
});

test('a bad action, a short reason or no session never reaches the database', async () => {
  const f = fakeClient({ data: { ok: true }, error: null });
  const h = makeMoneyFreezeHandler({ clientFor: (t) => (t ? f.client : null) });
  for (const [r, code] of [
    [req('POST', { action: 'thaw', reason: 'long enough reason' }), 400],
    [req('POST', { action: 'open', reason: 'short' }), 400],
    [req('POST', { action: 'open', reason: 'x'.repeat(501) }), 400],
    [req('POST', { action: 'open', reason: 'long enough reason' }, null), 401],
    [req('DELETE'), 405],
  ]) {
    const res = mockRes();
    await h(r, res);
    assert.equal(res.statusCode, code);
  }
  assert.equal(f.calls.length, 0);
});

test('database refusals keep their meaning, and an RPC error is outcome-unknown', async () => {
  for (const [answer, code] of [
    [{ data: { ok: false, refused_reason: 'not_owner' }, error: null }, 403],
    [{ data: { ok: false, refused_reason: 'reason_too_short' }, error: null }, 400],
    [{ data: { ok: false, refused_reason: 'not_open' }, error: null }, 409],
    [{ data: null, error: { message: 'connection reset' } }, 503],
    [{ data: null, error: null }, 503],
  ]) {
    const f = fakeClient(answer);
    const res = mockRes();
    await makeMoneyFreezeHandler({ clientFor: () => f.client })(req('POST', { action: 'open', reason: 'long enough reason' }), res);
    assert.equal(res.statusCode, code, JSON.stringify(answer));
    assert.equal(res.body.success, false);
  }
  const f = fakeClient({ data: null, error: { message: 'x' } });
  const res = mockRes();
  await makeMoneyFreezeHandler({ clientFor: () => f.client })(req('GET'), res);
  assert.equal(res.statusCode, 503);
});

test('the wrapper refuses a non-admin, and a write without a second-factor proof', async () => {
  const f = fakeClient({ data: { ok: true }, error: null });
  const deps = (role) => ({
    env: { MFA_SIGNING_SECRET: 'x'.repeat(40), ADMIN_ROUTE_SECRET: 'y'.repeat(40) },
    now: () => Date.now(),
    getUser: async () => ({ user: { id: 'u1' } }),
    loadProfile: async () => ({ role, is_admin: false }),
    loadFactor: async () => ({ enabled: true, proof_epoch: 0 }),
  });
  const handler = makeMoneyFreezeHandler({ clientFor: () => f.client });
  const player = mockRes();
  await withAdminSecondFactor(handler, { machine: [] }, deps('player'))(req('POST', { action: 'open', reason: 'long enough reason' }), player);
  assert.equal(player.statusCode, 403);
  const noProof = mockRes();
  await withAdminSecondFactor(handler, { machine: [] }, deps('god'))(req('POST', { action: 'open', reason: 'long enough reason' }), noProof);
  assert.notEqual(noProof.statusCode, 200);
  assert.ok(noProof.statusCode >= 400);
  // A machine secret is not accepted on this route.
  const machine = mockRes();
  await withAdminSecondFactor(handler, { machine: [] }, { ...deps('god'), getUser: async () => ({ user: null }) })(
    { method: 'POST', body: { action: 'open', reason: 'long enough reason' }, headers: { 'x-admin-secret': 'y'.repeat(40) } },
    machine
  );
  assert.equal(machine.statusCode, 401);
  assert.equal(f.calls.length, 0);
});
