/**
 * POKER ACADEMY: FIRST WEEK AT THE TABLES (public plan, client-safe)
 * ===========================================================================
 * Seven days for a Course 1 graduate, shown on the Academy home after
 * graduation once Play Within Your Limits is saved. One goal per day, one
 * hand to review (its answer key lives only in firstWeekHands.server.mjs),
 * and 5 Diamonds per completed day.
 *
 * REWARD RULES (decided 2026-12-11, enforced by the server and the database):
 *   - Paid only through award_diamonds_v2 under the reference
 *     'academy_first_week_day:day-<n>:<user>', so each day pays once, ever.
 *   - Days complete in order, and at most one day per America/Chicago
 *     calendar day (UNIQUE (user_id, completed_on)), so the week takes seven
 *     days and the most it can ever pay is 7 x 5 = 35 Diamonds.
 *   - Only a graduate with saved limits can complete a day. The Diamonds are
 *     for doing the day (goal confirmed and hand reviewed), not for getting
 *     the hand right: a wrong answer still teaches, and the explanation shows.
 * ===========================================================================
 */

export const FIRST_WEEK_DAYS = 7;
export const FIRST_WEEK_DAY_DIAMONDS = 5;
export const FIRST_WEEK_REWARD_ACTION_KEY = 'academy_first_week_day';

/** Each day's goal and the lesson topic it rests on. */
export const FIRST_WEEK_PLAN = Object.freeze([
  Object.freeze({ day: 1, title: 'Sit Down With A Plan', topic: 'first-real-session',
    goal: 'Play one short session at the lowest stakes with the time limit and loss limit you saved. Leave when either one is reached.' }),
  Object.freeze({ day: 2, title: 'Fold Weak Hands Early', topic: 'fold-and-wait',
    goal: 'Fold every weak hand from the first seats after the big blind. Count how many hands you folded before the flop.' }),
  Object.freeze({ day: 3, title: 'Raise, Do Not Limp', topic: 'be-first-to-raise',
    goal: 'When everyone folds to you and you want to play, raise instead of just calling the big blind.' }),
  Object.freeze({ day: 4, title: 'Price Every Call', topic: 'price-of-a-call',
    goal: 'Before every call on the turn or river, say the price to yourself: what you must call, and how big the pot will be.' }),
  Object.freeze({ day: 5, title: 'Bet Your Good Hands', topic: 'frequent-callers',
    goal: 'When you have a strong hand against a player who calls a lot, bet for value instead of checking.' }),
  Object.freeze({ day: 6, title: 'Respect Big Raises', topic: 'big-raise-reconsider',
    goal: 'When a quiet player suddenly raises big and you hold one pair, slow down and consider folding.' }),
  Object.freeze({ day: 7, title: 'Review By Decisions', topic: 'review-the-decision',
    goal: 'Write down two hands from this week and grade each by the decision you made, not by whether you won.' }),
]);

/** { days: 7, perDay: 5, total: 35 }: the most the whole plan can pay one learner. */
export function firstWeekDiamondRewardTotal() {
  return { days: FIRST_WEEK_DAYS, perDay: FIRST_WEEK_DAY_DIAMONDS, total: FIRST_WEEK_DAYS * FIRST_WEEK_DAY_DIAMONDS };
}

export function firstWeekDay(day) {
  return FIRST_WEEK_PLAN.find((entry) => entry.day === Number(day)) || null;
}
