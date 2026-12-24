/**
 * The database's refusal of a new player note past the free allowance (Club Arena
 * migration 20261223151946). It refuses a NEW note only: reading, editing and
 * deleting are never limited. Every writer of player_notes meets the same rule.
 */
export const PLAYER_NOTES_FREE = 25;

export const NOTES_LIMIT_MESSAGE =
    `Your ${PLAYER_NOTES_FREE} Free Notes Are Used. Every Note You Have Stays Yours To Read And Edit. Go VIP For Unlimited Notes.`;

export const NOTES_LIMIT_BODY = Object.freeze({
    success: false,
    code: 'PLAYER_NOTES_LIMIT',
    error: NOTES_LIMIT_MESSAGE,
});

export function isNotesLimit(error) {
    return error?.message === 'PLAYER_NOTES_LIMIT';
}
