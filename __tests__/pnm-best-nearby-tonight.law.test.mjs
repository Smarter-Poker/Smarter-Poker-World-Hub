/** LAW: the lobby and the daily message lead with the best nearby tournament, never a guess. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bestEntry } from '../src/lib/poker-near-me/worthTheDrive.mjs';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const now = new Date('2027-01-15T18:00:00Z');
const here = { lat: 41.88, lng: -87.63 };
const row = (id, guaranteed, start_time, latitude = 41.9) => ({ id, guaranteed, buy_in: 100, start_time, event_date: '2027-01-15',
  timezone: 'America/Chicago', latitude, longitude: -87.65 });
const pick = (...rows) => bestEntry(rows.map((item) => ({ row: item })), here, now)?.entry.row.id ?? null;

test('the biggest reachable guarantee is the best', () => {
  assert.equal(pick(row('early', null, '3:00 PM'), row('small', 1000, '5:00 PM'), row('big', 20000, '7:00 PM')), 'big');
  assert.equal(pick(row('small', 1000, '5:00 PM'), row('far', 20000, '7:00 PM', 47)), 'small', 'nobody is sent 350 miles');
});

test('nothing is called best without a guarantee, or with nothing to compare', () => {
  assert.equal(pick(row('a', null, '5:00 PM'), row('b', 0, '7:00 PM')), null);
  assert.equal(pick(row('only', 5000, '7:00 PM')), null);
});

test('it is wired into the lobby a club lobby ad opens, and the daily message', () => {
  const lobby = read('src/components/poker-near-me/lobby/LobbyOverlay.jsx');
  assert.match(lobby, /const picks = best \? \[best\.entry, \.\.\.soonest\.filter/);
  assert.match(lobby, /data-testid="best-nearby"/);
  assert.match(read('supabase/migrations/20270101200407_the_daily_message_leads_with_the_biggest_guarantee.sql'), /when digest_frequency='earliest' then 0 else greatest/);
});

test('a missing table count is never shown as zero, and a room page has one total', async () => {
  const { cashGameCountLabel: label } = await import('../src/lib/poker-near-me/liveCashGameData.js');
  const room = { data_mode: 'estimated', is_simulated: true, live_count_known: true };
  assert.equal(label(room), 'Live Count Unavailable');
  assert.equal(label({ ...room, tables_running: null, tables_running_total: 3 }), 'Approx. 3 Tables');
  assert.equal(label({ ...room, tables_running: 0 }), 'Usually None At This Hour');
  assert.match(read('pages/hub/venues/[id].js'), /tables_running: venueLiveGameSections\(bravoLiveTables\)\.tablesEstimated/);
});
