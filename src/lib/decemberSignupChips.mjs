/**
 * THE DEC 23 TO JAN 31 SIGNUP CHIPS, AS A PAGE MAY SAY THEM (Dan, 2026-12-23; the
 * end, 2026-12-26: "EXTEND IT UNTIL FEBURARY 1ST").
 *
 * Who gets them is decided by WHEN THE ACCOUNT WAS MADE, never by today's date:
 * an older account that verifies on Dec 28 earns no free chips and must not be
 * told it did, and a Dec 31 signup who verifies on Jan 2 still earns them. The
 * database reads the same two instants (Club Arena,
 * smarter_private.free_signup_chips_from() and free_signup_chips_until()). This is
 * the one place this repo holds them. Safe in the browser.
 */
export const DECEMBER_SIGNUP_CHIPS = 25;
export const DECEMBER_SIGNUP_FROM = Date.parse('2026-12-23T06:00:00Z');
/** Exclusive: midnight in Chicago as February 1 begins. */
export const DECEMBER_SIGNUP_TO = Date.parse('2027-02-01T06:00:00Z');

export function isDecemberSignup(createdAt) {
    if (createdAt === null || createdAt === undefined || createdAt === '') return false;
    const ms = createdAt instanceof Date ? createdAt.getTime() : Date.parse(String(createdAt));
    return Number.isFinite(ms) && ms >= DECEMBER_SIGNUP_FROM && ms < DECEMBER_SIGNUP_TO;
}
