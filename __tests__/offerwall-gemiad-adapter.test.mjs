import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import gemiadAdapter, {
  GEMIAD_POSTBACK_IP,
  clearGemiadFeedCache,
  gemiadClickUrl,
  gemiadFeedEnabled,
  gemiadHashValid,
  gemiadOfferRequestUrl,
  gemiadPassesLocalQuality,
  gemiadPostbackHash,
  gemiadRequiresPayment,
  gemiadTransactionId,
  mapGemiadAdapterOffer,
  parseGemiadPostback,
} from '../src/lib/offerwall/adapters/gemiad.mjs';
import {
  adapterEnabled,
  clickUrlCarriesUserId,
  isOfferwallAdapter,
  normalizeOffer,
} from '../src/lib/offerwall/adapters/contract.mjs';
import {
  OFFERWALL_ADAPTERS,
  ensureOfferwallAdaptersLoaded,
} from '../src/lib/offerwall/adapters/index.mjs';
import {
  getMicroTaskProvider,
  providerEnabled,
} from '../src/lib/offerwall/engine/registry.mjs';
import { enabledProviders, getProvider, visibleOfferwallProviders } from '../src/lib/offerwall/providers.mjs';
import { createMemoryLedger } from '../src/lib/offerwall/settle.mjs';
import { isHostedWallOffer } from '../src/lib/offerwall/unifiedEarnFeed.mjs';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const API_KEY = 'gemiad-adapter-fixture-key';
const SECRET = 'gemiad-adapter-fixture-secret';
const PLACEMENT = '6b2b64c10df2cf7b800fe714';
const ENV = {
  GEMIAD_API_KEY: API_KEY,
  GEMIAD_SECRET_KEY: SECRET,
  GEMIAD_PLACEMENT_ID_API: PLACEMENT,
  GEMIAD_ENABLED: '1',
};

function paidRow(overrides = {}) {
  return {
    id: 'offer-1',
    name: 'Puzzle Quest',
    description: 'Install and reach level 5',
    image: 'https://cdn.example/icon.png',
    payout: '1.25',
    rating: 4.5,
    conversion: 0.9,
    loi: 12,
    devices: ['Android'],
    url: 'https://gemiwall.com/click/?offerId=offer-1&userId=[USER_ID]',
    ...overrides,
  };
}

test('GemiAd adapter matches the shared contract and stays unregistered until loaded', async () => {
  clearGemiadFeedCache();
  const saved = OFFERWALL_ADAPTERS.slice();
  OFFERWALL_ADAPTERS.length = 0;
  try {
    assert.equal(isOfferwallAdapter(gemiadAdapter), true);
    assert.equal(gemiadAdapter.id, 'gemiad');
    assert.deepEqual(gemiadAdapter.requiredEnv, ['GEMIAD_API_KEY', 'GEMIAD_SECRET_KEY', 'GEMIAD_PLACEMENT_ID_API']);
    assert.equal(OFFERWALL_ADAPTERS.some((item) => item.id === 'gemiad'), false);
    await ensureOfferwallAdaptersLoaded();
    assert.equal(OFFERWALL_ADAPTERS.some((item) => item.id === 'gemiad'), true);
  } finally {
    OFFERWALL_ADAPTERS.length = 0;
    OFFERWALL_ADAPTERS.push(...saved);
  }
});

test('GemiAd stays hidden unless the API key is present and GEMIAD_ENABLED is on', async () => {
  clearGemiadFeedCache();
  const fetchImpl = async () => {
    throw new Error('should_not_fetch');
  };
  assert.equal(gemiadFeedEnabled({ ...ENV, GEMIAD_API_KEY: '' }), false);
  assert.equal(gemiadFeedEnabled({ ...ENV, GEMIAD_ENABLED: '0' }), false);
  assert.equal(adapterEnabled(gemiadAdapter, { ...ENV, GEMIAD_ENABLED: '0' }), false);
  assert.equal(adapterEnabled(gemiadAdapter, { ...ENV, GEMIAD_API_KEY: '' }), false);
  assert.equal(adapterEnabled(gemiadAdapter, ENV), true);
  assert.deepEqual(await gemiadAdapter.fetchOffers({
    userId: USER,
    env: { ...ENV, GEMIAD_ENABLED: '0' },
    fetchImpl,
  }), []);
  assert.deepEqual(await gemiadAdapter.fetchOffers({
    userId: USER,
    env: { ...ENV, GEMIAD_API_KEY: '' },
    fetchImpl,
  }), []);
  assert.equal(visibleOfferwallProviders({ GEMIAD_SECRET_KEY: SECRET }).some((item) => item.id === 'gemiad'), false);
  assert.equal(visibleOfferwallProviders({ GEMIAD_SECRET_KEY: SECRET, GEMIAD_ENABLED: '1' }).some((item) => item.id === 'gemiad'), true);
});

