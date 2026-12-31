/**
 * What real rooms say about Club Commander. Empty until a real room says
 * something and agrees in writing to have it shown here.
 *
 * Each entry needs every field, or it is not shown:
 *   quote      their words, unchanged
 *   person     the name they agreed to show
 *   role       what they do at the room
 *   room       the room's name
 *   consentOn  the day they agreed, YYYY-MM-DD
 *   consentRef where that agreement is kept (for example, the email's subject and date)
 *
 * Never write one yourself, and never add a room that has not agreed.
 */
export const ROOM_QUOTES = Object.freeze([]);

const REQUIRED = ['quote', 'person', 'role', 'room', 'consentRef'];

export function approvedRoomQuotes(quotes = ROOM_QUOTES, now = new Date()) {
  return quotes.filter((q) => {
    if (!q || REQUIRED.some((key) => typeof q[key] !== 'string' || !q[key].trim())) return false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(q.consentOn || '')) return false;
    const day = new Date(`${q.consentOn}T00:00:00Z`);
    return Number.isFinite(day.getTime()) && day.toISOString().startsWith(q.consentOn) && day <= now;
  });
}
