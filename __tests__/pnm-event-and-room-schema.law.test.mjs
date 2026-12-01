/**
 * LAW: a tournament and a poker room read the same in every page's
 * structured data, and nothing in it is invented (PNM search visibility,
 * 2026-12-01; src/lib/poker-near-me/eventSchema.mjs).
 *
 * Before: startDate had no UTC offset on any page, a row with no start time
 * was published as starting at 12:00 noon, the weekend page published a $0
 * Offer for every unknown buy-in, the series pages named Smarter.Poker as
 * the organizer, and four pages each kept a private copy of the parser.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  tournamentStartDate,
  tournamentEventNode,
  timeZoneOffsetFor,
  buyInOffer,
  officialWebsiteUrl,
  openingHoursSpecification,
  pokerRoomFacts,
  venuePostalAddress,
} from '../src/lib/poker-near-me/eventSchema.mjs';
import { buildDailyTournamentSchema } from '../src/lib/poker-near-me/structuredData.js';
import { withVenueRoomAndEventFacts } from '../src/lib/poker-near-me/venuePageSchema.mjs';
import { buildSeriesSubEventSchema } from '../src/lib/seo/seriesEventSchema.mjs';
import { seriesSchema } from '../src/lib/poker-near-me/seriesSeo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ROW = {
  tournament_name: 'Friday $200 NLHE Turbo',
  venue_id: 3367,
  venue_name: 'Bay 101',
  event_date: '2026-12-04',
  start_time: '8:30AM',
  buy_in: 200,
  city: 'San Jose',
  state: 'CA',
  venue_timezone: 'America/Los_Angeles',
  venue_address: '1801 Bering Dr',
  venue_zip: '95112',
};

test('startDate carries the venue offset for that date, daylight saving included', () => {
  assert.equal(tournamentStartDate({ date: '2026-12-04', time: '8:30AM', timeZone: 'America/Los_Angeles' }), '2026-12-04T08:30:00-08:00');
  assert.equal(tournamentStartDate({ date: '2026-07-04', time: '7 PM', timeZone: 'America/New_York' }), '2026-07-04T19:00:00-04:00');
  assert.equal(tournamentStartDate({ date: '2026-12-04', time: '19:00:00', timeZone: 'America/Phoenix' }), '2026-12-04T19:00:00-07:00');
  // 2026-03-08 02:00 is the Chicago spring-forward; 03:30 is already CDT.
  assert.equal(timeZoneOffsetFor('2026-03-08', 3, 30, 'America/Chicago'), '-05:00');
  assert.equal(timeZoneOffsetFor('2026-03-07', 3, 30, 'America/Chicago'), '-06:00');
});

test('no stored zone means no offset; no stored time means a date only, never 12:00', () => {
  assert.equal(tournamentStartDate({ date: '2026-12-04', time: '19:00', timeZone: null }), '2026-12-04T19:00:00');
  assert.equal(tournamentStartDate({ date: '2026-12-04', time: '', timeZone: 'America/Chicago' }), '2026-12-04');
  assert.equal(tournamentStartDate({ date: '2026-12-04', time: 'TBA', timeZone: 'America/Chicago' }), '2026-12-04');
  assert.equal(tournamentStartDate({ date: '1970-01-01', time: '7 PM' }), undefined);
  assert.equal(tournamentStartDate({ date: 'TBD', time: '7 PM' }), undefined);
  assert.equal(timeZoneOffsetFor('2026-12-04', 8, 0, 'Not/AZone'), null);
});

test('an Offer exists only for a real buy-in above zero', () => {
  assert.equal(buyInOffer(null), undefined);
  assert.equal(buyInOffer(0), undefined);
  assert.equal(buyInOffer(''), undefined);
  assert.equal(buyInOffer('n/a'), undefined);
  assert.deepEqual(buyInOffer(120, { url: 'https://smarter.poker/hub/venues/1' }), {
    '@type': 'Offer', price: 120, priceCurrency: 'USD', availability: 'https://schema.org/InStock', url: 'https://smarter.poker/hub/venues/1',
  });
  const node = tournamentEventNode({ ...ROW, buy_in: null });
  assert.equal(node.offers, undefined);
});

test('a tournament event names the room as organizer and location, with its full address', () => {
  const node = tournamentEventNode(ROW);
  assert.equal(node.startDate, '2026-12-04T08:30:00-08:00');
  assert.deepEqual(node.organizer, { '@type': 'Organization', name: 'Bay 101', url: 'https://smarter.poker/hub/venues/3367' });
  assert.equal(node.location.name, 'Bay 101');
  assert.deepEqual(node.location.address, {
    '@type': 'PostalAddress', streetAddress: '1801 Bering Dr', addressLocality: 'San Jose', addressRegion: 'CA', postalCode: '95112', addressCountry: 'US',
  });
  assert.equal(node.eventStatus, 'https://schema.org/EventScheduled');
  assert.equal(node.offers.price, 200);
  assert.equal(node.offers.priceCurrency, 'USD');
  // Nothing invented: no name, date or room, no event.
  assert.equal(tournamentEventNode({ ...ROW, tournament_name: '' }), null);
  assert.equal(tournamentEventNode({ ...ROW, venue_name: 'TBD' }), null);
  assert.equal(tournamentEventNode({ ...ROW, event_date: null }), null);
});

test('placeholder streets and ZIPs never reach a PostalAddress', () => {
  assert.equal(venuePostalAddress({ address: '123 Test St', city: 'Austin', state: 'TX', zip: '12345' }).streetAddress, undefined);
  assert.equal(venuePostalAddress({ address: '123 Test St', city: 'Austin', state: 'TX', zip: '12345' }).postalCode, undefined);
  assert.equal(venuePostalAddress({ address: '3799 Las Vegas Blvd S', zip: '89109', city: 'Las Vegas', state: 'nv' }).addressRegion, 'NV');
});

test('a room url is its own website, never a listing or social page', () => {
  assert.equal(officialWebsiteUrl('mgmgrand.mgmresorts.com/en/casino'), 'https://mgmgrand.mgmresorts.com/en/casino');
  for (const listing of ['https://www.pokeratlas.com/poker-room/x', 'facebook.com/room', 'https://smarter.poker/hub/venues/1', 'not a url']) {
    assert.equal(officialWebsiteUrl(listing), null, listing);
  }
});

test('opening hours are published only where the stored hours say exactly when', () => {
  assert.equal(openingHoursSpecification({ hours_weekday: '24/7' })[0].opens, '00:00');
  assert.equal(openingHoursSpecification({ hours_weekday: '10:00am - 2:00am', hours_weekend: '10:00am - 4:00am' }), undefined);
  assert.equal(openingHoursSpecification({ hours_weekday: '24/7', hours_weekend: '10:00am - 4:00am' }), undefined);
  assert.equal(openingHoursSpecification({}), undefined);
  const facts = pokerRoomFacts({ phone: '(702) 891-7434', website: 'https://www.pokeratlas.com/x', latitude: 0, longitude: 0 });
  assert.equal(facts.url, undefined);
  assert.equal(facts.geo, undefined, '0,0 is not a location');
  assert.equal(facts.telephone, '(702) 891-7434');
});

test('the daily schedule, weekend page, series pages and venue page use the shared builder', () => {
  const schedule = buildDailyTournamentSchema([ROW, { ...ROW, start_time: null, tournament_name: 'No Time Posted' }], '2026-12-01T00:00:00Z');
  const items = schedule.mainEntity.itemListElement.map((entry) => entry.item);
  assert.equal(items[0].startDate, '2026-12-04T08:30:00-08:00');
  assert.equal(items[1].startDate, '2026-12-04');
  assert.equal(items[0].location.address.streetAddress, '1801 Bering Dr');

  const weekendSrc = read('pages/hub/tournaments/this-weekend.js');
  assert.match(weekendSrc, /tournamentEventNode\(/);
  assert.doesNotMatch(weekendSrc, /price:\s*offerPrice/, 'the weekend page no longer prices unknown buy-ins at $0');

  const series = {
    id: 5001349,
    name: 'Rock N Roll Poker Open',
    venueName: 'Seminole Hard Rock Hollywood',
    city: 'Hollywood',
    state: 'FL',
    startDate: '2026-11-17',
    endDate: '2026-12-02',
    venueFacts: { id: 1825, name: 'Seminole Hard Rock Hollywood', venue_type: 'casino', address: '1 Seminole Way', city: 'Hollywood', state: 'FL', zip: '33314', timezone: 'America/New_York' },
  };
  const subs = buildSeriesSubEventSchema(series, [{ event_name: 'Deep Stack', start_date: '2026-11-18', start_time: '17:00:00', buy_in: 400 }]);
  assert.equal(subs[0].startDate, '2026-11-18T17:00:00-05:00');
  assert.equal(subs[0].organizer.name, 'Seminole Hard Rock Hollywood');
  assert.equal(subs[0].organizer.url, 'https://smarter.poker/hub/venues/1825');
  assert.equal(subs[0].location.address.streetAddress, '1 Seminole Way');
  const seriesNode = seriesSchema(series).find((n) => n['@type'] === 'EventSeries');
  assert.equal(seriesNode.organizer.url, 'https://smarter.poker/hub/venues/1825');
  // No listed room: the old honest fallback stays.
  const noRoom = buildSeriesSubEventSchema({ ...series, venueFacts: null }, [{ event_name: 'Deep Stack', start_date: '2026-11-18', start_time: '17:00:00' }]);
  assert.equal(noRoom[0].startDate, '2026-11-18T17:00:00');

  assert.match(read('pages/hub/venues/[id].js'), /withVenueRoomAndEventFacts\(buildVenueJsonLd\(/);
  const venueLd = withVenueRoomAndEventFacts({
    '@context': 'https://schema.org',
    '@graph': [{ '@type': 'Casino', '@id': 'https://smarter.poker/hub/venues/3362#venue', name: 'MGM Grand', url: 'https://smarter.poker/hub/venues/3362' }],
  }, {
    id: 3362, name: 'MGM Grand', venue_type: 'casino', address: '3799 Las Vegas Boulevard South', city: 'Las Vegas', state: 'NV',
    phone: '(702) 891-7434', website: 'https://mgmgrand.mgmresorts.com/', hours_weekday: '24/7', timezone: 'America/Los_Angeles',
    daily_tournaments: [{ schedules: [{ tournament_name: "No Limit Hold'em", event_date: '2026-12-18', start_time: '11:10 AM', buy_in: 120 }, { tournament_name: 'Unposted Time', event_date: '2026-12-18' }] }],
  });
  const room = venueLd['@graph'][0];
  assert.equal(room.url, 'https://mgmgrand.mgmresorts.com/');
  assert.equal(room.mainEntityOfPage, 'https://smarter.poker/hub/venues/3362');
  assert.equal(room.openingHoursSpecification.length, 1);
  assert.equal(room.event[0].startDate, '2026-12-18T11:10:00-08:00');
  assert.equal(room.event[1].startDate, '2026-12-18');
  assert.equal(room.event[1].offers, undefined);
});
