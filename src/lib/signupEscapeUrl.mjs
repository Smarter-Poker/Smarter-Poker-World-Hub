/**
 * Build a clean, PII-free URL when a lead copies their signup link out of a
 * Meta / social In-App Browser (IAB) into Safari or Chrome.
 *
 * Preserves the club invite code and non-PII ad attribution parameters
 * (`utm_*`, `ref`, `pt`) so switching browsers never loses Kings Club branding
 * or campaign attribution, while stripping any personal prefill params.
 */

const PRESERVED_PARAMS = [
  'invite',
  'offer',
  'ref',
  'pt',
  'fbclid',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
];

const PII_PARAMS = new Set([
  'fn', 'first', 'first_name', 'firstName',
  'ln', 'last', 'last_name', 'lastName',
  'name', 'full_name', 'fullName',
  'email', 'phone', 'tel', 'mobile',
]);

export function buildEscapeSignupUrl(currentHref, { inviteCode = '', offer = '', origin = 'https://smarter.poker' } = {}) {
  const cleanCode = typeof inviteCode === 'string' ? inviteCode.trim().toUpperCase() : '';
  const cleanOffer = typeof offer === 'string' ? offer.trim().slice(0, 64) : '';
  let parsed = null;
  try {
    parsed = new URL(String(currentHref || ''), origin);
  } catch {
    parsed = null;
  }

  const params = new URLSearchParams();
  if (parsed) {
    for (const key of PRESERVED_PARAMS) {
      if (PII_PARAMS.has(key)) continue;
      const val = parsed.searchParams.get(key);
      if (typeof val === 'string' && val.trim()) {
        params.set(key, val.trim().slice(0, 128));
      }
    }
  }
  if (cleanOffer && !params.has('offer')) {
    params.set('offer', cleanOffer);
  }

  if (cleanCode && /^[A-HJ-NP-Z2-9]{7}$/.test(cleanCode)) {
    // Prefer the canonical short /i/<CODE> link so iOS/Android Safari opens
    // with the exact branded Kings Club invite + preserved UTM/offer attribution.
    params.delete('invite');
    const qs = params.toString();
    const baseOrigin = parsed?.origin || origin;
    return `${baseOrigin}/i/${encodeURIComponent(cleanCode)}${qs ? `?${qs}` : ''}`;
  }

  if (parsed) {
    const qs = params.toString();
    return `${parsed.origin}${parsed.pathname}${qs ? `?${qs}` : ''}`;
  }
  return `${origin}/auth/signup`;
}

/**
 * Convert an https:// URL into an Android Chrome intent:// URI so players
 * inside Facebook/Instagram/Messenger on Android can break out into Chrome
 * in one tap while preserving invite, offer, and UTM parameters.
 * Fails closed (returns '') for non-https or malformed URLs.
 */
export function buildAndroidChromeIntentUrl(pageUrl) {
  let u;
  try {
    u = new URL(String(pageUrl || ''));
  } catch {
    return '';
  }
  if (u.protocol !== 'https:') return '';
  const fallback = encodeURIComponent(u.toString());
  const path = `${u.host}${u.pathname}${u.search}`;
  return `intent://${path}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
}
