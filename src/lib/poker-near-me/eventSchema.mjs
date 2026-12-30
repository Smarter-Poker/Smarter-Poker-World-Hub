/**
 * ONE SOURCE FOR TOURNAMENT EVENTS AND POKER ROOMS IN STRUCTURED DATA
 * (PNM search visibility, 2026-12-01).
 *
 * Before this module the same tournament was described four ways: the daily
 * schedule (structuredData.js), the weekend page, the series pages and the
 * venue page each had a private copy of the start-date parser, and the copies
 * disagreed with the page and with each other:
 *
 *   - every startDate was a wall-clock time with no UTC offset, so a 7:00 PM
 *     game in Las Vegas and one in Miami read as the same instant;
 *   - a row with no start time was published as starting at 12:00 noon, a
 *     time the page never showed;
 *   - the weekend page published an Offer priced $0 for every tournament
 *     whose buy-in was unknown, which reads as a freeroll;
 *   - the series pages named Smarter.Poker as the organizer of tournaments
 *     run by a casino, and no producer carried the room's street address.
 *
 * The rules, in one place:
 *
 *   startDate  the date and time the page shows, with the venue's own UTC
 *              offset for that date when poker_venues.timezone is known
 *              (DST is resolved for the actual date). No stored timezone
 *              means no offset: Google then reads the time in the event
 *              location's zone, which is right, where a guessed zone could
 *              be an hour wrong. No stored start time means a date only.
 *   location   the room as a Place subtype with a PostalAddress built from
 *              what the directory publishes (street only when it is a real
 *              street address, ZIP only when it is a real US ZIP).
 *   organizer  the room that runs the tournament, linked to its venue page.
 *   offers     only when a real buy-in above zero is stored, in USD.
 *
 * Every function is pure and imports nothing Node-only, so pages, API routes
 * and tests share it. __tests__/pnm-event-and-room-schema.law.test.mjs holds
 * these rules in place.
 */
import { hasContinuousHours } from './venueHours.mjs';
import { DEFAULT_EVENT_IMAGE, deriveEventEndDate, deriveOfferValidFrom } from '../seo/eventSchemaHelpers.mjs';

const SITE_ORIGIN = 'https://smarter.poker';

/**
 * A street address we are not willing to publish as fact.
 *
 * AEO phase 2, 2026-09-17. Venue 1828 (Lodge Poker Club, Austin) carried
 * "123 Test St" and shipped it to Google inside PostalAddress on the Austin
 * and Texas directory pages: a placeholder left in a real business's record,
 * republished by us as its location. Structured data is a claim of fact, and
 * a wrong one about a real venue is worse than none at all, so an address
 * that looks like a placeholder is dropped and the locality, region and
 * country still stand. The row itself is the venue pipeline's to correct;
 * this is the guard that stops the next one reaching an engine.
 */
export function isPublishableStreetAddress(value) {
  const address = String(value || '').trim();
  if (address.length < 5) return false;
  if (/\btest\b|\bsample\b|\bexample\b|\bdummy\b|\bplaceholder\b/i.test(address)) return false;
  if (/^(unknown|n\/?a|tbd|none|null|undefined)$/i.test(address)) return false;
  // "123 Main St", "123 Test St": the canonical made-up street number.
  if (/^123\s+(test|main|fake|any)\b/i.test(address)) return false;
  // An address with no digit at all is a neighbourhood, not a street address.
  if (!/\d/.test(address)) return false;
  return true;
}

/** A US ZIP or ZIP+4, else null. "00000" and "12345" are placeholders. */
export function publishablePostalCode(value) {
  const zip = String(value ?? '').trim();
  const match = /^(\d{5})(?:-\d{4})?$/.exec(zip);
  if (!match) return null;
  if (match[1] === '00000' || match[1] === '12345') return null;
  return zip;
}

function cleanText(value) {
  const text = typeof value === 'string' ? value.trim() : (value == null ? '' : String(value).trim());
  if (!text || /^(unknown|various|unnamed|n\/?a|tbd|tba|none|null|undefined|-+)$/i.test(text)) return '';
  return text;
}

function validTimeZone(timeZone) {
  const zone = typeof timeZone === 'string' ? timeZone.trim() : '';
  if (!zone) return null;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return null;
  }
}

