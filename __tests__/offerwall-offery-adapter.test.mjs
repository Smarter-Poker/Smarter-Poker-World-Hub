import assert from 'node:assert/strict';
import test from 'node:test';
import offeryAdapter, {
  mapOfferyAdapterOffer,
  offeryClickUrl,
  offeryOfferRequestUrl,
  offeryPassesLocalQuality,
  offeryRequiresPayment,
  offeryRestoreUserId,
  offerySignature,
  offeryUserId,
  offeryWallUrl,
} from '../src/lib/offerwall/adapters/offery.mjs';
import {
  clickUrlCarriesUserId,
  isOfferwallAdapter,
  normalizeOffer,
} from '../src/lib/offerwall/adapters/contract.mjs';
import { OFFERWALL_ADAPTERS } from '../src/lib/offerwall/adapters/index.mjs';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const COMPACT = 'aaaaaaaabbbb4ccc8dddeeeeeeeeeeee';
const API_KEY = 'offery-adapter-fixture-key';
const SECRET = 'offery-adapter-fixture-secret';
const ENV = {
  OFFERY_API_KEY: API_KEY,
  OFFERY_SECRET_KEY: SECRET,
};

function paidRow(overrides = {}) {
  const offer = {
    id: '9529',
    name: 'Store Game',
    description: 'Install and open',
    requirements: 'Open the app',
    image: 'https://cdn.example/icon.png',
    ...(overrides.offer || {}),
  };
  return {
    offer,
    payout: { usd: '1.25', reward: '125', currency: 'Diamonds' },
    featured: 'no',
    devices: ['Android'],
    events: [{ name: 'Install', payout: 1.25 }],
    url: `https://offery.io/click/${API_KEY}/9529/USER_ID`,
    ...overrides,
    offer,
  };
}

test('Offery adapter matches the shared contract and stays unregistered on main', () => {
  assert.equal(isOfferwallAdapter(offeryAdapter), true);
  assert.equal(offeryAdapter.id, 'offery');
  assert.deepEqual(offeryAdapter.requiredEnv, ['OFFERY_API_KEY', 'OFFERY_SECRET_KEY']);
  assert.equal(OFFERWALL_ADAPTERS.some((item) => item.id === 'offery'), false);
});

test('Offery user ids are the documented 32-character form and restore to a UUID', () => {
  assert.equal(offeryUserId(USER), COMPACT);
  assert.equal(offeryRestoreUserId(COMPACT), USER);
  assert.equal(offeryRestoreUserId(USER), USER);
  assert.equal(offeryUserId('not-a-user'), '');
});

test('click URLs stay on offery.io and carry the compact user subid', () => {
  const clickUrl = offeryClickUrl(`https://offery.io/click/${API_KEY}/9529/USER_ID`, {
    env: ENV,
    userId: USER,
    offerId: '9529',
  });
  assert.equal(clickUrl, `https://offery.io/click/${API_KEY}/9529/${COMPACT}`);
  assert.equal(clickUrlCarriesUserId(clickUrl, USER), true);
  assert.equal(offeryClickUrl('https://advertiser.example/landing', { env: ENV, userId: USER }), '');
  assert.equal(offeryClickUrl('http://offery.io/click/x', { env: ENV, userId: USER }), '');
  const wall = offeryWallUrl(ENV, USER);
  assert.equal(wall, `https://offery.io/offerwall/${API_KEY}/${COMPACT}`);
});

test('paid Offery rows convert at 100 Diamonds per USD and unpaid rows drop', () => {
  const mapped = mapOfferyAdapterOffer(paidRow(), { env: ENV, userId: USER, share: 1 });
  const normalized = normalizeOffer(mapped, ENV);
  assert.equal(normalized.provider, 'offery');
  assert.equal(normalized.id, 'offery:9529');
  assert.equal(normalized.title, 'Store Game');
  assert.equal(normalized.payoutDiamonds, 125);
  assert.equal(normalized.image, 'https://cdn.example/icon.png');
  assert.deepEqual(normalized.devices, ['android']);
  assert.equal(clickUrlCarriesUserId(normalized.clickUrl, USER), true);

  assert.equal(mapOfferyAdapterOffer(paidRow({ payout: { usd: '0.00' } }), { env: ENV, userId: USER }), null);
  assert.equal(mapOfferyAdapterOffer(paidRow({
    offer: { image: 'http://cdn.example/icon.png' },
  }), { env: ENV, userId: USER }).image, '');
});

