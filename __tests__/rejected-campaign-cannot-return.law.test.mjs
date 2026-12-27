/**
 * LAW: a rejected Micro Task campaign cannot return through another provider,
 * publisher account, placement, offer ID, title or image.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { campaignIdentity, destinationKey, officialStoreDestination, lookalikeStoreHost, dedupeOffersByReliability } from '../src/lib/offerwall/campaignIdentity.mjs';
import { registryCounts, registryEntry, matchRegistry, REJECTION_REGISTRY } from '../src/lib/offerwall/rejectionRegistry.mjs';
import { screenCampaign, publishableTask } from '../src/lib/offerwall/campaignScreen.mjs';
import { reviewedTask } from '../src/lib/offerwall/reviewedTasks.mjs';
import { buildOfferFeed, clearOfferFeedCache } from '../src/lib/offerwall/feed/aggregate.mjs';
import { taskStanding } from '../src/lib/offerwall/taskStanding.mjs';
import { allowedStoreUrl } from '../src/lib/offerwall/launchInspect.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const survey = {
  id: 'admantum:19670967', provider: 'admantum', offer_id: '19670967',
  status: 'live', title: 'Ipsos iSay', category: 'surveys',
  description: 'Open the app, complete the registration process and complete 2 surveys successfully.',
  requirements: 'Open the app, complete the registration process and complete 2 surveys successfully.',
  payout_diamonds: 90, milestones: null, tracking_url: 'https://www.admantum.com/example/[USER_ID]',
};

function dbFor(row) {
  return { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row }) }) }) }) };
}

test('the registry keeps rejected and withheld apart, and records the later removals', () => {
  const counts = registryCounts();
  assert.equal(counts.withheld, 273);
  assert.equal(counts.rejected, 99);
  assert.equal(counts['Prize or money claim'], 50);
  assert.equal(counts['Cost or financial condition'], 9);
  assert.equal(counts['Milestone sum differs'], 38);
  assert.equal(counts['Broken destination'], 2);
  assert.equal(counts['Unconfirmed or ambiguous conditions'], 273);
  assert.equal(REJECTION_REGISTRY.length, 372);
  assert.equal(registryEntry('offerwallgg:1783').standing, 'rejected');
  assert.equal(registryEntry('admantum:19670839').reason, 'Broken destination');
  assert.equal(registryEntry('admantum:100124').standing, 'withheld');
  assert.equal(registryEntry('admantum:100124').reason, 'Unconfirmed or ambiguous conditions');
  assert.equal(registryEntry('offerwallgg:185385').standing, 'rejected');
});

test('three-account eBay example: a rejected campaign cannot return through another provider, publisher account, or placement', () => {
  // eBay incident = the standard: miscategorized as game, gift-card bait,
  // survey/PII then required purchasing deals, no payable survey event.
  // Reject equivalents on any network.
  const accountA = {
    id: 'offerwallgg:185385', provider: 'offerwallgg', offer_id: '185385',
    publisherAccount: 'kings-club', placement: 'promotions',
    title: 'eBay $500 Gift Card', category: 'games', status: 'live',
    payout_diamonds: 1126,
    milestones: ['Landing on Level 1.', 'Level 1 deal completion.', 'Level 2 deal completion.', 'Register.']
      .map((title, i) => ({ id: String(i), title, payoutDiamonds: [111, 446, 558, 11][i] })),
  };
  const accountB = {
    id: 'admantum:900001', provider: 'admantum', offer_id: '900001',
    publisherAccount: 'second-publisher', placement: 'wall-b',
    title: 'Shop eBay And Claim A $500 Giftcard', category: 'games', status: 'live',
    payout_diamonds: 800, description: 'Register, answer a survey, then complete deals.',
  };
  const accountC = {
    id: 'offery:900002', provider: 'offery', offer_id: '900002',
    publisherAccount: 'third-publisher', placement: 'native-c',
    title: 'eBay Shopping Game', category: 'games', status: 'live',
    payout_diamonds: 1500,
    milestones: [{ id: 'd1', title: 'Level 1 deal completion.', payoutDiamonds: 1500 }],
  };
  for (const offer of [accountA, accountB, accountC]) {
    const decision = screenCampaign(offer);
    assert.equal(decision.publish, false, offer.id);
    assert.notEqual(decision.state, 'approved', offer.id);
  }
  assert.equal(screenCampaign(accountA).step, 1);
  assert.ok(matchRegistry(accountB)?.entry?.id === 'offerwallgg:185385' || screenCampaign(accountB).step <= 4);
  assert.equal(publishableTask(accountC), false);
});

test('rejected campaign under another provider', () => {
  const offer = {
    id: 'ogads:1', provider: 'ogads', offer_id: '1', title: 'McDonalds $50 Gift Card',
    category: 'games', status: 'live', payout_diamonds: 200,
  };
  assert.equal(screenCampaign(offer).publish, false);
});

test('rejected campaign under another publisher account', () => {
  const offer = {
    id: 'admantum:900010', provider: 'admantum', offer_id: '900010',
    publisherAccount: 'other-account', title: 'Venmo $750 Gift Card',
    category: 'signups', status: 'live', payout_diamonds: 300,
  };
  assert.equal(screenCampaign(offer).publish, false);
});

test('changed campaign ID still matches the rejected listing', () => {
  const offer = {
    id: 'offerwallgg:999185385', provider: 'offerwallgg', offer_id: '999185385',
    originalCampaignId: '185385', title: 'Weekend marketplace bonus',
    category: 'games', status: 'live', payout_diamonds: 100,
  };
  // Original campaign ID is an identity signal when the partner still carries it.
  assert.equal(campaignIdentity(offer).originalCampaignId, '185385');
  assert.equal(matchRegistry(offer)?.entry?.id, 'offerwallgg:185385');
  assert.equal(screenCampaign(offer).publish, false);
});

test('renamed gift-card promo stays rejected', () => {
  assert.equal(screenCampaign({
    id: 'mylead:77', provider: 'mylead', offer_id: '77',
    title: 'Your $100 KFC Giftcard Is Waiting', category: 'games', status: 'live', payout_diamonds: 50,
  }).publish, false);
});

test('new title hiding a purchase funnel is unpublished', () => {
  const offer = {
    id: 'offerwallgg:4242', provider: 'offerwallgg', offer_id: '4242',
    title: 'Casual Puzzle Adventure', category: 'games', status: 'live', payout_diamonds: 400,
    description: 'Install and play.',
    milestones: [
      { id: '1', title: 'Register.', payoutDiamonds: 10 },
      { id: '2', title: 'Level 1 deal completion.', payoutDiamonds: 390 },
    ],
  };
  assert.equal(screenCampaign(offer).publish, false);
  assert.ok([2, 3, 4].includes(screenCampaign(offer).step));
});

test('purchase requirement added to a later milestone is unpublished', () => {
  const offer = {
    ...survey,
    milestones: [
      { id: '1', title: 'Complete 2 surveys successfully.', payoutDiamonds: 40 },
      { id: '2', title: 'Make a purchase of $20.', payoutDiamonds: 50 },
    ],
    payout_diamonds: 90,
  };
  assert.equal(reviewedTask(offer), false);
  assert.equal(screenCampaign(offer).publish, false);
});

test('optional purchase becoming mandatory is unpublished', () => {
  const optional = {
    id: 'offerwallgg:122', provider: 'offerwallgg', offer_id: '122',
    title: 'Risky Roller', category: 'games', status: 'live',
    description: 'Collect 50 Coins. Optional purchases are optional.',
    payout_diamonds: 7, milestones: [{ id: 'coins_50', title: 'Collect 50 Coins.', payoutDiamonds: 7 }],
  };
  assert.equal(screenCampaign(optional).reason === 'financial_condition', false);
  const mandatory = {
    ...optional,
    description: 'Collect 50 Coins. Purchase required.',
    milestones: [{ id: 'buy', title: 'Make a purchase of $5.', payoutDiamonds: 7 }],
  };
  assert.equal(screenCampaign(mandatory).publish, false);
  assert.equal(screenCampaign(mandatory).step, 2);
});

test('changed reward is not the approved listing', () => {
  assert.equal(reviewedTask({ ...survey, payout_diamonds: 50 }), false);
  assert.equal(publishableTask({ ...survey, payout_diamonds: 50 }), false);
});

test('false game category with gift-card bait is unpublished', () => {
  assert.equal(screenCampaign({
    id: 'offerwallgg:185385', provider: 'offerwallgg', title: 'eBay $500 Gift Card',
    category: 'games', status: 'live', payout_diamonds: 1126,
  }).publish, false);
});

test('blocked iframe and known broken destinations stay unpublished', () => {
  assert.equal(screenCampaign({
    id: 'admantum:19670839', provider: 'admantum', offer_id: '19670839',
    title: 'Fun Surveys', category: 'surveys', status: 'live', payout_diamonds: 17,
  }).publish, false);
  assert.equal(screenCampaign({
    ...survey, id: 'admantum:19670967', frameBlocked: true,
  }).publish, false);
});

test('legit App Store and Google Play listings stay valid destinations', () => {
  assert.equal(
    officialStoreDestination('https://apps.apple.com/us/app/vita-mahjong/id6468921495'),
    'https://apps.apple.com/us/app/vita-mahjong/id6468921495',
  );
  assert.equal(
    officialStoreDestination('https://play.google.com/store/apps/details?id=com.risky.roller'),
    'https://play.google.com/store/apps/details?id=com.risky.roller',
  );
  assert.ok(allowedStoreUrl('https://apps.apple.com/us/app/vita-mahjong/id6468921495'));
  assert.ok(allowedStoreUrl('https://play.google.com/store/apps/details?id=com.risky.roller'));
});

test('lookalike store domain is refused', () => {
  assert.equal(lookalikeStoreHost('https://apps.apple.com.evil.example/us/app/id1'), true);
  assert.equal(officialStoreDestination('https://apps.apple.com.evil.example/us/app/id12345'), null);
  assert.equal(screenCampaign({
    ...survey, tracking_url: 'https://play.google.com.evil.example/store/apps/details?id=com.fake',
  }).publish, false);
});

test('unrestricted redirect is refused', () => {
  assert.equal(screenCampaign(survey, { externalRedirect: 'https://tracker.example/out?u=https://evil.example' }).publish, false);
});

test('stale saved task and cached rejected offer stay unpublished', async () => {
  const ebay = {
    ...survey, provider: 'offerwallgg', id: 'offerwallgg:185385', offer_id: '185385',
    title: 'eBay $500 Gift Card', category: 'games', payout_diamonds: 1126,
  };
  const staleDb = dbFor(ebay);
  assert.equal(await taskStanding(staleDb, { provider: 'offerwallgg', offerId: '185385', review: 'start' }), 'ended');
  clearOfferFeedCache();
  const input = {
    userId: USER, env: {}, reviewedOnly: true,
    req: { headers: { 'x-vercel-ip-country': 'US' } },
    catalogRows: [ebay, survey],
  };
  const first = await buildOfferFeed(input);
  assert.equal(first.offers.some((offer) => offer.id === ebay.id), false);
  const cached = await buildOfferFeed(input);
  assert.equal(cached.cached, true);
  assert.equal(cached.offers.some((offer) => offer.id === ebay.id), false);
  assert.ok(cached.offers.some((offer) => offer.id === survey.id));
});

test('duplicate advertiser callback is the same campaign identity', () => {
  const first = campaignIdentity({
    provider: 'offerwallgg', offer_id: '185385', title: 'eBay $500 Gift Card',
    tracking_url: 'https://offerwall.gg/click?offer=185385&user_id=aaa&click_id=1',
  });
  const second = campaignIdentity({
    provider: 'offerwallgg', offer_id: '185385', title: 'eBay $500 Gift Card',
    tracking_url: 'https://offerwall.gg/click?offer=185385&user_id=bbb&click_id=2',
  });
  assert.equal(first.listingId, second.listingId);
  assert.equal(destinationKey('https://offerwall.gg/click?offer=185385&user_id=aaa&click_id=1'),
    destinationKey('https://offerwall.gg/click?offer=185385&user_id=bbb&click_id=2'));
});

test('legit historical claim after removal still has history, without a start URL', async () => {
  const ebay = {
    ...survey, provider: 'offerwallgg', id: 'offerwallgg:185385', offer_id: '185385',
    title: 'eBay $500 Gift Card',
  };
  clearOfferFeedCache();
  const feed = await buildOfferFeed({
    userId: USER, env: {}, reviewedOnly: true,
    req: { headers: { 'x-vercel-ip-country': 'US' } },
    catalogRows: [ebay, survey],
    activityRows: [{ ...ebay, event: 'start', created_at: '2026-12-24T00:00:00Z' }],
  });
  assert.equal(feed.offers.some((offer) => offer.id === ebay.id), false);
  assert.equal(feed.inProgress[0].startUrl, undefined);
  assert.equal(feed.inProgress[0].canClaimMissing, true);
});

test('newly expired campaign is unpublished', () => {
  assert.equal(publishableTask({ ...survey, status: 'expired' }), false);
});

test('rejected campaign reappearing during catalog sync is hidden', async () => {
  const { catalogHideReason } = await import('../src/lib/offerwall/campaignScreen.mjs');
  assert.equal(catalogHideReason({
    id: 'offerwallgg:185385', provider: 'offerwallgg', offer_id: '185385',
    title: 'eBay $500 Gift Card', category: 'games', status: 'live', payout_diamonds: 1126,
  }), 'rejected_campaign');
  assert.equal(catalogHideReason({
    id: 'offerwallgg:7', provider: 'offerwallgg', offer_id: '7',
    title: 'Puzzle 7', category: 'games', status: 'live', payout_diamonds: 100,
  }), null);
});

test('a game that mentions coins or optional purchases is not dropped by keyword', () => {
  const decision = screenCampaign({
    id: 'offerwallgg:122', provider: 'offerwallgg', offer_id: '122',
    title: 'Risky Roller', category: 'games', status: 'live',
    description: 'Collect 50 Coins. Optional in-app purchases available.',
    requirements: 'Install and collect coins.',
    payout_diamonds: 7,
    milestones: [{ id: 'coins_50', title: 'Collect 50 Coins.', payoutDiamonds: 7 }],
  });
  assert.notEqual(decision.reason, 'misleading_promo');
  assert.notEqual(decision.step, 3);
});

test('identical legit games across providers keep the more reliable copy', () => {
  const kept = dedupeOffersByReliability([
    { id: 'a:1', provider: 'a', title: 'Vita Mahjong', category: 'games', payoutDiamonds: 9000, successRate: 0.2, rating: 2 },
    { id: 'b:1', provider: 'b', title: 'Vita Mahjong', category: 'games', payoutDiamonds: 1000, successRate: 0.95, rating: 4.8 },
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].provider, 'b');
});

test('the player feed routes the same store listing to the copy that pays more and credits more reliably', async () => {
  const { dedupeOffersByPayAndReliability } = await import('../src/lib/offerwall/offerIntelligence.mjs');
  const kept = dedupeOffersByPayAndReliability([
    { id: 'a:1', provider: 'a', title: 'Vita Mahjong', category: 'games', payoutDiamonds: 9000, successRate: 0.2, rating: 2, appleAppId: '123456789' },
    { id: 'b:1', provider: 'b', title: 'Vita Mahjong', category: 'games', payoutDiamonds: 1000, successRate: 0.95, rating: 4.8, appleAppId: '123456789' },
    { id: 'c:1', provider: 'c', title: 'Vita Mahjong', category: 'games', payoutDiamonds: 5000, successRate: 0.9, rating: 4.5 },
  ]);
  assert.equal(kept.length, 2);
  assert.equal(kept.some((offer) => offer.provider === 'c'), true);
  const routed = kept.find((offer) => offer.appleAppId === '123456789');
  assert.ok(routed);
  assert.notEqual(routed.provider, 'a');
});

test('every player feed path and the catalog engine import the screening step', () => {
  const files = [
    'src/lib/offerwall/feed/aggregate.mjs',
    'src/lib/offerwall/taskStanding.mjs',
    'src/lib/offerwall/engine/sync.mjs',
    'src/lib/offerwall/engine/refresh.mjs',
    'pages/api/offerwall/feed.js',
    'pages/api/offerwall/walls.js',
  ];
  for (const file of files) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(source, /campaignScreen\.mjs/, file);
  }
  const launch = readFileSync(new URL('../pages/api/offerwall/launch.js', import.meta.url), 'utf8');
  const start = readFileSync(new URL('../pages/api/offerwall/start.js', import.meta.url), 'utf8');
  assert.match(launch, /taskStanding/);
  assert.match(start, /taskStanding/);
});
