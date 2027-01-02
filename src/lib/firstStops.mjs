// The new-player welcome cards for a signup with NO referral code (Dan, 2026-12-25).
// Order for that player: the opening, the tutorial (watched or skipped), the
// Welcome Aboard card, and, after Claim 500 Free Diamonds has been verified or
// skipped, the Choose Your First Stop card. One file owns the copy, the
// destinations and the page addresses so the two cards can never disagree.
import { KINGS_CLUB_JOIN_PATH } from './promoCampaigns/promoSignupStorage.mjs';
import { isSafeRedirectPath } from './security/safeRedirect.mjs';
import { ACADEMY_SIGNUP_NEXT, signupCameFromReferral } from './signupExperience.mjs';

export const WELCOME_PAGE_PATH = '/hub/welcome';
export const HOME_PATH = '/hub';
/**
 * Every "your chips are here" link, old and new, says CHIPS_ARRIVED_PATH: four
 * database functions, the welcome-back text, email and push, and messages already
 * sent. next.config.js sends that one address to the page that offers a game those
 * chips can buy, so no link has to be found and changed. The lobby itself is the
 * same address with lobby=1, which that rule leaves alone.
 */
const CHIPS_ARRIVED_PATH = '/hub/club-arena/?welcome=chips';
export const CHIPS_LOBBY_PATH = `${CHIPS_ARRIVED_PATH}&lobby=1`;
export const TAKE_A_SEAT_PATH = '/hub/take-a-seat';
/** A player just given chips is offered a game first; any other address is left alone. */
export const chipsLanding = (path) => (path === CHIPS_ARRIVED_PATH ? TAKE_A_SEAT_PATH : path);

/**
 * Where a player goes once the phone (and email) step is done, or null for the page
 * they came from. One order for the button and for the screen they see first, so a
 * player whose next stop is a seat is shown the seat and never a flash of a receipt.
 */
export function stopAfterVerify({ choice = null, nextPath = null, emailOffer = null, adOffer = null, wheelPath = null, promoChips = 0 } = {}) {
    if (choice === 'vip' || choice === 'both') return null;
    if (nextPath?.startsWith(WELCOME_PAGE_PATH)) return nextPath;
    const paid = emailOffer?.playUrl ? { ...emailOffer.adOffer, playUrl: emailOffer.playUrl }
        : adOffer?.success && ['auto_issued', 'already_issued'].includes(adOffer.status) ? adOffer : null;
    // The email step answers with the plain lobby address, so the offer itself says it was chips.
    if (paid) return paid.offerType === 'chips25' ? TAKE_A_SEAT_PATH : chipsLanding(paid.playUrl || TAKE_A_SEAT_PATH);
    if (wheelPath) return wheelPath;
    if (nextPath?.startsWith('/hub/club-arena/invite/') || isClubArenaArrivalIntentPath(nextPath)) return nextPath;
    if (promoChips > 0) return TAKE_A_SEAT_PATH;
    return nextPath || null;
}

