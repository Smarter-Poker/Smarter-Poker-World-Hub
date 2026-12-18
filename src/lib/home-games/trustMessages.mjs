// Friendly words for the Home Games trust and safety refusals raised by the
// database (migration 20261217183046_home_game_trust_safety.sql). The database
// raises the code as the error message and, for RATE_LIMITED, names the limit
// in the error details ('join', 'invitation', 'announcement', 'report').

export const TRUST_CODES = Object.freeze([
  'HOST_TERMS_REQUIRED', 'AGE_CONFIRMATION_REQUIRED', 'LISTING_TEXT_NOT_ALLOWED', 'RATE_LIMITED',
  'TERMS_VERSION_STALE', 'TERMS_KIND_UNKNOWN', 'REPORT_UNAVAILABLE', 'OWN_GROUP', 'INVALID_REPORT',
  'ONBOARDING_REQUIRED', 'FEATURE_PAUSED', 'HOST_VERIFICATION_REQUIRED', 'AGE_REVIEW_PENDING',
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
  // The older onboarding gate; a current age or host terms acceptance satisfies it.
  ONBOARDING_REQUIRED: 'Confirm You Are At Least 21, Or The Legal Age For Poker Where You Live, To Use Home Games.',
  // A Home Games feature staff paused from the operations page (hg_feature_switches).
  FEATURE_PAUSED: 'This Feature Is Paused For A Moment While We Fix Something. Try Again Later.',
  HOST_VERIFICATION_REQUIRED: 'Verify Your Phone Number To List Your Game In Poker Near Me.',
  AGE_REVIEW_PENDING: 'Your Account Is Being Reviewed. You Can Join New Home Games Once The Review Is Done.',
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
