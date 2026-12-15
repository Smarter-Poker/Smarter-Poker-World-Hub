/**
 * Phase 24: KINGS CLUB 25-Chip Join Bonus & Branded Invite Runner
 * ============================================================================
 * 1. Claims any pending club_invite_chip_offers where the invited player has
 *    joined KINGS CLUB (#25450), disbursing 25 free promo chips atomically from
 *    the Midway Union promo wallet through fn_claim_club_invite_chip_offers.
 * 2. Sends the one-time branded KINGS CLUB invite email (via Resend) and SMS
 *    (via Twilio, when a valid phone is on file) to pending offers whose
 *    email_sent_at / sms_sent_at is still NULL, recording exact receipts.
 */

import { sendablePhone } from '../welcomeBack/run.mjs';
import { validateSignupEmail } from './emailValidation.mjs';

export const KINGS_CLUB_ID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
export const KINGS_CLUB_INVITE_URL = 'https://smarter.poker/i/ZG9YGMZ';
export const KINGS_CLUB_BONUS_CHIPS = 25;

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
  ].join('\n');

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>`
    + `<body style="margin:0;padding:0;background:#05070a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e7edf3;">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#05070a;"><tr><td align="center" style="padding:28px 12px;">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#0b0f14;border:1px solid #1e293b;"><tr><td style="padding:30px 26px;">`
    + `<div style="color:#38bdf8;font-size:16px;font-weight:800;letter-spacing:3px;">SMARTER.POKER</div>`
    + `<div style="padding:18px 0 8px 0;color:#ffffff;font-size:22px;font-weight:800;">You Are Invited To ${esc(clubName)} + ${esc(amount)} Free Chips</div>`
    + `<div style="padding:0 0 18px 0;font-size:15px;line-height:1.6;color:#cbd5e1;">${esc(greeting)}, Dan (KingFish) personally invited you to join <b>${esc(clubName)} (Club #${esc(clubCode)})</b> in Club Arena. Join today and get <b>${esc(amount)} FREE chips</b> automatically added to your club wallet.</div>`
    + `<a href="${esc(inviteUrl)}" style="display:inline-block;background:#38bdf8;color:#04111d;text-decoration:none;font-weight:800;font-size:15px;padding:14px 24px;">Join ${esc(clubName)} &amp; Claim ${esc(amount)} Free Chips</a>`
    + `<div style="padding:22px 0 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">Club Code: #${esc(clubCode)} &middot; Invite Link: ${esc(inviteUrl)}</div>`
    + `</td></tr></table></td></tr></table></body></html>`;

  return { subject, text, html };
}

export function buildKingsClubInviteSms({
  name = '',
  amount = KINGS_CLUB_BONUS_CHIPS,
  inviteUrl = KINGS_CLUB_INVITE_URL,
  clubName = 'KINGS CLUB',
} = {}) {
  const prefix = name ? `${name}, ` : '';
  return `Smarter.Poker: ${prefix}Dan (KingFish) invited you to join ${clubName} (#25450) with ${amount} FREE chips! Join here: ${inviteUrl}`;
}

/**
 * Runs inside the hourly /api/cron/signup-welcome-back schedule (zero net-new
 * crons). Safe, idempotent, and bounded by deadline.
 */
