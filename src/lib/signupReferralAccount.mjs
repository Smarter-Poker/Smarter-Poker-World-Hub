import { homeGameDestination } from './home-games/signupIntent.mjs';
import { refFromRedirect } from './pendingSignupCodes.mjs';
import { safeClubArenaPath } from './clubInvite.js';
const normalizeAdOffer = (raw) => {
    const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    return v === 'chips25' || v === 'ticket35' ? v : null;
};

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
        const adOffer = normalizeAdOffer(referral.adOffer);
        if (adOffer) data.club_invite_offer = adOffer;
        if (typeof referral.adId === 'string' && referral.adId.trim()) data.club_invite_ad_id = referral.adId.trim().slice(0, 64);
        if (typeof referral.formId === 'string' && referral.formId.trim()) data.club_invite_form_id = referral.formId.trim().slice(0, 64);
    }
    return data;
}

export function referralDestination(current, referral) {
    const game = homeGameDestination(current);
    const club = referral?.kind === 'club' && safeClubArenaPath(referral.joinPath);
    // A referral added at Step 2 moves the player from the no-referral welcome
    // to the offer page: with a referral code, the offer comes first.
    if (referral && typeof current === 'string' && current.split('?')[0] === '/hub/welcome') {
        const headed = new URLSearchParams(current.split('?')[1] || '').get('next');
        return '/hub/verify-phone?' + new URLSearchParams({ welcome: '1', next: game || club || headed || '/hub/club-arena/' });
    }
    if (game || !club) return current;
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
