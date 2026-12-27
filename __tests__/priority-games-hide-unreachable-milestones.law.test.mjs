/**
 * LAW: a free Micro Task is published only with milestones a player can
 * realistically finish without spending. High steps stay stored for settlement
 * and claims, and stay off every player feed path.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './helpers/admin-second-factor-harness.mjs';
import {
  HIDDEN_MILESTONE_REASON,
  hiddenMilestonesOf,
  publishedReviewedOffer,
  reviewedTask,
  termsDigest,
  withheldListingReason,
} from '../src/lib/offerwall/reviewedTasks.mjs';
import { buildOfferFeed, clearOfferFeedCache, normalizeCatalogOfferRows } from '../src/lib/offerwall/feed/aggregate.mjs';
import { taskStanding } from '../src/lib/offerwall/taskStanding.mjs';
import { offerTerms } from '../src/lib/offerwall/engine/sync.mjs';
import { createMemoryLedger } from '../src/lib/offerwall/settle.mjs';
import { DIAMONDS_PER_USD, DEFAULT_SCREENOUT_CONSOLATION_CAP, readDailyCap } from '../src/lib/offerwall/money.mjs';
import { HOLD_DAYS, HOLD_THRESHOLD_DIAMONDS } from '../src/lib/offerwall/holdPolicy.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const CATALOG = JSON.parse(readFileSync(join(ROOT, '__tests__/fixtures/priority-micro-task-catalog.json'), 'utf8'));
const byId = new Map(CATALOG.map((row) => [row.id, row]));

const KEEP = {
  'offerwallgg:122': ['Collect 50 Coins.', 'Collect 500 Coins.', 'Collect 2,500 Coins.'],
  'offerwallgg:206': ['Collect 55 Coins.', 'Collect 250 Coins.', 'Collect 2,500 Coins.'],
  'offerwallgg:1431': ['Collect 55 Coins.', 'Collect 250 Coins.', 'Collect 2,500 Coins.'],
  'offerwallgg:513': ['Collect 150 Stars.'],
  'offerwallgg:195': ['Collect 40 Gems.', 'Collect 550 Gems.'],
  'offerwallgg:349': ['Collect 150 Gems.'],
  'offerwallgg:66': ['Collect 150 Gems.'],
  'offerwallgg:318': ['Install and open.', 'Complete Level 14.', 'Complete Level 20.', 'Complete Level 39.', 'Complete Level 80.', 'Complete Level 300.', 'Complete Level 500.', 'Complete Level 1,000.', 'Complete Level 1,600.', 'Complete Level 3,389.'],
  'offerwallgg:740': ['Install and open.', 'Complete Level 14.', 'Complete Level 20.', 'Complete Level 39.', 'Complete Level 80.', 'Complete Level 300.', 'Complete Level 500.', 'Complete Level 1,000.', 'Complete Level 1,600.', 'Complete Level 3,389.'],
  'offerwallgg:11165': ['Install and open.', 'Complete Level 3.', 'Complete Level 5.', 'Complete Level 11.', 'Complete Level 27.', 'Complete Level 50.', 'Complete Level 70.', 'Complete Level 180.', 'Complete Level 240.', 'Complete Level 400.', 'Complete Level 540.'],
  'offerwallgg:579': ['Collect 150 Gems.', 'Collect 450 Gems.', 'Collect 1,650 Gems.'],
  'offerwallgg:658': ['Complete Journey Level 5.', 'Complete Journey Level 10.', 'Complete Journey Level 40.'],
  'offerwallgg:336': ['Collect 225 Coins.', 'Collect 3,750 Coins.'],
  'offerwallgg:471386': ['Complete Level 2.', 'Complete Level 3.', 'Complete Level 5.', 'Complete Level 10.', 'Complete Level 15.', 'Complete Level 25.', 'Complete Level 50.'],
};

const HIDE = {
  'offerwallgg:122': ['Collect 10,000 Coins.', 'Collect 20,000 Coins.', 'Collect 40,000 Coins.', 'Collect 75,000 Coins.'],
  'offerwallgg:206': ['Collect 7,800 Coins.', 'Collect 33,000 Coins.', 'Collect 90,000 Coins.', 'Collect 250,000 Coins.'],
  'offerwallgg:1431': ['Collect 7,800 Coins.', 'Collect 33,000 Coins.', 'Collect 90,000 Coins.', 'Collect 250,000 Coins.'],
  'offerwallgg:513': ['Collect 900 Stars.', 'Collect 5,000 Stars.', 'Collect 12,000 Stars.', 'Collect 36,000 Stars.', 'Collect 72,000 Stars.', 'Collect 100,000 Stars.'],
  'offerwallgg:195': ['Collect 2,500 Gems.', 'Collect 6,600 Gems.', 'Collect 27,000 Gems.', 'Collect 70,000 Gems.'],
  'offerwallgg:349': ['Collect 1,000 Gems.', 'Collect 4,000 Gems.', 'Collect 10,000 Gems.', 'Collect 40,000 Gems.', 'Collect 100,000 Gems.'],
  'offerwallgg:66': ['Collect 1,000 Gems.', 'Collect 4,000 Gems.', 'Collect 10,000 Gems.', 'Collect 40,000 Gems.', 'Collect 100,000 Gems.'],
  'offerwallgg:318': ['Complete Level 5,309.', 'Complete Level 9,000.', 'Complete Level 12,000.', 'Complete Level 20,000.'],
  'offerwallgg:740': ['Complete Level 5,309.', 'Complete Level 9,000.', 'Complete Level 12,000.', 'Complete Level 20,000.'],
  'offerwallgg:11165': ['Complete Level 735.', 'Complete Level 872.', 'Complete Level 1,000.', 'Complete Level 2,000.', 'Complete Level 2,500.', 'Complete Level 3,000.', 'Complete Level 4,000.', 'Complete Level 5,000.', 'Complete Level 7,000.', 'Complete Level 10,000.'],
  'offerwallgg:579': ['Collect 5,000 Gems.', 'Collect 12,000 Gems.', 'Collect 35,000 Gems.', 'Collect 100,000 Gems.'],
  'offerwallgg:658': ['Complete Journey Level 100.', 'Complete Journey Level 250.', 'Complete Journey Level 1,000.'],
  'offerwallgg:336': ['Collect 12,500 Coins.', 'Collect 50,000 Coins.', 'Collect 125,000 Coins.'],
  'offerwallgg:471386': ['Complete Level 75.', 'Complete Level 100.', 'Complete Level 150.', 'Complete Level 300.'],
};

const titlesOf = (offer) => (offer?.milestones || []).map((step) => step.title);
const playerFeed = async (catalogRows, extra = {}) => {
  clearOfferFeedCache();
  return buildOfferFeed({
    reviewedOnly: true,
    userId: USER,
    env: {},
    req: { headers: { 'x-vercel-ip-country': 'US', 'user-agent': 'Mozilla/5.0 (Linux; Android 14)' } },
    catalogRows,
    ...extra,
  });
};

function memoryStandingDb(row) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: row, error: null }),
        }),
      }),
    }),
  };
}

test('reviewed approval still hashes the stored partner ladder, including hidden steps', () => {
  for (const row of CATALOG) {
    if (row.id === 'offerwallgg:296429') {
      assert.equal(reviewedTask(row), false);
      assert.match(withheldListingReason(row.id), /uncertain identity/);
      continue;
    }
    assert.equal(reviewedTask(row), true, row.id);
    if (KEEP[row.id]) {
      assert.equal(reviewedTask({ ...row, milestones: publishedReviewedOffer(row).milestones }), false, `${row.id} published copy is not the stored digest`);
    }
  }
  const spot = byId.get('offerwallgg:97');
  assert.deepEqual(titlesOf(publishedReviewedOffer(spot)), titlesOf(spot));
  assert.equal(publishedReviewedOffer(spot).payout_diamonds, spot.payout_diamonds);
  assert.deepEqual(hiddenMilestonesOf(spot), []);
});

test('each restricted game publishes only the reachable milestones and records why the rest are hidden', () => {
  for (const [id, keep] of Object.entries(KEEP)) {
    const row = byId.get(id);
    const published = publishedReviewedOffer(row);
    const hidden = hiddenMilestonesOf(row);
    assert.deepEqual(titlesOf(published).slice().sort(), keep.slice().sort(), id);
    assert.deepEqual(hidden.map((step) => step.title).slice().sort(), HIDE[id].slice().sort(), id);
    for (const step of hidden) assert.equal(step.reason, HIDDEN_MILESTONE_REASON);
    assert.equal(published.payout_diamonds, published.milestones.reduce((sum, step) => sum + step.payoutDiamonds, 0));
    assert.equal(row.milestones.length, published.milestones.length + hidden.length, `${id} hid by withholding, not deletion`);
    assert.equal(termsDigest(row).length, 64);
  }
});

test('hidden milestones stay off the full feed, and Find Hidden Objects is unchanged', async () => {
  const android = await playerFeed(CATALOG);
  const iphone = await playerFeed(CATALOG, {
    req: { headers: { 'x-vercel-ip-country': 'US', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' } },
  });
  const listed = new Map([...android.offers, ...iphone.offers].map((offer) => [offer.id, offer]));
  assert.equal(listed.has('offerwallgg:296429'), false);
  for (const [id, keep] of Object.entries(KEEP)) {
    const devices = (byId.get(id)?.devices || []).map((device) => String(device).toLowerCase());
    const offer = (devices.includes('ios') && !devices.includes('android') ? iphone : android).offers.find((row) => row.id === id);
    assert.ok(offer, id);
    const titles = titlesOf(offer);
    for (const title of keep) assert.ok(titles.includes(title), `${id} keeps ${title}`);
    for (const title of HIDE[id]) assert.equal(titles.includes(title), false, `${id} hides ${title}`);
  }
  const spot = iphone.offers.find((offer) => offer.id === 'offerwallgg:97')
    || android.offers.find((offer) => offer.id === 'offerwallgg:97');
  assert.ok(spot);
  assert.deepEqual(titlesOf(spot), titlesOf(byId.get('offerwallgg:97')));
  assert.equal(spot.payoutDiamonds, byId.get('offerwallgg:97').payout_diamonds);
});

test('a light refresh or daily sync that writes the full partner ladder still cannot republish a hidden milestone', async () => {
  const stored = byId.get('offerwallgg:122');
  const refreshed = {
    ...stored,
    ...offerTerms({
      provider: 'offerwallgg',
      title: stored.title,
      description: stored.description,
      category: stored.category,
      devices: stored.devices,
      geo: stored.geo || ['US'],
      payoutUsd: stored.payout_usd,
      payoutDiamonds: stored.payout_diamonds,
      estimatedMinutes: 20,
      requirements: stored.requirements,
      milestones: stored.milestones,
      trackingUrl: stored.tracking_url,
    }, { id: stored.id, provider: 'offerwallgg', offerId: '122' }, stored, new Date('2026-12-27T02:00:00Z')),
    status: 'live',
    hidden_reason: null,
  };
  assert.equal(refreshed.milestones.length, stored.milestones.length, 'sync keeps the stored partner ladder');
  const feed = await playerFeed([refreshed, byId.get('offerwallgg:97')]);
  const roller = feed.offers.find((offer) => offer.id === stored.id);
  assert.ok(roller);
  for (const title of HIDE[stored.id]) assert.equal(titlesOf(roller).includes(title), false, title);
  for (const title of KEEP[stored.id]) assert.ok(titlesOf(roller).includes(title), title);

  const normalized = normalizeCatalogOfferRows([refreshed], { userId: USER, env: {} });
  assert.equal(normalized.length, 1);
  for (const title of HIDE[stored.id]) assert.equal(titlesOf(normalized[0]).includes(title), false, title);
});

test('launch and start refuse the uncertain OneShot Pool iOS listing and still open a restricted game', async () => {
  const pool = byId.get('offerwallgg:296429');
  const roller = byId.get('offerwallgg:122');
  assert.equal(await taskStanding(memoryStandingDb(pool), {
    provider: 'offerwallgg', offerId: '296429', review: 'start',
  }, { env: {}, fetchImpl: async () => ({ ok: false }) }), 'ended');
  assert.equal(await taskStanding(memoryStandingDb(pool), {
    provider: 'offerwallgg', offerId: '296429', review: () => true,
  }, { env: {}, fetchImpl: async () => ({ ok: false }) }), 'ended');
  assert.equal(await taskStanding(memoryStandingDb(roller), {
    provider: 'offerwallgg', offerId: '122', country: 'US', review: 'start',
  }, { env: {}, fetchImpl: async () => ({ ok: false }) }), 'open');
});

test('a player already mid-offer keeps credit already earned, including a hidden milestone', async () => {
  const roller = byId.get('offerwallgg:122');
  const hidden = roller.milestones.find((step) => step.title === 'Collect 10,000 Coins.');
  const feed = await playerFeed(CATALOG, {
    activityRows: [{
      provider: 'offerwallgg', offer_id: '122', event: 'start', title: roller.title,
      diamonds: roller.payout_diamonds, created_at: '2026-12-20T00:00:00Z',
    }],
    ledgerRows: [{
      provider: 'offerwallgg', offer_id: '122', user_id: USER, kind: 'credit', status: 'credited',
      diamonds: hidden.payoutDiamonds, transaction_id: 'hidden-step',
      created_at: '2026-12-21T00:00:00Z',
      raw_payload: { offer_id: '122', goal_id: hidden.id, goal_title: hidden.title },
    }],
  });
  const started = feed.inProgress.find((item) => item.id === roller.id);
  assert.ok(started, 'the started task stays in history');
  assert.equal(titlesOf(started).includes(hidden.title), true, 'a paid hidden step stays on the started card');
  assert.equal(started.milestones.find((step) => step.title === hidden.title)?.paid, true);
  assert.equal(feed.offers.find((offer) => offer.id === roller.id).milestones.some((step) => step.title === hidden.title), false);
  const ledger = createMemoryLedger();
  const paid = await ledger.settle({
    provider: 'offerwallgg', kind: 'credit', transactionId: 'hidden-step-2',
    userId: USER, diamonds: hidden.payoutDiamonds, offerId: '122',
    knownUsers: new Set([USER]),
  });
  assert.equal(paid.status, 'credited');
  assert.equal(paid.diamonds, hidden.payoutDiamonds);
  assert.equal(DIAMONDS_PER_USD, 100);
  assert.equal(readDailyCap({}), null);
  assert.equal(DEFAULT_SCREENOUT_CONSOLATION_CAP, 500);
  assert.equal(HOLD_THRESHOLD_DIAMONDS, 5000);
  assert.equal(HOLD_DAYS, 7);
});

test('desktop can inspect only open reviewed phone goals, without a launch or a second survey', async () => {
  const desktop = { 'x-vercel-ip-country': 'US', 'user-agent': 'Mozilla/5.0 (Macintosh)' };
  const read = (headers) => playerFeed(CATALOG, { req: { headers }, surveyCompleted: true });
  const feed = await read(desktop);
  const preview = feed.phonePreviews?.find((row) => row.id === 'offerwallgg:122');
  assert.ok(preview);
  assert.equal(preview.deviceMatch, false);
  assert.equal(preview.clickUrl, undefined);
  assert.equal(preview.startUrl, undefined);
  assert.deepEqual(titlesOf(preview), KEEP[preview.id]);
  assert.ok(!feed.phonePreviews.some((row) => row.id === 'offerwallgg:296429'));
  assert.ok(!feed.offers.some((row) => row.id === preview.id));
  assert.equal(feed.featured, null);
  for (const headers of [
    { ...desktop, 'x-smarter-native-app': '1' },
    { ...desktop, 'x-vercel-ip-country': 'FR' },
    { ...desktop, 'x-vercel-ip-country': '' },
    { ...desktop, 'user-agent': 'Android' },
  ]) assert.deepEqual((await read(headers)).phonePreviews, []);
});
