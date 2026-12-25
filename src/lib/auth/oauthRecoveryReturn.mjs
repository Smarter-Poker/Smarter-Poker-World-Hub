/**
 * Pure helper to build the recovery `/auth/signup` href when a user hits an
 * OAuth error, cancels Facebook/Google login, or lands on phone-only OAuth
 * email recovery inside `/auth/callback`.
 *
 * Preserves non-PII club invite & Meta ad attribution parameters (`ref`,
 * `invite`, `offer`, `utm_*`, `fbclid`, `pt`) so the visitor NEVER drops back
 * onto an unbranded generic signup form, while strictly stripping PII and
 * transient error/provider parameters.
 */

const PRESERVED_RECOVERY_KEYS = Object.freeze([
  'ref',
  'invite',
  'offer',
  'pt',
  'fbclid',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'redirect',
  'next',
]);

function firstStr(val) {
  if (Array.isArray(val)) return firstStr(val[0]);
  return typeof val === 'string' ? val.trim() : '';
}

function isSafeRelativeTarget(raw) {
  const s = firstStr(raw);
  return Boolean(s && s.startsWith('/') && !s.startsWith('//') && !/^\/auth(?:\/|\?|$)/i.test(s) && !/[\u0000-\u0020\\]/.test(s));
}

export function buildOAuthRecoverySignupHref(savedSearch = '', fallbackQuery = null) {
  const kept = new URLSearchParams();
  if (typeof savedSearch === 'string' && savedSearch.trim()) {
    const clean = savedSearch.trim().replace(/^\?/, '');
    const parsed = new URLSearchParams(clean);
    for (const key of PRESERVED_RECOVERY_KEYS) {
      const val = parsed.get(key);
      if (!val || !val.trim()) continue;
      if ((key === 'redirect' || key === 'next') && !isSafeRelativeTarget(val)) continue;
      kept.set(key, val.trim().slice(0, 180));
    }
  }

  if (fallbackQuery && typeof fallbackQuery === 'object') {
    const signupRef = firstStr(fallbackQuery.signup_referral);
    if (signupRef && !kept.has('ref') && !kept.has('invite') && /^[A-Za-z0-9_-]{1,32}$/.test(signupRef)) {
      kept.set('ref', signupRef);
    }
    for (const key of PRESERVED_RECOVERY_KEYS) {
      if (kept.has(key)) continue;
      const val = firstStr(fallbackQuery[key]);
      if (!val) continue;
      if ((key === 'redirect' || key === 'next') && !isSafeRelativeTarget(val)) continue;
      kept.set(key, val.slice(0, 180));
    }
  }

  const qs = kept.toString();
  return qs ? `/auth/signup?${qs}` : '/auth/signup';
}
