/**
 * LAW: Micro Task offer intelligence is first-party.
 * Views, clicks, starts and credits are counted per offer. Auto-pull uses
 * those stats. Quality ranks the feed. Thumbs hide disliked offers.
 * Partner copies route only on strict identity, never to a rejected listing.
 * Postback latency is judged against each partner's own baseline.
 * The morning check alerts only on problems.
 * A later Earn Diamonds merge must keep thumbs, views, and the player
 * experience controls on the same feed page.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  compareByQuality,
  dedupeOffersByPayAndReliability,
  intelligenceHideDecision,
  offerQualityScore,
  ratingFromThumb,
  shouldAutoHideDislikedOffer,
  strictlySameCampaign,
  summarizeOfferFunnels,
} from '../src/lib/offerwall/offerIntelligence.mjs';
import { buildPostbackLatency } from '../src/lib/offerwall/postbackLatency.mjs';
import { ledgerBalanceFromRows } from '../src/lib/offerwall/dailyMicroTaskHealth.mjs';
import { recordOfferwallClickOrStart } from '../src/lib/offerwall/activity.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the funnel counts distinct players at view, click, start and credit', () => {
  const rows = [
    { user_id: 'p1', provider: 'ogads', offer_id: '9', event: 'view' },
    { user_id: 'p1', provider: 'ogads', offer_id: '9', event: 'view' },
    { user_id: 'p2', provider: 'ogads', offer_id: '9', event: 'view' },
    { user_id: 'p1', provider: 'ogads', offer_id: '9', event: 'click' },
    { user_id: 'p1', provider: 'ogads', offer_id: '9', event: 'start' },
    { user_id: 'p1', provider: 'ogads', offer_id: '9', event: 'credit', diamonds: 40, duration_seconds: 600 },
    { user_id: 'p2', provider: 'ogads', offer_id: '9', event: 'missing_claim' },
  ];
  const [funnel] = summarizeOfferFunnels(rows);
  assert.deepEqual(
    [funnel.viewed, funnel.clicked, funnel.started, funnel.credited, funnel.missingClaims],
    [2, 1, 1, 1, 1],
  );
});

test('quality prefers a high credit rate and a low complaint rate', () => {
  const good = offerQualityScore(
    { conversion: 0.9, estimatedMinutes: 10 },
    { started: 20, credited: 18, dropOff: 0.1, complaintRate: 0.05, durations: [8, 9, 10, 10, 11] },
    { starts: 20, creditedPlayers: 18, durations: [8, 9, 10, 10, 11], medianMinutes: 10 },
  );
  const bad = offerQualityScore(
    { conversion: 0.9, estimatedMinutes: 10 },
    { started: 20, credited: 2, dropOff: 0.9, complaintRate: 0.4, durations: [40, 42, 45, 50, 55] },
    { starts: 20, creditedPlayers: 2, durations: [40, 42, 45, 50, 55], medianMinutes: 45 },
  );
  assert.ok(good > bad);
  assert.ok(compareByQuality({ id: 'a', qualityScore: good }, { id: 'b', qualityScore: bad }) < 0);
});

test('auto-pull uses first-party drop-off and missing-credit rates, never a thin sample', () => {
  assert.equal(intelligenceHideDecision({}, { started: 4, dropOff: 1, complaintRate: 1, viewed: 30, clicked: 0 }).hide, false);
  assert.equal(intelligenceHideDecision({}, { started: 12, dropOff: 0.9, complaintRate: 0, viewed: 12, clicked: 12 }).hide, true);
  assert.equal(intelligenceHideDecision({}, { started: 12, dropOff: 0.2, complaintRate: 0.4, viewed: 12, clicked: 12 }).reasons.includes('high_missing_credit'), true);
});

test('thumbs hide an offer only after enough players dislike it', () => {
  assert.equal(shouldAutoHideDislikedOffer({ count: 7, down: 7 }), false);
  assert.equal(shouldAutoHideDislikedOffer({ count: 8, down: 4 }), true);
  assert.equal(ratingFromThumb('up'), 5);
  assert.equal(ratingFromThumb('down'), 1);
});

test('partner routing needs strict identity and never keeps a rejected listing', () => {
  assert.equal(strictlySameCampaign(
    { provider: 'a', id: 'a:1', title: 'Same Name', appleAppId: '11111' },
    { provider: 'b', id: 'b:1', title: 'Same Name', appleAppId: '22222' },
  ), false);
  assert.equal(strictlySameCampaign(
    { provider: 'csp-partner', id: 'csp-partner:ext-img', title: 'JustPlay', clickUrl: 'https://csp.example/?u=1' },
    { provider: 'csp-partner', id: 'csp-partner:own-img', title: 'Own Art Game', clickUrl: 'https://csp.example/?u=1' },
  ), false);
  const kept = dedupeOffersByPayAndReliability([
    { id: 'a:1', provider: 'a', title: 'Game', payoutDiamonds: 200, successRate: 0.9, appleAppId: '333333' },
    { id: 'b:1', provider: 'b', title: 'Game', payoutDiamonds: 800, successRate: 0.92, appleAppId: '333333' },
    { id: 'c:1', provider: 'c', title: 'Game', payoutDiamonds: 9000, successRate: 0.99, appleAppId: '333333', status: 'hidden', hidden_reason: 'rejected' },
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].provider, 'b');
});

test('latency slowdown needs a partner baseline and enough recent credits', () => {
  const now = Date.parse('2026-12-27T12:00:00Z');
  const day = 86_400_000;
  const rows = [];
  for (let i = 0; i < 6; i += 1) {
    const start = new Date(now - 5 * day - i * 1000).toISOString();
    const credit = new Date(now - 5 * day - i * 1000 + 10 * 60_000).toISOString();
    rows.push({ user_id: `b${i}`, provider: 'ogads', offer_id: '1', event: 'start', created_at: start });
    rows.push({ user_id: `b${i}`, provider: 'ogads', offer_id: '1', event: 'credit', diamonds: 20, duration_seconds: 600, created_at: credit });
  }
  for (let i = 0; i < 6; i += 1) {
    const start = new Date(now - 2 * 3_600_000 - i * 1000).toISOString();
    const credit = new Date(now - 2 * 3_600_000 - i * 1000 + 40 * 60_000).toISOString();
    rows.push({ user_id: `r${i}`, provider: 'ogads', offer_id: '1', event: 'start', created_at: start });
    rows.push({ user_id: `r${i}`, provider: 'ogads', offer_id: '1', event: 'credit', diamonds: 20, duration_seconds: 2400, created_at: credit });
  }
  const health = buildPostbackLatency({ activityRows: rows, providers: [{ id: 'ogads' }], now });
  assert.equal(health.byProvider[0].status, 'slow');
  const thin = buildPostbackLatency({
    activityRows: rows.slice(0, 4),
    providers: [{ id: 'ogads' }],
    now,
  });
  assert.equal(thin.byProvider[0].status, 'no_baseline');
});

test('ledger balance compares credited offerwall Diamonds with wallet credits', () => {
  const balanced = ledgerBalanceFromRows({
    ledgerRows: [{ kind: 'credit', status: 'credited', diamonds: 100 }],
    diamondRows: [{ transaction_type: 'offerwall_reward', amount: 100 }],
  });
  assert.equal(balanced.balanced, true);
  const mismatch = ledgerBalanceFromRows({
    ledgerRows: [{ kind: 'credit', status: 'credited', diamonds: 100 }],
    diamondRows: [{ transaction_type: 'offerwall_reward', amount: 40 }],
  });
  assert.equal(mismatch.balanced, false);
});

test('activity records a view without turning it into a start', async () => {
  const rows = [];
  const supabase = {
    from() {
      return {
        insert: async (payload) => {
          rows.push(payload);
          return { error: null };
        },
      };
    },
  };
  await recordOfferwallClickOrStart(supabase, {
    userId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    provider: 'ogads',
    offerId: '9',
    event: 'view',
  });
  assert.equal(rows[0].event, 'view');
});

test('the live paths are wired: feed rank, sync hide, daily health, thumbs, views', () => {
  assert.match(read('src/lib/offerwall/feed/aggregate.mjs'), /compareByQuality/);
  assert.match(read('src/lib/offerwall/feed/aggregate.mjs'), /dedupeOffersByPayAndReliability/);
  assert.match(read('src/lib/offerwall/adapters/contract.mjs'), /normalized.appleAppId/);
  assert.match(read('src/lib/offerwall/engine/sync.mjs'), /intelligenceHideDecision/);
  assert.match(read('src/lib/offerwall/engine/sync.mjs'), /shouldAutoHideDislikedOffer/);
  assert.match(read('pages/api/cron/micro-task-sync.js'), /runDailyMicroTaskHealth/);
  assert.match(read('docs/reliability-controller/worldhub-alert-producers.json'), /worldhub\.offerwall-daily-health/);
  assert.match(read('pages/api/offerwall/rate.js'), /thumb/);
  assert.match(read('src/components/diamond-store/UnifiedEarnFeed.jsx'), /VIEW_EVENT/);
  assert.match(read('src/components/diamond-store/UnifiedEarnFeed.jsx'), /ThumbKeys/);
  assert.match(read('src/components/diamond-store/UnifiedEarnFeed.jsx'), /handleRateOffer\(offer, stars, thumb\)/);
  assert.match(read('src/components/diamond-store/UnifiedEarnFeed.jsx'), /<ProblemSheet offer=\{problemOffer\}/);
  assert.match(read('src/components/diamond-store/UnifiedEarnFeed.jsx'), /Featured Offer Of The Day/);
  assert.match(read('pages/api/admin/micro-task-funnel.js'), /readOfferFunnel/);
  assert.match(read('src/lib/offerwall/postbackHealthAlerts.mjs'), /OfferwallCreditLatencySlow/);
  assert.match(read('supabase/migrations/20261227174000_micro_task_offer_intelligence.sql'), /fn_micro_task_offer_funnel/);
  assert.match(read('src/lib/offerwall/engine/quality.mjs'), /MIN_RATING = 4/);
  assert.match(read('src/lib/offerwall/engine/learn.mjs'), /MIN_SUCCESS_RATE = 0.80/);
});
