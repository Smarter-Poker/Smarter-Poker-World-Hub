import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import {
  clickUrlCarriesUserId,
  isOfferwallAdapter,
  normalizeOffer,
} from '../src/lib/offerwall/adapters/contract.mjs';
import { OFFERWALL_ADAPTERS } from '../src/lib/offerwall/adapters/index.mjs';
import admantumAdapter, {
  admantumClickUrl,
  admantumDevice,
  admantumOffersUrl,
  admantumWallUrl,
  normalizeAdmantumOffer,
  normalizeAdmantumOffers,
} from '../src/lib/offerwall/adapters/admantum.mjs';
import { admantumHash } from '../src/lib/offerwall/crypto.mjs';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const APP_ID = '53700';
const SECRET = 'admantum-fixture-secret';
const ENV = { ADMANTUM_APP_ID: APP_ID, ADMANTUM_SECRET_KEY: SECRET };

function sampleApiOffer(overrides = {}) {
  return {
    offer_id: 1163996,
    offer_type: 'CPI',
    offer_title: 'Photoleap: AI Art Photo Editor',
    offer_description: 'Install and run the app',
    offer_image: 'https://admantum.com/offers/img/src/mtebhdk5nq.png',
    offer_link: `https://www.admantum.com/click?offer=1163996&app=${APP_ID}&user=${USER}`,
    offer_payout: 0.35,
    offer_virtual_currency: 750,
    offer_categories: ['Cpi', 'Free'],
    offer_devices: ['iphone', 'ipad'],
    ...overrides,
  };
}

test('AdMantum adapter matches the shared offer contract and stays unregistered here', () => {
  assert.equal(isOfferwallAdapter(admantumAdapter), true);
  assert.equal(admantumAdapter.id, 'admantum');
  assert.deepEqual(admantumAdapter.requiredEnv, ['ADMANTUM_APP_ID', 'ADMANTUM_SECRET_KEY']);
  assert.equal(OFFERWALL_ADAPTERS.some((item) => item.id === 'admantum'), false);
});

test('offers API URL carries app id, user subid, ip and omits single-device choke by default unless strictDevice is true', () => {
  assert.equal(admantumDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), 'iphone');
  assert.equal(admantumDevice('Mozilla/5.0 (Linux; Android 14)'), 'android');
  assert.equal(admantumDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'desktop');
  const url = admantumOffersUrl({
    env: ENV,
    userId: USER,
    ip: '203.0.113.10',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
  });
  const parsed = new URL(url);
  assert.equal(parsed.origin + parsed.pathname, 'https://admantum.com/api/v3/offers/');
  assert.equal(parsed.searchParams.get('appid'), APP_ID);
  assert.equal(parsed.searchParams.get('uid'), USER);
  assert.equal(parsed.searchParams.get('ip'), '203.0.113.10');
  assert.equal(parsed.searchParams.has('device'), false);
  assert.equal(parsed.searchParams.has('secret'), false);
  const strictUrl = admantumOffersUrl({
    env: ENV,
    userId: USER,
    ip: '203.0.113.10',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    strictDevice: true,
  });
  assert.equal(new URL(strictUrl).searchParams.get('device'), 'iphone');
  assert.equal(admantumOffersUrl({ env: { ADMANTUM_APP_ID: '0' }, userId: USER }), '');
});

test('click URLs keep https and rewrite the publisher user subid', () => {
  const rewritten = admantumClickUrl(
    'https://www.admantum.com/click?offer=1163996&app=53700&user=someone-else',
    USER,
  );
  assert.equal(clickUrlCarriesUserId(rewritten, USER), true);
  assert.equal(new URL(rewritten).searchParams.get('user'), USER);
  assert.equal(admantumClickUrl('http://www.admantum.com/click?offer=1', USER), '');
  const wall = admantumWallUrl({ env: ENV, userId: USER });
  assert.equal(wall, `https://www.admantum.com/offers?appid=${APP_ID}&uid=${USER}`);
  assert.equal(clickUrlCarriesUserId(wall, USER), true);
});

test('normalizeAdmantumOffer keeps a paid CPI row and drops a zero payout', () => {
  const kept = normalizeAdmantumOffer(sampleApiOffer(), { userId: USER, env: ENV });
  assert.equal(kept.id, '1163996');
  assert.equal(kept.payoutDiamonds, 35);
  assert.equal(kept.clickUrl.includes(USER), true);
  const feed = normalizeOffer(kept, ENV);
  assert.equal(feed.id, 'admantum:1163996');
  assert.equal(feed.category, 'app-installs');
  assert.deepEqual(feed.devices, ['ios']);
  assert.equal(normalizeAdmantumOffer(sampleApiOffer({ offer_payout: 0 }), { userId: USER, env: ENV }), null);
  assert.equal(normalizeAdmantumOffer(sampleApiOffer({ offer_payout: '' }), { userId: USER, env: ENV }), null);
});

