// A Home Games alert for a group without a social page opens
// /hub/commander/home-games/<id>?lineupEvent=<event>&rsvpAction=<action>.
// The group page renders no lineup board, so before 2026-12-17 the parameters
// were silently ignored and the alert landed on a page that asked nothing.
// This pure decision says whether that link should open the RSVP dialog.
//
// Only an approved member who is not the host, for an upcoming game that is
// not cancelled, gets the dialog. "ack" is the cancellation acknowledgement
// link and never opens an RSVP.

const CLOSED = new Set(['cancelled', 'canceled', 'completed', 'ended']);

function dateKey(value) {
  if (!value) return '';
  const text = String(value);
  const plain = /^(\d{4}-\d{2}-\d{2})$/.exec(text);
  if (plain) return plain[1];
  const at = new Date(text);
  if (Number.isNaN(at.getTime())) return '';
  return at.getFullYear() + '-' + String(at.getMonth() + 1).padStart(2, '0') + '-' + String(at.getDate()).padStart(2, '0');
}

export function readAlertRsvpIntent(search) {
  const query = new URLSearchParams(typeof search === 'string' ? search : '');
  const eventId = (query.get('lineupEvent') || '').trim();
  if (!eventId) return null;
  return { eventId, action: (query.get('rsvpAction') || '').trim().toLowerCase() };
}

export function decideAlertRsvp({ intent, events, isHost, membershipStatus, now = new Date() }) {
  if (!intent || !intent.eventId) return { open: false, reason: 'no_intent' };
  if (isHost) return { open: false, reason: 'host' };
  if (membershipStatus !== 'approved') return { open: false, reason: 'not_member' };
  if (intent.action === 'ack') return { open: false, reason: 'acknowledgement' };
  const event = (Array.isArray(events) ? events : []).find((e) => String(e?.id) === intent.eventId);
  if (!event) return { open: false, reason: 'unknown_event' };
  if (CLOSED.has(String(event.status || '').toLowerCase()) || event.is_cancelled === true) {
    return { open: false, reason: 'cancelled' };
  }
  const day = dateKey(event.scheduled_date);
  if (!day || day < dateKey(now)) return { open: false, reason: 'past' };
  return { open: true, reason: 'open', event };
}

// The URL after the intent is handled: the two parameters removed, every
// other parameter and the hash kept.
export function withoutAlertRsvpParams(href) {
  const url = new URL(href, 'https://smarter.poker');
  url.searchParams.delete('lineupEvent');
  url.searchParams.delete('rsvpAction');
  const search = url.searchParams.toString();
  return url.pathname + (search ? '?' + search : '') + url.hash;
}
