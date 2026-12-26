/**
 * Phase 24 & 25: KINGS CLUB 25-Chip Join Bonus & Branded Invite Runner
 * ============================================================================
 * 1. Auto-seeds future independent non-club real human signups (24h-168h old,
 *    not in any club, no referrer, valid email) with a 1-time 25-chip KINGS
 *    CLUB invite offer + in-app/Web Push notification.
 * 2. Claims any pending club_invite_chip_offers where the invited player has
 *    joined KINGS CLUB (#25450), disbursing 25 free promo chips atomically from
 *    the Midway Union promo wallet through fn_claim_club_invite_chip_offers,
 *    and updates the host's existing membership card.
 * 3. Sends the one-time branded KINGS CLUB invite email (via Resend with
 *    `to: [email]` array as required by delivery.mjs) and SMS (via Twilio when
 *    a valid phone is on file), plus a single polite 72-hour reminder for
 *    unclaimed offers.
 */

import { sendablePhone } from '../welcomeBack/run.mjs';
import { validateSignupEmail } from './emailValidation.mjs';

export const KINGS_CLUB_ID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
export const MIDWAY_UNION_ID = 'fade0000-0000-0000-0000-000000000001';
export const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
export const KINGS_CLUB_INVITE_CODE = 'ZG9YGMZ';
// Every offer goes to someone who already has an account, so a signed-out reader
// is sent to Sign In, not Create Account (pages/i/[code].js reads member=1).
const memberInvitePath = (code) => `/i/${encodeURIComponent(code || KINGS_CLUB_INVITE_CODE)}?member=1`;
export const KINGS_CLUB_INVITE_URL = `https://smarter.poker${memberInvitePath()}`;
export const KINGS_CLUB_BONUS_CHIPS = 25;
const REMINDER_72H_TAG = '[reminder_72h_sent]';
const SMS_RETRIED_TAG = '[sms_retried]';

/**
 * True only when Twilio itself refused for a reason that passes (401, 429, 5xx,
 * not configured), so the text certainly did not go out. A timeout or a dropped
 * connection is not one: Twilio may have sent it, and a text has no idempotency key.
 */
export function isRetryableChipOfferSmsError(err) {
  return /^twilio (?:401|429|5\d\d|not configured)\b/i.test(String(err || '').trim());
}
const REMINDER_72H_FAILED_TAG = '[reminder_72h_failed]';
const REMINDER_72H_MS = 72 * 60 * 60 * 1000;

