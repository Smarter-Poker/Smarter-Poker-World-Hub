/**
 * Trivia PvP entry points (2026-12-17).
 *
 * PvP shipped behind a page reached only from deep in the trivia lobby, every
 * match demanded a diamond stake and nothing invited a player in, so almost no
 * real player tried it. This model decides what the lobby call to action and
 * the Nightly result invitation show. It is pure so the same rules are pinned
 * by tests for every surface:
 *
 * - Nothing renders while the server release flag is off.
 * - A signed-out player is sent to sign in and returned to PvP.
 * - "First Match Free" is shown only when the server quote says this account
 *   is eligible, never guessed on the client.
 * - No copy names an opponent type; a match is against "a live opponent".
 * - One free match per verified phone and device (2026-12-17). An account that
 *   would qualify but has no verified phone is shown how to confirm one.
 */

export const PVP_ENTRY_PATH = '/hub/trivia/pvp';
export const PVP_SIGN_IN_PATH = `/auth/login?redirect=${encodeURIComponent(PVP_ENTRY_PATH)}`;
export const PVP_DEFAULT_QUESTION_COUNT = 20;
export const PVP_VERIFY_PHONE_PATH = `/hub/verify-phone?redirect=${encodeURIComponent(PVP_ENTRY_PATH)}`;
export const PVP_VERIFY_PHONE_LABEL = 'Confirm Your Phone To Play Your First Match Free';

const SURFACE_TITLES = Object.freeze({
    lobby: 'Play 1v1 Trivia',
    nightly: 'Keep Playing: 1v1 Now',
});

function positiveInteger(value) {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/**
 * Reads the First Match Free part of an authoritative PvP quote. Anything
 * malformed is treated as not eligible.
 */
export function readFirstMatchFree(quote) {
    const raw = quote && typeof quote === 'object' ? quote.firstMatchFree : null;
    const stake = positiveInteger(raw?.stake);
    const eligible = raw?.eligible === true && stake !== null;
    return {
        eligible,
        stake,
        phoneRequired: !eligible && raw?.reason === 'phone_required',
    };
}

function lowestStake(quote) {
    const stakes = Array.isArray(quote?.stakes) ? quote.stakes : [];
    const values = stakes.map((entry) => positiveInteger(entry?.stake)).filter((v) => v !== null);
    return values.length > 0 ? Math.min(...values) : null;
}

/**
 * @param {object} input
 * @param {boolean} input.pvpEnabled  server release flag, exactly true to show
 * @param {'loading'|'authenticated'|'signed-out'} input.authState
 * @param {object|null} input.quote   the /api/trivia/pvp/quote DTO, when read
 * @param {'lobby'|'nightly'} input.surface
 */
export function pvpEntryPointView({ pvpEnabled = false, authState = 'loading', quote = null, surface = 'lobby' } = {}) {
    if (pvpEnabled !== true) return null;
    const signedOut = authState === 'signed-out';
    const signedIn = authState === 'authenticated';
    const firstMatch = signedIn ? readFirstMatchFree(quote) : { eligible: false, stake: null, phoneRequired: false };
    const questionCount = positiveInteger(quote?.questionCount) || PVP_DEFAULT_QUESTION_COUNT;
    const minStake = signedIn ? lowestStake(quote) : null;
    let stakeFact = 'Diamond Stake';
    if (firstMatch.eligible) stakeFact = 'First Match Free';
    else if (minStake) stakeFact = `Stakes From ${minStake} Diamonds`;
    let cta = 'Find A 1v1 Match';
    if (signedOut) cta = 'Sign In To Play 1v1';
    else if (firstMatch.eligible) cta = 'Play My Free Match';
    return {
        surface: surface === 'nightly' ? 'nightly' : 'lobby',
        href: signedOut ? PVP_SIGN_IN_PATH : PVP_ENTRY_PATH,
        title: SURFACE_TITLES[surface] || SURFACE_TITLES.lobby,
        summary: 'Head To Head Against A Live Opponent. Same Questions, Same Clock, Most Correct Wins.',
        facts: ['Live Opponent', `${questionCount} Questions`, stakeFact],
        badge: firstMatch.eligible ? 'First Match Free' : null,
        firstMatchFree: firstMatch.eligible,
        freeStake: firstMatch.eligible ? firstMatch.stake : null,
        phoneLink: firstMatch.phoneRequired ? { href: PVP_VERIFY_PHONE_PATH, label: PVP_VERIFY_PHONE_LABEL } : null,
        cta,
    };
}

/** True when a stake can be entered: the balance covers it or it is the free first match. */
export function pvpStakeCovered(quote, stake) {
    if (!Number.isSafeInteger(stake) || stake <= 0) return false;
    const balance = Number(quote?.balance);
    if (Number.isFinite(balance) && stake <= balance) return true;
    const free = readFirstMatchFree(quote);
    return free.eligible && free.stake === stake;
}
