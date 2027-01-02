/** One dated tournament: its page address, its share text and its share picture. */
import { parseTimeToMinutes } from './tournamentValue.mjs';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function tournamentPagePath(id) {
  return UUID.test(String(id || '')) ? `/hub/poker-near-me/tournament/${String(id).toLowerCase()}` : null;
}

export function tournamentDay(iso, options = { weekday: 'long', month: 'long', day: 'numeric' }) {
  const time = Date.parse(`${String(iso || '').slice(0, 10)}T12:00:00Z`);
  return Number.isFinite(time) ? new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(time) : '';
}

export function tournamentTime(value) {
  const minutes = parseTimeToMinutes(value);
  if (minutes == null) return '';
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

const dollars = (value) => (Number(value) > 0 ? `$${Number(value).toLocaleString('en-US')}` : '');

/** "$120 Nightly Mega Stack", without saying the price twice. */
export function tournamentTitle(row) {
  const name = String(row?.tournament_name || '').trim() || 'Poker Tournament';
  const price = dollars(row?.buy_in);
  return price && !name.includes(price) && !name.includes(`$${row.buy_in}`) ? `${price} ${name}` : name;
}

export function tournamentShareText(row) {
  const when = [tournamentDay(row?.event_date, { weekday: 'short', month: 'short', day: 'numeric' }), tournamentTime(row?.start_time)].filter(Boolean).join(' ');
  return [tournamentTitle(row), row?.venue_name ? `At ${row.venue_name}` : '', when].filter(Boolean).join(', ');
}

export function tournamentShareImage(row) {
  const query = new URLSearchParams({
    title: tournamentTitle(row), venue: row.venue_name || '',
    time: [tournamentDay(row.event_date, { weekday: 'short', month: 'short', day: 'numeric' }), tournamentTime(row.start_time)].filter(Boolean).join(' '),
    buyin: dollars(row.buy_in), gtd: dollars(row.guaranteed), city: [row.city, row.state].filter(Boolean).join(', '),
  });
  return `https://smarter.poker/api/og/plan-card?${query}`;
}

/** "Ana Is Going", "Ana And Ben Are Going", "Ana, Ben And 3 More Friends Are Going". */
export function friendsGoingLine(names) {
  const list = (Array.isArray(names) ? names : []).filter(Boolean);
  if (!list.length) return '';
  if (list.length === 1) return `${list[0]} Is Going`;
  if (list.length === 2) return `${list[0]} And ${list[1]} Are Going`;
  const more = list.length - 2;
  return `${list[0]}, ${list[1]} And ${more} More ${more === 1 ? 'Friend' : 'Friends'} Are Going`;
}

/** A friend's chat with the invitation in the box (the messenger takes 200 characters). */
export function askAFriendHref(friendId, tournament) {
  const link = `https://smarter.poker${tournamentPagePath(tournament.id)}`;
  // When and where first: a long festival name is what gets cut.
  const when = [tournamentDay(tournament.event_date, { weekday: 'short', month: 'short', day: 'numeric' }), tournamentTime(tournament.start_time)].filter(Boolean).join(' ');
  const text = `Want To Play? ${when} At ${tournament.venue_name}: ${tournamentTitle(tournament)}`.slice(0, 199 - link.length).trim();
  return `/hub/messenger?recipientId=${encodeURIComponent(friendId)}&suggest=${encodeURIComponent(`${text} ${link}`)}`;
}

/** The picture beside a shared poker room: its logo, name, place, hours and games. A bare logo said none of it. */
export function roomShareImage(room) {
  const games = (Array.isArray(room?.stakes_cash) ? room.stakes_cash : []).filter((one) => typeof one === 'string' && /[a-z]{2}/i.test(one)).slice(0, 2).join(', ');
  const hours = /^\s*(24|open 24)/i.test(String(room?.hours || '')) ? 'Open 24 Hours' : '';
  const query = new URLSearchParams({ id: String(room?.id ?? ''), name: String(room?.name || 'Poker Room'), city: String(room?.city || ''), state: String(room?.state || ''), ...(hours && { hours }), ...(games && { games }) });
  return `https://smarter.poker/api/og/venue-card?${query}`;
}
