import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OFFER_CATEGORIES,
  adapterEnabled,
  clickUrlCarriesUserId,
  dedupeOffersByHighestPayout,
  dropUnpaidOffers,
  isolateProvider,
  mapOfferCategory,
  normalizeOffer,
  providerEnabledFlagName,
} from '../src/lib/offerwall/adapters/contract.mjs';
import {
  OFFERWALL_ADAPTERS,
  enabledOfferwallAdapters,
  loadRegisteredOffers,
  registerOfferwallAdapter,
  resetOfferwallAdapterLoadForTests,
} from '../src/lib/offerwall/adapters/index.mjs';

function snapshotAdapters() {
  return OFFERWALL_ADAPTERS.slice();
}

function restoreAdapters(saved) {
  OFFERWALL_ADAPTERS.length = 0;
  OFFERWALL_ADAPTERS.push(...saved);
  resetOfferwallAdapterLoadForTests();
}

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

function sampleOffer(overrides = {}) {
  return {
    id: 'offer-1',
    provider: 'partner',
    title: 'Install The App',
    description: 'Open and run',
    image: 'https://cdn.example/icon.png',
    category: 'app-installs',
    payoutDiamonds: 120,
    estimatedMinutes: 3,
    devices: ['ios', 'android'],
    repeatable: false,
    clickUrl: `https://partner.example/click?uid=${USER}`,
    ...overrides,
  };
}

test('feed categories match the Earn Diamonds chips', () => {
  assert.deepEqual(
    OFFER_CATEGORIES.map((item) => item.label),
    ['Surveys', 'Games', 'App Installs', 'Videos', 'Sign-ups/Trials', 'Shopping/Cashback', 'Quizzes', 'Other'],
  );
  assert.equal(mapOfferCategory('Complete this survey'), 'surveys');
  assert.equal(mapOfferCategory('unknown-xyz'), 'other');
});

test('normalizeOffer keeps a paid offer and drops a missing or zero payout', () => {
  const kept = normalizeOffer(sampleOffer(), {});
  assert.equal(kept.payoutDiamonds, 120);
  assert.equal(kept.id, 'partner:offer-1');
  assert.equal(kept.category, 'app-installs');
  assert.equal(normalizeOffer(sampleOffer({ payoutDiamonds: 0 }), {}), null);
  assert.equal(normalizeOffer(sampleOffer({ payoutDiamonds: undefined, payoutUsd: undefined }), {}), null);
  assert.equal(normalizeOffer(sampleOffer({ clickUrl: '' }), {}), null);
});

test('payoutUsd converts at 100 Diamonds per dollar with the default share', () => {
  const offer = normalizeOffer(sampleOffer({ payoutDiamonds: undefined, payoutUsd: 1.5 }), {});
  assert.equal(offer.payoutDiamonds, 150);
});

test('dropUnpaidOffers and dedupe keep the highest Diamond payout', () => {
  const rows = dropUnpaidOffers([
    sampleOffer({ id: 'a', title: 'Same Game', payoutDiamonds: 40, provider: 'one' }),
    sampleOffer({ id: 'b', title: 'Same Game', payoutDiamonds: 90, provider: 'two' }),
    sampleOffer({ id: 'c', title: 'Zero', payoutDiamonds: 0, provider: 'one' }),
  ], {});
  const deduped = dedupeOffersByHighestPayout(rows);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].payoutDiamonds, 90);
  assert.equal(deduped[0].provider, 'two');
});

test('clickUrl must carry the stable user subid', () => {
  assert.equal(clickUrlCarriesUserId(`https://wall.example/?uid=${USER}`, USER), true);
  assert.equal(clickUrlCarriesUserId(`https://wall.example/?uid=${USER.replace(/-/g, '')}`, USER), true);
  assert.equal(clickUrlCarriesUserId('https://wall.example/?uid=someone-else', USER), false);
});

test('RapidoReach stays disabled until RAPIDOREACH_ENABLED is on', () => {
  const adapter = {
    id: 'rapidoreach',
    name: 'RapidoReach',
    requiredEnv: ['RAPIDOREACH_APP_ID', 'RAPIDOREACH_APP_KEY', 'RAPIDOREACH_SECRET'],
    fetchOffers: async () => [],
    buildClickUrl: () => '',
    verifyPostback: () => ({ verified: false }),
    getFallbackTile: async () => null,
  };
  const keys = {
    RAPIDOREACH_APP_ID: 'app',
    RAPIDOREACH_APP_KEY: 'key',
    RAPIDOREACH_SECRET: 'secret',
  };
  assert.equal(adapterEnabled(adapter, keys), false);
  assert.equal(adapterEnabled(adapter, { ...keys, RAPIDOREACH_ENABLED: '1' }), true);
  assert.equal(providerEnabledFlagName('offerwallgg'), 'OFFERWALLGG_ENABLED');
});

