import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { worthTheDrive } from '../src/lib/poker-near-me/worthTheDrive.mjs';
import { minutesUntilDoorsClose } from '../src/lib/poker-near-me/tournamentValue.mjs';
import { parseSmartDiscoveryQuery } from '../src/lib/poker-near-me/smartSearch.mjs';

const at = (clock) => new Date(`2027-01-08T${clock}:00-06:00`);
const event = (over = {}) => ({ event_date: '2027-01-08', start_time: '7:00 PM', timezone: 'America/Chicago', buy_in: 100, guaranteed: 10000, starting_stack: 30000, ...over });

test('a tournament that closes before the player could arrive is never offered', () => {
  assert.equal(worthTheDrive(event(), 40, at('18:30')), null, 'an hour away with half an hour to go');
  assert.match(worthTheDrive(event({ late_registration: 'Until 9:00 PM' }), 40, at('18:30')).line, /Leave Within 1 Hr \d+ Min To Get In/);
  assert.equal(worthTheDrive(event({ late_registration: 'Level 6', level_duration_minutes: 20 }), 40, at('18:30')), null, 'a guessed close is not a promise');
  assert.equal(worthTheDrive(event(), 200, at('08:00')), null, 'nobody is sent 200 miles');
  assert.equal(worthTheDrive(event({ status: 'cancelled' }), 5, at('12:00')), null);
  assert.equal(minutesUntilDoorsClose(event({ event_date: '2027-01-10' }), null, at('12:00')), Infinity, 'a later day can always be reached');
});

test('more prize money and less road come first', () => {
  const now = at('12:00');
  const score = (over, miles) => worthTheDrive(event(over), miles, now).score;
  assert.ok(score({}, 10) > score({}, 60));
  assert.ok(score({ guaranteed: 20000 }, 20) > score({ guaranteed: 2000 }, 20));
  assert.ok(score({ guaranteed: 50000 }, 45) > score({ guaranteed: null }, 20), 'a big guarantee is worth a longer drive');
  assert.ok(score({ guaranteed: null }, 5) > score({ guaranteed: 1000 }, 90), 'a small one is not');
  assert.match(worthTheDrive(event(), 10, at('17:30')).line, /^About 2\d Min Away \u00b7 Leave Within 1 Hr \d+ Min To Make The Start$/);
});

test('a player can choose it, type it, and is asked where they are', () => {
  const page = fs.readFileSync(new URL('../pages/hub/daily-tournaments.js', import.meta.url), 'utf8');
  assert.match(page, /<option value="worth_the_drive">Sort: Worth The Drive<\/option>/);
  assert.match(page, /value === 'worth_the_drive' && !userLocation\) handleDistanceChange\('150'\)/);
  assert.equal(parseSmartDiscoveryQuery('tournaments worth the drive').sortBy, 'worth_the_drive');
});
