/**
 * Executes the real handlers of six routes that are opened by a shared secret
 * (helpers/route-harness.mjs), and reads the source of six admin routes whose
 * machine credential is the same header. No network, no credentials.
 * Run: node --experimental-vm-modules --test __tests__/route-secrets-are-judged-in-constant-time.test.mjs
 *
 * WHY (route audit WH-D1, 2026-12-10; review F6.9 class). These routes
 * compared the presented secret with `===` / `!==`, which answers sooner the
 * earlier a guess goes wrong. W3H and W5H moved the cron and three admin
 * routes onto the shared constant-time compares (`authorizedAlert` in
 * src/lib/operationalAlerts.mjs, `validateCronAuth` in src/utils/cron-auth.js);
 * the first review never reached these twelve.
 *
 * The restricted cases fail on the routes before the fix:
 *   ROUTE_SOURCE_REF=<commit before the fix> node --experimental-vm-modules --test <this file>
 */
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import test from 'node:test';
import * as alerts from '../src/lib/operationalAlerts.mjs';
import * as webhookReplay from '../src/lib/security/webhookReplay.mjs';
import { validateCronAuth } from '../src/utils/cron-auth.js';
import { fakeRes, loadRoute, routeSource } from './helpers/route-harness.mjs';

const SECRET = 'unit-test-shared-secret-0123456789';
const NEAR_MISS = `${SECRET.slice(0, -1)}x`;

/** Stubs every import these six routes make; the two compare helpers are the real ones, counted. */
function harness(env) {
  const compares = [];
  const mail = [];
  const rpc = [];
  const db = { rpc: async (name, args) => { rpc.push({ name, args }); return { data: { ok: true, success: true, sent: 0 }, error: null }; } };
  const imports = {
    operationalAlerts: { ...alerts, authorizedAlert: (req, expected, header) => { compares.push(header ?? 'authorization'); return alerts.authorizedAlert(req, expected, header); } },
    webhookReplay,
    'cron-auth': { validateCronAuth: (req) => { compares.push('cron-auth'); const before = process.env.CRON_SECRET; process.env.CRON_SECRET = env.CRON_SECRET ?? ''; if (!env.CRON_SECRET) delete process.env.CRON_SECRET; try { return validateCronAuth(req); } finally { if (before === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = before; } } },
    adminSecondFactor: { withAdminSecondFactor: (handler) => handler },
    apiErrorHandler: { reportApiError() {} },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
    supabaseServerClient: { createClient: () => db },
    // The $1 VIP offer that rides the minute job; it is judged in vip-signup-nudge.law.test.mjs.
    delivery: { sendBulkEmail() {}, sendSms() {} },
    notify: { notify() {} },
    promoLimit: { createPromoLimit: () => ({ push() {}, sendEmail() {}, summary: { errors: [] } }) },
    chipsWaitingEmail: { runChipsWaitingEmail: async () => null },
    verifyForChips: { runVerifyForChips: async () => ({ told: 0, failed: 0 }) },
    vipSignupNudge: { runVipSignupNudges: async () => ({ failed: 0 }), runVipSignupFollowupNudges: async () => ({ failed: 0 }), runVipSignupSweep: async () => null },
    vipIntroEligibility: { resolveVipIntroOffer() {} },
    resend: { Resend: class { constructor() { this.emails = { send: async (m) => { mail.push(m); return { id: 'mail-1' }; } }; } } },
    resendAccount: { resendApiKey: () => 'test-only', resendFrom: (from) => from },
    tierConfig: { COMMANDER_FREE_MODE: true, COMMANDER_FREE_TAGLINE: 'free' },
    crypto: { default: nodeCrypto },
    probeTicket: { mintProbeTicket: () => 'v1.ticket' },
  };
  const upstream = [];
  const globals = {
    process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'test-only', NEXT_PUBLIC_SUPABASE_URL: 'https://db.invalid', SUPABASE_JWT_SECRET: 'jwt-test-only', TWILIO_ACCOUNT_SID: 'AC-test', TWILIO_AUTH_TOKEN: 'test-only', ...env } },
    fetch: async (url) => { upstream.push(String(url)); return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{"ok":true}', json: async () => ({ messages: [] }) }; },
  };
  return { imports, globals, compares, mail, rpc, upstream };
}

