import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enabledOfferwallAdapters } from '../src/lib/offerwall/adapters/index.mjs';
import { applyActivity, offerIdFromPostback } from '../src/lib/offerwall/feed/activity.mjs';
import { mapOfferCategory } from '../src/lib/offerwall/feed/categories.mjs';
import { dedupeOffers, normalizeFeedOffer, sortOffers } from '../src/lib/offerwall/feed/normalize.mjs';
import { presentFeed } from '../src/lib/offerwall/feed/aggregate.mjs';

const ENV = { OFFERWALL_USER_SHARE: '1' };

test('a partner joins the feed only when its keys are set, and RapidoReach stays off', () => {
  const ids = enabledOfferwallAdapters({
    OFFERWALLGG_PUBLIC_KEY: 'pub',
    OFFERWALLGG_SECRET_KEY: 'secret',
    OFFERWALLGG_PLACEMENT_ID: '1',
    REWARDTYM_PARTNER_ID: 'partner',
    REWARDTYM_WEBHOOK_SECRET: 'hook',
    ADMANTUM_APP_ID: '53700',
    ADMANTUM_SECRET_KEY: 'adm',
    OGADS_API_KEY: 'key',
    OGADS_AFFILIATE_ID: '50752',
    OGADS_API_ENDPOINT: 'https://trkoffer.org/api/v2',
    RAPIDOREACH_APP_ID: 'app',
    RAPIDOREACH_APP_KEY: 'key',
    RAPIDOREACH_SECRET: 'secret',
  }).map((adapter) => adapter.id);
  assert.deepEqual(ids, ['offerwallgg', 'rewardtym', 'admantum', 'ogads']);
});

test('zero payouts are dropped and the higher Diamond offer wins a duplicate title', () => {
  const low = normalizeFeedOffer({
    provider: 'ogads',
    id: '1',
    title: 'Candy Crush',
    clickUrl: 'https://trkoffer.org/click/1',
    payoutUsd: 1,
  }, ENV);
  const high = normalizeFeedOffer({
    provider: 'admantum',
    id: '2',
    title: 'Candy Crush!',
    clickUrl: 'https://www.admantum.com/click?offer=2',
    payoutUsd: 2.5,
  }, ENV);
  const zero = normalizeFeedOffer({
    provider: 'ogads',
    id: '3',
    title: 'DoorDash',
    clickUrl: 'https://trkoffer.org/click/3',
    payoutUsd: 0,
  }, ENV);
  assert.equal(zero, null);
  assert.equal(low.diamonds, 100);
  assert.equal(high.diamonds, 250);
  const deduped = dedupeOffers([low, high]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].provider, 'admantum');
});

test('categories follow provider words and the default sort is Diamonds per minute', () => {
  assert.equal(mapOfferCategory('CPI install'), 'signups');
  assert.equal(mapOfferCategory(['Game', 'Free']), 'games');
  assert.equal(mapOfferCategory('survey panel'), 'surveys');
  const slow = normalizeFeedOffer({
    provider: 'ogads', id: 'a', title: 'Long Game', clickUrl: 'https://trkoffer.org/a', diamonds: 200, estimatedMinutes: 20, categoryText: 'game',
  }, ENV);
  const quick = normalizeFeedOffer({
    provider: 'ogads', id: 'b', title: 'Short Video', clickUrl: 'https://trkoffer.org/b', diamonds: 40, estimatedMinutes: 2, categoryText: 'video',
  }, ENV);
  const sorted = sortOffers([slow, quick], 'rate');
  assert.equal(sorted[0].offerId, 'b');
});

test('a finished one-time offer leaves the feed, and a started offer stays Pending', () => {
  const offer = normalizeFeedOffer({
    provider: 'admantum',
    id: '99',
    title: 'Install App',
    clickUrl: 'https://www.admantum.com/click?offer=99',
    diamonds: 80,
    repeatable: false,
  }, ENV);
  const wall = normalizeFeedOffer({
    provider: 'rewardtym',
    id: 'wall-rewardtym',
    title: 'Offers From RewardTym',
    clickUrl: 'https://rewardtym.online/offerwall?partnerid=x&userid=y',
    diamonds: 70,
    repeatable: true,
    kind: 'wall',
  }, ENV);
  const hidden = applyActivity([offer, wall], [
    { provider: 'admantum', offer_id: '99', event: 'credit', diamonds: 80 },
  ]);
  assert.equal(hidden.visible.some((item) => item.offerId === '99'), false);
  assert.equal(hidden.visible.some((item) => item.offerId === 'wall-rewardtym'), true);

  const pending = applyActivity([offer], [
    { provider: 'admantum', offer_id: '99', event: 'start' },
  ]);
  assert.equal(pending.pending.length, 1);

  const reversed = applyActivity([offer], [
    { provider: 'admantum', offer_id: '99', event: 'credit', diamonds: 80 },
    { provider: 'admantum', offer_id: '99', event: 'reversal', diamonds: 80 },
  ]);
  assert.equal(reversed.visible.length, 1);
  assert.equal(reversed.visible[0].reversed, true);
});

test('feed health drops only the provider that failed, and postbacks name the offer', () => {
  const offer = normalizeFeedOffer({
    provider: 'ogads', id: '7', title: 'Trial', clickUrl: 'https://trkoffer.org/7', diamonds: 30,
  }, ENV);
  const feed = presentFeed({
    offers: [offer],
    providers: [
      { id: 'ogads', ok: true, count: 1 },
      { id: 'admantum', ok: false, count: 0 },
    ],
    events: [],
    earnedToday: 10,
    dailyCap: 5000,
  });
  assert.equal(feed.health, 'degraded');
  assert.equal(feed.availableCount, 1);
  assert.equal(offerIdFromPostback('admantum', { of_id: '1163996' }, null), '1163996');
  assert.equal(offerIdFromPostback('ogads', { offer_id: '55' }, null), '55');
});
