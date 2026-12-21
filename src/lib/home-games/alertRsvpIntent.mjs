// Read only. Authorization, event lookup and confirmation belong to the live board.
export function readAlertRsvpIntent(search) {
  const query = new URLSearchParams(typeof search === 'string' ? search : '');
  const eventId = (query.get('lineupEvent') || '').trim();
  if (!eventId) return null;
  return { eventId, action: (query.get('rsvpAction') || '').trim().toLowerCase() };
}
