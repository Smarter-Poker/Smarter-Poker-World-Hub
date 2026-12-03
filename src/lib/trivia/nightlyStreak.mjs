/**
 * Nightly attendance streak, read from the player's own tournament history.
 * A night counts when the player was entered in that night's public event
 * (cancelled or refunded events do not count and do not break the streak).
 * This is a statistic only: it grants nothing. The free-entry reward for a
 * seven-night streak needs a ledger change that is not installed.
 */
export const NIGHTLY_STREAK_GOAL = 7;

const DAY_MS = 86_400_000;
const dayNumber = (localDate) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(localDate || ''));
    return match ? Math.round(Date.UTC(+match[1], +match[2] - 1, +match[3]) / DAY_MS) : null;
};

export function chicagoLocalDate(nowMs = Date.now()) {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(nowMs));
}

/**
 * @param items history rows ({ localDate, state, entryState })
 * @param todayLocalDate YYYY-MM-DD in America/Chicago
 * @returns {{ nights: number, playedToday: boolean, alive: boolean, goal: number }}
 */
export function computeNightlyStreak(items, todayLocalDate) {
    const today = dayNumber(todayLocalDate);
    const empty = { nights: 0, playedToday: false, alive: false, goal: NIGHTLY_STREAK_GOAL };
    if (today === null) return empty;
    const played = new Set();
    const voided = new Set();
    for (const item of Array.isArray(items) ? items : []) {
        const day = dayNumber(item?.localDate);
        if (day === null || day > today) continue;
        if (item.state === 'cancelled' || ['refunded', 'refund_pending'].includes(item.entryState)) {
            voided.add(day);
        } else {
            played.add(day);
        }
    }
    const playedToday = played.has(today);
    // The streak is alive through tonight: it ends on today or on yesterday.
    let cursor = playedToday ? today : today - 1;
    let nights = 0;
    while (played.has(cursor) || (voided.has(cursor) && !played.has(cursor))) {
        if (played.has(cursor)) nights += 1;
        cursor -= 1;
        if (today - cursor > 400) break;
    }
    return { nights, playedToday, alive: nights > 0, goal: NIGHTLY_STREAK_GOAL };
}