test('quality gate exclusions drop payment and <4-star offers while keeping cold-click conversion', () => {
  assert.equal(offeryRequiresPayment(paidRow({
    offer: { name: 'Bank App', requirements: 'Deposit $20 and wager' },
  })), true);
  assert.equal(offeryPassesLocalQuality(paidRow({ rating: 3.9 })), false);
  assert.equal(offeryPassesLocalQuality(paidRow({ conversion: 0.25 })), true);
  assert.equal(offeryPassesLocalQuality(paidRow({ rating: 4.0, conversion: 0.80 })), true);
  assert.equal(mapOfferyAdapterOffer(paidRow({
    offer: { name: 'Credit Card Signup', requirements: 'Apply for a credit card' },
  }), { env: ENV, userId: USER }), null);
  assert.equal(mapOfferyAdapterOffer(paidRow({
    offer: { name: 'Insurance Quote', requirements: 'Get an insurance quote' },
  }), { env: ENV, userId: USER }), null);
  assert.equal(mapOfferyAdapterOffer(paidRow({
    offer: { name: 'Payday Loan', requirements: 'Take a loan' },
  }), { env: ENV, userId: USER }), null);
  assert.equal(mapOfferyAdapterOffer(paidRow({
    offer: { name: 'Paid Trial Box', requirements: 'Start a paid trial' },
  }), { env: ENV, userId: USER }), null);
});

test('fetchOffers calls the Offery Offers API and hides a completed one-time offer', async () => {
  const calls = [];
  const offers = await offeryAdapter.fetchOffers({
    userId: USER,
    env: ENV,
    userAgent: 'Mozilla/5.0 (Linux; Android 14)',
    completedOfferIds: ['9529'],
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'success',
          results: 3,
          data: [
            paidRow(),
            paidRow({
              offer: { id: '9530', name: 'Zero Pay', description: 'Nope', requirements: '', image: '' },
              payout: { usd: '0.00' },
              url: `https://offery.io/click/${API_KEY}/9530/USER_ID`,
            }),
            paidRow({
              offer: {
                id: '9531',
                name: 'Daily PTC',
                description: 'Watch a page',
                requirements: 'Stay 10 seconds',
                image: 'https://cdn.example/ptc.png',
              },
              payout: { usd: '0.10' },
              offer_type: 'ptc',
              devices: ['PC'],
              url: `https://offery.io/click/${API_KEY}/9531/USER_ID`,
            }),
          ],
        }),
      };
    },
  });

  assert.equal(calls.length, 1);
  const request = new URL(calls[0].url);
  assert.equal(request.origin + request.pathname, 'https://offery.io/api/');
  assert.equal(request.searchParams.get('apiKey'), API_KEY);
  assert.equal(request.searchParams.has('device'), false);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Accept, 'application/json');
  assert.equal(offers.length, 1);
  assert.equal(offers[0].id, '9531');
  assert.equal(offers[0].repeatable, true);
  assert.equal(offers[0].payoutDiamonds, 10);
  assert.equal(clickUrlCarriesUserId(offers[0].clickUrl, USER), true);
  assert.equal(new URL(offers[0].clickUrl).hostname, 'offery.io');
});

test('fetchOffers returns nothing without a user id or env', async () => {
  const fetchImpl = async () => {
    throw new Error('should_not_fetch');
  };
  assert.deepEqual(await offeryAdapter.fetchOffers({
    userId: USER,
    env: { OFFERY_API_KEY: API_KEY },
    fetchImpl,
  }), []);
  assert.equal(offeryOfferRequestUrl({ env: {} }), '');
  assert.deepEqual(await offeryAdapter.fetchOffers({
    env: ENV,
    fetchImpl,
  }), []);
});

test('buildClickUrl rewrites a stored offer link with the current user subid', () => {
  const clickUrl = offeryAdapter.buildClickUrl({
    userId: USER,
    env: ENV,
    offer: { id: '9529', clickUrl: `https://offery.io/click/${API_KEY}/9529/USER_ID` },
  });
  assert.equal(clickUrl.includes(COMPACT), true);
  assert.equal(clickUrlCarriesUserId(clickUrl, USER), true);
});

