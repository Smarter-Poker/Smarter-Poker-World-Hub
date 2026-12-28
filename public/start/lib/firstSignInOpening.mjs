// THE SPADE BOOM IS FIRST (Dan, 2026-12-25, BINDING).
// Dan, verbatim: "the first thing any player see's when they sign in for the
// first time is the smarter poker 'spade boom animation'. thats ALWAYS THE VERY
// FIRST THING ANY PLAYER MUST SEE BEFORE ANYTHING ELSE APPEARS."
// (The screens after it differ by lane: CLAUDE.md 10.73.)
//
// This file owns one question: has this account's first sign-in opening been
// shown? Every first screen after a sign-in (the club welcome card on signup,
// the welcome gift on /hub/verify-phone) asks it before it draws anything, and
// plays the opening first when the answer is no.
//
// Three records answer it, and any one is enough:
//   - the account marker (localStorage): the opening has played for this
//     account on this device. Signup writes it; it survives the full-page
//     navigation from signup to the welcome gift.
//   - the sign-in flag (sessionStorage 'signin_opening_played'): the sign-in
//     gesture itself played the opening (the Login button, a Google or
//     Facebook button). The World Hub reads the same flag.
//   - the document clock: an opening finished in this document moments ago
//     (the World Hub's own opening, before it hands a new player to the gift).
// Pure functions take their storage as arguments so they are tested without a
// browser; the browser helpers below never throw.

export const SIGN_IN_OPENING_FLAG = 'signin_opening_played';
export const FIRST_OPENING_MARKER_PREFIX = 'sp:first-opening:v1:';
// An opening that finished in this document this recently is the same sign-in.
export const SAME_DOCUMENT_OPENING_MS = 10 * 60 * 1000;

export function firstOpeningMarkerKey(userId) {
    return typeof userId === 'string' && userId ? `${FIRST_OPENING_MARKER_PREFIX}${userId}` : null;
}

function read(storage, key) {
    try {
        return storage && key ? storage.getItem(key) : null;
    } catch {
        return null;
    }
}

function write(storage, key, value) {
    try {
        if (storage && key) storage.setItem(key, value);
    } catch {
        /* presentation state is optional */
    }
}

/**
 * True when the opening still has to play before this account's first screen.
 * `honorSignInFlag: false` is for a sign-in that no gesture opening can have
 * covered (an email signup), so a stale flag from an earlier visit in the same
 * tab can never hide it.
 */
export function firstSignInOpeningDue({
    userId,
    local = null,
    session = null,
    lastOpeningAt = 0,
    now = Date.now(),
    honorSignInFlag = true,
} = {}) {
    const key = firstOpeningMarkerKey(userId);
    if (!key) return false;
    if (read(local, key) === '1' || read(session, key) === '1') return false;
    if (honorSignInFlag && read(session, SIGN_IN_OPENING_FLAG) === 'true') return false;
    if (Number.isFinite(lastOpeningAt) && lastOpeningAt > 0 && now - lastOpeningAt >= 0 && now - lastOpeningAt < SAME_DOCUMENT_OPENING_MS) {
        return false;
    }
    return true;
}

/** Record that the opening has been shown for this account's sign-in. */
export function recordFirstSignInOpening({ userId, local = null, session = null } = {}) {
    write(local, firstOpeningMarkerKey(userId), '1');
    write(session, firstOpeningMarkerKey(userId), '1');
    // The World Hub skips its own opening when this is set, so a player who
    // goes boom -> gift -> hub is not shown the opening a second time.
    write(session, SIGN_IN_OPENING_FLAG, 'true');
}

function browserStorage(name) {
    try {
        return typeof window !== 'undefined' ? window[name] : null;
    } catch {
        return null;
    }
}

export function browserFirstSignInOpeningDue(userId, { lastOpeningAt = 0, honorSignInFlag = true } = {}) {
    return firstSignInOpeningDue({
        userId,
        local: browserStorage('localStorage'),
        session: browserStorage('sessionStorage'),
        lastOpeningAt,
        honorSignInFlag,
    });
}

export function browserRecordFirstSignInOpening(userId) {
    recordFirstSignInOpening({
        userId,
        local: browserStorage('localStorage'),
        session: browserStorage('sessionStorage'),
    });
}

// A cold Hub can be checking where to send this player while the fallback
// movie is on screen. Let that one movie finish before replacing its page.
// No timer here: the movie owns its deadline and unmount also releases it.
let hubOpening = null;

export function beginHubOpening(userId) {
    let release;
    const finished = new Promise(resolve => { release = resolve; });
    hubOpening = { userId, finished };
    return () => {
        if (hubOpening?.finished === finished) hubOpening = null;
        release();
    };
}

export async function waitForHubOpening(userId) {
    while (hubOpening && hubOpening.userId === userId) await hubOpening.finished;
}
