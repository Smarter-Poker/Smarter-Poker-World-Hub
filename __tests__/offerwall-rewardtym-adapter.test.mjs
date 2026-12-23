import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clickUrlCarriesUserId,
  isOfferwallAdapter,
  normalizeOffer,
} from '../src/lib/offerwall/adapters/contract.mjs';
import adapter, {
  REWARDTYM_REQUIRED_ENV,
  REWARDTYM_WALL_TILE_DIAMONDS,
  buildRewardtymWallUrl,
} from '../src/lib/offerwall/adapters/rewardtym.mjs';
import { rewardtymSignature } from '../src/lib/offerwall/crypto.mjs';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const PARTNER = 'lt_partner_0123456789abcdef';
const SECRET = 'rewardtym-adapter-fixture-secret';
const ENV = {
  REWARDTYM_PARTNER_ID: PARTNER,
  REWARDTYM_WEBHOOK_SECRET: SECRET,
};

function ctx(overrides = {}) {
  return {
    userId: USER,
    env: ENV,
    ...overrides,
  };
}

function signedBody(fields, secret = SECRET) {
  return { ...fields, signature: rewardtymSignature(fields, secret) };
}

const APPROVED = {
  event_name: 'level_complete',
  user_id: USER,
  lt_campaign_id: 'camp-1',
  campaign_name: 'Fixture Campaign',
  status: 'approved',
  payout_amount: 100,
  currency_name: 'Diamonds',
  payout_usd: 1,
  publisher_payout_usd: 1,
  conversion_id: 'rt-conv-1',
  country: 'US',
  device: 'ios',
};

test('RewardTym adapter matches the shared offerwall contract', () => {
  assert.equal(isOfferwallAdapter(adapter), true);
  assert.equal(adapter.id, 'rewardtym');
  assert.equal(adapter.name, 'RewardTym');
  assert.deepEqual(adapter.requiredEnv, [...REWARDTYM_REQUIRED_ENV]);
});

test('documented wall URL carries partner id and our user subid', () => {
  const url = buildRewardtymWallUrl(ctx());
  assert.equal(
    url,
    `https://rewardtym.online/offerwall?partnerid=${PARTNER}&userid=${USER}`,
  );
  assert.equal(clickUrlCarriesUserId(url, USER), true);
  assert.equal(adapter.buildClickUrl(ctx()), url);
});

test('fetchOffers returns one wall tile because RewardTym has no published per-offer API', async () => {
  const offers = await adapter.fetchOffers(ctx());
  assert.equal(offers.length, 1);
  const tile = offers[0];
  assert.equal(tile.kind, 'wall');
  assert.equal(tile.repeatable, true);
  assert.equal(tile.provider, 'rewardtym');
  assert.equal(tile.payoutDiamonds, REWARDTYM_WALL_TILE_DIAMONDS);
  assert.equal(clickUrlCarriesUserId(tile.clickUrl, USER), true);
  const normalized = normalizeOffer(tile, ENV);
  assert.equal(normalized.id, 'rewardtym:wall');
  assert.equal(normalized.kind, 'wall');
  assert.equal(normalized.payoutDiamonds, REWARDTYM_WALL_TILE_DIAMONDS);
});

test('getFallbackTile returns the same repeatable wall tile', async () => {
  const tile = await adapter.getFallbackTile(ctx());
  const offers = await adapter.fetchOffers(ctx());
  assert.deepEqual(tile, offers[0]);
  assert.equal(tile.kind, 'wall');
  assert.equal(clickUrlCarriesUserId(tile.clickUrl, USER), true);
});

test('missing env or user id yields no wall tile and an empty click URL', async () => {
  assert.deepEqual(await adapter.fetchOffers(ctx({ env: {} })), []);
  assert.equal(await adapter.getFallbackTile(ctx({ env: { REWARDTYM_PARTNER_ID: PARTNER } })), null);
  assert.equal(adapter.buildClickUrl(ctx({ userId: '' })), '');
  assert.equal(buildRewardtymWallUrl({ userId: USER, env: {} }), '');
});

test('buildClickUrl keeps an offer URL that already carries the user subid', () => {
  const clickUrl = `https://rewardtym.online/offerwall?partnerid=${PARTNER}&userid=${USER}&offer=1`;
  assert.equal(adapter.buildClickUrl(ctx({ offer: { clickUrl } })), clickUrl);
  assert.equal(
    adapter.buildClickUrl(ctx({ offer: { clickUrl: 'https://rewardtym.online/offerwall?partnerid=x' } })),
    buildRewardtymWallUrl(ctx()),
  );
});

test('verifyPostback accepts a signed approved RewardTym callback', () => {
  const result = adapter.verifyPostback(ctx({ body: signedBody(APPROVED) }));
  assert.equal(result.verified, true);
  assert.equal(result.status, 'credit');
  assert.equal(result.userId, USER);
  assert.equal(result.transactionId, 'rt-conv-1');
  assert.equal(result.diamonds, 100);
});

test('verifyPostback accepts a signed GET query and rejects a bad signature', () => {
  const fields = Object.fromEntries(
    Object.entries(APPROVED).map(([key, value]) => [key, String(value)]),
  );
  const query = { ...fields, signature: rewardtymSignature(fields, SECRET).toUpperCase() };
  const ok = adapter.verifyPostback(ctx({ query }));
  assert.equal(ok.verified, true);
  assert.equal(ok.status, 'credit');

  const bad = adapter.verifyPostback(ctx({
    body: { ...APPROVED, signature: '00'.repeat(32) },
  }));
  assert.equal(bad.verified, false);

  const reversed = adapter.verifyPostback(ctx({
    body: signedBody({ ...APPROVED, status: 'reversed' }),
  }));
  assert.equal(reversed.verified, true);
  assert.equal(reversed.status, 'reversal');
  assert.equal(reversed.diamonds, -100);
});
