/**
 * POKER ACADEMY: DIAMOND REWARD INTEGRITY (2026-12-10)
 * ═══════════════════════════════════════════════════════════════════════════
 * Every Academy reward (course quiz, test-out, phase exam, perfect score,
 * graduation, Course 2, Felt Lab Champion) is one receipt and at most one
 * ledger payment under one deterministic reference:
 *   - no lesson, test or graduation pays twice, however often it is passed,
 *     replayed or collected, even by two requests at once;
 *   - the daily wallet cap is respected: a refusal at the cap leaves the
 *     reward earned, with its reason, and it is collected later;
 *   - a payment whose receipt update was lost is repaired from the ledger,
 *     never paid again;
 *   - reconciliation counts each earned reward exactly once.
 * Nothing here talks to a database: an in-memory ledger stands in for
 * award_diamonds_v2 and diamond_transactions.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  ROOT, assessmentAttemptMod, createAwardLedger, createDb, curriculumMod, loadApi, makeRes, questionBankMod,
} from './helpers/academy-api-harness.mjs';
import {
  COURSE2_REWARD_KEYS, academyRewardReference, academyRewardSource, collectionMessage, isUnpaidAcademyReward, unpaidAcademyRewards,
} from '../src/lib/academy/academyRewardCatalog.mjs';
import {
  ACADEMY_REWARD_ACTION_KEYS, academyAwardVerdict, collectUnpaidAcademyRewards, summarizeAcademyRewardLedger,
} from '../src/lib/academy/academyRewardLedger.server.mjs';
import { settleCourse2Reward } from '../src/lib/academy/course2.server.mjs';
import { COURSE2_REWARDS, COURSE2_UNIT_QUIZ_PATTERN, course2MilestoneKey } from '../src/content/academy/course2/course2Curriculum.mjs';

const U = '00000000-0000-4000-8000-0000000000d1';
const SECRET = 'academy-reward-ledger-secret';
const BANK = questionBankMod.ACADEMY_QUESTION_BANK_VERSION;
const { ACADEMY_PHASES, CAPSTONE_EXAM, ACADEMY_BONUS_REWARDS } = curriculumMod;
const C11 = ACADEMY_PHASES[0].courses[0];
const C12 = ACADEMY_PHASES[0].courses[1];
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const AMOUNTS = { academy_course_complete: 5, academy_perfect_score: 10, academy_phase_1_complete: 25,
  academy_zero_to_hero_graduate: 100, academy_course2_unit_complete: 5, academy_course2_final_complete: 50, academy_felt_lab_champion: 25 };

const receipt = (key, diamonds = 0, reason = 'pending') =>
  ({ id: `m-${key}`, user_id: U, milestone_key: key, badge_slug: 'b', diamonds_awarded: diamonds, award_reason: reason });

test('each paying milestone maps to one catalog action and the reference its payer uses', () => {
  assert.deepEqual(academyRewardSource('academy_phase_1_complete'), { milestoneKey: 'academy_phase_1_complete',
    actionKey: 'academy_phase_1_complete', targetId: 'phase-1', diamonds: 25, referenceStyle: 'underscore' });
  // The references the grader, Course 2 and the Felt Lab payer send (grade.js, course2.server.mjs, felt-champion-run.js).
  assert.equal(academyRewardReference('academy_phase_1_complete', U), `academy_phase_1_complete_${U}`);
  assert.equal(academyRewardReference(CAPSTONE_EXAM.rewardActionKey, U), `${CAPSTONE_EXAM.rewardActionKey}_${U}`);
  assert.equal(academyRewardReference(`academy_course_complete:${C11.id}`, U), `academy_course_complete:${C11.id}:${U}`);
  assert.equal(academyRewardReference('academy_perfect_score:capstone', U), `academy_perfect_score:capstone:${U}`);
  assert.equal(academyRewardReference('academy_course2_unit_complete:c2-unit-a', U), `academy_course2_unit_complete:c2-unit-a:${U}`);
  assert.equal(academyRewardReference('academy_course2_final_complete:c2-final', U), `academy_course2_final_complete:c2-final:${U}`);
  assert.equal(academyRewardReference('academy_felt_lab_champion', U), `academy_felt_lab_champion:${U}`);
  assert.match(read('pages/api/training/academy/grade.js'), /p_reference_id: `\$\{milestone\.milestoneKey\}_\$\{user\.id\}`/);
  assert.match(read('pages/api/training/academy/grade.js'), /p_reference_id: `\$\{reward\.milestoneKey\}:\$\{user\.id\}`/);
  assert.match(read('src/lib/academy/course2.server.mjs'), /p_reference_id: `\$\{reward\.milestoneKey\}:\$\{uid\}`/);
  assert.match(read('pages/api/training/academy/felt-champion-run.js'), /p_reference_id: `\$\{REWARD\.actionKey\}:\$\{userId\}`/);
  for (const key of ['academy_course_complete:course-9-9', 'academy_perfect_score:course-1-1', 'lab_badge', '', null]) {
    assert.equal(academyRewardSource(key), null, String(key));
  }
  // The home bundle's copy of the Course 2 keys matches the Course 2 curriculum.
  for (const [name, reward] of Object.entries(COURSE2_REWARD_KEYS)) {
    assert.equal(reward.actionKey, COURSE2_REWARDS[name].actionKey);
    assert.equal(reward.diamonds, COURSE2_REWARDS[name].diamonds);
  }
  for (const target of ['c2-unit-a', 'c2-unit-b', 'c2-unit-c', 'c2-unit-d', 'c2-unit-e', 'c2-final', 'c2-finale']) {
    const key = course2MilestoneKey(target);
    assert.equal(Boolean(key && academyRewardSource(key)), Boolean(key), target);
    assert.equal(Boolean(academyRewardSource(`academy_course2_unit_complete:${target}`)), COURSE2_UNIT_QUIZ_PATTERN.test(target), target);
  }
  assert.equal(ACADEMY_REWARD_ACTION_KEYS.length, 12);
  assert.equal(new Set(ACADEMY_REWARD_ACTION_KEYS).size, 12);
});

test('a refusal at the daily wallet cap is a cap, and leaves the reward earned and owed', () => {
  assert.deepEqual(academyAwardVerdict({ ok: false, error: { code: 'P0407', message: 'DR7:user_over_daily_cap: promotional issuance refused (x)' } }),
    { awarded: 0, reason: 'daily_cap' });
  assert.deepEqual(academyAwardVerdict({ ok: false, error: { code: 'P0407', message: 'DR7:other' } }), { awarded: 0, reason: 'unavailable' });
  assert.deepEqual(academyAwardVerdict({ ok: false, migrationMissing: true }), { awarded: 0, reason: 'catalog_pending' });
  assert.deepEqual(academyAwardVerdict({ ok: true, data: { awarded: 0, reason: 'action_limit' } }), { awarded: 0, reason: 'action_limit' });
  assert.deepEqual(academyAwardVerdict({ ok: true, data: { awarded: 5, reason: 'ok' } }), { awarded: 5, reason: 'ok' });
  for (const reason of ['daily_cap', 'action_limit', 'monthly_cap', 'budget_exhausted', 'unavailable', 'pending', 'diamond_issuance_frozen']) {
    assert.equal(isUnpaidAcademyReward(receipt(`academy_course_complete:${C11.id}`, 0, reason)), true, reason);
  }
  assert.equal(isUnpaidAcademyReward(receipt(`academy_course_complete:${C11.id}`, 5, 'ok')), false);
  assert.equal(isUnpaidAcademyReward(receipt('academy_felt_lab_champion', 0, 'mastery_badge_only')), false, 'a badge-only row is not a Diamond claim');
  assert.equal(isUnpaidAcademyReward(receipt(`academy_course_complete:${C11.id}`, 0, 'duplicate')), false, 'already in the ledger');
  assert.deepEqual(unpaidAcademyRewards([receipt(`academy_course_complete:${C11.id}`, 0, 'daily_cap'),
    receipt('academy_phase_1_complete', 0, 'daily_cap'), receipt(`academy_course_complete:${C12.id}`, 5, 'ok')]).diamonds, 30);
  assert.match(collectionMessage({ collectedDiamonds: 0, owedDiamonds: 30 }), /Limit Is Reached\. Your 30 Diamonds Stay Earned/);
  assert.match(collectionMessage({ collectedDiamonds: 30, owedDiamonds: 0 }), /^\+30 Diamonds Collected\.$/);
});

test('rewards held at the cap are collected later, once, even by two collections at once', async () => {
  const db = createDb({ academy_milestones: [
    receipt(`academy_course_complete:${C11.id}`, 0, 'daily_cap'),
    receipt('academy_phase_1_complete', 0, 'unavailable'),
    receipt('academy_felt_lab_champion', 0, 'mastery_badge_only'),
    receipt(`academy_course_complete:${C12.id}`, 5, 'ok'),
  ], diamond_transactions: [{ user_id: U, reference_id: `academy_course_complete:${C12.id}:${U}`, transaction_type: 'academy_course_complete', amount: 5 }] });
  let capped = true;
  const ledger = createAwardLedger(db, { amounts: AMOUNTS, capped: () => capped });

  const atCap = await collectUnpaidAcademyRewards(db, { uid: U, awardFn: ledger.award, canAward: true });
  assert.equal(atCap.collectedDiamonds, 0);
  assert.equal(atCap.stillOwed, 2);
  assert.deepEqual(db.state.academy_milestones.filter((r) => r.diamonds_awarded === 0).map((r) => r.award_reason).sort(),
    ['daily_cap', 'daily_cap', 'mastery_badge_only']);
  assert.equal(db.state.diamond_transactions.length, 1, 'nothing paid above the cap');
  assert.ok(ledger.calls.every((c) => c.p_reference_id !== `academy_felt_lab_champion:${U}`), 'badge-only rows are never paid');

  capped = false;
  const [one, two] = await Promise.all([
    collectUnpaidAcademyRewards(db, { uid: U, awardFn: ledger.award, canAward: true }),
    collectUnpaidAcademyRewards(db, { uid: U, awardFn: ledger.award, canAward: true }),
  ]);
  assert.equal(one.collectedDiamonds + two.collectedDiamonds, 30, 'each owed reward pays once between the two');
  assert.equal(db.state.diamond_transactions.length, 3);
  assert.equal(new Set(db.state.diamond_transactions.map((r) => r.reference_id)).size, 3);
  assert.deepEqual(db.state.academy_milestones.map((r) => [r.milestone_key, r.diamonds_awarded]).sort(), [
    ['academy_course_complete:course-1-1', 5], ['academy_course_complete:course-1-2', 5],
    ['academy_felt_lab_champion', 0], ['academy_phase_1_complete', 25]].sort());

  const nothingLeft = await collectUnpaidAcademyRewards(db, { uid: U, awardFn: ledger.award, canAward: true });
  assert.deepEqual(nothingLeft.results, []);
  const summary = summarizeAcademyRewardLedger({ uid: U, milestones: db.state.academy_milestones, ledgerRows: db.state.diamond_transactions });
  assert.equal(summary.paidDiamonds, 35);
  assert.equal(summary.owedDiamonds, 0);
  assert.equal(summary.earnedCount, 3);
});

test('a payment whose receipt update was lost is recorded from the ledger, never paid again', async () => {
  const ref = `academy_course_complete:${C11.id}:${U}`;
  const db = createDb({ academy_milestones: [receipt(`academy_course_complete:${C11.id}`, 0, 'pending')],
    diamond_transactions: [{ user_id: U, reference_id: ref, transaction_type: 'academy_course_complete', amount: 5 }] });
  const before = summarizeAcademyRewardLedger({ uid: U, milestones: db.state.academy_milestones, ledgerRows: db.state.diamond_transactions });
  assert.equal(before.rewards[0].status, 'paid_receipt_lost');
  assert.equal(before.paidDiamonds, 5, 'counted once, from the ledger');
  assert.equal(before.owedDiamonds, 0);
  const ledger = createAwardLedger(db, { amounts: AMOUNTS });
  const out = await collectUnpaidAcademyRewards(db, { uid: U, awardFn: ledger.award, canAward: true });
  assert.deepEqual(out.results.map((r) => [r.outcome, r.diamondsAwarded, r.recordedDiamonds]), [['reconciled', 0, 5]]);
  assert.equal(ledger.calls.length, 0, 'award_diamonds_v2 is not called for a reward the ledger already paid');
  assert.equal(db.state.academy_milestones[0].diamonds_awarded, 5);
  assert.equal(db.state.academy_milestones[0].award_reason, 'ledger_reconciled');
  assert.equal(db.state.diamond_transactions.length, 1);
});

test('reconciliation counts each earned reward exactly once', () => {
  const milestones = [
    receipt(`academy_course_complete:${C11.id}`, 5, 'ok'),
    receipt(`academy_course_complete:${C11.id}`, 5, 'ok'),
    receipt('academy_phase_1_complete', 25, 'ok'),
    receipt(`academy_perfect_score:phase-1`, 0, 'daily_cap'),
    receipt('academy_felt_lab_champion', 0, 'mastery_badge_only'),
    receipt('academy_lab_badge:felt-lab', 0, 'mastery_badge_only'),
  ];
  const ledgerRows = [
    { reference_id: `academy_course_complete:${C11.id}:${U}`, transaction_type: 'academy_course_complete', amount: 5 },
    { reference_id: `academy_course_complete:${C11.id}:${U}`, transaction_type: 'academy_course_complete', amount: 5 },
    { reference_id: `academy_phase_1_complete_${U}`, transaction_type: 'academy_phase_1_complete', amount: 25 },
    { reference_id: `academy_course_complete:${C12.id}:${U}`, transaction_type: 'academy_course_complete', amount: 5 },
    { reference_id: 'daily_login:x', transaction_type: 'daily_login', amount: 10 },
  ];
  const summary = summarizeAcademyRewardLedger({ uid: U, milestones, ledgerRows });
  assert.deepEqual(summary.rewards.map((r) => [r.milestoneKey, r.status, r.paidDiamonds, r.owedDiamonds]), [
    [`academy_course_complete:${C11.id}`, 'paid', 5, 0],
    ['academy_phase_1_complete', 'paid', 25, 0],
    ['academy_perfect_score:phase-1', 'unpaid', 0, 10],
  ]);
  assert.equal(summary.paidDiamonds, 30, 'a duplicated receipt or ledger copy is one reward');
  assert.equal(summary.owedDiamonds, 10);
  assert.deepEqual(summary.ledgerWithoutReceipt, [{ reference: `academy_course_complete:${C12.id}:${U}`, actionKey: 'academy_course_complete', diamonds: 5 }]);
  const mismatch = summarizeAcademyRewardLedger({ uid: U, milestones: [receipt('academy_phase_1_complete', 30, 'ok')],
    ledgerRows: [{ reference_id: `academy_phase_1_complete_${U}`, transaction_type: 'academy_phase_1_complete', amount: 25 }] });
  assert.equal(mismatch.mismatchCount, 1);
  assert.equal(mismatch.paidDiamonds, 25, 'the ledger is the witness that was there');
});

// ─── The grader and Course 2 settle through the same rules ─────────────────

const { createAcademyGradeHandler } = loadApi('pages/api/training/academy/grade.js');
const { createAcademyRewardsHandler } = loadApi('pages/api/training/academy/rewards.js');

function gradeTestOut(db, awardFn) {
  const handler = createAcademyGradeHandler({ supabase: db, rateLimitFn: () => true, serviceRoleConfigured: true, attemptSecret: SECRET,
    getUser: async () => ({ user: { id: U } }), loadProgressSnapshotFn: async () => ({ userId: U }), safeAwardFn: awardFn });
  const questions = questionBankMod.getAssessmentQuestions('course_testout', C11.id);
  const attempt = assessmentAttemptMod.issueAssessmentAttempt({ secret: SECRET, userId: U, assessmentType: 'course_testout',
    targetId: C11.id, bankVersion: BANK, questions }).token;
  const res = makeRes();
  return handler({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { assessmentType: 'course_testout', targetId: C11.id,
    bankVersion: BANK, attempt, answers: questions.map((q) => ({ questionId: q.id, versionId: q.versionId, selectedOptionId: q.correctOptionId })) } }, res)
    .then(() => res);
}

const enrolled = () => ({ academy_enrollments: [{ user_id: U, current_phase: 1, current_day: 1, highest_unlocked_phase: 1,
  goal_track: 'live_cash', streak_days: 0, best_streak_days: 0, streak_shields: 1, last_activity_date: null }] });

test('a pass at the daily cap is earned at zero with its reason; the rewards API collects it later, once', async () => {
  const db = createDb(enrolled());
  let capped = true;
  const ledger = createAwardLedger(db, { amounts: AMOUNTS, capped: () => capped });
  const res = await gradeTestOut(db, ledger.award);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.rewardsAwarded.map((r) => [r.diamondsAwarded, r.awardReason]), [[0, 'daily_cap']]);
  assert.equal(db.state.academy_milestones[0].award_reason, 'daily_cap');
  assert.equal(db.state.diamond_transactions?.length || 0, 0);

  const rewards = createAcademyRewardsHandler({ supabase: db, rateLimitFn: () => true, serviceRoleConfigured: true,
    getUser: async () => ({ user: { id: U } }), safeAwardFn: ledger.award });
  const call = async (method, body) => { const r = makeRes(); await rewards({ method, headers: { authorization: 'Bearer t' }, body }, r); return r; };
  const owed = await call('GET');
  assert.equal(owed.statusCode, 200, JSON.stringify(owed.body));
  assert.deepEqual([owed.body.owedDiamonds, owed.body.paidDiamonds, owed.body.unpaidCount], [5, 0, 1]);
  assert.match(owed.headers['Cache-Control'], /no-store/);
  assert.equal((await call('POST', { expectedUserId: '00000000-0000-4000-8000-0000000000ff' })).body.code, 'ACADEMY_READER_ACCOUNT_CHANGED');
  assert.equal((await call('PUT')).statusCode, 405);
  const stillCapped = await call('POST', { expectedUserId: U });
  assert.deepEqual([stillCapped.body.collectedDiamonds, stillCapped.body.owedDiamonds], [0, 5]);
  capped = false;
  const collected = await call('POST', { expectedUserId: U });
  assert.deepEqual([collected.body.collectedDiamonds, collected.body.owedDiamonds, collected.body.paidDiamonds], [5, 0, 5]);
  assert.deepEqual((await call('POST', { expectedUserId: U })).body.collectedDiamonds, 0);
  assert.equal(db.state.diamond_transactions.length, 1);
  // A later pass of the same course pays nothing more.
  const again = await gradeTestOut(db, ledger.award);
  assert.ok([200, 409].includes(again.statusCode));
  assert.equal(db.state.diamond_transactions.length, 1);
  const unauth = makeRes();
  await createAcademyRewardsHandler({ supabase: db, rateLimitFn: () => true })({ method: 'GET', headers: {} }, unauth);
  assert.equal(unauth.statusCode, 401);
});

test('a duplicate answer from the ledger repairs the grader receipt instead of leaving it unpaid', async () => {
  const db = createDb({ ...enrolled(), diamond_transactions: [
    { user_id: U, reference_id: `academy_course_complete:${C11.id}:${U}`, transaction_type: 'academy_course_complete', amount: 5 }] });
  const ledger = createAwardLedger(db, { amounts: AMOUNTS });
  const res = await gradeTestOut(db, ledger.award);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(db.state.diamond_transactions.length, 1, 'never paid twice');
  assert.equal(db.state.academy_milestones[0].diamonds_awarded, 5);
  assert.equal(db.state.academy_milestones[0].award_reason, 'ledger_reconciled');
});

test('Course 2 records a cap refusal for later collection and repairs a lost receipt from the ledger', async () => {
  const reward = { actionKey: 'academy_course2_unit_complete', milestoneKey: 'academy_course2_unit_complete:c2-unit-a',
    badgeSlug: 'course2-unit-complete', badgeName: 'Course 2 Unit Quiz Passed', diamonds: 5, targetId: 'c2-unit-a' };
  const db = createDb({ academy_assessment_attempts: [{ id: 'att-1', user_id: U, passed: true }] });
  let capped = true;
  const ledger = createAwardLedger(db, { amounts: AMOUNTS, capped: () => capped });
  const first = await settleCourse2Reward(db, { uid: U, attemptId: 'att-1', reward, scorePct: 100, awardFn: ledger.award, canAward: true });
  assert.deepEqual([first.diamondsAwarded, first.awardReason], [0, 'daily_cap']);
  assert.equal(db.state.academy_milestones[0].award_reason, 'daily_cap');
  capped = false;
  const out = await collectUnpaidAcademyRewards(db, { uid: U, awardFn: ledger.award, canAward: true });
  assert.equal(out.collectedDiamonds, 5);
  // Lost receipt: the ledger paid, the receipt says zero.
  db.state.academy_milestones[0].diamonds_awarded = 0;
  db.state.academy_milestones[0].award_reason = 'pending';
  const replay = await settleCourse2Reward(db, { uid: U, attemptId: 'att-1', reward, scorePct: 100, awardFn: ledger.award, canAward: true });
  assert.equal(replay.awardReason, 'duplicate');
  assert.equal(db.state.academy_milestones[0].diamonds_awarded, 5);
  assert.equal(db.state.diamond_transactions.length, 1);
});

test('the reward card offers collection only for owed Diamonds and never shows another account’s reply', () => {
  const card = read('src/components/training/academy/AcademyDiamondRewardsCard.jsx');
  assert.match(card, /authedFetch\(ACADEMY_REWARDS_ENDPOINT/);
  assert.match(card, /if \(getAuthUser\(\)\?\.id !== userId \|\| body\?\.userId !== userId\) return;/);
  assert.match(card, /owed > 0 &&/);
  assert.match(read('pages/hub/training/academy/index.js'), /<AcademyDiamondRewardsCard [^>]*userId=\{authUser\?\.id \|\| null\}/);
  assert.match(read('pages/api/training/academy/progress.js'), /select\('milestone_key, badge_slug, diamonds_awarded, award_reason, awarded_at'\)/);
  const route = read('pages/api/training/academy/rewards.js');
  for (const helper of ['withTiming(res)', 'applyRateLimit', 'getServerUserWithFallback', 'reportApiError', "'private, no-store'"]) {
    assert.ok(route.includes(helper), `rewards route uses ${helper}`);
  }
  assert.doesNotMatch(route, /from\('diamond_transactions'\)\.(insert|update|upsert)/, 'the route never writes a wallet row');
  assert.doesNotMatch(read('src/lib/academy/academyRewardLedger.server.mjs'), /diamond_transactions'\)[\s\S]{0,80}\.(insert|upsert|update)\(/);
  assert.equal(ACADEMY_BONUS_REWARDS.courseComplete.diamonds, AMOUNTS.academy_course_complete);
});
