import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MIN_ACTIVITY_STARTS,
  MIN_CONVERSION,
  MIN_RATING,
  evaluateOfferQuality,
  filterOffersByQuality,
  iframeWallMayBeShown,
  offerPassesQualityGate,
  offerRequiresBlockedAction,
  qualityScore,
  qualityVisibleProviders,
  readOfferConversion,
  readOfferRating,
  screenoutConsolationDiamonds,
} from '../src/lib/offerwall/qualityGate.mjs';
import { visibleOfferwallProviders } from '../src/lib/offerwall/providers.mjs';
import { normalizeOgadsOffer } from '../src/lib/offerwall/ogads.mjs';
import { normalizeAdmantumOffer } from '../src/lib/offerwall/admantumOffers.mjs';
import { summarizeActivityRows } from '../src/lib/offerwall/qualityActivity.mjs';
import { readShare } from '../src/lib/offerwall/money.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function passingOffer(overrides = {}) {
  return {
    id: 'ok-1',
    name: 'Install The App',
    category: 'app-installs',
    rating: 4.2,
    conversion: 0.86,
    payoutUsd: 1.25,
    diamonds: 125,
    ...overrides,
  };
}

function provisionalGame(overrides = {}) {
  return {
    id: 'game-1',
    name: 'Puzzle Quest',
    category: 'games',
    payoutUsd: 1.25,
    diamonds: 125,
    ...overrides,
  };
}

test('the gate constants match the owner rules', () => {
  assert.equal(MIN_RATING, 4);
  assert.equal(MIN_CONVERSION, 0.8);
  assert.equal(MIN_ACTIVITY_STARTS, 10);
});

test('rating under 4 stars is excluded when a rating is exposed', () => {
  const result = evaluateOfferQuality(passingOffer({ rating: 3.9, conversion: undefined }));
  assert.equal(result.ok, false);
  assert.ok(result.reasons.includes('rating_below_min'));
  assert.equal(offerPassesQualityGate(passingOffer({ rating: 4, conversion: undefined })), true);
});

test('cold-click conversion under 80 percent stays eligible while empirical <80% after 10 starts hides', () => {
  const result = evaluateOfferQuality(passingOffer({ conversion: 0.25, rating: undefined }));
  assert.equal(result.ok, true);
  assert.equal(offerPassesQualityGate(passingOffer({ conversion: 0.8, rating: undefined })), true);
});

test('missing rating and conversion is allowed across non-blocked categories while shopping/cashback stays blocked', () => {
  assert.equal(offerPassesQualityGate(provisionalGame()), true);
  assert.equal(offerPassesQualityGate(provisionalGame({ category: 'app-installs' })), true);
  assert.equal(offerPassesQualityGate(provisionalGame({ category: 'signups', name: 'Create A Free Account' })), true);
  assert.equal(offerPassesQualityGate(provisionalGame({ category: 'videos' })), true);
  assert.equal(offerPassesQualityGate(provisionalGame({ category: 'quizzes' })), true);
  assert.equal(offerPassesQualityGate(provisionalGame({ category: 'ptc' })), true);
  assert.equal(offerPassesQualityGate(provisionalGame({ category: 'other', name: 'Try A Utility Tool' })), true);

  const shopping = evaluateOfferQuality(provisionalGame({ category: 'shopping', name: 'Cashback Deal' }));
  assert.equal(shopping.ok, false);
  assert.ok(shopping.reasons.includes('sketchy_category'));
});

test('risky categories stay excluded even when rating and conversion pass', () => {
  assert.equal(offerPassesQualityGate(passingOffer({ category: 'credit cards' })), false);
  assert.equal(offerPassesQualityGate(passingOffer({ name: 'Casino Deposit Bonus' })), false);
  assert.equal(offerPassesQualityGate(passingOffer({ category: 'free trials' })), false);
  assert.equal(offerPassesQualityGate(passingOffer({ category: 'gambling' })), false);
  assert.equal(offerPassesQualityGate(passingOffer({ name: 'Subscribe And Pay With Card' })), false);
  assert.equal(offerPassesQualityGate(passingOffer({ name: 'Complete A Purchase' })), false);
  assert.equal(offerPassesQualityGate(passingOffer({ name: 'Deposit And Wager $20' })), false);
  assert.equal(offerPassesQualityGate(passingOffer({ name: 'Apply For A Personal Loan' })), false);
  assert.equal(offerPassesQualityGate(passingOffer({ name: 'Get An Insurance Quote' })), false);
  assert.equal(offerPassesQualityGate(passingOffer({ name: 'Start A Paid Trial' })), false);
  assert.equal(offerPassesQualityGate(passingOffer({ category: 'shopping', name: 'Shop And Earn' })), false);
});

