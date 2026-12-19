/**
 * Pure Node-safe anti-burner duplicate risk classifier for club invite tickets.
 * Re-exported by `hostInviteTicketAlert.mjs`.
 */
import { createHash } from 'node:crypto';

function sha256Hex(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

/**
 * Canonicalize an email for duplicate-ticket detection: strips Gmail/Googlemail
 * dot tricks and `+tag` sub-addresses (`d.a.n+1@gmail.com` -> `dan@gmail.com`).
 */
export function canonicalizeEmailForDuplicateCheck(email) {
  if (typeof email !== 'string') return '';
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.indexOf('@');
  if (at <= 0 || at === trimmed.length - 1) return '';
  let local = trimmed.slice(0, at);
  let domain = trimmed.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  const plusIdx = local.indexOf('+');
  if (plusIdx > 0) local = local.slice(0, plusIdx);
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  if (!local || !domain) return '';
  return `${local}@${domain}`;
}

export function hashCanonicalEmail(email) {
  const canonical = canonicalizeEmailForDuplicateCheck(email);
  return canonical ? sha256Hex(canonical) : '';
}

/**
 * Pure risk classifier for free tournament ticket eligibility.
 * Flags Gmail plus/dot aliases, repeat canonical emails, same-device signups,
 * and prior abuse-log hits so hosts can spot burner ticket farming instantly.
 */
export function assessInviteDuplicateRisk({
  email = '',
  priorCanonicalEmailCount = 0,
  priorDeviceCount = 0,
  abuseLogCount = 0,
  phoneVerified = false,
} = {}) {
  const flags = [];
  const raw = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const at = raw.indexOf('@');
  if (at > 0 && raw.slice(0, at).includes('+')) {
    flags.push('plus_alias_email');
  }
  if (priorCanonicalEmailCount > 0) {
    flags.push('duplicate_canonical_email');
  }
  if (priorDeviceCount > 0) {
    flags.push('shared_device_invite');
  }
  if (abuseLogCount > 0) {
    flags.push('signup_abuse_history');
  }
  if (!phoneVerified) {
    flags.push('phone_unverified');
  }

  let riskLevel = 'low';
  if (
    flags.includes('duplicate_canonical_email') ||
    flags.includes('signup_abuse_history') ||
    (flags.includes('shared_device_invite') && flags.includes('plus_alias_email'))
  ) {
    riskLevel = 'high';
  } else if (flags.includes('shared_device_invite') || flags.includes('plus_alias_email')) {
    riskLevel = 'medium';
  }
  return { riskLevel, riskFlags: flags };
}
