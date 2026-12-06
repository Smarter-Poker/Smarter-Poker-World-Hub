/**
 * ONE INBOX READ AT A TIME, AND NONE FOR A TAB NOBODY IS LOOKING AT (2026-12-05)
 *
 * The messenger dock re-reads the whole inbox (`/api/messenger/get-conversations`
 * with `workspace: 'dock'`, about fifteen database requests for a member of a
 * few clubs) on mount, on its realtime SUBSCRIBED status, on every focus and
 * visibility change, on every cross-tab unread broadcast and on EVERY incoming
 * message. A burst of five messages in a club chat was five full re-reads, and
 * a background tab paid for every one of them even though nothing was on
 * screen. Measured 2026-12-05 23:00-23:10 UTC: about 205 dock and feed reads in
 * ten minutes, the largest single source of the World Hub's database requests.
 *
 * The gate keeps every refresh the dock is owed and drops only the duplicates:
 *   - while a read is running, further requests collapse into ONE trailing
 *     read that starts when it finishes (so nothing that arrived during the
 *     read is missed);
 *   - while the document is hidden nothing is read; the request is remembered
 *     and `wake()` (the visibility handler) runs exactly one catch-up read.
 * `catchUp` is sticky across collapsed requests: if any of them asked for a
 * catch-up, the read that serves them is a catch-up.
 */
export function createRefreshGate(run, { isHidden = () => false } = {}) {
    let running = false;
    let queued = null; // null, or { catchUp }
    let deferred = null; // a request made while hidden

    const merge = (slot, catchUp) => ({ catchUp: !!(slot?.catchUp || catchUp) });

    async function start(catchUp) {
        running = true;
        try {
            await run(catchUp);
        } catch {
            // The runner reports its own failure; the gate only sequences.
        } finally {
            running = false;
        }
        if (queued) {
            const next = queued;
            queued = null;
            if (isHidden()) { deferred = merge(deferred, next.catchUp); return; }
            await start(next.catchUp);
        }
    }

    return {
        request(catchUp = false) {
            if (isHidden()) { deferred = merge(deferred, catchUp); return 'deferred'; }
            if (running) { queued = merge(queued, catchUp); return 'queued'; }
            void start(!!catchUp);
            return 'started';
        },
        /** Visible again: run one read if anything was asked for while hidden. */
        wake(catchUp = false) {
            const pending = deferred;
            deferred = null;
            if (!pending && !catchUp) return 'idle';
            return this.request(!!(catchUp || pending?.catchUp));
        },
        get pending() { return { running, queued: !!queued, deferred: !!deferred }; },
    };
}

/** True while the page is not on screen. Server render counts as visible. */
export function documentIsHidden() {
    return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

// Same-tab signal from the one realtime listener that already sees incoming
// messages (the dock), so the unread badge can refresh on activity instead of
// polling. Carries no data: listeners re-read through the authorised API.
export const MESSENGER_ACTIVITY_EVENT = 'sp:messenger-activity';
export function announceMessengerActivity() {
    if (typeof window === 'undefined') return;
    try { window.dispatchEvent(new CustomEvent(MESSENGER_ACTIVITY_EVENT)); } catch { /* optional signal */ }
}