test('our activity counts hide an offer after 10 starts under 80 percent, and any reversal', () => {
  const offer = passingOffer({ conversion: 0.95 });
  assert.equal(offerPassesQualityGate(offer, { activity: { started: 9, credited: 1 } }), true);
  assert.equal(offerPassesQualityGate(offer, { activity: { started: 10, credited: 7 } }), false);
  assert.equal(offerPassesQualityGate(offer, { activity: { started: 10, credited: 8 } }), true);
  assert.equal(offerPassesQualityGate(offer, { activity: { started: 2, credited: 2, reversals: 1 } }), false);
});

test('OGAds cvr is kept as the ranking conversion signal and ctype maps to app-installs without dropping cold-click cvr', () => {
  const normalized = normalizeOgadsOffer({
    offerid: 9,
    name_short: 'Install Puzzle',
    payout: '2.40',
    link: 'https://trkoffer.org/aff_c?offer_id=9',
    epc: '0.09368',
    cvr: '17.68870',
    ctype: 1,
  });
  assert.equal(normalized.conversion, '17.68870');
  assert.equal(normalized.category, 'app-installs');
  assert.equal(normalized.rating, null);
  assert.equal(Number(readOfferConversion(normalized).toFixed(6)), 0.176887);
  assert.equal(offerPassesQualityGate(normalized), true);
});

test('a non-OGAds offer with cold-click conversion under 80 percent stays eligible unless <4 stars or empirical <80%', () => {
  assert.equal(offerPassesQualityGate(passingOffer({
    provider: 'admantum',
    conversion: 0.17,
    rating: undefined,
  })), true);
  assert.equal(offerPassesQualityGate(passingOffer({
    provider: 'admantum',
    conversion: 0.17,
    rating: 3.5,
  })), false);
});

test('an unrated OGAds game with conversion at least 80 percent stays', () => {
  const normalized = normalizeOgadsOffer({
    offerid: 11,
    name_short: 'Play Puzzle',
    payout: '1.00',
    link: 'https://trkoffer.org/aff_c?offer_id=11',
    cvr: '88.0',
    ctype: 1,
  });
  assert.equal(offerPassesQualityGate(normalized), true);
});

test('CPX statistics_rating_avg is a star rating, and score is not', () => {
  assert.equal(readOfferRating({ statistics_rating_avg: '4.6', conversion_rate: '89.00' }), 4.6);
  assert.equal(readOfferRating({ score: '14.9817' }), null);
});

test('EPC over payout supplies conversion for ranking without gating out cold-click offers', () => {
  const offer = passingOffer({ conversion: undefined, rating: undefined, epc: 1.10, payoutUsd: 1.25 });
  delete offer.conversion;
  delete offer.rating;
  assert.equal(readOfferConversion(offer), 1.1 / 1.25);
  assert.equal(offerPassesQualityGate(offer), true);

  const lowerEpc = passingOffer({ conversion: undefined, rating: undefined, epc: 0.50, payoutUsd: 1.25 });
  delete lowerEpc.conversion;
  delete lowerEpc.rating;
  assert.equal(readOfferConversion(lowerEpc), 0.5 / 1.25);
  assert.equal(offerPassesQualityGate(lowerEpc), true);

  const zeroEpc = provisionalGame({ epc: 0, payoutUsd: 1.25 });
  assert.equal(readOfferConversion(zeroEpc), null);
  assert.equal(offerPassesQualityGate(zeroEpc), true);
});

test('filterOffersByQuality keeps passing rows, drops <4-star rows, and does not cap volume', () => {
  const rows = Array.from({ length: 45 }, (_, index) => provisionalGame({ id: `g-${index}` }));
  rows.push(passingOffer({ id: 'low-stars', rating: 3 }));
  rows.push(passingOffer({ id: 'cold-cr', conversion: 0.2, rating: undefined }));
  const kept = filterOffersByQuality(rows);
  assert.equal(kept.length, 46);
  assert.equal(kept.some((row) => row.id === 'low-stars'), false);
  assert.equal(kept.some((row) => row.id === 'cold-cr'), true);
});

test('Offerwall.GG iframe stays off by default, RapidoReach stays hidden', () => {
  assert.equal(iframeWallMayBeShown({ id: 'rewardtym' }), false);
  assert.equal(iframeWallMayBeShown({ id: 'offerwallgg' }), false);
  assert.equal(iframeWallMayBeShown({ id: 'ogads', kind: 'native' }), true);
  assert.equal(iframeWallMayBeShown({ id: 'admantum' }), false);
  assert.equal(iframeWallMayBeShown({ id: 'rewardtym' }, { OFFERWALL_IFRAME_ENABLED: '1' }), false);
  assert.deepEqual(
    qualityVisibleProviders([
      { id: 'ogads', kind: 'native' },
      { id: 'offerwallgg' },
      { id: 'rewardtym' },
      { id: 'admantum' },
      { id: 'rapidoreach' },
    ]).map((row) => row.id),
    ['ogads', 'offerwallgg', 'admantum'],
  );
});

