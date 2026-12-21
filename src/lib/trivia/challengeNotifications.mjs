/**
 * Trivia 1v1 challenge notifications (2026-12-17, ledger 186).
 *
 * A targeted challenge, a rematch invite and an acceptance used to reach the
 * other player only as a realtime message, which arrives only while the PvP
 * page is open. A player who was away never learned they had been challenged,
 * and a challenger never learned that their challenge had been accepted and
 * their 30-minute clock had started.
 *
 * Every path that creates or accepts a challenge, whoever the other player is,
 * calls these two functions, so the bell entry and the push are the same for
 * every opponent: no notification, copy or timing may differ by who accepted.
 * They never throw: a notification failure must never undo a challenge.
 */
import { notify } from '../notify.js';

export const TRIVIA_CHALLENGE_RECEIVED = 'trivia_challenge_received';
export const TRIVIA_CHALLENGE_ACCEPTED = 'trivia_challenge_accepted';

const CODE_RE = /^[A-Z0-9]{6,16}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function screenName(value) {
    const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
    return name ? name.slice(0, 40) : 'A Player';
}

function challengeRoute(code, stake, matchId) {
    return `/hub/trivia/pvp?challenge=${encodeURIComponent(code)}&stake=${stake}`
        + (matchId && UUID_RE.test(matchId) ? `&match=${encodeURIComponent(matchId)}` : '');
}

/** The exact message a challenged player receives. Pure, for tests. */
export function challengeReceivedMessage({ challengerName, stake, code, expiresMinutes }) {
    const minutes = Number.isInteger(expiresMinutes) && expiresMinutes > 0 ? expiresMinutes : 30;
    return {
        type: TRIVIA_CHALLENGE_RECEIVED,
        title: 'New Trivia 1v1 Challenge',
        body: `${screenName(challengerName)} Challenged You To A ${stake} Diamond Trivia 1v1. `
            + `It Expires In ${minutes} Minutes.`,
        url: challengeRoute(code, stake, null),
        tag: `trivia-challenge-${code}`,
    };
}

/** The exact message a challenger receives when anyone accepts. Pure, for tests. */
export function challengeAcceptedMessage({ accepterName, stake, code, matchId }) {
    return {
        type: TRIVIA_CHALLENGE_ACCEPTED,
        title: 'Your Trivia Challenge Was Accepted',
        body: `${screenName(accepterName)} Accepted Your ${stake} Diamond Trivia 1v1. `
            + 'Your 30 Minute Clock Has Started.',
        url: challengeRoute(code, stake, matchId),
        tag: `trivia-challenge-${code}`,
    };
}

async function send(supabase, userId, message, data) {
    if (!supabase || !userId || !UUID_RE.test(String(userId))) return { ok: false, error: 'invalid_recipient' };
    try {
        return await notify(supabase, { userId, ...message, data });
    } catch (err) {
        return { ok: false, error: String(err?.message || err) };
    }
}

export async function notifyTriviaChallengeReceived(supabase, {
    challengedUserId, challengerName, stake, code, expiresMinutes, challengeId = null,
} = {}) {
    const upper = String(code || '').trim().toUpperCase();
    if (!CODE_RE.test(upper) || !Number.isInteger(stake)) return { ok: false, error: 'invalid_challenge' };
    const message = challengeReceivedMessage({ challengerName, stake, code: upper, expiresMinutes });
    return send(supabase, challengedUserId, message, { challengeCode: upper, challengeId, stake });
}

export async function notifyTriviaChallengeAccepted(supabase, {
    challengerId, accepterName, stake, code, matchId = null, challengeId = null,
} = {}) {
    const upper = String(code || '').trim().toUpperCase();
    if (!CODE_RE.test(upper) || !Number.isInteger(stake)) return { ok: false, error: 'invalid_challenge' };
    const message = challengeAcceptedMessage({ accepterName, stake, code: upper, matchId });
    return send(supabase, challengerId, message, { challengeCode: upper, challengeId, matchId, stake });
}