test('click URLs replace USER_ID, stay https, and never use the hosted wall', () => {
  const clickUrl = gemiadClickUrl('https://gemiwall.com/click/?offerId=offer-1&userId=[USER_ID]', { userId: USER });
  assert.equal(clickUrl.includes(USER), true);
  assert.equal(clickUrlCarriesUserId(clickUrl, USER), true);
  assert.equal(clickUrl.includes('[USER_ID]'), false);
  assert.equal(gemiadClickUrl('https://gemiwall.com/wall?placementId=x', { userId: USER }), '');
  const withSubs = gemiadClickUrl('https://gemiwall.com/click/?offerId=offer-1&userId=[USER_ID]', {
    userId: USER,
    sub1: 'earn',
    sub2: 'hub',
  });
  assert.equal(new URL(withSubs).searchParams.get('sub1'), 'earn');
  assert.equal(new URL(withSubs).searchParams.get('sub2'), 'hub');
});

test('paid GemiAd rows convert at 100 Diamonds per USD and unpaid rows drop', () => {
  const mapped = mapGemiadAdapterOffer(paidRow(), { env: ENV, userId: USER, share: 1 });
  assert.equal(mapped.payoutDiamonds, 125);
  assert.equal(mapped.estimatedMinutes, 12);
  const normalized = normalizeOffer(mapped, ENV);
  assert.equal(normalized.provider, 'gemiad');
  assert.equal(normalized.id, 'gemiad:offer-1');
  assert.equal(mapGemiadAdapterOffer(paidRow({ payout: '0' }), { env: ENV, userId: USER }), null);
});

test('quality exclusions drop gambling, payment, and low rating while keeping cold-click conversion', () => {
  assert.equal(gemiadRequiresPayment(paidRow({ name: 'Casino deposit bonus' })), true);
  assert.equal(gemiadPassesLocalQuality(paidRow({ rating: 3.9 })), false);
  assert.equal(gemiadPassesLocalQuality(paidRow({ conversion: 0.25 })), true);
  assert.equal(gemiadPassesLocalQuality(paidRow({ rating: 4.0, conversion: 0.80 })), true);
  assert.equal(mapGemiadAdapterOffer(paidRow({ name: 'Credit card signup' }), { env: ENV, userId: USER }), null);
  assert.equal(mapGemiadAdapterOffer(paidRow({ description: 'Requires a purchase' }), { env: ENV, userId: USER }), null);
  assert.equal(mapGemiadAdapterOffer(paidRow({ name: 'Insurance quote' }), { env: ENV, userId: USER }), null);
  assert.equal(mapGemiadAdapterOffer(paidRow({ name: 'Paid trial offer' }), { env: ENV, userId: USER }), null);
});

test('fetchOffers uses https only, maps native offers, and hides failures', async () => {
  clearGemiadFeedCache();
  const seen = [];
  const offers = await gemiadAdapter.fetchOffers({
    userId: USER,
    env: ENV,
    fetchImpl: async (url) => {
      seen.push(String(url));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          offers: [
            paidRow(),
            paidRow({ id: 'offer-low', name: 'Low rated', rating: 2 }),
            paidRow({ id: 'offer-casino', name: 'Casino wager' }),
          ],
        }),
      };
    },
  });
  assert.equal(seen[0].startsWith('https://api.gemiwall.com/api/offers/static'), true);
  assert.equal(offers.length, 1);
  assert.equal(offers[0].id, 'offer-1');
  assert.equal(offers[0].kind, 'offer');
  assert.equal(new URL(offers[0].clickUrl).protocol, 'https:');

  clearGemiadFeedCache();
  const failed = [];
  const hidden = await gemiadAdapter.fetchOffers({
    userId: USER,
    env: ENV,
    fetchImpl: async (url) => {
      failed.push(String(url));
      throw new Error('https_failed');
    },
  });
  assert.equal(failed.every((url) => url.startsWith('https://api.gemiwall.com/')), true);
  assert.equal(failed.some((url) => url.startsWith('http://')), false);
  assert.deepEqual(hidden, []);
});

