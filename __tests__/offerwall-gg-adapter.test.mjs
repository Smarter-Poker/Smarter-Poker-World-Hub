import assert from 'node:assert/strict';
import test from 'node:test';
import { offerwallGgSignature } from '../src/lib/offerwall/crypto.mjs';
import {
  clickUrlCarriesUserId,
  isOfferwallAdapter,
  normalizeOffer,
} from '../src/lib/offerwall/adapters/contract.mjs';
import { OFFERWALL_ADAPTERS } from '../src/lib/offerwall/adapters/index.mjs';
import offerwallGgAdapter, {
  isOfferwallGgHostedWallUrl,
  mapOfferwallGgOffer,
  offerwallGgClickUrl,
  offerwallGgOffersRequestUrl,
  offerwallGgPayoutDiamonds,
} from '../src/lib/offerwall/adapters/offerwallgg.mjs';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const PUBLIC_KEY = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
const SECRET = 'gg-fixture-secret';
const ENV = {
  OFFERWALLGG_PUBLIC_KEY: PUBLIC_KEY,
  OFFERWALLGG_SECRET_KEY: SECRET,
  OFFERWALLGG_PLACEMENT_ID: '10149',
};

function sampleApiOffer(overrides = {}) {
  return {
    id: 4021,
    name: 'World of Sea Battle',
    description: 'Build a ship and win your first sea battle.',
    requirements: 'Reach level 10 within 7 days.',
    image: 'https://cdn.example/offers/4021.png',
    categories: ['games'],
    devices: ['android', 'iphone'],
    reward: 1176,
    multipleConversions: false,
    clickUrl: `https://offerwall.gg/wall/${PUBLIC_KEY}/click/4021?userId=${USER}`,
    ...overrides,
  };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
  };
}

test('Offerwall.GG adapter matches the shared contract and stays unregistered', () => {
  assert.equal(isOfferwallAdapter(offerwallGgAdapter), true);
  assert.equal(offerwallGgAdapter.id, 'offerwallgg');
  assert.deepEqual(offerwallGgAdapter.requiredEnv, [
    'OFFERWALLGG_PUBLIC_KEY',
    'OFFERWALLGG_SECRET_KEY',
    'OFFERWALLGG_PLACEMENT_ID',
  ]);
  assert.equal(OFFERWALL_ADAPTERS.some((item) => item.id === 'offerwallgg'), false);
});

test('offers request uses the public key and user subid, never the secret', () => {
  const url = offerwallGgOffersRequestUrl({
    env: ENV,
    userId: USER,
    ip: '93.184.216.34',
    userAgent: 'Mozilla/5.0',
  });
  const parsed = new URL(url);
  assert.equal(parsed.origin + parsed.pathname, 'https://offerwall.gg/api/v1/offers');
  assert.equal(parsed.searchParams.get('appId'), PUBLIC_KEY);
  assert.equal(parsed.searchParams.get('userId'), USER);
  assert.equal(parsed.searchParams.get('ip'), '93.184.216.34');
  assert.equal(parsed.searchParams.get('limit'), '200');
  assert.equal(url.includes(SECRET), false);
});

test('fetchOffers maps the documented catalogue and keeps click URLs attributed', async () => {
  const calls = [];
  const offers = await offerwallGgAdapter.fetchOffers({
    userId: USER,
    env: ENV,
    ip: '93.184.216.34',
    userAgent: 'Mozilla/5.0 (Linux; Android 14)',
    async fetchImpl(url, init) {
      calls.push({ url, init });
      return jsonResponse({
        success: true,
        data: {
          offers: [
            sampleApiOffer(),
            sampleApiOffer({ id: 9, name: 'Zero payout', reward: 0 }),
            sampleApiOffer({
              id: 11,
              name: 'Needs a rebuilt click',
              clickUrl: `https://offerwall.gg/wall/${PUBLIC_KEY}?userId=${USER}`,
            }),
          ],
          pagination: { page: 1, pages: 1, total: 3, perPage: 50 },
          currency: { name: 'Diamonds', perUsd: 100 },
        },
      });
    },
  });

  assert.equal(calls.length, 2);
  assert.equal(calls.some((c) => String(c.url).includes('/api/v1/offers')), true);
  assert.equal(calls.some((c) => String(c.url).includes('/api/v1/surveys')), true);
  assert.equal(calls[0].init.headers['X-Api-Key'], SECRET);
  assert.equal(String(calls[0].url).includes(SECRET), false);
  assert.equal(offers.length, 2);
  assert.equal(offers[0].id, '4021');
  assert.equal(offers[0].title, 'World of Sea Battle');
  assert.equal(offers[0].category, 'games');
  assert.equal(offers[0].payoutDiamonds, 1176);
  assert.equal(offers[0].clickUrl.includes(USER), true);
  assert.equal(clickUrlCarriesUserId(offers[0].clickUrl, USER), true);
  assert.equal(offers[1].id, '11');
  assert.equal(
    offers[1].clickUrl,
    offerwallGgClickUrl({ publicKey: PUBLIC_KEY, offerId: '11', userId: USER }),
  );
  assert.equal(isOfferwallGgHostedWallUrl(offers[0].clickUrl), false);
  assert.equal(isOfferwallGgHostedWallUrl(offers[1].clickUrl), false);

  const normalized = normalizeOffer(offers[0], ENV);
  assert.equal(normalized.id, 'offerwallgg:4021');
  assert.equal(normalized.payoutDiamonds, 1176);
});