export async function runKingsClubInviteOffers(
  sb,
  { sendEmail, sendSms, log = () => {}, deadline = Date.now() + 20_000 } = {},
) {
  const summary = {
    claimed: 0,
    claim_failed: 0,
    emails_sent: 0,
    emails_failed: 0,
    emails_skipped_invalid: 0,
    sms_sent: 0,
    sms_failed: 0,
    errors: [],
  };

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
    }
  } catch (err) {
    summary.errors.push(`claim_rpc: ${err?.message || err}`);
  }

  if (Date.now() >= deadline) return summary;

  // 2. Dispatch one-time branded email & SMS invites for pending offers not yet emailed/texted
  const { data: offers, error: offerErr } = await sb
    .from('club_invite_chip_offers')
    .select('id, user_id, club_id, invite_code, amount, email_sent_at, email_error, sms_sent_at, sms_error')
    .eq('status', 'pending')
    .or('email_sent_at.is.null,sms_sent_at.is.null')
    .limit(50);

  if (offerErr) {
    summary.errors.push(`offers_query: ${offerErr.message}`);
    return summary;
  }
  if (!offers || offers.length === 0) return summary;

  const userIds = offers.map((o) => o.user_id).slice(0, 50);
  const { data: profiles } = await sb
    .from('profiles')
    .select('id, username, full_name, email, phone')
    .in('id', userIds.slice(0, 50));

  const profileMap = new Map((profiles || []).map((p) => [p.id, p]));

  for (const offer of offers) {
    if (Date.now() >= deadline) break;
    const prof = profileMap.get(offer.user_id);
    if (!prof) continue;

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
    const inviteUrl = `https://smarter.poker/i/${offer.invite_code || 'ZG9YGMZ'}`;
    const amount = Number(offer.amount || KINGS_CLUB_BONUS_CHIPS);

    // Email channel
    if (!offer.email_sent_at && !offer.email_error && typeof sendEmail === 'function') {
      const check = validateSignupEmail(email);
      if (!email || !check.valid) {
        summary.emails_skipped_invalid += 1;
        await sb
          .from('club_invite_chip_offers')
          .update({
            email_error: `invalid_email:${email || 'empty'}`,
            updated_at: new Date().toISOString(),
          })
          .eq('id', offer.id);
      } else {
        try {
          const msg = buildKingsClubInviteEmail({ name: displayName, amount, inviteUrl });
          const res = await sendEmail({
            to: email,
            subject: msg.subject,
            html: msg.html,
            text: msg.text,
            idempotencyKey: `kings-club-invite-25:${offer.user_id}`,
          });
          if (res?.ok) {
            summary.emails_sent += 1;
            await sb
              .from('club_invite_chip_offers')
              .update({
                email_sent_at: new Date().toISOString(),
                email_error: null,
                updated_at: new Date().toISOString(),
              })
              .eq('id', offer.id);
            log(`[kings-club-invite] emailed ${email}`);
          } else {
            summary.emails_failed += 1;
            await sb
              .from('club_invite_chip_offers')
              .update({
                email_error: String(res?.error || 'send_failed').slice(0, 240),
                updated_at: new Date().toISOString(),
              })
              .eq('id', offer.id);
          }
        } catch (err) {
          summary.emails_failed += 1;
          summary.errors.push(`email(${offer.user_id}): ${err?.message || err}`);
        }
      }
    }

    // SMS channel (only when a valid E.164 phone exists on file)
    if (!offer.sms_sent_at && !offer.sms_error && typeof sendSms === 'function') {
      const phone = sendablePhone(prof.phone);
      if (phone) {
        try {
          const body = buildKingsClubInviteSms({ name: displayName, amount, inviteUrl });
          const res = await sendSms(body, { to: phone });
          if (res?.ok) {
            summary.sms_sent += 1;
            await sb
              .from('club_invite_chip_offers')
              .update({
                sms_sent_at: new Date().toISOString(),
                sms_error: null,
                updated_at: new Date().toISOString(),
              })
              .eq('id', offer.id);
            log(`[kings-club-invite] texted ${phone}`);
          } else {
            summary.sms_failed += 1;
            await sb
              .from('club_invite_chip_offers')
              .update({
                sms_error: String(res?.error || 'sms_failed').slice(0, 240),
                updated_at: new Date().toISOString(),
              })
              .eq('id', offer.id);
          }
        } catch (err) {
          summary.sms_failed += 1;
          summary.errors.push(`sms(${offer.user_id}): ${err?.message || err}`);
        }
      }
    }
  }

  return summary;
}