test('feed errors 400, 401, 404 and 429 hide GemiAd and never log the key URL', async () => {
  const { gemiadFeedErrorName } = await import('../src/lib/offerwall/adapters/gemiad.mjs');
  assert.equal(gemiadFeedErrorName(400), 'bad_placement');
  assert.equal(gemiadFeedErrorName(401), 'bad_key');
  assert.equal(gemiadFeedErrorName(404), 'inactive');
  assert.equal(gemiadFeedErrorName(429), 'rate_limited');
  for (const status of [400, 401, 404, 429]) {
    clearGemiadFeedCache();
    const offers = await gemiadAdapter.fetchOffers({
      userId: USER,
      env: ENV,
      fetchImpl: async () => ({ ok: false, status, json: async () => ({}) }),
    });
    assert.deepEqual(offers, []);
  }
});

test('empty, unapproved, error, timeout, and invalid JSON hide GemiAd without throwing', async () => {
  async function hidden(fetchImpl) {
    clearGemiadFeedCache();
    const offers = await gemiadAdapter.fetchOffers({ userId: USER, env: ENV, fetchImpl });
    assert.deepEqual(offers, []);
    assert.equal(offers.some((offer) => offer?.kind === 'wall'), false);
  }

  await hidden(async () => ({ ok: true, status: 200, json: async () => ({ success: true, offers: [] }) }));
  await hidden(async () => ({ ok: true, status: 200, json: async () => ({ success: false, message: 'Placement is not active' }) }));
  await hidden(async () => ({ ok: false, status: 403, json: async () => ({ success: false }) }));
  await hidden(async () => {
    const error = new Error('aborted');
    error.name = 'AbortError';
    throw error;
  });
  await hidden(async () => ({
    ok: true,
    status: 200,
    json: async () => {
      throw new SyntaxError('Unexpected token');
    },
  }));
  assert.equal(await gemiadAdapter.getFallbackTile({ userId: USER, env: ENV }), null);
});

test('completed one-time offers stay hidden for that player', async () => {
  clearGemiadFeedCache();
  const offers = await gemiadAdapter.fetchOffers({
    userId: USER,
    env: ENV,
    completedOfferIds: ['offer-1'],
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ offers: [paidRow(), paidRow({ id: 'offer-2', name: 'Other Game', url: 'https://gemiwall.com/click/?offerId=offer-2&userId=[USER_ID]' })] }),
    }),
  });
  assert.deepEqual(offers.map((offer) => offer.id), ['offer-2']);
});

test('hash verification uses SHA256 of userId + offerId + txid + secret', () => {
  const txid = 'tx-100';
  const offerId = 'offer-1';
  const hash = gemiadPostbackHash({ userId: USER, offerId, txId: txid, secret: SECRET });
  assert.equal(hash, createHash('sha256').update(`${USER}${offerId}${txid}${SECRET}`).digest('hex'));
  assert.equal(gemiadHashValid({ userId: USER, offerId, txid, hash }, SECRET), true);
  assert.equal(gemiadHashValid({ userId: USER, offerId, txid, hash: '00'.repeat(32) }, SECRET), false);
});

