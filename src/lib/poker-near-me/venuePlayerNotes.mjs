/**
 * PLAYER NOTES ON A VENUE (2026-12-01).
 *
 * A short recent-visit note from a signed-in player ("1/3 running 4 tables
 * Friday"). What a note may say about its author follows the check-in
 * privacy rule (checkinLeaderboard.mjs, whos-here): presence at a poker room
 * is personal, so
 *
 *   - no note ever carries a user id, for anybody;
 *   - the caller and the caller's accepted friends are named with their
 *     public display name (never the owner-only legal name);
 *   - everyone else is "Player".
 *
 * The caller can remove their own notes, so the API marks `is_yours`.
 *
 * A note is about the room, not about people: links, e-mail addresses and
 * phone numbers are refused (they are how a note turns into an advert or
 * someone's contact details), and checkProfanity's slur and threat lists
 * apply on the server.
 *
 * Pure: no imports.
 */

export const NOTE_MIN = 3;
export const NOTE_MAX = 280;
export const NOTE_WINDOW_DAYS = 30;
export const NOTE_LIST_MAX = 12;
export const ANONYMOUS_NOTE_AUTHOR = 'Player';

const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|me|ly|gg|tv|app|poker)\b)/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /(?:\+?\d[\s().-]*){7,}/;

export function validateVenueNote(text) {
  if (typeof text !== 'string') return { ok: false, error: 'Write A Short Note' };
  const body = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (body.length < NOTE_MIN) return { ok: false, error: 'Write A Short Note' };
  if (body.length > NOTE_MAX) return { ok: false, error: 'Keep Notes Under 280 Characters' };
  if (LINK.test(body) || EMAIL.test(body)) return { ok: false, error: 'Notes Cannot Include Links Or Emails' };
  if (PHONE.test(body)) return { ok: false, error: 'Notes Cannot Include Phone Numbers' };
  return { ok: true, value: body };
}

/**
 * @param rows       [{ id, user_id, body, created_at }] newest first
 * @param visibleIds Set of user ids the caller may see named
 * @param viewerId   the caller's id or null
 * @param profiles   { [user_id]: { username, display_name } }
 */
export function publicVenueNotes(rows = [], { visibleIds = new Set(), viewerId = null, profiles = {} } = {}) {
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row && typeof row.body === 'string' && row.created_at)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, NOTE_LIST_MAX)
    .map((row) => {
      const named = Boolean(row.user_id) && visibleIds.has(row.user_id);
      const profile = named ? profiles[row.user_id] : null;
      const isYours = Boolean(viewerId) && row.user_id === viewerId;
      return {
        id: row.id,
        body: row.body,
        created_at: row.created_at,
        author: isYours ? 'You' : named ? (profile?.display_name || profile?.username || ANONYMOUS_NOTE_AUTHOR) : ANONYMOUS_NOTE_AUTHOR,
        is_named: named,
        is_yours: isYours,
      };
    });
}
