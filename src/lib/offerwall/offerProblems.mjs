/**
 * What a player can say is wrong with a task. The page shows these and the server
 * accepts no others, so a report always says something (2026-12-31: one tap filed
 * a ticket that said only "The Player Reported A Problem With This Offer").
 */
export const OFFER_PROBLEMS = Object.freeze([
  { id: 'wont_open', label: "It Won't Open" },
  { id: 'not_paid', label: "I Did It And Wasn't Paid" },
  { id: 'wrong_reward', label: 'The Reward Is Wrong' },
  { id: 'wrong_steps', label: "The Steps Don't Match" },
  { id: 'other', label: 'Something Else' },
]);

export const OFFER_PROBLEM_NOTE_MAX = 500;
export const SAY_WHAT_WENT_WRONG = 'Choose What Went Wrong, Then Send Your Report.';
export const SAY_IT_IN_WORDS = 'Write What Went Wrong, Then Send Your Report.';

/** '' when the report can be sent, otherwise what the player still has to do. */
export function problemMissing({ reason, note } = {}) {
  if (!OFFER_PROBLEMS.some((row) => row.id === reason)) return SAY_WHAT_WENT_WRONG;
  return reason === 'other' && !String(note || '').trim() ? SAY_IT_IN_WORDS : '';
}

export function problemLabel(reason) {
  return OFFER_PROBLEMS.find((row) => row.id === reason)?.label || '';
}

/** The page a report came from, from the browser's own Referer. Named pages only. */
export function reportedFrom(referer) {
  let path = '';
  try {
    path = new URL(String(referer || '')).pathname;
  } catch {
    return 'Not Known';
  }
  if (path.startsWith('/hub/club-arena')) return 'Club Arena Micro Tasks';
  if (path.startsWith('/hub/')) return 'World Hub Earn Diamonds';
  return 'Not Known';
}
