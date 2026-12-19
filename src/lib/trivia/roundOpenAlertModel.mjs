/**
 * Pure Round-Open Alert & Browser Notification model for registered Trivia
 * tournament entrants (Rounds 1..8).
 *
 * Enforces strict per-round deduplication (`tournamentId:roundNumber`) in
 * sessionStorage so each round transition alerts at most once and never spams.
 * Carries zero player-type identifiers (obeys ledger 190).
 */

export const ROUND_OPEN_ALERT_PREFIX = 'sp.trivia.round-open-alerted:';
export const ROUND_OPEN_DISMISS_PREFIX = 'sp.trivia.round-open-dismissed:';
export const MIN_ALERT_ROUND = 1;
export const MAX_ALERT_ROUND = 8;

const TERMINAL_SEAT_STATES = new Set(['finished', 'no_show', 'bye']);
const BETWEEN_ROUND_PHASES = new Set([
    'countdown',
    'waiting_for_round',
    'waiting_for_opponent',
    'deciding',
]);

function defaultSessionStorage() {
    try {
        return typeof window !== 'undefined' ? window.sessionStorage : null;
    } catch {
        return null;
    }
}

export function buildRoundOpenDedupeKey(tournamentId, roundNumber) {
    const cleanId = typeof tournamentId === 'string' ? tournamentId.trim() : '';
    const round = Number(roundNumber);
    if (!cleanId || !Number.isInteger(round) || round < MIN_ALERT_ROUND || round > MAX_ALERT_ROUND) {
        return '';
    }
    return `${cleanId}:${round}`;
}

export function hasRoundOpenAlerted(storage, dedupeKey) {
    if (!dedupeKey) return false;
    const store = storage === undefined ? defaultSessionStorage() : storage;
    if (!store?.getItem) return false;
    try {
        return store.getItem(`${ROUND_OPEN_ALERT_PREFIX}${dedupeKey}`) === '1';
    } catch {
        return false;
    }
}

export function markRoundOpenAlerted(storage, dedupeKey) {
    if (!dedupeKey) return false;
    const store = storage === undefined ? defaultSessionStorage() : storage;
    if (!store?.setItem) return false;
    try {
        store.setItem(`${ROUND_OPEN_ALERT_PREFIX}${dedupeKey}`, '1');
        return true;
    } catch {
        return false;
    }
}

export function hasRoundOpenDismissed(storage, dedupeKey) {
    if (!dedupeKey) return false;
    const store = storage === undefined ? defaultSessionStorage() : storage;
    if (!store?.getItem) return false;
    try {
        return store.getItem(`${ROUND_OPEN_DISMISS_PREFIX}${dedupeKey}`) === '1';
    } catch {
        return false;
    }
}

export function markRoundOpenDismissed(storage, dedupeKey) {
    if (!dedupeKey) return false;
    const store = storage === undefined ? defaultSessionStorage() : storage;
    if (!store?.setItem) return false;
    try {
        store.setItem(`${ROUND_OPEN_DISMISS_PREFIX}${dedupeKey}`, '1');
        return true;
    } catch {
        return false;
    }
}

/**
 * Evaluates whether a registered entrant currently has an open, unsubmitted
 * round (1..8) and whether this transition should fire a one-time alert/notification.
 */
