/**
 * Bounded, Idempotent Step-2 Abandonment Recovery Email Runner (2026-12-19).
 *
 * When a club-invited Facebook/Google lead authorizes OAuth and then closes the
 * tab before picking their Poker Alias + Avatar on Step 2 (`signup_profile_details_pending === true`),
 * sends ONE short personal recovery email after 20 minutes (up to 48 hours) inviting
 * them back to pick their Poker Name + Avatar and finish joining the club.
 *
 * Rides the existing governed `pages/api/cron/signup-welcome-back.js` hourly schedule
 * (zero net-new cron routes). Stamps `user_metadata.step2_recovery_email_sent_at`
 * BEFORE sending so it can never double-send.
 */

const MIN_AGE_MS = 20 * 60 * 1000;       // 20 minutes after OAuth account creation
const MAX_AGE_MS = 48 * 60 * 60 * 1000;  // 48 hours max window
const DEFAULT_CAP = 25;

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanEmail(raw) {
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return '';
  if (
    email.endsWith('@smarter.poker')
    || email.endsWith('.smarter.poker')
    || email.endsWith('.invalid')
    || email.endsWith('.local')
    || email.endsWith('@hydra.bot')
    || email.includes('@example.')
    || email.includes('postdeploy')
    || email.includes('crest_cert')
  ) {
    return '';
  }
  return email;
}

export function isEligibleForStep2Recovery(user, nowMs = Date.now()) {
  if (!user || typeof user !== 'object' || !user.id) return false;
  const appMeta = user.app_metadata && typeof user.app_metadata === 'object' ? user.app_metadata : {};
  const userMeta = user.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {};
  if (appMeta.signup_profile_details_pending !== true) return false;
  if (appMeta.signup_profile_details_completed === true) return false;
  if (userMeta.step2_recovery_email_sent_at) return false;
  if (userMeta.is_horse === true || userMeta.is_signup_probe === true || userMeta.synthetic_probe === true) return false;

  const email = cleanEmail(user.email);
  if (!email) return false;

  const createdMs = Date.parse(user.created_at || '');
  if (!Number.isFinite(createdMs)) return false;
  const ageMs = nowMs - createdMs;
  if (ageMs < MIN_AGE_MS || ageMs > MAX_AGE_MS) return false;

  // Recover ALL real OAuth Step-2 abandoners (club-invited, player-referred,
  // and direct/organic Google or Facebook signups).
  return true;
}

export function buildStep2RecoveryEmail(user) {
  const appMeta = user?.app_metadata || {};
  const userMeta = user?.user_metadata || {};
  const referral = appMeta.signup_referral && typeof appMeta.signup_referral === 'object' ? appMeta.signup_referral : {};
  const hasClubInvite = Boolean(
    (referral?.kind === 'club' && referral?.code)
    || (typeof userMeta.club_invite_code === 'string' && userMeta.club_invite_code.trim())
  );
  const hasPlayerReferral = !hasClubInvite && Boolean(referral?.kind === 'player' && referral?.code);
  const clubName = hasClubInvite ? String(referral.clubName || 'KINGS CLUB').trim() : 'Smarter.Poker';
  const hostName = String(referral.inviterName || referral.alias || 'Your Host').trim();
  const rawName = String(userMeta.first_name || userMeta.given_name || userMeta.full_name || userMeta.name || '').trim();
  const firstName = rawName.split(/\s+/)[0] || '';
  const inviteCode = String(referral.code || userMeta.club_invite_code || '').trim().toUpperCase();
  const resumeParams = new URLSearchParams({ profile: 'social' });
  if (inviteCode) resumeParams.set('signup_referral', inviteCode);
  const resumeUrl = `https://smarter.poker/auth/signup?${resumeParams.toString()}`;
  const isKings = hasClubInvite && (String(referral.clubNumber || '') === '25450' || /^kings\s+club$/i.test(clubName));

  const subject = hasClubInvite
    ? (isKings
      ? `Finish Joining ${clubName} — Pick Your Poker Name & Avatar`
      : `Finish Joining ${clubName} On Smarter.Poker`)
    : 'Finish Your Smarter.Poker Account — Pick Your Poker Name & Avatar';
  const greeting = firstName ? `Hey ${firstName},` : 'Hey there,';
  const promise = hasClubInvite
    ? (isKings
      ? `Your ${clubName} spot with ${hostName} is waiting. Pick your Poker Alias and Avatar in 15 seconds to join ${clubName} and get your username for your tournament ticket.`
      : `Your ${clubName} invite from ${hostName} is waiting. Pick your Poker Alias and Avatar in 15 seconds to finish joining the club.`)
    : hasPlayerReferral
      ? `Your referral from ${hostName} is waiting. Pick your Poker Alias and Avatar in 15 seconds to finish your free Smarter.Poker account and claim your welcome bonus.`
      : 'You are one step away! Pick your Poker Alias and Avatar in 15 seconds to finish your free Smarter.Poker account, unlock 500 Free Diamonds on phone verify, and start playing.';

  const text = `${greeting}\n\n${promise}\n\nFinish your setup here:\n${resumeUrl}\n\n— Smarter.Poker`;
  const html = [
    '<div style="font-family:Inter,Arial,sans-serif;max-width:540px;margin:0 auto;padding:24px;background:#0a1220;color:#eef6ff;border:1px solid #2b4663;border-radius:12px;">',
    `<p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#f6c95b;">${hasClubInvite ? `Smarter.Poker · ${escapeHtml(clubName)}` : 'Smarter.Poker'}</p>`,
    `<h2 style="margin:0 0 12px;font-size:20px;color:#ffffff;">${escapeHtml(greeting)}</h2>`,
    `<p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#dbe7f3;">${escapeHtml(promise)}</p>`,
    `<p style="margin:0 0 18px;"><a href="${escapeHtml(resumeUrl)}" style="display:inline-block;padding:12px 22px;background:#f6c95b;color:#0a1220;font-weight:800;text-decoration:none;border-radius:8px;">Pick Poker Name &amp; Avatar</a></p>`,
    '<p style="margin:0;font-size:12px;color:#8fa6bf;">Free to play · 18+ · No real-money gambling.</p>',
    '</div>',
  ].join('');

  return { subject, text, html, resumeUrl, clubName };
}

