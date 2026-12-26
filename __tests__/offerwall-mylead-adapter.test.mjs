import assert from 'node:assert/strict';
import test from 'node:test';
import myleadAdapter, {
  clearMyleadFeedCache,
  myleadClickUrl,
  myleadFeedEnabled,
  myleadOfferRequestUrl,
  myleadPassesLocalQuality,
  myleadPostbackSignature,
  myleadRequiresBannedAction,
  parseMyleadPostback,
} from '../src/lib/offerwall/adapters/mylead.mjs';
import {
  adapterEnabled,
  clickUrlCarriesUserId,
  isOfferwallAdapter,
  normalizeOffer,
} from '../src/lib/offerwall/adapters/contract.mjs';
import { getProvider, visibleOfferwallProviders } from '../src/lib/offerwall/providers.mjs';
import { createMemoryLedger } from '../src/lib/offerwall/settle.mjs';

const USER = '11111111-2222-4333-8444-555555555555';
const TOKEN = 'mylead-fixture-api-token';
const SECRET = 'mylead-fixture-postback-secret';
const ENV = {
  MYLEAD_API_TOKEN: TOKEN,
  MYLEAD_POSTBACK_SECRET: SECRET,
  MYLEAD_ENABLED: '1',
};

function campaignRow(overrides = {}) {
  return {
    id: 'ml-901',
    name: 'Arcade Puzzle Legend',
    short_description: 'Install and complete tutorial level 5',
    image: 'https://cdn.mylead.example/puzzle.webp',
    payout_decimal: '2.40',
    currency: 'USD',
    model: 'CPI',
    rating: 4.7,
    conversion: 0.88,
    loi: 9,
    devices: ['Android', 'iOS'],
    tracking_link: 'https://track.mylead.example/click?campaign=901&ml_sub1=[ml_sub1]&ml_sub2=[ml_sub2]',
    ...overrides,
  };
}

test('MyLead adapter implements the shared OfferwallAdapter contract and registers postback provider', () => {
  clearMyleadFeedCache();
  assert.equal(isOfferwallAdapter(myleadAdapter), true);
  assert.equal(myleadAdapter.id, 'mylead');
  assert.deepEqual(myleadAdapter.requiredEnv, ['MYLEAD_API_TOKEN']);
  const provider = getProvider('mylead');
  assert.ok(provider);
  assert.equal(provider.name, 'MyLead');
  assert.deepEqual(provider.requiredEnv, ['MYLEAD_POSTBACK_SECRET']);
});

test('MyLead stays hidden when token is missing or MYLEAD_ENABLED is off', async () => {
  clearMyleadFeedCache();
  const fetchImpl = async () => {
    throw new Error('should_not_fetch');
  };
  assert.equal(myleadFeedEnabled({ MYLEAD_API_TOKEN: '', MYLEAD_ENABLED: '1' }), false);
  assert.equal(myleadFeedEnabled({ ...ENV, MYLEAD_ENABLED: '0' }), false);
  assert.equal(myleadFeedEnabled({ MYLEAD_API_TOKEN: TOKEN }), false);
  assert.equal(adapterEnabled(myleadAdapter, { ...ENV, MYLEAD_ENABLED: '0' }), false);
  assert.equal(adapterEnabled(myleadAdapter, { MYLEAD_API_TOKEN: TOKEN, MYLEAD_POSTBACK_SECRET: SECRET }), false);
  assert.equal(adapterEnabled(myleadAdapter, ENV), true);
  assert.equal(
    visibleOfferwallProviders({ ...ENV, MYLEAD_ENABLED: '0' }).some((item) => item.id === 'mylead'),
    false,
  );

  assert.deepEqual(await myleadAdapter.fetchOffers({
    userId: USER,
    env: { ...ENV, MYLEAD_ENABLED: '0' },
    fetchImpl,
  }), []);
  assert.deepEqual(await myleadAdapter.fetchOffers({
    userId: USER,
    env: { ...ENV, MYLEAD_API_TOKEN: '' },
    fetchImpl,
  }), []);
  assert.equal(await myleadAdapter.getFallbackTile({ userId: USER, env: ENV }), null);
});

