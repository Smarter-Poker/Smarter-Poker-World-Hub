import { createHash } from 'node:crypto';
import { usingProAccount } from '../email/resendAccount.mjs';

const DEFAULT_OUTREACH_DOMAIN = 'outreach.smarter.poker';
export const OUTREACH_DOMAIN = DEFAULT_OUTREACH_DOMAIN;
const VALID_DOMAIN_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/**
 * Parses `env.OUTREACH_SENDING_DOMAINS` (comma-separated verified outreach subdomains),
 * defaulting strictly to `['outreach.smarter.poker']` when unset or empty so existing
 * verified Resend Pro DNS never breaks.
 */
export function listOutreachSendingDomains(env = process.env) {
  const raw = typeof env?.OUTREACH_SENDING_DOMAINS === 'string'
    ? env.OUTREACH_SENDING_DOMAINS.trim()
    : '';
  if (!raw) return [DEFAULT_OUTREACH_DOMAIN];

  const seen = new Set();
  const domains = [];
  for (const part of raw.split(',')) {
    const cleaned = String(part || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/\.+$/, '');
    if (!cleaned || cleaned.includes('..') || !VALID_DOMAIN_RE.test(cleaned)) continue;
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      domains.push(cleaned);
    }
  }
  return domains.length > 0 ? domains : [DEFAULT_OUTREACH_DOMAIN];
}

/**
 * Deterministically selects a verified sending domain from `listOutreachSendingDomains(env)`
 * by hashing `trackingToken` so Touch 1/2/3 and replies for a prospect stay on one consistent domain.
 */
export function selectOutreachSendingDomain(trackingToken, env = process.env) {
  const domains = listOutreachSendingDomains(env);
  if (domains.length <= 1) return domains[0] || DEFAULT_OUTREACH_DOMAIN;
  const seed = String(trackingToken || '');
  const digest = createHash('sha256').update(seed).digest();
  const idx = digest.readUInt32BE(0) % domains.length;
  return domains[idx];
}

/** Organizer outreach leaves from its own domain, so a complaint cannot hurt sign-in and receipt mail. */
export function outreachSender(trackingToken, env = process.env) {
  if (!usingProAccount(env)) return { replyTo: 'organizers@smarter.poker' };
  const rawCode = /^ao_([0-9a-f]{20,40})$/i.exec(String(trackingToken || ''))?.[1];
  const code = rawCode ? rawCode.toLowerCase() : '';
  const domain = selectOutreachSendingDomain(trackingToken, env);
  return {
    from: `Dan at Smarter.Poker <dan@${domain}>`,
    replyTo: `organizers${code ? '+' + code : ''}@${domain}`,
  };
}

/** The queue row a reply belongs to, even when a colleague answers from another address. */
export function outreachTokenFromRecipients(to, env = process.env) {
  const configuredDomains = new Set(listOutreachSendingDomains(env));
  configuredDomains.add(DEFAULT_OUTREACH_DOMAIN);
  for (const item of Array.isArray(to) ? to : [to]) {
    const raw = String(item?.email || item || '');
    const m = /organizers\+([0-9a-f]{20,40})@([a-z0-9.-]+\.[a-z]{2,16})/i.exec(raw);
    if (!m) continue;
    const code = m[1].toLowerCase();
    const host = m[2].toLowerCase().replace(/\.+$/, '');
    if (
      configuredDomains.has(host) ||
      host === 'smarter.poker' ||
      host.endsWith('.smarter.poker')
    ) {
      return 'ao_' + code;
    }
  }
  return null;
}

// Nothing goes to a business in the owner's name until he has approved it (owner,
// December 31, 2026). An approval names one recipient and the exact wording he
// was shown, saved on the row as metadata.ownerApproval = { recipient, touches,
// fingerprints, at, words }. Another address, another follow-up or one changed
// word needs a new approval. Being queued is a draft, never permission.
export function emailFingerprint({ subject = '', text = '' } = {}) {
  const words = `${subject}\n${text}`.replace(/https?:\/\/\S+/g, '#').replace(/\s+/g, ' ').trim();
  return createHash('sha256').update(words).digest('hex');
}
export function ownerApproved(row, touch, fingerprint = null) {
  const given = row?.metadata?.ownerApproval;
  const recipient = String(row?.prospect_email || '').trim().toLowerCase();
  return Boolean(given?.at && given.words && recipient && given.recipient === recipient
    && Array.isArray(given.touches) && given.touches.includes(touch)
    && Array.isArray(given.fingerprints) && (fingerprint === null || given.fingerprints.includes(fingerprint)));
}
// Automatic answers to a business that writes back. The draft reaches the owner; he answers.
export const AUTO_REPLIES_APPROVED = false;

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
