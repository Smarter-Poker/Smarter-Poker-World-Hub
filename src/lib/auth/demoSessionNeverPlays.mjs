/**
 * THE CLUB COMMANDER DEMO LOGIN IS NEVER A PLAYER (2026-12-31)
 *
 * `smarter.poker/commander/demo` is Club Commander, proxied onto this origin.
 * It signs itself in as the shared Club JAQK demo account the moment it opens,
 * and Commander and the Hub keep their session under one localStorage key
 * (`smarter-poker-auth`). So opening the demo replaced the player's own login:
 * a paying VIP came back to /hub as "Marcus Sterling", Not VIP, with an
 * unfinished profile, and Create Custom Avatar asked them to buy VIP.
 *
 * The demo now runs on commander.smarter.poker only (`redirects` in
 * vercel.json), where storage is separate. This module heals a browser that is
 * already holding the demo login on this origin: it is put away before anything
 * reads it, so the player is asked to sign in as themselves.
 *
 * Importing it runs it once. Keep the import FIRST in supabase.ts,
 * authUtils.js and authUtils.ts: they are what reads the stored session.
 *
 * Pinned by __tests__/the-demo-login-never-replaces-a-player.law.test.mjs.
 */

export const DEMO_LOGIN_EMAIL = 'demo@clubjaqk.com';

const SESSION_KEYS = ['smarter-poker-auth', 'smarter-poker-auth-backup'];
const COMMANDER_KEYS = [
    'commander_staff', 'commander_venue', 'commander_subscription',
    'commander_active_venue_id', 'commander_demo_mode',
];

const isDemoEmail = (value) => typeof value === 'string' && value.trim().toLowerCase() === DEMO_LOGIN_EMAIL;

function parse(raw) {
    try { return JSON.parse(raw); } catch { return null; }
}

/** The email a stored session or its backup envelope belongs to. */
function storedEmail(raw) {
    const value = raw ? parse(raw) : null;
    if (!value) return null;
    if (typeof value.session === 'string') return storedEmail(value.session);
    return value.user?.email || value.currentSession?.user?.email || null;
}

/**
 * Remove the demo account's login from this origin. Any other account's
 * session, and a real operator's Commander session, are left exactly as found.
 * @returns {boolean} true when a demo login was removed
 */
export function putAwayDemoSession(local, session) {
    if (!local) return false;
    let removed = false;
    try {
        const legacy = Object.keys(local).filter((k) => k.startsWith('sb-') && k.endsWith('-auth-token'));
        for (const key of [...SESSION_KEYS, ...legacy]) {
            if (!isDemoEmail(storedEmail(local.getItem(key)))) continue;
            local.removeItem(key);
            removed = true;
        }
        if (isDemoEmail(parse(local.getItem('commander_staff') || 'null')?.email)) {
            for (const key of COMMANDER_KEYS) local.removeItem(key);
        }
        // Without this, useRequireAuth takes its fast path for a login that is gone.
        if (removed) session?.removeItem('sp_auth_confirmed');
    } catch { /* storage blocked: there is no stored login to put away */ }
    return removed;
}

if (typeof window !== 'undefined') {
    try { putAwayDemoSession(window.localStorage, window.sessionStorage); } catch { /* storage blocked */ }
}
