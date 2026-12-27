/**
 * LAW: Micro Tasks say only what is true (2026-12-24).
 *
 * The feed invented 7 to 15 star ratings per task, guessed a time from the
 * category, promised a "50% Screen-Out Guarantee" on every task, and told a
 * player whose survey reward was refused "Survey saved." and nothing else.
 * Why each happened: .agent/audits/2026-12-24-micro-tasks-tell-the-truth.md
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import ts from 'typescript';
import { ROOT, fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';
import { registerOfferwallAdapter } from '../src/lib/offerwall/adapters/index.mjs';
import { mapOfferwallGgSurvey } from '../src/lib/offerwall/adapters/offerwallgg.mjs';
import { statedOfferMinutes } from '../src/lib/offerwall/adapters/contract.mjs';
import { activityDiamonds, activityEventFromSettle } from '../src/lib/offerwall/activity.mjs';
import { displayMinutes } from '../src/lib/offerwall/curatedRank.mjs';
import { pickFeaturedOffers } from '../src/lib/offerwall/engine/learn.mjs';
import { buildOfferFeed, clearOfferFeedCache } from '../src/lib/offerwall/feed/aggregate.mjs';
import * as feedClient from '../src/lib/offerwall/unifiedEarnFeed.mjs';
import * as art from '../src/lib/offerwall/microTaskArt.mjs';
import { justFinished } from '../src/lib/offerwall/creditWatch.mjs';
import { createElement, loadJsx, renderToStaticMarkup } from './helpers/render-jsx.mjs';
import { mountEarnFeed } from './helpers/earn-feed-page.mjs';
import { describeMicroTask } from '../src/lib/offerwall/ratings.mjs';
import { reportSurveyReward } from '../src/lib/offerwall/settlementAlert.mjs';
import { awardSurveyDiamonds, sessionPayload } from '../src/lib/playerSurvey/server.mjs';
import { surveyIsOver } from '../src/lib/playerSurvey/constants.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const { normalizeOfferRow } = feedClient;

const PROVIDER = 'truth-partner';
const click = (id) => `https://offerwall.gg/wall/pub/click/${id}?userId=[USER_ID]`;
registerOfferwallAdapter({
  id: PROVIDER,
  name: 'Truth Partner',
  requiredEnv: ['TRUTH_KEY'],
  fetchOffers: async () => [],
  buildClickUrl: ({ userId, offer }) => `https://offerwall.gg/wall/pub/click/${offer.id}?userId=${userId}`,
  verifyPostback: () => ({ verified: true }),
  getFallbackTile: async () => null,
});

async function feedOf(extra = {}, row = {}) {
  clearOfferFeedCache();
  return buildOfferFeed({
    userId: USER,
    env: { TRUTH_KEY: '1' },
    req: { headers: {}, query: {} },
    catalogRows: [{
      id: `${PROVIDER}:1`, provider: PROVIDER, offer_id: '1', title: 'DoorDash Dasher', category: 'signups',
      payout_diamonds: 900, estimated_minutes: null, claimed_minutes: null, tracking_url: click(1),
      rating: 4.9, status: 'live', hidden_reason: null, ...row,
    }],
    ...extra,
  });
}

test('a task no player rated has no stars, whatever the partner says or however many finished it', async () => {
  const feed = await feedOf({
    globalOutcomeRows: Array.from({ length: 20 }, () => ({ provider: PROVIDER, offer_id: '1', event: 'credit', duration_seconds: 60 })),
  });
  const offer = feed.offers.find((row) => row.id === `${PROVIDER}:1`);
  assert.deepEqual([offer.rating, offer.ratingCount, offer.playerRatingsCount], [null, 0, 0]);
  for (const row of feed.offers) assert.equal(row.rating, null, row.id);

  const shown = normalizeOfferRow(offer);
  assert.deepEqual([shown.rating, shown.ratingCount], [null, 0]);
  assert.equal(normalizeOfferRow({ ...offer, rating: 4.9 }).rating, null, 'a rating with no count is not a player rating');
});

test('a rating is the average of real player ratings, and only those reach Top Rated', async () => {
  const key = `${PROVIDER}:1`;
  const feed = await feedOf({
    playerRatingRows: [
      { offer_key: key, user_id: USER, rating: 5, source: 'player_review' },
      { offer_key: key, user_id: 'other', rating: 4, source: 'player_review' },
      { offer_key: key, user_id: 'machine', rating: 1, source: 'player_result' },
    ],
  });
  const offer = feed.offers.find((row) => row.id === key);
  // Club Arena shows stars only when playerRatingsCount is above 0.
  assert.deepEqual([offer.rating, offer.ratingCount, offer.playerRatingsCount, offer.userRating], [4.5, 2, 2, 5]);
});

test('no source turns a hash, a payment or a partner score into stars', () => {
  assert.doesNotMatch(read('src/lib/offerwall/ratings.mjs'), /seed|fnv|imul|outcome/i);
  for (const file of ['TournamentStyleOfferCard', 'TaskSheet', 'UnifiedEarnFeed']) {
    assert.doesNotMatch(read(`src/components/diamond-store/${file}.jsx`), /\|\| 4\.5|: 4\.5|Math\.max\(7/, file);
  }
});

const require = createRequire(import.meta.url);
function renderCard(offer) {
  const { outputText } = ts.transpileModule(read('src/components/diamond-store/TournamentStyleOfferCard.jsx'), {
    fileName: 'card.jsx',
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = { exports: {} };
  const css = { __esModule: true, default: new Proxy({}, { get: (_t, name) => String(name) }) };
  const load = (id) => {
    if (id.endsWith('unifiedEarnFeed.mjs')) return feedClient;
    if (id.endsWith('microTaskArt.mjs')) return art;
    return id.endsWith('.css') ? css : require(id);
  };
  new Function('require', 'module', 'exports', outputText)(load, mod, mod.exports);
  return require('react-dom/server').renderToStaticMarkup(require('react').createElement(mod.exports.default, { offer }));
}

test('the card shows no stars and no time when there are none, and both when there are', () => {
  const base = { id: `${PROVIDER}:1`, provider: PROVIDER, title: 'DoorDash Dasher', category: 'signups', payoutDiamonds: 900, clickUrl: click(1) };
  const bare = renderCard(normalizeOfferRow(base));
  assert.match(bare, /DoorDash Dasher/);
  assert.doesNotMatch(bare, /Player Rating|ratingBadge|\d+ Min\b|NaN|null/);
  const full = renderCard(normalizeOfferRow({ ...base, rating: 4, ratingCount: 1, estimatedMinutes: 12 }));
  assert.match(full, /Rated 4\.0 Out Of 5 From 1 Player Rating"/);
  assert.match(full, /Sign-Ups · Partner: 12 Min/);
});

test('an unstated time stays unknown from the partner to the screen', async () => {
  assert.equal(statedOfferMinutes({ title: 'DoorDash Dasher', category: 'signups', payoutDiamonds: 900 }), null);
  const offer = (await feedOf()).offers.find((row) => row.id === `${PROVIDER}:1`);
  assert.equal(offer.estimatedMinutes, null);
  assert.doesNotMatch(offer.description, /\bmin/i);
  assert.equal(normalizeOfferRow(offer).estimatedMinutes, null);
  assert.equal(displayMinutes({ category: 'games' }).label, '');
  assert.doesNotMatch(describeMicroTask({ title: 'A', category: 'surveys', payoutDiamonds: 5 }), /minute|50%/);

  const survey = (extra) => mapOfferwallGgSurvey(
    { id: '9', name: 'Survey', currencyAmount: 100, payoutUsd: 1, clickUrl: `https://offerwall.gg/s/9?userId=${USER}`, ...extra },
    { userId: USER, env: { OFFERWALLGG_PUBLIC_KEY: 'pub' } },
  );
  assert.equal(survey().title, 'Opinion Survey');
  assert.doesNotMatch(survey().description, /minute/);
  assert.equal(survey({ lengthMinutes: 7 }).title, 'Opinion Survey (7 Min)');

  const stated = (await feedOf({}, { estimated_minutes: 25 })).offers.find((row) => row.id === `${PROVIDER}:1`);
  assert.equal(stated.estimatedMinutes, 25);
});

test('an unknown time neither lifts nor buries an offer when Featured is picked', () => {
  const offers = [
    { id: 'a:known-good', provider: 'a', payoutDiamonds: 1000, estimatedMinutes: 10 },
    { id: 'a:unknown', provider: 'a', payoutDiamonds: 500, estimatedMinutes: null },
    { id: 'a:known-poor', provider: 'a', payoutDiamonds: 10, estimatedMinutes: 10 },
  ];
  assert.deepEqual(pickFeaturedOffers(offers, new Map()), ['a:known-good', 'a:unknown', 'a:known-poor']);
});

test('the sync stores no time for an offer whose partner stated none', () => {
  const sync = read('src/lib/offerwall/engine/sync.mjs');
  assert.match(sync, /estimatedMinutes: statedOfferMinutes\(offer\),/);
  assert.match(sync, /claimed_minutes: offer\.estimatedMinutes,/);
  for (const file of ['engine/sync', 'adapters/contract', 'feed/aggregate', 'unifiedEarnFeed']) {
    assert.doesNotMatch(read(`src/lib/offerwall/${file}.mjs`), /DEFAULT_MINUTES|estimateOfferMinutes/, file);
  }
});

/** A Supabase double over in-memory tables. `rpc` answers award_diamonds_v2. */
function memoryDb(tables, rpc = async () => ({ data: null, error: null })) {
  return {
    rpc,
    from(name) {
      const rows = tables[name] || (tables[name] = []);
      let picked = [...rows];
      let patch = null;
      const query = {
        select: () => query,
        order: () => query,
        not: () => query,
        eq: (col, value) => { picked = picked.filter((row) => (col === 'timings_ms' ? JSON.stringify(row[col]) : row[col]) === value); return query; },
        is: (col, value) => { picked = picked.filter((row) => row[col] === value); return query; },
        in: (col, values) => { picked = picked.filter((row) => values.includes(row[col])); return query; },
        gt: (col, value) => { picked = picked.filter((row) => row[col] > value); return query; },
        limit: async (n) => ({ data: picked.slice(0, n), error: null }),
        maybeSingle: async () => ({ data: picked[0] ? { ...picked[0] } : null, error: null }),
        update: (values) => { patch = values; return query; },
        upsert: async (row) => {
          const at = rows.findIndex((old) => old.offer_key === row.offer_key && old.user_id === row.user_id);
          if (at < 0) rows.push(row);
          else rows[at] = row;
          return { error: null };
        },
        then: (done) => {
          if (patch) picked.forEach((row) => Object.assign(row, patch));
          done({ data: picked, error: null });
        },
      };
      return query;
    },
  };
}

