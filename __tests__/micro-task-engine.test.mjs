import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isChicagoDailySyncWindow, chicagoClock } from '../src/lib/offerwall/engine/chicagoSchedule.mjs';
import { MICRO_TASK_PROVIDERS, providerEnabled } from '../src/lib/offerwall/engine/registry.mjs';
import { fetchProviderCatalog } from '../src/lib/offerwall/engine/fetchCatalog.mjs';
import { evaluateCatalogQuality } from '../src/lib/offerwall/engine/quality.mjs';
import { assignOfferCategory, isFeaturedSmarterSurvey, microTaskArtSrc } from '../src/lib/offerwall/engine/art.mjs';
import { learningDecision, pickFeaturedOffers, summarizeOfferActivity } from '../src/lib/offerwall/engine/learn.mjs';
import { loadAdapterModule, loadRegisteredAdapters } from '../src/lib/offerwall/engine/loadAdapters.mjs';
import offerwallGgAdapter from '../src/lib/offerwall/adapters/offerwallgg.mjs';
import { dedupeOffersByHighestPayout } from '../src/lib/offerwall/adapters/contract.mjs';
import {
  OFFERWALL_ADAPTERS,
  resetOfferwallAdapterLoadForTests,
} from '../src/lib/offerwall/adapters/index.mjs';

test('registry lists every current partner and keeps RapidoReach off by default', () => {
  const ids = MICRO_TASK_PROVIDERS.map((item) => item.id);
  for (const id of ['ogads', 'offerwallgg', 'rewardtym', 'admantum', 'rapidoreach', 'offery', 'bitlabs', 'cpx', 'mylead']) {
    assert.ok(ids.includes(id), id);
  }
  const env = {
    RAPIDOREACH_APP_ID: 'app',
    RAPIDOREACH_APP_KEY: 'key',
    RAPIDOREACH_SECRET: 'secret',
  };
  assert.equal(providerEnabled(MICRO_TASK_PROVIDERS.find((item) => item.id === 'rapidoreach'), env), false);
  assert.equal(providerEnabled(MICRO_TASK_PROVIDERS.find((item) => item.id === 'rapidoreach'), { ...env, RAPIDOREACH_ENABLED: '1' }), true);
});

test('quality gate drops blocked categories, ads, low rating, and low conversion', () => {
  assert.equal(evaluateCatalogQuality({
    title: 'Install Fun Game',
    category: 'app-installs',
    clickUrl: 'https://example.test/click',
    rating: 4.5,
    conversion: 0.9,
  }).ok, true);
  assert.equal(evaluateCatalogQuality({
    title: 'Credit Card Signup',
    clickUrl: 'https://example.test/click',
  }).ok, false);
  assert.equal(evaluateCatalogQuality({
    title: 'Zerdice advertisement',
    clickUrl: 'https://example.test/click',
  }).ok, false);
  assert.equal(evaluateCatalogQuality({
    title: 'Low rated app',
    category: 'games',
    clickUrl: 'https://example.test/click',
    rating: 3.2,
  }).ok, false);
  assert.equal(evaluateCatalogQuality({
    title: 'Hosted wall',
    kind: 'wall',
    clickUrl: 'https://example.test/wall',
  }).ok, false);
  for (const roe8 of [
    { title: 'Liberty Mutual', description: 'Get an auto quote.', clickUrl: 'https://example.test/1' },
    { title: 'RefiMeNow', description: 'Check refinance rates.', clickUrl: 'https://example.test/2' },
    { title: 'Credit Genie', description: 'Link your bank account.', clickUrl: 'https://example.test/3' },
    { title: 'Klover - Instant Cash Advance', description: 'Instant cash advance.', clickUrl: 'https://example.test/4' },
    { title: 'Experian', description: 'Sign up & check credit report for $1', clickUrl: 'https://example.test/5' },
    { title: 'Thrillz - Real Money Games', description: 'Win real cash prizes.', clickUrl: 'https://example.test/6' },
  ]) {
    assert.equal(evaluateCatalogQuality(roe8).ok, false, roe8.title);
  }
  // Cold-click network CVR under 80% is NOT post-start completion failure and stays eligible
  assert.equal(evaluateCatalogQuality({
    title: 'Valid Cvr OGAds Install',
    provider: 'ogads',
    category: 'app-installs',
    conversion: '17.68',
    clickUrl: 'https://example.test/7',
  }).ok, true);
  assert.equal(evaluateCatalogQuality({
    title: 'JustPlay',
    description: 'Play free games.',
    category: 'app-installs',
    clickUrl: 'https://example.test/justplay',
  }).ok, true);
});

test('dedupe keeps the higher Diamond payout', () => {
  const kept = dedupeOffersByHighestPayout([
    { id: 'ogads:1', title: 'Same Offer', payoutDiamonds: 80, kind: 'offer' },
    { id: 'offery:9', title: 'Same Offer', payoutDiamonds: 120, kind: 'offer' },
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].payoutDiamonds, 120);
});