test('optional PROVIDER_ENABLED hides a configured partner', () => {
  const adapter = {
    id: 'partner',
    name: 'Partner',
    requiredEnv: ['PARTNER_API_KEY'],
    fetchOffers: async () => [],
    buildClickUrl: () => '',
    verifyPostback: () => ({ verified: false }),
    getFallbackTile: async () => null,
  };
  assert.equal(adapterEnabled(adapter, { PARTNER_API_KEY: 'k' }), true);
  assert.equal(adapterEnabled(adapter, { PARTNER_API_KEY: 'k', PARTNER_ENABLED: '0' }), false);
  assert.equal(adapterEnabled(adapter, {}), false);
});

test('stub registry starts empty and can load a later adapter', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  resetOfferwallAdapterLoadForTests();
  assert.equal(OFFERWALL_ADAPTERS.length, 0);
  assert.deepEqual(enabledOfferwallAdapters({ PARTNER_API_KEY: 'k' }), []);

  const adapter = {
    id: 'contract-fixture',
    name: 'Fixture',
    requiredEnv: ['CONTRACT_FIXTURE_KEY'],
    async fetchOffers() {
      return [sampleOffer({ provider: 'contract-fixture', clickUrl: `https://fixture.example/?u=${USER}` })];
    },
    buildClickUrl({ userId }) {
      return `https://fixture.example/?u=${userId}`;
    },
    verifyPostback() {
      return { verified: true };
    },
    async getFallbackTile() {
      return null;
    },
  };

  assert.equal(registerOfferwallAdapter(adapter), true);
  assert.equal(registerOfferwallAdapter(adapter), false);
  assert.equal(enabledOfferwallAdapters({}).some((item) => item.id === 'contract-fixture'), false);
  assert.equal(enabledOfferwallAdapters({ CONTRACT_FIXTURE_KEY: 'set' }).some((item) => item.id === 'contract-fixture'), true);

  const loaded = await loadRegisteredOffers({
    userId: USER,
    env: { CONTRACT_FIXTURE_KEY: 'set' },
  });
  const fixtureOffers = loaded.offers.filter((offer) => offer.provider === 'contract-fixture');
  assert.equal(loaded.failures.some((item) => item.provider === 'contract-fixture'), false);
  assert.equal(fixtureOffers.length, 1);
  assert.equal(fixtureOffers[0].provider, 'contract-fixture');

  restoreAdapters(saved);
});

test('a failed provider is isolated from the rest of the feed', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  resetOfferwallAdapterLoadForTests();
  const failed = await isolateProvider('broken', async () => {
    throw new Error('upstream_down');
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.error, 'upstream_down');

  const good = {
    id: 'good-fixture',
    name: 'Good',
    requiredEnv: ['GOOD_FIXTURE_KEY'],
    async fetchOffers() {
      return [sampleOffer({ provider: 'good-fixture', id: 'g1', clickUrl: `https://good.example/?u=${USER}` })];
    },
    buildClickUrl: ({ userId }) => `https://good.example/?u=${userId}`,
    verifyPostback: () => ({ verified: true }),
    getFallbackTile: async () => null,
  };
  const bad = {
    id: 'bad-fixture',
    name: 'Bad',
    requiredEnv: ['BAD_FIXTURE_KEY'],
    async fetchOffers() {
      throw new Error('bad_provider');
    },
    buildClickUrl: () => '',
    verifyPostback: () => ({ verified: false }),
    getFallbackTile: async () => null,
  };

  registerOfferwallAdapter(good);
  registerOfferwallAdapter(bad);
  const loaded = await loadRegisteredOffers({
    userId: USER,
    env: { GOOD_FIXTURE_KEY: '1', BAD_FIXTURE_KEY: '1' },
  });
  assert.equal(loaded.offers.filter((offer) => offer.provider === 'good-fixture').length, 1);
  assert.equal(loaded.offers.some((offer) => offer.provider === 'bad-fixture'), false);
  assert.equal(loaded.failures.some((item) => item.provider === 'bad-fixture'), true);
  restoreAdapters(saved);
});

test('empty fetchOffers uses the fallback wall tile', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  resetOfferwallAdapterLoadForTests();
  const adapter = {
    id: 'survey-fixture',
    name: 'Surveys',
    requiredEnv: ['SURVEY_FIXTURE_KEY'],
    async fetchOffers() { return []; },
    buildClickUrl: ({ userId }) => `https://survey.example/?u=${userId}`,
    verifyPostback: () => ({ verified: true }),
    async getFallbackTile({ userId }) {
      return sampleOffer({
        id: 'wall-survey-fixture',
        provider: 'survey-fixture',
        title: 'Surveys From Surveys',
        category: 'surveys',
        payoutDiamonds: 50,
        repeatable: true,
        kind: 'wall',
        clickUrl: `https://survey.example/?u=${userId}`,
      });
    },
  };
  registerOfferwallAdapter(adapter);
  const loaded = await loadRegisteredOffers({
    userId: USER,
    env: { SURVEY_FIXTURE_KEY: '1' },
  });
  const walls = loaded.offers.filter((offer) => offer.provider === 'survey-fixture');
  assert.equal(walls.length, 1);
  assert.equal(walls[0].kind, 'wall');
  assert.equal(walls[0].repeatable, true);
  restoreAdapters(saved);
});
