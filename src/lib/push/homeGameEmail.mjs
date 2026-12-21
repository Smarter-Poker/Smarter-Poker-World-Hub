// Email fallback for urgent Home Game alerts (2026-12-17).
//
// The database decides everything: which alert is urgent, that the player has
// no working push device (or that the push for this alert failed), that their
// Home Game alert preferences and mutes still allow it, the verified address,
// and the fixed text (group name, alert heading, game link; never a street
// address, gate code or host message). See
// supabase/migrations/20261217183142_home_game_alert_fatigue_and_email.sql.
// This worker only hands each claimed row to the platform's existing Resend
// path and records the provider's answer, exactly like the weekly rakeback
// receipts (src/lib/email/weeklyRakeback.mjs). The Idempotency-Key is the
// notification id, so a retry inside the provider's window cannot mail twice.
import { sendEmail } from '../dailyDigest/delivery.mjs';
import { featureOn } from '../home-games/featureSwitches.mjs';

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

// Only links the database built for smarter.poker are ever placed in an email.
export function safeGameLink(link) {
  return typeof link === 'string' && /^https:\/\/smarter\.poker\/[^\s"'<>]*$/.test(link) ? link : null;
}

export function homeGameEmailHtml({ subject, body, link }) {
  const paragraphs = String(body || '').split(/\n{2,}/).filter((p) => p && !p.startsWith('Open The Game: '))
    .map((p) => `<p style="margin:0 0 14px 0;">${escapeHtml(p)}</p>`).join('');
  const button = link
    ? `<p style="margin:0 0 18px 0;"><a href="${escapeHtml(link)}" style="display:inline-block;background:#1877F2;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px;">Open The Game</a></p>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>`
    + `<body style="margin:0;padding:24px;font-family:Inter,-apple-system,Segoe UI,Arial,sans-serif;font-size:15px;color:#1c1e21;background:#F9FAFB;">`
    + `<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:10px;padding:24px;">`
    + `<h1 style="font-size:18px;margin:0 0 14px 0;">${escapeHtml(subject)}</h1>${paragraphs}${button}</div></body></html>`;
}

// A short code only: the provider's error body can echo the recipient address.
export function failureCode(error) {
  const status = /^resend (\d{3})\b/.exec(String(error || ''));
  if (status) return `resend_${status[1]}`;
  if (/not configured/i.test(String(error || ''))) return 'email_not_configured';
  return 'provider_acceptance_unconfirmed';
}

export async function deliverHomeGameAlertEmails(db, send = sendEmail) {
  // Paused (hg_feature_switches): nothing is claimed, so nothing queues. On
  // resume, only alerts from the claim's own two-hour window are considered.
  if (!(await featureOn(db, 'alert_email_fallback'))) return { sent: 0, unconfirmed: 0, paused: true };
  const { data, error } = await db.rpc('hg_claim_alert_emails');
  if (error || !Array.isArray(data)) throw new Error('Home Game alert email lookup failed');
  const results = await Promise.all(data.map(async (row) => {
    const link = safeGameLink(row?.link);
    if (!row?.notification_id || !row.claim || !row.address || !row.subject || !row.body || !link) {
      if (row?.notification_id && row?.claim) {
        await db.rpc('hg_finish_alert_email', {
          p_notification: row.notification_id, p_claim: row.claim, p_provider_id: null, p_failure: 'incomplete_message',
        });
      }
      return false;
    }
    const result = await send({
      to: [row.address], from: 'Smarter.Poker <noreply@smarter.poker>',
      subject: row.subject, text: row.body, html: homeGameEmailHtml({ ...row, link }),
      idempotencyKey: `home-game-alert/${row.notification_id}`,
    });
    const accepted = !!(result?.ok && result.id);
    const ack = await db.rpc('hg_finish_alert_email', {
      p_notification: row.notification_id, p_claim: row.claim,
      p_provider_id: accepted ? String(result.id) : null,
      p_failure: accepted ? null : failureCode(result?.error),
    });
    return accepted && !ack.error && ack.data === true;
  }));
  return { sent: results.filter(Boolean).length, unconfirmed: results.filter((x) => !x).length };
}
