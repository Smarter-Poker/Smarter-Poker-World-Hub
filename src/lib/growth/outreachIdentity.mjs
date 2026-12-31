import { createHash } from 'node:crypto';
import { usingProAccount } from '../email/resendAccount.mjs';

const DEFAULT_OUTREACH_DOMAIN = 'outreach.smarter.poker';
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
