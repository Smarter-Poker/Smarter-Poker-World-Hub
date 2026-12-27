/**
 * After first touch is stored, persist it onto the signed-in user row.
 * The API ignores accounts older than 30 days and never overwrites a row.
 */
import { firstTouchMetadata } from '../acquisition/firstTouch.mjs';

function accessToken() {
    try {
        return JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}')?.access_token || null;
    } catch {
        return null;
    }
}

export async function persistSignupAttribution(fetchImpl = typeof fetch === 'function' ? fetch : null) {
    if (!fetchImpl || typeof window === 'undefined') return null;
    const token = accessToken();
    if (!token) return null;
    const attribution = firstTouchMetadata(window, Date.now()) || {};
    try {
        const res = await fetchImpl('/api/growth/attribution', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ attribution }),
        });
        return res.ok;
    } catch {
        return false;
    }
}
