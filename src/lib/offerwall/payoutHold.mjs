/** STUB for branch claude/earn-feed-guidance. Lane A owns this file; its version replaces it at merge. */
export const HOLD_THRESHOLD_DIAMONDS = 5000;
export const HOLD_DAYS = 7;

/** Days a single payment of this size is held. 0 means it is paid at once. */
export function holdDaysFor(diamonds) {
  return Number(diamonds) >= HOLD_THRESHOLD_DIAMONDS ? HOLD_DAYS : 0;
}

export async function releaseDueHolds() {
  return { released: 0 };
}
