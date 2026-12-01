// A ROOM NEVER SHOWS ANOTHER ROOM'S ADDRESS OR PHONE (2026-11-30).
//
// On 2026-11-29 fourteen listed rooms in nine states carried Resorts World
// Las Vegas's "3000 S. Las Vegas Blvd." and (702) 676-7680, four more The
// Venetian's address and phone, and two Montana rooms one shared block. The
// location-integrity check passed them all because it only compares the pin
// with the state. The database has been cleaned; this guard stops the next
// contamination from reaching a player, without blanking the genuine shared
// values the directory really has.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  findBorrowedContacts,
  normalizeStreetAddress,
  withholdBorrowedContacts,
} from '../src/lib/poker-near-me/sharedContactGuard.mjs';
import { applyVenueListingIntegrity, buildSnapshotVenueDirectory, fetchVenueDirectory, resetListedContactReferenceCache } from '../src/lib/poker-near-me/venueDirectoryServer.js';

const room = (id, name, city, state, address, phone, extra = {}) => ({
  id, name, city, state, address, phone, venue_type: 'casino', is_active: true, is_suppressed: false, ...extra,
});

// The contaminated block, as it was stored (a subset of the fourteen).
const RESORTS_WORLD = ['3000 S. Las Vegas Blvd.', '(702) 676-7680'];
const CONTAMINATED = [
  room(2317, 'Par-A-Dice', 'East Peoria', 'IL', ...RESORTS_WORLD),
  room(2303, 'Harrahs Philadelphia', 'Chester', 'PA', ...RESORTS_WORLD),
  room(2478, 'Mardi Gras Casino', 'Cross Lanes', 'WV', ...RESORTS_WORLD),
  room(1992, 'Atlantis Casino Resort', 'Las Vegas', 'NV', ...RESORTS_WORLD),
  room(1942, 'Shooters Poker Room', 'Billings', 'MT', '45 Front St.', '(406) 270-4525'),
  room(2489, 'Gray Wolf Peak Casino', 'Missoula', 'MT', '45 Front St.', '(406) 270-4525'),
];

// Genuine shared values the guard must leave alone.
const GENUINE = [
  room(1844, 'Horseshoe Hammond', 'Hammond', 'IN', '777 Casino Center Drive', '(219) 473-6065'),
  room(3431, 'Hollywood Casino St. Louis', 'Maryland Heights', 'MO', '777 Casino Center Drive', '(314) 770-7600'),
  room(2051, "L'Auberge Casino Resort Lake Charles", 'Lake Charles', 'LA', "777 Avenue L'Auberge", '(337) 395-7777'),
  room(2052, "L'Auberge Casino Hotel Baton Rouge", 'Baton Rouge', 'LA', "777 Avenue L'Auberge", '(225) 215-7777'),
  room(1827, 'bestbet Jacksonville', 'Jacksonville', 'FL', '201 Monument Rd', '(904) 646-0001'),
  room(1952, 'bestbet St. Augustine', 'St. Augustine', 'FL', '2801 Ponce de Leon Blvd', '(904) 646-0001'),
  // Same address and phone in the SAME city: a suite in one building.
  room(2419, 'River Room Social Club', 'Houston', 'TX', '1234 Main St Suite 450', '(713) 555-0234'),
  room(2917, 'Houston Social Cardroom', 'Houston', 'TX', '1234 Main St Suite 450', '(713) 555-0234'),
];

test('an address and phone copied onto rooms in other cities is withheld from every one of them', () => {
  const flagged = findBorrowedContacts([...CONTAMINATED, ...GENUINE]);
  assert.deepEqual([...flagged.keys()].sort(), ['1942', '1992', '2303', '2317', '2478', '2489']);
  assert.equal(flagged.get('2317').reason, 'address_and_phone_shared_across_cities');
  const { venues, withheld } = withholdBorrowedContacts([...CONTAMINATED, ...GENUINE]);
  assert.equal(withheld, 6);
  for (const venue of venues.filter((v) => flagged.has(String(v.id)))) {
    assert.equal(venue.address, null, `${venue.name} must not show a borrowed address`);
    assert.equal(venue.phone, null, `${venue.name} must not show a borrowed phone`);
    assert.deepEqual(venue.contact_quality.fields, ['address', 'phone']);
    // Name, city and state are untouched: the room is still findable.
    assert.ok(venue.name && venue.city && venue.state);
  }
});