test('MyLead click URL carries user UUID in ml_sub1 and never exposes secrets', () => {
  clearMyleadFeedCache();
  const url = myleadClickUrl(
    'https://track.mylead.example/go?c=901&ml_sub1=[ml_sub1]&ml_sub2=[ml_sub2]',
    { userId: USER, offerId: 'ml-901' },
  );
  assert.equal(clickUrlCarriesUserId(url, USER), true);
  assert.equal(url.includes(TOKEN), false);
  assert.equal(url.includes(SECRET), false);
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('ml_sub1'), USER);
  assert.equal(parsed.searchParams.get('ml_sub2'), 'ml-901');

  assert.equal(
    myleadClickUrl('https://mylead.global/offerwall?ml_sub1=[ml_sub1]', { userId: USER }),
    '',
  );
});

test('MyLead quality gate enforces 4+ stars, $1 = 100 Diamonds, ROE-8 blocks, and allows cold-click conversion', async () => {
  clearMyleadFeedCache();
  const rows = [
    campaignRow({ id: 'good', payout_decimal: '3.50', rating: 4.6, conversion: 0.91 }),
    campaignRow({ id: 'low-stars', rating: 3.8, conversion: 0.95 }),
    campaignRow({ id: 'cold-cvr', payout_decimal: '1.20', rating: 4.9, conversion: 0.35 }),
    campaignRow({ id: 'casino', name: 'Royal Casino Slots', description: 'Make a $10 deposit' }),
    campaignRow({ id: 'cps', name: 'Cashback Shopping', model: 'CPS' }),
    campaignRow({ id: 'card', name: 'Gold Credit Card Trial', description: 'Paid trial signup' }),
  ];

  assert.equal(myleadRequiresBannedAction(rows[3]), true);
  assert.equal(myleadRequiresBannedAction(rows[4]), true);
  assert.equal(myleadPassesLocalQuality(rows[1]), false);
  assert.equal(myleadPassesLocalQuality(rows[2]), true);

  let seenAuth = '';
  const offers = await myleadAdapter.fetchOffers({
    userId: USER,
    env: ENV,
    country: 'US',
    completedOfferIds: ['mylead:done'],
    fetchImpl: async (url, init) => {
      assert.equal(url, myleadOfferRequestUrl({ env: ENV, country: 'US' }));
      seenAuth = init?.headers?.Authorization || '';
      return {
        ok: true,
        async json() {
          return { campaigns: [...rows, campaignRow({ id: 'done', payout_decimal: '1.00' })] };
        },
      };
    },
  });

  assert.equal(seenAuth, `Bearer ${TOKEN}`);
  assert.equal(offers.length, 2);
  assert.equal(offers[0].id, 'good');
  assert.equal(offers[0].payoutDiamonds, 350);
  assert.equal(offers[1].id, 'cold-cvr');
  assert.equal(offers[1].payoutDiamonds, 120);
  const normalized = normalizeOffer(offers[0], ENV);
  assert.equal(normalized?.id, 'mylead:good');
  assert.equal(normalized?.payoutDiamonds, 350);
});

