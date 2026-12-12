/**
 * POKER ACADEMY: WHICH MILESTONE PAYS WHAT, AND UNDER WHICH LEDGER REFERENCE
 * ===========================================================================
 * Pure and client-safe. Every Academy Diamond reward is one academy_milestones
 * row (the receipt) and at most one diamond_transactions row (the payment),
 * joined by a deterministic ledger reference. This module is the single map
 * from a milestone key to its catalog action key, its catalog amount and that
 * reference, so the grader, the collector and the reward card agree:
 *
 *   academy_phase_<n>_complete, academy_zero_to_hero_graduate
 *                                       reference '<key>_<user>'
 *   academy_course_complete:<course>    reference '<key>:<user>'
 *   academy_perfect_score:<exam>        reference '<key>:<user>'
 *   academy_course2_unit_complete:<u>   reference '<key>:<user>'
 *   academy_course2_final_complete:c2-final
 *                                       reference '<key>:<user>'
 *   academy_felt_lab_champion           reference '<key>:<user>'
 *   academy_first_week_day:day-<n>      reference '<key>:<user>'  (graduates,
 *                                       First Week At The Tables, 5 a day,
 *                                       at most one day per Chicago date)
 *
 * Amounts here are for display; award_diamonds_v2 resolves the paid amount
 * from diamond_reward_catalog on the server. All Academy action keys
 * (`academy_*`) are pinned to flat 1x in public.award_diamonds_v2 and are
 * never multiplied by an account's Diamond multiplier (max lifetime total:
 * 590 Diamonds / $5.90 USD across Course 1, Course 2, and First Week).
 * ===========================================================================
 */

/** Academy rewards always pay flat 1x (exempt from account Diamond multipliers). */
export const ACADEMY_REWARD_MULTIPLIER = 1;
/** Maximum lifetime Academy Diamonds per learner (485 Course 1 + 70 Course 2 + 35 First Week). */
export const ACADEMY_MAX_LIFETIME_DIAMONDS = 590;

import {
  ACADEMY_BONUS_REWARDS,
  ACADEMY_PHASES,
  CAPSTONE_EXAM,
  getCourseById,
} from '../../content/academy/curriculum.js';

// Course 2's reward keys, kept here so the Academy home bundle does not load
// the Course 2 curriculum. __tests__/academy-reward-ledger.test.mjs pins them
// to COURSE2_REWARDS and COURSE2_UNIT_QUIZ_PATTERN in course2Curriculum.mjs.
export const COURSE2_REWARD_KEYS = Object.freeze({
  unitQuiz: Object.freeze({ actionKey: 'academy_course2_unit_complete', diamonds: 5, targetPattern: /^c2-unit-[a-d]$/ }),
  finalExam: Object.freeze({ actionKey: 'academy_course2_final_complete', diamonds: 50, targetPattern: /^c2-final$/ }),
});

// The graduate First Week At The Tables plan (src/content/academy/firstWeekPlan.mjs).
// Outside the Course 1 ladder total: it is earned after graduation.
export const FIRST_WEEK_REWARD_KEY = Object.freeze({ actionKey: 'academy_first_week_day', diamonds: 5, targetPattern: /^day-[1-7]$/ });

/**
 * Receipt reasons that never represent an earned payment: the legacy Felt Lab
 * mastery badge was written by the client-scored lab path, before the
 * server-graded Champion Run existed, so it is a badge, not a Diamond claim.
 */
export const ACADEMY_BADGE_ONLY_REASONS = Object.freeze(['mastery_badge_only']);

/**
 * Reasons that say the ledger already holds this reward's payment even though
 * the receipt row still records zero (a lost receipt update). The collector
 * copies the ledger amount onto the receipt; nothing is paid again.
 */
export const ACADEMY_PAID_ELSEWHERE_REASONS = Object.freeze(['duplicate', 'already_claimed', 'already_awarded', 'ledger_reconciled']);

const PHASE_KEYS = new Map([
  ...ACADEMY_PHASES.map((phase) => [phase.rewardActionKey, { diamonds: phase.rewardDiamonds, targetId: phase.examId }]),
  [CAPSTONE_EXAM.rewardActionKey, { diamonds: CAPSTONE_EXAM.rewardDiamonds, targetId: CAPSTONE_EXAM.id }],
]);
const PERFECT_TARGETS = new Set([...ACADEMY_PHASES.map((phase) => phase.examId), CAPSTONE_EXAM.id]);