/** Offset in minutes east of UTC that `timeZone` observes at instant `ms`. */
function offsetMinutesAt(ms, timeZone) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(new Date(ms))
    .find((p) => p.type === 'timeZoneName');
  const match = /GMT([+-])(\d{2}):?(\d{2})?/.exec(part?.value || '');
  if (!match) return 0; // "GMT" alone is UTC itself
  const minutes = Number(match[2]) * 60 + Number(match[3] || 0);
  return match[1] === '-' ? -minutes : minutes;
}

function formatOffset(minutes) {
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}

/**
 * The UTC offset ("-08:00") the zone observes at that local wall-clock time
 * on that date, or null when the zone is unknown or the date is not ISO.
 */
export function timeZoneOffsetFor(isoDate, hour, minute, timeZone) {
  const zone = validTimeZone(timeZone);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ''));
  if (!zone || !match) return null;
  const wall = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(hour) || 0, Number(minute) || 0);
  let offset = offsetMinutesAt(wall, zone);
  const second = offsetMinutesAt(wall - offset * 60_000, zone);
  if (second !== offset) offset = second;
  return formatOffset(offset);
}

/**
 * "8:30AM", "8:30 PM", "20:00", "20:00:00", "7 PM" -> { hour, minute }; any
 * other value -> null (never a default time).
 */
export function parseTournamentClock(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  let match = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?\s*([AaPp]\.?[Mm]\.?)?$/.exec(raw);
  let hour;
  let minute;
  let period = '';
  if (match) {
    hour = Number(match[1]);
    minute = Number(match[2]);
    period = (match[3] || '').replace(/\./g, '').toUpperCase();
  } else {
    match = /^(\d{1,2})\s*([AaPp]\.?[Mm]\.?)$/.exec(raw);
    if (!match) return null;
    hour = Number(match[1]);
    minute = 0;
    period = match[2].replace(/\./g, '').toUpperCase();
  }
  if (period) {
    if (hour < 1 || hour > 12) return null;
    if (period === 'PM' && hour !== 12) hour += 12;
    if (period === 'AM' && hour === 12) hour = 0;
  }
  if (hour < 0 || hour > 23) return null;
  return { hour, minute };
}

/**
 * The startDate a page may publish for one tournament: the date it shows,
 * its time when one is stored, and the venue's offset when its zone is
 * stored. Undefined when there is no real date.
 */
export function tournamentStartDate({ date, time, timeZone } = {}) {
  const day = String(date || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day === '1970-01-01') return undefined;
  const clock = parseTournamentClock(time);
  if (!clock) return day;
  const hh = String(clock.hour).padStart(2, '0');
  const mm = String(clock.minute).padStart(2, '0');
  const offset = timeZoneOffsetFor(day, clock.hour, clock.minute, timeZone);
  return `${day}T${hh}:${mm}:00${offset || ''}`;
}

/** schema.org type for a poker room, from poker_venues.venue_type. */
export function pokerRoomSchemaType(venueType) {
  const type = String(venueType || '').toLowerCase();
  if (type === 'casino') return 'Casino';
  if (type === 'card_room' || type === 'poker_club' || type === 'poker_room') return 'SportsActivityLocation';
  return 'LocalBusiness';
}

/**
 * The listing and social hosts that are not a room's own website. A room's
 * `url` in structured data is its official site; an aggregator listing is a
 * claim about someone else's page.
 */
const NON_OFFICIAL_HOSTS = [
  'pokeratlas.com', 'facebook.com', 'fb.com', 'instagram.com', 'twitter.com', 'x.com',
  'yelp.com', 'google.com', 'goo.gl', 'tripadvisor.com', 'linktr.ee', 'tiktok.com',
  'youtube.com', 'smarter.poker', 'hendonmob.com', 'meetup.com', 'eventbrite.com',
];