test('fetchOffers returns nothing when env or user id is missing', async () => {
  assert.deepEqual(await offerwallGgAdapter.fetchOffers({ userId: USER, env: {} }), []);
  assert.deepEqual(await offerwallGgAdapter.fetchOffers({ userId: '', env: ENV }), []);
});

test('fetchOffers surfaces an upstream HTTP failure', async () => {
  await assert.rejects(
    () => offerwallGgAdapter.fetchOffers({
      userId: USER,
      env: ENV,
      fetchImpl: async () => jsonResponse({ success: false, error: 'Unknown appId.' }, 401),
    }),
    /offerwallgg_http_401/,
  );
});

test('buildClickUrl carries our user subid and never returns the hosted wall', async () => {
  const offerUrl = await offerwallGgAdapter.buildClickUrl({
    userId: USER,
    env: ENV,
    offer: { id: '4021' },
  });
  assert.equal(
    offerUrl,
    `https://offerwall.gg/wall/${PUBLIC_KEY}/click/4021?userId=${USER}`,
  );
  assert.equal(clickUrlCarriesUserId(offerUrl, USER), true);
  assert.equal(isOfferwallGgHostedWallUrl(offerUrl), false);

  const hosted = await offerwallGgAdapter.buildClickUrl({
    userId: USER,
    env: ENV,
    offer: {
      id: '4021',
      clickUrl: `https://offerwall.gg/wall/${PUBLIC_KEY}?userId=${USER}`,
    },
  });
  assert.equal(
    hosted,
    `https://offerwall.gg/wall/${PUBLIC_KEY}/click/4021?userId=${USER}`,
  );

  assert.equal(await offerwallGgAdapter.buildClickUrl({ userId: USER, env: ENV }), '');
});

test('verifyPostback accepts the documented HMAC and rejects a tampered amount', () => {
  const amount = '1750.2857';
  const sig = offerwallGgSignature({
    userId: USER,
    transactionId: 'tx-gg',
    currencyAmount: amount,
    secret: SECRET,
  });
  const credit = offerwallGgAdapter.verifyPostback({
    query: { user: USER, tx: 'tx-gg', amount, status: 'credited', test: '0', sig },
    env: ENV,
  });
  assert.equal(credit.verified, true);
  assert.equal(credit.userId, USER);
  assert.equal(credit.transactionId, 'tx-gg');
  assert.equal(credit.status, 'credit');
  assert.equal(credit.diamonds, 1750);

  const tampered = offerwallGgAdapter.verifyPostback({
    query: { user: USER, tx: 'tx-gg', amount: '1', status: 'credited', sig },
    env: ENV,
  });
  assert.equal(tampered.verified, false);
});

test('getFallbackTile is null because Offerwall.GG has a per-offer API', async () => {
  assert.equal(await offerwallGgAdapter.getFallbackTile({ userId: USER, env: ENV }), null);
  assert.equal(
    isOfferwallGgHostedWallUrl(`https://offerwall.gg/wall/${PUBLIC_KEY}?userId=${USER}`),
    true,
  );
});

test('unpaid or unattributed catalogue rows are dropped', () => {
  assert.equal(mapOfferwallGgOffer(sampleApiOffer({ reward: 0 }), { userId: USER, env: ENV }), null);
  assert.equal(offerwallGgPayoutDiamonds({ payoutUsd: 1.5, reward: 1 }, ENV), 150);
  assert.equal(
    mapOfferwallGgOffer(sampleApiOffer({ clickUrl: '' }), { userId: '', env: ENV }),
    null,
  );
});
