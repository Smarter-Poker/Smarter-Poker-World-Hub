import { refFromRedirect, isReferralInput } from './pendingSignupCodes.mjs';
import { isSafeRelativePath, normalizeInviteCode } from './clubInvite.js';
import { isArenaInviteCode } from './growth/arenaReferral.mjs';

const first = value => Array.isArray(value) ? value[0] : value;
export function linkedSignupReferral(query = {}) {
    const destination = first(query.redirect) || first(query.next);
    const nestedPath = isSafeRelativePath(destination) && /^\/hub\/club-arena\/invite\//.test(destination) ? new URL(destination, 'https://smarter.poker') : null;
    const invite = first(query.invite) || nestedPath?.searchParams.get('i');
    if (invite) return { code: String(invite).trim().toUpperCase(), kind: normalizeInviteCode(invite) ? 'club' : isArenaInviteCode(invite) ? 'arena' : undefined };
    const ref = first(query.ref);
    if (String(ref || '').trim().toLowerCase() === 'kingfish') return { code: 'KINGFISH', kind: 'player' };
    if (isReferralInput(ref) || normalizeInviteCode(ref) || isArenaInviteCode(ref)) return { code: String(ref).trim().toUpperCase() };
    const nested = nestedPath ? refFromRedirect(destination) : null;
    if (nested) return { code: nested, kind: 'player' };
    if (nestedPath?.searchParams.get('ref')?.trim().toLowerCase() === 'kingfish') return { code: 'KINGFISH', kind: 'player' };
    const alias = first(query.promo) || first(query.code);
    if (String(alias || '').trim().toLowerCase() === 'kingfish') return { code: 'KINGFISH', kind: 'player' };
    if (isReferralInput(alias)) return { code: String(alias).toUpperCase() };
    if (normalizeInviteCode(alias) || isArenaInviteCode(alias)) return { code: String(alias).toUpperCase(), maybePromo: true };
    return null;
}

export const REFERRAL_DRAFT_KEY = 'sp-public-signup-referral';

const REFERRAL_REQUEST_TIMEOUT_MS = 6000;
const REFERRAL_MAX_ATTEMPTS = 2;

export function formatClubDisplayName(rawName) {
    const raw = typeof rawName === 'string' ? rawName.replace(/\s+/g, ' ').trim() : '';
    if (!raw) return 'Club Arena';
    if (raw === raw.toUpperCase()) {
        return raw.toLowerCase().replace(/\b[a-z]/g, ch => ch.toUpperCase());
    }
    return raw.replace(/\b[a-z]/g, ch => ch.toUpperCase());
}

export function formatHostDisplayName(referral) {
    if (!referral || typeof referral !== 'object') return 'Your Host';
    const first = typeof referral.inviterFirstName === 'string' ? referral.inviterFirstName.trim() : '';
    const full = typeof referral.inviterName === 'string' ? referral.inviterName.trim() : '';
    const alias = typeof referral.alias === 'string' ? referral.alias.trim() : '';
    const primary = first || (full ? full.split(/\s+/)[0] : '');
    if (primary && alias && primary.toLowerCase() !== alias.toLowerCase()) {
        return `${primary} (${alias})`;
    }
    return full || alias || 'Your Host';
}

export function formatReferralInputValue(referral, linkCode = '') {
    if (referral) {
        if (referral.kind === 'club' || referral.kind === 'arena') {
            return referral.code || linkCode || referral.playerNumber || '';
        }
        return referral.playerNumber || referral.code || linkCode || '';
    }
    return linkCode || '';
}

function isTransientNetworkError(err) {
    if (!err) return false;
    if (err.name === 'AbortError') return true;
    const msg = String(err.message || '');
    return /load failed|failed to fetch|networkerror|network request failed|timed out|abort/i.test(msg);
}

export async function requestSignupReferral(mode, code = '', kind) {
    let lastError = null;
    for (let attempt = 0; attempt < REFERRAL_MAX_ATTEMPTS; attempt += 1) {
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = controller
            ? setTimeout(() => controller.abort(), REFERRAL_REQUEST_TIMEOUT_MS)
            : null;
        try {
            const response = await fetch('/api/auth/signup-referral', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mode, code, kind }),
                ...(controller ? { signal: controller.signal } : {}),
            });
            const result = await response.json();
            if (!response.ok) {
                throw Object.assign(
                    new Error(result.error || 'The Referral Code Could Not Be Verified. Please Try Again.'),
                    { status: response.status }
                );
            }
            return result;
        } catch (err) {
            lastError = err;
            if (!isTransientNetworkError(err) || attempt + 1 >= REFERRAL_MAX_ATTEMPTS) {
                if (isTransientNetworkError(err)) {
                    throw Object.assign(
                        new Error('Connection Timed Out Checking Your Invite. Please Tap Again.'),
                        { status: 503, transient: true }
                    );
                }
                throw err;
            }
            await new Promise(resolve => setTimeout(resolve, 250));
        } finally {
            if (timer) clearTimeout(timer);
        }
    }
    throw lastError;
}
