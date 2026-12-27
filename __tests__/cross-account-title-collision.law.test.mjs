/**
 * LAW: an approved Micro Task stays unpublished when its normalized title
 * collides with a withheld or rejected campaign on another account, unless
 * the approval is marked as a proven-different campaign with recorded evidence.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './helpers/admin-second-factor-harness.mjs';
import { normalizeCampaignName } from '../src/lib/offerwall/campaignIdentity.mjs';
import { matchRegistry, registryTitleMatches } from '../src/lib/offerwall/rejectionRegistry.mjs';
import { screenCampaign, publishableTask, approvedListCollisions } from '../src/lib/offerwall/campaignScreen.mjs';
import {
  FUSION_BLOCKS_WITHHELD_REASON,
  GOODS_PUZZLE_WITHHELD_REASON,
  PROVEN_DIFFERENT_CAMPAIGNS,
  SKINCARE_WITHHELD_REASON,
  WOODOKU_WITHHELD_REASON,
  provenDifferentCampaign,
  reviewedTask,
  withheldListingReason,
} from '../src/lib/offerwall/reviewedTasks.mjs';
import { buildOfferFeed, clearOfferFeedCache } from '../src/lib/offerwall/feed/aggregate.mjs';
import { taskStanding } from '../src/lib/offerwall/taskStanding.mjs';
import { DIAMONDS_PER_USD, DEFAULT_SCREENOUT_CONSOLATION_CAP, readDailyCap } from '../src/lib/offerwall/money.mjs';
import { HOLD_DAYS, HOLD_THRESHOLD_DIAMONDS } from '../src/lib/offerwall/holdPolicy.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const CATALOG = JSON.parse(readFileSync(join(ROOT, '__tests__/fixtures/cross-account-title-collision-catalog.json'), 'utf8'));
const byId = new Map(CATALOG.map((row) => [row.id, row]));

const WITHHELD = [
  ['admantum:101483', WOODOKU_WITHHELD_REASON, 'ogads:79609'],
  ['admantum:99940', GOODS_PUZZLE_WITHHELD_REASON, 'ogads:77461'],
  ['admantum:100129', FUSION_BLOCKS_WITHHELD_REASON, 'admantum:97265'],
  ['admantum:100615', SKINCARE_WITHHELD_REASON, 'ogads:78380'],
];

const KEPT = [
  'admantum:19670967',
  'admantum:19670968',
  'offerwallgg:1706',
  'offerwallgg:471386',
];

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

const playerFeed = async (catalogRows, extra = {}) => {
  clearOfferFeedCache();
  return buildOfferFeed({
    reviewedOnly: true,
    userId: USER,
    env: {},
    req: { headers: { 'x-vercel-ip-country': 'US', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' } },
    catalogRows,
    ...extra,
  });
};

test('suffix normalization makes woodoku blast iphone match woodoku blast', () => {
  assert.equal(normalizeCampaignName('woodoku blast iphone'), 'woodoku blast');
  assert.equal(normalizeCampaignName('Woodoku Blast - iPhone - CPI - US'), 'woodoku blast');
  assert.equal(normalizeCampaignName('Woodoku Blast'), 'woodoku blast');
  assert.equal(normalizeCampaignName('Goods Puzzle: Sort Challenge™ - iPhone - CPE - US'), 'goods puzzle sort challenge');
  assert.equal(normalizeCampaignName('Fusion Blocks - Android - CPE - US'), 'fusion blocks');
  assert.equal(normalizeCampaignName('Skincare Time - Android - CPE - US'), 'skincare time');
  assert.equal(normalizeCampaignName('Ipsos iSay - iPhone/iPad - CPI - US'), 'ipsos isay');
  assert.equal(normalizeCampaignName('Ipsos iSay - SOI - US'), 'ipsos isay');
  assert.equal(normalizeCampaignName('Find Hidden Objects - Spot It!'), 'find hidden objects spot it');
});

test('the registry compares real normalized titles, not listing IDs', () => {
  const woodoku = byId.get('admantum:101483');
  const hits = registryTitleMatches(woodoku);
  assert.ok(hits.some((hit) => hit.id === 'ogads:79609'));
  assert.equal(hits.some((hit) => hit.id === woodoku.id), false);
  assert.equal(hits.every((hit) => hit.title && !String(hit.title).includes('admantum:')), true);
  const collisions = approvedListCollisions([woodoku, { id: woodoku.id }]);
  assert.ok(collisions.some((hit) => hit.id === woodoku.id && hit.match.id === 'ogads:79609'));
  assert.equal(collisions.some((hit) => hit.title === woodoku.id), false);
  assert.equal(matchRegistry(woodoku)?.entry?.id === 'ogads:79609' || hits.some((hit) => hit.standing === 'withheld'), true);
});

test('each colliding approved record is withheld, refused by reviewedTask, and kept off the feed', async () => {
  for (const [id, reason] of WITHHELD) {
    const row = byId.get(id);
    const live = { ...row, status: 'live', hidden_reason: null };
    assert.equal(reviewedTask(live), false, id);
    assert.equal(withheldListingReason(id), reason);
    assert.equal(publishableTask(live), false, id);
    assert.equal(screenCampaign(live).publish, false, id);
  }
  const feed = await playerFeed(CATALOG.map((row) => (
    WITHHELD.some(([id]) => id === row.id) ? { ...row, status: 'live', hidden_reason: null } : row
  )));
  for (const [id] of WITHHELD) {
    assert.equal(feed.offers.some((offer) => offer.id === id), false, id);
  }
});

test('launch and start treat each withheld collision as ended', async () => {
  for (const [id] of WITHHELD) {
    const row = { ...byId.get(id), status: 'live', hidden_reason: null };
    const [provider, offerId] = id.split(':');
    assert.equal(await taskStanding(memoryStandingDb(row), {
      provider, offerId, review: 'start',
    }, { env: {}, fetchImpl: async () => ({ ok: false }) }), 'ended', id);
    assert.equal(await taskStanding(memoryStandingDb(row), {
      provider, offerId, review: () => true,
    }, { env: {}, fetchImpl: async () => ({ ok: false }) }), 'ended', id);
  }
});

test('a renewed Skincare Time listing stays unpublished', () => {
  const renewed = { ...byId.get('admantum:100615'), status: 'live', hidden_reason: null };
  assert.equal(reviewedTask(renewed), false);
  assert.equal(publishableTask(renewed), false);
  assert.match(withheldListingReason(renewed.id), /ogads:78380/);
});

test('the four proven-different approvals stay published with recorded evidence', async () => {
  for (const id of KEPT) {
    const row = byId.get(id);
    const proven = provenDifferentCampaign(id);
    assert.ok(proven?.evidence, id);
    assert.ok(proven.against.length > 0, id);
    assert.equal(PROVEN_DIFFERENT_CAMPAIGNS.get(id).evidence, proven.evidence);
    assert.equal(reviewedTask(row), true, id);
    assert.equal(publishableTask(row), true, id);
    const hits = registryTitleMatches(row);
    assert.ok(hits.length > 0, `${id} still collides by title`);
    for (const hit of hits) assert.ok(proven.against.includes(hit.id), `${id} vs ${hit.id}`);
  }
  const iphone = await playerFeed(CATALOG);
  const android = await playerFeed(CATALOG, {
    req: { headers: { 'x-vercel-ip-country': 'US', 'user-agent': 'Mozilla/5.0 (Linux; Android 14)' } },
  });
  for (const id of KEPT) {
    const devices = (byId.get(id)?.devices || []).map((device) => String(device).toLowerCase());
    const feed = devices.includes('android') && !devices.includes('ios') ? android : iphone;
    assert.equal(feed.offers.some((offer) => offer.id === id), true, id);
  }
  const spot = byId.get('offerwallgg:97');
  assert.equal(publishableTask(spot), true);
});

test('a renamed title with a platform suffix cannot return a withheld campaign', () => {
  const renamed = {
    id: 'admantum:909090',
    provider: 'admantum',
    offer_id: '909090',
    title: 'Woodoku Blast iPhone',
    category: 'games',
    status: 'live',
    description: 'New users only: install and complete 20 Journey levels to unlock this content.',
    requirements: 'Install & follow instructions',
    payout_diamonds: 81,
    milestones: null,
    tracking_url: 'https://www.admantum.com/click/redirect?offer=909090',
  };
  assert.equal(normalizeCampaignName(renamed.title), 'woodoku blast');
  assert.ok(registryTitleMatches(renamed).some((hit) => hit.id === 'ogads:79609' || hit.id === 'offerwallgg:269586'));
  assert.equal(publishableTask(renamed), false);
  assert.equal(screenCampaign(renamed).publish, false);
  assert.ok([4, 6].includes(screenCampaign(renamed).step));
});

test('historical claims stay visible after a colliding listing is withheld', async () => {
  const woodoku = byId.get('admantum:101483');
  const kept = byId.get('admantum:19670967');
  const feed = await playerFeed([woodoku, kept], {
    activityRows: [{ ...woodoku, event: 'start', created_at: '2026-12-24T00:00:00Z' }],
  });
  assert.equal(feed.offers.some((offer) => offer.id === woodoku.id), false);
  assert.equal(feed.inProgress[0].id, woodoku.id);
  assert.equal(feed.inProgress[0].startUrl, undefined);
  assert.equal(feed.inProgress[0].canClaimMissing, true);
  assert.equal(DIAMONDS_PER_USD, 100);
  assert.equal(readDailyCap({}), null);
  assert.equal(DEFAULT_SCREENOUT_CONSOLATION_CAP, 500);
  assert.equal(HOLD_THRESHOLD_DIAMONDS, 5000);
  assert.equal(HOLD_DAYS, 7);
});
