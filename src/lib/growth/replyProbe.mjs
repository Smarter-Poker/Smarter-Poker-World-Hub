// Once a day, one email from the outreach domain to its own reply address.
// Resend must accept it, deliver it, call our webhook and let us read its text,
// so a venue's answer or "remove me" cannot disappear without anybody knowing.
import { randomUUID } from 'node:crypto';
import { sendTransactionalEmail } from '../email/transactionalEmail.mjs';
import { REPLY_PROBE, outreachSender, replyPathState } from './outreachIdentity.mjs';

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
