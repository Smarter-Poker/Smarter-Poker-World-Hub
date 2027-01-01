import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { USUAL_NIGHTS, usualNights } from '../src/lib/poker-near-me/usualNights.mjs';

const soon = Date.parse('2027-01-15T12:00:00Z');

test('usual nights name their source, run Monday first, and are gone after sixty days', () => {
  const sun = usualNights(2933, soon);
  assert.equal(sun.nights[0].day, 'Monday');
  assert.equal(sun.host, 'suncitycardclubs.com');
  assert.equal(usualNights(2933, Date.parse('2027-03-10T12:00:00Z')), null);
  assert.equal(usualNights(1, soon), null);
  for (const [id, room] of Object.entries(USUAL_NIGHTS)) {
    assert.match(room.read, /^\d{4}-\d\d-\d\d$/, id);
    for (const [day, start, name] of room.nights) {
      assert.match(day, /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day$/);
      assert.match(start, /^\d{1,2}:\d\d [AP]M$/);
      assert.ok(name);
    }
  }
});

test('they never stand beside, or become, a dated tournament', () => {
  const page = fs.readFileSync(new URL('../pages/hub/venues/[id].js', import.meta.url), 'utf8');
  assert.match(page, /!\(groupedSchedules && Object\.keys\(groupedSchedules\)\.length > 0\) && <UsualNights/);
  const users = ['pages/api/poker/daily-tournaments.js', 'pages/hub/daily-tournaments.js', 'src/lib/poker-near-me/lobbyGames.mjs'];
  for (const file of users) assert.doesNotMatch(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), /usualNights/, `${file} lists real dates only`);
});