test('surveys from screenout-protected native partners pass while unlisted survey vendors stay excluded', () => {
  const unlisted = passingOffer({
    name: 'Daily Survey',
    category: 'surveys',
    rating: 4.4,
    conversion: 0.88,
    provider: 'unlisted_survey_vendor',
  });
  const unlistedResult = evaluateOfferQuality(unlisted);
  assert.equal(unlistedResult.ok, false);
  assert.ok(unlistedResult.reasons.includes('survey_without_screenout'));

  for (const partner of ['cpx', 'bitlabs', 'offerwallgg', 'offery', 'admantum', 'ogads']) {
    const survey = passingOffer({
      name: 'Daily Survey',
      category: 'surveys',
      rating: 4.4,
      provider: partner,
    });
    assert.equal(offerPassesQualityGate(survey), true, partner);
  }
});

test('Offerwall.GG uses the native offers API and keeps the iframe off', async () => {
  const { offerwallGgNativeListPlan } = await import('../src/lib/offerwall/qualityGate.mjs');
  const plan = offerwallGgNativeListPlan();
  assert.equal(plan.offersApi, 'https://offerwall.gg/api/v1/offers');
  assert.equal(plan.nativeListReady, true);
  assert.equal(plan.hideKeepDecision, 'native_list_iframe_off');
});

test('curated ranking keeps the top offers, gates <4-star OGAds, and ranks passing OGAds by payout times cvr', async () => {
  const { curateOffers, ogadsPayoutTimesCvr, readCuratedMax } = await import('../src/lib/offerwall/curatedRank.mjs');
  assert.equal(readCuratedMax({}), 50);
  assert.equal(readCuratedMax({ OFFERWALL_CURATED_MAX: '12' }), 12);
  const dropped = {
    id: 'dropped',
    provider: 'ogads',
    name: 'Low Rated Install',
    category: 'app-installs',
    payoutUsd: 5,
    diamonds: 500,
    rating: 3.1,
    conversion: 0.17,
  };
  const low = {
    id: 'low',
    provider: 'ogads',
    name: 'Passing 25 Cvr Install',
    category: 'app-installs',
    payoutUsd: 2,
    diamonds: 200,
    conversion: 0.25,
  };
  const high = {
    id: 'high',
    provider: 'ogads',
    name: 'Higher 95 Cvr Install',
    category: 'app-installs',
    payoutUsd: 2,
    diamonds: 200,
    conversion: 0.95,
  };
  assert.ok(ogadsPayoutTimesCvr(high) > ogadsPayoutTimesCvr(low));
  const ranked = curateOffers([dropped, low, high, provisionalGame({ id: 'game', diamonds: 50, provider: 'admantum' })], { max: 2 });
  assert.equal(ranked.curated.length, 2);
  assert.equal(ranked.curated.some((row) => row.id === 'dropped'), false);
  assert.equal(ranked.curated[0].id, 'high');
});

test('measured time uses the median after 5 completions and hides a 2x overrun', async () => {
  const { displayMinutes, measuredTimeOverrunsClaim } = await import('../src/lib/offerwall/curatedRank.mjs');
  const offer = provisionalGame({ loi: 1 });
  assert.equal(displayMinutes(offer, { completions: 2, durationsMinutes: [4, 5] }).source, 'estimate');
  const measured = displayMinutes(offer, { completions: 5, durationsMinutes: [4, 4.5, 5, 5, 4] });
  assert.equal(measured.source, 'measured');
  assert.equal(measuredTimeOverrunsClaim(offer, { completions: 5, durationsMinutes: [4, 4.5, 5, 5, 4] }), true);
});

test('AdMantum CPI games are provisional when EPC is zero, and diamonds come from USD payout', () => {
  const offer = normalizeAdmantumOffer({
    offer_id: 22,
    offer_type: 'CPI',
    offer_title: 'Photoleap',
    offer_description: 'Install and Run the App',
    offer_link: 'https://www.admantum.com/click?offer=22',
    offer_payout: 0.35,
    offer_virtual_currency: 750,
    offer_epc: 0,
    offer_categories: ['Cpi', 'Free'],
  }, 1);
  assert.equal(offer.diamonds, 35);
  assert.equal(offerPassesQualityGate(offer), true);
});

