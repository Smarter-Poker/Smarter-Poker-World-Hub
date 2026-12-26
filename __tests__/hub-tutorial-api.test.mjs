import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';

const user = { id: randomUUID(), role: 'authenticated' };

async function request({ session = { user }, method = 'POST', body = { world: 'poker' },
  allowed = true, answer = { data: true }, tour = { data: null }, countFails = false } = {}) {
  const calls = [];
  const counted = [];
  const res = response();
  res.end = () => { res.headersSent = true; };
  const db = {
    from: table => {
      if (table === 'welcome_flow_steps') return { upsert: async (row) => { counted.push({ ...row }); if (countFails) throw new Error('offline'); return {}; } };
      assert.equal(table, 'hub_feature_switches');
      return { select: () => ({ eq: () => ({ maybeSingle: async () => tour }) }) };
    },
    rpc: async (name, args) => {
      calls.push([name, { ...args }]);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
  const write = {};
  const req = { method, body, query: { userId: randomUUID(), world: 'another' } };
  const route = await loadModule('pages/api/hub/claim-tutorial.js', {
    serverAuth: { getServerUserWithFallback: (input, client) => {
      assert.equal(input, req);
      assert.equal(client, db);
      return session;
    } },
    apiSupabase: { getServiceSupabase: () => db },
    apiRateLimit: {
      LIMITS: { write },
      applyRateLimit(input, output, limit) {
        assert.equal(input, req);
        assert.equal(limit, write);
        if (!allowed) output.status(429).end();
        return allowed;
      },
    },
  }, createRouteContext());
  await route.namespace.default(req, res);
  assert.equal(res.headersSent, true);
  assert.equal(res.headers['Cache-Control'], 'private, no-store');
  return { res, calls, counted };
}

test('Only the live verified account and poker world reach the service RPC', async () => {
  for (const admitted of [true, false]) {
    const { res, calls } = await request({ body: { world: 'poker' }, answer: { data: admitted } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { admitted });
    assert.deepEqual(calls, [['claim_hub_tutorial', { p_user_id: user.id, p_world: 'poker' }]]);
  }
});

test('Guests, revoked sessions, cross-player input, throttling and invalid worlds never call the RPC', async () => {
  for (const [options, code] of [
    [{ method: 'GET' }, 405], [{ allowed: false }, 429], [{ session: {} }, 401],
    [{ session: { user, error: 'revoked' } }, 401], [{ session: { status: 503 } }, 503],
    [{ session: { user: { ...user, role: 'anon' } } }, 401],
    [{ body: { world: 'training' } }, 400], [{ body: { world: 'media' } }, 400],
    [{ body: { world: 'poker', userId: randomUUID() } }, 400], [{ body: null }, 400],
    [{ body: { world: '__proto__' } }, 400], [{ body: { world: ['poker'] } }, 400],
  ]) {
    const { res, calls } = await request(options);
    assert.equal(res.statusCode, code);
    assert.deepEqual(calls, []);
    assert.equal(res.body, undefined);
  }
});

test('An unavailable or inconsistent store never reports success or retries the write', async () => {
  for (const answer of [new Error('timeout'), { data: true, error: 'failed' }, { data: null }, { data: 'true' }]) {
    const { res, calls } = await request({ answer });
    assert.equal(res.statusCode, 503);
    assert.equal(calls.length, 1);
    assert.equal(res.body, undefined);
  }
});

test('A switched-off tour spends nobody\'s first visit, and an unreadable switch leaves it on', async () => {
  const off = await request({ tour: { data: { enabled: false } } });
  assert.equal(off.res.statusCode, 503);
  assert.deepEqual(off.calls, []);
  const unknown = await request({ tour: { data: null, error: {} } });
  assert.equal(unknown.res.statusCode, 200);
});

// Only the no-code page recorded the step until 2026-12-26, so New Player Screens
// said 2 tutorials while every referred player past the offer had been given one.
test('Every tutorial start is counted, whichever page opened it, and a lost count never costs the tutorial', async () => {
  const played = await request();
  assert.deepEqual(played.counted, [{ user_id: user.id, step: 'tutorial' }]);
  assert.deepEqual((await request({ answer: { data: false } })).counted, []);
  const { res } = await request({ countFails: true });
  assert.deepEqual(res.body, { admitted: true });
});