test('MyLead postback verifies secret/HMAC, credits idempotently, reverses, pays 50% screen-out, and caps at 5000', async () => {
  clearMyleadFeedCache();
  const knownUsers = new Set([USER]);
  const day = '2026-12-23';
  const dailyCap = 5000;

  // Unsigned postback is rejected.
  const unsigned = parseMyleadPostback({
    query: { user_id: USER, offer_id: 'ml-901', txid: 'tx-1', payout_decimal: '2.50', status: 'approved' },
    env: ENV,
  });
  assert.equal(unsigned.verified, false);

  // HMAC-signed credit postback ($2.50 -> 250 Diamonds).
  const sig = myleadPostbackSignature({
    userId: USER,
    transactionId: 'tx-1',
    payout: '2.50',
    secret: SECRET,
  });
  const creditEvent = parseMyleadPostback({
    query: {
      user_id: USER,
      offer_id: 'ml-901',
      txid: 'tx-1',
      payout_decimal: '2.50',
      status: 'approved',
      sig,
    },
    env: ENV,
  });
  assert.equal(creditEvent.verified, true);
  assert.equal(creditEvent.kind, 'credit');
  assert.equal(creditEvent.diamonds, 250);

  const ledger = createMemoryLedger();
  const first = await ledger.settle({ ...creditEvent, provider: 'mylead', knownUsers, day, dailyCap });
  assert.equal(first.ok, true);
  assert.equal(first.status, 'credited');
  assert.equal(first.diamonds, 250);
  assert.equal(ledger.balances.get(USER), 250);

  // Duplicate transaction id is idempotent (0 additional Diamonds).
  const duplicate = await ledger.settle({ ...creditEvent, provider: 'mylead', knownUsers, day, dailyCap });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.diamonds, 0);
  assert.equal(ledger.balances.get(USER), 250);

  // Screen-out awards 50% consolation of listed Diamonds (ROE-7: $2.00 listed -> 100 Diamonds, no provider payment).
  const screenoutEvent = parseMyleadPostback({
    query: {
      user_id: USER,
      offer_id: 'ml-902',
      txid: 'tx-screenout',
      payout_decimal: '2.00',
      status: 'screenout',
      secret: SECRET,
    },
    env: ENV,
  });
  assert.equal(screenoutEvent.verified, true);
  assert.equal(screenoutEvent.kind, 'screenout');
  assert.equal(screenoutEvent.listedDiamonds, 200);
  assert.equal(screenoutEvent.diamonds, 0);

  const screenSettled = await ledger.settle({
    ...screenoutEvent,
    payoutUsd: 0, // Provider did not pay on screenout; Smarter.poker awards 50% consolation
    provider: 'mylead',
    knownUsers,
    day,
    dailyCap,
  });
  assert.equal(screenSettled.ok, true);
  assert.equal(screenSettled.status, 'screened_out');
  assert.equal(screenSettled.diamonds, 100);
  assert.equal(ledger.balances.get(USER), 350);

  // Reversal of tx-1 claws back the 250 Diamonds.
  const reversalEvent = parseMyleadPostback({
    query: {
      user_id: USER,
      offer_id: 'ml-901',
      txid: 'tx-1-rev',
      reference_id: 'tx-1',
      payout_decimal: '2.50',
      status: 'rejected',
      secret: SECRET,
    },
    env: ENV,
  });
  assert.equal(reversalEvent.verified, true);
  assert.equal(reversalEvent.kind, 'reversal');
  const reversed = await ledger.settle({ ...reversalEvent, provider: 'mylead', knownUsers, day, dailyCap });
  assert.equal(reversed.status, 'reversed');
  assert.equal(reversed.diamonds, -250);
  assert.equal(ledger.balances.get(USER), 100);

  // Daily cap of 5,000 Diamonds is enforced across credit + screen-out awards.
  // (250 credit + 100 screen-out = 350 used toward today's cap -> 4,650 remaining.)
  const bigCredit = parseMyleadPostback({
    query: {
      user_id: USER,
      offer_id: 'ml-big',
      txid: 'tx-big',
      payout_decimal: '60.00',
      status: 'approved',
      secret: SECRET,
    },
    env: ENV,
  });
  const capped = await ledger.settle({ ...bigCredit, provider: 'mylead', knownUsers, day, dailyCap });
  assert.equal(capped.diamonds, 4650);
  assert.equal(ledger.balances.get(USER), 4750);
  clearMyleadFeedCache();
});
