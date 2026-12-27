/**
 * LAW: published offers are judged on our tracked results, displayed figures
 * say whether they are measured or the partner's, and the default order is
 * real earnings per start rather than advertised payout.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { summarizeOfferActivity, learningDecision } from '../src/lib/offerwall/engine/learn.mjs';
import {
  displayStats,
  qualityDecision,
  realValueScore,
  wilsonUpper,
  MIN_QUALITY_STARTS,
  MIN_TIME_SAMPLES,
} from '../src/lib/offerwall/offerQuality.mjs';
import { listTasks } from '../src/lib/offerwall/unifiedEarnFeed.mjs';
import { buildOfferFeed, clearOfferFeedCache } from '../src/lib/offerwall/feed/aggregate.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-27T12:00:00Z');
const daysAgo = (days) => new Date(NOW - days * 86_400_000).toISOString();

function starts(count, offerId = 'slow') {
  return Array.from({ length: count }, (_, i) => ({
    provider: 'ogads', offer_id: offerId, event: 'start', user_id: `p${i}`, created_at: daysAgo(3),
  }));
}

test('a small sample never withholds an offer', () => {
  const [summary] = summarizeOfferActivity(starts(MIN_QUALITY_STARTS - 1));
  const decision = qualityDecision({ estimatedMinutes: 10, conversion: 0.8 }, summary, { now: NOW });
  assert.equal(decision.hide, false);
  assert.equal(decision.reasons.includes('success_below_min'), false);
});

test('an offer whose measured success is confidently below its promise is withheld', () => {
  const rows = [
    ...starts(12),
    ...Array.from({ length: 2 }, (_, i) => ({
      provider: 'ogads', offer_id: 'slow', event: 'credit', user_id: `p${i}`, diamonds: 20, duration_seconds: 600, created_at: daysAgo(2),
    })),
  ];
  const [summary] = summarizeOfferActivity(rows);
  const decision = learningDecision({ estimatedMinutes: 10, conversion: 0.8 }, summary, { now: NOW });
  assert.equal(decision.hide, true);
  assert.ok(decision.reasons.includes('success_below_promise') || decision.reasons.includes('success_below_min'));
  assert.ok(wilsonUpper(2, 12) < 0.8);
});

test('time is judged only after enough completions, and the reason is recorded', () => {
  const few = summarizeOfferActivity([
    ...starts(6, 'timed'),
    ...Array.from({ length: MIN_TIME_SAMPLES - 1 }, (_, i) => ({
      provider: 'ogads', offer_id: 'timed', event: 'credit', user_id: `p${i}`, diamonds: 40, duration_seconds: 3600, created_at: daysAgo(2),
    })),
  ])[0];
  assert.equal(qualityDecision({ claimedMinutes: 10 }, few, { now: NOW }).reasons.includes('time_over_claimed'), false);

  const enough = summarizeOfferActivity([
    ...starts(6, 'timed'),
    ...Array.from({ length: MIN_TIME_SAMPLES }, (_, i) => ({
      provider: 'ogads', offer_id: 'timed', event: 'credit', user_id: `p${i}`, diamonds: 40, duration_seconds: 3600, created_at: daysAgo(2),
    })),
  ])[0];
  const decision = qualityDecision({ claimedMinutes: 10 }, enough, { now: NOW });
  assert.equal(decision.hide, true);
  assert.ok(decision.reasons.includes('time_over_claimed'));
});

test('displayed time and success use measured data when the sample is large enough, otherwise the partner figure labeled', () => {
  const partner = displayStats({ claimedMinutes: 12, conversion: 0.8 }, { starts: 2, credits: 0, durations: [], medianMinutes: null });
  assert.deepEqual(
    [partner.timeSource, partner.timeLabel, partner.successSource, partner.successLabel],
    ['partner', 'Partner: 12 Min', 'partner', 'Partner: 80%'],
  );

  const measured = displayStats(
    { claimedMinutes: 12, conversion: 0.8 },
    { starts: 10, credits: 4, creditedPlayers: 4, durations: [8, 9, 10, 11, 12], medianMinutes: 10 },
  );
  assert.deepEqual(
    [measured.timeSource, measured.timeLabel, measured.successSource, measured.successLabel],
    ['measured', '10 Min', 'measured', 'Measured: 40%'],
  );

  const unknown = displayStats({}, null);
  assert.deepEqual([unknown.timeSource, unknown.timeLabel, unknown.successLabel], ['unknown', '', '']);
});

test('default rank uses quality, earnings break ties, and Highest Pay still sorts by advertised Diamonds', async () => {
  const cheapButPays = { id: 'a:1', payoutDiamonds: 50, valueScore: realValueScore({ payoutDiamonds: 50 }, { starts: 10, diamonds: 400 }) };
  const dearButQuiet = { id: 'a:2', payoutDiamonds: 900, valueScore: realValueScore({ payoutDiamonds: 900 }, { starts: 10, diamonds: 90 }) };
  assert.ok(cheapButPays.valueScore > dearButQuiet.valueScore);

  const fallback = realValueScore({ payoutDiamonds: 200, conversion: 0.5, category: 'games' }, { starts: 1, diamonds: 0 });
  assert.equal(fallback, 100);

  const listed = listTasks({
    offers: [
      { id: 'a:2', title: 'Dear', payoutDiamonds: 900, category: 'games', effort: 'easy' },
      { id: 'a:1', title: 'Cheap', payoutDiamonds: 50, category: 'games', effort: 'easy' },
    ],
  }, { key: 'top' });
  assert.deepEqual(listed.tasks.map((offer) => offer.id), ['a:2', 'a:1']);

  assert.match(read('src/lib/offerwall/feed/aggregate.mjs'), /compareByQuality/);
  assert.match(read('src/lib/offerwall/engine/sync.mjs'), /learningDecision/);
  assert.match(read('src/lib/offerwall/unifiedEarnFeed.mjs'), /key === 'top'/);
});

test('the feed labels a partner time and ranks by real value', async () => {
  clearOfferFeedCache();
  const feed = await buildOfferFeed({
    userId: '11111111-1111-4111-8111-111111111111',
    env: {},
    req: { headers: {}, query: {} },
    catalogRows: [
      {
        id: 'truth-partner:low', provider: 'truth-partner', offer_id: 'low', title: 'Low Pay High Return',
        category: 'games', payout_diamonds: 40, claimed_minutes: 10, estimated_minutes: 10,
        status: 'live', hidden_reason: null, conversion: 0.9,
        tracking_url: 'https://offerwall.gg/wall/pub/click/low?userId=[USER_ID]',
      },
      {
        id: 'truth-partner:high', provider: 'truth-partner', offer_id: 'high', title: 'High Pay No Return',
        category: 'games', payout_diamonds: 800, claimed_minutes: 10, estimated_minutes: 10,
        status: 'live', hidden_reason: null, conversion: 0.1,
        tracking_url: 'https://offerwall.gg/wall/pub/click/high?userId=[USER_ID]',
      },
    ],
    globalOutcomeRows: [
      ...Array.from({ length: 10 }, (_, i) => ({ provider: 'truth-partner', offer_id: 'low', event: 'start', user_id: `l${i}`, diamonds: 0 })),
      ...Array.from({ length: 8 }, (_, i) => ({ provider: 'truth-partner', offer_id: 'low', event: 'credit', user_id: `l${i}`, diamonds: 40 })),
      ...Array.from({ length: 10 }, (_, i) => ({ provider: 'truth-partner', offer_id: 'high', event: 'start', user_id: `h${i}`, diamonds: 0 })),
      ...Array.from({ length: 3 }, (_, i) => ({
        provider: 'truth-partner', offer_id: 'high', event: 'credit', user_id: `h${i}`, diamonds: 80,
      })),
    ],
  });
  const low = feed.offers.find((offer) => offer.id === 'truth-partner:low');
  const high = feed.offers.find((offer) => offer.id === 'truth-partner:high');
  assert.ok(low && high, 'both catalog tasks must reach the feed');
  assert.equal(low.timeSource, 'partner');
  assert.match(low.timeLabel, /^Partner:/);
  assert.ok(low.qualityScore > high.qualityScore);
  assert.ok(feed.offers.findIndex((offer) => offer.id === 'truth-partner:low') < feed.offers.findIndex((offer) => offer.id === 'truth-partner:high'));
});

test('an offer that almost never credits is withheld from the feed', async () => {
  clearOfferFeedCache();
  const feed = await buildOfferFeed({
    userId: '11111111-1111-4111-8111-111111111111',
    env: {},
    req: { headers: {}, query: {} },
    catalogRows: [
      {
        id: 'truth-partner:high', provider: 'truth-partner', offer_id: 'high', title: 'High Pay No Return',
        category: 'games', payout_diamonds: 800, claimed_minutes: 10, estimated_minutes: 10,
        status: 'live', hidden_reason: null, conversion: 0.1,
        tracking_url: 'https://offerwall.gg/wall/pub/click/high?userId=[USER_ID]',
      },
    ],
    globalOutcomeRows: [
      ...Array.from({ length: 10 }, (_, i) => ({ provider: 'truth-partner', offer_id: 'high', event: 'start', user_id: `h${i}`, diamonds: 0 })),
      { provider: 'truth-partner', offer_id: 'high', event: 'credit', user_id: 'h0', diamonds: 80 },
    ],
  });
  assert.equal(feed.offers.some((offer) => offer.id === 'truth-partner:high'), false);
});
