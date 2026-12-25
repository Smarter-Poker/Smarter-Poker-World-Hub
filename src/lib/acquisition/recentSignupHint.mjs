/**
 * Zero-PII 24-hour returning-device signup hint.
 *
 * Prevents mobile ad visitors (especially inside Facebook/Instagram IAB) from
 * accidentally creating 2-3 duplicate accounts on the same phone within minutes
 * and tripping same-device promo anti-cheat (`duplicate_device`).
 *
 * Stores ONLY `{ provider, maskedAlias, createdAt }` in localStorage — never
 * raw email, phone, password, or user ID.
 */

export const RECENT_SIGNUP_HINT_KEY = 'sp_recent_signup_hint_v1';
export const RECENT_SIGNUP_HINT_TTL_MS = 24 * 60 * 60 * 1000;

const ALLOWED_PROVIDERS = new Set(['facebook', 'google', 'email', 'apple']);

export function maskSignupAlias(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (clean.includes('@')) {
    const [local, domain] = clean.split('@');
    if (!local || !domain) return '';
    const keep = local.slice(0, Math.min(2, local.length));
    return `${keep}***@${domain}`;
  }
  if (clean.length <= 3) return `${clean[0]}**`;
  const head = clean.slice(0, Math.min(3, clean.length - 1));
  const tail = clean.slice(-1);
  return `${head}***${tail}`;
}

export function normalizeHintProvider(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  return ALLOWED_PROVIDERS.has(clean) ? clean : 'account';
}

export function formatHintProviderLabel(provider) {
  const norm = normalizeHintProvider(provider);
  if (norm === 'facebook') return 'Facebook';
  if (norm === 'google') return 'Google';
  if (norm === 'apple') return 'Apple';
  if (norm === 'email') return 'Email';
  return 'Your Account';
}

export function writeRecentSignupHint(storage, { provider = 'email', alias = '', nowMs = Date.now() } = {}) {
  if (!storage || typeof storage.setItem !== 'function') return null;
  const record = {
    provider: normalizeHintProvider(provider),
    maskedAlias: maskSignupAlias(alias),
    createdAt: Number.isFinite(nowMs) ? nowMs : Date.now(),
  };
  try {
    storage.setItem(RECENT_SIGNUP_HINT_KEY, JSON.stringify(record));
    return record;
  } catch {
    return null;
  }
}

export function readRecentSignupHint(storage, nowMs = Date.now()) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(RECENT_SIGNUP_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const createdAt = Number(parsed.createdAt || 0);
    if (!Number.isFinite(createdAt) || createdAt <= 0) return null;
    const age = (Number.isFinite(nowMs) ? nowMs : Date.now()) - createdAt;
    if (age < 0 || age > RECENT_SIGNUP_HINT_TTL_MS) {
      clearRecentSignupHint(storage);
      return null;
    }
    return {
      provider: normalizeHintProvider(parsed.provider),
      providerLabel: formatHintProviderLabel(parsed.provider),
      maskedAlias: typeof parsed.maskedAlias === 'string' ? parsed.maskedAlias.slice(0, 48) : '',
      createdAt,
    };
  } catch {
    return null;
  }
}

export function clearRecentSignupHint(storage) {
  if (!storage || typeof storage.removeItem !== 'function') return;
  try {
    storage.removeItem(RECENT_SIGNUP_HINT_KEY);
  } catch {
    /* ignore storage failures */
  }
}
