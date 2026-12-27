/**
 * LAW: Micro Tasks cannot be farmed, and a verified partner credit is never
 * silently dropped. Why the gap existed is in
 * docs/changelog/2026-12-27-micro-tasks-fraud-protection.md.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DIAMONDS_PER_USD, DEFAULT_SCREENOUT_CONSOLATION_CAP } from '../src/lib/offerwall/money.mjs';
import { HOLD_DAYS, HOLD_THRESHOLD_DIAMONDS } from '../src/lib/offerwall/holdPolicy.mjs';
import { fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('LAW: payment rules are unchanged', () => {
  assert.equal(DIAMONDS_PER_USD, 100);
  assert.equal(HOLD_THRESHOLD_DIAMONDS, 5000);
  assert.equal(HOLD_DAYS, 7);
  assert.equal(DEFAULT_SCREENOUT_CONSOLATION_CAP, 500);
  const settle = read('src/lib/offerwall/settle.mjs');
  assert.match(settle, /HOLD_THRESHOLD_DIAMONDS/);
  assert.match(settle, /readScreenoutConsolationCap/);
  assert.doesNotMatch(settle, /fake postback|replay transaction/i);
});

test('LAW: start, launch and activity all ask the same fraud gate', () => {
  for (const file of [
    'pages/api/offerwall/start.js',
    'pages/api/offerwall/launch.js',
    'pages/api/offerwall/activity.js',
  ]) {
    const source = read(file);
    assert.match(source, /evaluateMicroTaskFraud/);
    assert.match(source, /block_start/);
  }
});

test('LAW: a credit is held for review, never discarded, and settlement still owns dedup', () => {
  const settle = read('src/lib/offerwall/settle.mjs');
  assert.match(settle, /fraudHoldForCredit/);
  assert.match(settle, /fraudHold: 'true'/);
  assert.match(settle, /fn_offerwall_settle/);
  const inbox = read('src/lib/offerwall/postbackInbox.mjs');
  assert.match(inbox, /settleWithDatabase/);
  assert.doesNotMatch(inbox, /fraudHoldForCredit/);
});

test('LAW: fraud holds are not auto-released, and the owner can release or reject', () => {
  const release = read('src/lib/offerwall/payoutHold.mjs');
  assert.match(release, /Fraud holds stay until an owner/);
  const sql = read('supabase/migrations/20261227064820_micro_task_fraud_holds_need_owner_review.sql');
  assert.match(sql, /fraudHold/);
  assert.match(sql, /fn_offerwall_review_fraud_hold/);
  assert.match(sql, /bad2242021d31a1e81ed428a3cff6a6b/);
  assert.match(sql, /b1c393bab5ecbcdd9d6beba7e1940fe4/);
  assert.match(read('pages/api/admin/micro-task-fraud-queue.js'), /withAdminSecondFactor/);
  assert.match(read('pages/api/admin/micro-task-fraud-review.js'), /withAdminSecondFactor/);
  assert.match(read('pages/admin/micro-task-health.js'), /MicroTaskFraudQueue/);
});

test('LAW: mobile carriers are exempt, and decisions are recorded with a reason', () => {
  const policy = read('src/lib/offerwall/fraudPolicy.mjs');
  assert.match(policy, /isMobileCarrierReputation/);
  assert.match(policy, /verizon/);
  const gate = read('src/lib/offerwall/fraudGate.mjs');
  assert.match(gate, /abuse_logs/);
  assert.match(gate, /check_unavailable/);
  assert.match(gate, /hashPrivateValue|deviceHash/);
});

test('LAW: privacy and terms disclose the signals', () => {
  const terms = read('pages/terms.js');
  assert.match(terms, /VPN, Proxy, Datacenter, Emulator/);
  assert.match(terms, /Hashed Before They Are Stored/);
  assert.match(read('pages/privacy.js'), /December 27, 2026/);
});

test('LAW: the website sends a first-party device id', () => {
  assert.match(read('src/lib/offerwall/openTask.mjs'), /microTaskDeviceHeaders/);
  assert.match(read('src/lib/offerwall/deviceId.mjs'), /sp-mt-device/);
});

test('LAW: launch refuses a blocked start and records the reason in the answer', async () => {
  const USER = '11111111-1111-4111-8111-111111111111';
  const route = await loadRoute('pages/api/offerwall/launch.js', {
    doubles: {
      '../../../src/lib/supabaseServerClient': {
        createClient: () => ({
          auth: { getUser: async () => ({ data: { user: { id: USER } }, error: null }) },
          from: () => ({
            select: () => ({
              eq: () => ({
                eq: () => ({ eq: () => ({ limit: async () => ({ data: [], error: null }) }), limit: async () => ({ data: [], error: null }) }),
                limit: async () => ({ data: [], error: null }),
                maybeSingle: async () => ({
                  data: {
                    diamonds_terms_accepted_at: '2026-12-27T00:00:00Z',
                    diamonds_terms_version: '2026-12-27',
                    survey_match_opt_in: false,
                    privacy_acknowledged_at: null,
                  },
                  error: null,
                }),
              }),
            }),
          }),
        }),
      },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
      '../../../src/lib/offerwall/ledgerReadAlert.mjs': { reportLedgerUnreadable: async () => {} },
      '../../../src/lib/offerwall/taskStanding.mjs': { taskStanding: async () => 'open', TASK_ENDED: {}, CLOSED_HERE: {} },
      '../../../src/lib/offerwall/feed/aggregate.mjs': { clearOfferFeedCache: () => {}, stampCatalogRowClickUrl: () => '' },
      '../../../src/lib/offerwall/fraudGate.mjs': {
        evaluateMicroTaskFraud: async () => ({ action: 'block_start', reasons: ['proxy_or_vpn'], holdCredit: true }),
        startBlockedResponse: (decision) => ({
          ok: false,
          code: 'micro_task_fraud_blocked',
          error: 'This Task Cannot Be Started From This Device Or Network. If You Think This Is A Mistake, Contact Support.',
          reasons: decision.reasons,
        }),
      },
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
      '../../../src/lib/offerwall/offerLaunchGate.mjs',
      '../../../src/lib/offerwall/nativeAppMode.mjs',
      '../../../src/lib/offerwall/earnConsent.mjs',
    ],
  });
  const res = fakeRes();
  await withEnv({ SUPABASE_SERVICE_ROLE_KEY: 'k', NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co' }, () => route.default(fakeReq({
    method: 'GET',
    headers: { authorization: 'Bearer valid-jwt', accept: 'application/json' },
    query: {
      provider: 'offery',
      offerId: '1',
      mode: 'json',
      u: `https://offery.io/click/k/1/${USER}`,
    },
  }), res));
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, 'micro_task_fraud_blocked');
  assert.deepEqual(res.body.reasons, ['proxy_or_vpn']);
});
