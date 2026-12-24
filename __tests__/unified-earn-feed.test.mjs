import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  FEED_PATH,
  SURVEY_DISCLOSURE,
  readFeedPayload,
  sortOffers,
  visibleOffers,
  quickWinOffers,
  pinFeaturedSurvey,
  keepFeedOffer,
  isOfferwallGgHostedWallUrl,
  hideCompletedOffers,
  filterOffers,
  successRateOf,
} from '../src/lib/offerwall/unifiedEarnFeed.mjs';
import {
  FEATURED_SURVEY_SLUG,
  KINGS_CLUB_ART_SLUG,
  QUICK_TASK_ART_SLUG,
  QUICK_SURVEY_ART,
  MOBILE_GAME_INSTALL_ART_SLUG,
  EMAIL_VERIFY_ART_SLUG,
  MICRO_TASK_ART,
  artCategoryForOffer,
  microTaskArtSlug,
  microTaskArtSrc,
} from '../src/lib/offerwall/microTaskArt.mjs';

const ROOT = process.cwd();
const COMPONENT = readFileSync(join(ROOT, 'src/components/diamond-store/UnifiedEarnFeed.jsx'), 'utf8');
const STYLES = readFileSync(join(ROOT, 'src/components/diamond-store/UnifiedEarnFeed.module.css'), 'utf8');
const CARD = readFileSync(join(ROOT, 'src/components/diamond-store/TournamentStyleOfferCard.jsx'), 'utf8');
const CARD_STYLES = readFileSync(join(ROOT, 'src/components/diamond-store/TournamentStyleOfferCard.module.css'), 'utf8');
const STORE = readFileSync(join(ROOT, 'pages/hub/diamond-store.js'), 'utf8');
const PANEL = readFileSync(join(ROOT, 'src/components/diamond-store/OfferwallEarnPanel.jsx'), 'utf8');

const SAMPLE = [
  {
    id: 'survey-1',
    title: 'Long Survey',
    category: 'surveys',
    payoutDiamonds: 400,
    estimatedMinutes: 8,
    clickUrl: 'https://example.test/survey',
    provider: 'bitlabs',
    providerName: 'BitLabs',
  },
  {
    id: 'video-1',
    title: 'Watch A Clip',
    category: 'videos',
    payoutDiamonds: 20,
    estimatedMinutes: 2,
    clickUrl: 'https://example.test/video',
    provider: 'ogads',
    providerName: 'OGAds',
  },
  {
    id: 'game-1',
    title: 'Reach Level 5',
    category: 'games',
    payoutDiamonds: 300,
    estimatedMinutes: 20,
    clickUrl: 'https://example.test/game',
    provider: 'admantum',
  },
  {
    id: 'install-1',
    title: 'Install The App',
    category: 'app-installs',
    payoutDiamonds: 80,
    estimatedMinutes: 3,
    clickUrl: 'https://play.google.com/store/apps/details?id=com.example',
    provider: 'ogads',
  },
  {
    id: 'signup-1',
    title: 'Create An Account',
    category: 'signups',
    payoutDiamonds: 50,
    estimatedMinutes: 4,
    clickUrl: 'https://example.test/signup',
    provider: 'rewardtym',
  },
];

test('the feed client reads only /api/offerwall/feed', () => {
  assert.equal(FEED_PATH, '/api/offerwall/feed');
  assert.match(COMPONENT, /FEED_PATH/);
  assert.doesNotMatch(COMPONENT, /\/api\/offerwalls\/feed/);
  assert.doesNotMatch(COMPONENT, /\/api\/offerwall\/walls/);
  assert.match(COMPONENT, /feed\.failures/);
  assert.match(COMPONENT, /payoutDiamonds/);
});

test('best Diamonds per minute ranks the fastest paying offer first', () => {
  const ranked = sortOffers(SAMPLE, 'rate');
  assert.equal(ranked[0].id, 'survey-1');
});

test('highest reward, fastest, and newest sorts ignore the default category lift', () => {
  assert.equal(sortOffers(SAMPLE, 'reward')[0].id, 'survey-1');
  assert.equal(sortOffers(SAMPLE, 'fastest')[0].id, 'video-1');
  const newest = sortOffers([
    { ...SAMPLE[0], createdAt: '2026-12-01T00:00:00Z' },
    { ...SAMPLE[1], createdAt: '2026-12-22T00:00:00Z' },
  ], 'newest');
  assert.equal(newest[0].id, 'video-1');
});

