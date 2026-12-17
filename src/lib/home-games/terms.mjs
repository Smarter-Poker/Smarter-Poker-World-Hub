// Home Game host terms and player age confirmation.
//
// The database is the authority: smarter_private.hg_terms_version(kind) in
// supabase/migrations/20261217152914_home_game_trust_safety.sql defines the
// current versions, hg_accept_terms(p_kind, p_version) records an acceptance,
// and triggers refuse a new group (HOST_TERMS_REQUIRED) or a join request
// (AGE_CONFIRMATION_REQUIRED) without the current version. The numbers below
// must match that function; __tests__/home-game-trust-terms.test.mjs reads both.
// Raising a version here without a migration that raises it there (or the
// reverse) makes every acceptance fail with TERMS_VERSION_STALE.

export const HOST_TERMS_VERSION = 1;
export const PLAYER_AGE_VERSION = 1;

export const HOST_TERMS_TITLE = 'Home Game Host Terms';

// Each entry is one heading and its plain-language rule, shown in the setup
// wizard before the host can create a group.
export const HOST_TERMS = Object.freeze([
  Object.freeze({
    heading: 'No Rake Or Fees',
    text: 'You may not take a rake, house cut, seat fee, time charge or any other payment for hosting. Every chip in play belongs to the players.',
  }),
  Object.freeze({
    heading: 'Follow Local Law',
    text: 'Your game must comply with the laws where it is played. You are responsible for knowing those laws.',
  }),
  Object.freeze({
    heading: 'Players Must Be Of Legal Age',
    text: 'Every player must be at least 21, or the legal age for poker where the game is played, whichever is higher.',
  }),
  Object.freeze({
    heading: 'You Are Responsible For The Venue',
    text: 'You are responsible for the place you host, including its safety and who you let in.',
  }),
  Object.freeze({
    heading: 'Smarter.Poker Does Not Handle Money',
    text: 'Smarter.Poker does not hold, collect, transfer or settle money for home games. Buy-ins and payouts stay between the players.',
  }),
]);

export const HOST_TERMS_AGREEMENT = 'I Have Read And Agree To The Home Game Host Terms';

export const PLAYER_AGE_TITLE = 'Confirm Your Age';
export const PLAYER_AGE_STATEMENT = 'I Am At Least 21, Or The Legal Age For Poker Where I Live, Whichever Is Higher';
export const PLAYER_AGE_TERMS = Object.freeze([PLAYER_AGE_STATEMENT]);

const VERSIONS = Object.freeze({ host: HOST_TERMS_VERSION, player_age: PLAYER_AGE_VERSION });

export function termsVersion(kind) {
  return Object.prototype.hasOwnProperty.call(VERSIONS, kind) ? VERSIONS[kind] : null;
}

// Records the acceptance through the database RPC. Resolves to the stored
// acceptance, or throws an Error whose `code` is the database error text
// (AUTH_REQUIRED, TERMS_KIND_UNKNOWN, TERMS_VERSION_STALE) so callers can show
// trustErrorMessage(code).
export async function acceptHomeGameTerms(supabase, kind) {
  const version = termsVersion(kind);
  if (!version) throw Object.assign(new Error('Unknown terms'), { code: 'TERMS_KIND_UNKNOWN' });
  const { data, error } = await supabase.rpc('hg_accept_terms', { p_kind: kind, p_version: version });
  if (error) throw Object.assign(new Error(error.message || 'Terms not recorded'), { code: error.message || 'TERMS_NOT_RECORDED' });
  if (!data || data.accepted !== true) throw Object.assign(new Error('Terms not recorded'), { code: 'TERMS_NOT_RECORDED' });
  return data;
}

// True when the signed-in user already accepted the current version. The
// table's row-level policy returns only the caller's own rows.
export async function hasAcceptedHomeGameTerms(supabase, kind) {
  const version = termsVersion(kind);
  if (!version) return false;
  const { data, error } = await supabase.from('hg_terms_acceptance').select('version')
    .eq('kind', kind).eq('version', version).limit(1);
  if (error) return false;
  return Array.isArray(data) && data.length > 0;
}

// Called before any join request. Records the confirmation when the player
// ticked the box; refuses with AGE_CONFIRMATION_REQUIRED when they did not
// and have never confirmed. The database refuses the request either way.
export async function ensurePlayerAge(supabase, confirmed) {
  if (confirmed) return acceptHomeGameTerms(supabase, 'player_age');
  if (await hasAcceptedHomeGameTerms(supabase, 'player_age')) return { accepted: true, kind: 'player_age', version: PLAYER_AGE_VERSION };
  throw Object.assign(new Error('AGE_CONFIRMATION_REQUIRED'), { code: 'AGE_CONFIRMATION_REQUIRED' });
}
