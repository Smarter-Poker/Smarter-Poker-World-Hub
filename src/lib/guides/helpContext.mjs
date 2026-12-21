/**
 * "Help for the screen you were just on."
 *
 * The hamburger menu's Help row leads to /hub/help from every World Hub
 * screen, but the Help page could not know which screen that was. When a
 * Help row is chosen, the menu records the current path here; the Help page
 * reads it once and, if a guide explains that screen, links straight to it.
 *
 * Session storage only: it never leaves the browser, and a fresh tab starts
 * with no origin. Every read and write is guarded, because storage can be
 * unavailable (private modes, blocked cookies) and Help must still render.
 * Law: __tests__/help-links-to-the-guide-for-your-screen.law.test.mjs
 */

export const HELP_ORIGIN_KEY = 'sp-help-from';

export function isHelpHref(href) {
  return typeof href === 'string' && /^\/hub\/help(?:[?#]|$)/.test(href);
}

export function rememberHelpOrigin(href, currentPath) {
  if (!isHelpHref(href)) return false;
  try {
    const path = String(currentPath || (typeof window !== 'undefined' ? window.location.pathname : '') || '');
    if (!path || isHelpHref(path)) return false;
    window.sessionStorage.setItem(HELP_ORIGIN_KEY, path.split(/[?#]/)[0]);
    return true;
  } catch {
    return false;
  }
}

export function takeHelpOrigin() {
  try {
    const value = window.sessionStorage.getItem(HELP_ORIGIN_KEY);
    window.sessionStorage.removeItem(HELP_ORIGIN_KEY);
    return value || null;
  } catch {
    return null;
  }
}

/** The guide for a screen path, trying the path and then its parents. */
export function guideForScreen(path, screenGuides) {
  if (!path || !screenGuides) return null;
  let current = String(path).split(/[?#]/)[0].replace(/\/$/, '');
  while (current && current !== '/hub') {
    if (Object.prototype.hasOwnProperty.call(screenGuides, current)) return screenGuides[current];
    current = current.slice(0, current.lastIndexOf('/'));
  }
  return null;
}
