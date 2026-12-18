// Friendly words for the Home Games trust and safety refusals raised by the
// database (migration 20261217183046_home_game_trust_safety.sql). The database
// raises the code as the error message and, for RATE_LIMITED, names the limit
// in the error details ('join', 'invitation', 'announcement', 'report').

export const TRUST_CODES = Object.freeze([
  'HOST_TERMS_REQUIRED', 'AGE_CONFIRMATION_REQUIRED', 'LISTING_TEXT_NOT_ALLOWED', 'RATE_LIMITED',
  'TERMS_VERSION_STALE', 'TERMS_KIND_UNKNOWN', 'REPORT_UNAVAILABLE', 'OWN_GROUP', 'INVALID_REPORT',
  // Round three (2026-12-18).
  'HOST_VERIFICATION_REQUIRED', 'AGE_REVIEW_PENDING', 'FEATURE_PAUSED', 'NOT_A_COHOST', 'RATING_CLOSED',
]);

const LIMITS = Object.freeze({
  join: 'You Have Sent The Most Join Requests Allowed Today. Try Again Tomorrow.',
  invitation: 'You Have Created The Most Invitation Links Allowed Today. Try Again Tomorrow.',
  announcement: 'This Group Has Sent The Most Announcements Allowed Today. Try Again Tomorrow.',
  report: 'You Have Sent The Most Reports Allowed Today. Our Team Is Reviewing Them.',
});

const MESSAGES = Object.freeze({
  HOST_TERMS_REQUIRED: 'Accept The Home Game Host Terms Before Creating A Group.',
  AGE_CONFIRMATION_REQUIRED: 'Confirm You Are At Least 21, Or The Legal Age For Poker Where You Live, Before Requesting A Seat.',
  LISTING_TEXT_NOT_ALLOWED: 'Hosts Cannot Take A Rake, House Cut Or Any Fee For Hosting. Remove That Wording And Save Again.',
  RATE_LIMITED: 'Too Many Requests Right Now. Try Again Later.',
  TERMS_VERSION_STALE: 'The Terms Were Updated. Reload The Page To Read The Current Version.',
  TERMS_KIND_UNKNOWN: 'These Terms Could Not Be Recorded. Reload The Page And Try Again.',
  REPORT_UNAVAILABLE: 'This Home Game Can No Longer Be Reported.',
  OWN_GROUP: 'You Cannot Report Your Own Home Game.',
  INVALID_REPORT: 'Choose A Reason And Keep The Note Under 500 Characters.',
  HOST_VERIFICATION_REQUIRED: 'Verify Your Phone Number To List Your Game In Poker Near Me. Private Games Do Not Need It.',
  AGE_REVIEW_PENDING: 'A Host Asked Us To Confirm Your Age. Our Team Will Review It Shortly, And You Can Join Games Again After That.',
  FEATURE_PAUSED: 'This Is Paused For A Moment While We Check Something. Try Again Soon.',
  NOT_A_COHOST: 'Choose A Co-Host Of This Group. Make Them A Co-Host First.',
  RATING_CLOSED: 'Ratings Close Seven Days After The Game.',
});

function textOf(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return [value.code, value.message, value.error, value.details, value.hint]
    .map(part => (typeof part === 'string' ? part : (part && typeof part === 'object' ? textOf(part) : '')))
    .join(' ');
}

// Finds a trust code in a Supabase error, an API body ({ error, code }) or a
// plain string. Returns null when none is present.
export function trustErrorCode(error) {
  const text = textOf(error);
  return TRUST_CODES.find(code => text.includes(code)) || null;
}

// The message to show, or null when the error is not a trust refusal.
export function trustErrorMessage(error) {
  const code = trustErrorCode(error);
  if (!code) return null;
  if (code === 'RATE_LIMITED') {
    const text = textOf(error);
    const kind = Object.keys(LIMITS).find(name => new RegExp(`\\b${name}\\b`).test(text));
    if (kind) return LIMITS[kind];
    const hint = typeof error === 'object' && error ? error.hint : null;
    return typeof hint === 'string' && hint.trim() ? hint.trim() : MESSAGES.RATE_LIMITED;
  }
  if (code === 'LISTING_TEXT_NOT_ALLOWED') {
    const detail = typeof error === 'object' && error ? (error.details || error.detail) : null;
    return typeof detail === 'string' && detail.startsWith('Remove ') ? detail : MESSAGES[code];
  }
  return MESSAGES[code];
}

export const REPORT_TOPICS = Object.freeze([
  Object.freeze({ value: 'rake', label: 'Host Takes A Rake Or Fee' }),
  Object.freeze({ value: 'safety', label: 'Safety Concern' }),
  Object.freeze({ value: 'underage', label: 'Underage Players' }),
  Object.freeze({ value: 'harassment', label: 'Harassment' }),
  Object.freeze({ value: 'misleading', label: 'Misleading Listing' }),
  Object.freeze({ value: 'spam', label: 'Spam' }),
  Object.freeze({ value: 'other', label: 'Something Else' }),
]);
export const REPORT_NOTE_MAX = 500;
