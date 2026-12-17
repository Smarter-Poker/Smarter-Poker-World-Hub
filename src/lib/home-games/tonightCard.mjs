// The World Hub's Home Games card says what the player's next commitment is.
// "Tonight" is decided on the game's own calendar, in the game's time zone,
// never the browser's: a 11:30 PM game in Chicago is tonight for a player
// whose phone is set to London, and a game at 12:15 AM is not tonight on the
// evening before it.

const ACTIVE = new Set(['scheduled', 'confirmed', 'in_progress']);

/** YYYY-MM-DD of `now` in `zone`, or null when the zone is missing or invalid. */
export function zoneDateKey(zone, now = new Date()) {
  if (!zone) return null;
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch { return null; }
}

/** '19:30:00' -> '7:30 PM'. The value is the room's wall clock and is never shifted. */
export function wallClock(time) {
  const match = /^(\d\d):(\d\d)/.exec(String(time || ''));
  if (!match || +match[1] > 23 || +match[2] > 59) return '';
  const hour = +match[1];
  return (hour % 12 || 12) + ':' + match[2] + ' ' + (hour < 12 ? 'AM' : 'PM');
}

export function nightZone(event) {
  return event?.timezone || event?.commander_home_groups?.timezone || event?.zone || null;
}

/** True when the player holds a spot in a game dated today on the game's calendar. */
export function playingTonight(event, now = new Date()) {
  if (!event || !ACTIVE.has(event.status)) return false;
  if (event.my_rsvp !== 'yes' && !event.spot) return false;
  const today = zoneDateKey(nightZone(event), now);
  return today != null && event.scheduled_date === today;
}

/**
 * The card's four lines for one compact `hg_my_nights` event.
 * An open seat offer always wins the heading, because it expires.
 */
export function hubNightCard(event, now = new Date()) {
  if (!event) return null;
  const offered = event.queue === 'offered';
  const tonight = !offered && playingTonight(event, now);
  const live = event.status === 'in_progress';
  const name = event.title || event.name || 'Poker Night';
  const seat = event.spot ? 'Table ' + event.spot.table + ' · Seat ' + event.spot.seat : '';
  const clock = wallClock(event.start_time);
  const day = String(event.scheduled_date || '').slice(5);
  const when = live ? 'Live' : tonight ? ['Tonight', clock].filter(Boolean).join(' · ')
    : [day, String(event.start_time || '').slice(0, 5)].filter(Boolean).join(' · ');
  return {
    heading: offered ? 'Seat Offer' : tonight ? 'You’re Playing Tonight' : 'My Poker Nights',
    tonight,
    name,
    when: [when, seat].filter(Boolean).join(' · '),
    detail: [[event.game_type ? String(event.game_type).toUpperCase() : '', event.stakes].filter(Boolean).join(' '),
      (Number(event.coming) || 0) + ' Coming', (Number(event.friends) || 0) + (Number(event.friends) === 1 ? ' Friend' : ' Friends')].filter(Boolean).join(' · '),
  };
}
