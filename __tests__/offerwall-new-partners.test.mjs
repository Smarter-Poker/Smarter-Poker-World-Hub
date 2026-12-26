import assert from 'node:assert/strict';
import test from 'node:test';
import toroxAdapter, { mapToroxOffer, toroxClickUrl, toroxFeedEnabled } from '../src/lib/offerwall/adapters/torox.mjs';
import primeAdapter, { mapPrimeSurvey } from '../src/lib/offerwall/adapters/primesurveys.mjs';
import bradiumAdapter, { bradiumWallUrl } from '../src/lib/offerwall/adapters/bradium.mjs';
import perkoxAdapter, { mapPerkoxOffer } from '../src/lib/offerwall/adapters/perkox.mjs';
import { adapterEnabled, isOfferwallAdapter } from '../src/lib/offerwall/adapters/contract.mjs';
import { bradiumSignature, bradiumSignatureValid, perkoxPostbackSignature } from '../src/lib/offerwall/crypto.mjs';
import { getProvider } from '../src/lib/offerwall/providers.mjs';
import { getMicroTaskProvider, providerEnabled } from '../src/lib/offerwall/engine/registry.mjs';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

test('new partner adapters stay off until their ENABLED flag is on', () => {
  for (const adapter of [toroxAdapter, primeAdapter, bradiumAdapter, perkoxAdapter]) {
    assert.equal(isOfferwallAdapter(adapter), true, adapter.id);
    assert.equal(adapterEnabled(adapter, {}), false, adapter.id);
  }
  assert.equal(toroxFeedEnabled({ TOROX_PLACEMENT_ID: '1', TOROX_APP_TOKEN: 't' }), false);
  assert.equal(providerEnabled(getMicroTaskProvider('torox'), { TOROX_PLACEMENT_ID: '1', TOROX_APP_TOKEN: 't' }), false);
  assert.equal(providerEnabled(getMicroTaskProvider('cpx'), { CPX_APP_ID: '1', CPX_SECURE_HASH: 'h' }), false);
});

test('Torox maps a paid campaign and signs a click URL that carries the player', () => {
  const env = { TOROX_PLACEMENT_ID: '16444', TOROX_APP_TOKEN: 'torox-token', TOROX_ENABLED: '1' };
  const offer = mapToroxOffer({
    offerId: 19661864,
    name: 'Legend of Mushroom',
    description: 'Play the game',
    payout: 1.25,
    os: 'android',
    geos: 'US',
    userRatingAvg: 4.6,
    userRatingCount: 12,
    image: 'https://static.offertoro.com/icon.jpg',
  }, { env, userId: USER, share: 1, now: 1_700_000_000_000 });
  assert.equal(offer.payoutDiamonds, 125);
  assert.equal(offer.clickUrl.includes(USER), true);
  assert.equal(toroxClickUrl({ env, userId: USER, campaignId: '19661864', now: 1_700_000_000_000 }).includes('sig='), true);
});

test('Prime surveys map publisher payout and stay per player', async () => {
  const env = {
    PRIME_SURVEYS_APP_KEY: 'app',
    PRIME_SURVEYS_API_TOKEN: 'token',
    PRIME_SURVEYS_POSTBACK_SECRET: 'salt',
    PRIMESURVEYS_ENABLED: '1',
  };
  const mapped = mapPrimeSurvey({
    id: '88',
    publisher_payout: '0.80',
    loi: 7,
    survey_url: `https://partners.primeearn.com/s/88?external_user_id=${USER}`,
  }, env, USER);
  assert.equal(mapped.payoutDiamonds, 80);
  assert.equal(mapped.estimatedMinutes, 7);
  const offers = await primeAdapter.fetchOffers({
    env,
    userId: USER,
    ip: '24.1.1.1',
    userAgent: 'test',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        status: 'success',
        surveys: [{ id: '88', publisher_payout: '0.80', loi: 7, survey_url: `https://partners.primeearn.com/s/88?external_user_id=${USER}` }],
      }),
    }),
  });
  assert.equal(offers.length, 1);
});

