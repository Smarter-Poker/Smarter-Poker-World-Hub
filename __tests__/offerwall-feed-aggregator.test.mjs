import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OFFERWALL_ADAPTERS,
  ensureOfferwallAdaptersLoaded,
  registerOfferwallAdapter,
  getOfferwallAdapter,
} from '../src/lib/offerwall/adapters/index.mjs';
import {
  OFFER_FEED_CACHE_MS,
  buildOfferFeed,
  clearOfferFeedCache,
  offerFeedCacheKey,
} from '../src/lib/offerwall/feed/aggregate.mjs';
import { fakeReq, fakeRes, loadRoute } from './helpers/admin-second-factor-harness.mjs';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const OTHER = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';

const FEED_PARTS = [
  'engine/missingSteps', 'feed/playerGuidance', 'payoutHold', 'playerRows', 'postbackInbox', 'savedTasks',
  'earnConsent', 'nativeAppMode', 'bigOfferAlerts', 'deviceTestKit', 'playerTargeting',
  'missingCreditTicket', 'holdLedger', 'providerSupport', 'listedTerms', 'ratings',
  'featuredOfferOfTheDay', 'diamondSpendOptions', 'chipMilestones', 'comebackNudges',
  'partnerKillSwitch',
].map((name) => `../../../src/lib/offerwall/${name}.mjs`);

/** The local token check and the live session check, as the route uses them. */
function signedIn(session = 'alive') {
  return {
    '../../../src/lib/serverAuth': {
      getServerUserWithFallback: async (req, _db, { verifySession }) => {
        const token = String(req.headers.authorization || '').replace('Bearer ', '');
        if (token !== 'good-token') return { user: null, error: 'Invalid Token' };
        await verifySession({ id: USER }, token);
        return { user: { id: USER }, error: null };
      },
    },
    '../../../src/lib/horses/playerSessionAccess.mjs': {
      playerSessionVerdict: async (_db, userId, token) => {
        assert.equal(userId, USER);
        assert.equal(token, 'good-token');
        return session;
      },
    },
  };
}

function sampleOffer(overrides = {}) {
  return {
    id: 'offer-1',
    provider: 'one',
    title: 'Same Game',
    description: 'Play',
    image: 'https://cdn.example/icon.png',
    category: 'games',
    payoutDiamonds: 40,
    estimatedMinutes: 10,
    devices: ['ios'],
    repeatable: false,
    clickUrl: `https://one.example/click?uid=${USER}`,
    ...overrides,
  };
}

function adapter({ id, envName, offers, fail = false }) {
  return {
    id,
    name: id,
    requiredEnv: [envName],
    async fetchOffers() {
      if (fail) throw new Error(`${id}_down`);
      return offers;
    },
    buildClickUrl: ({ userId }) => `https://${id}.example/?u=${userId}`,
    verifyPostback: () => ({ verified: true }),
    getFallbackTile: async () => null,
  };
}

function snapshotAdapters() {
  return OFFERWALL_ADAPTERS.slice();
}

function partnerOffers(feed) {
  return (feed.offers || []).filter((offer) => offer.provider !== 'smarterpoker');
}

function restoreAdapters(saved) {
  OFFERWALL_ADAPTERS.length = 0;
  OFFERWALL_ADAPTERS.push(...saved);
  clearOfferFeedCache();
}

test('every bundled adapter registers without reading a file', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  await ensureOfferwallAdaptersLoaded();
  assert.equal(getOfferwallAdapter('offerwallgg')?.id, 'offerwallgg');
  assert.equal(getOfferwallAdapter('ogads')?.id, 'ogads');
  assert.equal(getOfferwallAdapter('admantum')?.id, 'admantum');
  assert.equal(getOfferwallAdapter('offery')?.id, 'offery');
  assert.equal(getOfferwallAdapter('rewardtym')?.id, 'rewardtym');
  assert.equal(getOfferwallAdapter('smarterpoker')?.id, 'smarterpoker');
  restoreAdapters(saved);
});

