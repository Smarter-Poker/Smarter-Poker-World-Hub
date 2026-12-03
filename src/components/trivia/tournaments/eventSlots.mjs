/**
 * Public Trivia event slots.
 *
 * The 8:00 PM America/Chicago Nightly is the standing event. A second daily
 * start at 1:00 PM America/Chicago exists behind the server flag
 * `second_daily_start` (public.trivia_event_flags) and is OFF unless the owner
 * turns it on. Both are one instant for every time zone: every label here is
 * read from the server's `localStartTime` and always says CT. Nothing here
 * decides whether an event exists; that is the schedule DTO's job.
 */

const NIGHTLY_START = '20:00';
const SWITCHABLE_STATES = new Set(['scheduled', 'registration', 'held', 'live', 'settling']);

function startParts(tournament) {
    const raw = String(tournament?.localStartTime || NIGHTLY_START);
    const [hourText, minuteText] = raw.split(':');
    const hour = Number(hourText);
    const minute = Number(minuteText);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return { hour: 20, minute: 0 };
    return { hour, minute: Number.isInteger(minute) && minute >= 0 && minute < 60 ? minute : 0 };
}

/** "8:00 PM CT" */
export function eventClockLabel(tournament) {
    const { hour, minute } = startParts(tournament);
    return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'} CT`;
}

/** "8 PM CT" (minutes shown only when they are not zero) */
export function eventShortClockLabel(tournament) {
    const { hour, minute } = startParts(tournament);
    const minutes = minute === 0 ? '' : `:${String(minute).padStart(2, '0')}`;
    return `${hour % 12 || 12}${minutes} ${hour >= 12 ? 'PM' : 'AM'} CT`;
}

/** The push reminder goes out three minutes before the start. */
export function eventReminderClockLabel(tournament) {
    const { hour, minute } = startParts(tournament);
    const total = (((hour * 60) + minute - 3) % 1440 + 1440) % 1440;
    const h = Math.floor(total / 60);
    return `${h % 12 || 12}:${String(total % 60).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'} CT`;
}

export function isNightlySlot(tournament) {
    const { hour, minute } = startParts(tournament);
    return hour === 20 && minute === 0;
}

/** "Nightly" for the 8 PM event, "Matinee" for an earlier start. */
export function eventSlotName(tournament) {
    return isNightlySlot(tournament) ? 'Nightly' : 'Matinee';
}

/** Console eyebrow, e.g. "8 PM CT Nightly". */
export function eventEyebrow(tournament) {
    return `${eventShortClockLabel(tournament)} ${eventSlotName(tournament)}`;
}

/** "Tonight" from 5 PM, "Today" before it. */
export function eventDayWord(tournament) {
    return startParts(tournament).hour >= 17 ? 'Tonight' : 'Today';
}

/**
 * The public events a player can switch between: upcoming or in play, soonest
 * first. With one event per day this is that one event, and the switcher hides.
 */
export function switchableEvents(instances, { limit = 3 } = {}) {
    const list = Array.isArray(instances) ? instances.filter(Boolean) : [];
    return list
        .filter(item => item.tournamentId && SWITCHABLE_STATES.has(item.state))
        .sort((a, b) => (Date.parse(a.startsAt || '') || 0) - (Date.parse(b.startsAt || '') || 0))
        .slice(0, Math.max(1, limit));
}

/** True only when two public events start on the same Chicago date. */
export function hasSecondDailyEvent(instances) {
    const seen = new Map();
    for (const item of switchableEvents(instances, { limit: 8 })) {
        const key = String(item.localDate || '');
        if (!key) continue;
        seen.set(key, (seen.get(key) || 0) + 1);
        if (seen.get(key) > 1) return true;
    }
    return false;
}

/** Label for one switcher option: "Today 1 PM CT", "Tonight 8 PM CT", "Dec 4 8 PM CT". */
export function eventSwitchLabel(tournament, todayLocalDate) {
    const clock = eventShortClockLabel(tournament);
    if (todayLocalDate && tournament?.localDate === todayLocalDate) return `${eventDayWord(tournament)} ${clock}`;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(tournament?.localDate || ''));
    if (!match) return clock;
    const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(match[2]) - 1] || '';
    return `${month} ${Number(match[3])} ${clock}`.trim();
}

/** Today's date in the official zone, as the schedule DTO writes dates. */
export function chicagoDateKey(nowMs) {
    if (!Number.isFinite(nowMs)) return '';
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format(nowMs);
    } catch {
        return '';
    }
}
