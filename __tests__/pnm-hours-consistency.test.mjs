import test from 'node:test';
import assert from 'node:assert/strict';
import { roomHours } from '../src/lib/poker-near-me/roomFacts.mjs';
import { openingHoursSpecification } from '../src/lib/poker-near-me/eventSchema.mjs';
import { extractVenueAmenities } from '../src/lib/poker-near-me/tournamentValue.mjs';

function checkAvailability(venue, expected) {
  assert.equal(Boolean(openingHoursSpecification(venue)), expected);
  assert.equal(extractVenueAmenities(venue).some(chip => chip.id === 'open_24_7'), expected);
  assert.equal(roomHours(venue) === 'Listed As Open 24 Hours', expected);
}

test('directory, structured data and amenities reject both legacy schedules', () => {
  for (const venue of [{ hours_weekday: '24/7' },
    { hours_weekday: '10:00am - 2:00am', hours_weekend: '10:00am - 4:00am' }]) {
    checkAvailability(venue, false);
    assert.equal(roomHours(venue), '');
  }
});

test('partial, conflicting or negated schedules never promise nonstop play', () => {
  checkAvailability({ hours_weekend: '24 hours' }, false);
  checkAvailability({ hours_weekday: 'Open 24/7' }, false);
  checkAvailability({ hours: 'Not open 24 hours' }, false);
  checkAvailability({ hours: '24/7', hours_weekend: '1pm - 8pm' }, false);
  assert.equal(roomHours({ hours_weekend: '1pm - 8pm' }), 'Weekends 1pm - 8pm');
  assert.equal(roomHours({ hours: 'Game starts Tue 7pm' }), 'Game starts Tue 7pm');
});

test('whole week evidence still reaches cards, schema and amenities', () => {
  checkAvailability({ hours: 'Open 24/7' }, true);
  checkAvailability({ hours_weekday: '24/7', hours_weekend: '24 hours' }, true);
});
