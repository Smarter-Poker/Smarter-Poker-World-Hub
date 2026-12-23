import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterOffersByQuality,
  offerPassesQualityGate,
  readOfferRating,
} from '../src/lib/offerwall/qualityGate.mjs';

function offer(overrides = {}) {
  return {
    id: 'offerwallgg:1',
    provider: 'offerwallgg',
    title: 'Puzzle Quest',
    description: 'Reach level 10',
    category: 'games',
    payoutDiamonds: 120,
    clickUrl: 'https://offerwall.gg/wall/key/click/1?userId=abc',
    kind: 'offer',
    ...overrides,
  };
}

test('quality gate keeps a 4-star game and drops a 3-star game', () => {
  assert.equal(offerPassesQualityGate(offer({ rating: 4 })), true);
  assert.equal(offerPassesQualityGate(offer({ rating: 3.9 })), false);
  assert.equal(readOfferRating({ stars: 8 }), 4);
});

test('quality gate drops gambling, deposit, purchase, card, loan, insurance, and paid trial offers', () => {
  const blocked = [
    'Casino welcome bonus',
    'Make a deposit to continue',
    'Complete a purchase',
    'Enter your credit card',
    'Apply for a loan',
    'Get an insurance quote',
    'Start a paid trial',
  ];
  for (const title of blocked) {
    assert.equal(offerPassesQualityGate(offer({ title })), false, title);
  }
});

test('quality gate ranks remaining offers by payout and likelihood', () => {
  const kept = filterOffersByQuality([
    offer({ id: 'low', title: 'Low Pay', payoutDiamonds: 20, conversion: 0.9 }),
    offer({ id: 'high', title: 'High Pay', payoutDiamonds: 200, conversion: 0.5 }),
    offer({ id: 'gamble', title: 'Sportsbook bet', payoutDiamonds: 900 }),
  ]);
  assert.deepEqual(kept.map((row) => row.id), ['high', 'low']);
});
