/**
 * Executes real handlers (helpers/route-harness.mjs) and reads the server
 * source. No network, no credentials.
 * Run: node --experimental-vm-modules --test __tests__/shared-secret-compares-go-through-the-constant-time-helper.test.mjs
 *
 * WHY (security review F6.9 and F1.10 leftovers, 2026-12-10). After the cron
 * and admin routes moved to the shared constant-time compare, forty-odd
 * other server files still judged CRON_SECRET, ADMIN_ROUTE_SECRET,
 * ADMIN_API_KEY, KYC_WEBHOOK_SECRET, ENGINE_INTERNAL_SECRET and the indexing
 * secrets with `===`, `!==` or `Array.includes`, which answer sooner the
 * earlier a guess goes wrong. Every one now goes through `authorizedAlert` or
 * `secretMatches` in src/lib/operationalAlerts.mjs (timingSafeEqual), and an
 * unset secret still refuses everyone.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as alerts from '../src/lib/operationalAlerts.mjs';
import { ROOT, fakeDb, fakeRes, loadRoute } from './helpers/route-harness.mjs';

const SECRET = 'unit-test-shared-secret-0123456789';

// ── The helper itself ──────────────────────────────────────────────────────
test('secretMatches: equal strings match; anything else, and an unset secret, refuse', () => {
  assert.equal(typeof alerts.secretMatches, 'function');
  assert.equal(alerts.secretMatches(SECRET, SECRET), true);
  assert.equal(alerts.secretMatches(SECRET.slice(0, -1) + 'x', SECRET), false);
  assert.equal(alerts.secretMatches(SECRET + 'x', SECRET), false);
  for (const supplied of [undefined, null, '', 'undefined', ['a'], { a: 1 }, 0]) {
    assert.equal(alerts.secretMatches(supplied, SECRET), false, String(supplied));
    assert.equal(alerts.secretMatches(supplied, undefined), false, String(supplied));
    assert.equal(alerts.secretMatches(supplied, ''), false, String(supplied));
  }
  assert.equal(alerts.secretMatches('undefined', undefined), false);
});

// ── Real handlers ──────────────────────────────────────────────────────────
async function run(routePath, { env = {}, method = 'GET', headers = {}, body = {}, query = {} }) {
  const compares = [];
  const db = fakeDb({ user_pwa_alerts: [], tracked_videos: [], clubs: [] });
  const spy = (name) => (...args) => { compares.push(name); return alerts[name]?.(...args); };
  const route = await loadRoute(routePath, {
    imports: {
      operationalAlerts: { ...alerts, authorizedAlert: spy('authorizedAlert'), secretMatches: spy('secretMatches') },
      supabaseServerClient: { createClient: () => db },
      apiErrorHandler: { reportApiError() {} },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
      'onesignal-server': { sendPushNotification: async () => ({}) },
      'venue-dedup': { normalizeForMatch: (v) => v, resolveVenueName: (v) => v },
      adminSecondFactor: { withAdminSecondFactor: (handler) => handler },
      serverAuth: { getServerUserWithFallback: async () => ({ user: null }) },
    },
    requires: { idempotency: { checkIdempotency: () => false } },
    globals: {
      process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test-only', ...env } },
      fetch: async () => { throw new Error('no network in this test'); },
    },
  });
  const res = fakeRes();
  await route.default({ method, headers, body, query }, res);
  return { res, compares, db };
}

const ROUTES = [
  { path: 'pages/api/news/sync-poy.js', env: { CRON_SECRET: SECRET }, method: 'GET', good: { authorization: `Bearer ${SECRET}` }, refused: [401], helper: 'authorizedAlert' },
  { path: 'pages/api/news/sync-poy.js', env: { ADMIN_API_KEY: SECRET }, method: 'GET', good: { 'x-admin-key': SECRET }, refused: [401], helper: 'authorizedAlert', label: 'x-admin-key' },
  { path: 'pages/api/notifications/late-reg-cron.js', env: { CRON_SECRET: SECRET }, method: 'GET', good: { authorization: `Bearer ${SECRET}` }, refused: [401, 500], helper: 'authorizedAlert' },
  { path: 'pages/api/kyc/webhook.js', env: { KYC_WEBHOOK_SECRET: SECRET }, method: 'POST', good: { authorization: `Bearer ${SECRET}` }, refused: [401], helper: 'authorizedAlert' },
  { path: 'pages/api/notifications/game-threshold-cron.js', env: { CRON_SECRET: SECRET }, method: 'GET', good: { authorization: `Bearer ${SECRET}` }, refused: [401, 500], helper: 'authorizedAlert' },
  { path: 'pages/api/admin/sms-diagnostics.js', env: { CRON_SECRET: SECRET }, method: 'GET', good: { authorization: `Bearer ${SECRET}` }, refused: [401], helper: 'authorizedAlert' },
];

for (const r of ROUTES) {
  const name = `${r.path}${r.label ? ` (${r.label})` : ''}`;
  const wrong = (value) => Object.fromEntries(Object.entries(r.good).map(([k, v]) => [k, v.replace(SECRET, value)]));

  test(`legitimate: ${name} lets the right credential past its gate`, async () => {
    const { res } = await run(r.path, { env: r.env, method: r.method, headers: r.good });
    // Past the gate: what follows (a feed, Twilio) may be unconfigured here.
    assert.notEqual(res.statusCode, 401, JSON.stringify(res.body));
    assert.notEqual(res.body?.error, 'Server misconfigured');
  });

  test(`restricted: ${name} judges the credential through ${r.helper}, never inline`, async () => {
    const { compares } = await run(r.path, { env: r.env, method: r.method, headers: r.good });
    assert.ok(compares.includes(r.helper), `compares seen: ${JSON.stringify(compares)}`);
  });

  test(`restricted: ${name} refuses a near miss, a longer value and no credential`, async () => {
    for (const headers of [wrong(SECRET.slice(0, -1) + 'x'), wrong(SECRET + 'x'), {}]) {
      const { res, db } = await run(r.path, { env: r.env, method: r.method, headers });
      assert.ok(r.refused.includes(res.statusCode), `${res.statusCode} ${JSON.stringify(headers)}`);
      assert.equal(db.writes.length, 0);
    }
  });

  test(`restricted: ${name} refuses everyone when its secret is unset`, async () => {
    for (const headers of [wrong('undefined'), wrong(''), {}]) {
      const { res, db } = await run(r.path, { env: {}, method: r.method, headers });
      assert.ok(res.statusCode >= 400, `${res.statusCode} ${JSON.stringify(headers)}`);
      assert.equal(db.writes.length, 0);
    }
  });
}

// ── Every server file ──────────────────────────────────────────────────────
// The cause was a compare written inline at each call site, so the law is on
// the source: no server file compares a header or an environment secret with
// an equality operator or Array.includes.
test('restricted: no server file compares a shared secret inline', () => {
  const files = execFileSync('git', ['ls-files', 'pages/api', 'pages/admin', 'src/lib', 'src/utils', 'src/guards', 'app', 'lib', 'middleware.ts'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((f) => /\.(js|mjs|ts|tsx|jsx)$/.test(f) && !/__tests__|\.test\./.test(f));
  assert.ok(files.length > 500, 'the scan reads the server tree');
  const OP = '(?:===|!==|==|!=)';
  const NAMED = '(?:\\w*[sS]ecret\\w*|\\w*SECRET\\w*|adminKey|envAdminKey|engineKey|expectedKey|expectedToken)';
  const PATTERNS = [
    new RegExp(`${OP}\\s*\`Bearer \\$\\{`),
    new RegExp(`\`Bearer \\$\\{[^}]+\\}\`\\s*${OP}`),
    new RegExp(`headers(?:\\?\\.)?\\[['"]x-[a-z-]*(?:secret|key|token)['"]\\]\\s*${OP}`),
    new RegExp(`${OP}\\s*req(?:\\?\\.)?\\.headers(?:\\?\\.)?\\[['"]x-[a-z-]*(?:secret|key|token)['"]\\]`),
    new RegExp(`${OP}\\s*process\\.env\\.[A-Z0-9_]*(?:SECRET|TOKEN|API_KEY|PASSWORD|SERVICE_ROLE_KEY)[A-Z0-9_]*\\b`),
    new RegExp(`process\\.env\\.[A-Z0-9_]*(?:SECRET|TOKEN|API_KEY|PASSWORD|SERVICE_ROLE_KEY)[A-Z0-9_]*\\s*${OP}\\s*[A-Za-z_]`),
    new RegExp(`\\b${NAMED}\\s*${OP}\\s*${NAMED}\\b(?!\\.trim|\\.length)`),
    /\b(?:validSecrets|secrets|validKeys|allowedKeys)\.includes\(/,
  ];
  // A type test on a header is not a compare of its value, and the SSR token
  // cache compares the configured secret with the one it derived from.
  const ALLOWED = [/typeof [^=]+ === 'string'/, /internalSsrTokenCache\.secret !== secret/];
  // pages/api/video/analyze.js is owned by lane WH-D4, which moves its cron
  // compare to authorizedAlert together with that route's own test loader.
  // Remove this entry when that lands; the law then covers the file as well.
  const OWNED_ELSEWHERE = new Set(['pages/api/video/analyze.js']);
  const offenders = [];
  for (const file of files) {
    if (OWNED_ELSEWHERE.has(file)) continue;
    readFileSync(path.join(ROOT, file), 'utf8').split('\n').forEach((raw, i) => {
      const line = raw.replace(/^\s*(\/\/|\*|\/\*).*$/, '').replace(/\/\/.*$/, '');
      if (ALLOWED.some((a) => a.test(line))) return;
      if (PATTERNS.some((p) => p.test(line))) offenders.push(`${file}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, []);
});
