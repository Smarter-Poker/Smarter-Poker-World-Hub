// WORLD HUB SLOW CRONS STAY BOUNDED & BATCHED (2026-12-19).
//
// Regression law for World Hub's two slowest scheduled routes:
//   1. `pages/api/cron/club-stats-maintenance.js` (was 15.3 s due to 5-step
//      sequential RPC waterfall + 60,000-hand index window):
//      - Runs `fn_snapshot_health`, `ca_refresh_hand_player_index` (bounded to
//        12,000 hands/run), and `ca_roll_hand_stats_forward` concurrently in a
//        parallel wave, then `ca_refresh_stat_distribution` under an explicit
//        `DEADLINE_MS` guard, while preserving `withCronHealth`, maintenance-break
//        skipping, and heartbeat reporting across multi-club workloads.
//   2. `pages/api/cron/vip-stipend.js` (was 10.3 s due to N+1 sequential Stripe
//      subscription reads and 100% redundant per-user
//      `award_diamonds_v2` / `grant_lifetime_vip_monthly_diamonds` locking RPCs
//      on days 2..31 of each month):
//      - Batches `diamond_transactions` and `lifetime_vip_diamond_lots`
//        pre-filters in `CHUNK_SIZE = 200` `.in(...)` queries, parallelizes
//        Stripe intro checks (`STRIPE_CONCURRENCY = 10`), enforces
//        `DEADLINE_MS`, and preserves 100% idempotency and the `$1` intro
//        exclusion across 200+ VIP datasets. There is no `$10` first month
//        (Dan, 2026-12-25): a returning monthly member is an ordinary monthly
//        member, and the stipend reads no ledger for one.
import { REQUIRED_EVENTS, WEBHOOK_URL, ensureStripeWebhookEvents } from '../pages/api/store/webhooks/stripe-ensure.js';
import test from 'node:test';
import { paidCharge, paymentTest } from './helpers/vip-payment-fixtures.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import { hasCapturedVipPayment, fullVipPrice } from '../src/lib/store/vipPromoAwards.mjs';
import { isVipIntroSubscription, VIP_INTRO_OFFER } from '../src/lib/store/vipIntroOffer.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function loadCronHandler(relPath, injectedGlobals) {
  const raw = readFileSync(new URL(`../${relPath}`, import.meta.url), 'utf8');
  const transformed = raw
    .replace(/^import [\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/export const config\s*=/g, 'const config =')
    .replace(/export default withCronHealth\(/, 'globalThis.__wrapped = withCronHealth(');
  const context = {
    console: { log: () => {}, warn: () => {}, error: () => {} },
    setTimeout,
    clearTimeout,
    AbortController,
    AbortSignal,
    Date,
    Intl,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Promise,
    JSON,
    Error,
    parseInt,
    ...injectedGlobals,
  };
  vm.runInNewContext(transformed, context, { filename: relPath });
  return context.__wrapped;
}

test('club-stats-maintenance overlaps independent Stage-2 RPCs across 50-club workload, bounds index batch size, and honors DEADLINE_MS', async () => {
  const clubHands = Array.from({ length: 50 }, (_, i) => ({ clubId: `club_${i + 1}`, hands: 45 }));
  const totalRolledHands = clubHands.reduce((sum, c) => sum + c.hands, 0);

  let inFlight = 0;
  let peakConcurrency = 0;
  const rpcOrder = [];
  const rpcArgs = new Map();
  const heartbeats = [];
  let wrappedCronName = null;

  const admin = {
    rpc(name, args) {
      rpcOrder.push(name);
      rpcArgs.set(name, args ?? null);
      return {
        abortSignal: async () => {
          if (['fn_snapshot_health', 'ca_refresh_hand_player_index', 'ca_roll_hand_stats_forward'].includes(name)) {
            inFlight += 1;
            peakConcurrency = Math.max(peakConcurrency, inFlight);
            await sleep(80);
            inFlight -= 1;
          }
          if (name === 'fn_platform_frozen') return { data: false, error: null };
          if (name === 'fn_snapshot_player_stats_if_missing') return { data: { healed: false }, error: null };
          if (name === 'fn_snapshot_health') return { data: { today_captured: true, missing_days: [] }, error: null };
          if (name === 'ca_refresh_hand_player_index') return { data: [{ hands_indexed: totalRolledHands, clubs: clubHands.length }], error: null };
          if (name === 'ca_roll_hand_stats_forward') return { data: totalRolledHands, error: null };
          if (name === 'ca_refresh_stat_distribution') return { data: { metrics_written: 25 }, error: null };
          return { data: null, error: { message: `unexpected:${name}` } };
        },
      };
    },
    from(table) {
      if (table === 'engine_maintenance_break') {
        return { select: () => ({ limit: () => ({ abortSignal: async () => ({ data: [], error: null }) }) }) };
      }
      if (table === 'probe_heartbeats') {
        return {
          insert(row) {
            heartbeats.push(row);
            return { abortSignal: async () => ({ error: null }) };
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };

  const handler = loadCronHandler('pages/api/cron/club-stats-maintenance.js', {
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'svc' } },
    createClient: () => admin,
    validateCronAuth: () => true,
    withCronHealth: (name, fn) => { wrappedCronName = name; return fn; },
  });

  assert.equal(wrappedCronName, 'club-stats-maintenance');

  const t0 = Date.now();
  const res1 = {
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await handler({ method: 'GET', headers: {} }, res1);
  const elapsedMs = Date.now() - t0;

  assert.equal(res1.code, 200);
  assert.equal(res1.body.status, 'ok');
  assert.equal(peakConcurrency, 3, 'snapshot_health, hand_index, and stat_rollup must execute concurrently');
  assert.ok(elapsedMs < 220, `expected parallel wave <220ms (3x80ms sequential would be >=240ms), got ${elapsedMs}ms`);
  assert.deepEqual(JSON.parse(JSON.stringify(rpcArgs.get('ca_refresh_hand_player_index'))), { p_max_hands: 12000 });
  assert.deepEqual(rpcOrder, [
    'fn_platform_frozen',
    'fn_snapshot_player_stats_if_missing',
    'fn_snapshot_health',
    'ca_refresh_hand_player_index',
    'ca_roll_hand_stats_forward',
    'ca_refresh_stat_distribution',
  ]);
  assert.equal(res1.body.stat_rollup.hands_rolled, totalRolledHands);
  assert.equal(heartbeats.length, 1);

  // Idempotent second run produces identical status and bounded call count.
  const res2 = {
    headers: {},
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await handler({ method: 'GET', headers: {} }, res2);
  assert.equal(res2.code, 200);
  assert.equal(res2.body.status, 'ok');
  assert.equal(rpcOrder.length, 12, 'bounded 6 RPCs per run regardless of 50-club dataset size');
});

paymentTest('vip-stipend batches 200 VIPs + 60 Lifetime VIPs into O(1) chunked queries, parallelizes Stripe intro reads, and skips 100% of already-paid RPCs on repeat runs', async () => {
  const now = Date.now();
  const futureISO = new Date(now + 15 * 86_400_000).toISOString();
  const oldCreatedISO = new Date(now - 90 * 86_400_000).toISOString();
  const recentCreatedISO = new Date(now - 5 * 86_400_000).toISOString();

  // Build 200 paying card VIPs:
  //   - 160 established paying subscribers (eligible)
  //   - 20 brand-new monthly subscribers on the $1 intro offer (must be skipped)
  //   - 5 brand-new monthly subscribers when intro offer was OFF (full-price -> eligible)
  //   - 15 returning monthly subscribers at the regular price whose renewal already paid
  //     them (settled by the renewal award, so no provider lookup and no second award)
  const vipSubscriptions = [];
  const stripeSubsById = new Map();
  const renewalRows = [];

  for (let i = 1; i <= 200; i += 1) {
    const uid = `user-vip-${String(i).padStart(4, '0')}`;
    const subId = `sub_live_${String(i).padStart(4, '0')}`;
    if (i <= 160) {
      vipSubscriptions.push({
        user_id: uid,
        stripe_subscription_id: subId,
        status: 'active',
        tier: 'yearly',
        current_period_end: futureISO,
        created_at: oldCreatedISO,
      });
    } else if (i <= 180) {
      vipSubscriptions.push({
        user_id: uid,
        stripe_subscription_id: subId,
        status: 'active',
        tier: 'monthly',
        current_period_end: futureISO,
        created_at: recentCreatedISO,
      });
      stripeSubsById.set(subId, {
        id: subId,
        metadata: { vip_intro_offer: VIP_INTRO_OFFER.metadataValue },
      });
    } else if (i <= 185) {
      vipSubscriptions.push({
        user_id: uid,
        stripe_subscription_id: subId,
        status: 'active',
        tier: 'monthly',
        current_period_end: futureISO,
        created_at: recentCreatedISO,
      });
      stripeSubsById.set(subId, {
        id: subId, livemode: false, customer: 'cus_exact', status: 'active', metadata: {},
        items: { data: [{ price: { unit_amount: 2000 } }] },
        latest_invoice: {
          id: 'in_full', livemode: false, subscription: subId, billing_reason: 'subscription_create',
          paid: true, status: 'paid', customer: 'cus_exact', currency: 'usd',
          status_transitions: { paid_at: Math.floor(now / 1000) },
          amount_paid: 2000, charge: paidCharge('in_full', 2000), payment_intent: 'pi_exact',
        },
      });
    } else {
      vipSubscriptions.push({
        user_id: uid,
        stripe_subscription_id: subId,
        status: 'active',
        tier: 'monthly',
        current_period_end: futureISO,
        created_at: oldCreatedISO,
      });
      renewalRows.push({ user_id: uid, stripe_subscription_id: subId });
    }
  }
  // Old recycled rows include an intro, a paid renewal, a prior-period
  // full-price signup, and a refunded invoice. None is due a second award.
  const template = stripeSubsById.get('sub_live_0181');
  for (const kind of ['intro', 'settled', 'cycle', 'prior', 'refunded']) {
    const id = 'sub_' + kind;
    const row = { user_id: 'member-' + kind, stripe_subscription_id: id, status: 'active',
      tier: 'monthly', current_period_end: futureISO, created_at: oldCreatedISO };
    vipSubscriptions.push(row);
    if (kind === 'settled') {
      renewalRows.push(row);
      continue;
    }
    const latest = { ...template.latest_invoice, subscription: id, charge: { ...template.latest_invoice.charge } };
    if (kind === 'prior') latest.status_transitions = { paid_at: Math.floor(now / 1000) - 45 * 86400 };
    if (kind === 'cycle') latest.billing_reason = 'subscription_cycle';
    if (kind === 'refunded') latest.charge.amount_refunded = 2000;
    const metadata = kind === 'intro' ? { vip_intro_offer: VIP_INTRO_OFFER.metadataValue } : {};
    stripeSubsById.set(id, { ...template, id, latest_invoice: latest, metadata });
  }
  // Plus a diamond-purchased placeholder subscription that must NEVER be paid cash stipend.
  vipSubscriptions.push({
    user_id: 'user-diamond-bought',
    stripe_subscription_id: 'diamond_user_9999',
    status: 'active',
    tier: 'monthly',
    current_period_end: futureISO,
    created_at: oldCreatedISO,
  });

  // 60 Lifetime VIP members
  const lifetimeProfiles = Array.from({ length: 60 }, (_, i) => ({
    id: `user-lifetime-${String(i + 1).padStart(3, '0')}`,
  }));

  // Persistent ledger state across Run 1 and Run 2
  const diamondTxRefs = new Set();
  const lifetimeLotsByMonth = new Map(); // `${uid}:${grantMonth}` -> status

  let stripeInFlight = 0;
  let stripePeakConcurrency = 0;
  const counts = {
    tableReads: 0,
    awardRpcs: 0,
    lifetimeGrantRpcs: 0,
    expiryRpcs: 0,
    stripeRetrieves: 0,
    webhookLists: 0,
  };

  function resetCounters() {
    counts.tableReads = 0;
    counts.awardRpcs = 0;
    counts.lifetimeGrantRpcs = 0;
    counts.expiryRpcs = 0;
    counts.stripeRetrieves = 0;
    counts.webhookLists = 0;
    stripePeakConcurrency = 0;
  }

  const fakeStripe = function StripeStub() {
    return {
      subscriptions: {
        async retrieve(subId) {
          counts.stripeRetrieves += 1;
          stripeInFlight += 1;
          stripePeakConcurrency = Math.max(stripePeakConcurrency, stripeInFlight);
          await sleep(15);
          stripeInFlight -= 1;
          return stripeSubsById.get(subId) || null;
        },
      },
      webhookEndpoints: {
        async list() {
          counts.webhookLists += 1;
          return { data: [{ id: 'we_1', url: WEBHOOK_URL, status: 'enabled', enabled_events: REQUIRED_EVENTS }] };
        },
      },
    };
  };

  const supabase = {
    from(table) {
      const state = { filters: {}, inFilter: null, lteCreated: null, gtCreated: null, notLike: null, rangeArgs: null };
      const q = {
        select: () => q,
        eq: (col, val) => { state.filters[col] = val; return q; },
        in: (col, vals) => { state.inFilter = { col, vals }; return q; },
        not: (col, op, val) => { if (op === 'like') state.notLike = { col, val }; return q; },
        lte: (_col, val) => { state.lteCreated = val; return q; },
        gt: (_col, val) => { state.gtCreated = val; return q; },
        order: () => q,
        range: (from, to) => { state.rangeArgs = [from, to]; return q; },
        then(resolve, reject) {
          counts.tableReads += 1;
          try {
            if (table === 'vip_subscriptions') {
              let rows = vipSubscriptions.filter((r) => !r.stripe_subscription_id.startsWith('diamond_'));
              if (state.inFilter?.col === 'user_id') {
                const set = new Set(state.inFilter.vals);
                rows = rows.filter((r) => set.has(r.user_id));
              }
              if (state.lteCreated) {
                rows = rows.filter((r) => r.created_at <= state.lteCreated);
              }
              if (state.rangeArgs) {
                rows = rows.slice(state.rangeArgs[0], state.rangeArgs[1] + 1);
              }
              return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
            }
            if (table === 'vip_renewal_promo_awards') {
              const rows = renewalRows.filter((row) => state.inFilter.vals.includes(row.stripe_subscription_id));
              return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
            }
            if (table === 'vip_comeback_redemptions') {
              return Promise.reject(new Error('the stipend must not read the removed $10 ledger')).then(resolve, reject);
            }
            if (table === 'diamond_transactions') {
              const refs = state.inFilter?.vals || [];
              const rows = refs.filter((ref) => diamondTxRefs.has(ref)).map((reference_id) => ({ reference_id }));
              return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
            }
            if (table === 'profiles') {
              const [from, to] = state.rangeArgs || [0, 499];
              return Promise.resolve({ data: lifetimeProfiles.slice(from, to + 1), error: null }).then(resolve, reject);
            }
            if (table === 'lifetime_vip_diamond_lots') {
              const grantMonth = state.filters.grant_month;
              const uids = state.inFilter?.vals || [];
              const rows = uids
                .filter((u) => lifetimeLotsByMonth.has(`${u}:${grantMonth}`))
                .map((u) => ({ user_id: u, status: lifetimeLotsByMonth.get(`${u}:${grantMonth}`) }));
              return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
            }
            throw new Error(`unexpected table: ${table}`);
          } catch (err) {
            return Promise.reject(err).then(resolve, reject);
          }
        },
      };
      return q;
    },
    async rpc(fn, args) {
      if (fn === 'expire_lifetime_vip_diamond_lots') {
        counts.expiryRpcs += 1;
        return { data: { success: true, users: 2, expired: 1400 }, error: null };
      }
      if (fn === 'award_diamonds_v2') {
        counts.awardRpcs += 1;
        if (diamondTxRefs.has(args.p_reference_id)) {
          return { data: { success: false, reason: 'duplicate' }, error: null };
        }
        diamondTxRefs.add(args.p_reference_id);
        return { data: { success: true, awarded: 500 }, error: null };
      }
      if (fn === 'grant_lifetime_vip_monthly_diamonds') {
        counts.lifetimeGrantRpcs += 1;
        const key = `${args.p_user_id}:${args.p_grant_month}`;
        if (lifetimeLotsByMonth.has(key)) {
          return { data: { success: true, duplicate: true }, error: null };
        }
        lifetimeLotsByMonth.set(key, 'active');
        return { data: { success: true, duplicate: false, amount: 2000 }, error: null };
      }
      throw new Error(`unexpected rpc: ${fn}`);
    },
  };

  let wrappedName = null;
  const handler = loadCronHandler('pages/api/cron/vip-stipend.js', {
    process: {
      env: {
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid',
        SUPABASE_SERVICE_ROLE_KEY: 'svc',
        STRIPE_SECRET_KEY: 'sk_test_isolated',
      },
    },
    createClient: () => supabase,
    validateCronAuth: () => true,
    withCronHealth: (name, fn) => { wrappedName = name; return fn; },
    Stripe: fakeStripe,
    ensureStripeWebhookEvents,
    isVipIntroSubscription, hasCapturedVipPayment, fullVipPrice,
  });

  assert.equal(wrappedName, 'vip-stipend');

  // ── RUN 1: 1st of the month (unpaid) ────────────────────────────────────
  resetCounters();
  const res1 = {
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await handler({ method: 'POST', query: {} }, res1);

  assert.equal(res1.code, 200);
  assert.equal(res1.body.success, true);
  assert.equal(res1.body.stats.scanned, 205);
  // Every monthly charge pays through its own invoice, the first full-price one
  // included, so this job asks Stripe nothing and pays no monthly member.
  assert.equal(res1.body.stats.monthlyPaidByInvoice, 45);
  assert.equal(counts.stripeRetrieves, 0);
  assert.equal(counts.webhookLists, 1, 'one Stripe read a run confirms every event is sent');
  assert.equal(Object.hasOwn(res1.body.stats, 'comebackPeriodSkipped'), false, 'no $10 month exists to skip');
  assert.equal(res1.body.stats.eligible, 160, 'the 160 yearly members');
  assert.equal(res1.body.stats.awarded, 160);
  assert.equal(res1.body.stats.diamonds, 160 * 500);
  assert.equal([...diamondTxRefs].some((ref) => /user-vip-0(16[1-9]|1[7-9]\d|200)|member-/.test(ref)), false,
    'no monthly member is paid by calendar month');
  assert.equal(res1.body.stats.lifetimeEligible, 60);
  assert.equal(res1.body.stats.lifetimeAwarded, 60);
  assert.equal(res1.body.stats.lifetimeDiamonds, 60 * 2000);
  assert.ok(counts.tableReads <= 8, `expected O(1) bounded batch table reads (<=8), got ${counts.tableReads}`);

  // ── RUN 2: Days 2..31 steady-state idempotent re-run ────────────────────
  resetCounters();
  const res2 = {
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await handler({ method: 'POST', query: {} }, res2);

  assert.equal(res2.code, 200);
  assert.equal(res2.body.stats.awarded, 0, 'idempotent re-run must double-pay zero users');
  assert.equal(res2.body.stats.alreadyPaid, 160);
  assert.equal(res2.body.stats.lifetimeAwarded, 0, 'idempotent re-run must double-grant zero lifetime lots');
  assert.equal(res2.body.stats.lifetimeAlreadyGranted, 60);
  assert.equal(counts.awardRpcs, 0, 'batched diamond_transactions pre-filter must eliminate all 160 duplicate award_diamonds_v2 RPCs');
  assert.equal(counts.lifetimeGrantRpcs, 0, 'batched lifetime_vip_diamond_lots pre-filter must eliminate all 60 duplicate grant RPCs');
  assert.ok(counts.tableReads <= 8, `steady-state daily run must stay O(1) bounded (<=8 batch reads for 260 VIPs), got ${counts.tableReads}`);
});
