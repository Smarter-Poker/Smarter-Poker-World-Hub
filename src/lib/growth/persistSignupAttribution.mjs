/**
 * Put where a new account came from on its own row, once, for the owner's
 * report. It runs on every page load, so everything that can be answered from
 * the session is answered there: signed out, older than 30 days or already
 * saved from this device costs no request. The server keeps the first row.
 */
import { firstTouchMetadata } from '../acquisition/firstTouch.mjs';

const NEW_ACCOUNT_MS = 30 * 24 * 60 * 60 * 1000;
// v2: every v1 mark was made by a server that recorded nothing (see recentAccount).
export const attributionSavedKey = (userId) => `sp:signup-attribution:v2:${userId}`;

export async function persistSignupAttribution({
    win = typeof window !== 'undefined' ? window : null,
    fetchImpl = globalThis.fetch,
    now = Date.now(),
} = {}) {
    try {
        const session = JSON.parse(win.localStorage.getItem('smarter-poker-auth') || 'null');
        const user = session?.user;
        const age = now - Date.parse(user?.created_at || '');
        if (!session?.access_token || !user?.id || !(age < NEW_ACCOUNT_MS)) return false;
        const saved = attributionSavedKey(user.id);
        if (win.localStorage.getItem(saved) === '1') return false;
        const response = await fetchImpl('/api/growth/attribution', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({ attribution: firstTouchMetadata(win, now) || {} }),
        });
        if (!response.ok) return false;
        win.localStorage.setItem(saved, '1');
        return true;
    } catch {
        return false;
    }
}