test('missing adapter files are skipped and invent no offers', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  await ensureOfferwallAdaptersLoaded();
  assert.equal(getOfferwallAdapter('feed-missing-partner'), null);
  const feed = await buildOfferFeed({
    userId: USER,
    env: {},
    req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' } },
  });
  assert.deepEqual(partnerOffers(feed), []);
  restoreAdapters(saved);
});

test('an adapter that implements the contract joins the feed once registered', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  assert.equal(registerOfferwallAdapter({
      id: 'feed-fixture',
      name: 'Feed Fixture',
      requiredEnv: ['FEED_FIXTURE_KEY'],
      async fetchOffers({ userId }) {
        return [{
          id: 'landed-1',
          provider: 'feed-fixture',
          title: 'Landed Offer',
          description: 'From a file',
          image: '',
          category: 'games',
          payoutDiamonds: 75,
          estimatedMinutes: 5,
          devices: ['web'],
          repeatable: false,
          clickUrl: 'https://fixture.example/?u=' + userId,
        }];
      },
      buildClickUrl({ userId }) { return 'https://fixture.example/?u=' + userId; },
      verifyPostback() { return { verified: true }; },
      async getFallbackTile() { return null; },
    }), true);
  try {
    await ensureOfferwallAdaptersLoaded();
    assert.equal(getOfferwallAdapter('feed-fixture')?.id, 'feed-fixture');
    const feed = await buildOfferFeed({
      userId: USER,
      env: { FEED_FIXTURE_KEY: 'set' },
      req: { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'x-vercel-ip-country': 'US' } },
    });
    assert.equal(partnerOffers(feed).length, 1);
    assert.equal(partnerOffers(feed)[0].id, 'feed-fixture:landed-1');
    assert.equal(partnerOffers(feed)[0].payoutDiamonds, 75);
  } finally {
    restoreAdapters(saved);
  }
});

test('zero or missing payouts drop, and the highest payout wins a duplicate title', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  registerOfferwallAdapter(adapter({
    id: 'one',
    envName: 'ONE_KEY',
    offers: [
      sampleOffer({ id: 'a', payoutDiamonds: 40, provider: 'one', appleAppId: '123456789' }),
      sampleOffer({ id: 'z', title: 'Zero Pay', payoutDiamonds: 0, provider: 'one' }),
      sampleOffer({ id: 'm', title: 'Missing Pay', payoutDiamonds: undefined, payoutUsd: undefined, provider: 'one' }),
    ],
  }));
  registerOfferwallAdapter(adapter({
    id: 'two',
    envName: 'TWO_KEY',
    offers: [
      sampleOffer({
        id: 'b',
        title: 'Same Game!',
        payoutDiamonds: 90,
        provider: 'two',
        clickUrl: `https://two.example/click?uid=${USER}`,
        appleAppId: '123456789',
      }),
    ],
  }));

  const feed = await buildOfferFeed({
    userId: USER,
    env: { ONE_KEY: '1', TWO_KEY: '1' },
    req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' } },
  });
  assert.equal(partnerOffers(feed).length, 1);
  assert.equal(partnerOffers(feed)[0].payoutDiamonds, 90);
  assert.equal(partnerOffers(feed)[0].provider, 'two');
  restoreAdapters(saved);
});

test('a failed provider is dropped and the rest of the feed still returns', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  registerOfferwallAdapter(adapter({
    id: 'good-feed',
    envName: 'GOOD_FEED_KEY',
    offers: [sampleOffer({ id: 'g1', title: 'Good Offer', provider: 'good-feed', payoutDiamonds: 55 })],
  }));
  registerOfferwallAdapter(adapter({
    id: 'bad-feed',
    envName: 'BAD_FEED_KEY',
    offers: [],
    fail: true,
  }));

  const feed = await buildOfferFeed({
    userId: USER,
    env: { GOOD_FEED_KEY: '1', BAD_FEED_KEY: '1' },
    req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' } },
  });
  assert.equal(partnerOffers(feed).length, 1);
  assert.equal(partnerOffers(feed)[0].provider, 'good-feed');
  assert.equal(feed.failures.length, 1);
  assert.equal(feed.failures[0].provider, 'bad-feed');
  restoreAdapters(saved);
});