export async function runStep2AbandonmentRecovery(
  sb,
  {
    sendEmail,
    cap = DEFAULT_CAP,
    nowMs = Date.now(),
    deadline = Date.now() + 15_000,
    log = () => {},
  } = {}
) {
  if (!sb?.auth?.admin || typeof sendEmail !== 'function') {
    return { checked: 0, sent: 0, skipped: 0, errors: 0 };
  }
  const summary = { checked: 0, sent: 0, skipped: 0, held: 0, errors: 0 };

  const processUser = async (user) => {
    summary.checked += 1;
    if (!isEligibleForStep2Recovery(user, nowMs)) {
      summary.skipped += 1;
      return;
    }

    const email = cleanEmail(user.email);
    const sentAt = new Date(nowMs).toISOString();
    try {
      // Stamp idempotency marker FIRST so concurrent or retried runs never double-email.
      const { error: stampErr } = await sb.auth.admin.updateUserById(user.id, {
        user_metadata: {
          ...(user.user_metadata || {}),
          step2_recovery_email_sent_at: sentAt,
        },
      });
      if (stampErr) {
        summary.errors += 1;
        return;
      }
      const msg = buildStep2RecoveryEmail(user);
      const sendRes = await sendEmail({
        to: email,
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
        idempotencyKey: `step2-recovery:${user.id}`,
      });
      if (sendRes && sendRes.ok === false) {
        // Delivery adapter returned explicit failure (never threw): roll back the
        // marker so the next hourly sweep can retry instead of burning the nudge.
        if (sendRes.held) summary.held += 1; else if (sendRes.blocked) summary.skipped += 1; else summary.errors += 1;
        log(`[step2-recovery] not sent for ${user.id}: ${sendRes.error || 'unknown_error'}`);
        if (sendRes.blocked) return; // the player said no: the marker stays, nobody asks again
        try {
          await sb.auth.admin.updateUserById(user.id, {
            user_metadata: {
              ...(user.user_metadata || {}),
              step2_recovery_email_sent_at: null,
            },
          });
        } catch { /* non-blocking rollback */ }
        return;
      }
      summary.sent += 1;
      log(`[step2-recovery] sent to ${user.id} (${msg.clubName})`);
    } catch (err) {
      summary.errors += 1;
      log(`[step2-recovery] error for ${user.id}: ${err?.message || err}`);
      try {
        await sb.auth.admin.updateUserById(user.id, {
          user_metadata: {
            ...(user.user_metadata || {}),
            step2_recovery_email_sent_at: null,
          },
        });
      } catch { /* non-blocking rollback */ }
    }
  };

  // Primary production path: query recently created incomplete profiles (last 48h,
  // newest first) so recovery never stalls past GoTrue's ascending 500-user listUsers cliff.
  if (typeof sb.from === 'function' && typeof sb.auth.admin.getUserById === 'function') {
    const cutoffIso = new Date(nowMs - MAX_AGE_MS).toISOString();
    const { data: candidates, error: candErr } = await sb
      .from('profiles')
      .select('id')
      .gte('created_at', cutoffIso)
      .is('birth_year', null)
      .order('created_at', { ascending: false })
      .limit(150);

    if (!candErr && Array.isArray(candidates)) {
      for (const row of candidates) {
        if (summary.sent >= cap || Date.now() >= deadline) break;
        if (!row?.id) continue;
        try {
          const { data: userRes, error: uErr } = await sb.auth.admin.getUserById(row.id);
          if (uErr || !userRes?.user) continue;
          await processUser(userRes.user);
        } catch (err) {
          summary.errors += 1;
          log(`[step2-recovery] lookup error for ${row.id}: ${err?.message || err}`);
        }
      }
      return summary;
    }
  }

  // Fallback for lightweight unit-test mocks that only stub auth.admin.listUsers.
  if (typeof sb.auth.admin.listUsers !== 'function') return summary;
  let page = 1;
  const perPage = 100;

  while (summary.sent < cap && Date.now() < deadline && page <= 5) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage });
    if (error || !Array.isArray(data?.users) || data.users.length === 0) break;

    for (const user of data.users) {
      if (summary.sent >= cap || Date.now() >= deadline) break;
      await processUser(user);
    }

    if (data.users.length < perPage) break;
    page += 1;
  }

  return summary;
}