test('fetchOffers reads the documented API payload and skips unpaid rows', async () => {
  const calls = [];
  const offers = await admantumAdapter.fetchOffers({
    userId: USER,
    env: ENV,
    ip: '203.0.113.10',
    userAgent: 'Mozilla/5.0 (Linux; Android 14)',
    fetchImpl: async (url) => {
      calls.push(String(url));
      return {
        ok: true,
        json: async () => ({
          success: true,
          offers_count: 2,
          offers: [
            sampleApiOffer(),
            sampleApiOffer({ offer_id: 2, offer_title: 'Zero Pay', offer_payout: 0 }),
            sampleApiOffer({
              offer_id: 1163931,
              offer_type: 'CPE',
              offer_title: 'Candy Crush',
              offer_payout: 1.5,
              offer_link: 'https://www.admantum.com/click?offer=1163931&app=53700',
              offer_devices: ['android'],
              offer_categories: ['Game', 'Free'],
            }),
          ],
        }),
      };
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0]).searchParams.get('uid'), USER);
  assert.equal(new URL(calls[0]).searchParams.has('device'), false);
  assert.equal(offers.length, 2);
  assert.equal(offers[0].payoutDiamonds, 35);
  assert.equal(offers[1].id, '1163931');
  assert.equal(offers[1].payoutDiamonds, 150);
  assert.equal(clickUrlCarriesUserId(offers[1].clickUrl, USER), true);
  assert.deepEqual(await admantumAdapter.fetchOffers({ userId: USER, env: {} }), []);
});

test('fetchOffers returns an empty list when the API reports failure', async () => {
  const offers = await admantumAdapter.fetchOffers({
    userId: USER,
    env: ENV,
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ success: false, message: 'invalid app id', offers_count: 0 }),
    }),
  });
  assert.deepEqual(offers, []);
  assert.deepEqual(normalizeAdmantumOffers({ success: false, offers: [sampleApiOffer()] }, { userId: USER, env: ENV }), []);
});

test('buildClickUrl uses the offer link when present and the wall otherwise', async () => {
  const fromOffer = await admantumAdapter.buildClickUrl({
    userId: USER,
    env: ENV,
    offer: { clickUrl: 'https://www.admantum.com/click?offer=9&app=53700' },
  });
  assert.equal(clickUrlCarriesUserId(fromOffer, USER), true);
  assert.equal(new URL(fromOffer).searchParams.get('offer'), '9');
  const wall = await admantumAdapter.buildClickUrl({ userId: USER, env: ENV });
  assert.equal(wall, `https://www.admantum.com/offers?appid=${APP_ID}&uid=${USER}`);
});

test('verifyPostback accepts the documented MD5 and rejects a changed hash', () => {
  const amount = '100';
  const hash = admantumHash({ userId: USER, offerId: 'of-9', amount, secret: SECRET });
  assert.equal(hash, createHash('md5').update(`${USER}of-9${amount}${SECRET}`).digest('hex'));
  const body = {
    user_id: USER,
    amount,
    payout: '1.00',
    transaction_id: 'adm-tx-1',
    status: '1',
    offer_id: 'of-9',
    hash: hash.toUpperCase(),
  };
  const credit = admantumAdapter.verifyPostback({ body, env: ENV });
  assert.equal(credit.verified, true);
  assert.equal(credit.status, 'credit');
  assert.equal(credit.userId, USER);
  assert.equal(credit.transactionId, 'adm-tx-1');
  assert.equal(credit.diamonds, 100);

  const queryCredit = admantumAdapter.verifyPostback({ query: body, env: ENV });
  assert.equal(queryCredit.verified, true);

  const reversal = admantumAdapter.verifyPostback({
    body: { ...body, status: '0', transaction_id: 'adm-tx-1-rev', hash },
    env: ENV,
  });
  assert.equal(reversal.verified, true);
  assert.equal(reversal.status, 'reversal');
  assert.equal(reversal.diamonds, -100);

  const bad = admantumAdapter.verifyPostback({
    body: { ...body, hash: '0'.repeat(32) },
    env: ENV,
  });
  assert.equal(bad.verified, false);
});

test('getFallbackTile is null because AdMantum has a per-offer API', async () => {
  assert.equal(await admantumAdapter.getFallbackTile({ userId: USER, env: ENV }), null);
});