test('the merged feed caches per user and geo for a few minutes', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  clearOfferFeedCache();
  let calls = 0;
  registerOfferwallAdapter({
    id: 'cache-feed',
    name: 'Cache',
    requiredEnv: ['CACHE_FEED_KEY'],
    async fetchOffers() {
      calls += 1;
      return [sampleOffer({ id: 'c1', title: 'Cached Offer', provider: 'cache-feed', payoutDiamonds: 25 })];
    },
    buildClickUrl: ({ userId }) => `https://cache.example/?u=${userId}`,
    verifyPostback: () => ({ verified: true }),
    getFallbackTile: async () => null,
  });

  const req = { headers: { 'x-vercel-ip-country': 'US', 'x-real-ip': '203.0.113.10', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } };
  const first = await buildOfferFeed({ userId: USER, env: { CACHE_FEED_KEY: '1' }, req, now: 1_000 });
  const second = await buildOfferFeed({ userId: USER, env: { CACHE_FEED_KEY: '1' }, req, now: 1_000 + 30_000 });
  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  assert.equal(calls, 1);

  const otherUser = await buildOfferFeed({ userId: OTHER, env: { CACHE_FEED_KEY: '1' }, req, now: 1_000 + 30_000 });
  assert.equal(otherUser.cached, false);
  assert.equal(calls, 2);

  const later = await buildOfferFeed({
    userId: USER,
    env: { CACHE_FEED_KEY: '1' },
    req,
    now: 1_000 + OFFER_FEED_CACHE_MS + 1,
  });
  assert.equal(later.cached, false);
  assert.equal(calls, 3);
  restoreAdapters(saved);
});

test('AdMantum and RewardTym hosted walls stay hidden', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  registerOfferwallAdapter(adapter({
    id: 'admantum',
    envName: 'ADMANTUM_APP_ID',
    offers: [
      sampleOffer({
        id: 'native-1',
        title: 'Install Native App',
        provider: 'admantum',
        payoutDiamonds: 70,
        clickUrl: `https://admantum.example/?user=${USER}`,
      }),
      sampleOffer({
        id: 'wall',
        title: 'AdMantum Wall',
        provider: 'admantum',
        kind: 'wall',
        payoutDiamonds: 40,
        clickUrl: `https://www.admantum.com/offers?uid=${USER}`,
      }),
    ],
  }));
  registerOfferwallAdapter(adapter({
    id: 'rewardtym',
    envName: 'REWARDTYM_PARTNER_ID',
    offers: [
      sampleOffer({
        id: 'wall',
        title: 'RewardTym Wall',
        provider: 'rewardtym',
        kind: 'wall',
        payoutDiamonds: 50,
        clickUrl: `https://rewardtym.online/offerwall?userid=${USER}`,
      }),
    ],
  }));

  const feed = await buildOfferFeed({
    userId: USER,
    env: { ADMANTUM_APP_ID: '1', REWARDTYM_PARTNER_ID: '1' },
    req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' } },
  });
  assert.equal(feed.offers.some((offer) => offer.provider === 'admantum' && offer.kind === 'wall'), false);
  assert.equal(feed.offers.some((offer) => offer.provider === 'rewardtym'), false);
  assert.equal(feed.offers.some((offer) => offer.id === 'admantum:native-1'), true);
  restoreAdapters(saved);
});