const ROUTES = [
  { path: 'pages/api/email/send-welcome.js', env: { ADMIN_ROUTE_SECRET: SECRET }, method: 'POST', header: 'x-admin-secret', bearer: false, refused: 403,
    body: { to: 'owner@example.com', name: 'Dana', clubName: 'Kitchen Table' }, effect: (h) => h.mail.length },
  { path: 'pages/api/kyc/webhook.js', env: { KYC_WEBHOOK_SECRET: SECRET }, method: 'POST', header: 'authorization', bearer: true, refused: 401,
    body: { inquiry_id: 'inq_1', outcome: 'APPROVED' }, effect: (h) => h.rpc.length },
  { path: 'pages/api/messenger/dispatch-scheduled.js', env: { CRON_SECRET: SECRET }, method: 'POST', header: 'authorization', bearer: true, refused: 401,
    body: {}, effect: (h) => h.rpc.length },
  { path: 'pages/api/admin/sms-diagnostics.js', env: { CRON_SECRET: SECRET }, method: 'GET', header: 'authorization', bearer: true, refused: 401,
    body: {}, effect: (h) => h.upstream.length },
  { path: 'pages/api/internal/cron-auth-probe.js', env: { CRON_SECRET: SECRET }, method: 'GET', header: 'authorization', bearer: true, refused: 401,
    body: {}, effect: () => 1 },
  { path: 'pages/api/internal/login-bridge-probe.js', env: { CRON_SECRET: SECRET }, method: 'GET', header: 'authorization', bearer: true, refused: 401,
    body: {}, effect: (h) => h.upstream.length },
];

async function call(r, headerValue, env = r.env) {
  const h = harness(env);
  const route = await loadRoute(r.path, { imports: h.imports, globals: h.globals });
  const res = fakeRes();
  const headers = headerValue === undefined ? {} : { [r.header]: headerValue };
  await route.default({ method: r.method, headers, query: {}, body: r.body }, res);
  return { res, h };
}
const present = (r, secret) => (r.bearer ? `Bearer ${secret}` : secret);

for (const r of ROUTES) {
  test(`legitimate: ${r.path} opens for the right secret`, async () => {
    const { res, h } = await call(r, present(r, SECRET));
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.ok(r.effect(h) >= 1, 'the route did its work');
  });

  test(`restricted: ${r.path} judges the secret with a shared constant-time helper`, async () => {
    const { h } = await call(r, present(r, SECRET));
    assert.ok(h.compares.length >= 1, 'authorizedAlert or validateCronAuth decided, never === or !==');
    const source = await routeSource(r.path);
    // (`secret !== secret.trim()` in the probe is a self-check of the env value, not a compare with the caller.)
    assert.doesNotMatch(source, /(?:===|!==)\s*(?:`Bearer \$\{secret\}`|envSecret\b|adminSecret\b|secret\b(?!\.trim))/);
  });

  test(`restricted: ${r.path} refuses a near miss, a longer value, a missing header and an unset secret`, async () => {
    for (const value of [present(r, NEAR_MISS), present(r, `${SECRET}x`), undefined, '']) {
      const { res, h } = await call(r, value);
      assert.equal(res.statusCode, r.refused, String(value));
      if (r.path !== 'pages/api/internal/cron-auth-probe.js') assert.equal(r.effect(h), 0, 'nothing ran');
    }
    for (const value of [present(r, 'undefined'), present(r, ''), undefined]) {
      const { res } = await call(r, value, {});
      assert.ok(res.statusCode >= 400, `unset secret must refuse (${res.statusCode})`);
    }
  });
}

// Machine credential of six admin routes whose handlers need a database and
// provider graph to run: the compare is pinned at the source.
const ADMIN_HEADER_ROUTES = [
  'pages/api/admin/auth-health-data.js',
  'pages/api/admin/daily-content.js',
  'pages/api/admin/pnm-search-gaps.js',
  'pages/api/admin/video-editorial.js',
  'pages/api/admin/video-operations.js',
  'pages/api/admin/video-sources.js',
];
for (const routePath of ADMIN_HEADER_ROUTES) {
  test(`restricted: ${routePath} compares x-admin-secret through authorizedAlert`, async () => {
    const source = await routeSource(routePath);
    assert.match(source, /authorizedAlert\(req, process\.env\.ADMIN_ROUTE_SECRET, 'x-admin-secret'\)/);
    assert.doesNotMatch(source, /headers\['x-admin-secret'\]\s*(?:===|!==)/);
    assert.match(source, /import \{ authorizedAlert \} from '\.\.\/\.\.\/\.\.\/src\/lib\/operationalAlerts\.mjs';/);
  });
}

test('the shared helper: equal length is required, an unset secret matches nothing', () => {
  const req = (value) => ({ headers: { 'x-admin-secret': value } });
  assert.equal(alerts.authorizedAlert(req(SECRET), SECRET, 'x-admin-secret'), true);
  assert.equal(alerts.authorizedAlert(req(NEAR_MISS), SECRET, 'x-admin-secret'), false);
  assert.equal(alerts.authorizedAlert(req(''), '', 'x-admin-secret'), false);
  assert.equal(alerts.authorizedAlert(req('undefined'), undefined, 'x-admin-secret'), false);
});