/** Where Skip and X go: the page the player was on their way to, or the World Hub. */
export function welcomeNextFromQuery(next) {
    const value = Array.isArray(next) ? next[0] : next;
    if (!isSafeRedirectPath(value)) return null;
    return /^\/(?:auth|hub\/welcome|hub\/verify-phone)(?:[/?#]|$)/.test(value) || value === HOME_PATH ? null : value;
}

export function welcomePath({ step = null, next = null } = {}) {
    const params = new URLSearchParams();
    if (step === 'first-stop') params.set('step', 'first-stop');
    const target = welcomeNextFromQuery(next);
    if (target) params.set('next', target);
    const query = params.toString();
    return query ? `${WELCOME_PAGE_PATH}?${query}` : WELCOME_PAGE_PATH;
}

/** Claim goes to the phone-only verification; done or skipped both come back for the second card. */
export function claimDiamondsPath(next = null) {
    return `/hub/verify-phone?choice=phone&next=${encodeURIComponent(welcomePath({ step: 'first-stop', next }))}`;
}

/** The Reddit bonus is paid by the /start page itself, so nothing may stand between it and the player. */
export function isBonusClaimPath(path) {
    return typeof path === 'string' && /^\/start(?:[/?#]|$)/.test(path);
}

const CLUB_ARENA_ARRIVAL_INTENT_KEYS = [
    'rescue',
    'rainout',
    'warmup',
    'return_clock',
    'create',
    'club',
    'clubId',
    'c',
];

function hasTruthyArrivalParam(searchParams, key) {
    const val = searchParams.get(key);
    if (val === null) return false;
    const trimmed = val.trim().toLowerCase();
    return trimmed !== '' && trimmed !== '0' && trimmed !== 'false';
}

function isClubArenaArrivalIntentUrl(url) {
    if (url.pathname !== '/hub/club-arena' && !url.pathname.startsWith('/hub/club-arena/')) {
        return false;
    }
    return CLUB_ARENA_ARRIVAL_INTENT_KEYS.some((key) => hasTruthyArrivalParam(url.searchParams, key));
}

function isClubArenaArrivalIntentPath(path) {
    if (!isSafeRedirectPath(path)) return false;
    return isClubArenaArrivalIntentUrl(new URL(path, 'https://same.origin.invalid'));
}

/** An address that itself carries an invitation: a club invite, a join code or a referral. */
export function isInvitedDestination(path) {
    if (!isSafeRedirectPath(path)) return false;
    const url = new URL(path, 'https://same.origin.invalid');
    return /^\/(?:hub\/club-arena\/invite|club-invite|i|join)\//.test(url.pathname)
        || ['ref', 'invite', 'i', 'join', 'pt'].some((key) => url.searchParams.has(key))
        || isClubArenaArrivalIntentUrl(url);
}

/**
 * Did a referral bring this player? Every signal signupCameFromReferral knows,
 * except that a plain Club Arena address kept as club_join_path is only where
 * they were headed. It counts when the address itself carries an invitation.
 */
export function referralMetadata(metadata) {
    if (!metadata || typeof metadata !== 'object') return metadata;
    const { club_join_path: joinPath, ...rest } = metadata;
    return isInvitedDestination(joinPath) ? metadata : rest;
}
export function playerHasReferral({ signals = [], metadata = null } = {}) {
    return signupCameFromReferral({ signals, metadata: referralMetadata(metadata) });
}

/**
 * THE ONE RULE for a new player's first screen after the opening. Returns the
 * welcome page for a player with no referral, carrying where they were headed,
 * or null when the offer page (or a Commander or sign-in page) keeps them.
 * Every door that signs a new player in asks this; none decides it alone.
 */
export function newPlayerFirstScreen({ referral = false, destination = null, paidTraining = false } = {}) {
    if (referral || isInvitedDestination(destination) || isBonusClaimPath(destination)) return null;
    if (typeof destination === 'string' && /^\/(?:auth|commander|hub\/verify-phone)(?:[/?#]|$)/.test(destination)) return null;
    // The Academy is only the old default landing, unless an ad promised it.
    const headed = destination === ACADEMY_SIGNUP_NEXT && !paidTraining ? null : destination;
    return welcomePath({ next: headed });
}

/** Step 2 (age, location, alias, avatar) for a Google or Facebook signup that left it. */
export const STEP_2_PATH = '/auth/signup?profile=social';
export function owesSignupDetails(user) {
    return user?.app_metadata?.signup_profile_details_pending === true
        && user.app_metadata.signup_profile_details_completed !== true;
}

// Accounts older than the cards already had their first screens.
const WELCOME_CARDS_SINCE = Date.parse('2026-12-25T06:00:00Z');
const welcomeShownKey = (userId) => `sp:welcome-cards:v1:${userId}`;

/** Still owed the welcome cards: a new, unreferred account this device has not shown them to. */
export function welcomeCardsDue(user, storage = null) {
    if (!user?.id || !(Date.parse(user.created_at || '') >= WELCOME_CARDS_SINCE)) return false;
    if (playerHasReferral({ signals: [user.app_metadata?.signup_referral?.code], metadata: user.user_metadata })) return false;
    try { return storage?.getItem(welcomeShownKey(user.id)) !== '1'; } catch { return false; }
}

/**
 * The first screen the World Hub hands an unverified player to, or null to leave
 * them on the Hub. A new player with no referral only ever gets the welcome
 * cards, once per ACCOUNT: until 2026-12-25 a second device showed them again,
 * and a second visit sent this player to the referral offer card. Later
 * reminders are WelcomePackageNudge's. Everyone else keeps the offer page.
 */
export async function hubFirstScreen({ user, storage = null, readSteps }) {
    const offer = '/hub/verify-phone?welcome=1';
    // The step they owe comes before any offer; the server then sends them on to
    // the destination it holds. Sent to the offer instead, four players verified
    // a phone with no age on record (2026-12-25).
    if (owesSignupDetails(user)) return STEP_2_PATH;
    if (!(Date.parse(user?.created_at || '') >= WELCOME_CARDS_SINCE)) return offer;
    if (playerHasReferral({ signals: [user.app_metadata?.signup_referral?.code], metadata: user.user_metadata })) return offer;
    if (!welcomeCardsDue(user, storage)) return null;
    const steps = await readSteps();
    if (steps?.includes('welcome_card') || steps?.includes('first_stop_card')) {
        recordWelcomeCards(user.id, storage);
        return null;
    }
    return WELCOME_PAGE_PATH;
}

/**
 * Where a sign-in sends a player whose phone is not verified. The World Hub's own
 * answer, carrying where they were headed: Google, Facebook and password sign-ins
 * each chose for themselves until 2026-12-25, so a player who came back an hour
 * after signing up was sent to the referral offer with no referral.
 */
export async function prepareSignInFirstScreen({ user, storage = null, readSteps }) {
    // Asked once, before the destination is known; the answer below never waits.
    const first = await hubFirstScreen({ user, storage, readSteps }).catch(() => null);
    return (destination = '/hub') => {
        if (first === STEP_2_PATH) return first;
        if (isBonusClaimPath(destination)) return destination;
        const headed = isSafeRedirectPath(destination) && destination !== '/hub' ? destination : null;
        const offer = `/hub/verify-phone?welcome=1${headed ? `&next=${encodeURIComponent(headed)}` : ''}`;
        if (isInvitedDestination(headed)) return offer;
        if (!first) return destination;
        return first === WELCOME_PAGE_PATH ? newPlayerFirstScreen({ destination }) || offer : offer;
    };
}

export function recordWelcomeCards(userId, storage = null) {
    try { if (userId) storage?.setItem(welcomeShownKey(userId), '1'); } catch { /* storage is optional */ }
}

export const FIRST_STOPS = Object.freeze([
    Object.freeze({ id: 'kings-club', title: 'Join Kings Club', line: 'Play Live Games And Tournaments In The Private Club Arena', href: KINGS_CLUB_JOIN_PATH }),
    Object.freeze({ id: 'training', title: 'Play & Train For Free', line: '100+ Poker Training Games', href: '/hub/training' }),
    Object.freeze({ id: 'poker-near-me', title: 'Poker Near Me', line: 'Find Tournaments, Cash Games And Venues Around The Country', href: '/hub/poker-near-me/lobby' }),
]);

export const WELCOME_ABOARD_COPY = Object.freeze({
    pill: 'Welcome Aboard',
    title: 'Welcome To Smarter.Poker',
    subtitle: 'Your Free Account Is Ready.',
    bonusTitle: 'Free Welcome Bonus',
    claim: 'Claim 500 Free Diamonds',
    claimNote: 'Credited When You Verify Your Phone',
    claimNoteDecember: '+ 25 Free Chips When You Verify Your Phone',
    stopsTitle: 'Choose Your First Stop',
    skip: 'Skip And Explore On My Own',
    close: 'Close',
});

export const FIRST_STOP_COPY = Object.freeze({
    title: 'Choose Your First Stop',
    skip: 'Skip And Explore On Your Own',
    close: 'Close',
});

/** Which card the welcome page shows for its address. */
export function welcomeStepFromQuery(step) {
    const value = Array.isArray(step) ? step[0] : step;
    return value === 'first-stop' ? 'first-stop' : 'welcome';
}
