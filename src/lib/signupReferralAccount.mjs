import { refFromRedirect } from './pendingSignupCodes.mjs';
import { safeClubArenaPath } from './clubInvite.js';

/** Only call with a server-resolved or already attested account binding. */
export function signupReferralMetadata(referral) {
    if (!referral) return {};
    if (referral.kind === 'arena') return { arena_invite_code: referral.code.toLowerCase() };
    const number = String(referral.playerNumber);
    if (!/^[1-9]\d{0,8}$/.test(number)) throw new Error('Referral Owner Could Not Be Verified');
    const data = { referral_player_number: number };
    if (referral.kind === 'crew') data.referral_code = referral.code;
    if (referral.kind === 'club') {
        data.club_invite_code = referral.code;
        data.club_invite_first_seen = new Date(referral.firstSeen || Date.now()).toISOString();
        data.club_join_path = safeClubArenaPath(referral.joinPath);
    }
    return data;
}

export function referralDestination(current, referral) {
    const club = referral?.kind === 'club' && safeClubArenaPath(referral.joinPath);
    if (!club) return current;
    if (current?.split('?')[0] === '/hub/verify-phone') {
        const params = new URLSearchParams(current.split('?')[1] || '');
        params.set('next', club);
        return '/hub/verify-phone?' + params;
    }
    return club;
}

const getReferralKey = key => /^(?:club_invite_|club_join_path$|arena_invite_code$|signup_referral|referr|referred_|referee)/i.test(key);
export function canonicalSignupData(raw, referral) {
    const clean = Object.fromEntries(Object.entries(raw || {}).filter(([key]) => !getReferralKey(key)));
    const legacyJoin = safeClubArenaPath(raw?.club_join_path);
    if (legacyJoin && referral?.kind === 'player' && /^\/hub\/club-arena\/invite\//.test(legacyJoin)
        && (refFromRedirect(legacyJoin) === String(referral.playerNumber) ||
          (String(referral.playerNumber) === '1' && new URL(legacyJoin, 'https://smarter.poker').searchParams.get('ref')?.toLowerCase() === 'kingfish'))) clean.club_join_path = legacyJoin;
    return { ...clean, ...signupReferralMetadata(referral) };
}
