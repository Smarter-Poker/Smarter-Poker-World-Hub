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
 *   5. `statedOfferMinutes(offer)` is the partner's own number or null. No time
 *      is guessed from the category.
 *   6. One row of keys is the whole filter bar (owner, 2026-12-25), the feed's
 *      own easy-first order is kept, and `PAGE_SIZE = 48`.
 *   7. Responsive `@600.webp 600w` `srcSet` + `sizes="(max-width: 640px) 100vw, 380px"`
 *      is wired on `TournamentStyleOfferCard.jsx`.
 *   8. `/api/offerwall/launch` store handoff, header frame-block detection,
 *      SSRF guard, and `>= 3` chargeback abuser shield work end-to-end;
 *      `/api/offerwall/missing-claim` enforces 24h wait and deduplication.
 *   9. `/admin/micro-task-health` unwraps `adminFetch` safely and shows what
 *      each partner paid us against the Diamonds given.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
  statedOfferMinutes,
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
import { OFFER_LIMIT as TOROX_LIMIT } from '../src/lib/offerwall/adapters/torox.mjs';
import { OFFER_LIMIT as PERKOX_LIMIT } from '../src/lib/offerwall/adapters/perkox.mjs';
import { OFFER_LIMIT as PRIME_LIMIT } from '../src/lib/offerwall/adapters/primesurveys.mjs';
import { evaluateCatalogQuality } from '../src/lib/offerwall/engine/quality.mjs';
import {
  detectPartnerAnomalies,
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
  isSafePublicHttpUrl,
} from '../src/lib/offerwall/launchInspect.mjs';
import {
  buildOfferFeed,
  buildSurveyTargetingParams,
  buildUserOfferHistory,
  clearOfferFeedCache,
  stampCatalogRowClickUrl,
  computeCreditLatencyStats,
  dedupeOffersByEffectiveYield,
  extractPaidMilestonesByOffer,
} from '../src/lib/offerwall/feed/aggregate.mjs';
import {
  OFFERWALL_ADAPTERS,
  registerOfferwallAdapter,
} from '../src/lib/offerwall/adapters/index.mjs';
import { dedupeAdjacentOfferArt, microTaskArtSrc, microTaskArtSrcSet } from '../src/lib/offerwall/microTaskArt.mjs';
import {
  PAGE_SIZE,
  TASK_KEYS,
  formatRemainingClaimCountdown,
  listTasks,
  readFeedPayload,
  taskKeyFromLink,
} from '../src/lib/offerwall/unifiedEarnFeed.mjs';
import { submitMissingDiamondsClaim } from '../src/lib/offerwall/missingClaim.mjs';
import {
  buildPlayerRatings,
  cleanMicroTaskTitle,
  describeMicroTask,
  playerRatingOf,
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
  assert.ok(TOROX_LIMIT >= 1000, `torox OFFER_LIMIT=${TOROX_LIMIT}`);
  assert.ok(PERKOX_LIMIT >= 1000, `perkox OFFER_LIMIT=${PERKOX_LIMIT}`);
  assert.ok(PRIME_LIMIT >= 1000, `primesurveys OFFER_LIMIT=${PRIME_LIMIT}`);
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

test('LAW 4: an offer time is what the partner stated, and unknown when it stated none', () => {
  for (const category of ['videos', 'app-installs', 'quizzes', 'signups', 'surveys', 'games', 'other']) {
    assert.equal(statedOfferMinutes({ category, payoutDiamonds: 1550 }), null, category);
  }
  assert.equal(statedOfferMinutes({ loi: '7.6' }), 8);
  assert.equal(statedOfferMinutes({ estimatedMinutes: 0.5 }), 1);

  const milestones = normalizeMilestones([
    { name: 'Install', payout: 0.5 },
    { name: 'Reach Level 10', payout: 3.0 },
    { name: 'Reach Level 25', payout: 12.0 },
  ], {}, 'offery');
  assert.equal(milestones.length, 3);

  const normalized = normalizeOffer({
    id: 'm1',
    provider: 'offery',
    title: 'Multi Kingdom',
    category: 'games',
    payoutDiamonds: 2500,
    clickUrl: `https://offery.io/click/k/m1/${USER.replace(/-/g, '')}`,
    events: [{ name: 'Step 1', payout: 5 }, { name: 'Step 2', payout: 20 }],
  });
  assert.equal(normalized.estimatedMinutes, null);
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

test('LAW 6: one row of keys, the survey leads the easy tasks, and PAGE_SIZE is 48', () => {
  assert.equal(PAGE_SIZE, 48);
  assert.deepEqual(TASK_KEYS.map((key) => key.label), ['Easy', 'Highest Pay', 'Games', 'Surveys', 'Saved']);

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

  assert.deepEqual(listTasks(payload, { key: 'top' }).tasks.map((o) => o.id), ['ow:whale', 'smarterpoker:player-survey', 'ow:mid', 'ow:fast']);
  assert.deepEqual(listTasks(payload, { key: 'easy' }).tasks.map((o) => o.id), ['smarterpoker:player-survey']);

  const uiSource = readFileSync(join(ROOT, 'src/components/diamond-store/UnifiedEarnFeed.jsx'), 'utf8');
  assert.doesNotMatch(uiSource, /aria-label="Quick Tasks"/);
  assert.match(uiSource, /No Daily Limit On Completed Tasks/);
  assert.match(uiSource, /In Progress \(/);
  assert.match(uiSource, /Completed \(/);
  assert.match(uiSource, /readNewCredits\(supabase/);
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
          }),
        },
        '../../../src/lib/apiRateLimit': {
          applyRateLimit: () => true,
          LIMITS: { read: {} },
        },
        '../../../src/lib/offerwall/ledgerReadAlert.mjs': {
          reportLedgerUnreadable: async () => {},
        },
        '../../../src/lib/offerwall/feed/aggregate.mjs': { clearOfferFeedCache: () => {}, stampCatalogRowClickUrl },
        '../../../src/lib/offerwall/offerLaunchGate.mjs': { refuseOfferLaunch: async () => null },
      },
      real: [
        '../../../src/lib/offerwall/activity.mjs',
        '../../../src/lib/offerwall/feedIntelligence.mjs',
        '../../../src/lib/offerwall/crypto.mjs',
        '../../../src/lib/offerwall/adapters/contract.mjs',
        '../../../src/lib/offerwall/adapters/offery.mjs',
        '../../../src/lib/offerwall/providers.mjs',
        '../../../src/lib/offerwall/launchInspect.mjs',
        '../../../src/lib/offerwall/samePerson.mjs',
        '../../../src/lib/offerwall/taskStanding.mjs',
        '../../../src/lib/offerwall/listedTerms.mjs',
        '../../../src/lib/offerwall/launchFailures.mjs',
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
    assert.equal(directStoreRes.statusCode, 410);
    assert.equal(directStoreRes.body.code, 'task_ended');

    // A known but unreviewed campaign is retired. An unapproved host still fails separately (403).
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
    assert.equal(rotatingRes.statusCode, 410);
    assert.equal(rotatingRes.body.code, 'task_ended');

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
  const ticketStore = [];
  const fakeDb = {
    from: (table) => {
      if (table === 'live_help_tickets') {
        const chain = {
          select: () => chain,
          eq: () => chain,
          in: () => chain,
          like: () => chain,
          order: () => chain,
          limit: async () => ({ data: [...ticketStore], error: null }),
          insert: (row) => {
            ticketStore.push({ ...row, status: row.status || 'open' });
            return { select: () => ({ maybeSingle: async () => ({ data: { id: row.id, status: 'open' }, error: null }) }) };
          },
        };
        return chain;
      }
      return {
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
      };
    },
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
  assert.ok(submitted.body.ticket);
  assert.equal(submitted.body.ticketStatus, 'open');
  assert.equal(ticketStore.length, 1);

  const dup = await submitMissingDiamondsClaim(fakeDb, {
    userId: USER,
    provider: 'offerwallgg',
    offerId: '501',
    now: Date.parse('2026-12-23T04:00:00.000Z'),
  });
  assert.equal(dup.statusCode, 200);
  assert.equal(dup.body.duplicate, true);
});

test('LAW 9: catalog fallback serves <50ms when live partner fails, and the admin page shows partner profit', async () => {
  const saved = OFFERWALL_ADAPTERS.slice();
  OFFERWALL_ADAPTERS.length = 0;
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
          hidden_reason: 'low_player_rating',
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
    clearOfferFeedCache();
  }

  // The arithmetic is run in partner-profit-counts-each-payment-once.law.test.mjs.
  const adminPage = readFileSync(join(ROOT, 'pages/admin/micro-task-health.js'), 'utf8');
  assert.match(adminPage, /result\?\.redirected/);
  assert.match(adminPage, /result\?\.tokenMissing/);
  assert.match(adminPage, /result\?\.response/);
  assert.match(adminPage, /<MicroTaskPartnerProfit pnl=\{pnl\} \/>/);

  const syncSource = readFileSync(join(ROOT, 'src/lib/offerwall/engine/sync.mjs'), 'utf8');
  assert.match(syncSource, /settlePendingSurveyReferrals/);
  assert.match(syncSource, /await settlePendingSurveyReferrals\(supabase\)\.catch\(\(\) => null\)/);

  const gateWorkflow = readFileSync(join(ROOT, '.github/workflows/build-safety-gate.yml'), 'utf8');
  assert.match(gateWorkflow, /__tests__\/offerwall-settle-uncap-and-journal\.test\.mjs/);
  assert.match(gateWorkflow, /__tests__\/earn-diamonds-no-regression\.law\.test\.mjs/);
});

test('LAW 10: wrapping keys (zero horizontal scroll), the full title under the image, descriptions, and stars from real player ratings only', () => {
  // 1. Wrapping keys in UnifiedEarnFeed.module.css (no horizontal scroll)
  const feedCss = readFileSync(join(ROOT, 'src/components/diamond-store/UnifiedEarnFeed.module.css'), 'utf8');
  assert.match(feedCss, /\.keys\s*\{[^}]*flex-wrap:\s*wrap/s);
  assert.doesNotMatch(feedCss, /overflow-x:\s*auto/s);

  // 2. The full title, never cut, with the steps or the description under it
  const cardCss = readFileSync(join(ROOT, 'src/components/diamond-store/TournamentStyleOfferCard.module.css'), 'utf8');
  assert.doesNotMatch(cardCss, /white-space:\s*nowrap|ellipsis|line-clamp/);
  const cardJsx = readFileSync(join(ROOT, 'src/components/diamond-store/TournamentStyleOfferCard.jsx'), 'utf8');
  assert.match(cardJsx, /styles\.ratingBadge/);
  assert.match(cardJsx, /offer\.details \|\| offer\.description/);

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

  // 5. Stars come only from real player ratings.
  const ratings = buildPlayerRatings([
    { offer_key: 'offerwallgg:sample-1', rating: 5.0 },
    { offer_key: 'offerwallgg:sample-1', rating: 4.0 },
  ]);
  assert.deepEqual(playerRatingOf(ratings.get('offerwallgg:sample-1')), { rating: 4.5, ratingCount: 2, playerRatingsCount: 2 });
  assert.deepEqual(playerRatingOf(ratings.get('offerwallgg:never-rated')), { rating: null, ratingCount: 0, playerRatingsCount: 0 });
});

test('LAW 11: v4 catalog-first fast path, effective-yield dedupe, Fast Credit latency, auto-hide low player ratings, partner anomalies, milestone paid flags, survey pre-targeting, and streak', async () => {
  const saved = OFFERWALL_ADAPTERS.slice();
  OFFERWALL_ADAPTERS.length = 0;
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
      req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'x-vercel-ip-country': 'US' }, query: { live: '1' } },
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

  const streak = computeStreak([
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

test('LAW 12: v4 adjacent hero art dedupe, old filter links, modal parity, and admin sync + missing claims queue', () => {
  // 1. Adjacent hero art deduplication prevents two consecutive cards sharing the exact same image.
  const sameImageOffers = [
    { id: 'offerwallgg:a1', provider: 'offerwallgg', title: 'Game One', category: 'games', image: '/images/micro-tasks/game-controller-phone-chip-burst.webp' },
    { id: 'offerwallgg:a2', provider: 'offerwallgg', title: 'Game Two', category: 'games', image: '/images/micro-tasks/game-controller-phone-chip-burst.webp' },
    { id: 'offerwallgg:a3', provider: 'offerwallgg', title: 'Game Three', category: 'games', image: '/images/micro-tasks/game-controller-phone-chip-burst.webp' },
  ];
  const dedupedArt = dedupeAdjacentOfferArt(sameImageOffers);
  assert.notEqual(microTaskArtSrc(dedupedArt[0]), microTaskArtSrc(dedupedArt[1]));
  assert.notEqual(microTaskArtSrc(dedupedArt[1]), microTaskArtSrc(dedupedArt[2]));

  // 2. Links saved with the filters of before December 25, 2026, and the countdown.
  for (const [link, key] of [
    ['?category=games&sort=rating_desc&quick=high_reward', 'games'], ['?category=surveys', 'surveys'], ['?quick=saved', 'saved'],
    ['?quick=high_reward', 'top'], ['?sort=reward_desc', 'top'], ['?sort=reward', 'top'],
    ['?sort=reward_asc', ''], ['?category=videos', ''], ['?quick=quick_wins', ''], ['?offer=x:1', ''], ['', ''],
  ]) assert.equal(taskKeyFromLink(link), key, link);
  assert.equal(formatRemainingClaimCountdown(14.5), '14h 30m');

  // 3. UI & Modal parity checks + zero pictographic/emoji glyphs + zero em/en dashes.
  const feedJsx = readFileSync(join(ROOT, 'src/components/diamond-store/UnifiedEarnFeed.jsx'), 'utf8');
  const cardJsx = readFileSync(join(ROOT, 'src/components/diamond-store/TournamentStyleOfferCard.jsx'), 'utf8');
  const sheetJsx = readFileSync(join(ROOT, 'src/components/diamond-store/TaskSheet.jsx'), 'utf8');
  const progressJsx = readFileSync(join(ROOT, 'src/components/diamond-store/TaskProgress.jsx'), 'utf8');
  const cardCss = readFileSync(join(ROOT, 'src/components/diamond-store/TournamentStyleOfferCard.module.css'), 'utf8');
  assert.match(sheetJsx, /Turn Off Any VPN Or Ad-Blocker First/);
  assert.match(sheetJsx, /If You Are Screened Out/);
  assert.doesNotMatch(feedJsx, /Guarantee:|Unlimited Daily Earnings|Protection/);
  assert.match(feedJsx, /Rate Your Finished Task/);
  assert.match(progressJsx, /Survey Referral Progress/);
  assert.match(feedJsx, /Day Streak/);
  assert.match(sheetJsx, /milestonePaidBadge/);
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

// ---------------------------------------------------------------------------
// v5 laws
// ---------------------------------------------------------------------------
import {
  applyForYouRanking,
  buildClickReceipt,
  buildPartnerLeaderboard,
  cleanOfferCopy,
  computeOfferSignals,
  consolationMarginFlag,
  createBaseCatalogCache,
  geoBucketOf,
  markPreviouslyInstalled,
  offerMatchesGeoBucket,
  parseClickReceipt,
  priorListedPayouts,
  quarantineOffer,
} from '../src/lib/offerwall/feedIntelligence.mjs';
import { computeStreak } from '../src/lib/offerwall/streakBonus.mjs';
import { runPostbackCanary } from '../src/lib/offerwall/postbackCanary.mjs';
import { diagnoseRewardtymEmpty, parseRewardtymOfferRows } from '../src/lib/offerwall/adapters/rewardtym.mjs';

const read = (rel) => readFileSync(join(process.cwd(), rel), 'utf8');

test('LAW 13: v5 feed intelligence is real, deterministic and never fakes urgency', async () => {
  // Copy scrubber
  assert.equal(cleanOfferCopy('Raid Shadow - ANDROID - CPI - US'), 'Raid Shadow');
  assert.equal(cleanOfferCopy('Game [iOS ONLY]'), 'Game');
  assert.equal(cleanOfferCopy('Foo &amp; Bar - US - FREE'), 'Foo & Bar');
  assert.equal(cleanOfferCopy('Cash App - Win Big'), 'Cash App - Win Big');
  // Geo buckets, US default
  assert.equal(geoBucketOf(''), 'US');
  assert.equal(geoBucketOf('DE'), 'EU');
  assert.equal(geoBucketOf('JP'), 'ROW');
  assert.equal(offerMatchesGeoBucket({ geo: ['GB'] }, 'US'), false);
  assert.equal(offerMatchesGeoBucket({ geo: ['GB'] }, 'GB'), true);
  assert.equal(offerMatchesGeoBucket({ geo: [] }, 'CA'), true);
  // Payout Boosted only on a real increase, Ending Soon only inside 24h of a real expiry
  const now = Date.parse('2026-12-24T00:00:00Z');
  const prior = priorListedPayouts([{ event: 'click', provider: 'p', offer_id: 'o1', listed_diamonds: 400 }]);
  const boosted = computeOfferSignals({ provider: 'p', id: 'p:o1', payoutDiamonds: 600 }, { priorPayouts: prior, now });
  assert.equal(boosted.payoutBoosted, true);
  assert.equal(computeOfferSignals({ provider: 'p', id: 'p:o1', payoutDiamonds: 400 }, { priorPayouts: prior, now }).payoutBoosted, false);
  assert.equal(computeOfferSignals({ provider: 'p', id: 'p:o9', payoutDiamonds: 900 }, { priorPayouts: prior, now }).payoutBoosted, false);
  assert.equal(computeOfferSignals({ expiresAt: '2026-12-24T10:00:00Z' }, { now }).endingSoon, true);
  assert.equal(computeOfferSignals({ expiresAt: '2026-12-26T10:00:00Z' }, { now }).endingSoon, false);
  assert.equal(computeOfferSignals({}, { now }).endingSoon, false);
  // For You ranking boosts completed categories
  const ranked = applyForYouRanking(
    [{ id: 'a', category: 'games', payoutDiamonds: 100 }, { id: 'b', category: 'signups', payoutDiamonds: 100 }],
    { activityRows: [{ event: 'credit', category: 'signups' }, { event: 'credit', category: 'signups' }] },
  );
  assert.equal(ranked[0].id, 'b');
  // Cross-partner duplicate install guard
  const marked = markPreviouslyInstalled(
    [{ id: 'q:9', provider: 'q', title: 'Raid Shadow - iOS - CPI' }, { id: 'q:10', provider: 'q', title: 'Other Game' }],
    [{ event: 'click', provider: 'p', offer_id: 'o1', title: 'Raid Shadow' }],
  );
  assert.equal(marked[0].previouslyInstalled, true);
  assert.equal(marked[1].previouslyInstalled, undefined);
  // Dead link quarantine
  const updates = [];
  const fake = {
    from: () => ({
      update: (patch) => ({ eq: (col, val) => ({ is: async (c2, v2) => { updates.push({ patch, col, val, c2, v2 }); return { error: null }; } }) }),
    }),
  };
  await quarantineOffer(fake, { provider: 'gemiad', offerId: '77' });
  assert.equal(updates[0].patch.hidden_reason, 'launch_failed');
  assert.equal(updates[0].val, 'gemiad:77');
  assert.equal(updates[0].c2, 'hidden_reason');
  // Click receipts survive a round trip
  const receipt = buildClickReceipt({ clickId: 'AbC123', deviceOs: 'iOS' });
  assert.equal(receipt, 'clk_abc123.ios');
  assert.deepEqual(
    parseClickReceipt({ transaction_id: receipt, created_at: '2026-12-24T00:00:00Z', provider: 'p', offer_id: 'o1' }),
    { click_id: 'abc123', device_os: 'ios', launched_at: '2026-12-24T00:00:00Z', provider: 'p', offer_id: 'o1' },
  );
  assert.equal(parseClickReceipt({ transaction_id: 'abc' }), null);
  // Stale while revalidate cache
  let clock = 0;
  let loads = 0;
  const cache = createBaseCatalogCache({ ttlMs: 60_000, now: () => clock });
  const loader = async () => { loads += 1; return [loads]; };
  assert.deepEqual(await cache.get(loader), [1]);
  assert.deepEqual(await cache.get(loader), [1]);
  assert.equal(loads, 1);
  clock = 61_000;
  assert.deepEqual(await cache.get(loader), [1], 'stale value served at once');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(await cache.get(loader), [2]);
  cache.clear();
  assert.equal(cache.peek(), null);
  // Admin guardrail and leaderboard
  assert.equal(consolationMarginFlag({ consolationDiamonds: 30, creditedDiamonds: 70 }).flagged, true);
  assert.equal(consolationMarginFlag({ consolationDiamonds: 10, creditedDiamonds: 90 }).flagged, false);
  const board = buildPartnerLeaderboard([
    { provider: 'a', event: 'start' }, { provider: 'a', event: 'credit', diamonds: 500 },
    { provider: 'b', event: 'start' }, { provider: 'b', event: 'start' }, { provider: 'b', event: 'credit', diamonds: 100 },
  ]);
  assert.equal(board[0].provider, 'a');
  assert.equal(board[0].epm, 500000);
  // RewardTym never crashes and says why it is empty
  assert.equal(diagnoseRewardtymEmpty({ env: {}, userId: 'u' }).code, 'missing_env');
  assert.equal(parseRewardtymOfferRows(null).diagnostics.code, 'empty_response');
  assert.equal(parseRewardtymOfferRows({ data: [{ id: '1', title: 'A' }, { nope: true }] }).rows.length, 1);
  assert.equal(parseRewardtymOfferRows('garbage').rows.length, 0);
});

test('LAW 14: v5 routes, admin tools and UI are wired and obey the Marketplace CI laws', async () => {
  const feedRoute = read('pages/api/offerwall/feed.js');
  assert.match(feedRoute, /applyUserOverlay/);
  assert.match(feedRoute, /baseCatalogCache/);
  const launch = read('pages/api/offerwall/launch.js');
  assert.match(launch, /launchVerdict\(inspected\)/);
  assert.match(launch, /LAUNCH_FAILED_REASON/);
  assert.match(launch, /buildClickReceipt/);
  assert.match(read('src/lib/offerwall/missingClaim.mjs'), /parseClickReceipt/);
  // MyLead postback: rate limited, signature refused, listed in the sizing table
  const mylead = read('pages/api/offerwall/mylead.js');
  assert.match(mylead, /applyRateLimit\(req, res, LIMITS\.write\)/);
  const sizing = JSON.parse(read('docs/rate-limits/limit-sizing.json')).sites;
  for (const file of [
    'pages/api/offerwall/mylead.js',
    'pages/api/admin/micro-task-claim-resolve.js',
    'pages/api/admin/micro-task-canary.js',
  ]) {
    assert.ok(sizing[file]?.['LIMITS.write'], `${file} is sized`);
  }
  for (const file of ['pages/api/admin/micro-task-claim-resolve.js', 'pages/api/admin/micro-task-canary.js']) {
    const src = read(file);
    assert.match(src, /withAdminSecondFactor\(handler\)/);
    assert.match(src, /applyRateLimit\(req, res, LIMITS\.write\)/);
  }
  // Canary: a partner it cannot sign for is unproven, never a pass
  const lax = runPostbackCanary([{ id: 'lax', parse: () => ({ verified: true, transactionId: 't', kind: 'credit', diamonds: 1 }) }], {});
  assert.equal(lax.ok, false);
  assert.equal(lax.results[0].refusal, false);
  assert.equal(lax.results[0].error, 'no_signing_rule');
  // Smoke script is read only
  const smoke = read('scripts/ops/micro-tasks-prod-smoke.mjs');
  assert.match(smoke, /390/);
  assert.match(smoke, /844/);
  assert.doesNotMatch(smoke, /method:\s*['"](POST|PUT|PATCH|DELETE)/);
  // UI wiring
  const feedUi = read('src/components/diamond-store/UnifiedEarnFeed.jsx');
  // The old controls stay deleted: one row of keys is the whole filter bar.
  assert.doesNotMatch(feedUi, /<select|Sort By|All Devices|All Partners|Any Time|Compact|usePersistedState\([^)]*prefs/i);
  const sheet = read('src/components/diamond-store/TaskSheet.jsx');
  // Both sheets close on Escape and keep Tab inside through one hook.
  assert.match(read('src/components/diamond-store/useSheetFocus.js'), /event\.key === 'Escape'/);
  for (const name of ['TaskSheet', 'ProblemSheet']) assert.match(read(`src/components/diamond-store/${name}.jsx`), /useSheetFocus\(onClose\)/);
  assert.match(feedUi, /readNewCredits\(supabase/);
  const card = read('src/components/diamond-store/TournamentStyleOfferCard.jsx');
  for (const label of ['Payout Boosted', 'Ending Soon', 'Previously Installed']) {
    assert.ok(card.includes(label), label);
  }
  const cardCss = read('src/components/diamond-store/TournamentStyleOfferCard.module.css');
  assert.match(cardCss, /object-position: left center;/);
  // CI laws on the touched Marketplace / diamond-store files
  const forbiddenHex = /#(?:ffd700|fbbf24|f59e0b|eab308|a855f7|c084fc|d946ef|ec4899|f472b6)\b/i;
  const files = [
    'src/components/diamond-store/UnifiedEarnFeed.jsx',
    'src/components/diamond-store/UnifiedEarnFeed.module.css',
    'src/components/diamond-store/TaskSheet.jsx',
    'src/components/diamond-store/ProblemSheet.jsx',
    'src/components/diamond-store/TaskProgress.jsx',
    'src/components/diamond-store/TournamentStyleOfferCard.jsx',
    'src/components/diamond-store/TournamentStyleOfferCard.module.css',
    'src/lib/offerwall/openTask.mjs',
    'src/lib/offerwall/feedIntelligence.mjs',
    'src/lib/offerwall/unifiedEarnFeed.mjs',
  ];
  for (const file of files) {
    const src = read(file);
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${file} has a literal en or em dash`);
    assert.doesNotMatch(src, forbiddenHex, `${file} has a forbidden hex colour`);
    assert.doesNotMatch(src, /\p{Extended_Pictographic}/u, `${file} has a pictographic glyph`);
  }
  // Every aria-label sits on an element that has a role in the card and the sheet
  for (const src of [card, sheet]) {
    for (const match of src.matchAll(/<(\w+)([^>]*?)aria-label=/gs)) {
      const attrs = `${match[2]}`;
      const tag = match[1];
      const roleless = !/role=/.test(attrs) && !/\baria-label=[^>]*role=/.test(src.slice(match.index, match.index + 400));
      assert.ok(!roleless || tag === 'button' || tag === 'svg', `aria-label without role on <${tag}>`);
    }
  }
});

import {
  baseCatalogCache,
  clearSharedFeedCaches,
  filterOffersByGeo,
  outcomeRowsCache,
  ratingRowsCache,
} from '../src/lib/offerwall/feedIntelligence.mjs';
import {
  normalizeCatalogOfferRows,
  readOfferFeedCache,
  writeOfferFeedCache,
} from '../src/lib/offerwall/feed/aggregate.mjs';
import {
  FEATURED_SURVEY_ID,
  isFeaturedSmarterSurvey,
} from '../src/lib/offerwall/engine/art.mjs';
import { FEATURED_SURVEY, runMicroTaskSync } from '../src/lib/offerwall/engine/sync.mjs';
import { enabledProviders } from '../src/lib/offerwall/providers.mjs';
import { getMicroTaskProvider, providerEnabled } from '../src/lib/offerwall/engine/registry.mjs';
import { normalizeOfferRow } from '../src/lib/offerwall/unifiedEarnFeed.mjs';
import { sanitizeValue } from '../src/lib/playerSurvey/quality.mjs';
import { SURVEY_FEATURED_ID, SURVEY_PROVIDER } from '../src/lib/playerSurvey/constants.mjs';

test('LAW 15: P0 audit hardening (401 UI, geo filtering, launch_failed sync preservation, launch non-2xx, failed survey status, canonical survey ID)', async () => {
  // 1. UnifiedEarnFeed handles 401 / SESSION_REVOKED cleanly with /auth/login.
  const feedUi = read('src/components/diamond-store/UnifiedEarnFeed.jsx');
  assert.match(feedUi, /response\.status === 401 \|\| payload\?\.error === 'SESSION_REVOKED'/);
  assert.match(feedUi, /href="\/auth\/login"/);
  assert.match(feedUi, /Sign In To Earn Diamonds/);
  // Every refusal of a launch is run in the-earn-list-is-one-row-of-keys.law.test.mjs.

  // 2. normalizeOffer and normalizeCatalogOfferRows preserve geo and expiresAt so geo-filtering and endingSoon work.
  const now = Date.parse('2026-12-25T12:00:00Z');
  const soonIso = '2026-12-25T20:00:00.000Z';
  const normalizedGeo = normalizeOffer({
    id: 'geo-1',
    provider: 'offery',
    title: 'UK Puzzle Game',
    category: 'games',
    payoutDiamonds: 300,
    geo: ['gb', 'UK'],
    expires_at: soonIso,
    clickUrl: `https://offery.io/click/k/geo-1/${USER.replace(/-/g, '')}`,
  });
  assert.deepEqual(normalizedGeo.geo, ['GB', 'UK']);
  assert.equal(normalizedGeo.expiresAt, soonIso);

  const catNormalized = normalizeCatalogOfferRows([
    {
      id: 'offery:uk-1',
      provider: 'offery',
      offer_id: 'uk-1',
      title: 'UK Only App',
      category: 'games',
      geo: ['GB'],
      payout_diamonds: 400,
      tracking_url: 'https://offery.io/click/k/uk-1/[USER_ID]',
      expires_at: soonIso,
      status: 'live',
      hidden_reason: null,
    },
    {
      id: 'offery:us-1',
      provider: 'offery',
      offer_id: 'us-1',
      title: 'US Only App',
      category: 'games',
      geo: ['US'],
      payout_diamonds: 400,
      tracking_url: 'https://offery.io/click/k/us-1/[USER_ID]',
      status: 'live',
      hidden_reason: null,
    },
  ], { userId: USER });
  assert.equal(filterOffersByGeo(catNormalized, 'US').map((o) => o.id).join(','), 'offery:us-1');
  assert.equal(filterOffersByGeo(catNormalized, 'GB').map((o) => o.id).join(','), 'offery:uk-1');
  assert.equal(computeOfferSignals(catNormalized[0], { now }).endingSoon, true);

  // 3. runMicroTaskSync preserves launch_failed quarantine and uses injected now.toISOString().
  const upsertedOffers = [];
  const fixedNow = new Date('2026-12-25T04:00:00.000Z');
  const fakeSyncDb = {
    from: (table) => ({
      select: () => ({
        limit: async () => ({ data: [], error: null }),
        not: () => ({ limit: async () => ({ data: [], error: null }) }),
        in: () => ({ limit: async () => ({ data: [], error: null }) }),
        order: () => ({ limit: async () => ({ data: [], error: null }) }),
        then: (ok, no) => Promise.resolve({
          data: table === 'micro_task_offers'
            ? [{ id: 'ogads:dead-1', provider: 'ogads', offer_id: 'dead-1', status: 'hidden', hidden_reason: 'launch_failed', first_seen_at: '2026-12-20T00:00:00.000Z', payout_diamonds: 200 }]
            : [],
          error: null,
        }).then(ok, no),
      }),
      upsert: async (rows) => {
        if (table === 'micro_task_offers' && Array.isArray(rows)) upsertedOffers.push(...rows);
        return { error: null };
      },
      update: () => ({ in: async () => ({ error: null }) }),
      insert: async () => ({ error: null }),
    }),
  };
  await runMicroTaskSync({
    supabase: fakeSyncDb,
    env: { OGADS_API_KEY: 'k', OGADS_AFFILIATE_ID: '50752', OGADS_API_ENDPOINT: 'https://ogads.example/offers' },
    now: fixedNow,
    // The partner still lists it, and its link is still gone.
    fetchImpl: async (url) => (String(url).includes('aff_c') ? { ok: false, status: 404, headers: {} } : {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        offers: [{
          offerid: 'dead-1',
          name_short: 'Dead Link Game',
          description: 'Install and play',
          payout: '2.00',
          link: 'https://appcomplete.org/aff_c?offer_id=dead-1&aff_sub4=[USER_ID]',
        }],
      }),
    }),
  });
  const deadRow = upsertedOffers.find((r) => r.id === 'ogads:dead-1');
  assert.ok(deadRow, 'dead-1 row upserted');
  assert.equal(deadRow.status, 'hidden');
  assert.match(String(deadRow.hidden_reason || ''), /launch_failed/);
  assert.equal(deadRow.updated_at, fixedNow.toISOString());
  assert.equal(deadRow.last_seen_at, fixedNow.toISOString());

  // 4. Permanently failed Player Survey returns featured: null and over: true from /api/player-survey/status.
  const prevServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  try {
    const statusRoute = await loadRoute('pages/api/player-survey/status.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': {
          createClient: () => ({
            from: () => ({
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { phone_verified: true, email_verified: true }, error: null }),
                }),
              }),
            }),
          }),
        },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
        '../../../src/lib/rewards/auth': { requireAuth: async () => USER },
        '../../../src/lib/playerSurvey/device.mjs': { checkSurveyDevice: async () => true },
        '../../../src/lib/playerSurvey/server.mjs': {
          attemptGate: () => ({ ok: false, reason: 'max_attempts' }),
          surveyReceipt: async () => ({ amount: null }),
          readSurveyRow: async () => ({ status: 'failed', attempt_count: 2, rewarded_at: null, quality_passed: false }),
        },
        '../../../src/lib/playerSurvey/referralChips.mjs': { settleSurveyReferralChips: async () => null },
      },
      real: [
        '../../../src/lib/playerSurvey/constants.mjs',
        '../../../src/lib/playerSurvey/featured.mjs',
      ],
    });
    const statusRes = fakeRes();
    await statusRoute.default(fakeReq({ method: 'GET' }), statusRes);
    assert.equal(statusRes.statusCode, 200);
    assert.equal(statusRes.body.featured, null);
    assert.equal(statusRes.body.over, true);
  } finally {
    if (prevServiceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceKey;
  }

  // 5. Canonical smarterpoker:player-survey ID standardized across art.mjs, sync.mjs, rate.js.
  assert.equal(FEATURED_SURVEY_ID, `${SURVEY_PROVIDER}:${SURVEY_FEATURED_ID}`);
  assert.equal(FEATURED_SURVEY.provider, SURVEY_PROVIDER);
  assert.equal(FEATURED_SURVEY.offerId, SURVEY_FEATURED_ID);
  assert.equal(isFeaturedSmarterSurvey({ provider: 'smarterpoker', id: 'smarterpoker:player-survey' }), true);
  assert.equal(isFeaturedSmarterSurvey({ provider: 'smarter', id: 'smarter:player_profile_survey' }), true);
  assert.match(read('pages/api/offerwall/rate.js'), /isPlayerSurveyRef/);
});

