/**
 * LAW SUITE (2026-12-19):
 *   1. Shared-DB SQL migration law gate (`scripts/ci/check-sql-migration-laws.mjs`)
 *      enforces zero `40001` PostgREST auto-retry loops, bounded `lock_timeout`
 *      and `statement_timeout`, `SECURITY DEFINER` `SET search_path` +
 *      `REVOKE FROM PUBLIC`, and union-oversight policy/RLS/trigger preservation.
 *   2. Bounded server Supabase HTTP timeouts (`src/lib/supabaseFetchTimeout.mjs`)
 *      are wired across `supabaseServerClient.js`, `supabaseAdmin.js`,
 *      `supabaseServer.ts`, `daily-digest.js` (70s), and `digest/view.js` (70s).
 *   3. Printful idempotent `GET /orders/@<external_id>` reconciliation, `401/403`
 *      `retry_pending` classification, and external vendor / Hetzner IP-block
 *      health pre-checks (`vendorHealthWatch.mjs`).
 *   4. 7 AM Daily Digest 3-tier signal-to-noise partitioning (`partitionAttention`,
 *      `Action Required`, `Recovered - Root-Cause Review Pending`,
 *      `Resolved / Verified`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  checkMigrationLaws,
  collectMigrationsToCheck,
} from '../scripts/ci/check-sql-migration-laws.mjs';
import {
  DEFAULT_SUPABASE_FETCH_TIMEOUT_MS,
  MAX_SUPABASE_FETCH_TIMEOUT_MS,
  MIDDLEWARE_SUPABASE_FETCH_TIMEOUT_MS,
  resolveSupabaseFetchTimeoutMs,
  withSupabaseFetchTimeout,
} from '../src/lib/supabaseFetchTimeout.mjs';
import {
  drainPrintfulRetryQueue,
  reconcileSinglePrintfulOrder,
} from '../src/lib/store/printfulRetryQueue.mjs';
import {
  HETZNER_BLOCK_ALERT,
  VENDOR_AUTH_ALERT,
  probeExternalVendors,
  watchVendorHealth,
} from '../src/lib/ops/vendorHealthWatch.mjs';
import {
  attentionHtml,
  buildSubject,
  buildText,
  partitionAttention,
} from '../src/lib/dailyDigest/render.mjs';

const require = createRequire(import.meta.url);
const {
  PrintfulRequestError,
  classifyPrintfulFailure,
  getPrintfulOrderByExternalId,
} = require('../src/lib/store/printfulFulfillment.js');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('LAW 1: SQL migration gate rejects 40001 raises, missing timeouts, unguarded definers, and union policy drops', () => {
  const bad40001 = `
    BEGIN;
    SET LOCAL lock_timeout = '3s';
    SET LOCAL statement_timeout = '10s';
    CREATE OR REPLACE FUNCTION public.fn_bad_clock()
    RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$
    BEGIN
      RAISE EXCEPTION 'clock conflict' USING ERRCODE = '40001';
    END;
    $$;
    COMMIT;
  `;
  assert.ok(checkMigrationLaws(bad40001).some((f) => f.rule === 'postgrest-rerun-40001'));

  const badDefinerAndUnion = `
    BEGIN;
    CREATE OR REPLACE FUNCTION public.fn_unsafe_definer()
    RETURNS int LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1; $$;
    DROP POLICY IF EXISTS union_oversight_select ON public.tables;
    ALTER TABLE public.tables DISABLE ROW LEVEL SECURITY;
    COMMIT;
  `;
  const rules = new Set(checkMigrationLaws(badDefinerAndUnion).map((f) => f.rule));
  assert.ok(rules.has('missing-lock-timeout'));
  assert.ok(rules.has('missing-statement-timeout'));
  assert.ok(rules.has('definer-without-search-path'));
  assert.ok(rules.has('definer-missing-revoke-public'));
  assert.ok(rules.has('union-oversight-policy-dropped'));
  assert.ok(rules.has('union-oversight-rls-disabled'));

  for (const rel of collectMigrationsToCheck({ repoRoot: ROOT })) {
    const sql = readFileSync(join(ROOT, rel), 'utf8');
    assert.deepEqual(checkMigrationLaws(sql), [], `${rel} violated SQL migration laws`);
  }
});

test('LAW 2: bounded server Supabase fetch timeouts abort hung PostgREST sockets and wire into all server clients', async () => {
  assert.equal(resolveSupabaseFetchTimeoutMs(undefined, {}), DEFAULT_SUPABASE_FETCH_TIMEOUT_MS);
  assert.equal(MIDDLEWARE_SUPABASE_FETCH_TIMEOUT_MS, 10_000);
  assert.equal(resolveSupabaseFetchTimeoutMs(999_999, {}), MAX_SUPABASE_FETCH_TIMEOUT_MS);

  const hungFetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });

  const timed = withSupabaseFetchTimeout(hungFetch, 1_000);
  await assert.rejects(
    () => timed('https://kuklfnapbkmacvwxktbh.supabase.co/rest/v1/profiles?select=id'),
    (err) => err.code === 'SUPABASE_FETCH_TIMEOUT' && /exceeded 1000ms/i.test(err.message),
  );

  assert.match(
    readFileSync(join(ROOT, 'src/lib/supabaseServerClient.js'), 'utf8'),
    /withSupabaseFetchTimeout\(restOptions\.global\?\.fetch,\s*timeoutMs\)/,
  );
  assert.match(
    readFileSync(join(ROOT, 'src/lib/supabaseAdmin.js'), 'utf8'),
    /withSupabaseFetchTimeout\(\)/,
  );
  assert.match(
    readFileSync(join(ROOT, 'src/lib/supabaseServer.ts'), 'utf8'),
    /withSupabaseFetchTimeout\(undefined,\s*MIDDLEWARE_SUPABASE_FETCH_TIMEOUT_MS\)/,
  );
  assert.match(
    readFileSync(join(ROOT, 'pages/api/cron/daily-digest.js'), 'utf8'),
    /timeoutMs:\s*70_000/,
  );
  assert.match(
    readFileSync(join(ROOT, 'pages/api/digest/view.js'), 'utf8'),
    /timeoutMs:\s*70_000/,
  );
});

test('LAW 3A: Printful 401/403 classifies as retry_pending, and retry queue probes GET /orders/@externalId before submitting', async () => {
  const authClassified = classifyPrintfulFailure(new PrintfulRequestError('Unauthorized', 401));
  assert.equal(authClassified.fulfillmentStatus, 'retry_pending');
  assert.equal(authClassified.reason, 'printful_auth_rejected');
  assert.equal(authClassified.authRejected, true);

  const timeoutClassified = classifyPrintfulFailure(new PrintfulRequestError('Timed out', 504));
  assert.equal(timeoutClassified.fulfillmentStatus, 'provider_unknown');
  assert.equal(timeoutClassified.authRejected, false);

  const orderId = '11111111-2222-4333-8444-555555555555';
  const calls = [];
  const updates = [];
  const mockSupabase = {
    from(table) {
      assert.equal(table, 'merchandise_orders');
      return {
        update(patch) {
          return {
            async eq(col, val) {
              updates.push({ col, val, patch });
              return { error: null };
            },
          };
        },
        select() {
          return {
            eq() {
              return {
                in() {
                  return {
                    order() {
                      return {
                        async limit() {
                          return {
                            data: [
                              {
                                id: orderId,
                                status: 'paid',
                                shipping_address: {
                                  name: 'Dan Player',
                                  line1: '100 Main St',
                                  city: 'Chicago',
                                  state: 'IL',
                                  postal_code: '60601',
                                  country: 'US',
                                },
                                items: [{ id: 'hoodie', quantity: 1 }],
                                metadata: {
                                  fulfillment_status: 'retry_pending',
                                  printful_items: [{ sync_variant_id: 98765, quantity: 1 }],
                                },
                              },
                            ],
                            error: null,
                          };
                        },
                      };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  // Case 1: Printful already created the order earlier (GET /orders/@... returns 200) -> zero duplicate POST!
  const existingFetch = async (url, init) => {
    calls.push({ method: init?.method || 'GET', url: String(url) });
    return {
      ok: true,
      status: 200,
      async json() {
        return { result: { id: 554433, status: 'pending' } };
      },
    };
  };
  const reconciled = await reconcileSinglePrintfulOrder(
    mockSupabase,
    { id: orderId, status: 'paid', metadata: { fulfillment_status: 'provider_unknown' } },
    { submitIfAbsent: true, fetchImpl: existingFetch, env: { PRINTFUL_API_TOKEN: 'pf_test' } },
  );
  assert.equal(reconciled.outcome, 'reconciled_existing');
  assert.equal(reconciled.printfulOrderId, '554433');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');

  // Case 2: Printful returns 404 on GET /orders/@..., then drainPrintfulRetryQueue submits POST /orders once
  calls.length = 0;
  const absentThenCreateFetch = async (url, init) => {
    const method = init?.method || 'GET';
    calls.push({ method, url: String(url) });
    if (method === 'GET') {
      return { ok: false, status: 404, async json() { return { error: { message: 'Not found' } }; } };
    }
    return { ok: true, status: 200, async json() { return { result: { id: 778899, status: 'draft' } }; } };
  };
  const absentLookup = await getPrintfulOrderByExternalId({
    orderId,
    fetchImpl: absentThenCreateFetch,
    env: { PRINTFUL_API_TOKEN: 'pf_test' },
  });
  assert.equal(absentLookup.found, false);

  calls.length = 0;
  const drained = await drainPrintfulRetryQueue(mockSupabase, {
    limit: 5,
    fetchImpl: absentThenCreateFetch,
    env: { PRINTFUL_API_TOKEN: 'pf_test', PRINTFUL_AUTO_CONFIRM: 'false' },
  });
  assert.equal(drained.succeeded, 1);
  assert.deepEqual(
    calls.map((c) => c.method),
    ['GET', 'POST'],
  );
});

test('LAW 3B: external vendor & Hetzner IP-block watch alerts on 401/blocked IPs and auto-resolves on recovery', async () => {
  const recorded = [];
  const badFetch = async (url) => {
    const u = String(url);
    if (u.includes('api.printful.com')) return { ok: false, status: 401, async json() { return {}; } };
    if (u.includes('api.stripe.com')) return { ok: true, status: 200, async json() { return { object: 'balance' }; } };
    if (u.includes('api.resend.com')) {
      return { ok: false, status: 401, async json() { return { message: 'This API key is restricted to only send emails' }; } };
    }
    if (u.includes('api.prelude.dev')) return { ok: false, status: 400, async json() { return {}; } };
    if (u.includes('api.hetzner.cloud')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            servers: [
              { id: 101, name: 'engine-01', status: 'running', locked: false, public_net: { ipv4: { blocked: true } } },
            ],
          };
        },
      };
    }
    return { ok: false, status: 503, async json() { return {}; } };
  };

  const env = {
    PRINTFUL_API_TOKEN: 'pf_expired',
    STRIPE_SECRET_KEY: 'sk_test_ok',
    RESEND_API_KEY: 're_send_only',
    PRELUDE_API_KEY: 'pr_ok',
    HETZNER_CLOUD_API_TOKEN: 'hc_ok',
  };

  const probed = await probeExternalVendors({ env, fetchImpl: badFetch });
  assert.equal(probed.printful.authRejected, true);
  assert.equal(probed.stripe.healthy, true);
  assert.equal(probed.resend.healthy, true); // send-only key is recognized as valid
  assert.equal(probed.prelude.healthy, true);
  assert.equal(probed.hetzner.blockedServers.length, 1);

  await watchVendorHealth({
    env,
    fetchImpl: badFetch,
    nowMs: Date.parse('2026-12-19T12:00:00Z'),
    findOpen: async () => [],
    record: async (evts) => recorded.push(...evts),
  });
  assert.ok(recorded.some((e) => e.alertname === VENDOR_AUTH_ALERT && e.payload.vendor === 'printful' && e.status === 'firing'));
  assert.ok(recorded.some((e) => e.alertname === HETZNER_BLOCK_ALERT && e.status === 'firing'));

  // Recovery run emits :resolved twins
  recorded.length = 0;
  const healthyFetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      return { servers: [{ id: 101, name: 'engine-01', status: 'running', locked: false, public_net: { ipv4: { blocked: false } } }] };
    },
  });
  await watchVendorHealth({
    env,
    fetchImpl: healthyFetch,
    nowMs: Date.parse('2026-12-19T12:05:00Z'),
    findOpen: async ({ alertname, value }) => (alertname === VENDOR_AUTH_ALERT && value === 'printful' ? [901] : alertname === HETZNER_BLOCK_ALERT ? [902] : []),
    record: async (evts) => recorded.push(...evts),
  });
  assert.ok(recorded.some((e) => e.alertname === VENDOR_AUTH_ALERT && e.status === 'resolved' && e.payload.resolves_event_ids[0] === 901));
  assert.ok(recorded.some((e) => e.alertname === HETZNER_BLOCK_ALERT && e.status === 'resolved' && e.payload.resolves_event_ids[0] === 902));
});

test('LAW 4: 7 AM Daily Digest partitions active vs recovered vs fixed items across subject, HTML, and text', () => {
  const items = [
    { rule: 'drift', severity: 'critical', title: '4 drift incidents are open past their deadline', status: 'not_picked_up' },
    {
      rule: 'crit_rising',
      severity: 'critical',
      title: 'MergedMigrationNotInstalled fired 25 times',
      status: 'in_progress',
      fixes: [{ alertname: 'MergedMigrationNotInstalled', total: 25, verified: 0, recovered: 25, fixes: [] }],
    },
    { rule: 'hand_gap', severity: 'warning', title: 'fn_ca_hand_gap_watch fired 17 times', status: 'fixed', resolution: 'PR #13678' },
  ];
  const tiers = partitionAttention(items);
  assert.equal(tiers.actionRequired.length, 1);
  assert.equal(tiers.recovered.length, 1);
  assert.equal(tiers.fixed.length, 1);

  const digest = {
    day: '2026-12-18',
    day_label: 'Friday, Dec 18',
    metrics: { growth: { signups: 5 }, money: { cash_rake: 1000, tournament_rake: 200 }, sales: { revenue_usd: 50 } },
    attention: items,
    attention_status: { fixed: 1, in_progress: 1, recovered: 0, not_picked_up: 1, tracked: 0 },
  };
  assert.match(buildSubject(digest), /^\[1 Need Attention\] /);
  const html = attentionHtml(digest);
  assert.ok(html.includes('Action Required (1)'));
  assert.ok(html.includes('Recovered - Root-Cause Review Pending (1)'));
  assert.ok(html.includes('Resolved / Verified (1)'));
  assert.ok(!html.includes('—'), 'zero em dashes');

  const text = buildText(digest);
  assert.ok(text.includes('Action Required (1):'));
  assert.ok(text.includes('Recovered - Root-Cause Review Pending (1):'));
  assert.ok(text.includes('Resolved / Verified (1):'));
});
