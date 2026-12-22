// Words for the refusals a host can meet while scheduling. The database raises
// a code as the message, and a unique index answers with its own name; neither
// belongs on a screen.
import { trustErrorMessage } from './trustMessages.mjs';

const ONE_GAME_PER_DATE = 'uq_commander_home_games_one_active_per_group_per_date';
const DATE_TAKEN = 'This Group Already Has A Game On That Date. Choose Another Date Or Open The Existing Game.';
const PAST = 'That Date Has Passed. Choose A Current Or Future Date.';
const REASONS = Object.freeze({
  DATE_CONFLICT: DATE_TAKEN,
  DATE_ALREADY_SCHEDULED: DATE_TAKEN,
  PAST_DATE: PAST,
  PAST_SCHEDULED_DATE: PAST,
  GAME_SCHEDULE_PAST: PAST,
  DATE_MUST_BE_FUTURE: PAST,
  SCHEDULE_REQUIRED: 'Choose A Date And A Start Time.',
  AUTH_REQUIRED: 'Sign In Again To Continue.',
  UNAUTHORIZED: 'Sign In Again To Continue.',
  NOT_GROUP_STAFF: 'Only The Host Or A Co-Host Can Do This.',
  NOT_AUTHORIZED: 'Only The Host Or A Co-Host Can Do This.',
  NOT_AUTHORIZED_TO_CANCEL: 'Only The Host Or A Co-Host Can Cancel This.',
  GROUP_NOT_FOUND: 'This Group Is No Longer Available.',
  GROUP_NOT_ACTIVE: 'This Group Is Not Active.',
  GAME_NOT_FOUND: 'This Game Is No Longer Available.',
  TOURNAMENT_NOT_FOUND: 'This Tournament Is No Longer Available.',
  NOT_A_TOURNAMENT: 'This Game Is Not A Tournament.',
  TOURNAMENT_FINAL: 'A Finished Or Cancelled Tournament Cannot Be Changed.',
  GAME_ALREADY_FINAL: 'A Finished Or Cancelled Game Cannot Be Changed.',
  GAME_SCHEDULE_LOCKED: 'The Schedule Cannot Change After The Game Starts.',
  NAME_REQUIRED: 'Name Is Required.',
  INVALID_NAME: 'Check The Name.',
  NAME_TOO_LONG: 'Name Must Be 120 Characters Or Less.',
  DESCRIPTION_TOO_LONG: 'The Description Is Too Long.',
  INVALID_BUY_IN: 'Check The Buy-In.',
  BUY_IN_TOO_LARGE: 'The Buy-In Is Too Large.',
  INVALID_STARTING_STACK: 'Check The Starting Stack.',
  INVALID_STRUCTURE: 'Choose A Structure.',
  INVALID_ENTRIES_CAP: 'Check The Entries Cap.',
});

export function hostErrorMessage(error, fallback) {
  const parts = typeof error === 'string'
    ? [error]
    : [error?.code, error?.message, typeof error?.error === 'string' ? error.error : error?.error?.message, error?.details]
      .filter((part) => typeof part === 'string');
  if (parts.some((part) => part.includes(ONE_GAME_PER_DATE))) return DATE_TAKEN;
  for (const part of parts) {
    const known = REASONS[part.trim().split(/[\s:]/)[0]];
    if (known) return known;
  }
  const trust = trustErrorMessage(error);
  if (trust) return trust;
  const said = typeof error === 'string' ? error : (typeof error?.error === 'string' ? error.error : error?.error?.message || error?.message);
  // A bare code or database text is not a sentence for a host.
  if (typeof said !== 'string' || !said.trim() || /^[A-Z0-9_]+$/.test(said.trim()) || /violates|constraint|relation "|schema cache|function public/i.test(said)) return fallback;
  return said;
}
