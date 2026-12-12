/**
 * Tell the server a sign-in just completed in this browser (2026-12-11).
 * Fire-and-forget: never awaited, never throws, never delays navigation.
 * `keepalive` lets the request finish while the page navigates away. The
 * server sets the HttpOnly device cookie and sends any new-device notice.
 */
export function reportSignInDevice(accessToken, reason = 'sign_in') {
    try {
        if (typeof window === 'undefined' || typeof fetch !== 'function') return;
        if (typeof accessToken !== 'string' || accessToken.length < 20) return;
        fetch('/api/auth/sign-in-device', {
            method: 'POST',
            keepalive: true,
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
            body: JSON.stringify({ reason: reason === 'seen' ? 'seen' : 'sign_in' }),
        }).catch(() => {});
    } catch (_error) {
        /* a report must never break a sign-in */
    }
}