test('verifyPostback accepts a signed Offery callback and rejects a bad signature', () => {
  const reward = '125';
  const transId = 'XX-12345678';
  const signature = offerySignature({
    subId: COMPACT,
    transId,
    reward,
    secret: SECRET,
  });
  const good = offeryAdapter.verifyPostback({
    env: ENV,
    body: {
      subId: COMPACT,
      transId,
      reward,
      payout: '1.25',
      status: '1',
      debug: '0',
      signature,
    },
  });
  assert.equal(good.verified, true);
  assert.equal(good.userId, USER);
  assert.equal(good.transactionId, transId);
  assert.equal(good.diamonds, 125);
  assert.equal(good.status, 'credit');

  const debugSig = offerySignature({
    subId: COMPACT,
    transId: 'XX-debug',
    reward: '125',
    secret: SECRET,
  });
  const debugEvent = offeryAdapter.verifyPostback({
    env: ENV,
    body: {
      subId: COMPACT,
      transId: 'XX-debug',
      reward: '125',
      payout: '1.25',
      status: '1',
      debug: '1',
      signature: debugSig,
    },
  });
  assert.equal(debugEvent.verified, true);
  assert.equal(debugEvent.status, 'test');

  const reversal = offeryAdapter.verifyPostback({
    env: ENV,
    body: {
      subId: COMPACT,
      transId,
      reward,
      payout: '1.25',
      status: '2',
      signature,
    },
  });
  assert.equal(reversal.verified, true);
  assert.equal(reversal.status, 'reversal');
  assert.equal(reversal.diamonds, -125);

  const screenoutSig = offerySignature({
    subId: COMPACT,
    transId: 'XX-screen',
    reward: '80',
    secret: SECRET,
  });
  const screenout = offeryAdapter.verifyPostback({
    env: ENV,
    body: {
      subId: COMPACT,
      transId: 'XX-screen',
      reward: '80',
      payout: '0.80',
      status: 'screenout',
      signature: screenoutSig,
    },
  });
  assert.equal(screenout.verified, true);
  assert.equal(screenout.status, 'screenout');
  assert.equal(screenout.diamonds, 40);

  const bad = offeryAdapter.verifyPostback({
    env: ENV,
    body: {
      subId: COMPACT,
      transId,
      reward,
      payout: '1.25',
      status: '1',
      signature: 'deadbeefdeadbeefdeadbeefdeadbeef',
    },
  });
  assert.equal(bad.verified, false);
});

test('Offery has no fallback wall tile because a per-offer API exists', async () => {
  assert.equal(await offeryAdapter.getFallbackTile({ userId: USER, env: ENV }), null);
});

async function fetchOfferyOffers(fetchImpl) {
  return offeryAdapter.fetchOffers({
    userId: USER,
    env: ENV,
    userAgent: 'Mozilla/5.0 (Linux; Android 14)',
    fetchImpl,
  });
}

function assertHiddenOffery(offers) {
  assert.deepEqual(offers, []);
  assert.equal(offers.some((offer) => String(offer?.clickUrl || '').includes('/offerwall/')), false);
  assert.equal(offers.some((offer) => offer?.kind === 'wall'), false);
}

test('empty data, status error, and HTTP failure hide Offery without throwing', async () => {
  const empty = await fetchOfferyOffers(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ status: 'success', results: 0, data: [] }),
  }));
  assertHiddenOffery(empty);

  const statusError = await fetchOfferyOffers(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ status: 'error', message: 'Placement pending approval', data: [] }),
  }));
  assertHiddenOffery(statusError);

  const httpFailure = await fetchOfferyOffers(async () => ({
    ok: false,
    status: 403,
    json: async () => ({ status: 'error' }),
  }));
  assertHiddenOffery(httpFailure);

  const timeout = await fetchOfferyOffers(async () => {
    const error = new Error('aborted');
    error.name = 'AbortError';
    throw error;
  });
  assertHiddenOffery(timeout);

  const invalidJson = await fetchOfferyOffers(async () => ({
    ok: true,
    status: 200,
    json: async () => {
      throw new SyntaxError('Unexpected token');
    },
  }));
  assertHiddenOffery(invalidJson);

  assert.equal(await offeryAdapter.getFallbackTile({ userId: USER, env: ENV }), null);
});
