/**
 * LAW: a Micro Task says what it takes before a player opens it, and where it
 * stands after.
 *
 * December 25, 2026. 302 players opened Promotions in a month, 12 started a task
 * and 4 were paid. The list opened on 130,000 Diamond games, a started task said
 * "Awaiting Partner Callback" whatever had happened to it, and a payment under
 * one Diamond looked like a payment.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, fakeReq, fakeRes, loadRoute } from './helpers/admin-second-factor-harness.mjs';
import { registerOfferwallAdapter } from '../src/lib/offerwall/adapters/index.mjs';
import * as feedCore from '../src/lib/offerwall/feed/aggregate.mjs';
import * as guidance from '../src/lib/offerwall/guidance.mjs';
import { clearPlayerGuidanceCaches, feedGuidance, shortPlayerName, within } from '../src/lib/offerwall/feed/playerGuidance.mjs';
import { clearSharedFeedCaches } from '../src/lib/offerwall/feedIntelligence.mjs';
import { listTasks, readFeedPayload } from '../src/lib/offerwall/unifiedEarnFeed.mjs';

const { buildOfferFeed, buildUserOfferHistory, clearOfferFeedCache } = feedCore;
const { effortOf, warningsOf, firstPayoutOf, deviceMatchOf, pickStarters, goalFor, stageOf } = guidance;
const USER = '11111111-1111-4111-8111-111111111111';
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const NOW = Date.parse('2026-12-25T18:00:00Z');
const hoursAgo = (hours) => new Date(NOW - hours * 3_600_000).toISOString();

const P = 'guide-partner';
registerOfferwallAdapter({
  id: P,
  name: 'Guide Partner',
  requiredEnv: ['GUIDE_KEY'],
  fetchOffers: async () => [],
  buildClickUrl: ({ userId, offer }) => `https://offerwall.gg/wall/pub/click/${offer.id}?userId=${userId}`,
  verifyPostback: () => ({ verified: true }),
  getFallbackTile: async () => null,
});
const row = (id, extra = {}) => ({
  id: `${P}:${id}`, provider: P, offer_id: String(id), title: `Task ${id}`, category: 'app-installs', payout_diamonds: 50,
  description: 'Install and open the app', tracking_url: `https://offerwall.gg/wall/pub/click/${id}?userId=[USER_ID]`,
  status: 'live', hidden_reason: null, ...extra,
});

test('effort is read from the work the partner describes', () => {
  // Rows from the live catalog.
  const cases = [
    ['easy', { category: 'app-installs', payoutDiamonds: 74, description: 'Install and open the app' }],
    ['easy', { category: 'games', payoutDiamonds: 38, description: 'Download and install this app, then run it for 30 seconds to unlock this content.' }],
    ['easy', { category: 'videos', payoutDiamonds: 2, description: 'Click on watch video, finish watching the videos to unlock the content' }],
    ['easy', { category: 'surveys', payoutDiamonds: 24, description: 'Create a quick profile and complete 1 short survey!' }],
    ['easy', { provider: 'smarterpoker', category: 'surveys', payoutDiamonds: 1000 }],
    ['medium', { category: 'games', payoutDiamonds: 101, description: 'Complete all steps listed. Earn rewards along the way.' }],
    ['medium', { category: 'games', payoutDiamonds: 65, description: 'Complete Level 10' }],
    ['medium', { category: 'signups', payoutDiamonds: 480, description: 'Cash out 100,000 coins.' }],
    ['medium', { category: 'app-installs', payoutDiamonds: 625, description: 'Install this app then download 3 apps and play them for 5 minutes each' }],
    ['medium', { category: 'signups', payoutDiamonds: 961, description: 'Sign up and make your first trade' }],
    ['medium', { category: 'signups', payoutDiamonds: 60, description: '' }],
    ['long', { category: 'games', payoutDiamonds: 9761, description: 'Complete all steps listed.' }],
    ['long', { category: 'games', payoutDiamonds: 132, description: 'Complete Level 30.' }],
    ['long', { category: 'other', payoutDiamonds: 308, description: 'Download the app & Retain The App for 30 days' }],
    ['long', { category: 'games', payoutDiamonds: 900, description: 'Play', milestones: Array.from({ length: 8 }, (_, i) => ({ title: `Step ${i}`, payoutDiamonds: 10 })) }],
  ];
  for (const [want, offer] of cases) assert.equal(effortOf(offer), want, offer.description || offer.provider);
  assert.equal(effortOf({ category: 'signups', payoutDiamonds: 40, description: 'Register', estimatedMinutes: 45 }), 'medium');
  assert.equal(effortOf({ category: 'games', payoutDiamonds: 200, description: 'Sign up. Reach it within 15 days' }) === 'long', false, 'a deadline is not days of play');
});

test('warnings come from the partner\'s own words and never from an advert', () => {
  const warn = (description, extra = {}) => warningsOf({ category: 'signups', description, ...extra });
  assert.deepEqual(warn('Register for a free account (New users only).'), ['New Users Only']);
  assert.deepEqual(warn('Sign up for Stash, invest $5 and receive $25. Keep your funds in your account'), ['Deposit Needed', 'Trading Or Investing']);
  assert.deepEqual(warn('Make a deposit of $10'), ['Deposit Needed']);
  assert.deepEqual(warn('Start a free trial with a valid credit card'), ['Card Needed', 'Subscription Needed']);
  assert.deepEqual(warn('Complete your first trade'), ['Trading Or Investing']);
  assert.deepEqual(warn('Install', { milestones: [{ title: 'Get VIP (Min. $9.99)', payoutDiamonds: 5 }] }), ['Card Needed']);
  for (const nothing of [
    'Redeem points for gift cards and cash.',
    'No purchases required. Fast payouts via PayPal or gift cards.',
    'No payment or subscription needed.',
    'No deposit required',
    'Redeem a reward (Min. $5.00).',
    'Build an AI empire, invest, and automate for wealth in this idle tycoon',
    'Dive into classic card fun',
    'Fast Methods to Remove Errors and Boost Your Credit Card Score',
  ]) assert.deepEqual(warn(nothing), [], nothing);
  assert.deepEqual(warningsOf({ title: 'Forgotten Subscription Refunds, Deposit Tips', description: 'Watch the video' }), []);
  assert.equal(guidance.isMoneyTask(['New Users Only']), false);
  assert.equal(guidance.isMoneyTask(['New Users Only', 'Card Needed']), true);
});

test('the first reward is the first unpaid paying step, or the smallest when the list is out of order', () => {
  assert.equal(firstPayoutOf({ milestones: [] }), null);
  assert.equal(firstPayoutOf({}), null);
  const steps = [
    { title: 'Install and open', payoutDiamonds: 0 },
    { title: 'Bonus', payoutDiamonds: 9, optional: true },
    { title: 'Install the app to earn rewards.', payoutDiamonds: 98 },
    { title: 'Keep it for 7 days', payoutDiamonds: 34 },
  ];
  assert.deepEqual(firstPayoutOf({ milestones: steps }), { title: 'Install the app', diamonds: 98 });
  assert.deepEqual(firstPayoutOf({ milestones: steps.map((s, i) => ({ ...s, paid: i === 2 })) }), { title: 'Keep it for 7 days', diamonds: 34 });
  assert.equal(firstPayoutOf({ milestones: steps.map((s) => ({ ...s, paid: true })) }), null);
  assert.deepEqual(firstPayoutOf({ milestones: [
    { title: 'Earn rewards on 10 missions', payoutDiamonds: 650 },
    { title: 'Connect 1 app', payoutDiamonds: 32 },
    { title: 'Earn rewards on 1 mission', payoutDiamonds: 65 },
  ] }), { title: 'Connect 1 app', diamonds: 32 });
});

test('an unknown device or an unlisted one never rules a task out', () => {
  assert.equal(deviceMatchOf({ devices: ['ios'] }, 'android'), false);
  assert.equal(deviceMatchOf({ devices: ['ios'] }, 'ios'), true);
  assert.equal(deviceMatchOf({ devices: ['web'] }, 'desktop'), true);
  assert.equal(deviceMatchOf({ devices: [] }, 'ios'), true);
  assert.equal(deviceMatchOf({ devices: ['ios'] }, ''), true);
});

const offer = (id, extra = {}) => ({ id, provider: P, effort: 'easy', payoutDiamonds: 50, moneyTask: false, deviceMatch: true, holdDays: null, ...extra });

test('starters are easy, free, on this device, not held, not started, and never the survey', () => {
  const offers = [
    offer('survey', { provider: 'smarterpoker', payoutDiamonds: 1000 }),
    offer('money', { moneyTask: true, payoutDiamonds: 900 }), offer('phone', { deviceMatch: false, payoutDiamonds: 900 }),
    offer('held', { holdDays: 7, payoutDiamonds: 9000 }), offer('medium', { effort: 'medium', payoutDiamonds: 900 }),
    offer('had', { previouslyInstalled: true, payoutDiamonds: 900 }), offer('open', { payoutDiamonds: 900 }),
    offer('small'), offer('big', { payoutDiamonds: 300 }), offer('proven', { payoutDiamonds: 10, paidBefore: true }), offer('tiny', { payoutDiamonds: 5 }),
  ];
  assert.deepEqual(pickStarters(offers, { startedIds: ['open'] }), ['proven', 'big', 'small']);
  assert.deepEqual(pickStarters([]), []);
  // A first task never sends a new player to a credit, bank or identity form.
  const plain = { id: 'plain', effort: 'easy', payoutDiamonds: 5, title: 'Install And Open', description: 'Install and open the app.' };
  for (const words of ['Credit Karma: check your credit score', 'Open a bank account', 'Get a car insurance quote', 'Verify your identity', 'Join Coinbase']) {
    assert.deepEqual(pickStarters([{ ...plain, id: 'finance', payoutDiamonds: 300, title: words, description: words }, plain]), ['plain'], words);
  }
});

test('the goal is a real price the player cannot pay yet, and tasks that cover it', () => {
  const offers = [offer('a', { payoutDiamonds: 10 }), offer('b', { payoutDiamonds: 9 }), offer('c', { payoutDiamonds: 60 })];
  assert.deepEqual(goalFor({ balance: 4, offers }), { label: 'A Diamond Spins Entry', target: 25, have: 4, need: 21, offerIds: ['c'] });
  assert.deepEqual(goalFor({ balance: 7, offers: offers.slice(0, 2) }).offerIds, ['a', 'b'], 'two small tasks together');
  assert.deepEqual(goalFor({ balance: 0, offers: offers.slice(0, 2) }).offerIds, [], 'never tasks that do not cover it');
  assert.equal(goalFor({ balance: 25, offers }), null);
  for (const unknown of [null, undefined, '', 'x']) assert.equal(goalFor({ balance: unknown, offers }), null);
  const prices = [{ label: 'A Weekly All-Access Pass', diamonds: 600 }, { label: 'A Daily All-Access Pass', diamonds: 150 }];
  assert.deepEqual([goalFor({ balance: 100, prices }).target, goalFor({ balance: 100, prices }).need], [150, 50]);
  assert.equal(goalFor({ balance: 600, prices }), null);
  // Pass prices are read from the function that charges them, never copied.
  assert.match(read('src/lib/offerwall/feed/playerGuidance.mjs'), /rpc\('fn_premium_pass_catalog'\)/);
  assert.doesNotMatch(read('src/lib/offerwall/guidance.mjs'), /diamonds: (?!25\b)\d{2,}/);
});

test('the feed ranks by real value with the survey pinned, and every offer carries its guidance', async () => {
  clearOfferFeedCache();
  const feed = await buildOfferFeed({
    userId: USER,
    now: NOW,
    env: { GUIDE_KEY: '1' },
    req: { headers: { 'user-agent': 'Mozilla/5.0 (iPhone)', 'x-vercel-ip-country': 'US' }, query: {} },
    catalogRows: [
      row(1, { category: 'games', payout_diamonds: 9000, title: 'Whale Quest', description: 'Complete all steps listed.' }),
      row(2, { payout_diamonds: 60, title: 'Alpha' }),
      row(3, { payout_diamonds: 40, title: 'Bravo', devices: ['android'] }),
      row(4, { payout_diamonds: 30, title: 'Charlie' }),
      row(5, { payout_diamonds: 300, title: 'Delta', description: 'Complete Level 12 (New users only)', milestones: [{ id: '1', title: 'Reach level 3', payoutDiamonds: 20 }, { id: '2', title: 'Reach level 12', payoutDiamonds: 280 }] }),
    ],
    globalOutcomeRows: [
      { user_id: 'x', provider: P, offer_id: '4', event: 'credit', diamonds: 30 },
      { user_id: 'x', provider: P, offer_id: '3', event: 'credit', diamonds: 0 },
    ],
  });
  // Default order is expected value (payout x likelihood) until our own starts exist.
  // Easy stays a filter key; it is no longer the default order.
  assert.deepEqual(feed.offers.map((o) => o.title), ['Smarter.Poker Player Survey', 'Whale Quest', 'Delta', 'Alpha', 'Charlie']);
  const by = Object.fromEntries(feed.offers.map((o) => [o.title, o]));
  const said = ({ effort, firstPayout, warnings, moneyTask, holdDays, deviceMatch }) => ({ effort, firstPayout, warnings, moneyTask, holdDays, deviceMatch });
  assert.deepEqual(said(by.Delta), { effort: 'medium', firstPayout: { title: 'Reach level 3', diamonds: 20 }, warnings: ['New Users Only'], moneyTask: false, holdDays: null, deviceMatch: true });
  assert.deepEqual(said(by['Whale Quest']), { effort: 'long', firstPayout: null, warnings: [], moneyTask: false, holdDays: 7, deviceMatch: true });
  assert.equal(by.Bravo, undefined);
  assert.equal(by['Smarter.Poker Player Survey'].holdDays, null);
  assert.deepEqual(feedGuidance({ offers: feed.offers, balance: 0 }).starters, [`${P}:4`, `${P}:2`]);

  // World Hub's own list keeps that order, Easy still filters, and Highest Pay is still a choice.
  const client = readFeedPayload(feed);
  assert.deepEqual(client.offers.map((o) => o.title), feed.offers.map((o) => o.title));
  assert.deepEqual(listTasks(client, { key: 'easy' }).tasks.map((o) => o.title), ['Smarter.Poker Player Survey', 'Alpha', 'Charlie']);
  assert.deepEqual(listTasks(client, { key: 'top' }).tasks.map((o) => o.title).slice(0, 3), ['Whale Quest', 'Smarter.Poker Player Survey', 'Delta']);
});

const activity = (id, event, hours, extra = {}) => ({ provider: P, offer_id: String(id), event, title: `Task ${id}`, created_at: hoursAgo(hours), ...extra });
const ledger = (id, status, diamonds, extra = {}) => ({
  provider: P, transaction_id: `tx-${id}`, kind: status === 'screened_out' ? 'screenout' : 'credit', status, diamonds, created_at: hoursAgo(1), raw_payload: { offerId: String(id) }, ...extra,
});

test('a started task says where it really stands', () => {
  const history = buildUserOfferHistory({
    now: NOW,
    activityRows: [
      activity(1, 'start', 2), activity(2, 'start', 30), activity(3, 'start', 50), activity(4, 'start', 50), activity(4, 'credit', 1, { transaction_id: 'tx-4', diamonds: 0 }),
      activity(5, 'start', 50), activity(6, 'start', 50), activity(7, 'start', 50), activity(7, 'credit', 1, { transaction_id: 'tx-7', diamonds: 12 }), activity(8, 'start', 2), activity(9, 'start', 50), activity(9, 'missing_claim', 1),
    ],
    ledgerRows: [
      ledger(3, 'held', 9000, { release_at: '2027-01-01T18:00:00Z' }), ledger(4, 'below_one_diamond', 0), ledger(5, 'screened_out', 45),
      ledger(6, 'reversed', 80), ledger(6, 'reversed', -80, { kind: 'reversal' }),
      // Named by no offer id: matched to its activity row by transaction.
      ledger(7, 'credited', 12, { raw_payload: { query: { tx: 'tx-7' } } }), ledger(8, 'pending', 0, { kind: 'pending' }),
    ],
  });
  const all = Object.fromEntries([...history.inProgress, ...history.completed].map((item) => [item.id.split(':')[1], item]));
  assert.deepEqual(Object.fromEntries(Object.entries(all).map(([id, item]) => [id, item.stage])), {
    1: 'started', 2: 'waiting', 3: 'held', 4: 'not_paid', 5: 'screened_out', 6: 'reversed', 7: 'paid', 8: 'waiting', 9: 'waiting',
  });
  assert.equal(history.inProgress.length + history.completed.length, 9, 'one payment is one row');
  assert.equal(all[3].stageNote, 'Your 9,000 Diamonds Arrive January 1');
  assert.equal(all[3].releaseAt, '2027-01-01T18:00:00Z');
  assert.equal(all[3].canClaimMissing, false, 'a held payment is not missing');
  assert.equal(history.completedOfferIds.has(`${P}:3`), true, 'a held task is finished, so it leaves the list');
  assert.equal(all[2].canClaimMissing, true);
  assert.equal(all[4].stageNote, 'The Partner Paid Less Than One Diamond For This Task');
  assert.equal(all[7].stageNote, 'You Were Paid 12 Diamonds On December 25');
  assert.equal(all[9].stageNote, 'We Have Your Missing Diamonds Report');
  assert.deepEqual([1, 2, 5, 7].map((id) => all[id].releaseAt), [null, null, null, null]);
  for (const item of Object.values(all)) {
    assert.doesNotMatch(item.stageNote, /[\u2013\u2014]|\bbot\b|callback|postback/i);
    for (const word of item.stageNote.split(' ')) assert.match(word, /^[A-Z0-9]/, item.stageNote);
  }
});

test('a released payment turns from held to paid, even inside the two minutes the feed is kept', async () => {
  clearOfferFeedCache();
  const ask = (status) => buildOfferFeed({
    userId: USER, now: NOW, env: { GUIDE_KEY: '1' }, req: { headers: {}, query: {} }, catalogRows: [row(3)],
    activityRows: [activity(3, 'start', 200)], ledgerRows: [ledger(3, status, 9000, { release_at: '2026-12-25T17:00:00Z' })],
  });
  assert.equal((await ask('held')).inProgress[0].stage, 'held');
  const after = await ask('credited');
  assert.deepEqual([after.inProgress.length, after.completed.find((item) => item.id === `${P}:3`)?.stage], [0, 'paid']);
});

test('one step that paid under a Diamond leaves the other steps open', () => {
  const history = buildUserOfferHistory({
    now: NOW,
    catalogRows: [row(1, { milestones: [{ id: 'a', title: 'One', payoutDiamonds: 1 }, { id: 'b', title: 'Two', payoutDiamonds: 40 }] })],
    activityRows: [activity(1, 'start', 5), activity(1, 'credit', 1, { transaction_id: 'tx-1', diamonds: 0 })],
    ledgerRows: [ledger(1, 'below_one_diamond', 0)],
  });
  assert.equal(history.completedOfferIds.has(`${P}:1`), false);
  assert.equal(history.inProgress[0]?.stage, 'started');
});

test('the survey says what a failed check means', () => {
  assert.equal(stageOf({ ownSurvey: true, surveyFailed: true }).stage, 'not_paid');
  assert.equal(stageOf({ ownSurvey: true, diamonds: 1000, ageHours: 99 }).stage, 'started');
});

/** A database that answers each table and rpc from a map, and records what was written. */
function fakeDb(tables = {}, rpcs = {}) {
  const calls = [];
  return {
    calls,
    rpc: async (name) => { calls.push(`rpc:${name}`); return name in rpcs ? rpcs[name] : { data: null, error: { message: 'none' } }; },
    from(table) {
      calls.push(table);
      const answer = () => (typeof tables[table] === 'function' ? tables[table]() : { data: tables[table] || [], error: null });
      const q = {};
      for (const name of ['select', 'eq', 'in', 'gte', 'order', 'limit', 'like']) q[name] = () => q;
      q.maybeSingle = async () => { const { data, error } = await answer(); return { data: Array.isArray(data) ? data[0] || null : data, error }; };
      q.then = (ok, bad) => Promise.resolve().then(answer).then(ok, bad);
      return q;
    },
  };
}

