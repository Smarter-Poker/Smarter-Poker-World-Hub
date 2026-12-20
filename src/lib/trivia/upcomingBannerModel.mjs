/**
 * Pure Timing & Model Helper for the 20-Minute Pre-Start Cross-Promo Countdown
 * Banner (`upcomingBannerModel.mjs`).
 *
 * - Activates inside the 20-minute pre-start window (and first 2 minutes of
 *   late/open start when still joinable) before the 1:00 PM CT (Matinee) and
 *   8:00 PM CT (Nightly) Trivia tournaments.
 * - Computes exact America/Chicago timestamps across CST (-06:00) and CDT (-05:00)
 *   DST transitions, preferring authoritative server `startsAt` when available.
 * - Formats live `MM:SS` countdowns, selects the truthful value badge
 *   ("Free Seat Ticket Ready" | "First Entry Free" | "23,040+ Diamond Prize Pool"),
 *   and tracks per-instance dismissal (`dismissed:<date>:<slot>`).
 */

export const UPCOMING_PRE_START_WINDOW_MS = 20 * 60 * 1000;
export const UPCOMING_LATE_OPEN_WINDOW_MS = 2 * 60 * 1000;
export const UPCOMING_DISMISS_STORAGE_PREFIX = 'sp.trivia.upcoming-banner:';

const CHICAGO_TZ = 'America/Chicago';

const chicagoPartsFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: CHICAGO_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
});

function readChicagoWallParts(epochMs) {
    const parts = chicagoPartsFormatter.formatToParts(new Date(epochMs));
    const pick = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
    const pickStr = (type) => parts.find((p) => p.type === type)?.value || '';
    const rawHour = pick('hour');
    return {
        year: pick('year'),
        month: pick('month'),
        day: pick('day'),
        yearStr: pickStr('year'),
        monthStr: pickStr('month'),
        dayStr: pickStr('day'),
        hour: rawHour === 24 ? 0 : rawHour,
        minute: pick('minute'),
        second: pick('second'),
    };
}

/**
 * Resolves the exact UTC epoch ms for `(year, month, day, hour, minute, 0)` in
 * `America/Chicago` across CST and CDT transitions without string-parsing offsets.
 */
export function chicagoSlotEpochMs(year, month, day, hour, minute = 0) {
    const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
    let guess = targetAsUtc + 6 * 3600 * 1000;
    for (let pass = 0; pass < 2; pass += 1) {
        const wall = readChicagoWallParts(guess);
        const wallAsUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
        guess += (targetAsUtc - wallAsUtc);
    }
    return guess;
}

export function getChicagoCalendarDateKey(nowMs = Date.now()) {
    const p = readChicagoWallParts(nowMs);
    return `${p.yearStr}-${p.monthStr}-${p.dayStr}`;
}

export function buildUpcomingDismissKey(dateKey, slot) {
    const cleanDate = String(dateKey || '').trim();
    const cleanSlot = String(slot || '').trim().toLowerCase();
    if (!cleanDate || !cleanSlot) return '';
    return `dismissed:${cleanDate}:${cleanSlot}`;
}

function defaultSessionStorage() {
    try {
        return typeof window !== 'undefined' ? window.sessionStorage : null;
    } catch {
        return null;
    }
}

export function isUpcomingBannerDismissed(dismissKey, storage = undefined) {
    if (!dismissKey) return false;
    const store = storage === undefined ? defaultSessionStorage() : storage;
    if (!store?.getItem) return false;
    try {
        return store.getItem(`${UPCOMING_DISMISS_STORAGE_PREFIX}${dismissKey}`) === '1'
            || store.getItem(dismissKey) === '1';
    } catch {
        return false;
    }
}

export function dismissUpcomingBanner(dismissKey, storage = undefined) {
    if (!dismissKey) return false;
    const store = storage === undefined ? defaultSessionStorage() : storage;
    if (!store?.setItem) return false;
    try {
        store.setItem(`${UPCOMING_DISMISS_STORAGE_PREFIX}${dismissKey}`, '1');
        store.setItem(dismissKey, '1');
        return true;
    } catch {
        return false;
    }
}

