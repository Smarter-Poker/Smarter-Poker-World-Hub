/**
 * App-store-safe Micro Tasks mode.
 *
 * Inside a native app or its webview, only surveys and first-party tasks are
 * shown. Game-install and other store-install offers stay on the website.
 *
 * Detection is an OR of native signals. A query, body, or cookie cannot turn
 * store-safe mode off. Spoofing a native signal on the website only hides more,
 * never shows more.
 *
 * Policy (read 2026-12-27):
 * - Apple App Review Guidelines 3.2.2(x), last updated 2026-10-16:
 *   https://developer.apple.com/app-store/review/guidelines/
 *   Apps must not force users to download other apps or take other
 *   store-related actions. In-app actions such as completing a level or
 *   watching an ad may be incentivized. Offer walls that pay for installing
 *   other apps have been rejected under this rule.
 * - Apple 3.1.5(v) separately bars cryptocurrency apps from paying for
 *   downloads of other apps.
 * - Google Play Developer Program Policy, User Ratings, Reviews, and Installs
 *   (effective 2026-12-09):
 *   https://support.google.com/googleplay/android-developer/answer/18977446
 *   and https://support.google.com/googleplay/android-developer/answer/9898684
 *   Developers must not manipulate placement, including incentivizing users
 *   to install other apps as the app's main functionality. Rewarded ads the
 *   user opts into are a separate, allowed case.
 */

export const NATIVE_APP_ORIGINS = Object.freeze([
  'capacitor://localhost',
  'https://localhost',
  'ionic://localhost',
]);

export const NATIVE_APP_HEADER = 'x-smarter-native-app';

const NATIVE_UA_RE = /Capacitor|SmarterPokerApp|ClubArenaApp/i;

function headerOf(req, name) {
  const headers = req?.headers || {};
  const raw = headers[name] ?? headers[name.toLowerCase()] ?? headers[name.toUpperCase()];
  if (Array.isArray(raw)) return String(raw[0] || '').trim();
  return String(raw || '').trim();
}

function originFromReferer(referer) {
  try {
    return new URL(referer).origin;
  } catch {
    return '';
  }
}

/** True when any native-app signal is present. Query and body are ignored. */
export function isNativeAppRequest(req) {
  const origin = headerOf(req, 'origin');
  if (NATIVE_APP_ORIGINS.includes(origin)) return true;
  const refererOrigin = originFromReferer(headerOf(req, 'referer'));
  if (NATIVE_APP_ORIGINS.includes(refererOrigin)) return true;
  const marked = headerOf(req, NATIVE_APP_HEADER).toLowerCase();
  if (marked === '1' || marked === 'true' || marked === 'yes') return true;
  if (NATIVE_UA_RE.test(headerOf(req, 'user-agent'))) return true;
  return false;
}

const FIRST_PARTY = new Set(['smarter', 'smarterpoker']);
const INSTALL_CATEGORIES = new Set([
  'app-installs',
  'games',
  'cpi',
  'cpe',
  'install',
  'app_install',
  'app-install',
]);

function categoryOf(offer) {
  return String(offer?.category || '').trim().toLowerCase();
}

function providerOf(offer) {
  return String(offer?.provider || '').trim().toLowerCase();
}

/** Surveys and first-party tasks may appear in the native app. Install offers may not. */
export function allowedInStoreSafeMode(offer) {
  if (!offer || typeof offer !== 'object') return false;
  if (FIRST_PARTY.has(providerOf(offer))) return true;
  const category = categoryOf(offer);
  if (category === 'surveys' || category === 'survey') return true;
  if (INSTALL_CATEGORIES.has(category)) return false;
  // Unknown partner categories stay off the native list: an install offer
  // miscategorized as "other" is the Apple/Google failure mode.
  return false;
}

export function filterStoreSafeOffers(offers, storeSafe) {
  const rows = Array.isArray(offers) ? offers : [];
  if (!storeSafe) return rows;
  return rows.filter(allowedInStoreSafeMode);
}

export const STORE_SAFE_BLOCKED = Object.freeze({
  ok: false,
  code: 'store_safe_blocked',
  error: 'This Task Is Not Available In The App. Surveys And Smarter.Poker Tasks Stay Open.',
});
