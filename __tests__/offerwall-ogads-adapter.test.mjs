import assert from 'node:assert/strict';
import test from 'node:test';
import { ogadsAffSub4 } from '../src/lib/offerwall/crypto.mjs';
import ogadsAdapter, {
  attachOgadsUserSubid,
  mapOgadsAdapterOffer,
} from '../src/lib/offerwall/adapters/ogads.mjs';
import {
  clickUrlCarriesUserId,
  isOfferwallAdapter,
  normalizeOffer,
} from '../src/lib/offerwall/adapters/contract.mjs';
import { filterOffersByQuality } from '../src/lib/offerwall/qualityGate.mjs';
import { OFFERWALL_ADAPTERS } from '../src/lib/offerwall/adapters/index.mjs';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const API_KEY = 'ogads-adapter-fixture-key';
const ENV = {
  OGADS_API_KEY: API_KEY,
  OGADS_AFFILIATE_ID: '50752',
  OGADS_API_ENDPOINT: 'https://appcomplete.org/api/v2',
};

function paidOffer(overrides = {}) {
  return {
    offerid: 44,
    name_short: 'Store Game',
    adcopy: 'Install and open',
    payout: '1.25',
    picture: 'https://cdn.example/icon.png',
    link: 'https://appcomplete.org/aff_c?offer_id=44',
    device: 'iPhone,Android',
    ...overrides,
  };
}

test('OGAds adapter matches the shared contract and stays unregistered', () => {
  assert.equal(isOfferwallAdapter(ogadsAdapter), true);
  assert.equal(ogadsAdapter.id, 'ogads');
  assert.deepEqual(ogadsAdapter.requiredEnv, [
    'OGADS_API_KEY',
    'OGADS_AFFILIATE_ID',
    'OGADS_API_ENDPOINT',
  ]);
  assert.equal(OFFERWALL_ADAPTERS.some((item) => item.id === 'ogads'), false);
});

test('click URLs carry the signed user subid', () => {
  const affSub4 = ogadsAffSub4(USER, API_KEY);
  const clickUrl = attachOgadsUserSubid('https://appcomplete.org/aff_c?offer_id=44', USER, API_KEY);
  const parsed = new URL(clickUrl);
  assert.equal(parsed.searchParams.get('aff_sub4'), affSub4);
  assert.equal(clickUrlCarriesUserId(clickUrl, USER), true);
  assert.equal(clickUrl.includes(USER), true);
  assert.equal(attachOgadsUserSubid('not-a-url', USER, API_KEY), '');
});

test('paid OGAds rows map onto NormalizedOffer and unpaid rows drop', () => {
  const mapped = mapOgadsAdapterOffer(paidOffer(), { userId: USER, apiKey: API_KEY, share: 1 });
  const normalized = normalizeOffer(mapped, ENV);
  assert.equal(normalized.provider, 'ogads');
  assert.equal(normalized.id, 'ogads:44');
  assert.equal(normalized.title, 'Store Game');
  assert.equal(normalized.payoutDiamonds, 125);
  assert.equal(normalized.image, 'https://cdn.example/icon.png');
  assert.deepEqual(normalized.devices, ['ios', 'android']);
  assert.equal(clickUrlCarriesUserId(normalized.clickUrl, USER), true);

  assert.equal(mapOgadsAdapterOffer(paidOffer({ payout: '0.00' }), { userId: USER, apiKey: API_KEY }), null);
  assert.equal(mapOgadsAdapterOffer(paidOffer({ payout: '' }), { userId: USER, apiKey: API_KEY }), null);
  assert.equal(mapOgadsAdapterOffer(paidOffer({ picture: 'http://cdn.example/icon.png' }), {
    userId: USER,
    apiKey: API_KEY,
  }).image, '');
});

