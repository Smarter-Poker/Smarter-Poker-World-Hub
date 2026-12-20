/**
 * Nightly attendance streak, read from the player's own tournament history.
 * A day counts when the player entered at least one of its public events (the
 * 1 PM Matinee or the 8 PM Nightly). A day whose only entries were cancelled or
 * refunded neither counts nor breaks the streak. A statistic only: it grants nothing.
 */
const DAY_MS = 86_400_000;
/** The last public event of the day starts at 8 PM America/Chicago; entry closes then. */
const LAST_START_HOUR_CT = 20;

const dayNumber = (localDate) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(localDate || ''));
    return match ? Math.round(Date.UTC(+match[1], +match[2] - 1, +match[3]) / DAY_MS) : null;
};

/** The America/Chicago calendar date, and whether an event can still be entered that day. */
export function chicagoDay(nowMs = Date.now()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(nowMs)).map((part) => [part.type, part.value]));
    return {
        localDate: `${parts.year}-${parts.month}-${parts.day}`,
        entryOpen: Number(parts.hour) < LAST_START_HOUR_CT,
    };
}

/**
 * @param items history rows ({ localDate, state, entryState })
 * @param day from chicagoDay()
 * @returns {{ days: number, playedToday: boolean }} days is 0 when no streak is alive
 */
export function computeNightlyStreak(items, day) {
    const today = dayNumber(day?.localDate);
    const none = { days: 0, playedToday: false };
    if (today === null) return none;
    const played = new Set();
    const voided = new Set();
    for (const item of Array.isArray(items) ? items : []) {
        const itemDay = dayNumber(item?.localDate);
        if (itemDay === null || itemDay > today) continue;
        const returned = item.state === 'cancelled' || ['refunded', 'refund_pending'].includes(item.entryState);
        (returned ? voided : played).add(itemDay);
    }
    const playedToday = played.has(today);
    // Not entered today and today's last event has started: the streak is over.
    if (!playedToday && !voided.has(today) && day.entryOpen === false) return none;
    let days = 0;
    for (let cursor = playedToday ? today : today - 1; played.has(cursor) || voided.has(cursor); cursor -= 1) {
        if (played.has(cursor)) days += 1;
    }
    return { days, playedToday };
}