test('learning hides low success and slow offers, and keeps the survey featured', () => {
  const summaries = summarizeOfferActivity([
    ...Array.from({ length: 10 }, () => ({ provider: 'ogads', offer_id: 'slow', event: 'start' })),
    ...Array.from({ length: 5 }, () => ({ provider: 'ogads', offer_id: 'slow', event: 'credit', diamonds: 20, duration_seconds: 1800 })),
    ...Array.from({ length: 5 }, () => ({ provider: 'ogads', offer_id: 'slow', event: 'screened_out' })),
  ]);
  const decision = learningDecision({ estimatedMinutes: 8 }, summaries[0]);
  assert.equal(decision.hide, true);

  const featured = pickFeaturedOffers([
    { id: 'smarter:player_profile_survey', provider: 'smarter', status: 'featured', payoutDiamonds: 1000, estimatedMinutes: 8 },
    { id: 'ogads:best', provider: 'ogads', status: 'live', payoutDiamonds: 400, estimatedMinutes: 4 },
  ], new Map(), { surveyCompleted: false });
  assert.equal(featured[0], 'smarter:player_profile_survey');
});

test('survey art and category assignment stay on the featured mapping', () => {
  const survey = { id: 'smarter:player_profile_survey', provider: 'smarter', title: 'Smarter.Poker Survey', category: 'surveys' };
  assert.equal(isFeaturedSmarterSurvey(survey), true);
  assert.equal(assignOfferCategory(survey), 'surveys');
  assert.match(microTaskArtSrc(survey), /diamond-tiered-podium/);
});

test('Chicago 4 AM window matches CST and CDT UTC hours', () => {
  const cst = new Date('2026-12-23T10:07:00.000Z');
  const cdt = new Date('2026-07-23T09:07:00.000Z');
  const evening = new Date('2026-12-23T02:40:00.000Z');
  assert.equal(chicagoClock(cst).hour, 4);
  assert.equal(isChicagoDailySyncWindow(cst), true);
  assert.equal(chicagoClock(cdt).hour, 4);
  assert.equal(isChicagoDailySyncWindow(cdt), true);
  assert.equal(isChicagoDailySyncWindow(evening), false);
});

test('loadRegisteredAdapters resolves bundled adapters through ensureOfferwallAdaptersLoaded', async () => {
  const saved = OFFERWALL_ADAPTERS.slice();
  OFFERWALL_ADAPTERS.length = 0;
  resetOfferwallAdapterLoadForTests();
  try {
    const loaded = await loadRegisteredAdapters();
    const byId = new Map(loaded.map((row) => [row.provider.id, row.adapter]));
    for (const id of ['ogads', 'offerwallgg', 'rewardtym', 'admantum', 'offery']) {
      assert.equal(byId.get(id)?.id, id);
    }
    assert.equal((await loadAdapterModule('smarterpoker'))?.id, 'smarterpoker');
    assert.equal(await loadAdapterModule('../index'), null);
  } finally {
    OFFERWALL_ADAPTERS.length = 0;
    OFFERWALL_ADAPTERS.push(...saved);
    resetOfferwallAdapterLoadForTests();
  }
});

test('fetchProviderCatalog omits synthetic 8.8.8.8 IP and bot UA for Offerwall.GG when MICRO_TASK_SYNC_IP is unset', async () => {
  const saved = OFFERWALL_ADAPTERS.slice();
  try {
    const provider = MICRO_TASK_PROVIDERS.find((item) => item.id === 'offerwallgg');
    const env = {
      OFFERWALLGG_PUBLIC_KEY: 'pub-key',
      OFFERWALLGG_SECRET_KEY: 'sec-key',
      OFFERWALLGG_PLACEMENT_ID: 'place-id',
    };
    const seenUrls = [];
    await fetchProviderCatalog({
      provider,
      adapter: offerwallGgAdapter,
      env,
      fetchImpl: async (url) => {
        seenUrls.push(String(url));
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: 'success', data: { offers: [] } }),
        };
      },
    });
    assert.equal(seenUrls.length >= 1, true);
    for (const url of seenUrls) {
      assert.equal(url.includes('8.8.8.8'), false, url);
      assert.equal(url.includes('SmarterPokerMicroTaskEngine'), false, url);
      assert.equal(new URL(url).searchParams.has('ip'), false, url);
      assert.equal(new URL(url).searchParams.has('userAgent'), false, url);
    }

    const fallbackUrls = [];
    await fetchProviderCatalog({
      provider,
      adapter: null,
      env,
      fetchImpl: async (url) => {
        fallbackUrls.push(String(url));
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: { offers: [] } }),
        };
      },
    });
    assert.equal(fallbackUrls.length, 1);
    assert.equal(fallbackUrls[0].includes('8.8.8.8'), false);
    assert.equal(new URL(fallbackUrls[0]).searchParams.has('ip'), false);
  } finally {
    OFFERWALL_ADAPTERS.length = 0;
    OFFERWALL_ADAPTERS.push(...saved);
    resetOfferwallAdapterLoadForTests();
  }
});

test('admin micro-task-health page unwraps adminFetch result shape safely', () => {
  const page = readFileSync(new URL('../pages/admin/micro-task-health.js', import.meta.url), 'utf8');
  assert.match(page, /result\?\.redirected/);
  assert.match(page, /result\?\.tokenMissing/);
  assert.match(page, /result\?\.response/);
});
