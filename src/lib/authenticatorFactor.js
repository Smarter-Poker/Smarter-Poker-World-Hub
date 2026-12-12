/**
 * AUTHENTICATOR APP (Supabase Auth MFA TOTP) ON THE SERVER (2026-12-11, wave 2).
 *
 * The secret of an authenticator factor lives only inside Supabase Auth
 * (GoTrue). The browser enrols and verifies codes through supabase-js
 * (src/lib/secondFactor/totp.js, the same module shape Club Arena and Club
 * Commander use); a verified code turns the browser's session into aal2 and
 * writes an amr entry { method: 'totp', timestamp } into the signed access
 * token. This server never sees a code or a secret: it reads that signed
 * token (signature verified) and, through the service role, which factors the
 * account holds.
 *
 * Used by pages/api/auth/mfa/authenticator.js (turn on, sign-in proof,
 * remove), check-trusted.js (which methods an account has) and disable.js
 * (turning the text code off leaves the authenticator in place).
 */
import { totpProofFromClaims } from './adminMfaProof.js';

/** A code must have been verified this recently to turn the app on, mint a proof, or remove it. */
export const FRESH_AUTHENTICATOR_CODE_MS = 5 * 60 * 1000;

/**
 * The account's authenticator factors through the service role.
 *   { ok: true, verified: [...], all: [...] }
 *   { ok: false, error }   could not tell; callers refuse
 */
export async function listAuthenticatorFactors(db, userId) {
    try {
        const api = db?.auth?.admin?.mfa;
        if (!api || typeof api.listFactors !== 'function') return { ok: false, error: new Error('auth admin mfa api unavailable') };
        const { data, error } = await api.listFactors({ userId });
        if (error) return { ok: false, error };
        const all = (Array.isArray(data?.factors) ? data.factors : []).filter((f) => f && f.factor_type === 'totp');
        return { ok: true, all, verified: all.filter((f) => f.status === 'verified') };
    } catch (error) {
        return { ok: false, error };
    }
}

/** Delete every authenticator factor the account holds. Stops at the first failure. */
export async function deleteAuthenticatorFactors(db, userId, factors) {
    try {
        for (const f of factors || []) {
            const { error } = await db.auth.admin.mfa.deleteFactor({ id: f.id, userId });
            if (error) return { ok: false, error };
        }
        return { ok: true };
    } catch (error) {
        return { ok: false, error };
    }
}

/** The bearer token on a request, or null. */
export function bearerTokenOf(req) {
    const raw = req?.headers?.authorization;
    const header = Array.isArray(raw) ? raw[0] : raw;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
    const token = header.slice(7).trim();
    return token || null;
}

/**
 * Was an authenticator code verified for THIS user within the last
 * `maxAgeMs`, and not before `notBefore` (ms, optional)? `claims` must be the
 * signature-verified claims of the request's own bearer.
 *   { ok: true, verifiedAt } | { ok: false, code }
 */
export function freshAuthenticatorProof(claims, userId, { now = Date.now(), maxAgeMs = FRESH_AUTHENTICATOR_CODE_MS, notBefore } = {}) {
    return totpProofFromClaims(claims, { expectedUserId: userId, now, ttlMs: maxAgeMs, notBefore });
}

/** A factor row's last change in ms (NaN when absent). */
export function factorChangedAtMs(row) {
    const raw = row?.updated_at;
    return typeof raw === 'string' && raw ? Date.parse(raw) : NaN;
}

/** Which second factors an account has turned on, from its row and its verified authenticator factors. */
export function factorMethods(row, verifiedAuthenticators) {
    const enabled = row?.enabled === true;
    const secret = String(row?.secret || '');
    const sms = enabled && secret !== 'totp';
    // null = could not tell (the factor list was unreadable). An
    // authenticator-only row is on whatever the list says.
    let authenticator;
    if (!enabled) authenticator = false;
    else if (secret === 'totp') authenticator = true;
    else if (Array.isArray(verifiedAuthenticators)) authenticator = verifiedAuthenticators.length > 0;
    else authenticator = null;
    return {
        sms,
        authenticator,
        preferred: authenticator === true ? 'authenticator' : sms ? 'sms' : null,
    };
}
