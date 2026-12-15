/**
 * Open Club Commander (commander.smarter.poker) already signed in.
 *
 * Commander lives on its own origin, so its localStorage cannot see the hub
 * session. The hub mints a one-time SSO token (/api/auth/commander-sso) and
 * Commander redeems it at /auth/sso, which lands on the dashboard with no
 * password.
 *
 * 2026-11-27 root cause: the Commander card read
 * localStorage['smarter-poker-auth'].session.access_token. supabase-js v2
 * stores the session flat ({ access_token, refresh_token, user, ... }), so that
 * path was always undefined and every click fell through to the Commander
 * password form. The token must come from supabase.auth.getSession(), which
 * also refreshes an expired access token before it is handed over (a raw
 * localStorage copy can be an hour stale and the SSO endpoint rejects it).
 *
 * If there is no hub session, or the SSO hop fails, Commander's own login page
 * is still the right place to go: it bridges back through this origin
 * automatically before it ever shows the password form.
 */
import { supabase } from '../supabase';

const COMMANDER_ORIGIN = process.env.NEXT_PUBLIC_COMMANDER_URL || 'https://commander.smarter.poker';
export const COMMANDER_LOGIN_URL = `${COMMANDER_ORIGIN}/commander/login`;

export async function getCommanderSsoUrl() {
  const { data } = await supabase.auth.getSession();
  const accessToken = data?.session?.access_token;
  if (!accessToken) return null;
  const res = await fetch('/api/auth/commander-sso', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
    credentials: 'include',
  });
  const body = await res.json().catch(() => ({}));
  return res.ok && body?.url ? body.url : null;
}

export function isInstalledStandalonePwa(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return false;
  if (win.navigator?.standalone === true) return true;
  if (typeof win.matchMedia === 'function') {
    if (win.matchMedia('(display-mode: standalone)').matches) return true;
    if (win.matchMedia('(display-mode: fullscreen)').matches) return true;
  }
  return false;
}

/**
 * Resolve a Club Commander route URL safely for both normal browser tabs and
 * installed standalone/fullscreen PWAs. Inside a standalone PWA, jumping to
 * https://commander.smarter.poker forces iPadOS to open an out-of-scope
 * Safari bar; returning a same-origin relative /commander/... path keeps the
 * session chromeless via vercel.json rewrites.
 */
export function resolveCommanderHref(path = '/commander/login', win = typeof window !== 'undefined' ? window : null) {
  const raw = String(path || '/commander/login').trim();
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  if (isInstalledStandalonePwa(win)) {
    return normalized;
  }
  return `${COMMANDER_ORIGIN}${normalized}`;
}

/**
 * Client-side onClick interceptor for SSR-rendered SEO links pointing to
 * https://commander.smarter.poker/commander/... — preserves identical SSR/SEO
 * HTML while keeping installed Home Screen PWAs same-origin and chromeless.
 */
export function handleCommanderLinkClick(event, path = '/commander/login', win = typeof window !== 'undefined' ? window : null) {
  if (!isInstalledStandalonePwa(win)) return false;
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  const raw = String(path || '/commander/login').trim();
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  if (win?.location) {
    win.location.href = normalized;
  }
  return true;
}

export async function openClubCommander() {
  // Inside an installed Home Screen PWA (iPadOS/iOS/Android), jumping to a
  // second origin (commander.smarter.poker) exits the PWA scope and forces
  // iPadOS to open an out-of-scope SFSafariViewController bar with the URL
  // pinned across the top. Stay same-origin on /commander/login (which is
  // proxied by vercel.json and shares this origin's smarter-poker-auth
  // session) so Commander opens chromeless and signed in.
  if (isInstalledStandalonePwa()) {
    window.location.href = '/commander/login';
    return;
  }
  let target = COMMANDER_LOGIN_URL;
  try {
    const url = await getCommanderSsoUrl();
    if (url) target = url;
  } catch (e) {
    console.warn('[commander-sso] falling back to Commander login:', e?.message || e);
  }
  window.location.href = target;
}
