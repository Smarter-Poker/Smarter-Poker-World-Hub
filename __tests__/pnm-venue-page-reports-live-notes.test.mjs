// Venue page: Report A Problem, live games, hours, Last Checked stamps and
// Player Notes (2026-12-01). Each test pins a rule that, if it regressed,
// would put something untrue or private on a public venue page, or would
// let a player's report fall out of the owner's Report A Bug inbox.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

import {
  VENUE_REPORT_FIELDS, buildVenueReportTicket, validateVenueReport,
} from '../src/lib/poker-near-me/venueReports.mjs';
import { publicVenueNotes, validateVenueNote, ANONYMOUS_NOTE_AUTHOR } from '../src/lib/poker-near-me/venuePlayerNotes.mjs';
import { reliableVenueHours, BULK_DEFAULT_HOURS } from '../src/lib/poker-near-me/venueHours.mjs';
import { venueLiveGameSections } from '../src/lib/poker-near-me/venueLiveGameSections.mjs';
import { formatLastChecked, lastCheckedCopy, newestTimestamp } from '../src/lib/poker-near-me/venueLastChecked.mjs';
import { venueScheduleFreshnessCopy } from '../src/lib/poker-near-me/venueScheduleFreshness.mjs';

const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
const page = read('pages/hub/venues/[id].js');
const reportsApi = read('pages/api/poker/venue-reports.js');
const notesApi = read('pages/api/poker/venue-notes.js');
const migration = read('supabase/migrations/20261201152044_pnm_venue_reports_and_player_notes.sql');