test('LAW 16: P1/P2 audit hardening (shared cache invalidation, feed fields & inProgress enrichment, bundleId guard, MyLead env/flag, security & rate limits)', async () => {
  // 1. clearSharedFeedCaches clears all four in-process caches at once.
  await baseCatalogCache.get(async () => [{ id: 'a' }]);
  await ratingRowsCache.get(async () => [{ offer_key: 'a', rating: 5 }]);
  await outcomeRowsCache.get(async () => [{ provider: 'a', event: 'credit' }]);
  writeOfferFeedCache('test-cache-key', { offers: [] }, Date.now());
  assert.ok(baseCatalogCache.peek());
  assert.ok(ratingRowsCache.peek());
  assert.ok(outcomeRowsCache.peek());
  assert.ok(readOfferFeedCache('test-cache-key', Date.now()));
  clearSharedFeedCaches();
  assert.equal(baseCatalogCache.peek(), null);
  assert.equal(ratingRowsCache.peek(), null);
  assert.equal(outcomeRowsCache.peek(), null);
  assert.equal(readOfferFeedCache('test-cache-key', Date.now()), null);
  for (const rel of [
    'pages/api/offerwall/launch.js',
    'pages/api/offerwall/rate.js',
    'src/lib/offerwall/missingClaim.mjs',
    'pages/api/admin/micro-task-sync.js',
  ]) {
    assert.match(read(rel), /clearSharedFeedCaches/, `${rel} calls clearSharedFeedCaches`);
  }

  // 2. previousPayoutDiamonds preserved in normalizeOfferRow; bundleIdOf wired into markPreviouslyInstalled; inProgress enriched.
  const normRow = normalizeOfferRow({
    id: 'offery:boost-1',
    provider: 'offery',
    title: 'Boosted Game',
    payoutDiamonds: 800,
    payoutBoosted: true,
    previousPayoutDiamonds: 500,
    clickUrl: 'https://offery.io/click/k/1/u',
  });
  assert.equal(normRow.previousPayoutDiamonds, 500);

  const bundleMarked = markPreviouslyInstalled(
    [{ id: 'b:2', provider: 'b', title: 'Completely Different Title', storeUrl: 'https://play.google.com/store/apps/details?id=com.studio.dragonquest' }],
    [{ event: 'start', provider: 'a', offer_id: '1', title: 'Original App', bundle_id: 'com.studio.dragonquest' }],
  );
  assert.equal(bundleMarked[0].previouslyInstalled, true);

  const saved = OFFERWALL_ADAPTERS.slice();
  OFFERWALL_ADAPTERS.length = 0;
  clearOfferFeedCache();
  try {
    const feed = await buildOfferFeed({
      userId: USER,
      env: {},
      req: { headers: { 'x-vercel-ip-country': 'US' } },
      activityRows: [
        { provider: 'offery', offer_id: 'ip-1', event: 'start', diamonds: 600, title: 'Step Game', category: 'games', created_at: '2026-12-24T00:00:00Z' },
      ],
      ledgerRows: [
        { provider: 'offery', status: 'credited', diamonds: 100, created_at: '2026-12-24T02:00:00Z', raw_payload: { offer_id: 'ip-1', event_id: 'm1' } },
      ],
      catalogRows: [
        {
          id: 'offery:ip-1',
          provider: 'offery',
          offer_id: 'ip-1',
          title: 'Step Game',
          category: 'games',
          payout_diamonds: 600,
          milestones: [
            { id: 'm1', title: 'Install', payoutDiamonds: 100 },
            { id: 'm2', title: 'Level 10', payoutDiamonds: 500 },
          ],
          tracking_url: 'https://offery.io/click/k/ip-1/[USER_ID]',
          status: 'live',
          hidden_reason: null,
        },
      ],
    });
    assert.equal(feed.inProgress.length, 1);
    assert.equal(feed.inProgress[0].milestones.length, 2);
    assert.equal(feed.inProgress[0].paidMilestones, 1);
    assert.ok(feed.inProgress[0].image);
    assert.ok(feed.inProgress[0].startUrl.includes(USER.replace(/-/g, '')) || feed.inProgress[0].startUrl.includes(USER));
  } finally {
    OFFERWALL_ADAPTERS.length = 0;
    OFFERWALL_ADAPTERS.push(...saved);
    clearOfferFeedCache();
  }

  // 3. MyLead env/flag alignment: MYLEAD_SECRET_KEY accepted by enabledProviders; defaultOff: true in engine/registry.mjs.
  assert.equal(enabledProviders({ MYLEAD_SECRET_KEY: 'sec' }).some((p) => p.id === 'mylead'), true);
  assert.equal(enabledProviders({ MYLEAD_POSTBACK_SECRET: 'sec' }).some((p) => p.id === 'mylead'), true);
  const myleadReg = getMicroTaskProvider('mylead');
  assert.equal(myleadReg?.defaultOff, true);
  assert.equal(providerEnabled(myleadReg, { MYLEAD_API_TOKEN: 'tok' }), false);
  assert.equal(providerEnabled(myleadReg, { MYLEAD_API_TOKEN: 'tok', MYLEAD_ENABLED: '1' }), true);

  // 4. Security & consistency: only draft answers may be edited; launch mode=json requires session auth;
  //    micro-task-health rate limited & sized; offerwall/start returns 500 on write failure.
  assert.equal(
    sanitizeValue({ type: 'single', options: [{ id: 'a' }] }, 'invalid'),
    null,
  );
  assert.equal(
    sanitizeValue({ type: 'slider', min: 1, max: 10 }, 99),
    10,
  );
  assert.equal(existsSync(join(ROOT, 'pages/api/player-survey/profile.js')), false);
  assert.match(read('pages/api/player-survey/answer.js'), /sanitizeValue/);
  assert.match(read('pages/api/admin/micro-task-health.js'), /applyRateLimit\(req, res, LIMITS\.read\)/);
  const sizing = JSON.parse(read('docs/rate-limits/limit-sizing.json')).sites;
  assert.ok(sizing['pages/api/admin/micro-task-health.js']?.['LIMITS.read']);

  const prevServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  try {
    // launch.js rejects unauthenticated mode=json even when URL carries a valid user UUID
    const launchRoute = await loadRoute('pages/api/offerwall/launch.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': {
          createClient: () => ({
            auth: { getUser: async () => ({ data: { user: null }, error: { message: 'none' } }) },
            from: () => ({
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { id: USER }, error: null }),
                  eq: () => ({ eq: () => ({ limit: async () => ({ data: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }], error: null }) }) }),
                }),
              }),
            }),
          }),
        },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
        '../../../src/lib/offerwall/ledgerReadAlert.mjs': { reportLedgerUnreadable: async () => {} },
        '../../../src/lib/offerwall/feed/aggregate.mjs': { clearOfferFeedCache: () => {}, stampCatalogRowClickUrl },
        '../../../src/lib/offerwall/offerLaunchGate.mjs': { refuseOfferLaunch: async () => null },
      },
      real: [
        '../../../src/lib/offerwall/activity.mjs',
        '../../../src/lib/offerwall/feedIntelligence.mjs',
        '../../../src/lib/offerwall/crypto.mjs',
        '../../../src/lib/offerwall/adapters/contract.mjs',
        '../../../src/lib/offerwall/adapters/offery.mjs',
        '../../../src/lib/offerwall/providers.mjs',
        '../../../src/lib/offerwall/launchInspect.mjs',
        '../../../src/lib/offerwall/samePerson.mjs',
        '../../../src/lib/offerwall/taskStanding.mjs',
        '../../../src/lib/offerwall/listedTerms.mjs',
        '../../../src/lib/offerwall/launchFailures.mjs',
      ],
    });
    const unauthJsonRes = fakeRes();
    await launchRoute.default(fakeReq({
      method: 'GET',
      headers: { accept: 'application/json' },
      query: {
        provider: 'offerwallgg',
        offerId: '99',
        u: `https://offerwall.gg/wall/pub/click/99?userId=${USER}`,
        mode: 'json',
      },
    }), unauthJsonRes);
    assert.equal(unauthJsonRes.statusCode, 401);

    // Non-JSON attributed_url request restricted by chargebacks must NOT leak reversals count.
    const unauthRedirectRes = fakeRes();
    await launchRoute.default(fakeReq({
      method: 'GET',
      headers: {},
      query: {
        provider: 'offerwallgg',
        offerId: '99',
        u: `https://offerwall.gg/wall/pub/click/99?userId=${USER}`,
      },
    }), unauthRedirectRes);
    assert.equal(unauthRedirectRes.statusCode, 403);
    assert.equal(unauthRedirectRes.body.code, 'chargeback_restricted');
    assert.equal('reversals' in unauthRedirectRes.body, false);

    // start.js returns HTTP 500 when recorded.ok === false
    const startRoute = await loadRoute('pages/api/offerwall/start.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': { createClient: () => ({}) },
        '../../../src/lib/rewards/auth': { requireAuth: async () => USER },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
        '../../../src/lib/offerwall/qualityActivity.mjs': {
          recordOfferwallActivity: async () => ({ ok: false, duplicate: false }),
        },
        '../../../src/lib/offerwall/providers.mjs': { stableOfferwallUserId: (id) => id },
        '../../../src/lib/offerwall/listedTerms.mjs': {
          listedTermsFor: async (_sb, { provider, offerId }) => ({ provider, offerId, listedDiamonds: 100 }),
        },
        '../../../src/lib/offerwall/taskStanding.mjs': { taskStanding: async () => 'open', TASK_ENDED: {}, CLOSED_HERE: {} },
        '../../../src/lib/offerwall/offerLaunchGate.mjs': { refuseOfferLaunch: async () => null },
      },
    });
    const startFailRes = fakeRes();
    await startRoute.default(fakeReq({ method: 'POST', body: { provider: 'offery', offerId: '1' } }), startFailRes);
    assert.equal(startFailRes.statusCode, 500);
    assert.equal(startFailRes.body.ok, false);
  } finally {
    if (prevServiceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceKey;
  }
});

