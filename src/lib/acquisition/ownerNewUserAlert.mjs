/**
 * Owner Independent / Non-Club New User Alert
 * ============================================================================
 * Fires an idempotent alert (in-app notification bell + Web Push via notify()
 * AND transactional email via Resend) to the platform owner (kingfish,
 * player_number = 1) whenever a real human user signs up who:
 *   1. Did NOT come from the owner's referral/club invite link, AND
 *   2. Has NOT joined any club.
 *
 * Excludes AI horses, automated CI probes (PostDeploy*, crest_cert_*,
 * example.invalid, @smarter.poker, @hydra.bot), and users already alerted
 * (`owner_organic_alert_sent_at`). Never throws.
 */

import { classifySignupChannel } from './attributionSummary.mjs';
import { resendApiKey, resendFrom } from '../email/resendAccount.mjs';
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
  {
    profile = null,
    inClub = null,
    ownerInvited: callerOwnerInvited = false,
    includeAllOrganicSignups = false,
    sendEmail = null,
    notifyFn = null,
  } = {}
) {
  if (!supabase || !user?.id) return { alerted: false, reason: 'missing_args' };
  const resolvedUser = await hydrateAuthUser(supabase, user);
  const meta = getUserMeta(resolvedUser);
  if (meta.owner_organic_alert_sent_at) {
    return { alerted: false, reason: 'already_alerted' };
  }

  // Social signup may have a signed referral before the membership exists.
  // Do not classify an unfinished profile as an independent signup.
  if (resolvedUser.app_metadata?.signup_profile_details_pending === true ||
      resolvedUser.raw_app_meta_data?.signup_profile_details_pending === true) {
    return { alerted: false, reason: 'profile_pending' };
  }
  if (isUnfinishedSocialSignup(resolvedUser, profile)) {
    return { alerted: false, reason: 'profile_pending' };
  }
  const alertTag = `owner-independent-signup-${resolvedUser.id}`;
  if (await hasExistingOwnerAlertOutboxRow(supabase, alertTag)) {
    return { alerted: false, reason: 'already_alerted' };
  }

  let resolvedInClub = inClub;
  let ownerInvited = Boolean(callerOwnerInvited);
  if (resolvedInClub === null || includeAllOrganicSignups) {
    try {
      const { data: memberships, error } = await supabase
        .from('club_members')
        .select('club_id, invited_by')
        .eq('user_id', resolvedUser.id)
        .limit(5);
      if (error || !Array.isArray(memberships)) return { alerted: false, reason: 'membership_unavailable' };
      if (resolvedInClub === null) resolvedInClub = memberships.length > 0;
      if (memberships.some((m) => String(m?.invited_by || '').trim() === OWNER_USER_ID)) ownerInvited = true;
    } catch {
      return { alerted: false, reason: 'membership_unavailable' };
    }
  }
  if (!ownerInvited && typeof supabase.from === 'function') {
    try {
      const { data: attrs, error } = await supabase
        .from('club_invite_attributions')
        .select('code, inviter_id')
        .eq('user_id', resolvedUser.id)
        .limit(3);
      if (error || !Array.isArray(attrs)) return { alerted: false, reason: 'attribution_unavailable' };
      if (attrs.some((a) =>
        String(a?.inviter_id || '').trim() === OWNER_USER_ID
        || String(a?.code || '').trim().length > 0
      )) {
        ownerInvited = true;
      }
    } catch {
      return { alerted: false, reason: 'attribution_unavailable' };
    }
  }
  // Paid Facebook Lead Ad players who jumped to an external browser without
  // carrying ?invite= are still matched in meta_lead_ads_intake (and already
  // texted to the owner by Lead Watcher); never mislabel them as "Independent".
  if (!ownerInvited && typeof supabase.from === 'function') {
    try {
      const { data: metaLeads, error } = await supabase
        .from('meta_lead_ads_intake')
        .select('leadgen_id')
        .eq('matched_user_id', resolvedUser.id)
        .limit(1);
      if (!error && Array.isArray(metaLeads) && metaLeads.some((m) => String(m?.leadgen_id || '').trim().length > 0)) {
        ownerInvited = true;
      }
    } catch {
      /* fail-open when mock/env does not expose meta_lead_ads_intake */
    }
  }

  const eligible = includeAllOrganicSignups
    ? isOwnerSignupAlertEligible(resolvedUser, { profile, ownerInvited })
    : !ownerInvited && isIndependentNonClubUser(resolvedUser, { profile, inClub: resolvedInClub });

  if (!eligible) {
    return { alerted: false, reason: includeAllOrganicSignups ? 'not_eligible_signup' : 'not_independent_non_club' };
  }

  const summary = buildOwnerAlertSummary(resolvedUser, profile, { inClub: Boolean(resolvedInClub) });
  const sentAt = new Date().toISOString();

  // Stamp idempotency marker first (best effort) so concurrent paths never double-alert;
  // rolled back below if every delivery channel fails.
  let stampedMeta = false;
  try {
    if (supabase?.auth?.admin?.updateUserById) {
      const stampRes = await supabase.auth.admin.updateUserById(resolvedUser.id, {
        user_metadata: {
          ...meta,
          owner_organic_alert_sent_at: sentAt,
        },
      });
      if (!stampRes?.error) stampedMeta = true;
    }
  } catch {
    /* non-blocking */
  }

  let inAppPushOk = false;
  let pushSent = false;
  try {
    const deliver = notifyFn || (await import('../notify.js')).notify;
    if (typeof deliver === 'function') {
      const res = await deliver(supabase, {
        userId: OWNER_USER_ID,
        type: 'system',
        title: summary.title,
        body: summary.body,
        url: '/admin/signup-health#latest-signups',
        withPush: true,
        tag: alertTag,
        data: {
          kind: 'owner_independent_signup',
          newUserId: resolvedUser.id,
          username: summary.username,
          channel: summary.channel,
          landingPath: summary.landingPath,
          unlockKey: summary.unlockKey,
        },
      });
      inAppPushOk = Boolean(res?.ok);
      pushSent = Boolean(res?.push?.sent);
    }
  } catch {
    /* non-blocking */
  }

  let emailOk = false;
  try {
    const ownerEmail = String(process.env.OWNER_SIGNUP_ALERT_EMAIL || 'support@smarter.poker').trim();
    const apiKey = resendApiKey(process.env);
    const fromAddr = resendFrom('Smarter.Poker Alerts <noreply@smarter.poker>', process.env);
    const heading = summary.inClub ? 'New Smarter.Poker Signup' : 'New Independent Smarter.Poker User';
    const intro = summary.inClub
      ? 'A new player signed up and joined a club organically (not via your invite link):'
      : 'A new user joined without your referral/club invite link and has not joined a club:';
    const html = [
      `<h2 style="margin:0 0 12px;">${escapeHtml(heading)}</h2>`,
      `<p style="margin:0 0 8px;">${escapeHtml(intro)}</p>`,
      `<ul>`,
      `<li><strong>Username:</strong> ${escapeHtml(summary.username)}</li>`,
      `<li><strong>Channel:</strong> ${escapeHtml(summary.channel)}</li>`,
      `<li><strong>Auth Provider:</strong> ${escapeHtml(summary.provider)}</li>`,
      `<li><strong>Landing Page:</strong> ${escapeHtml(summary.landingPath)}</li>`,
      `<li><strong>Conversion Gate:</strong> ${escapeHtml(summary.unlockKey)}</li>`,
      `</ul>`,
      `<p><a href="https://smarter.poker/admin/signup-health#latest-signups">Open Signup Health Dashboard</a></p>`,
    ].join('');

    if (typeof sendEmail === 'function') {
      const r = await sendEmail({
        to: ownerEmail,
        subject: summary.title,
        html,
        text: `${summary.title}\n${summary.body}\nhttps://smarter.poker/admin/signup-health#latest-signups`,
      });
      emailOk = Boolean(r?.ok !== false);
    } else if (apiKey && ownerEmail) {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': alertTag,
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [ownerEmail],
          subject: summary.title,
          html,
          text: `${summary.title}\n${summary.body}\nhttps://smarter.poker/admin/signup-health#latest-signups`,
        }),
        signal: AbortSignal.timeout(6000),
      });
      emailOk = resp.ok;
    }
  } catch {
    /* non-blocking */
  }

  const alerted = inAppPushOk || pushSent || emailOk;
  if (!alerted && stampedMeta && supabase?.auth?.admin?.updateUserById) {
    try {
      await supabase.auth.admin.updateUserById(resolvedUser.id, {
        user_metadata: {
          ...meta,
          owner_organic_alert_sent_at: null,
        },
      });
    } catch {
      /* non-blocking rollback */
    }
  }

  return { alerted, inAppPushOk, pushSent, emailOk, summary };
}