test('genuine shared addresses and phones are never blanked', () => {
  const flagged = findBorrowedContacts(GENUINE);
  assert.equal(flagged.size, 0, [...flagged.keys()].join(','));
  const { venues } = withholdBorrowedContacts(GENUINE);
  assert.deepEqual(venues, GENUINE);
});

test('three cities on one address, or on one phone, is mass borrowing even with the other field different', () => {
  const sameAddress = [
    room(1, 'A Room', 'Reno', 'NV', '3355 Las Vegas Blvd. South', '(775) 555-0201'),
    room(2, 'B Room', 'Ocala', 'FL', '3355 Las Vegas Blvd South', '(352) 555-0202'),
    room(3, 'C Room', 'Sarasota', 'FL', '3355 las vegas boulevard south', '(941) 555-0203'),
  ];
  assert.equal(findBorrowedContacts(sameAddress).size, 3);
  const samePhone = [
    room(4, 'D Room', 'Reno', 'NV', '1 A St', '(702) 414-7657'),
    room(5, 'E Room', 'Ocala', 'FL', '2 B St', '702-414-7657'),
    room(6, 'F Room', 'Sarasota', 'FL', '3 C St', '+1 702 414 7657'),
  ];
  assert.equal(findBorrowedContacts(samePhone).size, 3);
  // Two cities on one phone alone is not enough (bestbet's corporate line).
  assert.equal(findBorrowedContacts(samePhone.slice(0, 2)).size, 0);
});

test('a single venue or one page is judged against the whole listed set', () => {
  const page = [CONTAMINATED[0]];
  assert.equal(findBorrowedContacts(page).size, 0, 'alone, one row proves nothing');
  const reference = [...CONTAMINATED, ...GENUINE].map(({ id, name, city, state, address, phone }) => ({ id, name, city, state, address, phone }));
  const { venues } = withholdBorrowedContacts(page, { reference });
  assert.equal(venues[0].address, null);
  assert.equal(venues[0].phone, null);
});

test('street addresses compare by their spelling-independent form', () => {
  assert.equal(normalizeStreetAddress('3000 S. Las Vegas Blvd.'), normalizeStreetAddress('3000 South Las Vegas Boulevard'));
  assert.equal(normalizeStreetAddress('Main Street'), null, 'no street number is not an address');
  assert.equal(normalizeStreetAddress(''), null);
});

test('the listing check applies the guard: snapshot projection, live directory and the venues API', async () => {
  const listed = [...CONTAMINATED, ...GENUINE].map((v) => ({ ...v, latitude: null, longitude: null }));
  const integrity = applyVenueListingIntegrity(listed);
  assert.equal(integrity.summary.borrowed_contact_count, 6);

  const snapshot = buildSnapshotVenueDirectory({ params: { limit: 1000 }, venues: listed, metadata: {} });
  const parADice = snapshot.data.find((v) => v.id === 2317);
  assert.equal(parADice.address, null);
  assert.equal(parADice.contact_quality.status, 'withheld');
  assert.equal(snapshot.data.find((v) => v.id === 1844).address, '777 Casino Center Drive');

  // A one-row live page is checked against the listed contact reference.
  resetListedContactReferenceCache();
  const reads = [];
  const supabase = {
    from(table) {
      const calls = [];
      const q = {
        select(fields) { calls.push(['select', fields]); return q; },
        eq() { return q; }, neq() { return q; }, is() { return q; }, not() { return q; }, or() { return q; },
        ilike() { return q; }, order() { return q; }, range() { return q; }, textSearch() { return q; },
        then(resolve, reject) {
          reads.push([table, calls[0]?.[1]]);
          const reference = calls[0]?.[1] === 'id,name,city,state,address,phone';
          const data = reference ? listed : [listed[0]];
          return Promise.resolve({ data, error: null, count: data.length }).then(resolve, reject);
        },
      };
      return q;
    },
  };
  const live = await fetchVenueDirectory({ supabase, params: { limit: 1 } });
  resetListedContactReferenceCache();
  assert.equal(live.data[0].id, 2317);
  assert.equal(live.data[0].address, null);
  assert.equal(live.data[0].phone, null);
  assert.ok(reads.some(([, fields]) => fields === 'id,name,city,state,address,phone'), 'the contact reference is read');

  const api = fs.readFileSync(new URL('../pages/api/poker/venues.js', import.meta.url), 'utf8');
  assert.match(api, /withholdBorrowedContacts\(venues, \{ reference: await contactReferencePromise \}\)/);
  assert.match(api, /loadListedContactReference\(getSupabase\(\)\)/);
});
