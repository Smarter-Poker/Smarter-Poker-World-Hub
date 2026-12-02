/**
 * Player copy for a refused friend challenge accept.
 *
 * trivia_friend_challenge_accept_v1 checks the challenge, the PvP rules and
 * engine switches, both seats and both balances BEFORE it opens the escrow
 * subtransaction, and that subtransaction rolls back on a refused debit. So
 * every refusal below left both wallets untouched. Only an unknown failure
 * (network loss, a 5xx) is reported without that claim.
 */

export const DIAMOND_STORE_ROUTE = '/hub/diamond-store';

const NO_LONGER_OPEN = 'That Challenge Is No Longer Open.';

const ACCEPT_ERROR_COPY = Object.freeze({
    cannot_accept_own_challenge: 'You Cannot Accept Your Own Challenge Link.',
    challenge_expired: 'That Challenge Link Has Expired.',
    challenge_cancelled: NO_LONGER_OPEN,
    challenge_not_open: NO_LONGER_OPEN,
    challenge_already_accepted: NO_LONGER_OPEN,
    challenge_not_found: NO_LONGER_OPEN,
    challenger_profile_not_found: NO_LONGER_OPEN,
    invalid_challenge_code: 'That Challenge Code Is Not Valid. Check The Link And Try Again.',
    accepter_insufficient_diamonds:
        'You Do Not Have Enough Diamonds To Cover This Challenge Stake. Nothing Was Charged.',
    challenger_insufficient_diamonds:
        'The Player Who Sent This Challenge No Longer Has Enough Diamonds To Cover The Stake. Nothing Was Charged.',
    accepter_already_in_match:
        'You Are Already In A Head To Head Match. Finish It Before Accepting This Challenge.',
    challenger_already_in_match:
        'The Player Who Sent This Challenge Is In Another Head To Head Match Right Now. Try Again When It Ends.',
    pvp_joins_paused:
        'New Head To Head Entries Are Paused Right Now. Nothing Was Charged. Try Again Shortly.',
    rules_unavailable:
        'The Current Match Rules Could Not Be Verified. Nothing Was Charged. Try Again Shortly.',
    pvp_configuration_unavailable:
        'Head To Head Is Temporarily Unavailable. Nothing Was Charged. Try Again Shortly.',
    unauthorized_recipient:
        'This Challenge Was Sent To A Different Player. Only That Player Can Accept It.',
    authentication_required: 'Your Sign In Expired. Sign In Again To Accept This Challenge.',
});

const FALLBACK = 'Could Not Accept That Challenge Right Now. Please Try Again.';

/**
 * @param {string} code  the `error` field of the /api/trivia/challenges reply
 * @returns {{ message: string, offerDiamondStore: boolean }}
 */
export function friendChallengeAcceptError(code) {
    const key = typeof code === 'string' ? code : '';
    return {
        message: Object.prototype.hasOwnProperty.call(ACCEPT_ERROR_COPY, key) ? ACCEPT_ERROR_COPY[key] : FALLBACK,
        offerDiamondStore: key === 'accepter_insufficient_diamonds',
    };
}

const CREATE_ERROR_COPY = Object.freeze({
    too_many_open_challenges: 'You Already Have 5 Open Challenges. Cancel One Before Creating Another.',
    challenger_insufficient_diamonds:
        'You Do Not Have Enough Diamonds To Cover This Challenge Stake. Nothing Was Charged.',
    challenger_already_in_match:
        'Finish Your Active Head To Head Match Before Creating A New Challenge.',
    cannot_challenge_self: 'You Cannot Send A Challenge To Your Own Account.',
    challenged_user_not_found: 'That Opponent Account Could Not Be Found.',
    invalid_challenged_user_id: 'That Opponent Account Could Not Be Verified.',
    invalid_stake_amount: 'Choose One Of The Available Diamond Stakes To Create A Challenge.',
    pvp_joins_paused: 'New Head To Head Entries Are Paused Right Now. Try Again Shortly.',
    pvp_temporarily_unavailable: 'Head To Head Is Temporarily Unavailable Right Now. Try Again Shortly.',
    rules_unavailable: 'The Current Match Rules Could Not Be Verified. Try Again Shortly.',
    authentication_required: 'Your Sign In Expired. Sign In Again To Create A Challenge.',
});

const CREATE_FALLBACK = 'Could Not Create Friend Challenge Right Now.';

export function friendChallengeCreateError(code) {
    const key = typeof code === 'string' ? code : '';
    return {
        message: Object.prototype.hasOwnProperty.call(CREATE_ERROR_COPY, key) ? CREATE_ERROR_COPY[key] : CREATE_FALLBACK,
        offerDiamondStore: key === 'challenger_insufficient_diamonds',
    };
}
