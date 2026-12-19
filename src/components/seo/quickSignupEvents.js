export const QUICK_SIGNUP_EVENT = 'sp:open-quick-signup';
export const QUICK_SIGNUP_STATE_EVENT = 'sp:quick-signup-state';

export function openQuickSignup(detail = {}) {
  if (typeof window === 'undefined') return false;
  try {
    window.dispatchEvent(new CustomEvent(QUICK_SIGNUP_EVENT, { detail }));
    return true;
  } catch (_) {
    return false;
  }
}
