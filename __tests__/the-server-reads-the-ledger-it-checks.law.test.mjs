// THE SERVER CAN READ THE LEDGER IT CHECKS, AND A REFUSED READ IS NOT ZERO.
//
// 2026-12-23: #4675 made three server routes read offerwall_ledger. Migration
// 20261222180335 had already taken that right away from the server, and each
// route read the refusal as "no rows": the chargeback check counted 0 for
// everyone, and the partner P&L showed zeros. No alert existed for it.
import { stampCatalogRowClickUrl } from '../src/lib/offerwall/feed/aggregate.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';
import { openTask } from '../src/lib/offerwall/openTask.mjs';
import { LEDGER_ALERT, LEDGER_ALERT_SOURCE, checkLedgerReadable } from '../src/lib/offerwall/ledgerReadAlert.mjs';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const REFUSED = { data: null, error: { code: '42501', message: 'permission denied for table offerwall_ledger' } };
const ENV = { SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key', NEXT_PUBLIC_SUPABASE_URL: 'https://db.test' };

/** Any chain of query calls that ends in `result`. */
function query(result) {
  const step = new Proxy(() => step, {
    get: (_, key) => (key === 'then' ? (ok, no) => Promise.resolve(result).then(ok, no) : () => step),
  });
  return step;
}

test('the last grant on offerwall_ledger leaves the server SELECT and nothing else', () => {
  const held = new Set();
  const dir = new URL('../supabase/migrations/', import.meta.url);
  for (const file of readdirSync(dir).filter((name) => /^\d{14}_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(new URL(file, dir), 'utf8').replace(/--[^\n]*/g, '');
    for (const [, verb, what, roles] of sql.matchAll(
      /\b(GRANT|REVOKE)\s+([A-Z, ]+?)\s+ON\s+(?:TABLE\s+)?public\.offerwall_ledger\s+(?:TO|FROM)\s+([^;]+);/gi)) {
      if (!/\bservice_role\b/i.test(roles)) continue;
      const rights = /\bALL\b/i.test(what)
        ? ['SELECT', 'INSERT', 'UPDATE', 'DELETE']
        : what.split(',').map((right) => right.trim().toUpperCase());
      for (const right of rights) held[verb.toUpperCase() === 'GRANT' ? 'add' : 'delete'](right);
    }
  }
  assert.deepEqual([...held], ['SELECT']);
});

async function launch(ledger) {
  const alerts = [];
  const route = await loadRoute('pages/api/offerwall/launch.js', {
    doubles: {
      '../../../src/lib/supabaseServerClient': {
        createClient: () => ({
          auth: { getUser: async () => ({ data: { user: { id: USER } }, error: null }) },
          from: () => query(ledger),
        }),
      },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
      '../../../src/lib/offerwall/ledgerReadAlert.mjs': {
        reportLedgerUnreadable: async (error, reader) => { alerts.push({ code: error?.code, reader }); },
      },
      // Isolate the ledger verdict with a task that has already passed review.
      '../../../src/lib/offerwall/taskStanding.mjs': { taskStanding: async () => 'open', TASK_ENDED: {}, CLOSED_HERE: {} },
      '../../../src/lib/offerwall/feed/aggregate.mjs': { clearOfferFeedCache: () => {}, stampCatalogRowClickUrl },
      '../../../src/lib/offerwall/offerLaunchGate.mjs': { refuseOfferLaunch: async () => null },
    },
    real: [
      '../../../src/lib/offerwall/activity.mjs',
      '../../../src/lib/offerwall/feedIntelligence.mjs',
      '../../../src/lib/offerwall/crypto.mjs',
      '../../../src/lib/offerwall/adapters/contract.mjs',
      '../../../src/lib/offerwall/adapters/offery.mjs',
      '../../../src/lib/offerwall/providers.mjs',
      '../../../src/lib/offerwall/launchInspect.mjs',
      '../../../src/lib/offerwall/samePerson.mjs',

      '../../../src/lib/offerwall/listedTerms.mjs',
        '../../../src/lib/offerwall/launchFailures.mjs',
    ],
  });
  const res = fakeRes();
  await withEnv(ENV, () => route.default(fakeReq({
    headers: { authorization: 'Bearer valid-jwt', accept: 'application/json' },
    query: { provider: 'ogads', offerId: '44', mode: 'json', u: 'https://play.google.com/store/apps/details?id=com.example.game' },
  }), res));
  return { res, alerts };
}

test('a launch whose chargeback check was refused is refused, and says why', async () => {
  const { res, alerts } = await launch(REFUSED);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, 'ledger_unreadable');
  assert.deepEqual(alerts, [{ code: '42501', reader: 'offerwall/launch' }]);
});

test('a readable ledger with no reversals still launches', async () => {
  const { res, alerts } = await launch({ data: [], error: null });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(alerts, []);
});

test('the player page stops on that answer instead of opening the partner page', async () => {
  const asked = [];
  const answer = await openTask({ id: 'offery:1', provider: 'offery', title: 'A', clickUrl: 'https://offery.io/c' }, {
    token: 't',
    outboundPath: () => null,
    fetchImpl: async (path) => {
      asked.push(path);
      return { ok: false, status: 503, json: async () => ({ code: 'ledger_unreadable', error: 'We Could Not Check Your Offer History. Please Try Again In A Moment.' }) };
    },
  });
  assert.deepEqual([answer.mode, answer.retry, answer.error], ['refused', true, 'We Could Not Check Your Offer History. Please Try Again In A Moment.']);
  assert.equal(asked.length, 1, 'no start is recorded');
});

test('the admin P&L is absent, not zero, when the ledger is refused', async () => {
  const route = await loadRoute('pages/api/admin/micro-task-health.js', {
    doubles: {
      '../../../src/lib/adminSecondFactor.js': { withAdminSecondFactor: (fn) => fn },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
      '../../../src/lib/supabaseServerClient': {
        createClient: () => ({ from: (table) => query(table === 'offerwall_ledger' ? REFUSED : { data: [], error: null }) }),
      },
      '../../../src/lib/offerwall/engine/registry.mjs': { MICRO_TASK_PROVIDERS: [], providerEnabled: () => false },
    },
    real: ['../../../src/lib/offerwall/engine/pnlScorecard.mjs', '../../../src/lib/offerwall/engine/sync.mjs',
      '../../../src/lib/offerwall/feedIntelligence.mjs'],
  });
  const res = fakeRes();
  await withEnv(ENV, () => route.default(fakeReq(), res));
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.pnl, null);
});

