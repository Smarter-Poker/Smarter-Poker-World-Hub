/** The card rooms around a player's own saved town, and what they are running next. */
import { knownTowns } from '../home-games/geoDirectoryServer.mjs';
import { nextTournamentsAt } from './intentPagesServer.mjs';
import { isListedRoom } from './listedRooms.mjs';
import { milesBetween } from './nearbyRooms.mjs';

const SOON_MINUTES = 6 * 60;
const KEEP_MS = 10 * 60 * 1000;
const answers = new Map();

/** Listed rooms within `miles` of a town, nearest first. An unknown town has none. */
export async function roomsAround(db, { city, state }, miles = 25) {
  if (!city || !/^[A-Z]{2}$/.test(state || '')) return [];
  const town = Object.entries((await knownTowns(db))[state] || {}).find(([name]) => name.toLowerCase() === city.toLowerCase())?.[1];
  if (!town) return [];
  const here = { lat: Number(town[0]), lng: Number(town[1]) };
  const up = miles / 69; const across = up / Math.max(0.2, Math.cos(here.lat * Math.PI / 180));
  const { data, error } = await db.from('poker_venues')
    .select('id, name, city, state, latitude, longitude, is_active, is_suppressed, canonical_venue_id, source, data_quality, venue_type')
    .eq('is_active', true).gte('latitude', here.lat - up).lte('latitude', here.lat + up)
    .gte('longitude', here.lng - across).lte('longitude', here.lng + across).limit(200);
  if (error) throw error;
  return (data || []).filter(isListedRoom)
    .map((room) => ({ id: room.id, name: room.name, miles: Math.round(milesBetween(here, { lat: Number(room.latitude), lng: Number(room.longitude) })) }))
    .filter((room) => room.miles <= miles).sort((a, b) => a.miles - b.miles);
}

/**
 * The next card-room tournament within six hours and 25 miles of a town, or null. Until
 * 2027-01-02 the Hub's "Poker Tonight" knew only bar leagues. Every player's Hub asks each
 * minute, so a town's answer is kept ten minutes and re-read against the clock.
 */
export async function roomTournamentTonight(db, { city, state, origin }, now = new Date(), next = nextTournamentsAt) {
  const key = `${state}|${String(city).toLowerCase()}`;
  const kept = answers.get(key);
  let list = kept && now.getTime() - kept.at < KEEP_MS && now.getTime() >= kept.at ? kept.list : null;
  if (!list) {
    const rooms = await roomsAround(db, { city, state });
    const miles = new Map(rooms.map((room) => [Number(room.id), room.miles]));
    list = (rooms.length ? await next({ origin, venues: rooms, now, limit: 8, waitMs: 900 }) : [])
      .map((item) => ({ ...item, miles: miles.get(item.venueId), startsAt: now.getTime() + item.minutesAway * 60000 }));
    if (answers.size > 500) answers.clear();
    answers.set(key, { at: now.getTime(), list });
  }
  const soon = list.find((item) => item.startsAt > now.getTime() && item.startsAt - now.getTime() <= SOON_MINUTES * 60000);
  return soon ? { id: soon.href.split('/').pop(), href: soon.href, name: soon.name, clock: soon.clock, miles: soon.miles } : null;
}
