import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  FEED_PATH,
  SURVEY_DISCLOSURE,
  readFeedPayload,
  sortOffers,
  visibleOffers,
  quickWinOffers,
} from '../src/lib/offerwall/unifiedEarnFeed.mjs';

const ROOT = process.cwd();
const COMPONENT = readFileSync(join(ROOT, 'src/components/diamond-store/UnifiedEarnFeed.jsx'), 'utf8');
const STYLES = readFileSync(join(ROOT, 'src/components/diamond-store/UnifiedEarnFeed.module.css'), 'utf8');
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
});

test('default sort puts videos, installs, games, and sign-ups above surveys', () => {
  const ranked = sortOffers(SAMPLE, 'rate');
  const surveyIndex = ranked.findIndex((offer) => offer.category === 'surveys');
  for (const category of ['videos', 'app-installs', 'games', 'signups']) {
    const index = ranked.findIndex((offer) => offer.category === category);
    assert.ok(index > -1, category);
    assert.ok(index < surveyIndex, `${category} should rank above surveys`);
  }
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

test('payload aliases diamonds and keeps pending plus completed history', () => {
  const feed = readFeedPayload({
    offers: [{ id: 'ogads:1', title: 'Clip', category: 'videos', diamonds: 15, estimatedMinutes: 2, pending: true }],
    pending: [{ id: 'ogads:1', title: 'Clip', category: 'videos', diamonds: 15, estimatedMinutes: 2 }],
    completed: [{ offerId: '9', title: 'Done', diamonds: 40, status: 'completed' }],
    categories: [{ id: 'videos', count: 1 }],
  });
  assert.equal(feed.offers[0].payoutDiamonds, 15);
  assert.equal(feed.offers[0].pending, true);
  assert.equal(feed.completed[0].title, 'Done');
  assert.equal(visibleOffers(feed, { category: 'videos' }).length, 1);
});

test('survey cards disclose the 50 percent screen-out credit', () => {
  assert.match(COMPONENT, /SURVEY_DISCLOSURE/);
  assert.equal(
    SURVEY_DISCLOSURE,
    'You may not qualify; if screened out you still get 50% of the listed Diamonds.',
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

test('feed copy uses Diamonds and avoids emoji and forbidden text colors', () => {
  assert.match(COMPONENT, /Diamonds/);
  assert.doesNotMatch(COMPONENT, /\p{Extended_Pictographic}/u);
  assert.doesNotMatch(STYLES, /\p{Extended_Pictographic}/u);
  for (const source of [COMPONENT, STYLES]) {
    assert.doesNotMatch(source, /#(?:ffd700|fbbf24|f59e0b|eab308|a855f7|c084fc|d946ef|ec4899|f472b6)/i);
    assert.doesNotMatch(source, /\b(?:gold|amber|purple|violet|lavender|magenta|pink)\b/i);
  }
});