export function evaluateRoundOpenAlert({
    signedIn = false,
    tournamentId = '',
    tournamentState = '',
    myRun = null,
    activeQuestion = null,
    session = null,
    nowMs = Date.now(),
    storage = undefined,
} = {}) {
    if (!signedIn || !myRun?.entered) return null;
    const entrantStatus = String(myRun?.entrant?.status || '').toLowerCase();
    if (entrantStatus === 'eliminated' || entrantStatus === 'champion') return null;
    if (String(tournamentState || '').toLowerCase() !== 'live') return null;

    const current = myRun?.current;
    if (!current || String(current.phase || '').toLowerCase() !== 'playing') return null;

    const roundNumber = Number(current.roundNumber);
    if (!Number.isInteger(roundNumber) || roundNumber < MIN_ALERT_ROUND || roundNumber > MAX_ALERT_ROUND) {
        return null;
    }

    const seatState = String(current?.seat?.state || '').toLowerCase();
    if (TERMINAL_SEAT_STATES.has(seatState)) return null;

    if (session?.questions && Array.isArray(session.questions) && session.questions.length > 0) {
        const allDone = session.questions.every((q) => ['answered', 'timeout'].includes(q?.state));
        if (allDone) return null;
    }

    if (current.deadlineAt) {
        const deadlineMs = Date.parse(current.deadlineAt);
        if (Number.isFinite(deadlineMs) && Number.isFinite(nowMs) && nowMs >= deadlineMs) {
            return null;
        }
    }

    const dedupeKey = buildRoundOpenDedupeKey(tournamentId, roundNumber);
    if (!dedupeKey) return null;

    const alreadyAlerted = hasRoundOpenAlerted(storage, dedupeKey);
    const dismissed = hasRoundOpenDismissed(storage, dedupeKey);
    const questionCount = Math.max(1, Number(session?.questionCount) || 10);

    return {
        dedupeKey,
        tournamentId: String(tournamentId).trim(),
        roundNumber,
        questionCount,
        shouldFireTransition: !alreadyAlerted,
        bannerVisible: !dismissed && !activeQuestion,
        headline: `Round ${roundNumber} Is Open: Answer Your ${questionCount} Questions Before Time Runs Out`,
        actionLabel: `Play Round ${roundNumber}`,
        notificationTitle: `Round ${roundNumber} Is Open Now`,
        notificationBody: `Answer Your ${questionCount} Questions Before Time Runs Out.`,
        href: `/hub/trivia/tournaments?tournamentId=${encodeURIComponent(String(tournamentId).trim())}`,
    };
}

/**
 * True when an entered entrant is waiting for Round 1 or between rounds and
 * browser Notification permission is still 'default' (unasked).
 */
export function shouldOfferRoundNotificationOptIn({
    signedIn = false,
    tournamentState = '',
    myRun = null,
    permission = 'unsupported',
} = {}) {
    if (!signedIn || !myRun?.entered) return false;
    if (permission !== 'default') return false;
    const entrantStatus = String(myRun?.entrant?.status || '').toLowerCase();
    if (entrantStatus === 'eliminated' || entrantStatus === 'champion') return false;

    const tState = String(tournamentState || '').toLowerCase();
    if (!['registration', 'scheduled', 'held', 'live'].includes(tState)) return false;
    if (tState !== 'live') return true;

    const phase = String(myRun?.current?.phase || '').toLowerCase();
    const seatState = String(myRun?.current?.seat?.state || '').toLowerCase();
    return BETWEEN_ROUND_PHASES.has(phase) || seatState === 'finished' || !myRun?.current;
}

/**
 * Fires a one-time Web Notification when Notification.permission === 'granted'.
 * Never throws on mobile/PWA environments where direct Notification construction
 * is restricted.
 */
export function fireRoundOpenBrowserNotification(alertModel, {
    NotificationImpl = typeof globalThis !== 'undefined' ? globalThis.Notification : undefined,
    serviceWorkerContainer = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined,
    onActivate = null,
} = {}) {
    if (!alertModel || !alertModel.dedupeKey) return false;
    if (!NotificationImpl || NotificationImpl.permission !== 'granted') return false;

    const tag = `sp-trivia-round-open-${alertModel.dedupeKey}`;
    const options = {
        body: alertModel.notificationBody,
        tag,
        renotify: false,
    };

    try {
        const instance = new NotificationImpl(alertModel.notificationTitle, options);
        if (instance && typeof onActivate === 'function') {
            instance.onclick = () => {
                try {
                    if (typeof window !== 'undefined' && typeof window.focus === 'function') {
                        window.focus();
                    }
                } catch {
                    // Ignore focus errors.
                }
                onActivate();
                try {
                    instance.close?.();
                } catch {
                    // Ignore close errors.
                }
            };
        }
        return true;
    } catch {
        if (serviceWorkerContainer?.ready && typeof serviceWorkerContainer.ready.then === 'function') {
            serviceWorkerContainer.ready
                .then((reg) => reg?.showNotification?.(alertModel.notificationTitle, {
                    ...options,
                    data: { url: alertModel.href },
                }))
                .catch(() => {});
            return true;
        }
        return false;
    }
}
