// Four rooms showed a cash game schedule last touched nine months earlier, with no source (found 2027-01-01).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scheduleIsCurrent } from '../src/lib/poker-near-me/venueLastChecked.mjs';

const now = Date.parse('2027-01-01T12:00:00Z');

test('a schedule is current for six months after anyone last touched it', () => {
  const week = (updated_at) => ({ monday: [{ game_name: '1/3 NLH', updated_at }], tuesday: [] });
  assert.equal(scheduleIsCurrent(week('2026-04-05T04:41:51Z'), now), false);
  assert.equal(scheduleIsCurrent(week('2026-12-01T00:00:00Z'), now), true);
  assert.equal(scheduleIsCurrent(week(undefined), now), true, 'a home game gives no dates');
  assert.equal(scheduleIsCurrent(null, now), false);
});

test('the room page asks before showing it, and a manager can still see it to update it', () => {
  const page = readFileSync(new URL('../pages/hub/venues/[id].js', import.meta.url), 'utf8');
  assert.match(page, /\(scheduleIsCurrent\(gameSchedule\) \|\| canEditVenueGames \|\| scheduleReadError\) &&/);
  assert.match(page, /gameSchedule && \(canEditVenueGames \|\| scheduleIsCurrent\(gameSchedule\)\) &&/);
});
