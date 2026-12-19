/**
 * Opening the quick signup sheet, without the sheet.
 *
 * Every page has a button that opens it and almost nobody presses one, so the
 * sheet itself (with the welcome banner it imports, 42 KB) is fetched on the
 * first press. See QuickSignupOnDemand.jsx.
 */
export const QUICK_SIGNUP_EVENT = 'sp:open-quick-signup';
export const QUICK_SIGNUP_STATE_EVENT = 'sp:quick-signup-state';

export const BASIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function sanitizeRedirect(raw) {
  const value = String(raw || '').trim();
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/auth')) {
    return '/hub';
  }
  return value;
}

export function openQuickSignup(detail = {}) {
  if (typeof window === 'undefined') return false;
  try {
    window.dispatchEvent(new CustomEvent(QUICK_SIGNUP_EVENT, { detail }));
    return true;
  } catch (_) {
    return false;
  }
}

export function buildSignupUrl({ redirectPath = '/hub', unlockKey = '', source = 'seo-unlock', email = '' } = {}) {
  const safeRedirect = sanitizeRedirect(redirectPath);
  const params = new URLSearchParams();
  params.set('redirect', safeRedirect);
  if (unlockKey) params.set('unlock', String(unlockKey).slice(0, 64));
  if (source) params.set('src', String(source).slice(0, 64));
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (cleanEmail && BASIC_EMAIL_RE.test(cleanEmail)) {
    params.set('email', cleanEmail.slice(0, 120));
  }
  return `/auth/signup?${params.toString()}`;
}

// A press made while the sheet is still arriving. The sheet takes it on mount.
let waiting = null;
export function holdQuickSignup(detail) {
  waiting = detail || {};
}
export function takeHeldQuickSignup() {
  const held = waiting;
  waiting = null;
  return held;
}
