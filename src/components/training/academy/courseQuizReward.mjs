// What a course quiz pays, shown before the learner starts. The amount always
// comes from ACADEMY_BONUS_REWARDS (the server pays from the same definition
// through award_diamonds_v2); this module only decides what to display.
import { ACADEMY_BONUS_REWARDS } from '../../../content/academy/curriculum.js';

export function courseQuizMilestoneKey(courseId) {
  return `${ACADEMY_BONUS_REWARDS.courseComplete.actionKey}:${courseId}`;
}

/**
 * @returns {{ state: 'guest'|'available'|'earned', diamonds: number, label: string, note: string }}
 */
export function courseQuizRewardState({ courseId, signedIn, milestones } = {}) {
  const diamonds = ACADEMY_BONUS_REWARDS.courseComplete.diamonds;
  const amount = `+${diamonds} Diamonds`;
  if (!signedIn) return { state: 'guest', diamonds, label: amount, note: 'Sign In To Earn' };
  const key = courseQuizMilestoneKey(courseId);
  const earned = Array.isArray(milestones)
    && milestones.some((row) => String(row?.milestone_key || '').trim().toLowerCase() === key.toLowerCase());
  if (earned) return { state: 'earned', diamonds, label: 'Earned', note: '' };
  return { state: 'available', diamonds, label: amount, note: '' };
}
