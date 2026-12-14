/**
 * GUARD: __tests__/commander-tournaments-proxy-my-checkin.test.mjs
 * The player tournament proxy (pages/api/commander/tournaments/[[...path]].js)
 * carries Club Commander Phase 6's check-in route (2026-12-14):
 *   GET /:id/my-checkin and PUT /:id/my-checkin { alerts }.
 * Pins that PUT reaches ONLY /:id/my-checkin, that only Authorization and
 * Content-Type cross to Commander (never cookies or x-staff-session), that the
 * body passes through unchanged, that GET uses the read rate limit and PUT the
 * write limit, and that 404 / 401 come back unchanged.
 *
 * Run: node --experimental-vm-modules --test __tests__/commander-tournaments-proxy-my-checkin.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeRes, loadRoute } from './helpers/route-harness.mjs';

const ROUTE = 'pages/api/commander/tournaments/[[...path]].js';
const TID = '11111111-2222-3333-4444-555555555555';

async function load({ upstreamStatus = 200, upstreamBody = { success: true, data: { code: 'x' } } } = {}) {
  const calls = [];
  const limits = [];
  const route = await loadRoute(ROUTE, {
    imports: {
      apiRateLimit: {
        applyRateLimit: (_req, _res, limit) => { limits.push(limit); return true; },
        LIMITS: { read: 'READ', write: 'WRITE' },
      },
    },
    globals: {
      fetch: async (url, init) => {
        calls.push({ url, init });
        return {
          status: upstreamStatus,
          headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? 'application/json' : null) },
          text: async () => JSON.stringify(upstreamBody),
        };
      },
    },
  });
  return { handler: route.default, calls, limits };
}

const req = (method, path, { headers = {}, body, url } = {}) => ({
  method,
  query: { path },
  url: url || `/api/commander/tournaments/${path.join('/')}`,
  headers,
  body,
});

test('GET /:id/my-checkin forwards the bearer only, on the read limit', async () => {
  const { handler, calls, limits } = await load();
  const res = fakeRes();
  await handler(req('GET', [TID, 'my-checkin'], {
    headers: { authorization: 'Bearer player-token', cookie: 'sb=secret', 'x-staff-session': 'staff' },
  }), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(limits, ['READ']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://commander.smarter.poker/api/tournaments/${TID}/my-checkin`);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.body, undefined);
  assert.deepEqual(Object.keys(calls[0].init.headers).sort(), ['Authorization', 'Content-Type']);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer player-token');
});

test('PUT /:id/my-checkin passes { alerts } through unchanged, on the write limit', async () => {
  const { handler, calls, limits } = await load();
  const res = fakeRes();
  await handler(req('PUT', [TID, 'my-checkin'], {
    headers: { authorization: 'Bearer player-token', 'content-type': 'application/json', cookie: 'sb=secret' },
    body: { alerts: false },
  }), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(limits, ['WRITE']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.method, 'PUT');
  assert.equal(calls[0].init.body, JSON.stringify({ alerts: false }));
  assert.deepEqual(Object.keys(calls[0].init.headers).sort(), ['Authorization', 'Content-Type']);
});

test('PUT anywhere else answers 405 and never reaches Commander', async () => {
  const { handler, calls } = await load();
  for (const path of [[TID, 'entries'], [TID, 'my-chips'], [TID], ['my'], [], [TID, 'my-checkin', 'extra'], ['my-checkin']]) {
    const res = fakeRes();
    await handler(req('PUT', path, { headers: { authorization: 'Bearer t' }, body: { alerts: true } }), res);
    assert.equal(res.statusCode, 405, `PUT /${path.join('/')}`);
    assert.equal(res.body.error.code, 'METHOD_NOT_ALLOWED');
  }
  assert.equal(calls.length, 0);
});

test('PATCH is still refused everywhere', async () => {
  const { handler, calls } = await load();
  const res = fakeRes();
  await handler(req('PATCH', [TID, 'my-checkin'], { body: { alerts: true } }), res);
  assert.equal(res.statusCode, 405);
  assert.equal(calls.length, 0);
});

test('404 NOT_REGISTERED and 401 come back to the player unchanged', async () => {
  for (const [status, body] of [[404, { success: false, error: { code: 'NOT_REGISTERED' } }], [401, { success: false }]]) {
    const { handler } = await load({ upstreamStatus: status, upstreamBody: body });
    const res = fakeRes();
    await handler(req('GET', [TID, 'my-checkin']), res);
    assert.equal(res.statusCode, status);
    assert.deepEqual(JSON.parse(res.body), body);
  }
});
