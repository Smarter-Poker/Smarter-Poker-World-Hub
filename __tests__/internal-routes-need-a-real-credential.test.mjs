/**
 * Internal and admin read routes need a real credential (2026-12-08).
 *
 * Review findings, each one a route that answered somebody it should not:
 *   F1.4   /api/admin/health told anyone who sent a 21-character Authorization
 *          header which secrets are configured, and made three probes per call.
 *   F1.5   /api/clawbot/status read a service-only audit table for anonymous
 *   F6.8   callers ("No auth required").
 *   F1.10  the cron secret was accepted in a query string and compared with ===.
 *   F1.7   debug routes were stopped only by NODE_ENV.
 *   F1.12  the edge sign-in gate never runs for /api/rewards and /api/vip, so
 *          those handlers are the only check there is.
 *
 * The routes are loaded unmodified and run against doubles. The restricted
 * cases fail on the code before the fix:
 *   H2_SOURCE_ROOT=<origin/main checkout> node --experimental-vm-modules --test __tests__/internal-routes-need-a-real-credential.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  ADMIN,
  ADMIN_ROUTE_SECRET,
  BASE_ENV,
  CRON_SECRET,
  OTHER,
  ROOT,
  SOURCE_ROOT,
  bearerFor,
  fakeReq,
  fakeRes,
  guardDeps,
  loadMiddleware,
  loadRoute,
  withEnv,
} from './helpers/admin-second-factor-harness.mjs';
import { _setAdminSecondFactorDepsForTests } from '../src/lib/adminSecondFactor.js';

async function withGuard(fn, deps = guardDeps()) {
  _setAdminSecondFactorDepsForTests(deps);
  try { return await fn(deps); } finally { _setAdminSecondFactorDepsForTests(null); }
}

async function run(route, req) {
  const res = fakeRes();
  await route.default(req, res);
  return res;
}

// ---------------------------------------------------------------- F1.4 health

async function loadHealth(counters) {
  return loadRoute('pages/api/admin/health.js', {
    doubles: {
      '@supabase/supabase-js': {
        createClient: () => {
          counters.db += 1;
          return {
            from: () => ({ select: () => ({ limit: () => ({ abortSignal: async () => ({ data: [], error: null }) }) }) }),
            channel: () => ({ subscribe: () => ({}), unsubscribe: async () => {} }),
            removeChannel: async () => {},
          };
        },
      },
      '../../../src/lib/commander/pushNotifications': { getOneSignalStatus: () => ({ configured: false }) },
      '../../../src/lib/emailTemplates': { getEmailStatus: () => ({ configured: false }) },
      '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
    },
  });
}

async function withNoNetwork(counters, fn) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { counters.fetch += 1; return { ok: true, status: 200, json: async () => ({ version: 'test', activeTables: 0 }) }; };
  try { return await fn(); } finally { globalThis.fetch = realFetch; }
}

test('F1.4 /api/admin/health: a junk bearer, an anonymous caller and a signed-in player get nothing (FAILS on the code before the fix)', async () => {
  await withEnv(BASE_ENV, () => withGuard(async () => {
    const counters = { db: 0, fetch: 0 };
    const route = await loadHealth(counters);
    await withNoNetwork(counters, async () => {
      const junk = await run(route, fakeReq({ method: 'GET', headers: { authorization: 'Bearer xxxxxxxxxxxxxxxxxxxxx' } }));
      assert.equal(junk.statusCode, 401);
      const anonymous = await run(route, fakeReq({ method: 'GET' }));
      assert.equal(anonymous.statusCode, 401);
      const player = await run(route, fakeReq({ method: 'GET', headers: { authorization: bearerFor(OTHER) } }));
      assert.equal(player.statusCode, 403);
      for (const res of [junk, anonymous, player]) {
        assert.equal(JSON.stringify(res.body).includes('serviceKey'), false, 'no configuration is disclosed');
        assert.equal(res.body.health, undefined);
      }
      assert.deepEqual(counters, { db: 0, fetch: 0 }, 'a refused caller triggers no probe');
    });
  }));
});

test('F1.4 /api/admin/health: a verified admin and the internal secrets still get the report', async () => {
  await withEnv(BASE_ENV, () => withGuard(async () => {
    const counters = { db: 0, fetch: 0 };
    const route = await loadHealth(counters);
    await withNoNetwork(counters, async () => {
      for (const headers of [
        { authorization: bearerFor(ADMIN) },
        { 'x-admin-secret': ADMIN_ROUTE_SECRET },
        { authorization: `Bearer ${CRON_SECRET}` },
      ]) {
        const res = await run(route, fakeReq({ method: 'GET', headers }));
        assert.ok(res.body?.health, `${Object.keys(headers)[0]} gets the report: ${JSON.stringify(res.body)}`);
        assert.ok(res.body.health.services.supabase);
      }
    });
  }));
});

// ---------------------------------------------------------------- F1.5 / F6.8 clawbot

function clawbotDoubles(counters) {
  const table = (rows) => ({
    select: () => ({
      order: () => {
        const answer = Promise.resolve({ data: rows, error: null });
        answer.limit = async () => ({ data: rows, error: null });
        return answer;
      },
    }),
  });
  return {
    doubles: {
      '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
      '../../../src/lib/clawbot': {
        CLAWBOT_VERSION: 'test',
        TASK_IDS: new Proxy({}, { get: (_t, key) => String(key).toLowerCase() }),
        getSupabase: () => ({
          from(name) {
            counters.reads.push(name);
            return table(name === 'clawbot_audit_log'
              ? [{ task_id: 'anti_abuse', action: 'scan', severity: 'info', details: { finding: 'private' }, created_at: 'now' }]
              : [{ task_id: 'orchestrator', status: 'success', last_run_at: 'now' }]);
          },
        }),
      },
    },
  };
}

test('F1.5 /api/clawbot/status: anonymous and ordinary players read nothing (FAILS on the code before the fix)', async () => {
  await withEnv(BASE_ENV, () => withGuard(async () => {
    const counters = { reads: [] };
    const route = await loadRoute('pages/api/clawbot/status.js', clawbotDoubles(counters));
    const anonymous = await run(route, fakeReq({ method: 'GET' }));
    assert.equal(anonymous.statusCode, 401);
    const player = await run(route, fakeReq({ method: 'GET', headers: { authorization: bearerFor(OTHER) } }));
    assert.equal(player.statusCode, 403);
    const inQuery = await run(route, fakeReq({ method: 'GET', query: { secret: CRON_SECRET } }));
    assert.equal(inQuery.statusCode, 401);
    assert.deepEqual(counters.reads, [], 'the service-only audit table is never read for them');
    for (const res of [anonymous, player, inQuery]) assert.equal(res.body.clawbot, undefined);
  }));
});

test('F1.5 /api/clawbot/status: an admin session or the internal secret gets the summary', async () => {
  await withEnv(BASE_ENV, () => withGuard(async () => {
    for (const headers of [{ authorization: bearerFor(ADMIN) }, { authorization: `Bearer ${CRON_SECRET}` }, { 'x-admin-secret': ADMIN_ROUTE_SECRET }]) {
      const counters = { reads: [] };
      const route = await loadRoute('pages/api/clawbot/status.js', clawbotDoubles(counters));
      const res = await run(route, fakeReq({ method: 'GET', headers }));
      assert.equal(res.statusCode, 200, JSON.stringify(res.body));
      assert.equal(res.body.clawbot.recent_activity.length, 1);
      assert.deepEqual(counters.reads.sort(), ['clawbot_audit_log', 'clawbot_task_state']);
    }
  }));
});

// ---------------------------------------------------------------- F1.10 cron secret

async function cronAuth() {
  const ns = await import(`${pathToFileURL(join(SOURCE_ROOT, 'src/utils/cron-auth.js')).href}?root=${encodeURIComponent(SOURCE_ROOT)}`);
  return ns.validateCronAuth;
}

test('F1.10 the cron secret is accepted in a header only (the query form FAILS on the code before the fix)', async () => {
  const validateCronAuth = await cronAuth();
  await withEnv(BASE_ENV, async () => {
    assert.equal(validateCronAuth(fakeReq({ query: { secret: CRON_SECRET } })), false, '?secret= is not a credential');
    assert.equal(validateCronAuth(fakeReq({ query: { secret: CRON_SECRET, key: CRON_SECRET }, headers: { authorization: 'Bearer wrong' } })), false);
    // What the dispatcher and Vercel cron send keeps working.
    assert.equal(validateCronAuth(fakeReq({ headers: { authorization: `Bearer ${CRON_SECRET}` } })), true);
    assert.equal(validateCronAuth(fakeReq({ headers: { 'x-cron-secret': CRON_SECRET } })), true);
    assert.equal(validateCronAuth(fakeReq({ headers: { authorization: `Bearer ${CRON_SECRET}x` } })), false);
    assert.equal(validateCronAuth(fakeReq({ headers: { authorization: `Bearer ${CRON_SECRET.slice(0, -1)}` } })), false);
    assert.equal(validateCronAuth(fakeReq({ headers: { authorization: CRON_SECRET } })), false, 'the Bearer scheme is required');
    assert.equal(validateCronAuth(fakeReq({})), false);
  });
  await withEnv({ ...BASE_ENV, CRON_SECRET: undefined }, async () => {
    assert.throws(() => validateCronAuth(fakeReq({ headers: { authorization: 'Bearer undefined' } })), /not configured/, 'unset is a server fault, never a pass');
    assert.throws(() => validateCronAuth(fakeReq({ query: { secret: 'undefined' } })), /not configured/);
  });
});

test('F1.10 the comparison is constant-time and the dispatcher sends the header form', () => {
  const source = readFileSync(join(ROOT, 'src/utils/cron-auth.js'), 'utf8');
  assert.match(source, /crypto\.timingSafeEqual\(/);
  assert.doesNotMatch(source, /req\.query/, 'the helper never reads the query string');
  assert.doesNotMatch(source, /=== cronSecret|=== `Bearer \$\{cronSecret\}`/);
  const dispatcher = readFileSync(join(ROOT, 'scripts/openclaw-cron-dispatcher.py'), 'utf8');
  assert.match(dispatcher, /'Authorization': f'Bearer \{secret\}'/, 'the dispatcher authenticates with the Authorization header');
  assert.doesNotMatch(dispatcher, /[?&]secret=/, 'no dispatcher job relies on the query form');
});

test('F1.10 /api/admin/purge-restricted-videos: the query key opens nothing; the header still does (FAILS on the code before the fix)', async () => {
  await withEnv({ ...BASE_ENV, NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9' }, () => withGuard(async () => {
    const counters = { clients: 0 };
    const posts = { select: () => ({ not: () => ({ order: () => ({ limit: async () => ({ data: [], error: null }) }), limit: async () => ({ data: [], error: null }) }) }) };
    // The route's own cron check is the real shared helper from this checkout.
    const { validateCronAuth } = await import(pathToFileURL(join(ROOT, 'src/utils/cron-auth.js')).href);
    const route = await loadRoute('pages/api/admin/purge-restricted-videos.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': { createClient: () => { counters.clients += 1; return { from: () => posts }; } },
        '../../../src/utils/cron-auth': { validateCronAuth },
      },
    });
    const inQuery = await run(route, fakeReq({ method: 'GET', query: { key: CRON_SECRET, confirm: 'true' } }));
    assert.equal(inQuery.statusCode, 401, 'the cron secret in ?key= is refused');
    const adminNoProof = await run(route, fakeReq({ method: 'GET', query: { key: CRON_SECRET }, headers: { authorization: bearerFor(ADMIN) } }));
    assert.equal(adminNoProof.statusCode, 403, 'a destructive GET asks a human for the second factor');
    assert.equal(counters.clients, 0, 'no database client is built for a refused caller');
    const header = await run(route, fakeReq({ method: 'GET', headers: { authorization: `Bearer ${CRON_SECRET}` } }));
    assert.notEqual(header.statusCode, 401, 'the header form is still accepted');
    assert.notEqual(header.statusCode, 403);
    assert.equal(counters.clients, 1);
  }));
});

// ---------------------------------------------------------------- F1.7 debug surfaces

const ENV_ONLY_DEBUG_ROUTES = [
  'check-article-posts', 'check-auth-uuid', 'check-notification-actors', 'check-posts-schema',
  'check-profiles-avatars', 'inspect-pio-data', 'list-profiles', 'recent-posts', 'verify-profile-schema',
];

test('F1.7 the debug routes that were stopped only by NODE_ENV now need a verified admin in every environment', async () => {
  for (const name of ENV_ONLY_DEBUG_ROUTES) {
    const source = readFileSync(join(ROOT, `pages/api/admin/${name}.js`), 'utf8');
    assert.match(source, /export default withAdminSecondFactor\(handler, \{ adminSession: 'always' \}\);/, name);
    assert.match(source, /process\.env\.NODE_ENV === ["']production["']/, `${name} keeps its production stop as well`);
  }
});

test('F1.7 /api/admin/list-profiles outside production: a stranger reads no profile; a verified admin still can (FAILS on the code before the fix)', async () => {
  await withEnv({ ...BASE_ENV, NODE_ENV: 'development', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9' }, () => withGuard(async () => {
    const counters = { reads: 0 };
    const rows = [{ id: ADMIN, username: 'a', full_name: 'A', email: 'private@example.test', role: 'admin', created_at: 'now' }];
    // Any PostgREST chain the route builds resolves to the same rows; a read is
    // counted when the chain is awaited.
    const chain = new Proxy(function () {}, {
      get(_target, key) {
        if (key === 'then') {
          return (resolve) => { counters.reads += 1; resolve({ data: rows, error: null, count: rows.length }); };
        }
        return () => chain;
      },
    });
    const route = await loadRoute('pages/api/admin/list-profiles.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': { createClient: () => ({ from: () => chain }) },
        '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
      },
    });
    for (const headers of [{}, { authorization: 'Bearer xxxxxxxxxxxxxxxxxxxxx' }, { authorization: bearerFor(OTHER) }]) {
      const res = await run(route, fakeReq({ method: 'GET', headers }));
      assert.ok([401, 403].includes(res.statusCode), `${JSON.stringify(headers)} -> ${res.statusCode}`);
      assert.equal(JSON.stringify(res.body).includes('private@example.test'), false);
    }
    assert.equal(counters.reads, 0);
    const admin = await run(route, fakeReq({ method: 'GET', headers: { authorization: bearerFor(ADMIN) } }));
    assert.equal(admin.statusCode, 200, JSON.stringify(admin.body));
    assert.ok(counters.reads >= 1);
    assert.ok(JSON.stringify(admin.body).includes('private@example.test'), 'the admin gets the listing the route always gave in development');
  }));
});

test('F1.7 dead debug routes are removed and remaining retired emergency/admin routes are pure 410 tombstones', async () => {
  const debugDir = join(ROOT, 'pages/api/debug');
  const debugFiles = existsSync(debugDir) ? readdirSync(debugDir).map((f) => `pages/api/debug/${f}`) : [];
  assert.deepEqual(debugFiles, [], 'dead pages/api/debug/* tombstones remain deleted');
  const files = [
    'pages/api/emergency/create-sports-table.js',
    'pages/api/admin/exec-sql.js',
    'pages/api/admin/emergency-cleanup.js',
  ];
  assert.ok(files.length >= 3);
  for (const file of files) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    assert.doesNotMatch(source, /\bimport\b|\brequire\(|process\.env|createClient|\.from\(|\.rpc\(|fetch\(/, `${file} touches nothing`);
    const route = await loadRoute(file);
    for (const method of ['GET', 'POST', 'DELETE']) {
      const res = await run(route, fakeReq({ method, headers: { authorization: bearerFor(ADMIN) } }));
      assert.equal(res.statusCode, 410, `${file} ${method}`);
    }
  }
});

// ---------------------------------------------------------------- F1.12 rewards and vip

function listRoutes(dir) {
  const out = [];
  for (const entry of readdirSync(join(ROOT, dir))) {
    const rel = `${dir}/${entry}`;
    if (statSync(join(ROOT, rel)).isDirectory()) out.push(...listRoutes(rel));
    else if (/\.(js|ts)$/.test(entry)) out.push(rel);
  }
  return out;
}

test('F1.12 the edge does not gate /api/rewards or /api/vip, so every handler there verifies the session itself', async () => {
  await withEnv(BASE_ENV, async () => {
    const { call } = await loadMiddleware();
    for (const path of ['/api/rewards/claim', '/api/vip/check-status']) {
      const anonymous = await call({ path, method: 'POST' });
      assert.equal(anonymous.passed, true, `${path}: the edge lets an anonymous call through; the handler is the only check`);
    }
    const preflight = await call({ path: '/api/rewards/claim', method: 'OPTIONS', headers: { origin: 'capacitor://localhost' } });
    assert.equal(preflight.status, 204, 'the native app preflight is unchanged');
  });
  const files = [...listRoutes('pages/api/rewards'), ...listRoutes('pages/api/vip')];
  assert.ok(files.length >= 19, `expected the 18 rewards routes and the vip route, found ${files.length}`);
  for (const file of files) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    assert.match(source, /auth\.getUser\(|getServerUserWithFallback\(/, `${file} verifies the session token`);
    assert.match(source, /status\(401\)/, `${file} answers 401 without a session`);
    assert.doesNotMatch(source, /req\.(query|body)\??\.(userId|user_id)\b(?![\s\S]{0,40}!==)/, `${file} takes identity from the token, not the request`);
  }
});

test('F1.12 /api/vip/check-status run for real: no token and a rejected token are both 401', async () => {
  await withEnv({ ...BASE_ENV, NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9' }, async () => {
    const counters = { db: 0 };
    const route = await loadRoute('pages/api/vip/check-status.js', {
      doubles: {
        '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: null, error: 'Invalid Token' }) },
        '../../../src/lib/supabaseServerClient': { createClient: () => ({ from: () => { counters.db += 1; throw new Error('no read without a session'); } }) },
        '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
        '../../../src/lib/rewards/awardGuard': { MIGRATION_MISSING: 'x', MIGRATION_FILE: 'y' },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
      },
    });
    const anonymous = await run(route, fakeReq({ method: 'GET' }));
    assert.equal(anonymous.statusCode, 401);
    const rejected = await run(route, fakeReq({ method: 'GET', headers: { authorization: 'Bearer xxxxxxxxxxxxxxxxxxxxx' } }));
    assert.equal(rejected.statusCode, 401);
    assert.equal(counters.db, 0);
  });
});