test('Offerwall.GG is served as native API offers, never a hosted wall tile', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  clearOfferFeedCache();
  registerOfferwallAdapter({
    id: 'offerwallgg',
    name: 'Offerwall.GG',
    requiredEnv: ['OFFERWALLGG_PUBLIC_KEY'],
    async fetchOffers({ userId }) {
      return [sampleOffer({
        id: 'api-1',
        title: 'Offerwall API Offer',
        provider: 'offerwallgg',
        payoutDiamonds: 60,
        clickUrl: `https://offerwall.gg/wall/pub/click/api-1?userId=${userId}`,
      })];
    },
    buildClickUrl: ({ userId }) => `https://offerwall.gg/wall/pub?userId=${userId}`,
    verifyPostback: () => ({ verified: true }),
    async getFallbackTile({ userId }) {
      return sampleOffer({
        id: 'wall',
        title: 'Offerwall.GG Wall',
        provider: 'offerwallgg',
        kind: 'wall',
        payoutDiamonds: 40,
        clickUrl: `https://offerwall.gg/wall/pub?userId=${userId}`,
      });
    },
  });

  const feed = await buildOfferFeed({
    userId: USER,
    env: { OFFERWALLGG_PUBLIC_KEY: 'pub' },
    req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' } },
  });
  assert.equal(feed.offers.some((offer) => offer.provider === 'offerwallgg' && offer.kind === 'wall'), false);
  assert.equal(feed.offers.some((offer) => offer.id === 'offerwallgg:api-1'), true);
  restoreAdapters(saved);
});

test('an empty Offerwall.GG API does not fall back to the hosted wall', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  clearOfferFeedCache();
  registerOfferwallAdapter({
    id: 'offerwallgg',
    name: 'Offerwall.GG',
    requiredEnv: ['OFFERWALLGG_PUBLIC_KEY'],
    async fetchOffers() { return []; },
    buildClickUrl: ({ userId }) => `https://offerwall.gg/wall/pub?userId=${userId}`,
    verifyPostback: () => ({ verified: true }),
    async getFallbackTile({ userId }) {
      return sampleOffer({
        id: 'wall',
        title: 'Offerwall.GG Wall',
        provider: 'offerwallgg',
        kind: 'wall',
        payoutDiamonds: 40,
        clickUrl: `https://offerwall.gg/wall/pub?userId=${userId}`,
      });
    },
  });

  const feed = await buildOfferFeed({
    userId: USER,
    env: { OFFERWALLGG_PUBLIC_KEY: 'pub' },
    req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' } },
  });
  assert.equal(partnerOffers(feed).length, 0);
  restoreAdapters(saved);
});

test('the featured Player Survey stays at the top of the feed', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  registerOfferwallAdapter(adapter({
    id: 'one',
    envName: 'ONE_KEY',
    offers: [
      sampleOffer({ id: 'paid', title: 'High Pay Game', payoutDiamonds: 200, provider: 'one' }),
      sampleOffer({
        id: 'player-survey',
        title: 'Smarter.poker Player Survey',
        category: 'surveys',
        payoutDiamonds: 25,
        provider: 'one',
        featured: true,
      }),
    ],
  }));
  const feed = await buildOfferFeed({
    userId: USER,
    env: { ONE_KEY: '1' },
    req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' } },
  });
  assert.equal(feed.featured?.id, 'smarterpoker:player-survey');
  assert.equal(feed.offers[0].id, 'smarterpoker:player-survey');
  assert.equal(feed.offers.some((offer) => offer.id === 'one:paid'), true);
  restoreAdapters(saved);
});