test('quick wins keep only offers under 5 minutes', () => {
  const feed = readFeedPayload({ offers: SAMPLE, dailyCap: 5000, earnedToday: 120 });
  const wins = quickWinOffers(feed, { sort: 'rate' });
  assert.deepEqual(wins.map((offer) => offer.id).sort(), ['install-1', 'signup-1', 'video-1']);
  assert.equal(feed.earnedToday, 120);
  assert.equal(feed.dailyCap, 5000);
});

test('the aggregator payload shape is enough to render the feed', () => {
  const feed = readFeedPayload({
    userId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    dailyCap: 5000,
    categories: [
      { id: 'surveys', label: 'Surveys', count: 1 },
      { id: 'games', label: 'Games', count: 1 },
    ],
    offers: [
      {
        id: 'ogads:123',
        provider: 'ogads',
        title: 'Offer Title',
        description: 'Install And Open',
        image: 'https://cdn.example.test/icon.png',
        category: 'games',
        payoutDiamonds: 120,
        estimatedMinutes: 20,
        devices: ['ios'],
        repeatable: false,
        clickUrl: 'https://example.test/click',
        kind: 'offer',
      },
      {
        id: 'bitlabs:wall',
        provider: 'bitlabs',
        title: 'Survey Wall',
        description: '',
        image: '',
        category: 'surveys',
        payoutDiamonds: 40,
        estimatedMinutes: 8,
        devices: [],
        repeatable: true,
        clickUrl: 'https://example.test/survey',
        kind: 'wall',
      },
    ],
    failures: [{ provider: 'admantum', error: 'upstream_down' }],
    providers: [{ id: 'ogads', name: 'OGAds', ok: true, count: 1 }],
    featured: null,
    cached: false,
    generatedAt: '2026-12-23T01:40:00.000Z',
  });
  assert.equal(feed.dailyCap, 5000);
  assert.equal(feed.earnedToday, null);
  assert.equal(feed.offers[0].payoutDiamonds, 120);
  assert.equal(feed.offers[0].clickUrl, 'https://example.test/click');
  assert.equal(feed.offers[0].providerName, 'OGAds');
  assert.equal(feed.offers[1].kind, 'wall');
  assert.equal(feed.categories.find((item) => item.id === 'games').count, 1);
  assert.equal(feed.failures[0].provider, 'admantum');
  assert.equal(feed.cached, false);
  assert.equal(visibleOffers(feed, { category: 'games' }).length, 1);
  assert.equal(quickWinOffers(feed).length, 0);
});

test('survey cards disclose the 50 percent screen-out credit', () => {
  assert.match(COMPONENT, /SURVEY_DISCLOSURE/);
  assert.equal(
    SURVEY_DISCLOSURE,
    'You may not qualify. When the partner reports a screen-out, you get 50% of the listed Diamonds, up to 500 a day.',
  );
});

test('the in-app navigation guard stays on the unified feed', () => {
  assert.match(COMPONENT, /sandbox="allow-scripts allow-forms allow-same-origin"/);
  assert.doesNotMatch(COMPONENT, /sandbox="[^"]*allow-top-navigation/);
  assert.doesNotMatch(COMPONENT, /sandbox="[^"]*allow-popups/);
  assert.match(COMPONENT, /offerwallOutboundPath/);
  assert.match(COMPONENT, /\/api\/offerwall\/out\?u=/);
});

test('the Earn Diamonds tab mounts UnifiedEarnFeed without rewriting the old panel', () => {
  assert.match(STORE, /import UnifiedEarnFeed from '..\/..\/src\/components\/diamond-store\/UnifiedEarnFeed'/);
  assert.match(STORE, /<UnifiedEarnFeed \/>/);
  assert.doesNotMatch(STORE, /<OfferwallEarnPanel \/>/);
  assert.match(PANEL, /export default function OfferwallEarnPanel/);
});

test('the featured Smarter.poker Player Survey stays at the top of the feed', () => {
  const featured = {
    id: 'smarter:player-survey',
    provider: 'smarter',
    title: 'Smarter.poker Player Survey',
    category: 'surveys',
    payoutDiamonds: 50,
    estimatedMinutes: 4,
    clickUrl: 'https://smarter.poker/hub/player-survey',
    kind: 'offer',
  };
  const ranked = visibleOffers(readFeedPayload({
    offers: [...SAMPLE, featured],
    featured,
    dailyCap: 5000,
  }), { sort: 'rate' });
  assert.equal(ranked[0].id, 'smarter:player-survey');
  assert.equal(readFeedPayload({ offers: SAMPLE, featured, dailyCap: 5000 }).featured.id, 'smarter:player-survey');
  assert.equal(pinFeaturedSurvey(sortOffers(SAMPLE, 'reward'))[0].id, 'survey-1');
});