/** What is still to be sent for a pending offer. Nothing left: it takes no place in the run. Pure. */
export function inviteOfferWork(offer, phone, now) {
  const note = String(offer.note || '');
  const smsRetry = !offer.sms_sent_at && !note.includes(SMS_RETRIED_TAG)
    && (isRetryableChipOfferSmsError(offer.sms_error) || (offer.sms_error === 'no_phone' && Boolean(phone)));
  return {
    email: !offer.email_sent_at && !offer.email_error,
    reminder: Boolean(offer.email_sent_at) && !note.includes(REMINDER_72H_TAG) && !note.includes(REMINDER_72H_FAILED_TAG)
      && now - new Date(offer.email_sent_at).getTime() >= REMINDER_72H_MS,
    smsFirst: !offer.sms_sent_at && !offer.sms_error,
    smsRetry,
  };
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildKingsClubInviteEmail({
  name = '',
  amount = KINGS_CLUB_BONUS_CHIPS,
  inviteUrl = KINGS_CLUB_INVITE_URL,
  clubName = 'KINGS CLUB',
  clubCode = 25450,
} = {}) {
  const greeting = name ? `Hi ${name}` : 'Hi there';
  const subject = `You Are Invited To ${clubName} + ${amount} Free Chips`;
  const text = [
    `${greeting},`,
    '',
    `Dan (KingFish) personally invited you to join ${clubName} (Club #${clubCode}) on Smarter.Poker Club Arena.`,
    '',
    `Join ${clubName} using your personal invite link below and ${amount} FREE chips will be automatically added to your ${clubName} wallet:`,
    inviteUrl,
    '',
    'No deposit required. Tap the link, join the club, and jump right into live tables.',
    '',
    'See you on the felt,',
    'Dan (KingFish) & Smarter.Poker',
    '',
    'Manage email preferences: https://smarter.poker/hub/settings',
  ].join('\n');

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>`
    + `<body style="margin:0;padding:0;background:#05070a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e7edf3;">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#05070a;"><tr><td align="center" style="padding:28px 12px;">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#0b0f14;border:1px solid #1e293b;"><tr><td style="padding:30px 26px;">`
    + `<div style="color:#38bdf8;font-size:16px;font-weight:800;letter-spacing:3px;">SMARTER.POKER</div>`
    + `<div style="padding:18px 0 8px 0;color:#ffffff;font-size:22px;font-weight:800;">You Are Invited To ${esc(clubName)} + ${esc(amount)} Free Chips</div>`
    + `<div style="padding:0 0 18px 0;font-size:15px;line-height:1.6;color:#cbd5e1;">${esc(greeting)}, Dan (KingFish) personally invited you to join <b>${esc(clubName)} (Club #${esc(clubCode)})</b> in Club Arena. Join today and get <b>${esc(amount)} FREE chips</b> automatically added to your club wallet.</div>`
    + `<a href="${esc(inviteUrl)}" style="display:inline-block;background:#38bdf8;color:#04111d;text-decoration:none;font-weight:800;font-size:15px;padding:14px 24px;">Join ${esc(clubName)} &amp; Claim ${esc(amount)} Free Chips</a>`
    + `<div style="padding:22px 0 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">Club Code: #${esc(clubCode)} &middot; Invite Link: ${esc(inviteUrl)}<br/><a href="https://smarter.poker/hub/settings" style="color:#64748b;">Manage Notification Preferences</a></div>`
    + `</td></tr></table></td></tr></table></body></html>`;

  return { subject, text, html };
}

export function buildKingsClubInviteReminderEmail({
  name = '',
  amount = KINGS_CLUB_BONUS_CHIPS,
  inviteUrl = KINGS_CLUB_INVITE_URL,
  clubName = 'KINGS CLUB',
  clubCode = 25450,
} = {}) {
  const greeting = name ? `Hi ${name}` : 'Hi there';
  const subject = `Reminder: Your ${amount} Free ${clubName} Chips Are Still Waiting`;
  const text = [
    `${greeting},`,
    '',
    `Quick reminder: your personal invite to ${clubName} (Club #${clubCode}) with ${amount} FREE chips is still active.`,
    '',
    `Tap below to join ${clubName} and your ${amount} free chips will land automatically in your club wallet:`,
    inviteUrl,
    '',
    'See you at the tables,',
    'Dan (KingFish) & Smarter.Poker',
    '',
    'Manage email preferences: https://smarter.poker/hub/settings',
  ].join('\n');

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>`
    + `<body style="margin:0;padding:0;background:#05070a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e7edf3;">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#05070a;"><tr><td align="center" style="padding:28px 12px;">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#0b0f14;border:1px solid #1e293b;"><tr><td style="padding:30px 26px;">`
    + `<div style="color:#38bdf8;font-size:16px;font-weight:800;letter-spacing:3px;">SMARTER.POKER</div>`
    + `<div style="padding:18px 0 8px 0;color:#ffffff;font-size:22px;font-weight:800;">Your ${esc(amount)} Free ${esc(clubName)} Chips Are Still Waiting</div>`
    + `<div style="padding:0 0 18px 0;font-size:15px;line-height:1.6;color:#cbd5e1;">${esc(greeting)}, your personal invite from Dan (KingFish) to join <b>${esc(clubName)} (Club #${esc(clubCode)})</b> is still waiting. Join now and <b>${esc(amount)} FREE chips</b> will be automatically added to your club wallet.</div>`
    + `<a href="${esc(inviteUrl)}" style="display:inline-block;background:#38bdf8;color:#04111d;text-decoration:none;font-weight:800;font-size:15px;padding:14px 24px;">Claim ${esc(amount)} Free Chips In ${esc(clubName)}</a>`
    + `<div style="padding:22px 0 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">Club Code: #${esc(clubCode)} &middot; <a href="https://smarter.poker/hub/settings" style="color:#64748b;">Manage Notification Preferences</a></div>`
    + `</td></tr></table></td></tr></table></body></html>`;

  return { subject, text, html };
}

export function buildKingsClubInviteSms({
  name = '',
  amount = KINGS_CLUB_BONUS_CHIPS,
  inviteUrl = KINGS_CLUB_INVITE_URL,
  clubName = 'KINGS CLUB',
  clubCode = 25450,
} = {}) {
  const prefix = name ? `${name}, ` : '';
  const codePart = clubCode ? ` (#${clubCode})` : '';
  return `Smarter.Poker: ${prefix}Dan (KingFish) invited you to join ${clubName}${codePart} with ${amount} FREE chips! Join here: ${inviteUrl}`;
}

const SYNTHETIC_DOMAIN_RE = /@([a-z0-9-]+\.)*(smarter\.poker|pepnationlab\.com|bekavactrading\.com)$/i;
const EXAMPLE_DOMAIN_RE = /@example\.(com|org|net)$/i;
const SYNTHETIC_UNAME_RE = /^(deleted-|crest_cert_|postdeploy|certpost|certmiss|reels_qa|trivia_canary|codex-|probe_|synthetic_)/i;

function isInternalOrSyntheticEmail(email) {
  const lower = String(email || '').trim().toLowerCase();
  if (!lower || !lower.includes('@')) return true;
  return (
    lower.endsWith('.invalid') ||
    lower.endsWith('.local') ||
    lower.endsWith('.test') ||
    lower.endsWith('@hydra.bot') ||
    lower.includes('@probe.') ||
    lower.endsWith('@mail.tm') ||
    lower.startsWith('signup_probe') ||
    lower.startsWith('probe-') ||
    SYNTHETIC_DOMAIN_RE.test(lower) ||
    EXAMPLE_DOMAIN_RE.test(lower)
  );
}

/**
 * Runs inside the hourly /api/cron/signup-welcome-back schedule (zero net-new
 * crons). Safe, idempotent, and bounded by deadline.
 */
export async function runKingsClubInviteOffers(
  sb,
  {
    sendEmail,
    sendSms,
    // The one-a-day limit for a bell row this runner raises itself.
    push = (_key, _user, send) => send(),
    autoSeedIndependent = true,
    now = Date.now(),
    log = () => {},
    deadline = Date.now() + 20_000,
  } = {},
) {
  const summary = {
    auto_seeded: 0,
    claimed: 0,
    claim_failed: 0,
    owner_alerts_sent: 0,
    emails_sent: 0,
    emails_failed: 0,
    emails_skipped_invalid: 0,
    reminders_72h_sent: 0,
    sms_sent: 0,
    sms_failed: 0,
    held: 0,
    blocked: 0,
    errors: [],
  };

  // 0. Auto-invite future independent non-club real humans (24h-168h after signup)
  if (autoSeedIndependent && Date.now() < deadline) {
    try {
      const minCreated = new Date(now - 168 * 3600 * 1000).toISOString();
      const maxCreated = new Date(now - 24 * 3600 * 1000).toISOString();
      let profQuery = sb
        .from('profiles')
        .select('id, username, email, is_horse, referred_by, created_at')
        .eq('is_horse', false)
        .is('referred_by', null)
        .gte('created_at', minCreated)
        .lte('created_at', maxCreated);
      if (typeof profQuery?.order === 'function') {
        profQuery = profQuery.order('created_at', { ascending: false });
      }
      const { data: recentProfiles } = await profQuery.limit(40);

      const candidates = (recentProfiles || []).filter((p) => {
        if (!p?.id || p.id === OWNER_USER_ID) return false;
        const uname = String(p.username || '').trim().toLowerCase();
        if (uname && SYNTHETIC_UNAME_RE.test(uname)) return false;
        if (p.email && isInternalOrSyntheticEmail(p.email)) return false;
        return true;
      });

      if (candidates.length > 0) {
        const candIds = candidates.map((c) => c.id).slice(0, 40);
        const [{ data: existingMembers }, { data: existingOffers }, { data: boundTicketOffers }] = await Promise.all([
          sb.from('club_members').select('user_id').in('user_id', candIds.slice(0, 40)),
          sb.from('club_invite_chip_offers').select('user_id').eq('club_id', KINGS_CLUB_ID).in('user_id', candIds.slice(0, 40)),
          sb.from('club_invite_promo_offers').select('user_id').eq('offer_type', 'ticket35').in('user_id', candIds.slice(0, 40)),
        ]);
        const inClubSet = new Set((existingMembers || []).map((m) => m.user_id));
        const hasOfferSet = new Set((existingOffers || []).map((o) => o.user_id));
        const hasTicket35Set = new Set((boundTicketOffers || []).map((o) => o.user_id));

        for (const c of candidates) {
          if (summary.auto_seeded >= 10 || Date.now() >= deadline) break;
          if (inClubSet.has(c.id) || hasOfferSet.has(c.id) || hasTicket35Set.has(c.id)) continue;

          let email = String(c.email || '').trim();
          if (!email && sb?.auth?.admin?.getUserById) {
            try {
              const { data: authRes } = await sb.auth.admin.getUserById(c.id);
              email = String(authRes?.user?.email || '').trim();
            } catch (_) {
              /* non-fatal */
            }
          }
          if (isInternalOrSyntheticEmail(email) || !validateSignupEmail(email).valid) continue;

          // The bell, the email and the text below are one message with one key.
          const invited = await push(`kings-club-invite-25:${c.id}`, c.id, async () => {
            const { error: insErr } = await sb.from('club_invite_chip_offers').insert({
              user_id: c.id,
              club_id: KINGS_CLUB_ID,
              union_id: MIDWAY_UNION_ID,
              invite_code: KINGS_CLUB_INVITE_CODE,
              amount: KINGS_CLUB_BONUS_CHIPS,
              status: 'pending',
              note: 'Auto-invited 24h independent non-club signup (25 free chips upon joining KINGS CLUB #25450)',
              notified_at: new Date(now).toISOString(),
            });
            if (insErr) return { ok: false, error: insErr.message };
            summary.auto_seeded += 1;
            try {
              await sb.rpc('fn_raise_notification', {
                p_user_id: c.id,
                p_type: 'club_invite',
                p_title: 'You Are Invited To KINGS CLUB + 25 Free Chips!',
                p_message: 'Dan (KingFish) invited you to join KINGS CLUB (#25450) in Club Arena. Join today and get 25 FREE chips added to your club wallet!',
                p_link: memberInvitePath(),
                p_data: {
                  club_id: KINGS_CLUB_ID,
                  club_code: 25450,
                  club_name: 'KINGS CLUB',
                  invite_code: KINGS_CLUB_INVITE_CODE,
                  bonus_chips: KINGS_CLUB_BONUS_CHIPS,
                  promotion: 'kings_club_invite_25',
                },
              });
            } catch (_) {
              /* non-fatal */
            }
            return { ok: true };
          });
          if (invited?.held) summary.held += 1;
        }
      }
    } catch (err) {
      summary.errors.push(`auto_seed: ${err?.message || err}`);
    }
  }

  // 1. Auto-disburse 25 free chips to any invited player who has joined KINGS CLUB
  try {
    const { data: claimData, error: claimErr } = await sb.rpc('fn_claim_club_invite_chip_offers', {
      p_user_id: null,
    });
    if (claimErr) {
      summary.errors.push(`claim_rpc: ${claimErr.message}`);
    } else if (claimData) {
      summary.claimed = Number(claimData.claimed_count || 0);
      summary.claim_failed = Number(claimData.failed_count || 0);
      // The status trigger refreshes the admission card, including on delayed claims.
    }
  } catch (err) {
    summary.errors.push(`claim_rpc: ${err?.message || err}`);
  }

  if (Date.now() >= deadline) return summary;

  // 2. Dispatch one-time branded email, 72h reminder, & SMS invites for pending offers.
  // Only offers with something left to send count against the 50 a run, so finished
  // ones that wait for the player to join never keep a new player out.
  let offersQuery = sb
    .from('club_invite_chip_offers')
    .select('id, user_id, club_id, invite_code, amount, note, email_sent_at, email_error, sms_sent_at, sms_error')
    .eq('status', 'pending');
  if (typeof offersQuery?.order === 'function') {
    offersQuery = offersQuery.order('created_at', { ascending: false });
  }
  const { data: pending, error: offerErr } = await offersQuery.limit(1000);

  if (offerErr) {
    summary.errors.push(`offers_query: ${offerErr.message}`);
    return summary;
  }
  if (!pending || pending.length === 0) return summary;

  const userIds = [...new Set(pending.map((o) => o.user_id))];
  const profileMap = new Map();
  for (let start = 0; start < userIds.length; start += 100) {
    const { data: profiles, error: profErr } = await sb
      .from('profiles')
      .select('id, username, full_name, email, phone')
      .in('id', userIds.slice(start, start + 100));
    if (profErr) {
      summary.errors.push(`offer_profiles: ${profErr.message}`);
      return summary;
    }
    for (const p of profiles || []) profileMap.set(p.id, p);
  }
  const offers = pending.reverse()
    .filter((o) => profileMap.has(o.user_id)
      && Object.values(inviteOfferWork(o, sendablePhone(profileMap.get(o.user_id).phone), now)).some(Boolean))
    .slice(0, 50);

  for (const offer of offers) {
    if (Date.now() >= deadline) break;
    const prof = profileMap.get(offer.user_id);
    const phone = sendablePhone(prof.phone);
    const work = inviteOfferWork(offer, phone, now);

    let email = String(prof.email || '').trim();
    if (!email && sb?.auth?.admin?.getUserById) {
      try {
        const { data: authRes } = await sb.auth.admin.getUserById(offer.user_id);
        email = String(authRes?.user?.email || '').trim();
      } catch (_) {
        /* non-fatal */
      }
    }

    const displayName = String(prof.full_name || prof.username || '').trim();
    const inviteUrl = `https://smarter.poker${memberInvitePath(offer.invite_code)}`;
    const amount = Number(offer.amount || KINGS_CLUB_BONUS_CHIPS);

    // 2a. Initial invite email channel (NOTE: delivery.mjs sendBulkEmail requires `to` as Array!)
    if (work.email && typeof sendEmail === 'function') {
      const check = validateSignupEmail(email);
      if (!email || !check.valid) {
        summary.emails_skipped_invalid += 1;
        await sb
          .from('club_invite_chip_offers')
          .update({
            email_error: `invalid_email:${email || 'empty'}`,
            updated_at: new Date(now).toISOString(),
          })
          .eq('id', offer.id);
      } else {
        try {
          const msg = buildKingsClubInviteEmail({ name: displayName, amount, inviteUrl });
          const res = await sendEmail({
            to: [email],
            subject: msg.subject,
            html: msg.html,
            text: msg.text,
            idempotencyKey: `kings-club-invite-25:${offer.user_id}`,
          });
          // Held for the one-a-day limit: nothing is stamped, the next hour asks again.
          if (res?.held) {
            summary.held += 1;
          } else if (res?.ok) {
            summary.emails_sent += 1;
            const { error: updErr } = await sb
              .from('club_invite_chip_offers')
              .update({
                email_sent_at: new Date(now).toISOString(),
                email_error: null,
                updated_at: new Date(now).toISOString(),
              })
              .eq('id', offer.id);
            if (updErr) summary.errors.push(`email_update(${offer.user_id}): ${updErr.message}`);
            log(`[kings-club-invite] emailed ${email}`);
          } else {
            if (res?.blocked) summary.blocked += 1; else summary.emails_failed += 1;
            const { error: updErr } = await sb
              .from('club_invite_chip_offers')
              .update({
                email_error: String(res?.error || 'send_failed').slice(0, 240),
                updated_at: new Date(now).toISOString(),
              })
              .eq('id', offer.id);
            if (updErr) summary.errors.push(`email_err_update(${offer.user_id}): ${updErr.message}`);
          }
        } catch (err) {
          summary.emails_failed += 1;
          summary.errors.push(`email(${offer.user_id}): ${err?.message || err}`);
        }
      }
    } else if (work.reminder && typeof sendEmail === 'function') {
      // 2b. Single polite 72-hour follow-up reminder for unclaimed offers
      const check = validateSignupEmail(email);
      if (email && check.valid) {
        try {
          const rem = buildKingsClubInviteReminderEmail({ name: displayName, amount, inviteUrl });
          const res = await sendEmail({
            to: [email],
            subject: rem.subject,
            html: rem.html,
            text: rem.text,
            idempotencyKey: `kings-club-invite-25-rem72:${offer.user_id}`,
          });
          if (res?.held) {
            summary.held += 1;
          } else if (res?.ok) {
            summary.reminders_72h_sent += 1;
            const nextNote = `${String(offer.note || '').trim()} ${REMINDER_72H_TAG}`.trim();
            const { error: updErr } = await sb
              .from('club_invite_chip_offers')
              .update({
                note: nextNote,
                updated_at: new Date(now).toISOString(),
              })
              .eq('id', offer.id);
            if (updErr) summary.errors.push(`rem72_update(${offer.user_id}): ${updErr.message}`);
            log(`[kings-club-invite] sent 72h reminder to ${email}`);
          } else {
            const nextNote = `${String(offer.note || '').trim()} ${REMINDER_72H_FAILED_TAG}`.trim();
            const { error: updErr } = await sb
              .from('club_invite_chip_offers')
              .update({
                note: nextNote,
                email_error: String(res?.error || 'reminder_72h_failed').slice(0, 240),
                updated_at: new Date(now).toISOString(),
              })
              .eq('id', offer.id);
            if (updErr) summary.errors.push(`rem72_err_update(${offer.user_id}): ${updErr.message}`);
          }
        } catch (err) {
          summary.errors.push(`rem72(${offer.user_id}): ${err?.message || err}`);
        }
      } else {
        const nextNote = `${String(offer.note || '').trim()} ${REMINDER_72H_TAG}`.trim();
        await sb
          .from('club_invite_chip_offers')
          .update({ note: nextNote, updated_at: new Date(now).toISOString() })
          .eq('id', offer.id);
      }
    }

    // 2c. SMS channel (only when a valid E.164 phone exists on file).
    // Stamp sms_error='no_phone' when no phone exists, so the row is finished until one is added.
    // Bounded recovery: retry once if a transient provider outage (e.g. Twilio 401/5xx)
    // previously failed, OR if a player who initially had 'no_phone' later verified/added a phone.
    if ((work.smsFirst || work.smsRetry) && typeof sendSms === 'function') {
      if (phone) {
        try {
          const body = buildKingsClubInviteSms({ name: displayName, amount, inviteUrl });
          const res = await sendSms(body, { to: phone, sb, messageKey: `kings-club-invite-25:${offer.user_id}` });
          const nextNote = work.smsRetry
            ? `${String(offer.note || '').trim()} ${SMS_RETRIED_TAG}`.trim()
            : offer.note;
          if (res?.held) {
            summary.held += 1;
          } else if (res?.ok) {
            summary.sms_sent += 1;
            const { error: updErr } = await sb
              .from('club_invite_chip_offers')
              .update({
                sms_sent_at: new Date(now).toISOString(),
                sms_error: null,
                ...(work.smsRetry ? { note: nextNote } : {}),
                updated_at: new Date(now).toISOString(),
              })
              .eq('id', offer.id);
            if (updErr) summary.errors.push(`sms_update(${offer.user_id}): ${updErr.message}`);
            log(`[kings-club-invite] texted ${phone}`);
          } else {
            if (res?.blocked) summary.blocked += 1; else summary.sms_failed += 1;
            const { error: updErr } = await sb
              .from('club_invite_chip_offers')
              .update({
                sms_error: String(res?.error || 'sms_failed').slice(0, 240),
                ...(work.smsRetry ? { note: nextNote } : {}),
                updated_at: new Date(now).toISOString(),
              })
              .eq('id', offer.id);
            if (updErr) summary.errors.push(`sms_err_update(${offer.user_id}): ${updErr.message}`);
          }
        } catch (err) {
          summary.sms_failed += 1;
          summary.errors.push(`sms(${offer.user_id}): ${err?.message || err}`);
        }
      } else if (work.smsFirst) {
        const { error: updErr } = await sb
          .from('club_invite_chip_offers')
          .update({
            sms_error: 'no_phone',
            updated_at: new Date(now).toISOString(),
          })
          .eq('id', offer.id);
        if (updErr) summary.errors.push(`sms_nophone_update(${offer.user_id}): ${updErr.message}`);
      }
    }
  }

  return summary;
}