const ROUTE_ENV = { SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789', NEXT_PUBLIC_SUPABASE_URL: 'http://localhost' };
async function post(path, db, body, { doubles = {}, real = [] } = {}) {
  return withEnv(ROUTE_ENV, async () => {
    const route = await loadRoute(path, {
      doubles: {
        '../../../src/lib/supabaseServerClient': { createClient: () => db },
        '../../../src/lib/rewards/auth': { requireAuth: async () => USER },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
        '../../../src/lib/playerSurvey/device.mjs': { checkSurveyDevice: async () => true },
        ...doubles,
      },
      real,
    });
    const res = fakeRes();
    await route.default(fakeReq({ method: 'POST', body }), res);
    return res;
  });
}

test('only a player who opened or finished the task can rate it, and the answer is the real average', async () => {
  const rate = (db, body) => post('pages/api/offerwall/rate.js', db, body, {
    real: [
      '../../../src/lib/offerwall/providers.mjs',
      '../../../src/lib/offerwall/feed/aggregate.mjs',
      '../../../src/lib/offerwall/feedIntelligence.mjs',
      '../../../src/lib/offerwall/ratings.mjs',
      '../../../src/lib/playerSurvey/constants.mjs',
    ],
  });
  const tables = {
    offerwall_user_activity: [{ id: 1, user_id: 'somebody-else', provider: 'ogads', offer_id: '44', event: 'credit' }],
    micro_task_player_ratings: [{ offer_key: 'ogads:44', user_id: 'somebody-else', rating: 2, source: 'player_review' }],
  };
  const db = memoryDb(tables);
  const stars = { provider: 'ogads', offerId: '44', rating: 5 };
  assert.equal((await rate(db, stars)).statusCode, 403);
  assert.equal(tables.micro_task_player_ratings.length, 1, 'nothing was stored');

  tables.offerwall_user_activity.push({ id: 2, user_id: USER, provider: 'ogads', offer_id: '44', event: 'missing_claim' });
  assert.equal((await rate(db, stars)).statusCode, 403);

  tables.offerwall_user_activity.push({ id: 3, user_id: USER, provider: 'ogads', offer_id: '44', event: 'start' });
  const saved = await rate(db, stars);
  assert.equal(saved.statusCode, 200);
  assert.deepEqual([saved.body.rating, saved.body.ratingCount, saved.body.playerRatingsCount], [3.5, 2, 2]);

  const survey = { provider: 'smarterpoker', offerId: 'player-survey', rating: 5 };
  assert.equal((await rate(db, survey)).statusCode, 403);
  tables.player_profile_survey = [{ user_id: USER }];
  assert.equal((await rate(db, survey)).statusCode, 200);
});

test('the earning claims say what the settlement does', () => {
  const jsx = read('src/components/diamond-store/UnifiedEarnFeed.jsx');
  const sql = read('supabase/migrations/20261223143501_offerwall_settle_journal_first_uncap_and_screenout_lookup.sql');
  assert.match(sql, /v_consolation := floor\(v_listed \* 0\.5\)/);
  assert.match(sql, /v_consolation_cap integer := 500/);
  assert.match(feedClient.SURVEY_DISCLOSURE, /partner reports a screen-out, you get 50% of the listed Diamonds, up to 500 a day/);
  assert.doesNotMatch(jsx, /Guarantee:|Protection|Unlimited Daily Earnings/);
  assert.match(jsx, /feed\.unlimited\s*\? 'No Daily Limit On Completed Tasks'/);
  assert.match(read('src/components/diamond-store/TaskSheet.jsx'), /isSurveyOffer\(offer\) && !isFeaturedPlayerSurvey\(offer\) \? \(\s*<p className=\{styles\.notice\}><strong>If You Are Screened Out:/);
});

test('a finished task that paid nothing is recorded as finished with 0 Diamonds', () => {
  const event = { kind: 'credit', diamonds: 500 };
  for (const status of ['daily_cap', 'below_one_diamond']) {
    assert.equal(activityEventFromSettle(event, { ok: true, status, diamonds: 0 }), 'credit');
    assert.equal(activityDiamonds(event, { ok: true, status, diamonds: 0 }), 0);
  }
  assert.equal(activityDiamonds(event, { ok: true, status: 'credited', diamonds: 500 }), 500);
  assert.equal(activityDiamonds(event, { ok: true, status: 'duplicate', diamonds: 0 }), 500);
});

const CAP_REFUSAL = { code: 'P0407', message: 'DR7:user_over_daily_cap: promotional issuance refused (engine catalog_v2 day 2026-12-24 cap 500 awarded 1000)' };

test('only a journal row says the survey was paid', async () => {
  const refused = memoryDb({}, async () => ({ data: null, error: CAP_REFUSAL }));
  const verdict = await awardSurveyDiamonds(refused, USER);
  assert.equal(verdict.paid, false);
  assert.match(verdict.reason, /DR7:user_over_daily_cap/);

  // award_diamonds_v2 answers a repeat with action_limit the same day, already_claimed later.
  for (const reason of ['action_limit', 'already_claimed', 'duplicate']) {
    const answer = async () => ({ data: { success: false, awarded: 0, reason }, error: null });
    assert.equal((await awardSurveyDiamonds(memoryDb({}, answer), USER)).paid, false, reason);
    const journal = { diamond_transactions: [{ id: 1, user_id: USER, transaction_type: 'player_profile_survey', amount: 1000 }] };
    assert.deepEqual(await awardSurveyDiamonds(memoryDb(journal, answer), USER), { paid: true, awarded: 0, creditedDiamonds: 1000, reason: 'already_paid' });
  }
});

function surveyCase() {
  const state = { award: { data: null, error: CAP_REFUSAL }, scored: null, fix: null, alerts: [] };
  state.tables = {
    player_profile_survey: [{ user_id: USER, status: 'in_progress', attempt_count: 1, rewarded_at: null }],
    player_profile_survey_attempts: [{ id: 7, user_id: USER, attempt_number: 1, started_at: '2026-12-24T00:00:00Z', answers: {}, timings_ms: {}, completed_at: null, quality_passed: null }],
    profiles: [{ id: USER }],
  };
  state.row = state.tables.player_profile_survey[0];
  state.attempt = state.tables.player_profile_survey_attempts[0];
  state.complete = () => post('pages/api/player-survey/complete.js', memoryDb(state.tables, async () => state.award), {}, {
    doubles: {
      '../../../src/lib/playerSurvey/quality.mjs': {
        firstAnswerToFix: () => state.fix,
        scoreSurveyQuality: () => state.scored,
        typedColumnsFromAnswers: () => ({}),
      },
      '../../../src/lib/playerSurvey/referralChips.mjs': { settleSurveyReferralChips: async () => ({}) },
      '../../../src/lib/offerwall/settlementAlert.mjs': { reportSurveyReward: async (_who, reward) => { state.alerts.push(reward.paid); } },
    },
    real: ['../../../src/lib/playerSurvey/server.mjs', '../../../src/lib/playerSurvey/constants.mjs'],
  });
  return state;
}

test('only a current draft can be resumed, without retired answers or notification choices', async () => {
  const { tables, row, attempt } = surveyCase();
  const db = memoryDb(tables);
  Object.assign(attempt, {
    shuffle_seed: 'old', question_order: ['postal_code', 'email_opt_in', 'sites_apps', 'has_kids'],
    answers: { postal_code: '01234', email_opt_in: 'yes', sites_apps: ['riverbank_poker'] },
  });
  const draft = sessionPayload(row, attempt);
  assert.deepEqual(draft.answers, { postal_code: '01234' });
  assert.deepEqual(draft.questions.map((q) => q.id), ['postal_code', 'site_ease', 'sites_apps', 'has_kids']);
  const save = (questionId, value, attemptNumber = 1) => post('pages/api/player-survey/answer.js', db, {
    questionId, value, attemptNumber, userId: 'someone-else',
  }, { real: ['server', 'constants', 'questions', 'quality', 'requestBudget'].map((name) => `../../../src/lib/playerSurvey/${name}.mjs`) });
  assert.equal((await save('email_opt_in', 'yes')).statusCode, 400);
  assert.equal((await save('has_kids', '', 2)).statusCode, 409);
  assert.equal((await save('has_kids', '')).statusCode, 409);
  assert.equal((await save('site_ease', 8)).body.saved, true);
  assert.equal((await save('postal_code', '01234')).body.saved, true);
  assert.equal((await save('sites_apps', ['smarter_poker', 'riverbank_poker'])).statusCode, 400);
  assert.equal((await save('sites_apps', ['smarter_poker'])).body.saved, true);
  assert.equal((await save('has_kids', '')).body.saved, true);
  assert.deepEqual(row.answers, { postal_code: '01234', has_kids: 'prefer_not', site_ease: 8, sites_apps: ['smarter_poker'] });
  assert.deepEqual(row.answers, attempt.answers);
  assert.equal(row.survey_version, 2);
  assert.deepEqual(attempt.question_order, draft.questions.map((q) => q.id));
  attempt.completed_at = new Date().toISOString();
  assert.equal((await save('site_ease', 1)).statusCode, 409);
  for (const status of ['in_progress', 'failed', 'passed', 'rewarded']) {
    row.status = status;
    const result = sessionPayload(row, attempt);
    assert.equal(result.started, false);
    assert.equal('answers' in result, false);
    assert.equal('questions' in result, false);
  }
});

test('an interrupted completion attaches the scored snapshot before payment, without changing permissions', async () => {
  for (const passed of [true, false]) {
    const survey = surveyCase();
    survey.row.sms_opt_in = true;
    Object.assign(survey.attempt, {
      completed_at: '2026-12-24T00:05:14Z', total_seconds: 314, quality_passed: passed,
      quality_score: passed ? 100 : 10, quality_flags: [], answers: { site_ease: 6 },
    });
    assert.equal(sessionPayload(survey.row, survey.attempt).completionPending, true);
    const result = await survey.complete();
    assert.equal(result.body.passed, passed);
    assert.equal(result.body.totalSeconds, 314);
    assert.equal('answers' in result.body, false);
    assert.equal(survey.row.status, passed ? 'passed' : 'failed');
    assert.equal(survey.row.sms_opt_in, true);
    assert.deepEqual(survey.row.answers, { site_ease: 6 });
    assert.equal(survey.row.completed_at, survey.attempt.completed_at);
    assert.equal(survey.alerts.length, passed ? 1 : 0);
  }
});

test('a passed survey whose credit was refused says so, alerts, and is paid on the next try', async () => {
  const survey = surveyCase();
  survey.scored = { passed: true, score: 90, flags: [] };
  const first = await survey.complete();
  assert.deepEqual([first.body.passed, first.body.paid, first.body.rewardPending, first.body.diamondsAwarded], [true, false, true, 0]);
  assert.match(first.body.message, /Have Not Been Credited Yet/);
  assert.equal(survey.row.rewarded_at, null);
  assert.equal(first.body.totalSeconds, survey.attempt.total_seconds);
  assert.ok(first.body.totalSeconds > 0);
  assert.equal(surveyIsOver(survey.row), false, 'the survey stays on the feed until it is paid');

  survey.award = { data: { success: true, awarded: 1000, reason: 'ok' }, error: null };
  survey.scored = { passed: false, score: 0, flags: [] };
  const second = await survey.complete();
  assert.deepEqual([second.body.paid, second.body.diamondsAwarded], [true, 1000], 'the answers are not scored twice');
  assert.match(second.body.message, /1,000 Diamonds Credited/);
  assert.ok(survey.row.rewarded_at);
  assert.equal(second.body.totalSeconds, first.body.totalSeconds);
  assert.equal(second.body.creditedDiamonds, 1000);
  assert.deepEqual(survey.alerts, [false, true]);

  const app = read('src/components/player-survey/PlayerSurveyApp.jsx');
  assert.match(app, /st\.rewardPending/);
  assert.match(app, /Collect 1,000 Diamonds/);
});

test('a player cannot write their own pass, and a failed attempt is not scored again', async () => {
  const survey = surveyCase();
  survey.award = { data: { success: true, awarded: 1000 }, error: null };
  survey.row.quality_passed = true; // the player may update their own survey row
  survey.scored = { passed: false, score: 10, flags: ['x'] };
  assert.equal((await survey.complete()).body.passed, false);

  const failedAt = survey.row.last_failed_at;
  survey.scored = { passed: true, score: 100, flags: [] };
  const again = await survey.complete();
  assert.deepEqual([again.body.passed, again.body.paid], [false, false], 'waiting and resending does not turn a fail into a pass');
  assert.equal(survey.row.last_failed_at, failedAt, 'resending does not restart the wait');
  assert.deepEqual(survey.alerts, [], 'no award was tried');
});

test('an answer the player can still fix is named and costs no attempt', async () => {
  const survey = surveyCase();
  survey.fix = { questionId: 'open_improve', message: 'Please Write A Little More. Use At Least Three Words.' };
  const res = await survey.complete();
  assert.equal(res.statusCode, 422);
  assert.deepEqual(res.body, { error: survey.fix.message, questionId: 'open_improve' });
  assert.equal(survey.attempt.quality_passed, null);
  assert.equal(survey.row.status, 'in_progress');
  assert.match(read('pages/api/player-survey/answer.js'), /answerIssue\(question, value, attempt\.answers/);
  assert.match(read('src/components/player-survey/PlayerSurveyApp.jsx'), /item\.id === err\.questionId/);
});

test('a survey that paid nothing is never listed as 1,000 Diamonds credited', async () => {
  const failed = { status: 'failed', attempt_count: 2, completed_at: '2026-12-23T00:00:00Z', rewarded_at: null };
  assert.equal(surveyIsOver(failed), true);
  assert.deepEqual((await feedOf({ surveyCompleted: true, surveyRow: failed })).completed, []);
  const paid = await feedOf({ surveyCompleted: true, surveyRow: { ...failed, status: 'rewarded', rewarded_at: '2026-12-23T00:00:00Z' } });
  assert.equal(paid.completed[0].diamonds, 1000);
});

test('an unpaid survey opens one alert per player and payment closes it', async () => {
  const rows = [];
  const io = { record: async (batch) => { rows.push(...batch); }, openIds: async () => ['open-1'] };
  assert.equal(await reportSurveyReward({ userId: USER }, { paid: false, reason: 'cap' }, io), 'firing');
  assert.equal(await reportSurveyReward({ userId: USER }, { paid: true }, io), 'resolved');
  assert.deepEqual(rows.map((row) => row.status), ['firing', 'resolved']);
  assert.deepEqual(rows[1].payload.resolves_event_ids, ['open-1']);
});

test('only Diamonds that arrived carry a plus, and a payment asks about the task it finished', async () => {
  const { CompletedTasks } = await loadJsx(join(ROOT, 'src/components/diamond-store/TaskProgress.jsx'));
  const at = (minute) => new Date(Date.UTC(2026, 11, 25, 12, minute)).toISOString();
  const task = (id, stage, diamonds, minute) => ({ id, provider: 'p', title: `Task ${id}`, stage, status: stage === 'paid' ? 'credited' : stage, diamonds, completedAt: at(minute) });
  const { completed } = feedClient.readFeedPayload({ completed: [task('back', 'reversed', 500, 50), task('paid', 'paid', 40, 30), task('none', 'not_paid', 0, 5)] });
  const html = renderToStaticMarkup(createElement(CompletedTasks, { rows: completed, referral: { totalInvited: 0, verifiedCount: 0, paidCount: 0, chipsPaid: 0 } }));
  assert.match(html, />500 Diamonds</);
  assert.match(html, />\+40 Diamonds</);
  assert.doesNotMatch(html, /\+500|\+0 |>0 Diamonds/);

  assert.equal(justFinished(completed, at(10))?.id, 'paid');
  // A step of a task still open pays, and the newest finished task is an older one.
  assert.equal(justFinished(completed, at(30)), null);
  assert.equal(justFinished([], at(10)), null);
});

test('the stars on the credit message light up and say what happened', async () => {
  const done = { id: 'p:1', provider: 'p', title: 'Weather Now', stage: 'paid', status: 'credited', diamonds: 40, completedAt: '2026-12-25T12:30:00Z' };
  const page = await mountEarnFeed({
    feed: { userId: 'a', offers: [], completed: [done] },
    storage: { 'earn-diamonds-credit-seen:a': '2026-12-25T12:00:00Z' },
    payments: [{ amount: 40, transaction_type: 'offerwall_reward', created_at: '2026-12-25T12:30:00Z' }],
  });
  try {
    assert.match(page.text(), /How Was Weather Now\?/);
    const star = () => page.root.findAll((node) => node.type === 'button' && node.props['aria-label'] === 'Rate 4 Stars')[0];
    page.answer('rate', 503, { error: 'Could Not Save Rating Right Now' });
    await page.act(() => star().props.onClick());
    assert.match(page.text(), /Could Not Save Rating Right Now/);
    assert.doesNotMatch(star().props.className, /starOn/);
    page.answer('rate', 200, { ok: true });
    await page.act(() => star().props.onClick());
    assert.match(page.text(), /Saved Your 4-Star Rating!/);
    assert.match(star().props.className, /starOn/);
  } finally {
    page.close();
  }
});
