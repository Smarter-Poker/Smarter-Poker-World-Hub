/**
 * Lessons that have a matching hand in the Felt Lab practice packs.
 * Kept apart from the pack data so a lesson page can offer the link
 * without downloading the hands. A test keeps this list equal to the
 * keys of LESSON_SPOT_MAP in feltLabPracticePacks.js. Both are keyed by
 * lesson topic (lessonRegistry.mjs), so a spot follows its lesson's slot.
 */
import { slotIdsForTopics } from '../../../../content/academy/lessonRegistry.mjs';

export const FELT_LAB_SPOT_TOPICS = Object.freeze([
  'find-your-seat',
  'play-from-the-button',
  'name-the-first-bets',
  'call-with-one-chip',
  'bet-in-one-motion',
  'say-what-you-mean',
  'let-each-player-decide',
  'ask-for-a-ruling',
  'before-your-first-visit',
  'stack-and-count-chips',
  'optional-rules',
  'second-best-pair',
  'be-first-to-raise',
  'count-helpful-cards',
  'beyond-one-result',
  'several-opponents',
  'bluff-with-a-draw',
  'tournament-stack',
  'short-stack',
  'money-bubble',
]);

export const FELT_LAB_SPOT_LESSON_IDS = Object.freeze(slotIdsForTopics(FELT_LAB_SPOT_TOPICS));

export function lessonHasFeltSpot(lessonId) {
  return FELT_LAB_SPOT_LESSON_IDS.includes(String(lessonId || '').trim().toLowerCase());
}