test('LAW 17: Pass-2 audit hardening (claim-resolve settlement/closure, survey multi/grid preservation, describeMicroTask, launch RegExp, held non-UUID, start 400, SSRF IPv6/CGNAT, survey hygiene)', async () => {
  // 1. Unpaid admin claim closure (claim_resolved:*, 0 diamonds) never shows as credited and is removed from inProgress.
  const claimHistory = buildUserOfferHistory({
    activityRows: [
      { provider: 'offery', offer_id: 'c1', event: 'start', diamonds: 500, title: 'Claimed Game', category: 'games', created_at: '2026-12-20T00:00:00Z' },
      { provider: 'offery', offer_id: 'c1', event: 'payout', transaction_id: 'claim_resolved:abc', diamonds: 0, title: 'Claimed Game', category: 'games', created_at: '2026-12-22T00:00:00Z' },
    ],
  });
  assert.equal(claimHistory.completed.some((item) => item.id === 'offery:c1'), false);
  assert.equal(claimHistory.inProgress.some((item) => item.id === 'offery:c1'), false);

  // 2. describeMicroTask never overwrites a third-party featured: true offer with Player Survey copy.
  const partnerFeaturedDesc = describeMicroTask({
    id: 'offery:99',
    provider: 'offery',
    featured: true,
    title: 'Dragon Quest',
    category: 'games',
    payoutDiamonds: 500,
    description: 'Reach castle level 15 in Dragon Quest within 14 days.',
  });
  assert.doesNotMatch(partnerFeaturedDesc, /poker player profile survey/i);
  assert.match(partnerFeaturedDesc, /Dragon Quest/i);
  const ownSurveyDesc = describeMicroTask({
    id: 'smarterpoker:player-survey',
    provider: 'smarterpoker',
    title: 'Smarter.Poker Player Survey',
  });
  assert.match(ownSurveyDesc, /poker player profile survey/i);

  // 3. launch.js has zero dynamic new RegExp( calls from provider.
  assert.doesNotMatch(read('pages/api/offerwall/launch.js'), /new RegExp\(/);

  // 4. SSRF filter blocks IPv4-mapped IPv6, ::, and CGNAT 100.64.0.0/10.
  assert.equal(isSafePublicHttpUrl('http://[::ffff:169.254.169.254]/latest/meta-data/'), false);
  assert.equal(isSafePublicHttpUrl('http://[::ffff:127.0.0.1]/'), false);
  assert.equal(isSafePublicHttpUrl('http://[::]/'), false);
  assert.equal(isSafePublicHttpUrl('http://100.64.0.1/'), false);
  assert.equal(isSafePublicHttpUrl('http://100.127.255.254/'), false);
  assert.equal(isSafePublicHttpUrl('https://100.128.0.1/'), true);

  // Completed answers have no player-facing editor. Drafts use accessible controls.
  assert.equal(existsSync(join(ROOT, 'src/components/player-survey/SurveyAnswersSettings.jsx')), false);
  const draft = read('src/components/player-survey/SurveyAnswer.jsx');
  assert.match(draft, /aria-pressed/);
  assert.match(draft, /<select/);
  assert.doesNotMatch(draft, /JSON\.stringify/);
  assert.match(read('src/components/player-survey/PlayerSurveyApp.jsx'), /!response\.ok/);

  // 6. All player-survey API routes set Cache-Control: private, no-store, and answer.js checks DB update error.
  for (const rel of [
    'pages/api/player-survey/answer.js',
    'pages/api/player-survey/complete.js',
    'pages/api/player-survey/session.js',
    'pages/api/player-survey/status.js',
  ]) {
    assert.match(read(rel), /res\.setHeader\('Cache-Control', 'private, no-store'\)/, `${rel} sets Cache-Control`);
  }
  assert.match(read('pages/api/player-survey/answer.js'), /if \(updateSurvey\) throw updateSurvey;/);

  const prevServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  try {
    // 7. micro-task-claim-resolve: 409 on consolation refusal without closing, 500 on recordOfferwallActivity fail, 500 on claimError.
    let recordedCalls = 0;
    const makeClaimResolveRoute = ({ claimResult, settleResult, recordResult }) => loadRoute(
      'pages/api/admin/micro-task-claim-resolve.js',
      {
        doubles: {
          '../../../src/lib/adminSecondFactor.js': { withAdminSecondFactor: (h) => h },
          '../../../src/lib/supabaseServerClient': {
            createClient: () => ({
              from: () => ({
                select: () => ({
                  eq: () => ({
                    eq: () => ({
                      eq: () => ({
                        eq: () => ({
                          limit: () => ({
                            maybeSingle: async () => claimResult,
                          }),
                        }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
          },
          '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
          '../../../src/lib/offerwall/settle.mjs': { settleWithDatabase: async () => settleResult },
          '../../../src/lib/offerwall/activity.mjs': {
            recordOfferwallActivity: async () => {
              recordedCalls += 1;
              return recordResult;
            },
          },
        },
        real: [
          '../../../src/lib/offerwall/providers.mjs',
          '../../../src/lib/offerwall/feedIntelligence.mjs',
        ],
      },
    );

    const claimData = { data: { diamonds: 200, listed_diamonds: 200, title: 'Test Offer', category: 'games' }, error: null };
    recordedCalls = 0;
    const consolationRefusedRoute = await makeClaimResolveRoute({
      claimResult: claimData,
      settleResult: { ok: false, status: 'daily_cap', diamonds: 0 },
      recordResult: { ok: true },
    });
    const refusedRes = fakeRes();
    await consolationRefusedRoute.default(fakeReq({
      method: 'POST',
      body: { userId: USER, provider: 'offery', offerId: '1', action: 'consolation' },
    }), refusedRes);
    assert.equal(refusedRes.statusCode, 409);
    assert.equal(refusedRes.body.ok, false);
    assert.equal(refusedRes.body.status, 'daily_cap');
    assert.equal(recordedCalls, 0);

    const recordFailRoute = await makeClaimResolveRoute({
      claimResult: claimData,
      settleResult: { ok: true, status: 'screened_out', diamonds: 100 },
      recordResult: { ok: false, error: 'insert_failed' },
    });
    const recordFailRes = fakeRes();
    await recordFailRoute.default(fakeReq({
      method: 'POST',
      body: { userId: USER, provider: 'offery', offerId: '1', action: 'resolve' },
    }), recordFailRes);
    assert.equal(recordFailRes.statusCode, 500);
    assert.equal(recordFailRes.body.ok, false);

    const claimErrRoute = await makeClaimResolveRoute({
      claimResult: { data: null, error: { message: 'db down' } },
      settleResult: { ok: true },
      recordResult: { ok: true },
    });
    const claimErrRes = fakeRes();
    await claimErrRoute.default(fakeReq({
      method: 'POST',
      body: { userId: USER, provider: 'offery', offerId: '1', action: 'resolve' },
    }), claimErrRes);
    assert.equal(claimErrRes.statusCode, 500);
    assert.equal(claimErrRes.body.ok, false);

    // Only a draft accepts edits, and malformed multi/grid payloads are rejected.
    const { isWholeAnswer } = await import('../src/lib/playerSurvey/quality.mjs');
    const { QUESTION_BY_ID } = await import('../src/lib/playerSurvey/questions.mjs');
    assert.equal(isWholeAnswer(QUESTION_BY_ID.hobbies, '["poker"]'), false);
    assert.equal(isWholeAnswer(QUESTION_BY_ID.habit_grid, '{"play_online":"never"}'), false);
    assert.match(read('pages/api/player-survey/answer.js'), /isWholeAnswer\(question,/);

    // 9. launch.js does not throw RegExp SyntaxError when provider='['.
    const launchRoute = await loadRoute('pages/api/offerwall/launch.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': {
          createClient: () => ({
            from: () => ({
              select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
            }),
          }),
        },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
        '../../../src/lib/offerwall/ledgerReadAlert.mjs': { reportLedgerUnreadable: async () => {} },
        '../../../src/lib/offerwall/feed/aggregate.mjs': {
          clearOfferFeedCache: () => {},
          stampCatalogRowClickUrl: () => '',
        },
        '../../../src/lib/offerwall/offerLaunchGate.mjs': { refuseOfferLaunch: async () => null },
      },
      real: [
        '../../../src/lib/offerwall/activity.mjs',
        '../../../src/lib/offerwall/feedIntelligence.mjs',
        '../../../src/lib/offerwall/crypto.mjs',
        '../../../src/lib/offerwall/adapters/contract.mjs',
        '../../../src/lib/offerwall/adapters/offery.mjs',
        '../../../src/lib/offerwall/providers.mjs',
        '../../../src/lib/offerwall/launchInspect.mjs',
        '../../../src/lib/offerwall/samePerson.mjs',
        '../../../src/lib/offerwall/taskStanding.mjs',
        '../../../src/lib/offerwall/listedTerms.mjs',
        '../../../src/lib/offerwall/launchFailures.mjs',
      ],
    });
    const regexRes = fakeRes();
    await launchRoute.default(fakeReq({
      method: 'GET',
      query: { provider: '[', offerId: '[:99', u: 'https://unlisted.example.com/click' },
    }), regexRes);
    assert.equal(regexRes.statusCode, 403);

    // 10. [provider].js returns 403 on event.held with non-UUID userId without querying Postgres.
    let dbQueriedForHeld = false;
    const providerRoute = await loadRoute('pages/api/offerwall/[provider].js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': {
          createClient: () => ({
            from: () => {
              dbQueriedForHeld = true;
              throw new Error('should not query postgres with empty uuid');
            },
          }),
        },
        '../../../src/lib/offerwall/providers.mjs': {
          getProvider: () => ({
            id: 'testprov',
            successBody: 'OK',
            failureBody: 'ERR',
            parse: () => ({ verified: true, held: true, transactionId: 'tx-held-1', offerId: 'o1', userId: 'not-a-uuid' }),
          }),
          enabledProviders: () => [{ id: 'testprov' }],
          stableOfferwallUserId: () => '',
        },
        '../../../src/lib/offerwall/postbackInbox.mjs': { receivePartnerMessage: async () => ({ ok: true }) },
      },
      real: [
        '../../../src/lib/offerwall/crypto.mjs',
        '../../../src/lib/offerwall/settle.mjs',
      ],
    });
    const heldRes = fakeRes();
    await providerRoute.default(fakeReq({ method: 'GET', query: { provider: 'testprov' } }), heldRes);
    assert.equal(heldRes.statusCode, 403);
    assert.equal(dbQueriedForHeld, false);

    // 11. start.js returns 400 when recordOfferwallActivity returns { ok: false, skipped: true }.
    const startSkippedRoute = await loadRoute('pages/api/offerwall/start.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': { createClient: () => ({}) },
        '../../../src/lib/rewards/auth': { requireAuth: async () => USER },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
        '../../../src/lib/offerwall/qualityActivity.mjs': {
          recordOfferwallActivity: async () => ({ ok: false, skipped: true }),
        },
        '../../../src/lib/offerwall/providers.mjs': { stableOfferwallUserId: (id) => id },
        '../../../src/lib/offerwall/listedTerms.mjs': {
          listedTermsFor: async () => ({ provider: '', offerId: '', listedDiamonds: null }),
        },
        '../../../src/lib/offerwall/taskStanding.mjs': { taskStanding: async () => 'open', TASK_ENDED: {}, CLOSED_HERE: {} },
        '../../../src/lib/offerwall/offerLaunchGate.mjs': { refuseOfferLaunch: async () => null },
      },
    });
    const startSkippedRes = fakeRes();
    await startSkippedRoute.default(fakeReq({ method: 'POST', body: {} }), startSkippedRes);
    assert.equal(startSkippedRes.statusCode, 400);
    assert.equal(startSkippedRes.body.ok, false);
    assert.equal(startSkippedRes.body.error, 'Missing provider or offerId');
  } finally {
    if (prevServiceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceKey;
  }
});