test('RapidoReach stays off the feed unless RAPIDOREACH_ENABLED is on', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  registerOfferwallAdapter(adapter({
    id: 'rapidoreach',
    envName: 'RAPIDOREACH_APP_ID',
    offers: [sampleOffer({
      id: 'rr1',
      title: 'Rapido Survey',
      provider: 'rapidoreach',
      payoutDiamonds: 80,
      clickUrl: `https://rapid.example/?u=${USER}`,
    })],
  }));
  // adapter() only lists one env name; RapidoReach also needs the hide flag.
  const rapid = OFFERWALL_ADAPTERS.find((item) => item.id === 'rapidoreach');
  rapid.requiredEnv = ['RAPIDOREACH_APP_ID', 'RAPIDOREACH_APP_KEY', 'RAPIDOREACH_SECRET'];

  const keys = {
    RAPIDOREACH_APP_ID: 'app',
    RAPIDOREACH_APP_KEY: 'key',
    RAPIDOREACH_SECRET: 'secret',
  };
  const hidden = await buildOfferFeed({ userId: USER, env: keys, req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' } } });
  assert.equal(partnerOffers(hidden).length, 0);

  clearOfferFeedCache();
  const shown = await buildOfferFeed({
    userId: USER,
    env: { ...keys, RAPIDOREACH_ENABLED: '1' },
    req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' } },
  });
  assert.equal(partnerOffers(shown).length, 1);
  assert.equal(partnerOffers(shown)[0].provider, 'rapidoreach');
  restoreAdapters(saved);
});

test('feed route identity comes from the session JWT, never query.userId', async () => {
  const source = readFileSync(new URL('../pages/api/offerwall/feed.js', import.meta.url), 'utf8');
  assert.match(source, /getServerUserWithFallback\(req, supabase/);
  assert.equal(source.includes('req.query.userId'), false);
  assert.equal(source.includes('query.userId'), false);

  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  clearOfferFeedCache();
  registerOfferwallAdapter(adapter({
    id: 'jwt-feed',
    envName: 'JWT_FEED_KEY',
    offers: [sampleOffer({
      id: 'j1',
      title: 'Jwt Offer',
      provider: 'jwt-feed',
      payoutDiamonds: 33,
      clickUrl: `https://jwt.example/?u=${USER}`,
    })],
  }));

  const previous = process.env.JWT_FEED_KEY;
  process.env.JWT_FEED_KEY = '1';
  try {
    const route = await loadRoute('pages/api/offerwall/feed.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': {
          createClient: () => ({
            auth: {
              getUser: async (token) => (
                token === 'good-token'
                  ? { data: { user: { id: USER } }, error: null }
                  : { data: { user: null }, error: { message: 'bad jwt' } }
              ),
            },
          }),
        },
        ...signedIn(),
        '../../../src/lib/apiRateLimit': {
          applyRateLimit: () => true,
          LIMITS: { read: {} },
        },
      },
      real: [
        '../../../src/lib/offerwall/feedIntelligence.mjs',
        '../../../src/lib/playerSurvey/constants.mjs',
        '../../../src/lib/offerwall/providers.mjs',
        '../../../src/lib/offerwall/feed/aggregate.mjs',
        '../../../src/lib/offerwall/campaignScreen.mjs',
        ...FEED_PARTS,
      ],
    });

    const denied = fakeRes();
    await route.default(fakeReq({ query: { userId: OTHER } }), denied);
    assert.equal(denied.statusCode, 401);

    const res = fakeRes();
    await route.default(fakeReq({
      headers: { authorization: 'Bearer good-token' },
      query: { userId: OTHER },
    }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.userId, USER);
    assert.deepEqual(partnerOffers(res.body), [], 'the live adapter cannot inject unreviewed tasks');
    assert.equal(res.body.dailyCap, null);
    assert.equal(res.body.unlimited, true);
    assert.equal(Array.isArray(res.body.categories), true);
    assert.equal(Array.isArray(res.body.completed), true);
    assert.equal(Array.isArray(res.body.inProgress), true);
    assert.equal(Array.isArray(res.body.failures), true);
    assert.equal(res.body.offers.some((offer) => offer.provider === 'smarterpoker'), true);
  } finally {
    if (previous === undefined) delete process.env.JWT_FEED_KEY;
    else process.env.JWT_FEED_KEY = previous;
    restoreAdapters(saved);
  }
});

test('completed player surveys disappear from the feed and do not collide in the cache', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  clearOfferFeedCache();

  try {
    assert.notEqual(
      offerFeedCacheKey({ userId: USER, surveyCompleted: false }),
      offerFeedCacheKey({ userId: USER, surveyCompleted: true }),
    );
    const open = await buildOfferFeed({ userId: USER, env: {}, req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' } }, surveyCompleted: false });
    assert.equal(open.offers.some((offer) => offer.provider === 'smarterpoker'), true);

    const done = await buildOfferFeed({ userId: USER, env: {}, req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' } }, surveyCompleted: true });
    assert.equal(done.offers.some((offer) => offer.provider === 'smarterpoker'), false);
    assert.equal(done.featured, null);

    const route = await loadRoute('pages/api/offerwall/feed.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': {
          createClient: () => ({
            auth: {
              getUser: async () => ({ data: { user: { id: USER } }, error: null }),
            },
            from: () => ({
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { completed_at: '2026-12-23T06:00:00Z', rewarded_at: '2026-12-23T06:00:00Z', status: 'rewarded', attempt_count: 1 },
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        },
        ...signedIn(),
        '../../../src/lib/apiRateLimit': {
          applyRateLimit: () => true,
          LIMITS: { read: {} },
        },
      },
      real: [
        '../../../src/lib/offerwall/feedIntelligence.mjs',
        '../../../src/lib/playerSurvey/constants.mjs',
        '../../../src/lib/offerwall/providers.mjs',
        '../../../src/lib/offerwall/feed/aggregate.mjs',
        '../../../src/lib/offerwall/campaignScreen.mjs',
        ...FEED_PARTS,
      ],
    });
    const res = fakeRes();
    await route.default(fakeReq({ headers: { authorization: 'Bearer good-token' } }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.offers.some((offer) => offer.provider === 'smarterpoker'), false);
    assert.equal(res.body.featured, null);
  } finally {
    restoreAdapters(saved);
  }
});

test('buildOfferFeed stamps CSP-safe first-party WebP hero art onto third-party partner offer images', async () => {
  const saved = snapshotAdapters();
  OFFERWALL_ADAPTERS.length = 0;
  clearOfferFeedCache();
  try {
      registerOfferwallAdapter(adapter({
      id: 'csp-partner',
      envName: 'CSP_PARTNER_KEY',
      offers: [
        sampleOffer({
          id: 'ext-img',
          provider: 'csp-partner',
          title: 'JustPlay',
          category: 'app-installs',
          image: 'https://cdn.admantum.com/icons/justplay.png',
          payoutDiamonds: 120,
          clickUrl: `https://csp.example/?u=${USER}`,
        }),
        sampleOffer({
          id: 'own-img',
          provider: 'csp-partner',
          title: 'Own Art Game',
          category: 'games',
          image: 'https://smarter.poker/images/micro-tasks/diamond-tiered-podium.webp',
          payoutDiamonds: 80,
          clickUrl: `https://csp.example/?u=${USER}`,
        }),
      ],
    }));

    const feed = await buildOfferFeed({
      userId: USER,
      env: { CSP_PARTNER_KEY: '1' },
      req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' } },
      surveyCompleted: true,
    });
    const ext = feed.offers.find((row) => row.id === 'csp-partner:ext-img');
    const own = feed.offers.find((row) => row.id === 'csp-partner:own-img');
    assert.equal(ext?.partnerImage, undefined, 'the partner address of a picture never reaches a device');
    assert.match(ext?.image || '', /^https:\/\/smarter\.poker\/images\/micro-tasks\/.+\.webp$/);
    assert.equal(own?.image, 'https://smarter.poker/images/micro-tasks/diamond-tiered-podium.webp');
  } finally {
    restoreAdapters(saved);
  }
});

test('a revoked or uncheckable session gets no feed', async () => {
  for (const [session, status] of [['revoked', 401], ['unknown', 503]]) {
    const route = await loadRoute('pages/api/offerwall/feed.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': { createClient: () => ({}) },
        ...signedIn(session),
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
      },
      real: [
        '../../../src/lib/offerwall/feedIntelligence.mjs',
        '../../../src/lib/playerSurvey/constants.mjs',
        '../../../src/lib/offerwall/providers.mjs',
        '../../../src/lib/offerwall/feed/aggregate.mjs',
        '../../../src/lib/offerwall/campaignScreen.mjs',
        ...FEED_PARTS,
      ],
    });
    const res = fakeRes();
    await route.default(fakeReq({ headers: { authorization: 'Bearer good-token' } }), res);
    assert.equal(res.statusCode, status);
    assert.equal(res.body.offers, undefined);
  }
});
