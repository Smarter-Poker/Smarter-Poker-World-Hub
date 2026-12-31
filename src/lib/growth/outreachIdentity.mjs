import { usingProAccount } from '../email/resendAccount.mjs';

const OUTREACH_DOMAIN = 'outreach.smarter.poker';
/** Organizer outreach leaves from its own domain, so a complaint cannot hurt sign-in and receipt mail. */
export function outreachSender(trackingToken, env = process.env) {
  if (!usingProAccount(env)) return { replyTo: 'organizers@smarter.poker' };
  const rawCode = /^ao_([0-9a-f]{20,40})$/i.exec(String(trackingToken || ''))?.[1];
  const code = rawCode ? rawCode.toLowerCase() : '';
  return { from: `Dan at Smarter.Poker <dan@${OUTREACH_DOMAIN}>`, replyTo: `organizers${code ? '+' + code : ''}@${OUTREACH_DOMAIN}` };
}
/** The queue row a reply belongs to, even when a colleague answers from another address. */
export function outreachTokenFromRecipients(to) {
  for (const item of Array.isArray(to) ? to : [to]) {
    const code = /organizers\+([0-9a-f]{20,40})@outreach\.smarter\.poker/i.exec(String(item?.email || item || ''))?.[1];
    if (code) return 'ao_' + code.toLowerCase();
  }
  return null;
}

// The reply path is proved every day by one email from us to our own reply
// address (replyProbe.mjs sends it). Its code belongs to no business.
export const REPLY_PROBE = Object.freeze({
  token: 'ao_' + 'c0de'.repeat(7), job: 'organizer-reply-probe', address: `organizers+${'c0de'.repeat(7)}@${OUTREACH_DOMAIN}`,
});
export const REPLY_PROBE_MARK = /Reply check ([0-9a-f-]{36})/i;

/** Records the daily email when it comes back with its text readable. null when this is a person's reply. */
export async function recordReplyProbe(db, event, nowIso = new Date().toISOString()) {
  const data = event?.data || {};
  if (outreachTokenFromRecipients(data.to || data.recipients) !== REPLY_PROBE.token) return null;
  const nonce = REPLY_PROBE_MARK.exec(`${data.text || ''} ${data.html || ''}`)?.[1] || null;
  const { data: saved, error } = await db.from('cron_health_log').select('metadata').eq('cron_name', REPLY_PROBE.job).maybeSingle();
  if (error) throw error;
  // Only the email we are waiting for counts, and only when its text arrived.
  if (!nonce || saved?.metadata?.nonce !== nonce) return { probe: true, matched: false };
  const { error: failed } = await db.from('cron_health_log')
    .update({ last_status: 'success', error_message: null, metadata: { ...saved.metadata, receivedAt: nowIso } })
    .eq('cron_name', REPLY_PROBE.job).select('cron_name');
  if (failed) throw failed;
  return { probe: true, matched: true };
}

/** 'working', 'waiting' (sent under an hour ago) or 'broken'. null when it has never run. */
export function replyPathState(metadata, nowMs = Date.now()) {
  const sent = Date.parse(metadata?.sentAt);
  if (!Number.isFinite(sent)) return null;
  if (Date.parse(metadata.receivedAt) >= sent) return nowMs - sent < 50 * 3600000 ? 'working' : 'broken';
  return !metadata.sendError && nowMs - sent < 3600000 ? 'waiting' : 'broken';
}