test('AdMantum hosted walls and payment offers stay out of the feed', () => {
  assert.equal(keepFeedOffer({
    id: 'admantum:wall',
    provider: 'admantum',
    title: 'AdMantum Wall',
    category: 'other',
    payoutDiamonds: 10,
    clickUrl: 'https://www.admantum.com/offers?appid=1',
    kind: 'wall',
  }), false);
  assert.equal(keepFeedOffer({
    id: 'ogads:buy',
    provider: 'ogads',
    title: 'Buy Now And Deposit',
    description: 'Requires payment',
    category: 'shopping',
    payoutDiamonds: 200,
    clickUrl: 'https://example.test/buy',
    kind: 'offer',
  }), false);
  const feed = readFeedPayload({
    offers: [
      {
        id: 'admantum:wall',
        provider: 'admantum',
        title: 'AdMantum Wall',
        category: 'other',
        payoutDiamonds: 10,
        clickUrl: 'https://www.admantum.com/offers?appid=1',
        kind: 'wall',
      },
      SAMPLE[1],
    ],
  });
  assert.deepEqual(feed.offers.map((offer) => offer.id), ['video-1']);
});

test('Offerwall.GG renders as native feed offers and never as the hosted wall', () => {
  assert.equal(isOfferwallGgHostedWallUrl('https://offerwall.gg/wall/public-key?userId=abc'), true);
  assert.equal(isOfferwallGgHostedWallUrl('https://offerwall.gg/wall/public-key/click/99?userId=abc'), false);
  assert.equal(keepFeedOffer({
    id: 'offerwallgg:wall',
    provider: 'offerwallgg',
    title: 'Offerwall.GG Wall',
    category: 'other',
    payoutDiamonds: 10,
    clickUrl: 'https://offerwall.gg/wall/public-key?userId=abc',
    kind: 'wall',
  }), false);
  assert.equal(keepFeedOffer({
    id: 'offerwallgg:99',
    provider: 'offerwallgg',
    title: 'Reach Level 10',
    category: 'games',
    payoutDiamonds: 80,
    clickUrl: 'https://offerwall.gg/wall/public-key/click/99?userId=abc',
    kind: 'offer',
  }), true);
  assert.equal(keepFeedOffer({
    id: 'ogads:casino',
    provider: 'ogads',
    title: 'Casino Deposit Bonus',
    category: 'games',
    payoutDiamonds: 200,
    clickUrl: 'https://example.test/casino',
    kind: 'offer',
  }), false);
  assert.equal(keepFeedOffer({
    id: 'offerwallgg:zerdice',
    provider: 'offerwallgg',
    title: 'Zerdice',
    description: 'Advertisement. Place your bets. Play now',
    category: 'games',
    payoutDiamonds: 40,
    clickUrl: 'https://offerwall.gg/wall/public-key/click/77?userId=abc',
    kind: 'offer',
  }), false);
  assert.match(COMPONENT, /isOfferwallGgHostedWallUrl/);
  assert.doesNotMatch(COMPONENT, /Offer Wall/);
  assert.doesNotMatch(STORE, /OfferwallEarnPanel/);
});