/** The room's own website as an absolute http(s) URL, or null. */
export function officialWebsiteUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  let parsed;
  try {
    parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (!host.includes('.')) return null;
  if (NON_OFFICIAL_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`))) return null;
  return parsed.toString();
}

/**
 * openingHoursSpecification only where the stored hours say exactly when
 * the room is open. "24/7" is the one stored form that does: a weekday
 * range such as "10:00am - 2:00am" does not say which days count as
 * weekdays at that room or whether the weekend differs, so it is shown on
 * the page and left out of the markup rather than guessed at.
 */
export function openingHoursSpecification(venue) {
  if (!hasContinuousHours(venue)) return undefined;
  return [{
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    opens: '00:00',
    closes: '23:59',
  }];
}

/**
 * PostalAddress from a venue-shaped object. Accepts both the poker_venues
 * shape (address, zip) and the schedule-row shape (venue_address, venue_zip).
 */
export function venuePostalAddress(venue) {
  if (!venue || typeof venue !== 'object') return undefined;
  const street = venue.address ?? venue.venue_address;
  const zip = publishablePostalCode(venue.zip ?? venue.zip_code ?? venue.venue_zip);
  const city = cleanText(venue.city);
  const state = cleanText(venue.state).toUpperCase();
  const address = {
    ...(isPublishableStreetAddress(street) ? { streetAddress: String(street).trim() } : {}),
    ...(city ? { addressLocality: city } : {}),
    ...(state ? { addressRegion: state } : {}),
    ...(zip ? { postalCode: zip } : {}),
  };
  if (Object.keys(address).length === 0) return undefined;
  return { '@type': 'PostalAddress', ...address, addressCountry: 'US' };
}

export function venuePageUrl(venueId) {
  const id = String(venueId ?? '').trim();
  return /^\d+$/.test(id) ? `${SITE_ORIGIN}/hub/venues/${id}` : null;
}

/**
 * The room as an event's location. A known room type names its schema.org
 * subtype; an unknown one stays the plain Place (or the caller's fallback)
 * rather than a guessed business type.
 */
export function venueEventLocation(venue, { name, fallbackType = 'Place' } = {}) {
  const placeName = cleanText(name ?? venue?.name ?? venue?.venue_name);
  if (!placeName) return undefined;
  const address = venuePostalAddress(venue);
  const knownType = venue?.venue_type ? pokerRoomSchemaType(venue.venue_type) : null;
  return {
    '@type': knownType && knownType !== 'LocalBusiness' ? knownType : fallbackType,
    name: placeName,
    ...(address ? { address } : {}),
  };
}

/** The room as the organizer of a tournament it runs. */
export function venueOrganizer(venue, { name, url } = {}) {
  const orgName = cleanText(name ?? venue?.name ?? venue?.venue_name);
  if (!orgName) return undefined;
  return {
    '@type': 'Organization',
    name: orgName,
    ...(url ? { url } : {}),
  };
}

/** An Offer only for a real stored buy-in above zero. */
export function buyInOffer(buyIn, { url, validFrom } = {}) {
  if (buyIn === null || buyIn === undefined || buyIn === '') return undefined;
  const price = typeof buyIn === 'number' ? buyIn : Number(String(buyIn).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(price) || price <= 0) return undefined;
  return {
    '@type': 'Offer',
    price,
    priceCurrency: 'USD',
    availability: 'https://schema.org/InStock',
    ...(validFrom ? { validFrom } : {}),
    ...(url ? { url } : {}),
  };
}

/**
 * The room's own facts for its Casino / SportsActivityLocation /
 * LocalBusiness node: address, geo, telephone, official website and
 * reliable opening hours, each only when the record carries it.
 */
export function pokerRoomFacts(venue) {
  if (!venue || typeof venue !== 'object') return {};
  const out = {};
  const address = venuePostalAddress(venue);
  if (address) out.address = address;
  const rawLat = venue.latitude ?? venue.lat;
  const rawLng = venue.longitude ?? venue.lng;
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (rawLat != null && rawLng != null && rawLat !== '' && rawLng !== ''
    && Number.isFinite(lat) && Number.isFinite(lng)
    && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) {
    out.geo = { '@type': 'GeoCoordinates', latitude: lat, longitude: lng };
  }
  const phone = cleanText(venue.phone);
  if (phone) out.telephone = phone;
  const website = officialWebsiteUrl(venue.website);
  if (website) out.url = website;
  const hours = openingHoursSpecification(venue);
  if (hours) out.openingHoursSpecification = hours;
  return out;
}

// Feed rows use either a status field, a JSON array or a boolean flag map.
// Some series feeds carry the operator's status only as a standalone title
// marker. Never infer it from incidental text in a description or name.
export function eventChange(row) {
  const flags = row?.flags;
  const statuses = [row?.status, row?.event_status, row?.eventStatus,
    ...(Array.isArray(flags) ? flags : [])]
    .filter(value => typeof value === 'string')
    .map(value => value.trim().toLowerCase().replace(/^(?:https?:\/\/schema\.org\/)?event/, ''));
  const name = String(row?.tournament_name ?? row?.event_name ?? row?.name ?? '').trim();
  const marker = name.match(/^(?:\[|\()(cancelled|canceled|postponed)(?:\]|\))/i)
    || name.match(/(?:\[|\()(cancelled|canceled|postponed)(?:\]|\))$/i)
    || name.match(/(?:^|\s)[-–:]\s*(cancelled|canceled|postponed)$/i)
    || name.match(/^(cancelled|canceled|postponed)\s*[-–:]/i);
  if (marker) statuses.push(marker[1].toLowerCase());
  const has = key => statuses.includes(key) || flags?.[key] === true ||
    row?.[key] === true || row?.['is_' + key] === true;
  if (has('cancelled') || has('canceled')) return 'EventCancelled';
  if (has('postponed')) return 'EventPostponed';
  return null;
}

export function isHiddenListing(record) {
  return record?.is_sandbox === true || record?.is_suppressed === true || record?.is_active === false;
}

/**
 * One scheduled tournament as a schema.org event node.
 *
 * `row` is a schedule row (tournament_name, event_date, start_time, buy_in,
 * venue_id, venue_name, city, state, venue_timezone, venue_address,
 * venue_zip) and `venue`, when the caller holds the full room record,
 * supplies the same facts under their poker_venues names. Returns null when
 * the row lacks a name, a real date or a room: Google requires name,
 * startDate and location, and none of them is invented.
 *
 * endDate, image, description and performer are kept because the Search
 * Console events law (gsc-events-structured-data-zero-warnings) requires
 * them on every event: performer is the room, as it always was, and
 * endDate stays the shared four-hour window from eventSchemaHelpers.
 */
export function tournamentEventNode(row, {
  venue = null,
  pageUrl = null,
  venueUrl: venueUrlOverride = null,
  type = 'SportsEvent',
  image = null,
  id = null,
  description = null,
  locationFallbackType = 'Place',
} = {}) {
  if (!row || typeof row !== 'object' || isHiddenListing(row) || isHiddenListing(venue)) return null;
  const change = eventChange(row);
  const name = cleanText(row.tournament_name ?? row.event_name ?? row.name);
  const room = {
    ...row,
    venue_type: row.venue_type ?? row.venueType,
    ...(venue || {}),
  };
  const roomName = cleanText(venue?.name ?? row.venue_name);
  if (!name || !roomName) return null;
  const startDate = tournamentStartDate({
    date: row.event_date ?? row.start_date ?? row.weekendDate,
    time: row.start_time ?? row.startTime,
    timeZone: venue?.timezone ?? row.venue_timezone ?? row.timezone,
  });
  if (!startDate) return null;

  const venueUrl = venueUrlOverride || venuePageUrl(venue?.id ?? row.venue_id) || pageUrl || SITE_ORIGIN;
  const location = venueEventLocation(room, { name: roomName, fallbackType: locationFallbackType });
  const offers = change ? null : buyInOffer(row.buy_in ?? row.buyin, { url: venueUrl, validFrom: deriveOfferValidFrom(startDate) });
  const city = cleanText(room.city);
  const state = cleanText(room.state);
  const cityState = [city, state].filter(Boolean).join(', ');
  const buyInClause = offers ? ` ($${offers.price.toLocaleString('en-US')} Buy-In)` : '';
  const endDate = deriveEventEndDate(startDate);
  const eventImage = typeof image === 'string' && /^https:\/\//i.test(image) ? image : DEFAULT_EVENT_IMAGE;

  return {
    '@type': type,
    ...(id ? { '@id': id } : {}),
    name,
    description: change ? `${name} At ${roomName} Has Been ${change === 'EventCancelled' ? 'Cancelled' : 'Postponed'}.`
      : typeof description === 'function'
      ? description({ name, roomName, cityState, buyInClause })
      : (description || `${name}${buyInClause} At ${roomName}${cityState ? ` In ${cityState}` : ''}.`),
    image: eventImage,
    url: venueUrl,
    startDate,
    ...(endDate ? { endDate } : {}),
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/' + (change || 'EventScheduled'),
    ...(type === 'SportsEvent' ? { sport: 'Poker' } : {}),
    organizer: venueOrganizer(room, { name: roomName, url: venueUrl }),
    performer: { '@type': 'Organization', name: roomName, url: venueUrl },
    location: location,
    ...(offers ? { offers } : {}),
  };
}
