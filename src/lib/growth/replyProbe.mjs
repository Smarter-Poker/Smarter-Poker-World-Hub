// Once a day, one email from the outreach domain to its own reply address.
// Resend must accept it, deliver it, call our webhook and let us read its text,
// so a venue's answer or "remove me" cannot disappear without anybody knowing.
import { randomUUID } from 'node:crypto';
import { sendTransactionalEmail } from '../email/transactionalEmail.mjs';
import { POSTAL_ADDRESS } from '../email/postalAddress.mjs';
import { buildGrowthUnsubscribeUrl, readColdOutreachOptOut } from './growthEventLifecycle.server.mjs';
import { REPLY_PROBE, emailFingerprint, outreachSender, ownerApproved, replyPathState } from './outreachIdentity.mjs';

const EVERY_MS = 23 * 3600000;

export async function runReplyProbe(db, { now = Date.now(), env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const { from } = outreachSender(REPLY_PROBE.token, env);
  // Without the mail account that owns the domain there is no reply path to prove.
  if (!from) return { state: null, reason: 'not_configured' };
  const { data: saved, error } = await db.from('cron_health_log').select('metadata').eq('cron_name', REPLY_PROBE.job).maybeSingle();
  if (error) return { state: null, reason: 'unreadable' };
  const last = saved?.metadata || {};
  const state = replyPathState(last, now);
  // A broken path is tried again each hour, so a repair shows the same day.
  if (state === 'waiting' || (state === 'working' && now - Date.parse(last.sentAt) < EVERY_MS)) return { state };

  const nonce = randomUUID();
  const sentAt = new Date(now).toISOString();
  const save = (metadata, failure = null) => db.from('cron_health_log').upsert({ cron_name: REPLY_PROBE.job, last_run_at: sentAt,
    last_status: failure ? 'error' : 'success', last_duration_ms: 0, error_message: failure, metadata }, { onConflict: 'cron_name' }).select('cron_name');
  // Saved before it is sent: the answer can be back within a second.
  const { error: unsaved } = await save({ nonce, sentAt, previous: state });
  if (unsaved) return { state: null, reason: 'unsaved' };
  const line = `Reply check ${nonce}`;
  const mail = await sendTransactionalEmail({ to: REPLY_PROBE.address, from, subject: 'Daily Reply Check', text: line, html: `<p>${line}</p>`,
    idempotencyKey: `organizer-reply-probe-${nonce}`, env, fetchImpl });
  if (!mail.ok) {
    await save({ nonce, sentAt, sendError: mail.error }, `Reply check not sent: ${mail.error}`);
    return { state: 'broken', reason: mail.error };
  }
  return { state: 'waiting', sent: true };
}

// One letter, to one person, in the exact words the owner approved, once.
// The saved row holds the letter and his approval of it. A changed word, another
// address, an opt-out or a letter already sent stops it. Nothing here writes a
// letter, and no follow-up exists.
export const LETTER = 'letter';
const TABLE = 'growth_auto_outreach_queue';
const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const linked = (s) => escape(s).replace(/https:\/\/[^\s<]+/g, (url) => `<a href="${url}">${url}</a>`);

export async function sendApprovedLetters(db, { now = Date.now(), env = process.env, fetchImpl = globalThis.fetch, optedOut = readColdOutreachOptOut } = {}) {
  if (env.GROWTH_AUTO_OUTREACH_DISABLED === '1') return { sent: 0, reason: 'switched_off' };
  const { data, error } = await db.from(TABLE).select('id, tracking_token, prospect_email, prospect_phone, metadata')
    .eq('outreach_status', 'queued').not('metadata->letter', 'is', null).order('created_at', { ascending: true }).limit(5);
  if (error) return { sent: 0, reason: 'unreadable' };
  const at = new Date(now).toISOString();
  let sent = 0;
  for (const row of data || []) {
    const { subject, text } = row.metadata?.letter || {};
    if (!subject || !text || !ownerApproved(row, LETTER, emailFingerprint({ subject, text }))) continue;
    const to = row.prospect_email.trim().toLowerCase();
    const save = (patch, from) => db.from(TABLE).update({ ...patch, updated_at: at }).eq('id', row.id).eq('outreach_status', from).select('id');
    const sender = outreachSender(row.tracking_token, env);
    if (!sender.from) continue; // Never from a no-reply address: the answer has to reach the owner.
    const refused = await optedOut(db, to, row.prospect_phone || null);
    if (refused === null) continue; // Unreadable is not permission; the next run asks again.
    if (refused) { await save({ outreach_status: 'unsubscribed' }, 'queued'); continue; }
    const { data: mine } = await save({ outreach_status: 'sending' }, 'queued');
    if (mine?.length !== 1) continue;
    const stop = buildGrowthUnsubscribeUrl(`email:${to}`, `email:${to}`);
    const html = `<div style="color:#111827;font-family:Arial,sans-serif;font-size:15px;line-height:1.6;max-width:580px;">${
      text.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;">${linked(p).replace(/\n/g, '<br>')}</p>`).join('')
    }<p style="font-size:12px;color:#6b7280;margin:22px 0 0;">Smarter.Poker, ${escape(POSTAL_ADDRESS)}. <a href="${escape(stop)}" style="color:#6b7280;">Unsubscribe</a></p></div>`;
    const mail = await sendTransactionalEmail({ to, subject, html, text: `${text}\n\nSmarter.Poker, ${POSTAL_ADDRESS}. Unsubscribe: ${stop}`,
      idempotencyKey: `approved-letter-${row.id}`, ...sender, headers: { 'List-Unsubscribe': `<${stop}>` }, env, fetchImpl });
    // A letter whose sending is in doubt is never tried again by itself.
    await save(mail.ok ? { outreach_status: 'touch1_sent', touch_count: 1, touch1_sent_at: at, resend_message_id: mail.id, last_error: null, next_touch_after: null }
      : { outreach_status: 'failed', last_error: `letter_not_sent:${mail.error}`.slice(0, 160) }, 'sending');
    if (mail.ok) sent += 1;
  }
  return { sent };
}
