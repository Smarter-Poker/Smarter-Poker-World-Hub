/**
 * THE PRINTABLE FIRST SESSION CARD (2026-12-09)
 *
 * Everything /hub/training/academy/first-session-card prints, built from its
 * sources so the card can never disagree with the course:
 *   - the session plan from lesson 5-4-5 (Play Your First Real Session),
 *   - the hand checklist from lesson 5-4-1 (Use a Hand Checklist),
 *   - the pot-odds quick numbers from src/lib/learn/pokerMath.js.
 * __tests__/academy-first-session-card.test.mjs pins all three.
 */

import { PHASE_5_LESSONS } from '../../content/academy/phases/phase5.js';
import { lessonIdForTopic } from '../../content/academy/lessonRegistry.mjs';
import { pct, requiredEquity } from '../learn/pokerMath.js';

export const FIRST_SESSION_CARD_PATH = '/hub/training/academy/first-session-card';

/** The plan lines a learner fills in by hand before the session. */
export const FIRST_SESSION_PLAN_FIELDS = Object.freeze([
  Object.freeze({ id: 'budget', label: 'Budget I Can Afford To Lose', hint: 'Never money meant for rent, bills, food or savings.' }),
  Object.freeze({ id: 'stakes', label: 'Game And Stakes', hint: 'The smallest game available, where one buy-in is a small part of the budget.' }),
  Object.freeze({ id: 'stop-time', label: 'Stop Time', hint: 'Leave at this time, whatever just happened.' }),
  Object.freeze({ id: 'stop-loss', label: 'Stop-Loss', hint: 'For example one or two buy-ins. Reach it and the session is over.' }),
  Object.freeze({ id: 'focus', label: 'One Focus', hint: 'One skill only, such as folding weak hands from early seats.' }),
]);

/**
 * Pot-odds quick numbers: bet size as a fraction of the pot, and the share of
 * the time a call must win to break even (bet / (pot + 2 * bet)).
 */
export const POT_ODDS_BET_SIZES = Object.freeze([
  Object.freeze({ label: 'Quarter Pot', bet: 1, pot: 4 }),
  Object.freeze({ label: 'One-Third Pot', bet: 1, pot: 3 }),
  Object.freeze({ label: 'Half Pot', bet: 1, pot: 2 }),
  Object.freeze({ label: 'Two-Thirds Pot', bet: 2, pot: 3 }),
  Object.freeze({ label: 'Three-Quarters Pot', bet: 3, pot: 4 }),
  Object.freeze({ label: 'Pot', bet: 1, pot: 1 }),
  Object.freeze({ label: 'Twice The Pot', bet: 2, pot: 1 }),
]);

export function firstSessionPotOdds() {
  return POT_ODDS_BET_SIZES.map(({ label, bet, pot }) => ({ label, need: pct(requiredEquity(bet, pot)) }));
}

/** The hand checklist lesson, section by section, exactly as the lesson teaches it. Its text lives in the phase 5 volume wherever the registry places it. */
export function firstSessionChecklist() {
  const lesson = PHASE_5_LESSONS[lessonIdForTopic('hand-checklist')];
  return (lesson?.sections || [])
    .filter((section) => Array.isArray(section.bullets) && section.bullets.length > 0)
    .map((section) => ({ heading: section.heading, items: [...section.bullets] }));
}

export function buildFirstSessionCard() {
  return {
    plan: FIRST_SESSION_PLAN_FIELDS.map((field) => ({ ...field })),
    checklist: firstSessionChecklist(),
    potOdds: firstSessionPotOdds(),
  };
}