/**
 * { milestoneKey, actionKey, targetId, diamonds, referenceStyle } for a paying
 * Academy milestone key, or null for anything else.
 */
export function academyRewardSource(milestoneKey) {
  const key = typeof milestoneKey === 'string' ? milestoneKey : '';
  const phase = PHASE_KEYS.get(key);
  if (phase) return { milestoneKey: key, actionKey: key, targetId: phase.targetId, diamonds: phase.diamonds, referenceStyle: 'underscore' };
  if (key === ACADEMY_BONUS_REWARDS.feltLabChampion.actionKey) {
    return { milestoneKey: key, actionKey: key, targetId: 'felt-lab', diamonds: ACADEMY_BONUS_REWARDS.feltLabChampion.diamonds, referenceStyle: 'colon' };
  }
  const at = key.indexOf(':');
  if (at <= 0) return null;
  const prefix = key.slice(0, at);
  const targetId = key.slice(at + 1);
  if (prefix === ACADEMY_BONUS_REWARDS.courseComplete.actionKey && getCourseById(targetId)) {
    return { milestoneKey: key, actionKey: prefix, targetId, diamonds: ACADEMY_BONUS_REWARDS.courseComplete.diamonds, referenceStyle: 'colon' };
  }
  if (prefix === ACADEMY_BONUS_REWARDS.perfectExam.actionKey && PERFECT_TARGETS.has(targetId)) {
    return { milestoneKey: key, actionKey: prefix, targetId, diamonds: ACADEMY_BONUS_REWARDS.perfectExam.diamonds, referenceStyle: 'colon' };
  }
  for (const reward of [...Object.values(COURSE2_REWARD_KEYS), FIRST_WEEK_REWARD_KEY]) {
    if (prefix === reward.actionKey && reward.targetPattern.test(targetId)) {
      return { milestoneKey: key, actionKey: reward.actionKey, targetId, diamonds: reward.diamonds, referenceStyle: 'colon' };
    }
  }
  return null;
}

/** The ledger reference that pays this milestone for this learner, once ever. */
export function academyRewardReference(milestoneKey, userId) {
  const source = academyRewardSource(milestoneKey);
  if (!source || typeof userId !== 'string' || !userId) return null;
  return source.referenceStyle === 'underscore' ? `${source.milestoneKey}_${userId}` : `${source.milestoneKey}:${userId}`;
}

/**
 * A receipt row the collector must settle: a paying key with zero Diamonds
 * recorded that is not a badge-only row. Refusals at the daily cap, the
 * action limit, the platform budget or an outage leave the reward earned.
 */
export function isUnsettledAcademyReward(row) {
  if (!row || !academyRewardSource(row.milestone_key)) return false;
  if (Math.max(0, Number(row.diamonds_awarded) || 0) > 0) return false;
  return !ACADEMY_BADGE_ONLY_REASONS.includes(String(row.award_reason ?? 'pending'));
}

/**
 * Earned and still owed to the learner. Rows without award_reason (the
 * progress read omits it) count as owed unless they are badge-only.
 */
export function isUnpaidAcademyReward(row) {
  return isUnsettledAcademyReward(row) && !ACADEMY_PAID_ELSEWHERE_REASONS.includes(String(row.award_reason ?? 'pending'));
}

/** Display summary of owed rewards, from receipt rows. */
export function unpaidAcademyRewards(rows) {
  const seen = new Set();
  const owed = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!isUnpaidAcademyReward(row) || seen.has(row.milestone_key)) continue;
    seen.add(row.milestone_key);
    const source = academyRewardSource(row.milestone_key);
    owed.push({ milestoneKey: row.milestone_key, diamonds: source.diamonds, reason: row.award_reason ?? 'pending' });
  }
  return { rewards: owed, diamonds: owed.reduce((sum, item) => sum + item.diamonds, 0) };
}
/** What the reward card says after a collection request, from the server's answer. */
export function collectionMessage(body) {
  const collected = Math.max(0, Number(body?.collectedDiamonds) || 0);
  const owed = Math.max(0, Number(body?.owedDiamonds) || 0);
  if (collected > 0 && owed > 0) return `+${collected} Diamonds Collected. ${owed} More Wait For Tomorrow's Limit.`;
  if (collected > 0) return `+${collected} Diamonds Collected.`;
  if (owed > 0) return `Today's Diamond Limit Is Reached. Your ${owed} Diamonds Stay Earned; Collect Them Tomorrow.`;
  return 'Every Earned Diamond Is Already Paid.';
}