export function formatUpcomingMmSs(seconds) {
    if (!Number.isFinite(seconds)) return '00:00';
    const clamped = Math.max(0, Math.trunc(seconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Selects the truthful value badge for the upcoming tournament banner.
 */
export function resolveUpcomingValueBadge({ event = null, signedIn = false } = {}) {
    const viewer = event?.viewer && typeof event.viewer === 'object' ? event.viewer : null;
    if (viewer?.seatTicket === true) {
        return 'Free Seat Ticket Ready';
    }
    if (viewer?.firstNightlyFree === true || viewer?.freeEntry === true) {
        return 'First Entry Free';
    }
    if (viewer && (viewer.firstNightlyFree === false || viewer.entered === true)) {
        return '23,040+ Diamond Prize Pool';
    }
    if (signedIn && !viewer) {
        return '23,040+ Diamond Prize Pool';
    }
    return 'First Entry Free';
}

function inferSlotFromEventOrClock(event, startMs) {
    const key = String(event?.scheduleKey || event?.schedule_key || '').trim().toLowerCase();
    if (key.startsWith('matinee:')) {
        return { slot: 'matinee', slotClockLabel: '1:00 PM CT', eventLabel: 'Trivia Matinee' };
    }
    if (key.startsWith('nightly:')) {
        return { slot: 'nightly', slotClockLabel: '8:00 PM CT', eventLabel: 'Nightly Trivia' };
    }
    const localStart = String(event?.localStartTime || '').trim();
    if (localStart === '13:00') {
        return { slot: 'matinee', slotClockLabel: '1:00 PM CT', eventLabel: 'Trivia Matinee' };
    }
    if (localStart === '20:00') {
        return { slot: 'nightly', slotClockLabel: '8:00 PM CT', eventLabel: 'Nightly Trivia' };
    }
    const wall = readChicagoWallParts(startMs);
    return wall.hour < 17
        ? { slot: 'matinee', slotClockLabel: '1:00 PM CT', eventLabel: 'Trivia Matinee' }
        : { slot: 'nightly', slotClockLabel: '8:00 PM CT', eventLabel: 'Nightly Trivia' };
}

function candidateChicagoSlots(nowMs) {
    const wall = readChicagoWallParts(nowMs);
    const candidates = [];
    for (const dayDelta of [-1, 0, 1]) {
        const d = new Date(Date.UTC(wall.year, wall.month - 1, wall.day + dayDelta));
        const y = d.getUTCFullYear();
        const m = d.getUTCMonth() + 1;
        const day = d.getUTCDate();
        const dateKey = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        candidates.push({
            slot: 'matinee',
            slotClockLabel: '1:00 PM CT',
            eventLabel: 'Trivia Matinee',
            dateKey,
            startMs: chicagoSlotEpochMs(y, m, day, 13, 0),
        });
        candidates.push({
            slot: 'nightly',
            slotClockLabel: '8:00 PM CT',
            eventLabel: 'Nightly Trivia',
            dateKey,
            startMs: chicagoSlotEpochMs(y, m, day, 20, 0),
        });
    }
    return candidates;
}

function isEventStillJoinableAfterStart(event, nowMs) {
    if (!event) return true;
    const state = String(event.state || '').toLowerCase();
    if (['settled', 'settling', 'cancelled', 'held'].includes(state)) return false;
    if (Number.isFinite(Number(event.seatsRemaining)) && Number(event.seatsRemaining) <= 0 && !event.viewer?.entered) {
        return false;
    }
    if (event.registrationClosesAt) {
        const closesMs = Date.parse(event.registrationClosesAt);
        if (Number.isFinite(closesMs) && nowMs >= closesMs && !event.viewer?.entered) {
            return false;
        }
    }
    return ['registration', 'scheduled', 'live'].includes(state);
}

/**
 * Evaluates whether the 20-minute pre-start (or 2-minute late-open) Trivia
 * countdown banner should render at `nowMs`.
 */
export function evaluateUpcomingTriviaBanner({
    nowMs = Date.now(),
    event = null,
    signedIn = false,
    storage = undefined,
} = {}) {
    if (!Number.isFinite(nowMs)) return null;

    let resolvedTarget = null;

    if (event && typeof event === 'object') {
        const state = String(event.state || '').toLowerCase();
        if (['settled', 'cancelled'].includes(state)) {
            resolvedTarget = null;
        } else {
            const eventStartMs = Date.parse(event.startsAt || '');
            if (Number.isFinite(eventStartMs)) {
                const deltaMs = eventStartMs - nowMs;
                const inPreWindow = deltaMs > 0 && deltaMs <= UPCOMING_PRE_START_WINDOW_MS;
                const inLateOpen = deltaMs <= 0
                    && Math.abs(deltaMs) <= UPCOMING_LATE_OPEN_WINDOW_MS
                    && isEventStillJoinableAfterStart(event, nowMs);
                if (inPreWindow || inLateOpen) {
                    const slotInfo = inferSlotFromEventOrClock(event, eventStartMs);
                    const dateKey = String(event.localDate || '').trim() || getChicagoCalendarDateKey(eventStartMs);
                    resolvedTarget = {
                        ...slotInfo,
                        dateKey,
                        startMs: eventStartMs,
                        tournamentId: typeof event.tournamentId === 'string' ? event.tournamentId.trim() : '',
                        entered: event.viewer?.entered === true,
                        isLateOpen: inLateOpen,
                    };
                }
            }
        }
    }

    // Fallback to authoritative America/Chicago 1:00 PM / 8:00 PM CT schedule
    // when no API event was supplied yet (or before the schedule fetch completes).
    if (!resolvedTarget && !event) {
        const slots = candidateChicagoSlots(nowMs);
        for (const candidate of slots) {
            const deltaMs = candidate.startMs - nowMs;
            const inPreWindow = deltaMs > 0 && deltaMs <= UPCOMING_PRE_START_WINDOW_MS;
            const inLateOpen = deltaMs <= 0 && Math.abs(deltaMs) <= UPCOMING_LATE_OPEN_WINDOW_MS;
            if (inPreWindow || inLateOpen) {
                resolvedTarget = {
                    ...candidate,
                    tournamentId: '',
                    entered: false,
                    isLateOpen: inLateOpen,
                };
                break;
            }
        }
    }

    if (!resolvedTarget) return null;

    const dismissKey = buildUpcomingDismissKey(resolvedTarget.dateKey, resolvedTarget.slot);
    if (isUpcomingBannerDismissed(dismissKey, storage)) {
        return null;
    }

    const rawSeconds = Math.ceil((resolvedTarget.startMs - nowMs) / 1000);
    const secondsRemaining = Math.max(0, rawSeconds);
    const mmSs = formatUpcomingMmSs(secondsRemaining);
    const minutesRounded = Math.max(1, Math.ceil(secondsRemaining / 60));
    const valueBadge = resolveUpcomingValueBadge({ event, signedIn });
    const href = resolvedTarget.tournamentId
        ? `/hub/trivia/tournaments?tournamentId=${encodeURIComponent(resolvedTarget.tournamentId)}`
        : '/hub/trivia/tournaments';

    const headline = resolvedTarget.isLateOpen
        ? `${resolvedTarget.eventLabel} Starting Now - ${valueBadge}`
        : `Trivia Live In ${mmSs} - ${valueBadge}`;

    return {
        active: true,
        slot: resolvedTarget.slot,
        slotClockLabel: resolvedTarget.slotClockLabel,
        eventLabel: resolvedTarget.eventLabel,
        dateKey: resolvedTarget.dateKey,
        dismissKey,
        tournamentId: resolvedTarget.tournamentId,
        entered: resolvedTarget.entered,
        isLateOpen: resolvedTarget.isLateOpen,
        secondsRemaining,
        minutesRounded,
        clockText: mmSs,
        valueBadge,
        headline,
        ctaLabel: resolvedTarget.entered
            ? 'Open My Run'
            : resolvedTarget.isLateOpen
                ? 'Join Now'
                : 'Enter Tournament',
        href,
    };
}
