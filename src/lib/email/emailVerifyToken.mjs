/**
 * EMAIL VERIFICATION TOKEN (Dan, 2026-12-02)
 *
 * Owner direction for the KingFish signup bonus: "they have to verify there
 * phone number and email to qualify."
 *
 * Supabase "Confirm email" has been off since 2026-10-22, so a password
 * signup's auth email is auto-confirmed and proves nothing. This token is what
 * proves it: an HMAC-SHA256 signed link sent to the address on the account.
 * Opening it shows the player controls that inbox. It carries the user id and
 * a hash of the address it was sent to, so a link issued for an old address
 * stops working when the account email changes. Nothing is stored.
 *
 * Server only (Node `crypto`).
 */
import crypto from 'crypto';

export const EMAIL_VERIFY_TTL_HOURS = 72;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function secretFor(explicit) {
    if (typeof explicit === 'string' && explicit.trim()) return explicit.trim();
    return (
        process.env.EMAIL_VERIFY_SECRET ||
        process.env.PROMO_SIGNUP_SECRET ||
        process.env.NEWSLETTER_UNSUBSCRIBE_SECRET ||
        process.env.CRON_SECRET ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        ''
    ).trim();
}

function b64url(input) {
    return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(input) {
    const n = String(input || '').replace(/-/g, '+').replace(/_/g, '/');
    return Buffer.from(n + (n.length % 4 === 0 ? '' : '='.repeat(4 - (n.length % 4))), 'base64').toString('utf8');
}

export function emailFingerprint(email) {
    return crypto.createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex').slice(0, 24);
}

export function signEmailVerifyToken({ userId, email, ttlHours = EMAIL_VERIFY_TTL_HOURS, nowMs = Date.now(), secret } = {}) {
    const key = secretFor(secret);
    if (!key || !UUID.test(String(userId || '')) || !String(email || '').includes('@')) return '';
    const exp = Math.floor(nowMs / 1000) + Math.max(1, Number(ttlHours) || EMAIL_VERIFY_TTL_HOURS) * 3600;
    const payload = b64url(JSON.stringify({ v: 1, u: String(userId).toLowerCase(), e: emailFingerprint(email), exp }));
    const sig = b64url(crypto.createHmac('sha256', key).update(`email-verify.${payload}`).digest());
    return `${payload}.${sig}`;
}

/** Returns `{ valid: true, userId, emailHash, exp }` or `{ valid: false, reason }`. Constant-time signature check. */
export function verifyEmailVerifyToken(token, { nowMs = Date.now(), secret } = {}) {
    const raw = typeof token === 'string' ? token.trim() : '';
    if (!raw || raw.length > 512) return { valid: false, reason: 'missing' };
    const key = secretFor(secret);
    if (!key) return { valid: false, reason: 'unconfigured' };
    const dot = raw.indexOf('.');
    if (dot <= 0 || dot !== raw.lastIndexOf('.')) return { valid: false, reason: 'malformed' };
    const payload = raw.slice(0, dot);
    const sig = raw.slice(dot + 1);
    if (!/^[A-Za-z0-9_-]+$/.test(payload) || !/^[A-Za-z0-9_-]+$/.test(sig)) return { valid: false, reason: 'malformed' };
    const expected = b64url(crypto.createHmac('sha256', key).update(`email-verify.${payload}`).digest());
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { valid: false, reason: 'bad_signature' };
    let parsed;
    try { parsed = JSON.parse(unb64url(payload)); } catch { return { valid: false, reason: 'bad_payload' }; }
    if (!parsed || parsed.v !== 1 || !UUID.test(String(parsed.u || '')) || !/^[0-9a-f]{24}$/.test(String(parsed.e || ''))) {
        return { valid: false, reason: 'bad_payload' };
    }
    const exp = Number(parsed.exp);
    if (!Number.isFinite(exp) || exp <= Math.floor(nowMs / 1000)) return { valid: false, reason: 'expired' };
    return { valid: true, userId: parsed.u, emailHash: parsed.e, exp };
}
