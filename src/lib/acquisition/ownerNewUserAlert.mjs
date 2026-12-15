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

export const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
export const OWNER_PLAYER_NUMBER = '1';
export const OWNER_CLUB_INVITE_CODE = 'ZG9YGMZ';
const BASIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanLower(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function getUserMeta(user) {
  if (!user || typeof user !== 'object') return {};
  const raw = user.raw_user_meta_data && typeof user.raw_user_meta_data === 'object' ? user.raw_user_meta_data : {};
  const um = user.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {};
  return { ...raw, ...um };
}

export function isRealHumanSignup(user, profile = null) {
  if (!user || typeof user !== 'object') return false;
  if (profile?.is_horse === true) return false;
  const meta = getUserMeta(user);
  if (meta.is_horse === true || String(meta.is_horse || '').toLowerCase() === 'true') return false;
  if (meta.is_signup_probe === true || meta.synthetic_probe === true || meta.signup_probe === true) return false;

  const email = cleanLower(user.email || profile?.email || '');
  if (!email || !BASIC_EMAIL_RE.test(email)) return false;
  if (
    email.endsWith('@smarter.poker') ||
    email.endsWith('@audit.smarter.poker') ||
    email.endsWith('.invalid') ||
    email.endsWith('.local') ||
    email.endsWith('@hydra.bot') ||
    email.endsWith('@mail.tm') ||
    email.includes('@example.') ||
    email.includes('postdeploy') ||
    email.includes('crest_cert') ||
    email.includes('probe')
  ) {
    return false;
  }

  const username = cleanLower(profile?.username || meta.username || meta.poker_alias || meta.display_name || '');
  if (username.startsWith('postdeploy') || username.startsWith('crest_cert_') || username.startsWith('certpost')) {
    return false;
  }

  return true;
}

export function isIndependentNonClubUser(user, { profile = null, inClub = false } = {}) {
  if (!isRealHumanSignup(user, profile)) return false;
  if (user.id === OWNER_USER_ID) return false;
  if (inClub) return false;

  const meta = getUserMeta(user);
  const refPlayerNum = String(meta.referral_player_number || '').trim();
  const clubInviteCode = String(meta.club_invite_code || '').trim().toUpperCase();
  const referredBy = String(profile?.referred_by || meta.referred_by || '').trim();

  // Exclude users from the owner's link or any club invite link
  if (refPlayerNum === OWNER_PLAYER_NUMBER) return false;
  if (referredBy === OWNER_USER_ID) return false;
  if (clubInviteCode === OWNER_CLUB_INVITE_CODE) return false;
  if (clubInviteCode.length > 0) return false;

  return true;
}

export function buildOwnerAlertSummary(user, profile = null) {
  const meta = getUserMeta(user);
  const { channel, aiEngine } = classifySignupChannel(meta);
  const provider = cleanLower(user?.app_metadata?.provider || user?.raw_app_meta_data?.provider || 'email') || 'email';
  const username = String(profile?.username || meta.poker_alias || meta.username || meta.full_name || 'New Player').trim();
  const landingPath = String(meta.acquisition_landing_path || meta.landing_path || '/').trim() || '/';
  const unlockKey = String(meta.unlock_key || meta.seo_source || 'direct').trim() || 'direct';
  const channelLabel = aiEngine ? `AI (${aiEngine})` : channel.replace(/_/g, ' ');

  const title = `New Independent User: ${username}`;
  const body = `Channel: ${channelLabel} | Auth: ${provider} | Landing: ${landingPath} | Gate: ${unlockKey} | No Club Joined`;

  return {
    title: title.slice(0, 120),
    body: body.slice(0, 500),
    username,
    provider,
    channel: channelLabel,
    landingPath,
    unlockKey,
  };
}

export async function notifyOwnerOfIndependentSignup(
  supabase,
  user,
  { profile = null, inClub = null, sendEmail = null, notifyFn = null } = {}
) {
  if (!supabase || !user?.id) return { alerted: false, reason: 'missing_args' };
  const meta = getUserMeta(user);
  if (meta.owner_organic_alert_sent_at) {
    return { alerted: false, reason: 'already_alerted' };
  }

  let resolvedInClub = inClub;
  if (resolvedInClub === null) {
    try {
      const { data: memberships } = await supabase
        .from('club_members')
        .select('club_id')
        .eq('user_id', user.id)
        .limit(1);
      resolvedInClub = Array.isArray(memberships) && memberships.length > 0;
    } catch {
      resolvedInClub = false;
    }
  }

  if (!isIndependentNonClubUser(user, { profile, inClub: resolvedInClub })) {
    return { alerted: false, reason: 'not_independent_non_club' };
  }

  const summary = buildOwnerAlertSummary(user, profile);
  const sentAt = new Date().toISOString();

  // Stamp idempotency marker first (best effort) so concurrent paths never double-alert
  try {
    if (supabase?.auth?.admin?.updateUserById) {
      await supabase.auth.admin.updateUserById(user.id, {
        user_metadata: {
          ...meta,
          owner_organic_alert_sent_at: sentAt,
        },
      });
    }
  } catch {
    /* non-blocking */
  }

  let inAppPushOk = false;
  try {
    const deliver = notifyFn || (await import('../notify.js')).notify;
    if (typeof deliver === 'function') {
      const res = await deliver(supabase, {
        userId: OWNER_USER_ID,
        type: 'system',
        title: summary.title,
        body: summary.body,
        url: '/admin/signup-health',
        withPush: true,
        tag: `owner-independent-signup-${user.id}`,
        data: {
          kind: 'owner_independent_signup',
          newUserId: user.id,
          username: summary.username,
          channel: summary.channel,
          landingPath: summary.landingPath,
          unlockKey: summary.unlockKey,
        },
      });
      inAppPushOk = Boolean(res?.ok);
    }
  } catch {
    /* non-blocking */
  }

  let emailOk = false;
  try {
    const ownerEmail = String(process.env.OWNER_SIGNUP_ALERT_EMAIL || 'support@smarter.poker').trim();
    const apiKey = String(process.env.RESEND_API_KEY || '').trim();
    const html = [
      `<h2 style="margin:0 0 12px;">New Independent Smarter.Poker User</h2>`,
      `<p style="margin:0 0 8px;">A new user joined without your referral/club invite link and has not joined a club:</p>`,
      `<ul>`,
      `<li><strong>Username:</strong> ${summary.username}</li>`,
      `<li><strong>Channel:</strong> ${summary.channel}</li>`,
      `<li><strong>Auth Provider:</strong> ${summary.provider}</li>`,
      `<li><strong>Landing Page:</strong> ${summary.landingPath}</li>`,
      `<li><strong>Conversion Gate:</strong> ${summary.unlockKey}</li>`,
      `</ul>`,
      `<p><a href="https://smarter.poker/admin/signup-health">Open Signup Health Dashboard</a></p>`,
    ].join('');

    if (typeof sendEmail === 'function') {
      const r = await sendEmail({
        to: ownerEmail,
        subject: summary.title,
        html,
        text: `${summary.title}\n${summary.body}\nhttps://smarter.poker/admin/signup-health`,
      });
      emailOk = Boolean(r?.ok !== false);
    } else if (apiKey && ownerEmail) {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Smarter.Poker Alerts <noreply@smarter.poker>',
          to: [ownerEmail],
          subject: summary.title,
          html,
          text: `${summary.title}\n${summary.body}\nhttps://smarter.poker/admin/signup-health`,
        }),
        signal: AbortSignal.timeout(6000),
      });
      emailOk = resp.ok;
    }
  } catch {
    /* non-blocking */
  }

  return { alerted: inAppPushOk || emailOk, inAppPushOk, emailOk, summary };
}
