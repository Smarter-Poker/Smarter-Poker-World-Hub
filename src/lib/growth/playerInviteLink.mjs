/**
 * Personal player invite links.
 *
 * Every player already has a player number and a Referral Crew code. The
 * public share address is /join/<code>, which binds the same signup referral
 * the form reads from ?ref=. Arena chip invites stay on /r/<code>.
 *
 * Rewards stay on the existing catalog: 500 Diamonds to the referrer and 100
 * to the new player, paid by fn_settle_signup_referral after phone, email and
 * KINGS CLUB. This file never names an amount the ledger does not already pay.
 */

import { isReferralInput } from '../pendingSignupCodes.mjs';

export const PLAYER_INVITE_ORIGIN = 'https://smarter.poker';
export const REFERRAL_DAILY_PAID_CAP = 10;

const PLAYER_NUMBER = /^[0-9]{1,9}$/;

export function normalizePlayerInviteCode(value) {
    const raw = Array.isArray(value) ? value[0] : value;
    if (typeof raw !== 'string' && typeof raw !== 'number') return null;
    const code = String(raw).trim().toUpperCase();
    if (!isReferralInput(code)) return null;
    if (PLAYER_NUMBER.test(code)) return String(Number(code));
    return code;
}

export function playerInvitePath(code) {
    const normalized = normalizePlayerInviteCode(code);
    return normalized ? `/join/${encodeURIComponent(normalized)}` : null;
}

export function playerInviteUrl(code, origin = PLAYER_INVITE_ORIGIN) {
    const path = playerInvitePath(code);
    if (!path) return `${String(origin || PLAYER_INVITE_ORIGIN).replace(/\/$/, '')}/auth/signup`;
    return `${String(origin || PLAYER_INVITE_ORIGIN).replace(/\/$/, '')}${path}`;
}

export function playerInviteSignupHref(code) {
    const normalized = normalizePlayerInviteCode(code);
    return normalized
        ? `/auth/signup?ref=${encodeURIComponent(normalized)}`
        : '/auth/signup';
}

export function codeFromJoinPath(pathname) {
    if (typeof pathname !== 'string') return null;
    const match = /^\/join\/([^/?#]+)/.exec(pathname);
    if (!match) return null;
    try {
        return normalizePlayerInviteCode(decodeURIComponent(match[1]));
    } catch {
        return null;
    }
}