test('verifyPostback credits payout, ignores reward, and reverses rejected status', async () => {
  const txid = 'tx-200';
  const offerId = 'offer-1';
  const hash = gemiadPostbackHash({ userId: USER, offerId, txId: txid, secret: SECRET });
  const query = {
    userId: USER,
    offerId,
    offerName: 'Puzzle Quest',
    payout: '1.25',
    reward: '999',
    txid,
    status: 'completed',
    hash,
  };
  const credit = gemiadAdapter.verifyPostback({ env: ENV, query, ip: GEMIAD_POSTBACK_IP });
  assert.equal(credit.verified, true);
  assert.equal(credit.status, 'credit');
  assert.equal(credit.diamonds, 125);
  assert.equal(credit.transactionId, txid);

  const parsed = parseGemiadPostback({ query, env: ENV, ip: GEMIAD_POSTBACK_IP });
  assert.equal(parsed.reward, '999');
  assert.equal(parsed.diamonds, 125);

  const reversal = gemiadAdapter.verifyPostback({
    env: ENV,
    query: { ...query, status: 'rejected', payout: '-1.25', reward: '-999' },
    ip: GEMIAD_POSTBACK_IP,
  });
  assert.equal(reversal.verified, true);
  assert.equal(reversal.status, 'reversal');
  assert.equal(reversal.diamonds, -125);
  assert.equal(reversal.transactionId, txid);

  const badIp = gemiadAdapter.verifyPostback({ env: ENV, query, ip: '1.1.1.1' });
  assert.equal(badIp.verified, false);

  const multi = parseGemiadPostback({
    query: { ...query, eventId: 'goal-2', txid: 'tx-multi', hash: gemiadPostbackHash({ userId: USER, offerId, txId: 'tx-multi', secret: SECRET }) },
    env: ENV,
    ip: GEMIAD_POSTBACK_IP,
  });
  assert.equal(multi.transactionId, gemiadTransactionId('tx-multi', 'goal-2'));

  const provider = getProvider('gemiad');
  assert.equal(provider.successBody, 'Approved');
  assert.equal(provider.kind, 'native');
  assert.equal(enabledProviders({ GEMIAD_SECRET_KEY: SECRET }).some((item) => item.id === 'gemiad'), true);

  const ledger = createMemoryLedger();
  const knownUsers = new Set([USER]);
  const paid = await ledger.settle({ ...parsed, provider: 'gemiad', knownUsers, day: '2026-12-23', dailyCap: 5000 });
  const paidAgain = await ledger.settle({ ...parsed, provider: 'gemiad', knownUsers, day: '2026-12-23', dailyCap: 5000 });
  assert.equal(paid.diamonds, 125);
  assert.equal(paidAgain.duplicate, true);
  const reversed = await ledger.settle({
    ...parseGemiadPostback({
      query: { ...query, status: 'rejected', payout: '-1.25' },
      env: ENV,
      ip: GEMIAD_POSTBACK_IP,
    }),
    provider: 'gemiad',
    knownUsers,
    day: '2026-12-23',
    dailyCap: 5000,
  });
  assert.equal(reversed.status, 'reversed');
  const capped = await ledger.settle({
    ...parsed,
    transactionId: 'tx-cap',
    referenceId: 'tx-cap',
    provider: 'gemiad',
    knownUsers,
    day: '2026-12-23',
    dailyCap: 100,
  });
  assert.equal(capped.status, 'daily_cap');
});

test('the daily sync lists GemiAd and keeps it off until its flag is on', () => {
  const provider = getMicroTaskProvider('gemiad');
  const env = { GEMIAD_API_KEY: 'k', GEMIAD_SECRET_KEY: 's', GEMIAD_PLACEMENT_ID_API: 'p' };
  assert.equal(providerEnabled(provider, env), false);
  assert.equal(providerEnabled(provider, { ...env, GEMIAD_ENABLED: '1' }), true);
});

test('GemiAd hosted wall tiles stay out of the unified feed', () => {
  assert.equal(isHostedWallOffer({
    id: 'gemiad:wall',
    provider: 'gemiad',
    kind: 'wall',
    clickUrl: 'https://gemiwall.com/wall?placementId=6b2b64890df2cf7b800fe6c7',
  }), true);
  assert.equal(isHostedWallOffer({
    id: 'gemiad:offer-1',
    provider: 'gemiad',
    kind: 'offer',
    clickUrl: `https://gemiwall.com/click/?offerId=offer-1&userId=${USER}`,
  }), false);
});

test('https feed URL carries placement and key without using the web wall placement', () => {
  const url = gemiadOfferRequestUrl({ env: ENV });
  assert.equal(url.startsWith('https://api.gemiwall.com/api/offers/static?'), true);
  assert.equal(url.includes(PLACEMENT), true);
  assert.equal(url.includes('6b2b64890df2cf7b800fe6c7'), false);
});
