/**
 * Phase 24: Hard-Coded Email Domain & Typo Validation Guard
 * ============================================================================
 * Prevents unreachable typo accounts (e.g. `user@gmail` missing `.com`,
 * `user@gmial.com`, `user@yaho.com`) during Quick Signup and /auth/signup.
 */

const COMMON_DOMAIN_TYPOS = Object.freeze({
  // Missing TLD
  gmail: 'gmail.com',
  yahoo: 'yahoo.com',
  hotmail: 'hotmail.com',
  outlook: 'outlook.com',
  icloud: 'icloud.com',
  aol: 'aol.com',
  protonmail: 'protonmail.com',
  live: 'live.com',
  // Common character transpositions / drops
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.om': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'iclould.com': 'icloud.com',
  'icoud.com': 'icloud.com',
  'icloud.con': 'icloud.com',
});

const STRICT_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,24}$/i;

export function suggestEmailDomainFix(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0 || atIdx !== clean.lastIndexOf('@')) return null;
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (!local || !domain) return null;
  const fixedDomain = COMMON_DOMAIN_TYPOS[domain];
  if (!fixedDomain) return null;
  return `${local}@${fixedDomain}`;
}

export function validateSignupEmail(raw) {
  const email = String(raw || '').trim().toLowerCase();
  if (!email) {
    return { valid: false, email: '', suggestion: null, error: 'Please Enter Your Email Address.' };
  }
  if (email.includes(' ') || email.includes('..')) {
    return { valid: false, email, suggestion: null, error: 'Please Enter A Valid Email Address.' };
  }
  const suggestion = suggestEmailDomainFix(email);
  if (suggestion) {
    return {
      valid: false,
      email,
      suggestion,
      error: `Did You Mean ${suggestion}? Please Check Your Email Domain.`,
    };
  }
  if (!STRICT_EMAIL_RE.test(email)) {
    return {
      valid: false,
      email,
      suggestion: null,
      error: 'Please Enter A Complete Email Address (For Example, name@gmail.com).',
    };
  }
  return { valid: true, email, suggestion: null, error: null };
}

export function needsEmailRepair(raw) {
  const email = String(raw || '').trim().toLowerCase();
  if (!email) return { needsRepair: false, suggestion: null };
  const check = validateSignupEmail(email);
  return {
    needsRepair: !check.valid,
    suggestion: check.suggestion,
    error: check.error,
  };
}