test('the daily check opens one alert when refused, and closes it when the read works', async () => {
  const sent = [];
  const deps = { record: async (events) => { sent.push(...events); }, openIds: async () => [71, 72] };
  assert.equal(await checkLedgerReadable({ from: () => query(REFUSED) }, deps), false);
  assert.equal(await checkLedgerReadable({ from: () => query({ data: [], error: null }) }, deps), true);
  assert.deepEqual(sent.map((event) => [event.source, event.alertname, event.status]), [
    [LEDGER_ALERT_SOURCE, LEDGER_ALERT, 'firing'],
    [LEDGER_ALERT_SOURCE, LEDGER_ALERT, 'resolved'],
  ]);
  assert.equal(sent[0].payload.code, '42501');
  assert.deepEqual(sent[1].payload.resolves_event_ids, [71, 72]);
  await checkLedgerReadable({ from: () => query({ data: [], error: null }) }, { ...deps, openIds: async () => [] });
  assert.equal(sent.length, 2);
});

test('the daily sync runs that check', () => {
  const cron = readFileSync(new URL('../pages/api/cron/micro-task-sync.js', import.meta.url), 'utf8');
  assert.match(cron, /await checkLedgerReadable\(supabase\);[\s\S]*await runMicroTaskSync\(/);
});