async function feedRoute(db, { settle = async () => ({}), release = async () => ({}) } = {}) {
  clearOfferFeedCache();
  clearSharedFeedCaches();
  clearPlayerGuidanceCaches();
  const dir = '../../../src/lib/offerwall';
  const route = await loadRoute('pages/api/offerwall/feed.js', {
    doubles: {
      '../../../src/lib/supabaseServerClient': { createClient: () => db },
      '../../../src/lib/serverAuth': { getServerUserWithFallback: async (_req, _db, { verifySession }) => { await verifySession({ id: USER }, 't'); return { user: { id: USER }, error: null }; } },
      '../../../src/lib/horses/playerSessionAccess.mjs': { playerSessionVerdict: async () => 'alive' },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
      [`${dir}/engine/missingSteps.mjs`]: { fillMissingStepsLater: () => {} },
      [`${dir}/postbackInbox.mjs`]: { settleUnfinishedFor: settle },
      [`${dir}/payoutHold.mjs`]: { releaseDueHolds: release },
    },
    real: [`${dir}/feedIntelligence.mjs`, `${dir}/providers.mjs`, `${dir}/feed/aggregate.mjs`, `${dir}/feed/playerGuidance.mjs`, `${dir}/playerRows.mjs`, `${dir}/savedTasks.mjs`, `${dir}/bigOfferAlerts.mjs`, `${dir}/campaignScreen.mjs`, `${dir}/earnConsent.mjs`, `${dir}/nativeAppMode.mjs`, `${dir}/deviceTestKit.mjs`, `${dir}/playerTargeting.mjs`, `${dir}/missingCreditTicket.mjs`, `${dir}/holdLedger.mjs`, `${dir}/providerSupport.mjs`, `${dir}/listedTerms.mjs`, `${dir}/ratings.mjs`, `${dir}/featuredOfferOfTheDay.mjs`, `${dir}/diamondSpendOptions.mjs`, `${dir}/chipMilestones.mjs`, `${dir}/comebackNudges.mjs`, `${dir}/partnerKillSwitch.mjs`, '../../../src/lib/playerSurvey/constants.mjs'],
  });
  const res = fakeRes();
  await route.default(fakeReq({ headers: { authorization: 'Bearer good-token' }, query: {} }), res);
  return res;
}