test('activity rows summarize starts, credits, screen-outs, and reversals', () => {
  const summary = summarizeActivityRows([
    { provider: 'ogads', offer_id: '9', event: 'start' },
    { provider: 'ogads', offer_id: '9', event: 'start' },
    { provider: 'ogads', offer_id: '9', event: 'credit' },
    { provider: 'ogads', offer_id: '9', event: 'reversal' },
  ]);
  assert.equal(summary.byOffer['ogads:9'].started, 2);
  assert.equal(summary.byOffer['ogads:9'].credited, 1);
  assert.equal(summary.byOffer['ogads:9'].reversals, 1);
});

test('RapidoReach stays off the Earn Diamonds list', () => {
  const env = {
    RAPIDOREACH_APP_ID: 'app',
    RAPIDOREACH_APP_KEY: 'key',
    RAPIDOREACH_SECRET: 'secret',
  };
  assert.equal(visibleOfferwallProviders(env).some((item) => item.id === 'rapidoreach'), false);
  const walls = fs.readFileSync(path.join(root, 'pages/api/offerwall/walls.js'), 'utf8');
  assert.match(walls, /visibleOfferwallProviders/);
  assert.match(walls, /iframeWallMayBeShown/);
  assert.match(walls, /curateOffers/);
  assert.match(walls, /loadAdmantumOffers/);
  assert.match(walls, /loadOfferwallGgOffers/);
  assert.match(walls, /hosted_wall_unfilterable/);
  assert.doesNotMatch(walls, /iframeWallsEnabled/);
});

test('in-app guard still allows only the app stores', () => {
  const source = fs.readFileSync(path.join(root, 'lib/offerwall/allowedExternal.ts'), 'utf8');
  assert.match(source, /apps\.apple\.com/);
  assert.match(source, /play\.google\.com/);
  assert.match(source, /market:/);
  assert.match(source, /itms-apps:/);
  const panel = fs.readFileSync(path.join(root, 'src/components/diamond-store/OfferwallEarnPanel.jsx'), 'utf8');
  assert.match(panel, /sandbox="allow-scripts allow-forms allow-same-origin"/);
  assert.doesNotMatch(panel, /sandbox="[^"]*allow-top-navigation/);
  assert.doesNotMatch(panel, /sandbox="[^"]*allow-popups/);
  assert.match(panel, /\/api\/offerwall\/start/);
  assert.match(panel, /We Never Read What You Type On A Partner Page/);
});

test('diamond share stays 100 per dollar and screen-out consolation is half the listed amount', () => {
  assert.equal(readShare({}, 'ogads'), 1);
  assert.equal(screenoutConsolationDiamonds(125), 62);
  assert.equal(screenoutConsolationDiamonds(5), 2);
});

test('hosted wall tiles and blocked actions stay gated and qualityScore weights payout by conversion and rating', () => {
  assert.equal(offerPassesQualityGate(passingOffer({ kind: 'wall' })), false);
  assert.equal(offerRequiresBlockedAction(passingOffer({ name: 'Casino welcome bonus' })), true);
  assert.equal(offerRequiresBlockedAction(passingOffer({ name: 'Puzzle Quest' })), false);
  assert.ok(
    qualityScore({ payoutDiamonds: 200, conversion: 0.9, rating: 5 })
      > qualityScore({ payoutDiamonds: 20, conversion: 0.9, rating: 5 }),
  );
});

test('ROE-8 auto quote, mortgage refi, cash advance, bank link, and $1 trial offers are excluded while free installs/signups pass', () => {
  const roe8Offers = [
    { name: 'Liberty Mutual', description: 'Get an auto quote.', category: 'signups' },
    { name: 'RefiMeNow', description: 'Compare refinance rates today.', category: 'signups' },
    { name: 'Credit Genie', description: 'Link your bank account for instant access.', category: 'signups' },
    { name: 'Klover - Instant Cash Advance', description: 'Get a cash advance in minutes.', category: 'app-installs' },
    { name: 'Klover', description: 'Complete all steps listed to earn rewards.', category: 'signups' },
    { name: 'Experian', description: 'Sign up & check credit report for $1', category: 'signups' },
    { name: 'Thrillz - Real Money Games', description: 'Play and win real cash prizes.', category: 'games' },
    { name: 'Sweepstakes Mania', description: 'Enter daily sweepstakes.', category: 'games' },
  ];
  for (const row of roe8Offers) {
    assert.equal(offerPassesQualityGate(provisionalGame(row)), false, row.name);
    assert.equal(offerPassesQualityGate(passingOffer(row)), false, `${row.name} (rated)`);
    assert.equal(offerRequiresBlockedAction(provisionalGame(row)), true, `${row.name} blocked`);
  }
  assert.equal(offerPassesQualityGate(provisionalGame({ name: 'JustPlay', description: 'Install and play games.', category: 'app-installs' })), true);
  assert.equal(offerPassesQualityGate(provisionalGame({ name: 'DoorDash Dasher', description: 'Sign up to deliver.', category: 'signups' })), true);
});