test('report fields in code and in the table constraint are the same set', () => {
  const m = read('supabase/migrations/' + readdirSync(new URL('../supabase/migrations/', import.meta.url)).find((file) => file.endsWith('_a_saved_room_says_when_it_changes.sql')))
    .match(/check \(field = any \(array\[([^\]]*)\]\)\)/);
  assert.ok(m, 'field constraint present');
  const sqlFields = m[1].split(',').map((v) => v.trim().replace(/'/g, ''));
  assert.ok(sqlFields.length > 0);
  assert.deepEqual(VENUE_REPORT_FIELDS.map((f) => f.id), sqlFields);
});

test('a report ticket names the venue, links it, says the field and keeps the player text', () => {
  const ticket = buildVenueReportTicket({
    venue: { id: 1828, name: 'Lodge Card Club', city: 'Round Rock', state: 'TX' },
    field: 'time', details: 'The 7 PM now starts at 6', tournament: 'Monday 7:00 PM $60',
  });
  assert.equal(ticket.subject, 'Poker Near Me: Wrong Time At Lodge Card Club');
  for (const part of ['Venue: Lodge Card Club (Round Rock, TX)', 'Venue Link: https://smarter.poker/hub/venues/1828',
    'What Is Wrong: Wrong Time', 'Tournament: Monday 7:00 PM $60', 'Player Says:\nThe 7 PM now starts at 6']) {
    assert.ok(ticket.description.includes(part), part);
  }
  // fn_route_bug_report_to_owner lifts the page from this exact footer and
  // keeps everything before it as the reporter's words.
  assert.match(ticket.description, /\n\n---\nPage: https:\/\/smarter\.poker\/hub\/venues\/1828\nUser Agent: /);
  assert.equal(ticket.description.split('\n\n---\nPage: ').length, 2);
});

test('report validation refuses unknown fields, empty text and bad venue ids', () => {
  assert.equal(validateVenueReport({ venue_id: '12', field: 'time', details: 'Moved to 6' }).ok, true);
  assert.equal(validateVenueReport({ venue_id: '12', field: 'price', details: 'Moved to 6' }).ok, false);
  assert.equal(validateVenueReport({ venue_id: '12', field: 'time', details: '  ' }).ok, false);
  assert.equal(validateVenueReport({ venue_id: '12abc', field: 'time', details: 'Moved' }).ok, false);
  assert.equal(validateVenueReport({ venue_id: '12', field: 'time', details: 'x'.repeat(1001) }).ok, false);
});

test('reports reach the owner only through the existing Report A Bug route', () => {
  // The migration writes a [BUG] live_help_tickets row: the table whose
  // zz_bug_report_reaches_owner trigger routes into the owner Messenger.
  assert.match(migration, /insert into public\.live_help_tickets \(user_id, subject, description, priority, status\)\s*values \(p_reporter_user_id, '\[BUG\] '/);
  assert.match(reportsApi, /\.rpc\('pnm_submit_venue_report'/);
  assert.doesNotMatch(reportsApi, /resend|social_messages|push_outbox|fn_send_message/i, 'no parallel delivery path');
  // Anonymous allowed but limited, across instances, by address and account.
  assert.match(reportsApi, /applyRateLimit\(req, res,/);
  assert.match(reportsApi, /pnm-venue-report:ip:/);
  assert.match(reportsApi, /pnm-venue-report:user:/);
});

test('both tables are closed to every client role and open only to the service identity', () => {
  for (const table of ['pnm_venue_reports', 'pnm_venue_player_notes']) {
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security;`));
    assert.match(migration, new RegExp(`revoke all on public\\.${table} from public, anon, authenticated, service_role;`));
    assert.match(migration, new RegExp(`grant select, insert, update on public\\.${table} to service_role;`));
    assert.doesNotMatch(migration, new RegExp(`grant [^;]* on public\\.${table} to [^;]*(anon|authenticated)`));
  }
  assert.match(migration, /revoke all on function public\.pnm_submit_venue_report\([^)]*\) from public, anon, authenticated;/);
});

test('notes never carry a user id and name only the viewer and accepted friends', () => {
  const rows = [
    { id: 'a', user_id: 'stranger', body: '1/3 running 4 tables', created_at: '2026-11-30T20:00:00Z' },
    { id: 'b', user_id: 'friend', body: '2/5 waitlist long', created_at: '2026-12-01T01:00:00Z' },
    { id: 'c', user_id: 'me', body: 'Quiet Tuesday', created_at: '2026-11-29T01:00:00Z' },
  ];
  const notes = publicVenueNotes(rows, {
    visibleIds: new Set(['me', 'friend']), viewerId: 'me',
    profiles: { friend: { display_name: 'Ace' }, stranger: { display_name: 'Should Not Show' } },
  });
  assert.equal(notes.length, 3);
  assert.deepEqual(notes.map((n) => n.id), ['b', 'a', 'c'], 'newest first');
  assert.deepEqual(notes.map((n) => n.author), ['Ace', ANONYMOUS_NOTE_AUTHOR, 'You']);
  for (const note of notes) assert.equal(JSON.stringify(note).includes('user_id'), false);
  assert.equal(JSON.stringify(notes).includes('stranger'), false);
  // The route returns only the shaped list.
  assert.match(notesApi, /notes: publicVenueNotes\(/);
  assert.match(notesApi, /Cache-Control', 'private, no-store'/);
  assert.match(notesApi, /checkProfanity\(/);
  assert.match(notesApi, /can_review === false/);
});

test('notes refuse links, emails and phone numbers', () => {
  assert.equal(validateVenueNote('1/3 running 4 tables Friday').ok, true);
  for (const bad of ['see www.example.com', 'join https://x.co', 'text me 512 555 0199', 'mail a@b.com', 'x']) {
    assert.equal(validateVenueNote(bad).ok, false, bad);
  }
});

test('bulk default hours are never printed; stored hours are', () => {
  assert.ok(BULK_DEFAULT_HOURS.length > 0);
  for (const d of BULK_DEFAULT_HOURS) {
    assert.equal(reliableVenueHours({ hours_weekday: d.weekday, hours_weekend: d.weekend }), null);
  }
  assert.equal(reliableVenueHours({ hours_weekday: '12pm - 12:30pm' }), null, 'an impossible span');
  assert.deepEqual(reliableVenueHours({ hours_weekday: '5pm - 2am', hours_weekend: '2pm - 4am' }).rows,
    [{ label: 'Weekdays', value: '5pm - 2am' }, { label: 'Weekends', value: '2pm - 4am' }]);
  assert.match(page, /var venueHours = reliableVenueHours\(venue\);/);
  assert.doesNotMatch(page, /\{venue\.hours \|\| 'Not Listed'\}/);
});

test('catalog rows are Games Spread and never a table count; observed counts are Running Now', () => {
  const now = Date.now();
  const at = (min) => new Date(now - min * 60000).toISOString();
  const live = venueLiveGameSections({
    last_catalog_updated: at(600),
    games: [
      { game: '1/3 NLH', observation_kind: 'observed', live_count_known: true, tables_running: 4, players_waiting: 6, scraped_at: at(5) },
      { game: '2/5 NLH', observation_kind: 'observed', live_count_known: false, is_stale: true, tables_running: 0, scraped_at: at(900) },
      { game: '1/3 nlh', observation_kind: 'catalog', live_count_known: false, tables_running: null, scraped_at: at(600) },
      { game: '1/2 PLO', observation_kind: 'catalog', live_count_known: false, tables_running: null, buyin: '$100-$500', scraped_at: at(600) },
      { game: '4/8 Limit', observation_kind: 'estimated', is_simulated: true, live_count_known: true, tables_running: 2, scraped_at: at(10) },
    ],
  });
  assert.deepEqual(live.running.map((g) => g.game), ['1/3 NLH']);
  assert.equal(live.tablesRunning, 4);
  assert.deepEqual(live.estimated.map((g) => g.game), ['4/8 Limit']);
  assert.deepEqual(live.spread.map((g) => g.game), ['1/2 PLO'], 'a running game is not repeated, a stale one is not a count');
  for (const g of live.spread) assert.equal('tables' in g, false);
  assert.equal(live.observedCheckedAt, new Date(Date.parse(at(5))).toISOString());
  assert.equal(live.spreadCheckedAt, at(600));
  for (const copy of ['<h2 className="bravo-live-title">Running Now</h2>', '<h2 className="bravo-live-title">Games Spread</h2>']) {
    assert.ok(page.includes(copy), copy);
  }
  assert.doesNotMatch(page, /'Cash Games Offered'|'Live Tables Reported'/);
  assert.match(page, /var live = venueLiveGameSections\(bravoLiveTables\);/);
});

test('every schedule, live and series block prints one Last Checked stamp from a real timestamp', () => {
  assert.equal(lastCheckedCopy('2026-12-01T15:20:00Z', { timeZone: 'America/Chicago' }), 'Last Checked Dec 1, 2026, 9:20 AM CST');
  assert.equal(formatLastChecked(new Date(Date.now() + 3600000).toISOString()), null, 'never a future time');
  assert.equal(formatLastChecked(null), null);
  assert.equal(newestTimestamp([null, '2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z']), '2026-02-01T00:00:00.000Z');
  assert.match(venueScheduleFreshnessCopy({ status: 'current', verified_at: '2026-11-30T12:00:00Z' }, { timeZone: 'America/Chicago' }).badge, /^Last Checked Nov 30, 2026, 6:00 AM CST$/);
  const stamps = page.match(/data-last-checked="true"/g) || [];
  assert.ok(stamps.length >= 4, 'live, upcoming tournaments, cash schedule and series');
  assert.match(page, /setTournamentScheduleCheckedAt\(json\.lastUpdated \|\| null\)/);
  assert.match(page, /venueScheduleFreshnessCopy\(venue\.schedule_freshness, \{ timeZone: venueZone \}\)/);
});

test('Report A Problem is on every venue page and on tournament rows, and loads on demand', () => {
  assert.match(page, /data-venue-report-open="true"/);
  assert.ok((page.match(/className="venue-row-report" onClick=\{function \(\) \{ openVenueReport\('time'/g) || []).length >= 2);
  assert.match(page, /import\('\.\.\/\.\.\/\.\.\/src\/components\/poker-near-me\/VenueReportProblem'\),\s*\{ ssr: false \}/);
  assert.match(page, /import\('\.\.\/\.\.\/\.\.\/src\/components\/poker-near-me\/VenuePlayerNotes'\),\s*\{ ssr: false \}/);
  assert.match(page, /\{reportTarget && \(\s*<VenueReportProblem/);
  assert.match(page, /<VenuePlayerNotes\s+venueId=\{id\}/);
});
