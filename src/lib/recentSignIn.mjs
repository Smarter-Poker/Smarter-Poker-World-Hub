/**
 * Was this session's sign-in recent? (2026-12-08, review finding F2.13)
 *
 * A Supabase access token carries `amr`, the methods that authenticated the
 * SESSION and when: [{ method: 'password' | 'otp' | 'oauth' | 'recovery' |
 * 'mfa/totp' ..., timestamp: <unix seconds> }]. A refresh keeps the session's
 * amr, so the newest timestamp is when the person last proved who they are,
 * not when the token was minted. An irreversible action (closing the
 * account) without a second factor asks for a sign-in inside this window.
 *
 * Call it only with a token the caller has already verified
 * (getServerUserWithFallback): this reads the payload, it does not check the
 * signature. Anything unreadable answers { ok: false }: could not tell is
 * never recent.
 */
export const RECENT_SIGN_IN_MAX_AGE_SEC = 15 * 60;

function decodePayload(token) {
    if (typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[1]) return null;
    try {
        const json = Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
        const payload = JSON.parse(json);
        return payload && typeof payload === 'object' ? payload : null;
    } catch (_error) {
        return null;
    }
}

export function bearerTokenOf(req) {
    const header = req?.headers?.authorization || req?.headers?.Authorization || '';
    return typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

/**
 * @returns {{ ok: boolean, signedInAt: number|null, maxAgeSec: number }}
 */
export function recentSignIn(token, { userId = '', nowMs = Date.now(), maxAgeSec = RECENT_SIGN_IN_MAX_AGE_SEC } = {}) {
    const payload = decodePayload(token);
    if (!payload) return { ok: false, signedInAt: null, maxAgeSec };
    // The token must be the one that identified the caller.
    if (userId && payload.sub !== userId) return { ok: false, signedInAt: null, maxAgeSec };
    const stamps = Array.isArray(payload.amr)
        ? payload.amr.map(entry => Number(entry?.timestamp)).filter(n => Number.isFinite(n) && n > 0)
        : [];
    if (!stamps.length) return { ok: false, signedInAt: null, maxAgeSec };
    const signedInAt = Math.max(...stamps);
    const ageSec = nowMs / 1000 - signedInAt;
    // A stamp from the future (clock skew beyond a minute) is not trusted.
    return { ok: ageSec <= maxAgeSec && ageSec >= -60, signedInAt, maxAgeSec };
}