test('Bradium wall tile carries the player and the postback verifies the raw body', () => {
  const env = {
    BRADIUM_WALL_ID: 'OW-9',
    BRADIUM_WHSEC: 'whsec_fixture',
    BRADIUM_PUBLISHER_ID: 'PUB-9',
    BRADIUM_ENABLED: '1',
  };
  const url = bradiumWallUrl({ userId: USER, env });
  assert.equal(url.includes(USER), true);
  const body = {
    event: 'reward.credited',
    mode: 'live',
    publisher_id: 'PUB-9',
    user_id: USER,
    currency_amount: 125,
    txn_id: 'txn-1',
    offer_id: 'OFR-1',
    status: 'credited',
  };
  const rawBody = JSON.stringify(body);
  const t = Math.floor(Date.now() / 1000);
  const header = `t=${t},v1=${bradiumSignature(t, rawBody, env.BRADIUM_WHSEC)}`;
  assert.equal(bradiumSignatureValid({ header, rawBody, secret: env.BRADIUM_WHSEC }), true);
  const parsed = getProvider('bradium').parse({
    body,
    rawBody,
    headers: { 'x-bradium-signature': header },
    env,
  });
  assert.equal(parsed.verified, true);
  assert.equal(parsed.kind, 'credit');
  assert.equal(parsed.diamonds, 125);
  const reversed = getProvider('bradium').parse({
    body: { ...body, event: 'reward.reversed', status: 'reversed' },
    rawBody: JSON.stringify({ ...body, event: 'reward.reversed', status: 'reversed' }),
    headers: {
      'x-bradium-signature': `t=${t},v1=${bradiumSignature(t, JSON.stringify({ ...body, event: 'reward.reversed', status: 'reversed' }), env.BRADIUM_WHSEC)}`,
    },
    env,
  });
  assert.equal(reversed.kind, 'reversal');
  assert.equal(reversed.transactionId, 'txn-1');
});

test('PerkOX maps a paid offer and verifies the HMAC postback', () => {
  const env = { PERKOX_API_TOKEN: 'tok', PERKOX_APP_ID: '1001', PERKOX_POSTBACK_SECRET: 'perk-secret', PERKOX_ENABLED: '1' };
  const offer = mapPerkoxOffer({
    id: 10001,
    name: 'Kingdom Conquest',
    payout: '1.50',
    thumbnail: 'https://cdn.perkox.com/offers/sample.jpg',
    link: 'https://tracking.perkox.com/click?pub_id={PUB_ID}&offer_id={OFFER_ID}',
    devices: [{ name: 'Android' }],
  }, { env, userId: USER, share: 1 });
  assert.equal(offer.payoutDiamonds, 150);
  assert.equal(offer.clickUrl.includes(USER), true);
  const signature = perkoxPostbackSignature({
    clickId: USER,
    conversionId: '10482',
    payout: '1.50',
    status: 'approved',
    secret: env.PERKOX_POSTBACK_SECRET,
  });
  const parsed = getProvider('perkox').parse({
    query: {
      user_id: USER,
      click_id: USER,
      conversion_id: '10482',
      payout: '1.50',
      status: 'approved',
      signature,
    },
    env,
  });
  assert.equal(parsed.verified, true);
  assert.equal(parsed.diamonds, 150);
  const reversed = getProvider('perkox').parse({
    query: {
      user_id: USER,
      click_id: USER,
      conversion_id: '10482',
      payout: '1.50',
      status: 'reversed',
      signature: perkoxPostbackSignature({
        clickId: USER,
        conversionId: '10482',
        payout: '1.50',
        status: 'reversed',
        secret: env.PERKOX_POSTBACK_SECRET,
      }),
    },
    env,
  });
  assert.equal(reversed.kind, 'reversal');
});
