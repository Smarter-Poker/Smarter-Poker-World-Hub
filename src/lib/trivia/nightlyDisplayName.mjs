/**
 * The nightly instance name always carries its official time zone.
 *
 * Instances created before 2026-12-03 are stored as
 * "Tonight at 8 - Trivia Nightly <date>". Their rows are immutable, and the
 * event starts once for everyone at 8:00 PM America/Chicago, so a name with no
 * zone reads as 8 PM local time to a player outside Central. Every surface
 * shows the name through this function instead of editing those rows.
 */
const ZONELESS_NIGHTLY = /^Tonight\s+At\s+8(?:\s*PM)?(?!\s*PM)(?!\s*CT)\s*-\s*/i;

export const NIGHTLY_NAME_PREFIX = 'Tonight At 8 PM CT - ';

export function nightlyDisplayName(name, fallback = 'Nightly Trivia Tournament') {
    const text = typeof name === 'string' ? name.trim() : '';
    if (!text) return fallback;
    return ZONELESS_NIGHTLY.test(text) ? text.replace(ZONELESS_NIGHTLY, NIGHTLY_NAME_PREFIX) : text;
}