test('fetchOffers calls the Offer API with Bearer auth and visitor targeting', async () => {
  const calls = [];
  const offers = await ogadsAdapter.fetchOffers({
    userId: USER,
    env: ENV,
    ip: '192.0.2.10',
    userAgent: 'OfferwallAdapterTest/1.0',
    lang: 'en-US',
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          offers: [
            paidOffer(),
            paidOffer({ offerid: 45, name_short: 'Zero Pay', payout: '0.00' }),
            paidOffer({
              offerid: 46,
              name_short: 'Quick Survey',
              adcopy: 'Answer questions',
              payout: '$0.40',
              link: 'https://appcomplete.org/aff_c?offer_id=46',
              device: 'Desktop',
            }),
          ],
        }),
      };
    },
  });

  assert.equal(calls.length >= 1, true);
  const request = new URL(calls[0].url);
  assert.equal(request.origin + request.pathname, 'https://appcomplete.org/api/v2');
  assert.equal(request.searchParams.get('ip'), '192.0.2.10');
  assert.equal(request.searchParams.get('user_agent'), 'OfferwallAdapterTest/1.0');
  assert.equal(request.searchParams.get('site'), 'smarter.poker');
  assert.equal(request.searchParams.get('lang'), 'en-US');
  assert.equal(request.searchParams.get('aff_sub4'), ogadsAffSub4(USER, API_KEY));
  assert.equal(request.searchParams.has('ctype'), false);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${API_KEY}`);
  assert.equal(calls[0].init.headers.Accept, 'application/json');

  assert.equal(offers.length, 2);
  assert.equal(offers[0].payoutDiamonds, 125);
  assert.equal(offers[1].title, 'Quick Survey');
  assert.equal(offers[1].category, 'surveys');
  for (const offer of offers) {
    assert.equal(clickUrlCarriesUserId(offer.clickUrl, USER), true);
    assert.equal(new URL(offer.clickUrl).searchParams.get('aff_sub4'), ogadsAffSub4(USER, API_KEY));
  }
});

test('fetchOffers returns nothing without visitor IP, user agent, or env', async () => {
  const fetchImpl = async () => {
    throw new Error('should_not_fetch');
  };
  assert.deepEqual(await ogadsAdapter.fetchOffers({
    userId: USER,
    env: ENV,
    userAgent: 'OfferwallAdapterTest/1.0',
    fetchImpl,
  }), []);
  assert.deepEqual(await ogadsAdapter.fetchOffers({
    userId: USER,
    env: ENV,
    ip: '192.0.2.10',
    fetchImpl,
  }), []);
  assert.deepEqual(await ogadsAdapter.fetchOffers({
    userId: USER,
    env: { OGADS_API_KEY: API_KEY },
    ip: '192.0.2.10',
    userAgent: 'OfferwallAdapterTest/1.0',
    fetchImpl,
  }), []);
});

test('buildClickUrl rewrites a stored offer link with the current user subid', () => {
  const clickUrl = ogadsAdapter.buildClickUrl({
    userId: USER,
    env: ENV,
    offer: { clickUrl: 'https://appcomplete.org/aff_c?offer_id=44&aff_sub4=someone-else' },
  });
  assert.equal(new URL(clickUrl).searchParams.get('aff_sub4'), ogadsAffSub4(USER, API_KEY));
  assert.equal(clickUrlCarriesUserId(clickUrl, USER), true);
});

test('verifyPostback accepts a signed OGAds callback and rejects a bad hmac or affiliate', () => {
  const affSub4 = ogadsAffSub4(USER, API_KEY);
  const good = ogadsAdapter.verifyPostback({
    env: ENV,
    ip: '50.18.215.132',
    query: {
      user_id: affSub4,
      payout: '1.25',
      offer_id: '44',
      aff_id: '50752',
      ran: 'ran-9',
      ts: '1797970000',
    },
  });
  assert.equal(good.verified, true);
  assert.equal(good.userId, USER);
  assert.equal(good.transactionId, `44:${USER}:ran-9`);
  assert.equal(good.diamonds, 125);
  assert.equal(good.status, 'credit');

  const badMac = ogadsAdapter.verifyPostback({
    env: ENV,
    ip: '50.18.215.132',
    query: {
      user_id: `${USER}.deadbeefdeadbeef`,
      payout: '1.25',
      offer_id: '44',
      aff_id: '50752',
      ran: 'ran-9',
    },
  });
  assert.equal(badMac.verified, false);

  const badAff = ogadsAdapter.verifyPostback({
    env: ENV,
    ip: '50.18.215.132',
    query: {
      aff_sub4: affSub4,
      payout: '1.25',
      offer_id: '44',
      aff_id: '1',
      ran: 'ran-9',
    },
  });
  assert.equal(badAff.verified, false);
});

test('OGAds has no fallback wall tile', async () => {
  assert.equal(await ogadsAdapter.getFallbackTile({ userId: USER, env: ENV }), null);
});

test('mapOgadsAdapterOffer forwards cvr and epc and populates positive estimatedMinutes', () => {
  const lowCvr = normalizeOffer(
    mapOgadsAdapterOffer(paidOffer({ offerid: 77, cvr: '17.68870', epc: '0.09368', ctype: 1 }), { userId: USER, apiKey: API_KEY }),
    ENV,
  );
  const highCvr = normalizeOffer(
    mapOgadsAdapterOffer(paidOffer({ offerid: 78, cvr: '88.0', epc: '1.10', ctype: 1 }), { userId: USER, apiKey: API_KEY }),
    ENV,
  );
  assert.equal(lowCvr.conversion, '17.68870');
  assert.equal(highCvr.conversion, '88.0');
  assert.ok(lowCvr.estimatedMinutes > 0);
  assert.deepEqual(filterOffersByQuality([lowCvr, highCvr]).map((row) => row.id), ['ogads:77', 'ogads:78']);
});
