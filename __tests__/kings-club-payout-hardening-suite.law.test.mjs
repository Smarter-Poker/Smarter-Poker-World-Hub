import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildStalledBreakdown,
  shouldSkipRedundantAdOfferRpc,
  attemptKingsClubAdOfferAutoPayout,
} from '../src/lib/acquisition/kingsClubAdOfferPayout.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('buildStalledBreakdown aggregates hold reasons and computes oldestStalledMinutes', () => {
  const nowMs = Date.parse('2027-01-02T06:00:00Z');
  const res = buildStalledBreakdown([
    { hold_reason: 'promo_wallet_floor', updated_at: '2027-01-02T05:15:00Z' },
    { hold_reason: 'promo_wallet_floor', updated_at: '2027-01-02T05:40:00Z' },
    { hold_reason: null, created_at: '2027-01-02T04:30:00Z' },
  ], nowMs);
  assert.deepEqual(res.stalledBreakdown, {
    promo_wallet_floor: 2,
    pending_unsettled: 1,
  });
  assert.equal(res.oldestStalledMinutes, 90);
});

test('shouldSkipRedundantAdOfferRpc only skips chips25 when already settled by signup bonus', () => {
  assert.equal(shouldSkipRedundantAdOfferRpc({ offerType: 'chips25', alreadySettledBySignupBonus: true }), true);
  assert.equal(shouldSkipRedundantAdOfferRpc({ offerType: 'chips25', alreadySettledBySignupBonus: false }), false);
  assert.equal(shouldSkipRedundantAdOfferRpc({ offerType: 'ticket35', alreadySettledBySignupBonus: true }), false);
});

test('attemptKingsClubAdOfferAutoPayout skips redundant fn_claim_kings_club_ad_offer RPC for already-settled chips25 while firing comms & CAPI', async () => {
  const rpcCalls = [];
  const capiCalls = [];
  const smsCalls = [];
  const fakeSb = {
    rpc: async (name, args) => {
      rpcCalls.push({ name, args });
      return { data: { conversation_id: null }, error: null };
    },
    from: (table) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (table === 'club_invite_promo_offers') {
              return { data: { offer_type: 'chips25', invite_code: 'ZG9YGMZ', status: 'already_claimed' } };
            }
            if (table === 'profiles') {
              return { data: { username: 'testplayer', phone: '+15551234567' } };
            }
            return { data: null };
          },
          order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: null }) }) }),
        }),
      }),
      update: () => ({ eq: () => ({ in: async () => ({ error: null }), is: async () => ({ error: null }) }) }),
      insert: async () => ({ error: null }),
    }),
  };

  const out = await attemptKingsClubAdOfferAutoPayout(fakeSb, {
    userId: '11111111-1111-1111-1111-111111111111',
    explicitOffer: 'chips25',
    email: 'player@example.com',
    phone: '+15551234567',
    alreadySettledBySignupBonus: true,
    settledReceipt: { transactionId: 'tx-123', amount: 25 },
    sendEmail: async () => ({ ok: true }),
    sendSms: async (body, opts) => { smsCalls.push({ body, opts }); return { sent: true }; },
    sendCapi: async (payload) => { capiCalls.push(payload); return { sent: true }; },
  });

  assert.equal(out.status, 'auto_issued');
  assert.equal(rpcCalls.some((c) => c.name === 'fn_claim_kings_club_ad_offer'), false);
  assert.equal(smsCalls.length, 1);
  assert.equal(capiCalls.length, 1);
  assert.equal(capiCalls[0].eventName, 'OfferAutoIssued');
});

test('kings-club-lead-feed exposes preflight metrics, stalledBreakdown, and operational alert sync', () => {
  const feedSrc = read('pages/api/internal/kings-club-lead-feed.js');
  assert.match(feedSrc, /fn_kings_club_payout_preflight/);
  assert.match(feedSrc, /stalledBreakdown/);
  assert.match(feedSrc, /oldestStalledMinutes/);
  assert.match(feedSrc, /fn_record_operational_alert/);
  assert.match(feedSrc, /dailyCapUtilizationPct/);
  assert.match(feedSrc, /reconcileCronStatus/);
  assert.doesNotMatch(feedSrc, /from\(['"]unions['"]\)[\s\S]{0,120}promo_wallet/);
});

test('verify-otp deduplicates chips25 RPC when trigger already settled signup bonus and selects transaction_id', () => {
  const otpSrc = read('pages/api/sms/verify-otp.js');
  assert.match(otpSrc, /alreadySettledBySignupBonus/);
  assert.match(otpSrc, /settledReceipt/);
  assert.match(otpSrc, /\.select\(['"]op_id,\s*club_id,\s*amount,\s*transaction_id['"]\)/);
});

test('OfferAutoIssued CAPI is receipt-tracked with canonical eventId across live payout and post-thaw catch-up', () => {
  const payoutSrc = read('src/lib/acquisition/kingsClubAdOfferPayout.mjs');
  assert.match(payoutSrc, /postThawNotifiedCount/);
  assert.match(payoutSrc, /awUids\.slice\(0, 30\)/);
  assert.match(payoutSrc, /claimMetaConversionReceipt/);
  assert.match(payoutSrc, /markMetaConversionReceiptSent/);
  assert.match(payoutSrc, /offer_auto_issued:\$\{offerType\}/);
  assert.doesNotMatch(payoutSrc, /kc_offer_auto_issued_/);
});

test('admin signup-health surfaces maintenance break & preflight banner with compliant colors (no green, no yellow/gold/amber)', () => {
  const apiSrc = read('pages/api/admin/auth-health-data.js');
  const uiSrc = read('pages/admin/signup-health.js');
  assert.match(apiSrc, /fn_kings_club_payout_preflight/);
  assert.match(uiSrc, /data-testid="ad-offer-preflight-banner"/);
  assert.match(uiSrc, /Scheduled Cutover Break Active - Held Payouts Auto-Settle At :05/);
  const bannerStart = uiSrc.indexOf('data-testid="ad-offer-preflight-banner"');
  const bannerChunk = uiSrc.slice(bannerStart, bannerStart + 1800);
  assert.doesNotMatch(bannerChunk, /#(22c55e|16a34a|4ade80|86efac|10b981|facc15|eab308|fbbf24|f59e0b|fde047)/i);
  assert.doesNotMatch(bannerChunk, /\b(green|yellow|amber|gold)\b/i);
});
