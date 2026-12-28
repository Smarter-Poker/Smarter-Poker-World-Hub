/**
 * Owner Independent / Non-Club New User Alert
 * ============================================================================
 * Owner policy update (2026-12-28):
 *   - Real-time push/bell/email alerts for general Smarter.Poker signups are
 *     disabled. Only KINGS CLUB joins send real-time push notifications.
 *   - Instead, the owner receives ONE end-of-day notification (and summary
 *     email) at 11:00 PM Central via `ownerEndOfDaySignupSummary.mjs` showing
 *     daily signup totals and every player who signed up for Smarter.Poker but
 *     did not join KINGS CLUB.
 *
 * Eligibility helpers (`isRealHumanSignup`, `isIndependentNonClubUser`,
 * `isOwnerSignupAlertEligible`, `buildOwnerAlertSummary`,
 * `isUnfinishedSocialSignup`) remain exported for shared attribution,
 * reminders, and end-of-day reporting. Never throws.
 */

import { classifySignupChannel } from './attributionSummary.mjs';
import { isPlaceholderPlayerUsername } from '../signupAvatars.mjs';

export const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
export const OWNER_PLAYER_NUMBER = '1';
export const OWNER_CLUB_INVITE_CODE = 'ZG9YGMZ';
const BASIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanLower(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function getUserMeta(user) {
  if (!user || typeof user !== 'object') return {};
  const raw = user.raw_user_meta_data && typeof user.raw_user_meta_data === 'object' ? user.raw_user_meta_data : {};
  const um = user.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {};
  return { ...raw, ...um };
}

const OAUTH_PROVIDERS_ALLOWING_EMPTY_EMAIL = new Set(['facebook', 'apple', 'google']);

export function isRealHumanSignup(user, profile = null) {
  if (!user || typeof user !== 'object') return false;
  if (profile?.is_horse === true) return false;
  const meta = getUserMeta(user);
  if (meta.is_horse === true || String(meta.is_horse || '').toLowerCase() === 'true') return false;
  if (meta.is_signup_probe === true || meta.synthetic_probe === true || meta.signup_probe === true) return false;

  const provider = cleanLower(user?.app_metadata?.provider || user?.raw_app_meta_data?.provider || '');
  const email = cleanLower(user.email || profile?.email || '');
  if (!email) {
    if (!OAUTH_PROVIDERS_ALLOWING_EMPTY_EMAIL.has(provider)) return false;
  } else {
    if (!BASIC_EMAIL_RE.test(email)) return false;
    if (
      email.endsWith('@smarter.poker') ||
      email.endsWith('.smarter.poker') ||
      email.endsWith('@audit.smarter.poker') ||
      email.endsWith('.invalid') ||
      email.endsWith('.local') ||
      email.endsWith('@hydra.bot') ||
      email.endsWith('@mail.tm') ||
      email.includes('@example.') ||
      email.includes('postdeploy') ||
      email.includes('crest_cert') ||
      email.startsWith('probe-') ||
      email.startsWith('probe_') ||
      email.startsWith('signup_probe') ||
      email.includes('@probe.')
    ) {
      return false;
    }
  }

  const username = cleanLower(profile?.username || meta.username || meta.poker_alias || meta.display_name || '');
  if (
    username.startsWith('postdeploy') ||
    username.startsWith('crest_cert_') ||
    username.startsWith('certpost') ||
    username.startsWith('certmiss')
  ) {
    return false;
  }

  return true;
}

function isOwnerInvitedSignup(user, { profile = null, ownerInvited = false } = {}) {
  if (ownerInvited) return true;
  const meta = getUserMeta(user);
  const refPlayerNum = String(meta.referral_player_number || '').trim();
  const clubInviteCode = String(meta.club_invite_code || '').trim().toUpperCase();
  const referredBy = String(profile?.referred_by || meta.referred_by || '').trim();
  if (refPlayerNum === OWNER_PLAYER_NUMBER) return true;
  if (referredBy === OWNER_USER_ID) return true;
  if (clubInviteCode === OWNER_CLUB_INVITE_CODE || clubInviteCode.length > 0) return true;
  const appMeta = {
    ...(user?.raw_app_meta_data && typeof user.raw_app_meta_data === 'object' ? user.raw_app_meta_data : {}),
    ...(user?.app_metadata && typeof user.app_metadata === 'object' ? user.app_metadata : {}),
  };
  const appRef = appMeta.signup_referral && typeof appMeta.signup_referral === 'object' ? appMeta.signup_referral : null;
  if (appRef) {
    const appPlayerNum = String(appRef.playerNumber || '').trim();
    const appCode = String(appRef.code || '').trim().toUpperCase();
    if (appPlayerNum === OWNER_PLAYER_NUMBER) return true;
    if (appRef.kind === 'club' || appCode === OWNER_CLUB_INVITE_CODE) return true;
  }
  return false;
}

export function isIndependentNonClubUser(user, { profile = null, inClub = false } = {}) {
  if (!isRealHumanSignup(user, profile)) return false;
  if (user.id === OWNER_USER_ID) return false;
  if (inClub) return false;

  const meta = getUserMeta(user);
  const clubInviteCode = String(meta.club_invite_code || '').trim().toUpperCase();

  // Exclude users from the owner's link or any club invite link
  if (isOwnerInvitedSignup(user, { profile })) return false;
  if (clubInviteCode.length > 0) return false;

  return true;
}

/**
 * True when a real human signup should send the owner a new-signup push/bell/email.
 * Includes both non-club signups AND direct/organic signups who auto-joined a club
 * without coming through the owner's own invite link (which already fires
 * `club_invite_joined` via `fn_club_invite_emit_joined`).
 */
export function isOwnerSignupAlertEligible(user, { profile = null, ownerInvited = false } = {}) {
  if (!isRealHumanSignup(user, profile)) return false;
  if (user.id === OWNER_USER_ID) return false;
  if (isOwnerInvitedSignup(user, { profile, ownerInvited })) return false;
  return true;
}

export function buildOwnerAlertSummary(user, profile = null, { inClub = false } = {}) {
  const meta = getUserMeta(user);
  const { channel, aiEngine } = classifySignupChannel(meta);
  const provider = cleanLower(user?.app_metadata?.provider || user?.raw_app_meta_data?.provider || 'email') || 'email';
  const username = String(profile?.username || meta.poker_alias || meta.username || meta.full_name || 'New Player').trim();
  const landingPath = String(meta.acquisition_landing_path || meta.landing_path || '/').trim() || '/';
  const unlockKey = String(meta.unlock_key || meta.seo_source || 'direct').trim() || 'direct';
  const channelLabel = aiEngine ? `AI (${aiEngine})` : channel.replace(/_/g, ' ');

  const title = inClub ? `New Signup: ${username}` : `New Independent User: ${username}`;
  const clubSuffix = inClub ? 'Joined Club' : 'No Club Joined';
  const body = `Channel: ${channelLabel} | Auth: ${provider} | Landing: ${landingPath} | Gate: ${unlockKey} | ${clubSuffix}`;

  return {
    title: title.slice(0, 120),
    body: body.slice(0, 500),
    username,
    provider,
    channel: channelLabel,
    landingPath,
    unlockKey,
    inClub: Boolean(inClub),
  };
}

/**
 * Read the account as it is saved, not as the caller's sign-in token remembers
 * it. A token is minted before the sign-in callback saves where the person came
 * from, so a token copy says "direct" and "/" for a person an ad or a search
 * brought in (2026-12-22: 18 of 18 Google and Facebook sign-ups were announced
 * as "Channel: direct | Landing: /"). Falls back to the caller's copy when the
 * saved account cannot be read.
 */
async function hydrateAuthUser(supabase, user) {
  if (!supabase || !user?.id) return user;
  try {
    const getUserById = supabase?.auth?.admin?.getUserById;
    if (typeof getUserById !== 'function') return user;
    const { data, error } = await getUserById.call(supabase.auth.admin, user.id);
    const full = data?.user || null;
    if (error || !full || full.id !== user.id) return user;
    return {
      ...user,
      ...full,
      email: full.email || user.email || '',
      user_metadata: { ...(user.user_metadata || {}), ...(full.user_metadata || {}) },
      app_metadata: { ...(user.app_metadata || {}), ...(full.app_metadata || {}) },
    };
  } catch {
    return user;
  }
}

/**
 * True while a Google, Facebook or Apple sign-up has not finished Profile
 * Details: the account still carries the placeholder "Player" + id handle. At
 * that moment the person has had no chance to pick a name or reach a club, so
 * announcing them as "Independent ... No Club Joined" is a guess, and most of
 * them join a club minutes later. The alert waits; the next profile check
 * after Profile Details are saved sends it with the real name, source and
 * club. Accounts that never had the placeholder handle are not held.
 */
export function isUnfinishedSocialSignup(user, profile = null) {
  if (!user || typeof user !== 'object') return false;
  const appMeta = {
    ...(user.raw_app_meta_data && typeof user.raw_app_meta_data === 'object' ? user.raw_app_meta_data : {}),
    ...(user.app_metadata && typeof user.app_metadata === 'object' ? user.app_metadata : {}),
  };
  if (!OAUTH_PROVIDERS_ALLOWING_EMPTY_EMAIL.has(cleanLower(appMeta.provider || ''))) return false;
  if (appMeta.signup_profile_details_completed === true) return false;
  return isPlaceholderPlayerUsername(String(profile?.username || ''));
}

async function hasExistingOwnerAlertOutboxRow(supabase, alertTag) {
  if (!supabase || typeof supabase.from !== 'function' || !alertTag) return false;
  try {
    const { data, error } = await supabase
      .from('push_outbox')
      .select('id, tag')
      .eq('tag', alertTag)
      .limit(1);
    if (error || !Array.isArray(data) || data.length === 0) return false;
    return data.some((row) => row && (row.tag === alertTag || (row.id && !row.club_id)));
  } catch {
    return false;
  }
}

export async function notifyOwnerOfIndependentSignup(
  supabase,
  user,
  _options = {}
) {
  if (!supabase || !user?.id) return { alerted: false, reason: 'missing_args' };
  // Owner policy (2026-12-28): no per-signup push/bell/email alerts for
  // Smarter.Poker signups (only KINGS CLUB joins send real-time push alerts).
  // Daily signup totals and non-KINGS-CLUB signups are delivered once at the
  // end of the day via `ownerEndOfDaySignupSummary.mjs`.
  return {
    alerted: false,
    reason: 'deferred_to_end_of_day_summary',
    inAppPushOk: false,
    pushSent: false,
    emailOk: false,
  };
}
