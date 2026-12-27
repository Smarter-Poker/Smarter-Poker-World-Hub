/**
 * How long a large partner reward is held before it is credited.
 *
 * Partners take a reward back days after they report it. fn_offerwall_settle
 * applies the same two numbers in the database. This file imports nothing, so a
 * page may import it; payoutHold.mjs is for the server.
 */
export const HOLD_THRESHOLD_DIAMONDS = 5000;
export const HOLD_DAYS = 7;

/** Days a reward of this size is held. 0 means it is credited at once. */
export function holdDaysFor(diamonds) {
  return Number(diamonds) >= HOLD_THRESHOLD_DIAMONDS ? HOLD_DAYS : 0;
}