test('the route settles and releases before it reads, and answers starters, goal, payouts and saves', async () => {
  const order = [];
  const db = fakeDb({
    micro_task_offers: [
      {
        id: 'admantum:19670967', provider: 'admantum', offer_id: '19670967',
        title: 'Ipsos iSay', category: 'surveys', status: 'live', estimated_minutes: 2,
        description: 'Open the app, complete the registration process and complete 2 surveys successfully.',
        requirements: 'Open the app, complete the registration process and complete 2 surveys successfully.',
        payout_diamonds: 90, milestones: null, tracking_url: 'https://example.org/ipsos/[USER_ID]',
      },
      {
        "id": "admantum:19670839",
        "title": "Fun Surveys",
        "category": "surveys",
        "description": "Choose any survey and answer honestly!\r \r Set up a quick profile and complete 2 surveys.",
        "requirements": "Set up a quick profile and complete 2 surveys.",
        "payout_diamonds": 17,
        "milestones": null,
        "provider": "admantum",
        "offer_id": "19670839",
        "status": "live",
        "tracking_url": "https://example.org/admantum:19670839/[USER_ID]",
        "estimated_minutes": 2
      },
      {
        "id": "offerwallgg:1783",
        "title": "Earn Haus",
        "category": "surveys",
        "description": "Complete a survey.",
        "requirements": "",
        "payout_diamonds": 172,
        "milestones": null,
        "provider": "offerwallgg",
        "offer_id": "1783",
        "status": "live",
        "tracking_url": "https://example.org/offerwallgg:1783/[USER_ID]",
        "estimated_minutes": 2
      }
    ],
    offerwall_ledger: () => { order.push('ledger'); return { data: [{ user_id: 'u1', diamonds: 10, created_at: hoursAgo(1), provider: P, status: 'credited', kind: 'credit', transaction_id: 't', raw_payload: {} }], error: null }; },
    profiles: [{ id: 'u1', username: 'robin9719', diamonds: 4 }],
    offerwall_saved_tasks: [{ offer_key: `${P}:2` }],
  });
  const before = process.env.GUIDE_KEY;
  process.env.GUIDE_KEY = '1';
  let res;
  try {
    res = await feedRoute(db, {
      settle: async (_db, userId) => { assert.equal(userId, USER); order.push('settle'); },
      release: async (_db, { userId }) => { assert.equal(userId, USER); order.push('release'); },
    });
  } finally {
    if (before === undefined) delete process.env.GUIDE_KEY; else process.env.GUIDE_KEY = before;
  }
  assert.equal(res.statusCode, 200);
  // The club-wide "recently paid" read may run first; the player's own read may not.
  assert.ok(order.indexOf('settle') < order.indexOf('release') && order.lastIndexOf('ledger') > order.indexOf('release'), order.join());
  for (const id of ['offerwallgg:1783', 'admantum:19670839']) {
    assert.equal(res.body.offers.some(offer => offer.id === id), false, id);
  }
  // The only remaining partner survey requires registration and two surveys.
  assert.equal(res.body.offers.find(o => o.id === 'admantum:19670967').effort, 'medium');
  assert.deepEqual(res.body.starters, []);
  assert.deepEqual(res.body.goal, { label: 'A Diamond Spins Entry', target: 25, have: 4, need: 21, offerIds: ['admantum:19670967'] });
  assert.deepEqual(res.body.recentPayouts, [{ name: 'ro***', diamonds: 10, at: hoursAgo(1) }]);
  assert.deepEqual([res.body.saved, res.body.savedKnown], [[`${P}:2`], true]);
  // One read a table, whatever the number of offers.
  for (const table of ['micro_task_offers', 'offerwall_saved_tasks', 'offerwall_user_activity', 'profiles']) {
    assert.ok(db.calls.filter((name) => name === table).length <= 2, `${table} is read per offer`);
  }
});

