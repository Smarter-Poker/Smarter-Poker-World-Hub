/**
 * Display helpers for the Nightly streak reward and standing entry. They only
 * phrase what the server returned (trivia_tournament_nightly_programs_v1); the
 * server decides who is free, who is entered and what anything costs.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatLocalDate(localDate) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(localDate || ''));
    if (!match) return '';
    return `${MONTHS[Number(match[2]) - 1]} ${Number(match[3])}`;
}

function addDays(localDate, days) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(localDate || ''));
    if (!match) return null;
    const d = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3] + days));
    return d.toISOString().slice(0, 10);
}

/** Null while the reward switch is off. */
export function describeStreakReward(streak) {
    if (!streak || streak.rewardEnabled !== true) return null;
    const goal = Number(streak.goal) || 7;
    if (streak.freeNext === true) {
        return { state: 'free', ink: 'green', title: 'Your Next Nightly Is Free', detail: `${goal} Nights In A Row Earned It.` };
    }
    const toward = Math.max(0, Math.min(goal, Number(streak.nightsTowardFree) || 0));
    if (toward === 0 && !streak.playedToday) {
        return { state: 'start', ink: 'blue', title: `Play ${goal} Nights In A Row`, detail: 'The Next Night After That Is Free.' };
    }
    const left = goal - toward;
    return {
        state: 'progress',
        ink: 'blue',
        title: `Night ${toward} Of ${goal}`,
        detail: left > 0 ? `${left} More In A Row For A Free Entry.` : 'Your Next Nightly Is Free.',
    };
}

/** The same terms the server writes into the agreement, shown before the player agrees. */
export function buildStandingConsentPreview(cost, firstLocalDate) {
    if (cost === null || cost === undefined || cost === '') return null;
    const price = Number(cost);
    if (!Number.isInteger(price) || price < 0 || !firstLocalDate) return null;
    const last = addDays(firstLocalDate, 6);
    return `Auto-enter the 8 PM CT Nightly Trivia Tournament for 7 nights, ${formatLocalDate(firstLocalDate)} through ${formatLocalDate(last)}. `
        + `Each entry is charged ${price} Diamonds from your balance when registration opens. `
        + 'Cancel any time; nights already entered stay entered.';
}

const RUN_LABELS = Object.freeze({
    entered: ['Entered Automatically', 'green'],
    already_entered: ['Already Entered', 'green'],
    insufficient_diamonds: ['Skipped: Not Enough Diamonds', 'red'],
    price_changed: ['Skipped: Price Changed', 'red'],
    registration_closed: ['Skipped: Registration Closed', 'red'],
    tournament_full: ['Skipped: Field Full', 'red'],
    failed: ['Skipped', 'red'],
});

export function describeStandingRun(run) {
    const [label, ink] = RUN_LABELS[run?.outcome] || ['Pending', 'blue'];
    return { date: formatLocalDate(run?.localDate), label, ink };
}
