import test from 'node:test';
import assert from 'node:assert/strict';
import { isChicagoDailySyncWindow, chicagoClock } from '../src/lib/offerwall/engine/chicagoSchedule.mjs';
import { MICRO_TASK_PROVIDERS, providerEnabled } from '../src/lib/offerwall/engine/registry.mjs';
import { evaluateCatalogQuality } from '../src/lib/offerwall/engine/quality.mjs';
import { assignOfferCategory, isFeaturedSmarterSurvey, microTaskArtSrc } from '../src/lib/offerwall/engine/art.mjs';
import { learningDecision, pickFeaturedOffers, summarizeOfferActivity } from '../src/lib/offerwall/engine/learn.mjs';
import { dedupeOffersByHighestPayout } from '../src/lib/offerwall/adapters/contract.mjs';

test('registry lists every current partner and keeps RapidoReach off by default', () => {
  const ids = MICRO_TASK_PROVIDERS.map((item) => item.id);
  for (const id of ['ogads', 'offerwallgg', 'rewardtym', 'admantum', 'rapidoreach', 'offery', 'bitlabs', 'cpx', 'mylead']) {
    assert.ok(ids.includes(id), id);
  }
  const env = {
    RAPIDOREACH_APP_ID: 'app',
    RAPIDOREACH_APP_KEY: 'key',
    RAPIDOREACH_SECRET: 'secret',
  };
  assert.equal(providerEnabled(MICRO_TASK_PROVIDERS.find((item) => item.id === 'rapidoreach'), env), false);
  assert.equal(providerEnabled(MICRO_TASK_PROVIDERS.find((item) => item.id === 'rapidoreach'), { ...env, RAPIDOREACH_ENABLED: '1' }), true);
});

test('quality gate drops blocked categories, ads, low rating, and low conversion', () => {
  assert.equal(evaluateCatalogQuality({
    title: 'Install Fun Game',
    category: 'app-installs',
    clickUrl: 'https://example.test/click',
    rating: 4.5,
    conversion: 0.9,
  }).ok, true);
  assert.equal(evaluateCatalogQuality({
    title: 'Credit Card Signup',
    clickUrl: 'https://example.test/click',
  }).ok, false);
  assert.equal(evaluateCatalogQuality({
    title: 'Zerdice advertisement',
    clickUrl: 'https://example.test/click',
  }).ok, false);
  assert.equal(evaluateCatalogQuality({
    title: 'Low rated app',
    category: 'games',
    clickUrl: 'https://example.test/click',
    rating: 3.2,
  }).ok, false);
  assert.equal(evaluateCatalogQuality({
    title: 'Hosted wall',
    kind: 'wall',
    clickUrl: 'https://example.test/wall',
  }).ok, false);
});

test('dedupe keeps the higher Diamond payout', () => {
  const kept = dedupeOffersByHighestPayout([
    { id: 'ogads:1', title: 'Same Offer', payoutDiamonds: 80, kind: 'offer' },
    { id: 'offery:9', title: 'Same Offer', payoutDiamonds: 120, kind: 'offer' },
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].payoutDiamonds, 120);
});

test('learning hides low success and slow offers, and keeps the survey featured', () => {
  const summaries = summarizeOfferActivity([
    ...Array.from({ length: 10 }, () => ({ provider: 'ogads', offer_id: 'slow', event: 'start' })),
    ...Array.from({ length: 5 }, () => ({ provider: 'ogads', offer_id: 'slow', event: 'credit', diamonds: 20, duration_seconds: 1800 })),
    ...Array.from({ length: 5 }, () => ({ provider: 'ogads', offer_id: 'slow', event: 'screened_out' })),
  ]);
  const decision = learningDecision({ estimatedMinutes: 8 }, summaries[0]);
  assert.equal(decision.hide, true);

  const featured = pickFeaturedOffers([
    { id: 'smarter:player_profile_survey', provider: 'smarter', status: 'featured', payoutDiamonds: 1000, estimatedMinutes: 8 },
    { id: 'ogads:best', provider: 'ogads', status: 'live', payoutDiamonds: 400, estimatedMinutes: 4 },
  ], new Map(), { surveyCompleted: false });
  assert.equal(featured[0], 'smarter:player_profile_survey');
});

test('survey art and category assignment stay on the featured mapping', () => {
  const survey = { id: 'smarter:player_profile_survey', provider: 'smarter', title: 'Smarter.Poker Survey', category: 'surveys' };
  assert.equal(isFeaturedSmarterSurvey(survey), true);
  assert.equal(assignOfferCategory(survey), 'surveys');
  assert.match(microTaskArtSrc(survey), /diamond-tiered-podium/);
});

test('Chicago 4 AM window matches CST and CDT UTC hours', () => {
  const cst = new Date('2026-12-23T10:07:00.000Z');
  const cdt = new Date('2026-07-23T09:07:00.000Z');
  const evening = new Date('2026-12-23T02:40:00.000Z');
  assert.equal(chicagoClock(cst).hour, 4);
  assert.equal(isChicagoDailySyncWindow(cst), true);
  assert.equal(chicagoClock(cdt).hour, 4);
  assert.equal(isChicagoDailySyncWindow(cdt), true);
  assert.equal(isChicagoDailySyncWindow(evening), false);
});
