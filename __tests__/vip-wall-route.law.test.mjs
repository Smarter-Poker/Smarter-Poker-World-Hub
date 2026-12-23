/**
 * GET /api/store/vip-wall shows one account its own figures and nobody else's.
 * Run with: node --experimental-vm-modules --test <file>
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadRoute } from './helpers/route-harness.mjs';

async function call({ method = 'GET', headers = {}, query = {}, user = null } = {}) {
  const asked = [];
  const route = await loadRoute('pages/api/store/vip-wall.js', {
    imports: {
      apiSupabase: { getServiceSupabase: () => ({}) },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
      serverAuth: { getServerUserWithFallback: async () => (user ? { user } : { user: null, error: new Error('bad token') }) },
      apiErrorHandler: { reportApiError: () => {} },
      privateCommerceResponse: { setPrivateCommerceResponse: () => {} },
      vipWall: { visibleVipWall: () => [] },
      vipWallUsage: {
        readVipWallPrices: async () => ({ rabbit_hunt: 5 }),
        readVipWallUsage: async (_db, id) => { asked.push(id); return { rabbitHunts: 1 }; },
        readCoveredSpend: async (_db, id) => { asked.push(id); return 10; },
      },
    },
  });
  const res = { code: 0, body: null, setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  const handler = route.default || route.handler || route;
  await handler({ method, headers, query, body: { userId: 'someone-else' } }, res);
  return { ...res, asked };
}

test('a visitor gets the list and no personal figure', async () => {
  const { code, body, asked } = await call();
  assert.equal(code, 200);
  assert.equal(body.usage, null);
  assert.equal(body.coveredSpend, null);
  assert.equal(body.trial, null);
  assert.deepEqual(asked, []);
});

test('a token that does not verify is refused, not treated as a visitor', async () => {
  const { code, asked } = await call({ headers: { authorization: 'Bearer forged' } });
  assert.equal(code, 401);
  assert.deepEqual(asked, []);
});

test('the figures are the verified account\'s, whatever id the request names', async () => {
  const { code, asked } = await call({ headers: { authorization: 'Bearer good' }, query: { userId: 'someone-else' }, user: { id: 'me' } });
  assert.equal(code, 200);
  assert.deepEqual(asked, ['me', 'me']);
});

test('only GET is answered', async () => {
  assert.equal((await call({ method: 'POST' })).code, 405);
});
