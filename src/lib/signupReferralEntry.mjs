import { refFromRedirect, isReferralInput } from './pendingSignupCodes.mjs';
import { isSafeRelativePath, normalizeInviteCode } from './clubInvite.js';
import { isArenaInviteCode } from './growth/arenaReferral.mjs';

const first = value => Array.isArray(value) ? value[0] : value;

/**
 * The referral a Club Arena return path carries (2026-12-22). Every link a
 * player can share names the sender: tables, tournaments and Lightning games
 * as ?i=<club code>, the short link as /i/<club code>, the invite page as
 * ?ref=<player>. A signed-out friend reaches signup or login with that path as
 * ?redirect=. Only /invite/<club> used to be read, so the sender of every
 * other link was lost. `ref` counts only on the invite page: elsewhere it is a
 * campaign tag. `invite` on a game path is a seat-hold token, never a referral.
 */
function returnPathReferral(destination) {
    if (!isSafeRelativePath(destination)) return null;
    const url = new URL(destination, 'https://smarter.poker');
    const page = /^\/hub\/club-arena(\/.*)?$/.exec(url.pathname);
    if (!page) return null;
    const path = page[1] || '/';
    const club = normalizeInviteCode(url.searchParams.get('i')) || normalizeInviteCode(/^\/i\/([^/]+)\/?$/.exec(path)?.[1]);
    if (club) return { code: club, kind: 'club' };
    if (!/^\/invite(\/|$)/.test(path)) return null;
    const ref = String(url.searchParams.get('ref') || '').trim().toUpperCase();
    if (ref === 'KINGFISH') return { code: ref, kind: 'player' };
    const number = refFromRedirect(destination);
    if (number) return { code: number, kind: 'player' };
    return isReferralInput(ref) ? { code: ref, kind: 'crew' } : null;
}

export function linkedSignupReferral(query = {}) {
    const destination = first(query.redirect) || first(query.next);
    const nested = returnPathReferral(destination);
    const invite = first(query.invite) || (nested?.kind === 'club' ? nested.code : null);
    if (invite) return { code: String(invite).trim().toUpperCase(), kind: normalizeInviteCode(invite) ? 'club' : isArenaInviteCode(invite) ? 'arena' : undefined };
    const ref = first(query.ref);
    if (String(ref || '').trim().toLowerCase() === 'kingfish') return { code: 'KINGFISH', kind: 'player' };
    if (isReferralInput(ref) || normalizeInviteCode(ref) || isArenaInviteCode(ref)) return { code: String(ref).trim().toUpperCase() };
    if (nested) return nested;
    const alias = first(query.promo) || first(query.code);
    if (String(alias || '').trim().toLowerCase() === 'kingfish') return { code: 'KINGFISH', kind: 'player' };
    if (isReferralInput(alias)) return { code: String(alias).toUpperCase() };
    if (normalizeInviteCode(alias) || isArenaInviteCode(alias)) return { code: String(alias).toUpperCase(), maybePromo: true };
    return null;
}

export const REFERRAL_DRAFT_KEY = 'sp-public-signup-referral';
function isTransientNetworkError(err) {
    const msg = String(err?.message || err || '').toLowerCase();
    return err?.name === 'AbortError' || err?.name === 'TimeoutError'
        || msg.includes('load failed') || msg.includes('failed to fetch') || msg.includes('network');
}
export async function requestSignupReferral(mode, code = '', kind) {
    const attempt = async () => {
        const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
            ? AbortSignal.timeout(6000)
            : undefined;
        const response = await fetch('/api/auth/signup-referral', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode, code, kind }),
            ...(signal ? { signal } : {}),
        });
        const result = await response.json();
        if (!response.ok) throw Object.assign(new Error(result.error || 'The Referral Code Could Not Be Verified. Please Try Again.'), { status: response.status });
        return result;
    };
    try {
        return await attempt();
    } catch (err) {
        if (!err?.status && isTransientNetworkError(err)) {
            await new Promise((r) => setTimeout(r, 350));
            return await attempt();
        }
        throw err;
    }
}
