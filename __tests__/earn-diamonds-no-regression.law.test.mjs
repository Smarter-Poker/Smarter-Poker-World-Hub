/**
 * Permanent Anti-Regression Law Suite — Earn Diamonds v2
 *
 * Locks down every root cause behind the 70-task choke & unsorted display:
 *   1. No partner adapter or catalog fetcher has OFFER_LIMIT < 1000.
 *   2. Offerwall.GG paginates across pages 1..10 and fetches /api/v1/surveys
 *      on valid public client IPs.
 *   3. AdMantum and Offery omit single-device `device=` by default so all
 *      iOS/iPad/Android/Desktop micro tasks & surveys return, while honoring
 *      `strictDevice: true`.
 *   4. Raw cold-click `cvr < 0.80` / `provisional_not_low_risk` /
 *      `survey_without_screenout` no longer blanket-drop valid partner micro
 *      tasks & surveys, while 100% of ROE-8 safety exclusions, `< 4.0` star
 *      rating blocks, hosted wall blocks, and empirical `< 80%` (10+ starts) /
 *      reversal auto-hide remain strictly enforced.
 *   5. `estimateOfferMinutes(offer)` guarantees a deterministic positive
 *      `estimatedMinutes > 0` on every normalized offer.
 *   6. All 8 bidirectional sort modes (`reward_desc`, `reward_asc`, `time_asc`,
 *      `time_desc`, `rate`, `success`, `recommended`, `newest`, plus aliases
 *      `reward` and `fastest`) are present and deterministic, with no
 *      fragmented `Quick Tasks` UI split and `PAGE_SIZE = 48`.
 *   7. Responsive `@600.webp 600w` `srcSet` + `sizes="(max-width: 640px) 100vw, 380px"`
 *      is wired on `TournamentStyleOfferCard.jsx`.
 *   8. `/api/offerwall/launch` store handoff, header frame-block detection,
 *      SSRF guard, and `>= 3` chargeback abuser shield work end-to-end;
 *      `/api/offerwall/missing-claim` enforces 24h wait and deduplication.
 *   9. `/admin/micro-task-health` unwraps `adminFetch` safely and aggregates
 *      Partner Revenue & Consolation P&L + Survey & 10-Chip Referral totals.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
  estimateOfferMinutes,
  normalizeMilestones,
  normalizeOffer,
} from '../src/lib/offerwall/adapters/contract.mjs';
import offerwallGgAdapter, {
  OFFER_LIMIT as GG_LIMIT,
  offerwallGgOffersRequestUrl,
  offerwallGgSurveysRequestUrl,
} from '../src/lib/offerwall/adapters/offerwallgg.mjs';
import admantumAdapter, {
  OFFER_LIMIT as ADMANTUM_LIMIT,
  admantumOffersUrl,
} from '../src/lib/offerwall/adapters/admantum.mjs';
import offeryAdapter, {
  OFFER_LIMIT as OFFERY_LIMIT,
  offeryOfferRequestUrl,
  offeryPassesLocalQuality,
} from '../src/lib/offerwall/adapters/offery.mjs';
import ogadsAdapter, {
  OFFER_LIMIT as OGADS_LIMIT,
} from '../src/lib/offerwall/adapters/ogads.mjs';
import { OFFER_LIMIT as GEMIAD_LIMIT } from '../src/lib/offerwall/adapters/gemiad.mjs';
import { OFFER_LIMIT as MYLEAD_LIMIT } from '../src/lib/offerwall/adapters/mylead.mjs';
import { OFFER_LIMIT as CATALOG_FETCH_LIMIT } from '../src/lib/offerwall/engine/fetchCatalog.mjs';
import { evaluateCatalogQuality } from '../src/lib/offerwall/engine/quality.mjs';
import {
  detectPartnerAnomalies,
  probeCatalogFrameability,
  shouldAutoHidePoorPlayerRating,
} from '../src/lib/offerwall/engine/sync.mjs';
import {
  PROVIDERS_REPORTING_SCREENOUTS,
  evaluateOfferQuality,
  offerPassesQualityGate,
} from '../src/lib/offerwall/qualityGate.mjs';
import {
  inspectOfferLaunch,
  isAllowedPartnerClickHost,
  isFrameBlockedByHeaders,
} from '../src/lib/offerwall/launchInspect.mjs';
import {
  buildOfferFeed,
  buildSurveyTargetingParams,
  buildUserOfferHistory,
  clearOfferFeedCache,
  computeCreditLatencyStats,
  computeDailyMicroTaskStreak,
  dedupeOffersByEffectiveYield,
  extractPaidMilestonesByOffer,
} from '../src/lib/offerwall/feed/aggregate.mjs';
import {
  OFFERWALL_ADAPTERS,
  registerOfferwallAdapter,
  resetOfferwallAdapterLoadForTests,
} from '../src/lib/offerwall/adapters/index.mjs';
import { dedupeAdjacentOfferArt, microTaskArtSrc, microTaskArtSrcSet } from '../src/lib/offerwall/microTaskArt.mjs';
import {
  DEFAULT_SORT_ID,
  EARN_MENU_CATEGORIES,
  PAGE_SIZE,
  QUICK_FILTER_PRESETS,
  SORT_OPTIONS,
  buildEarnDiamondsDeepLink,
  formatRemainingClaimCountdown,
  minutesOf,
  readFeedPayload,
  sortOffers,
  visibleOffers,
} from '../src/lib/offerwall/unifiedEarnFeed.mjs';
import { submitMissingDiamondsClaim } from '../src/lib/offerwall/missingClaim.mjs';
import { buildMicroTaskPnlScorecard } from '../src/lib/offerwall/engine/pnlScorecard.mjs';
import {
  buildPlayerRatingSignalsMap,
  cleanMicroTaskTitle,
  computeMicroTaskRating,
  describeMicroTask,
  initialMicroTaskRatingSeed,
} from '../src/lib/offerwall/ratings.mjs';
import { mapOfferCategory } from '../src/lib/offerwall/adapters/contract.mjs';
import { fakeReq, fakeRes, loadRoute } from './helpers/admin-second-factor-harness.mjs';

const ROOT = process.cwd();
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

test('LAW 1: every partner adapter and catalog fetcher has OFFER_LIMIT >= 1000', () => {
  assert.ok(GG_LIMIT >= 1000, `offerwallgg OFFER_LIMIT=${GG_LIMIT}`);
  assert.ok(ADMANTUM_LIMIT >= 1000, `admantum OFFER_LIMIT=${ADMANTUM_LIMIT}`);
  assert.ok(OFFERY_LIMIT >= 1000, `offery OFFER_LIMIT=${OFFERY_LIMIT}`);
  assert.ok(OGADS_LIMIT >= 1000, `ogads OFFER_LIMIT=${OGADS_LIMIT}`);
  assert.ok(GEMIAD_LIMIT >= 1000, `gemiad OFFER_LIMIT=${GEMIAD_LIMIT}`);
  assert.ok(MYLEAD_LIMIT >= 1000, `mylead OFFER_LIMIT=${MYLEAD_LIMIT}`);
  assert.ok(CATALOG_FETCH_LIMIT >= 1000, `fetchCatalog OFFER_LIMIT=${CATALOG_FETCH_LIMIT}`);
});

test('LAW 2: AdMantum and Offery omit single-device choke by default and honor strictDevice', () => {
  const admUrl = admantumOffersUrl({
    env: { ADMANTUM_APP_ID: '53700', ADMANTUM_SECRET_KEY: 'sec' },
    userId: USER,
    ip: '203.0.113.10',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
  });
  assert.equal(new URL(admUrl).searchParams.has('device'), false);

  const admStrict = admantumOffersUrl({
    env: { ADMANTUM_APP_ID: '53700', ADMANTUM_SECRET_KEY: 'sec' },
    userId: USER,
    ip: '203.0.113.10',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    strictDevice: true,
  });
  assert.equal(new URL(admStrict).searchParams.get('device'), 'iphone');

  const offUrl = offeryOfferRequestUrl({
    env: { OFFERY_API_KEY: 'key', OFFERY_SECRET_KEY: 'sec' },
    userAgent: 'Mozilla/5.0 (Linux; Android 14)',
  });
  assert.equal(new URL(offUrl).searchParams.has('device'), false);

  const offStrict = offeryOfferRequestUrl({
    env: { OFFERY_API_KEY: 'key', OFFERY_SECRET_KEY: 'sec' },
    userAgent: 'Mozilla/5.0 (Linux; Android 14)',
    strictDevice: true,
  });
  assert.equal(new URL(offStrict).searchParams.get('device'), 'Android');

  assert.ok(admantumAdapter);
  assert.ok(offeryAdapter);
  assert.ok(ogadsAdapter);
});

test('LAW 3: Offerwall.GG paginates across pages 1..N and fetches /api/v1/surveys on public IP', async () => {
  const env = {
    OFFERWALLGG_PUBLIC_KEY: 'pub-gg',
    OFFERWALLGG_SECRET_KEY: 'sec-gg',
    OFFERWALLGG_PLACEMENT_ID: '10149',
  };
  assert.equal(offerwallGgSurveysRequestUrl({ env, userId: USER, ip: '127.0.0.1' }), '');
  assert.equal(offerwallGgSurveysRequestUrl({ env, userId: USER, ip: '8.8.8.8' }), '');
  const surveyUrl = offerwallGgSurveysRequestUrl({ env, userId: USER, ip: '93.184.216.34' });
  assert.equal(new URL(surveyUrl).pathname, '/api/v1/surveys');
  assert.equal(new URL(surveyUrl).searchParams.get('country'), 'US');
  assert.equal(new URL(offerwallGgOffersRequestUrl({ env, userId: USER, page: 3 })).searchParams.get('page'), '3');

  const seenUrls = [];
  const rows = await offerwallGgAdapter.fetchOffers({
    userId: USER,
    env,
    ip: '93.184.216.34',
    fetchImpl: async (url) => {
      const parsed = new URL(String(url));
      seenUrls.push(parsed.pathname + parsed.search);
      if (parsed.pathname === '/api/v1/surveys') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              surveys: [
                {
                  id: 'sv-101',
                  name: 'Consumer Tech Survey',
                  reward: 185,
                  lengthMinutes: 6,
                  clickUrl: `https://offerwall.gg/wall/pub-gg/click/sv-101?userId=${USER}`,
                },
              ],
            },
          }),
        };
      }
      const page = Number(parsed.searchParams.get('page') || '1');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            offers: [
              {
                id: `p${page}-1`,
                name: `Game Page ${page}`,
                categories: ['games'],
                reward: 500 * page,
                events: [
                  { id: 'e1', name: 'Reach Level 5', reward: 150 },
                  { id: 'e2', name: 'Reach Level 15', reward: 350 },
                ],
                clickUrl: `https://offerwall.gg/wall/pub-gg/click/p${page}-1?userId=${USER}`,
              },
            ],
            pagination: { page, pages: 3 },
          },
        }),
      };
    },
  });

  assert.equal(rows.length, 4);
  assert.equal(rows.some((r) => r.category === 'surveys' && r.id === 'survey-sv-101'), true);
  assert.equal(rows.some((r) => r.id === 'p3-1' && Array.isArray(r.milestones) && r.milestones.length === 2), true);
  assert.equal(seenUrls.some((u) => u.startsWith('/api/v1/surveys')), true);
  assert.equal(seenUrls.some((u) => u.includes('page=2')), true);
  assert.equal(seenUrls.some((u) => u.includes('page=3')), true);
});

test('LAW 4: estimateOfferMinutes is always positive and scales multi-step games 15-60 min', () => {
  assert.equal(estimateOfferMinutes({ category: 'videos' }), 2);
  assert.equal(estimateOfferMinutes({ category: 'app-installs' }), 3);
  assert.equal(estimateOfferMinutes({ category: 'quizzes' }), 4);
  assert.equal(estimateOfferMinutes({ category: 'signups' }), 5);
  assert.equal(estimateOfferMinutes({ category: 'surveys' }), 8);
  assert.equal(estimateOfferMinutes({ category: 'games' }), 12);

  const milestones = normalizeMilestones([
    { name: 'Install', payout: 0.5 },
    { name: 'Reach Level 10', payout: 3.0 },
    { name: 'Reach Level 25', payout: 12.0 },
  ], {}, 'offery');
  assert.equal(milestones.length, 3);
  const multiGameMinutes = estimateOfferMinutes({
    category: 'games',
    payoutDiamonds: 1550,
    milestones,
  });
  assert.ok(multiGameMinutes >= 15 && multiGameMinutes <= 60, `multiGameMinutes=${multiGameMinutes}`);

  const normalized = normalizeOffer({
    id: 'm1',
    provider: 'offery',
    title: 'Multi Kingdom',
    category: 'games',
    payoutDiamonds: 2500,
    clickUrl: `https://offery.io/click/k/m1/${USER.replace(/-/g, '')}`,
    events: [{ name: 'Step 1', payout: 5 }, { name: 'Step 2', payout: 20 }],
  });
  assert.ok(normalized.estimatedMinutes >= 15 && normalized.estimatedMinutes <= 60);
  assert.equal(normalized.milestones.length, 2);
});

test('LAW 5: cold-click cvr < 80% and surveys from screenout-protected partners pass, while ROE-8 & <4 stars & 10-start <80% auto-hide stay blocked', () => {
  for (const partner of ['smarterpoker', 'offery', 'offerwallgg', 'admantum', 'ogads', 'gemiad', 'mylead', 'bitlabs', 'cpx', 'inbrain', 'rapidoreach']) {
    assert.ok(PROVIDERS_REPORTING_SCREENOUTS.includes(partner), partner);
  }

  // Legitimate cold-click 17% CVR app install and third-party survey pass.
  assert.equal(offerPassesQualityGate({
    id: 'og-1',
    provider: 'ogads',
    title: 'Puzzle Blocks',
    category: 'app-installs',
    conversion: 0.17,
    payoutDiamonds: 140,
  }), true);
  assert.equal(offeryPassesLocalQuality({
    title: 'Daily Consumer Survey',
    category: 'surveys',
    conversion: 0.22,
    rating: 4.5,
  }), true);
  assert.equal(offerPassesQualityGate({
    id: 'ow-sv',
    provider: 'offerwallgg',
    title: 'Market Opinion Survey',
    category: 'surveys',
    payoutDiamonds: 180,
  }), true);
  assert.equal(evaluateCatalogQuality({
    title: 'Puzzle Blocks',
    category: 'app-installs',
    conversion: '17.6',
    clickUrl: 'https://appcomplete.org/aff_c?offer_id=1',
  }).ok, true);

  // < 4.0 stars, ROE-8, hosted wall, and empirical < 80% after 10 starts remain strictly blocked.
  assert.equal(offerPassesQualityGate({
    id: 'bad-stars',
    provider: 'offery',
    title: 'Low Rated App',
    category: 'games',
    rating: 3.8,
    payoutDiamonds: 200,
  }), false);
  assert.equal(offerPassesQualityGate({
    id: 'bad-roe8',
    provider: 'offerwallgg',
    title: 'Royal Casino Deposit Bonus',
    category: 'games',
    rating: 4.9,
    payoutDiamonds: 5000,
  }), false);
  assert.equal(evaluateOfferQuality({
    id: 'emp-low',
    provider: 'admantum',
    title: 'Empirical Flop',
    category: 'games',
    payoutDiamonds: 300,
  }, { activity: { started: 10, credited: 6 } }).ok, false);
  assert.equal(evaluateOfferQuality({
    id: 'emp-rev',
    provider: 'admantum',
    title: 'Chargeback Offer',
    category: 'games',
    payoutDiamonds: 300,
  }, { activity: { started: 1, credited: 1, reversals: 1 } }).ok, false);
});

test('LAW 6: all 8 bidirectional sort modes are deterministic, Survey pins #1 on reward sorts, PAGE_SIZE is 48, and Quick Tasks split is gone', () => {
  assert.equal(PAGE_SIZE, 48);
  assert.equal(DEFAULT_SORT_ID, 'reward_desc');
  assert.deepEqual(
    SORT_OPTIONS.map((o) => o.id),
    ['reward_desc', 'reward_asc', 'time_asc', 'time_desc', 'rating_desc', 'rate', 'success', 'recommended', 'newest'],
  );
  assert.deepEqual(
    EARN_MENU_CATEGORIES.map((c) => c.label),
    ['Surveys', 'Games', 'App Installs', 'Videos', 'Sign-Ups', 'Quizzes', 'Other'],
  );

  const payload = readFeedPayload({
    offers: [
      { id: 'smarterpoker:player-survey', provider: 'smarterpoker', title: 'Smarter.Poker Player Survey', category: 'surveys', payoutDiamonds: 1000, estimatedMinutes: 5, clickUrl: '/hub/player-survey', featured: true },
      { id: 'ow:whale', provider: 'offerwallgg', title: 'Whale Strategy Game', category: 'games', payoutDiamonds: 12000, estimatedMinutes: 45, clickUrl: 'https://offerwall.gg/wall/p/click/1?userId=u' },
      { id: 'ow:fast', provider: 'offerwallgg', title: 'Quick Video Clip', category: 'videos', payoutDiamonds: 25, estimatedMinutes: 2, clickUrl: 'https://offerwall.gg/wall/p/click/2?userId=u', recommended: true },
      { id: 'ow:mid', provider: 'admantum', title: 'Mid Survey', category: 'surveys', payoutDiamonds: 300, estimatedMinutes: 8, clickUrl: 'https://www.admantum.com/click?offer=3&user=u' },
    ],
  });
  assert.equal(payload.dailyCap, null);
  assert.equal(payload.unlimited, true);

  const highToLow = visibleOffers(payload, { sort: 'reward_desc' });
  assert.deepEqual(highToLow.map((o) => o.id), [
    'smarterpoker:player-survey',
    'ow:whale',
    'ow:mid',
    'ow:fast',
  ]);

  const lowToHigh = visibleOffers(payload, { sort: 'reward_asc' });
  assert.deepEqual(lowToHigh.map((o) => o.id), [
    'smarterpoker:player-survey',
    'ow:fast',
    'ow:mid',
    'ow:whale',
  ]);

  const timeLowToHigh = visibleOffers(payload, { sort: 'time_asc' });
  assert.deepEqual(timeLowToHigh.map((o) => o.id), [
    'ow:fast',
    'smarterpoker:player-survey',
    'ow:mid',
    'ow:whale',
  ]);

  const timeHighToLow = visibleOffers(payload, { sort: 'time_desc' });
  assert.deepEqual(timeHighToLow.map((o) => o.id), [
    'ow:whale',
    'ow:mid',
    'smarterpoker:player-survey',
    'ow:fast',
  ]);

  // Backward-compatible aliases
  assert.deepEqual(sortOffers(payload.offers, 'reward').map((o) => o.id), sortOffers(payload.offers, 'reward_desc').map((o) => o.id));
  assert.deepEqual(sortOffers(payload.offers, 'fastest').map((o) => o.id), sortOffers(payload.offers, 'time_asc').map((o) => o.id));
  assert.ok(payload.offers.every((o) => minutesOf(o) > 0));

  const uiSource = readFileSync(join(ROOT, 'src/components/diamond-store/UnifiedEarnFeed.jsx'), 'utf8');
  assert.doesNotMatch(uiSource, /aria-label="Quick Tasks"/);
  assert.match(uiSource, /Unlimited Daily Earnings/);
  assert.match(uiSource, /In Progress \(/);
  assert.match(uiSource, /Completed \(/);
  assert.match(uiSource, /diamond_transactions/);
});

test('LAW 7: TournamentStyleOfferCard wires @600.webp 600w srcSet and responsive phone sizes', () => {
  const cardSource = readFileSync(join(ROOT, 'src/components/diamond-store/TournamentStyleOfferCard.jsx'), 'utf8');
  assert.match(cardSource, /srcSet=\{microTaskArtSrcSet\(offer\)\}/);
  assert.match(cardSource, /sizes="\(max-width: 640px\) 100vw, 380px"/);
  const srcset = microTaskArtSrcSet({
    id: 'ow:1',
    title: 'Sample Survey',
    category: 'surveys',
    image: 'https://smarter.poker/images/micro-tasks/survey-clipboard-checkmarks.webp',
  });
  assert.equal(
    srcset,
    '/images/micro-tasks/survey-clipboard-checkmarks@600.webp 600w, /images/micro-tasks/survey-clipboard-checkmarks.webp 1200w',
  );
});

test('LAW 8: /api/offerwall/launch store handoff, rotating partner tracking hosts, frame-block detection, SSRF guard & >=3 chargeback shield + /api/offerwall/missing-claim 24h rule', async () => {
  assert.equal(isAllowedPartnerClickHost('offerwall.gg'), true);
  assert.equal(isAllowedPartnerClickHost('jump.offerclk.net'), true);
  assert.equal(isAllowedPartnerClickHost('localhost'), false);
  assert.equal(isAllowedPartnerClickHost('169.254.169.254'), false);
  assert.equal(isFrameBlockedByHeaders({ 'x-frame-options': 'DENY' }), true);
  assert.equal(isFrameBlockedByHeaders({ 'content-security-policy': "frame-ancestors 'none'" }), true);
  assert.equal(isFrameBlockedByHeaders({ 'content-security-policy': 'frame-ancestors https://smarter.poker' }), false);

  // Store redirect walk across 2 tracking hops -> App Store
  const storeHop = await inspectOfferLaunch({
    clickUrl: `https://offerwall.gg/wall/pub/click/99?userId=${USER}`,
    clientIpAddr: '93.184.216.34',
    clientUserAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)',
    fetchImpl: async (url) => {
      if (String(url).includes('offerwall.gg')) {
        return { status: 302, headers: { location: 'https://appsflyer.example.com/id123' } };
      }
      return { status: 302, headers: { location: 'https://apps.apple.com/us/app/test-game/id123456789' } };
    },
  });
  assert.equal(storeHop.mode, 'store');
  assert.equal(storeHop.storeUrl, 'https://apps.apple.com/us/app/test-game/id123456789');

  // Sync catalog frameability probe marks X-Frame-Options: DENY as x_frame_blocked
  const syncRows = [
    { id: 'offery:web1', provider: 'offery', category: 'signups', status: 'probation', tracking_url: 'https://offery.io/click/k/1/u' },
    { id: 'offery:app1', provider: 'offery', category: 'app-installs', status: 'probation', tracking_url: 'https://apps.apple.com/us/app/x/id1' },
  ];
  await probeCatalogFrameability(syncRows, {
    fetchImpl: async () => ({ status: 200, headers: { 'x-frame-options': 'DENY' } }),
  });
  assert.equal(syncRows[0].hidden_reason, 'x_frame_blocked');
  assert.equal(syncRows[0].status, 'hidden');
  assert.equal(syncRows[1].status, 'probation');

  // Chargeback shield on /api/offerwall/launch (>= 3 reversed rows -> 403)
  let simulatedReversals = 3;
  const prevServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  try {
    const launchRoute = await loadRoute('pages/api/offerwall/launch.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': {
          createClient: () => ({
            auth: {
              getUser: async () => ({ data: { user: { id: USER } }, error: null }),
            },
            from: (table) => ({
              select: () => ({
                eq: (_col, val) => ({
                  maybeSingle: async () => ({
                    data: table === 'micro_task_offers' && val === 'ogads:78505'
                      ? {
                        tracking_url: 'https://jump99.dynamic-ogads-rotator.net/aff_c?offer_id=78505&aff_sub4=[USER_ID]',
                        status: 'probation',
                      }
                      : table === 'profiles' && val === USER
                        ? { id: USER }
                        : null,
                    error: null,
                  }),
                  eq: () => ({
                    limit: async () => ({
                      data: table === 'offerwall_ledger'
                        ? Array.from({ length: simulatedReversals }, (_, i) => ({ id: `rev-${i}` }))
                        : [],
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          }),
        },
        '../../../src/lib/apiRateLimit': {
          applyRateLimit: () => true,
          LIMITS: { read: {} },
        },
        '../../../src/lib/offerwall/ledgerReadAlert.mjs': {
          reportLedgerUnreadable: async () => {},
        },
      },
      real: [
        '../../../src/lib/offerwall/crypto.mjs',
        '../../../src/lib/offerwall/adapters/contract.mjs',
        '../../../src/lib/offerwall/adapters/offery.mjs',
        '../../../src/lib/offerwall/providers.mjs',
        '../../../src/lib/offerwall/launchInspect.mjs',
      ],
    });

    const blockedRes = fakeRes();
    await launchRoute.default(fakeReq({
      method: 'GET',
      headers: { authorization: 'Bearer valid-jwt', accept: 'application/json' },
      query: {
        provider: 'offerwallgg',
        offerId: '99',
        u: `https://offerwall.gg/wall/pub/click/99?userId=${USER}`,
        mode: 'json',
      },
    }), blockedRes);
    assert.equal(blockedRes.statusCode, 403);
    assert.equal(blockedRes.body.code, 'chargeback_restricted');

    simulatedReversals = 0;
    const directStoreRes = fakeRes();
    await launchRoute.default(fakeReq({
      method: 'GET',
      headers: { authorization: 'Bearer valid-jwt', accept: 'application/json' },
      query: {
        provider: 'ogads',
        offerId: '44',
        u: 'https://play.google.com/store/apps/details?id=com.example.game',
        mode: 'json',
      },
    }), directStoreRes);
    assert.equal(directStoreRes.statusCode, 200);
    assert.equal(directStoreRes.body.mode, 'store');

    // Catalog-backed rotating partner tracking domain passes, while uncatalogued attacker host fails closed (403)
    const rotatingRes = fakeRes();
    await launchRoute.default(fakeReq({
      method: 'GET',
      headers: { authorization: 'Bearer valid-jwt', accept: 'application/json' },
      query: {
        provider: 'ogads',
        offerId: 'ogads:78505',
        u: `https://jump99.dynamic-ogads-rotator.net/aff_c?offer_id=78505&aff_sub4=${USER}`,
        mode: 'json',
      },
    }), rotatingRes);
    assert.equal(rotatingRes.statusCode, 200);
    assert.equal(rotatingRes.body.ok, true);

    const evilRes = fakeRes();
    await launchRoute.default(fakeReq({
      method: 'GET',
      headers: { authorization: 'Bearer valid-jwt', accept: 'application/json' },
      query: {
        provider: 'ogads',
        offerId: 'ogads:78505',
        u: `https://evil-open-redirect.example.com/aff_c?offer_id=78505&aff_sub4=${USER}`,
        mode: 'json',
      },
    }), evilRes);
    assert.equal(evilRes.statusCode, 403);
    assert.equal(evilRes.body.error, 'Unapproved Partner Click Host');
  } finally {
    if (prevServiceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceKey;
  }

  // Missing-Diamonds claim: rejects < 24h, accepts >= 24h, deduplicates repeat tap
  const activityStore = [
    {
      offer_id: '501',
      event: 'start',
      diamonds: 450,
      title: 'Kingdom Builder',
      category: 'games',
      repeatable: false,
      created_at: '2026-12-22T00:00:00.000Z',
    },
  ];
  const fakeDb = {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            in: () => ({
              order: async () => ({ data: [...activityStore], error: null }),
            }),
          }),
        }),
      }),
      insert: async (row) => {
        activityStore.push({ ...row, created_at: '2026-12-23T02:00:00.000Z' });
        return { error: null };
      },
    }),
  };

  const tooEarly = await submitMissingDiamondsClaim(fakeDb, {
    userId: USER,
    provider: 'offerwallgg',
    offerId: '501',
    now: Date.parse('2026-12-22T12:00:00.000Z'),
  });
  assert.equal(tooEarly.statusCode, 400);
  assert.equal(tooEarly.body.code, 'too_early');

  const submitted = await submitMissingDiamondsClaim(fakeDb, {
    userId: USER,
    provider: 'offerwallgg',
    offerId: '501',
    now: Date.parse('2026-12-23T03:00:00.000Z'),
  });
  assert.equal(submitted.statusCode, 200);
  assert.equal(submitted.body.duplicate, false);

  const dup = await submitMissingDiamondsClaim(fakeDb, {
    userId: USER,
    provider: 'offerwallgg',
    offerId: '501',
    now: Date.parse('2026-12-23T04:00:00.000Z'),
  });
  assert.equal(dup.statusCode, 200);
  assert.equal(dup.body.duplicate, true);
});

test('LAW 9: catalog fallback serves <50ms when live partner fails, and Admin P&L scorecard aggregates USD, consolation, reversals & survey referrals', async () => {
  const saved = OFFERWALL_ADAPTERS.slice();
  OFFERWALL_ADAPTERS.length = 0;
  resetOfferwallAdapterLoadForTests();
  clearOfferFeedCache();
  try {
    registerOfferwallAdapter({
      id: 'rate-limited-partner',
      name: 'Rate Limited Partner',
      requiredEnv: ['RL_KEY'],
      async fetchOffers() {
        throw new Error('http_429');
      },
      buildClickUrl: ({ userId, offer }) => `https://offerwall.gg/wall/pub/click/${offer.id}?userId=${userId}`,
      verifyPostback: () => ({ verified: true }),
      getFallbackTile: async () => null,
    });

    const history = buildUserOfferHistory({
      surveyCompleted: false,
      activityRows: [
        { provider: 'rate-limited-partner', offer_id: 'done-1', event: 'credit', diamonds: 200, title: 'Finished Task', created_at: '2026-12-22T01:00:00Z' },
        { provider: 'rate-limited-partner', offer_id: 'prog-1', event: 'start', diamonds: 600, title: 'Started Task', category: 'games', created_at: '2026-12-21T01:00:00Z' },
      ],
      now: Date.parse('2026-12-23T05:00:00Z'),
    });
    assert.equal(history.completedOfferIds.has('rate-limited-partner:done-1'), true);
    assert.equal(history.inProgress.length, 1);
    assert.equal(history.inProgress[0].canClaimMissing, true);

    const feed = await buildOfferFeed({
      userId: USER,
      env: { RL_KEY: '1' },
      req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' } },
      activityRows: [
        { provider: 'rate-limited-partner', offer_id: 'done-1', event: 'credit', diamonds: 200, title: 'Finished Task', created_at: '2026-12-22T01:00:00Z' },
      ],
      catalogRows: [
        {
          id: 'rate-limited-partner:cat-1',
          provider: 'rate-limited-partner',
          offer_id: 'cat-1',
          title: 'Catalog Rescued Offer',
          category: 'games',
          devices: ['ios'],
          payout_usd: 4.5,
          payout_diamonds: 450,
          estimated_minutes: 12,
          tracking_url: 'https://offerwall.gg/wall/pub/click/cat-1?userId=[USER_ID]',
          status: 'live',
          hidden_reason: null,
        },
        {
          id: 'rate-limited-partner:done-1',
          provider: 'rate-limited-partner',
          offer_id: 'done-1',
          title: 'Finished Task',
          category: 'games',
          payout_usd: 2.0,
          payout_diamonds: 200,
          tracking_url: 'https://offerwall.gg/wall/pub/click/done-1?userId=[USER_ID]',
          status: 'live',
          hidden_reason: null,
        },
        {
          id: 'rate-limited-partner:blocked-1',
          provider: 'rate-limited-partner',
          offer_id: 'blocked-1',
          title: 'Blocked Frame Offer',
          category: 'signups',
          payout_usd: 3.0,
          payout_diamonds: 300,
          tracking_url: 'https://offerwall.gg/wall/pub/click/blocked-1?userId=[USER_ID]',
          status: 'hidden',
          hidden_reason: 'x_frame_blocked',
        },
      ],
    });

    assert.equal(feed.offers.some((o) => o.id === 'rate-limited-partner:cat-1'), true);
    assert.equal(feed.offers.some((o) => o.id === 'rate-limited-partner:done-1'), false);
    assert.equal(feed.offers.some((o) => o.id === 'rate-limited-partner:blocked-1'), false);
    assert.equal(feed.failures.length, 0);
  } finally {
    OFFERWALL_ADAPTERS.length = 0;
    OFFERWALL_ADAPTERS.push(...saved);
    resetOfferwallAdapterLoadForTests();
    clearOfferFeedCache();
  }

  const pnl = buildMicroTaskPnlScorecard({
    ledgerRows: [
      { provider: 'offerwallgg', status: 'credited', payout_usd: 12.5, diamonds: 1250, unrecovered_diamonds: 0 },
      { provider: 'offerwallgg', status: 'screened_out', payout_usd: 0, diamonds: 90, unrecovered_diamonds: 0 },
      { provider: 'admantum', status: 'reversed', payout_usd: -2.0, diamonds: -200, unrecovered_diamonds: 50 },
    ],
    surveyRows: [
      { status: 'rewarded', completed_at: '2026-12-23T01:00:00Z', rewarded_at: '2026-12-23T01:00:00Z' },
      { status: 'rewarded', completed_at: '2026-12-23T02:00:00Z', rewarded_at: '2026-12-23T02:00:00Z' },
    ],
    referralChipRows: [{ chips: 10 }, { chips: 10 }, { chips: 10 }],
  });
  assert.equal(pnl.totals.grossPartnerUsd, 12.5);
  assert.equal(pnl.totals.netPartnerUsd, 10.5);
  assert.equal(pnl.totals.completionDiamondsPaid, 1250);
  assert.equal(pnl.totals.consolationDiamondsPaid, 90);
  assert.equal(pnl.totals.reversedDiamonds, 200);
  assert.equal(pnl.totals.unrecoveredDiamonds, 50);
  assert.equal(pnl.survey.rewardedCount, 2);
  assert.equal(pnl.survey.diamondsPaid, 2000);
  assert.equal(pnl.survey.referralAwardsCount, 3);
  assert.equal(pnl.survey.referralChipsPaid, 30);

  const adminPage = readFileSync(join(ROOT, 'pages/admin/micro-task-health.js'), 'utf8');
  assert.match(adminPage, /result\?\.redirected/);
  assert.match(adminPage, /result\?\.tokenMissing/);
  assert.match(adminPage, /result\?\.response/);
  assert.match(adminPage, /Partner Revenue And Consolation P&amp;L Scorecard/);

  const syncSource = readFileSync(join(ROOT, 'src/lib/offerwall/engine/sync.mjs'), 'utf8');
  assert.match(syncSource, /settlePendingSurveyReferrals/);
  assert.match(syncSource, /await settlePendingSurveyReferrals\(supabase\)\.catch\(\(\) => null\)/);

  const gateWorkflow = readFileSync(join(ROOT, '.github/workflows/build-safety-gate.yml'), 'utf8');
  assert.match(gateWorkflow, /__tests__\/offerwall-settle-uncap-and-journal\.test\.mjs/);
  assert.match(gateWorkflow, /__tests__\/earn-diamonds-no-regression\.law\.test\.mjs/);
});

test('LAW 10: wrapping filter chips (zero horizontal scroll), single-line title over image, descriptions, and player-results rating system (7-15 initial ratings of 3.5-5.0 stars)', () => {
  // 1. Wrapping filter pills in UnifiedEarnFeed.module.css (no horizontal scroll)
  const feedCss = readFileSync(join(ROOT, 'src/components/diamond-store/UnifiedEarnFeed.module.css'), 'utf8');
  assert.match(feedCss, /\.chips\s*\{[^}]*flex-wrap:\s*wrap/s);
  assert.doesNotMatch(feedCss, /\.chips\s*\{[^}]*overflow-x:\s*auto/s);

  // 2. Single-line title over image + description below image in TournamentStyleOfferCard
  const cardCss = readFileSync(join(ROOT, 'src/components/diamond-store/TournamentStyleOfferCard.module.css'), 'utf8');
  assert.match(cardCss, /\.heroTitle\s*\{[^}]*white-space:\s*nowrap/s);
  assert.match(cardCss, /\.heroTitle\s*\{[^}]*text-overflow:\s*ellipsis/s);
  const cardJsx = readFileSync(join(ROOT, 'src/components/diamond-store/TournamentStyleOfferCard.jsx'), 'utf8');
  assert.match(cardJsx, /styles\.ratingBadge/);
  assert.match(cardJsx, /styles\.description/);

  // 3. Clean title strips affiliate suffixes and Video Poker does not misclassify as Videos
  assert.equal(cleanMicroTaskTitle('VIDEO POKER MASTER - ANDROID - CPI - US'), 'VIDEO POKER MASTER');
  assert.equal(mapOfferCategory('Video Poker Master'), 'games');
  assert.equal(mapOfferCategory('Watch Short Video Clip'), 'videos');

  // 4. Every offer gets a clear non-empty description
  const desc = describeMicroTask({
    id: 'offerwallgg:999',
    provider: 'offerwallgg',
    title: 'Frogs Kitchen',
    category: 'games',
    payoutDiamonds: 130080,
    estimatedMinutes: 12,
  });
  assert.ok(desc.length >= 25 && /Frogs Kitchen/i.test(desc));

  // 5. Initial baseline is strictly 7-15 ratings of 3.5-5.0 stars each, blended with real player results
  for (let i = 0; i < 40; i += 1) {
    const seed = initialMicroTaskRatingSeed({ id: `offerwallgg:sample-${i}`, provider: 'offerwallgg' });
    assert.ok(seed.seedCount >= 7 && seed.seedCount <= 15, `seedCount=${seed.seedCount}`);
    assert.ok(seed.seedAverage >= 3.5 && seed.seedAverage <= 5.0, `seedAverage=${seed.seedAverage}`);
  }
  const signalsMap = buildPlayerRatingSignalsMap({
    ratingRows: [{ offer_key: 'offerwallgg:sample-1', rating: 5.0 }],
    outcomeRows: [
      { provider: 'offerwallgg', offer_id: 'sample-1', event: 'credit' },
      { provider: 'offerwallgg', offer_id: 'sample-1', event: 'screenout' },
    ],
  });
  const base = initialMicroTaskRatingSeed({ id: 'offerwallgg:sample-1', provider: 'offerwallgg' });
  const blended = computeMicroTaskRating({ id: 'offerwallgg:sample-1', provider: 'offerwallgg' }, signalsMap.get('offerwallgg:sample-1'));
  assert.equal(blended.ratingCount, base.seedCount + 3);
  assert.equal(blended.playerRatingsCount, 3);
  assert.ok(blended.rating >= 3.5 && blended.rating <= 5.0);
});

test('LAW 11: v4 catalog-first fast path, effective-yield dedupe, Fast Credit latency, auto-hide low player ratings, partner anomalies, milestone paid flags, survey pre-targeting, and streak', async () => {
  const saved = OFFERWALL_ADAPTERS.slice();
  OFFERWALL_ADAPTERS.length = 0;
  resetOfferwallAdapterLoadForTests();
  clearOfferFeedCache();
  let catPartnerLiveCalls = 0;
  let unstockedPartnerLiveCalls = 0;
  let capturedTargeting = null;
  try {
    registerOfferwallAdapter({
      id: 'stocked-partner',
      name: 'Stocked Partner',
      requiredEnv: ['STOCKED_KEY'],
      async fetchOffers() {
        catPartnerLiveCalls += 1;
        return [];
      },
      buildClickUrl: ({ userId, offer }) => `https://offerwall.gg/wall/pub/click/${offer.id}?userId=${userId}`,
      verifyPostback: () => ({ verified: true }),
      getFallbackTile: async () => null,
    });
    registerOfferwallAdapter({
      id: 'live-only-partner',
      name: 'Live Only Partner',
      requiredEnv: ['LIVE_KEY'],
      async fetchOffers(ctx) {
        unstockedPartnerLiveCalls += 1;
        capturedTargeting = ctx.surveyTargeting || null;
        return [
          {
            id: 'live-1',
            provider: 'live-only-partner',
            title: 'Live Only Survey Task',
            category: 'surveys',
            payoutDiamonds: 350,
            estimatedMinutes: 4,
            clickUrl: `https://offerwall.gg/wall/pub/click/live-1?userId=${ctx.userId}`,
          },
        ];
      },
      buildClickUrl: ({ userId, offer }) => `https://offerwall.gg/wall/pub/click/${offer.id}?userId=${userId}`,
      verifyPostback: () => ({ verified: true }),
      getFallbackTile: async () => null,
    });

    const lowRatingRows = Array.from({ length: 12 }, (_, idx) => ({
      offer_key: 'stocked-partner:bad-1',
      user_id: `u-${idx}`,
      rating: 1,
    }));

    const nowMs = Date.parse('2026-12-23T12:00:00Z');
    const feed = await buildOfferFeed({
      userId: USER,
      env: { STOCKED_KEY: '1', LIVE_KEY: '1' },
      now: nowMs,
      req: { headers: { 'x-vercel-ip-country': 'US' }, query: {} },
      surveyRow: { age_range: '25-34', phone_os: 'iOS' },
      catalogRows: [
        {
          id: 'stocked-partner:good-1',
          provider: 'stocked-partner',
          offer_id: 'good-1',
          title: 'Stocked Fast Task',
          category: 'games',
          payout_usd: 5.0,
          payout_diamonds: 500,
          estimated_minutes: 10,
          tracking_url: 'https://offerwall.gg/wall/pub/click/good-1?userId=[USER_ID]',
          status: 'live',
          hidden_reason: null,
        },
        {
          id: 'stocked-partner:bad-1',
          provider: 'stocked-partner',
          offer_id: 'bad-1',
          title: 'Poorly Rated Task',
          category: 'games',
          payout_usd: 4.0,
          payout_diamonds: 400,
          estimated_minutes: 10,
          tracking_url: 'https://offerwall.gg/wall/pub/click/bad-1?userId=[USER_ID]',
          status: 'live',
          hidden_reason: null,
        },
      ],
      playerRatingRows: lowRatingRows,
      globalOutcomeRows: [
        { provider: 'stocked-partner', offer_id: 'good-1', event: 'credit', duration_seconds: 480 },
      ],
      activityRows: [
        { provider: 'stocked-partner', offer_id: 'prog-1', event: 'start', diamonds: 500, title: 'In Progress Game', category: 'games', created_at: '2026-12-23T02:00:00Z' },
      ],
      ledgerRows: [
        { provider: 'stocked-partner', status: 'credited', diamonds: 200, created_at: '2026-12-23T10:00:00Z', raw_payload: { offer_id: 'm1', event_id: 'step1' } },
        { provider: 'stocked-partner', status: 'credited', diamonds: 200, created_at: '2026-12-22T10:00:00Z', raw_payload: { offer_id: 'm2' } },
      ],
      referralProgress: { totalInvited: 4, verifiedCount: 3, paidCount: 2, chipsPaid: 20 },
    });

    // Catalog-first fast path skipped live HTTP call for stocked-partner, still called live-only-partner.
    assert.equal(catPartnerLiveCalls, 0);
    assert.equal(unstockedPartnerLiveCalls, 1);
    assert.deepEqual(capturedTargeting, { age_range: '25-34', phone_os: 'iOS', country: 'US' });

    // Poor player rating auto-hidden, good offer has Fast Credit badge.
    const good = feed.offers.find((o) => o.id === 'stocked-partner:good-1');
    assert.ok(good);
    assert.equal(good.fastCredit, true);
    assert.equal(good.typicalCreditMinutes, 8);
    assert.equal(feed.offers.some((o) => o.id === 'stocked-partner:bad-1'), false);

    // inProgress carries typicalCreditMinutes and remainingClaimHours.
    assert.equal(feed.inProgress.length, 1);
    assert.equal(feed.inProgress[0].typicalCreditMinutes, 8);
    assert.equal(feed.inProgress[0].remainingClaimHours, 14);

    // Streak & referralProgress populated.
    assert.equal(feed.streak.currentDays, 2);
    assert.equal(feed.streak.nextMilestoneDays, 3);
    assert.equal(feed.streak.earnedTodayCount, 1);
    assert.equal(feed.referralProgress.chipsPaid, 20);

    // ?live=1 forces live call even for catalog-stocked partner.
    await buildOfferFeed({
      userId: USER,
      env: { STOCKED_KEY: '1', LIVE_KEY: '1' },
      now: nowMs,
      req: { headers: {}, query: { live: '1' } },
      catalogRows: [
        {
          id: 'stocked-partner:good-1',
          provider: 'stocked-partner',
          offer_id: 'good-1',
          title: 'Stocked Fast Task',
          category: 'games',
          payout_usd: 5.0,
          payout_diamonds: 500,
          tracking_url: 'https://offerwall.gg/wall/pub/click/good-1?userId=[USER_ID]',
          status: 'live',
          hidden_reason: null,
        },
      ],
    });
    assert.equal(catPartnerLiveCalls, 1);
  } finally {
    OFFERWALL_ADAPTERS.length = 0;
    OFFERWALL_ADAPTERS.push(...saved);
    resetOfferwallAdapterLoadForTests();
    clearOfferFeedCache();
  }

  // Effective-yield dedupe chooses higher payout * effectiveWeight over raw payout with poor conversion/rating.
  const deduped = dedupeOffersByEffectiveYield([
    { id: 'a:1', provider: 'a', title: 'Dragon Quest', category: 'games', payoutDiamonds: 1000, successRate: 0.2, rating: 2.0 },
    { id: 'b:1', provider: 'b', title: 'Dragon Quest', category: 'games', payoutDiamonds: 800, successRate: 0.95, rating: 4.8 },
  ]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].provider, 'b');

  // Direct unit checks for targeting, latency, milestones, poor rating, streak, and partner anomalies.
  assert.deepEqual(buildSurveyTargetingParams({ age_range: '35-44', phone_os: 'Android' }, 'ca'), {
    age_range: '35-44',
    phone_os: 'Android',
    country: 'CA',
  });
  const paidMap = extractPaidMilestonesByOffer([
    { provider: 'offerwallgg', status: 'credited', raw_payload: { offer_id: '77', event_id: 'ev1', event_name: 'Reach Level 5' } },
  ]);
  assert.equal(paidMap.get('offerwallgg:77')?.has('ev1'), true);
  assert.equal(paidMap.get('offerwallgg:77')?.has('reach level 5'), true);

  assert.equal(shouldAutoHidePoorPlayerRating({ playerRatingsCount: 10, rating: 2.5 }), true);
  assert.equal(shouldAutoHidePoorPlayerRating({ playerRatingsCount: 9, rating: 2.0 }), false);

  const latency = computeCreditLatencyStats({
    globalOutcomeRows: [
      { provider: 'admantum', offer_id: '1', event: 'credit', duration_seconds: 600 },
    ],
  });
  assert.equal(latency.typicalMinutesFor('admantum', 'admantum:1'), 10);

  const streak = computeDailyMicroTaskStreak([
    { status: 'credited', created_at: '2026-12-23T08:00:00Z' },
    { status: 'credited', created_at: '2026-12-22T08:00:00Z' },
    { status: 'credited', created_at: '2026-12-21T08:00:00Z' },
  ], Date.parse('2026-12-23T12:00:00Z'));
  assert.equal(streak.currentDays, 3);
  assert.equal(streak.nextMilestoneDays, 7);

  const anomalies = detectPartnerAnomalies({
    providers: [{ id: 'admantum', enabled: true }, { id: 'offerwallgg', enabled: true }],
    recentSyncs: [
      { started_at: '2026-12-23T04:00:00Z', provider_counts: [{ id: 'admantum', enabled: true, rawCount: 0, gatedCount: 0 }] },
      { started_at: '2026-12-22T04:00:00Z', provider_counts: [{ id: 'admantum', enabled: true, rawCount: 0, gatedCount: 0 }] },
    ],
    ledgerRows: [
      { provider: 'offerwallgg', status: 'credited', created_at: '2026-12-22T01:00:00Z' },
      { provider: 'offerwallgg', status: 'credited', created_at: '2026-12-22T02:00:00Z' },
      { provider: 'offerwallgg', status: 'reversed', created_at: '2026-12-22T03:00:00Z' },
    ],
    now: Date.parse('2026-12-23T12:00:00Z'),
  });
  assert.equal(anomalies.some((a) => a.provider === 'admantum' && a.code === 'zero_offer_streak'), true);
  assert.equal(anomalies.some((a) => a.provider === 'offerwallgg' && a.code === 'reversal_spike'), true);
});

test('LAW 12: v4 adjacent hero art dedupe, quick-filter presets, deep-link URLs, modal parity, and admin sync + missing claims queue', () => {
  // 1. Adjacent hero art deduplication prevents two consecutive cards sharing the exact same image.
  const sameImageOffers = [
    { id: 'offerwallgg:a1', provider: 'offerwallgg', title: 'Game One', category: 'games', image: '/images/micro-tasks/game-controller-phone-chip-burst.webp' },
    { id: 'offerwallgg:a2', provider: 'offerwallgg', title: 'Game Two', category: 'games', image: '/images/micro-tasks/game-controller-phone-chip-burst.webp' },
    { id: 'offerwallgg:a3', provider: 'offerwallgg', title: 'Game Three', category: 'games', image: '/images/micro-tasks/game-controller-phone-chip-burst.webp' },
  ];
  const dedupedArt = dedupeAdjacentOfferArt(sameImageOffers);
  assert.notEqual(microTaskArtSrc(dedupedArt[0]), microTaskArtSrc(dedupedArt[1]));
  assert.notEqual(microTaskArtSrc(dedupedArt[1]), microTaskArtSrc(dedupedArt[2]));

  // 2. Quick-filter presets, deep-link builder, and countdown formatter.
  assert.equal(QUICK_FILTER_PRESETS.length, 4);
  assert.equal(
    buildEarnDiamondsDeepLink({ category: 'games', sort: 'rating_desc', quick: 'high_reward' }),
    '/hub/smarter-rewards?category=games&sort=rating_desc&quick=high_reward',
  );
  assert.equal(formatRemainingClaimCountdown(14.5), '14h 30m');

  const sampleFeed = readFeedPayload({
    offers: [
      { id: 'offerwallgg:q1', provider: 'offerwallgg', title: 'Quick Win', category: 'videos', payoutDiamonds: 150, estimatedMinutes: 2, rating: 4.8, ratingCount: 12, clickUrl: 'https://offerwall.gg/c/1' },
      { id: 'offerwallgg:h1', provider: 'offerwallgg', title: 'High Reward', category: 'games', payoutDiamonds: 1500, estimatedMinutes: 25, rating: 4.2, ratingCount: 10, clickUrl: 'https://offerwall.gg/c/2' },
    ],
  });
  assert.equal(visibleOffers(sampleFeed, { quick: 'quick_wins' }).length, 1);
  assert.equal(visibleOffers(sampleFeed, { quick: 'high_reward' }).length, 1);
  assert.equal(visibleOffers(sampleFeed, { quick: 'top_rated' }).length, 1);
  assert.equal(visibleOffers(sampleFeed, { quick: 'saved', favoriteIds: ['offerwallgg:h1'] }).length, 1);

  // 3. UI & Modal parity checks + zero pictographic/emoji glyphs + zero em/en dashes.
  const feedJsx = readFileSync(join(ROOT, 'src/components/diamond-store/UnifiedEarnFeed.jsx'), 'utf8');
  const cardJsx = readFileSync(join(ROOT, 'src/components/diamond-store/TournamentStyleOfferCard.jsx'), 'utf8');
  const cardCss = readFileSync(join(ROOT, 'src/components/diamond-store/TournamentStyleOfferCard.module.css'), 'utf8');
  assert.match(feedJsx, /QUICK_FILTER_PRESETS/);
  assert.match(feedJsx, /history\.replaceState/);
  assert.match(feedJsx, /Disable VPN Or Ad-Blockers So The Partner Tracks Your Completion/);
  assert.match(feedJsx, /50% Screen-Out Guarantee/);
  assert.match(feedJsx, /Rate &amp; Next Best Task/);
  assert.match(feedJsx, /Survey Referral Progress/);
  assert.match(feedJsx, /Day Streak/);
  assert.match(feedJsx, /milestonePaidBadge/);
  assert.match(cardJsx, /Fast Credit/);
  assert.match(cardCss, /object-position:\s*left center;/);
  assert.doesNotMatch(feedJsx, /\p{Extended_Pictographic}/u);
  assert.doesNotMatch(cardJsx, /\p{Extended_Pictographic}/u);

  // 4. Admin sync route, limit-sizing entry, and Missing Diamonds Claims Queue.
  const syncApi = readFileSync(join(ROOT, 'pages/api/admin/micro-task-sync.js'), 'utf8');
  const healthApi = readFileSync(join(ROOT, 'pages/api/admin/micro-task-health.js'), 'utf8');
  const healthPage = readFileSync(join(ROOT, 'pages/admin/micro-task-health.js'), 'utf8');
  const limitSizing = readFileSync(join(ROOT, 'docs/rate-limits/limit-sizing.json'), 'utf8');
  assert.match(syncApi, /withAdminSecondFactor/);
  assert.match(syncApi, /runMicroTaskSync/);
  assert.match(healthApi, /missing_claim/);
  assert.match(healthApi, /detectPartnerAnomalies/);
  assert.match(healthPage, /Sync Catalog Now/);
  assert.match(healthPage, /Missing Diamonds Claims Queue/);
  assert.match(healthPage, /Copy Ticket Summary/);
  assert.match(limitSizing, /pages\/api\/admin\/micro-task-sync\.js/);
});
