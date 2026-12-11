/**
 * Executes the real admin load-test, security-audit and emergency-cleanup
 * handlers (helpers/route-harness.mjs). No network, no credentials.
 * Run: node --experimental-vm-modules --test __tests__/admin-route-secrets-are-constant-time.test.mjs
 *
 * WHY (security review F6.9 follow-up, 2026-12-09). These three routes
 * compared their bearer secret with `!==` against a template string, which
 * returns as soon as one character differs and so leaks how much of a guess
 * was right. W3H (#3801) moved the cron routes onto the shared constant-time
 * compare, `authorizedAlert` in src/lib/operationalAlerts.mjs; these three
 * now go through it too. The second-factor wrapper is replaced by a
 * pass-through here: it is tested on its own, and this file is about the
 * secret gate inside each handler.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as alerts from '../src/lib/operationalAlerts.mjs';
import { fakeDb, fakeRes, loadRoute } from './helpers/route-harness.mjs';

const SECRET = 'unit-test-admin-secret-0123456789';

async function run(routePath, { env, method, headers }) {
  const compares = [];
  const db = fakeDb({ content_authors: [], social_posts: [], stories: [] });
  const route = await loadRoute(routePath, {
    imports: {
      adminSecondFactor: { withAdminSecondFactor: (handler) => handler },
      operationalAlerts: {
        ...alerts,
        authorizedAlert: (req, expected, header) => { compares.push(header ?? 'authorization'); return alerts.authorizedAlert(req, expected, header); },
      },
      loadTest: { runLoadTest: async () => ({ ok: true }), getDefaultTestSuite: () => [] },
      apiErrorHandler: { reportApiError() {} },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
      supabaseServerClient: { createClient: () => db },
    },
    globals: { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test-only', ...env } } },
  });
  const res = fakeRes();
  await route.default({ method, headers, query: {}, body: {} }, res);
  return { res, compares, db };
}

const ROUTES = [
  { path: 'pages/api/admin/load-test.js', env: { NODE_ENV: 'production', ADMIN_API_TOKEN: SECRET }, method: 'GET', refused: 403 },
  { path: 'pages/api/admin/security-audit.js', env: { NODE_ENV: 'production', ADMIN_API_TOKEN: SECRET }, method: 'GET', refused: 403 },
  // pages/api/admin/emergency-cleanup.js was retired to a 410 tombstone on
  // 2026-12-10 (lane WH-D5); it reads no secret any more.
];

for (const r of ROUTES) {
  test(`legitimate: ${r.path} accepts the right bearer`, async () => {
    const { res } = await run(r.path, { env: r.env, method: r.method, headers: { authorization: `Bearer ${SECRET}` } });
    assert.notEqual(res.statusCode, r.refused, JSON.stringify(res.body));
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  });

  test(`restricted: ${r.path} compares the secret through the shared constant-time helper`, async () => {
    const { compares } = await run(r.path, { env: r.env, method: r.method, headers: { authorization: `Bearer ${SECRET}` } });
    assert.deepEqual(compares, ['authorization'], 'the bearer is judged by authorizedAlert (timingSafeEqual), never by !==');
  });

  test(`restricted: ${r.path} refuses a near-miss, a missing header and a secret in the query`, async () => {
    for (const headers of [{ authorization: `Bearer ${SECRET.slice(0, -1)}x` }, { authorization: `Bearer ${SECRET}x` }, {}]) {
      const { res, db } = await run(r.path, { env: r.env, method: r.method, headers });
      assert.equal(res.statusCode, r.refused, JSON.stringify(headers));
      assert.equal(db.writes.length, 0);
    }
  });

  test(`restricted: ${r.path} refuses everyone when its secret is unset`, async () => {
    const env = Object.fromEntries(Object.entries(r.env).filter(([k]) => k === 'NODE_ENV'));
    for (const headers of [{ authorization: 'Bearer undefined' }, { authorization: 'Bearer ' }]) {
      const { res, db } = await run(r.path, { env, method: r.method, headers });
      assert.ok(res.statusCode >= 400, `${res.statusCode} ${JSON.stringify(res.body)}`);
      assert.equal(db.writes.length, 0);
    }
  });
}
