// A one-off event is filed under its date, not a weekday. Until 2027-01-01 the
// room page printed "Top Value Day: 2027-01-01", called a month of dated events
// "Weekly", and listed January 21 above January 1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeRoomPlaybook } from '../src/lib/poker-near-me/tournamentValue.mjs';
import { roomScheduleGroups } from '../src/lib/poker-near-me/roomSchedule.mjs';

test('a dated event counts on its weekday', () => {
  const dated = computeRoomPlaybook([{ day_of_week: '2027-01-01', start_time: '10:00 AM', guaranteed: 5000 }, { day_of_week: 'Monday', start_time: '6:00 PM' }]);
  assert.equal(dated.bestValueDay, 'Friday'); assert.equal(dated.dated, true);
  assert.equal(computeRoomPlaybook([{ day_of_week: 'Monday', start_time: '6:00 PM' }]).dated, false);
});

test('the room page groups through one place and never calls dated events weekly', () => {
  const page = readFileSync(new URL('../pages/hub/venues/[id].js', import.meta.url), 'utf8');
  assert.deepEqual(Object.entries(roomScheduleGroups([{ event_date: '2027-01-21', start_time: '6:00 PM' }, { event_date: '2027-01-01', start_time: '10:00 AM' }])).map(([key, rows]) => `${key} ${rows[0].day_of_week}`),
    ['2027-01-01 Friday', '2027-01-21 Thursday']);
  assert.equal(computeRoomPlaybook([{ day_of_week: 'Friday', event_date: '2027-01-01', start_time: '10:00 AM' }]).dated, true);
  assert.match(page, /playbook\.dated \? 'Events Listed' : 'Weekly Events'/);
});
