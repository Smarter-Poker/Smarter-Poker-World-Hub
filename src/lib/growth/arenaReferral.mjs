/**
 * Arena invite-a-friend loop.
 *
 * Each account has one 8-character code, derived from the user id so the
 * link is stable before and after it is stored. A friend who signs up with
 * /r/<code> or ?invite=<code> and then plays a hand earns both people play
 * chips, once per new account.
 *
 * Club Share & Invite codes are 7 characters. These codes are 8, so the two
 * invite systems do not claim each other's links.
 *
 * Chips are play chips. Nothing here states a cash value.
 */

export const REFERRAL_BONUS_CHIPS = 1000;
export const REFERRER_DAILY_CAP = 10;
export const ARENA_INVITE_STORAGE_KEY = 'sp-arena-friend-invite';
export const ARENA_INVITE_BANNER = 'Friend Invite: 1,000 Play Chips After Your First Hand';
export const REFERRER_SOURCE = 'arena_referral_referrer';
export const REFEREE_SOURCE = 'arena_referral_referee';

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const CODE_RE = /^[a-z0-9]{8}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function firstQuery(value) {
    if (Array.isArray(value)) return value[0];
    return value;
}

export function normalizeArenaInviteCode(value) {
    const code = String(value == null ? '' : value).trim().toLowerCase();
    return CODE_RE.test(code) ? code : null;
}

export function isArenaInviteCode(value) {
    return normalizeArenaInviteCode(value) != null;
}

/** Same user id always produces the same code. A non-uuid produces none. */
export function inviteCodeForUser(userId) {
    const hex = String(userId || '').replace(/-/g, '').toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(hex)) return null;
    let out = '';
    for (let i = 0; i < 8; i += 1) {
        const slice = hex.slice(i * 4, i * 4 + 4);
        out += ALPHABET[parseInt(slice, 16) % ALPHABET.length];
    }
    return out;
}

export function referralPaths(code) {
    const normalized = normalizeArenaInviteCode(code);
    if (!normalized) return null;
    return {
        code: normalized,
        path: `/r/${normalized}`,
        signupPath: `/auth/signup?invite=${encodeURIComponent(normalized)}`,
    };
}

export function shareUrlFor(code, origin = 'https://smarter.poker') {
    const paths = referralPaths(code);
    if (!paths) return null;
    const base = String(origin || 'https://smarter.poker').replace(/\/$/, '');
    return `${base}${paths.path}`;
}

export function rememberArenaInvite(code, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
    const normalized = normalizeArenaInviteCode(code);
    if (!normalized || !storage) return null;
    try {
        storage.setItem(ARENA_INVITE_STORAGE_KEY, normalized);
    } catch {
        return null;
    }
    return normalized;
}

export function readArenaInvite(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
    if (!storage) return null;
    try {
        return normalizeArenaInviteCode(storage.getItem(ARENA_INVITE_STORAGE_KEY));
    } catch {
        return null;
    }
}

export function arenaInviteFromQuery(query = {}) {
    return normalizeArenaInviteCode(firstQuery(query.invite));
}

export function sameAccount(left, right) {
    const a = String(left || '').trim().toLowerCase();
    const b = String(right || '').trim().toLowerCase();
    return UUID_RE.test(a) && a === b;
}

/**
 * Abuse decision for one new account. The database unique key on the new
 * account is the backstop; this is the rule the grant follows.
 *
 * referrerAwardsToday counts pending and rewarded invites opened today.
 * Rejected attempts do not spend the daily cap.
 */
export function evaluateReferral({
    referrerId,
    refereeId,
    refereeAlreadyClaimed = false,
    referrerAwardsToday = 0,
    dailyCap = REFERRER_DAILY_CAP,
} = {}) {
    if (!UUID_RE.test(String(referrerId || '')) || !UUID_RE.test(String(refereeId || ''))) {
        return { ok: false, reason: 'invalid_account' };
    }
    if (sameAccount(referrerId, refereeId)) return { ok: false, reason: 'self_referral' };
    if (refereeAlreadyClaimed) return { ok: false, reason: 'already_referred' };
    const cap = Number.isFinite(dailyCap) ? dailyCap : REFERRER_DAILY_CAP;
    const used = Number.isFinite(referrerAwardsToday) ? referrerAwardsToday : 0;
    if (used >= cap) return { ok: false, reason: 'daily_cap' };
    return { ok: true, reason: 'accepted' };
}

export function referralGrantKeys(referrerId, refereeId) {
    const referrer = String(referrerId || '').toLowerCase();
    const referee = String(refereeId || '').toLowerCase();
    return {
        referrer: `arena_referral_referrer:${referrer}:${referee}`,
        referee: `arena_referral_referee:${referee}`,
    };
}

/** A hand has been played when the play-facts check says so. */
export function firstHandQualifies(hasPlayed) {
    return hasPlayed === true;
}