test('a payment that cannot finish, or a table that is not there, never costs a player the feed', async () => {
  const missing = () => ({ data: null, error: { code: '42P01', message: 'relation does not exist' } });
  const res = await feedRoute(fakeDb({ offerwall_saved_tasks: missing, profiles: missing, offerwall_ledger: missing }), {
    settle: async () => { throw new Error('down'); },
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual([res.body.goal, res.body.recentPayouts, res.body.saved, res.body.savedKnown], [null, [], [], false]);
  const started = Date.now();
  assert.equal(await within(20, () => new Promise(() => {}), 'late'), 'late');
  assert.ok(Date.now() - started < 1000);
  assert.match(read('pages/api/offerwall/feed.js'), /within\(SETTLE_BUDGET_MS/);
});

test('history is still read before the release_at column is installed', async () => {
  const { loadLedgerRows } = await import('../src/lib/offerwall/playerRows.mjs');
  const asked = [];
  const db = { from: () => { const q = { select: (columns) => { asked.push(/release_at/.test(columns)); return q; }, eq: () => q, in: () => q, order: () => q, limit: async () => (asked.at(-1) ? { data: null, error: { code: '42703', message: 'column does not exist' } } : { data: [{ provider: P }], error: null }) }; return q; } };
  assert.deepEqual(await loadLedgerRows(db, USER), [{ provider: P }]);
  assert.deepEqual(asked, [true, false]);
});

test('a player\'s name is never shown whole to somebody else', () => {
  assert.deepEqual(['robin9719', 'Al', '', null].map(shortPlayerName), ['ro***', 'A***', 'A Player', 'A Player']);
});