test('feed copy uses Diamonds and avoids emoji and forbidden text colors', () => {
  assert.match(COMPONENT, /Diamonds/);
  assert.doesNotMatch(COMPONENT, /\p{Extended_Pictographic}/u);
  assert.doesNotMatch(STYLES, /\p{Extended_Pictographic}/u);
  assert.doesNotMatch(CARD, /\p{Extended_Pictographic}/u);
  assert.doesNotMatch(CARD_STYLES, /\p{Extended_Pictographic}/u);
  for (const source of [COMPONENT, STYLES, CARD, CARD_STYLES]) {
    assert.doesNotMatch(source, /#(?:ffd700|fbbf24|f59e0b|eab308|a855f7|c084fc|d946ef|ec4899|f472b6)/i);
    assert.doesNotMatch(source, /\b(?:gold|amber|purple|violet|lavender|magenta|pink)\b/i);
  }
});

test('tournament-style cards use hero art, Diamonds, and persisted discovery controls', () => {
  assert.match(COMPONENT, /TournamentStyleOfferCard/);
  assert.match(COMPONENT, /FEED_PREFS_KEY/);
  assert.match(COMPONENT, /autoComplete="off"/);
  assert.match(COMPONENT, /spellCheck=\{false\}/);
  assert.match(COMPONENT, /handleSearchInputEscape/);
  assert.match(COMPONENT, /Compact/);
  assert.match(COMPONENT, /SORT_OPTIONS/);
  assert.match(CARD, /microTaskArtSrc/);
  assert.match(CARD, /Diamonds/);
  assert.match(CARD_STYLES, /font-style:\s*italic|italic 900/);
  assert.match(CARD_STYLES, /object-position:\s*left/);
});

test('hero art maps by category with a stable hash pick', () => {
  assert.equal(microTaskArtSlug({
    id: 'smarter:player-survey',
    provider: 'smarter',
    title: 'Smarter.poker Player Survey',
    category: 'surveys',
  }), FEATURED_SURVEY_SLUG);
  assert.equal(artCategoryForOffer({ title: 'Verify Your Phone', category: 'other' }), 'phone-verify');
  assert.equal(artCategoryForOffer({ title: 'Refer A Friend', category: 'other' }), 'refer');
  const first = microTaskArtSlug({ id: 'ogads:video-9', category: 'videos', title: 'Watch' });
  const second = microTaskArtSlug({ id: 'ogads:video-9', category: 'videos', title: 'Watch' });
  assert.equal(first, second);
  assert.match(microTaskArtSrc({ id: 'ogads:video-9', category: 'videos' }), /^\/images\/micro-tasks\/.+\.webp$/);
});

test('batch 2 and batch 3 art stay in the category pools and preference rules', () => {
  for (const slug of [
    'survey-holo-clipboard-checkmarks',
    'survey-tablet-charts-diamonds',
    'survey-quick-stopwatch-chips',
    'survey-opinion-chest-speech-bubbles',
    'signup-id-badge-avatar',
    'email-verify-envelope-burst',
    'app-install-phone-download-arrow',
    'app-install-phone-arcade-coins',
    'quiz-question-mark-chips-cards',
    'daily-flame-crystal-calendar',
    'kings-club-crown-cushion-chip-wall',
    'quick-task-lightning-chip-burst',
  ]) {
    assert.equal(existsSync(join(ROOT, 'public/images/micro-tasks', `${slug}.webp`)), true, slug);
    assert.equal(existsSync(join(ROOT, 'public/images/micro-tasks', `${slug}@600.webp`)), true, `${slug}@600`);
  }
  assert.ok(MICRO_TASK_ART.survey.includes('survey-holo-clipboard-checkmarks'));
  assert.ok(MICRO_TASK_ART.signup.includes('signup-id-badge-avatar'));
  assert.ok(MICRO_TASK_ART.quiz.includes('quiz-question-mark-chips-cards'));
  assert.ok(MICRO_TASK_ART.daily.includes('daily-flame-crystal-calendar'));
  assert.equal(artCategoryForOffer({ title: 'Verify Your Email', category: 'other' }), 'email-verify');
  assert.equal(microTaskArtSlug({ title: 'Confirm Your Email', category: 'other' }), EMAIL_VERIFY_ART_SLUG);
  const quickSurveySlug = microTaskArtSlug({
    id: 'survey-quick',
    category: 'surveys',
    title: 'Short Survey',
    estimatedMinutes: 3,
  });
  assert.ok(QUICK_SURVEY_ART.includes(quickSurveySlug));
  assert.equal(quickSurveySlug, microTaskArtSlug({
    id: 'survey-quick',
    category: 'surveys',
    title: 'Short Survey',
    estimatedMinutes: 3,
  }));
  assert.equal(microTaskArtSlug({
    id: 'install-game',
    category: 'app-installs',
    title: 'Install The Arcade Game',
    devices: ['ios'],
  }), MOBILE_GAME_INSTALL_ART_SLUG);
  assert.equal(microTaskArtSlug({
    id: 'kings-1',
    title: 'Join A Club',
    category: 'other',
  }), KINGS_CLUB_ART_SLUG);
  assert.equal(microTaskArtSlug({
    id: 'promo-1',
    title: 'Kings Club Promo',
    category: 'other',
  }), KINGS_CLUB_ART_SLUG);
  assert.equal(microTaskArtSlug({
    id: 'flash-1',
    title: 'Tap Once',
    category: 'other',
    estimatedMinutes: 0.5,
  }), QUICK_TASK_ART_SLUG);
  assert.equal(microTaskArtSlug({
    id: 'flash-2',
    title: 'Finish In 30 Seconds',
    category: 'videos',
  }), QUICK_TASK_ART_SLUG);
  assert.equal(artCategoryForOffer({
    id: 'unknown-1',
    title: 'Mystery Offer',
    category: 'unmapped-lane',
  }), 'generic');
  const genericSlug = microTaskArtSlug({
    id: 'unknown-1',
    title: 'Mystery Offer',
    category: 'unmapped-lane',
  });
  assert.ok(MICRO_TASK_ART.generic.includes(genericSlug));
});

test('batch 4 survey art spreads across the larger hash pool', () => {
  const batch4 = [
    'survey-holo-clipboard-v2',
    'survey-holo-clipboard-v4',
    'survey-holo-clipboard-v6',
    'survey-holo-clipboard-v8',
    'survey-holo-clipboard-v10',
    'survey-tablet-charts-v2',
    'survey-tablet-charts-v4',
    'survey-tablet-charts-v6',
    'survey-tablet-charts-v8',
    'survey-tablet-charts-v10',
    'survey-tablet-charts-v12',
    'survey-quick-stopwatch-v2',
    'survey-quick-stopwatch-v4',
    'survey-quick-stopwatch-v6',
    'survey-quick-stopwatch-v8',
    'survey-quick-stopwatch-v10',
    'survey-quick-stopwatch-v12',
    'app-install-phone-download-v2',
    'app-install-phone-download-v4',
  ];
  for (const slug of batch4) {
    assert.equal(existsSync(join(ROOT, 'public/images/micro-tasks', `${slug}.webp`)), true, slug);
    assert.equal(existsSync(join(ROOT, 'public/images/micro-tasks', `${slug}@600.webp`)), true, `${slug}@600`);
  }
  assert.equal(MICRO_TASK_ART.survey.length >= 19, true);
  for (const slug of batch4.filter((name) => name.startsWith('survey-'))) {
    assert.ok(MICRO_TASK_ART.survey.includes(slug), slug);
  }
  assert.ok(MICRO_TASK_ART['app-install'].includes('app-install-phone-download-v2'));
  assert.ok(MICRO_TASK_ART['app-install'].includes('app-install-phone-download-v4'));
  const seen = new Set();
  let neighborRepeats = 0;
  let previous = '';
  for (let i = 0; i < 40; i += 1) {
    const slug = microTaskArtSlug({
      id: `survey-spread-${i}`,
      category: 'surveys',
      title: `Long Survey ${i}`,
      estimatedMinutes: 12,
    });
    seen.add(slug);
    if (previous && previous === slug) neighborRepeats += 1;
    previous = slug;
  }
  assert.equal(seen.size >= 12, true);
  assert.equal(neighborRepeats <= 4, true);
});

test('completed one-time offers stay hidden and discovery filters apply', () => {
  const kept = hideCompletedOffers(SAMPLE, [{ id: 'video-1' }]);
  assert.deepEqual(kept.map((offer) => offer.id), ['survey-1', 'game-1', 'install-1', 'signup-1']);
  const filtered = filterOffers(SAMPLE, { category: 'games', query: 'level' });
  assert.deepEqual(filtered.map((offer) => offer.id), ['game-1']);
  assert.equal(successRateOf({ successRate: 0.42 }), 42);
  const ranked = sortOffers([
    { ...SAMPLE[0], successRate: 10 },
    { ...SAMPLE[1], successRate: 90 },
  ], 'success');
  assert.equal(ranked[0].id, 'video-1');
});

test('keepFeedOffer drops ROE-8 auto quote, refi, cash advance, bank link, and $1 paid trial offers', () => {
  for (const blocked of [
    { id: 'ow:1', title: 'Liberty Mutual', description: 'Get an auto quote.', category: 'signups', payoutDiamonds: 500, clickUrl: 'https://example.test/1' },
    { id: 'ow:2', title: 'RefiMeNow', description: 'Check rates in 2 minutes.', category: 'signups', payoutDiamonds: 4950, clickUrl: 'https://example.test/2' },
    { id: 'ow:3', title: 'Credit Genie', description: 'Link your bank account.', category: 'signups', payoutDiamonds: 800, clickUrl: 'https://example.test/3' },
    { id: 'ow:4', title: 'Klover - Instant Cash Advance', description: 'Instant cash advance.', category: 'app-installs', payoutDiamonds: 900, clickUrl: 'https://example.test/4' },
    { id: 'ow:5', title: 'Experian', description: 'Sign up & check credit report for $1', category: 'signups', payoutDiamonds: 1200, clickUrl: 'https://example.test/5' },
    { id: 'ow:6', title: 'Thrillz - Real Money Games', description: 'Win real cash prizes.', category: 'games', payoutDiamonds: 39440, clickUrl: 'https://example.test/6' },
  ]) {
    assert.equal(keepFeedOffer(blocked), false, blocked.title);
  }
  assert.equal(keepFeedOffer({
    id: 'ow:ok',
    title: 'JustPlay',
    description: 'Play casual games to earn points.',
    category: 'app-installs',
    payoutDiamonds: 6640,
    clickUrl: 'https://example.test/ok',
  }), true);
});
