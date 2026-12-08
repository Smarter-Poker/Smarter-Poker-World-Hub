/**
 * Second daily Trivia start (1:00 PM America/Chicago), owner direction 2026-12-02.
 *
 * Laws:
 *  1. The 8:00 PM America/Chicago Nightly is unchanged: its row-contract rule,
 *     its key, its health watch, its invites and its reminder text.
 *  2. The 1 PM event is one instant for every time zone, exists only while the
 *     server flag `second_daily_start` is on, and the flag installs OFF.
 *  3. Every label reads the event's own start time and always says CT.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

import {
    chicagoDateKey,
    eventClockLabel,
    eventDayWord,
    eventEyebrow,
    eventReminderClockLabel,
    eventShortClockLabel,
    eventSlotName,
    eventSwitchLabel,
    hasSecondDailyEvent,
    isNightlySlot,
    switchableEvents,
} from '../src/components/trivia/tournaments/eventSlots.mjs';
import { buildLiveDeckModel, chooseTournamentInstance, nightlyInviteFromSchedule } from '../src/components/trivia/tournaments/tournamentModel.mjs';
import { getTournamentHeadline } from '../src/lib/trivia/competitiveLobbyModel.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const MIGRATION = readdirSync(new URL('../supabase/migrations/', import.meta.url))
    .find(name => name.endsWith('_trivia_second_daily_start_flagged.sql'));
const SQL = read(`supabase/migrations/${MIGRATION}`);

const nightly = (over = {}) => ({
    tournamentId: 'n1', scheduleKind: 'public_nightly', localDate: '2026-12-03', localStartTime: '20:00',
    startsAt: '2026-12-04T02:00:00.000Z', registrationOpensAt: '2026-12-03T02:00:00.000Z',
    registrationClosesAt: '2026-12-04T02:00:00.000Z', state: 'registration', entryFee: 100, bracketCapacity: 256,
    humansEntered: 3, horsesEntered: 90, humanSeatsRemaining: 100, prizePoolBasis: 'projected', projectedPrizePool: 23040,
    viewer: { entered: false }, ...over,
});
const matinee = (over = {}) => nightly({
    tournamentId: 'm1', localStartTime: '13:00', startsAt: '2026-12-03T19:00:00.000Z',
    registrationOpensAt: '2026-12-02T19:00:00.000Z', registrationClosesAt: '2026-12-03T19:00:00.000Z', ...over,
});

test('the installed migration leaves the 8 PM America/Chicago nightly rule in place', () => {
    assert.ok(MIGRATION, 'the migration file exists');
    // 20:00 stays the standing slot; 13:00 is accepted only while the flag is on.
    assert.match(SQL, /OR NOT \(NEW\.scheduled_local_time = time '20:00'\s+OR \(NEW\.scheduled_local_time = time '13:00'\s+AND public\.trivia_event_flag_enabled\('second_daily_start'\)\)\)/);
    assert.match(SQL, /CASE WHEN NEW\.scheduled_local_time = time '13:00' THEN 'matinee:' ELSE 'nightly:' END/);
    // The contract's zone and exact-instant clauses are not touched by any patch.
    assert.doesNotMatch(SQL, /schedule_timezone <> /);
    assert.doesNotMatch(SQL, /trivia_tournament_local_start_utc\(\s*NEW\./);
    assert.match(SQL, /post-apply assertion failed: a public instance exists outside 20:00/);
    assert.match(SQL, /'public nightly instance must start at 20:00 America\/Chicago on its local date'/);
    // Both slots are computed as one instant in America/Chicago, never per viewer.
    assert.match(SQL, /c_tz constant text := 'America\/Chicago';\s+c_time constant time := time '20:00';\s+c_second_time constant time := time '13:00';/);
    assert.equal((SQL.match(/trivia_tournament_local_start_utc\(v_date, c_tz, c_(?:second_)?time\)/g) || []).length, 2);
});

test('the flag installs OFF and only the service side can change it', () => {
    assert.match(SQL, /VALUES \('second_daily_start', false, /);
    assert.match(SQL, /post-apply assertion failed: the second daily start must install OFF/);
    assert.match(SQL, /ALTER TABLE public\.trivia_event_flags ENABLE ROW LEVEL SECURITY;/);
    assert.match(SQL, /REVOKE ALL ON FUNCTION public\.trivia_event_flag_set\(text, boolean, text\) FROM PUBLIC, anon, authenticated;/);
    assert.match(SQL, /IF v_second THEN/);
    assert.match(SQL, /v_second := public\.trivia_event_flag_enabled\('second_daily_start'\);/);
});

test('the nightly watch, invites and reminder keep following the 8 PM event', () => {
    // Coverage, the missed-instance alarm and the invite lookup are pinned to 20:00
    // so a 1 PM row can never stand in for a missing nightly.
    assert.equal((SQL.match(/scheduled_local_time = time '20:00'/g) || []).length >= 5, true);
    assert.match(SQL, /AND t\.scheduled_local_time = c_time\s+AND t\.start_time > v_now/);
    // The reminder text for a 20:00 event is byte-for-byte what it was.
    assert.match(SQL, /pg_catalog\.to_char\(time '20:00', 'FMHH12:MI AM'\) <> '8:00 PM'/);
    // Every function patch is exact-once and fails closed.
    assert.match(SQL, /IF v_hits <> 1 THEN\s+RAISE EXCEPTION 'patch of % expected its target once/);
    assert.doesNotMatch(SQL.replace(/--.*$/gm, ''), /DROP /, 'the installable file carries no destructive statement');
});

test('labels read the event start time and always say CT', () => {
    assert.equal(eventClockLabel(nightly()), '8:00 PM CT');
    assert.equal(eventShortClockLabel(nightly()), '8 PM CT');
    assert.equal(eventReminderClockLabel(nightly()), '7:57 PM CT');
    assert.equal(eventEyebrow(nightly()), '8 PM CT Nightly');
    assert.equal(isNightlySlot(nightly()), true);
    assert.equal(eventDayWord(nightly()), 'Tonight');

    assert.equal(eventClockLabel(matinee()), '1:00 PM CT');
    assert.equal(eventReminderClockLabel(matinee()), '12:57 PM CT');
    assert.equal(eventEyebrow(matinee()), '1 PM CT Matinee');
    assert.equal(eventSlotName(matinee()), 'Matinee');
    assert.equal(eventDayWord(matinee()), 'Today');
    // A missing or malformed time falls back to the standing nightly, never to a device clock.
    for (const bad of [undefined, '', 'x', '25:00']) assert.equal(eventClockLabel({ localStartTime: bad }), '8:00 PM CT');
    assert.equal(eventReminderClockLabel({ localStartTime: '00:01' }), '11:58 PM CT');
    assert.equal(chicagoDateKey(Date.parse('2026-12-04T03:30:00.000Z')), '2026-12-03');
});

test('with one event a day nothing changes; with two the next one leads and the player can switch', () => {
    const single = [nightly(), nightly({ tournamentId: 'n2', localDate: '2026-12-04', startsAt: '2026-12-05T02:00:00.000Z', state: 'scheduled' })];
    assert.equal(hasSecondDailyEvent(single), false, 'the switcher stays hidden for the standing schedule');
    assert.equal(chooseTournamentInstance(single).tournamentId, 'n1');

    const both = [matinee(), nightly()];
    assert.equal(hasSecondDailyEvent(both), true);
    assert.deepEqual(switchableEvents([nightly(), matinee()]).map(e => e.tournamentId), ['m1', 'n1'], 'soonest first');
    assert.equal(chooseTournamentInstance(both).tournamentId, 'm1', 'the next upcoming event leads');
    assert.equal(chooseTournamentInstance(both, 'n1').tournamentId, 'n1', 'the player can pick the other');
    assert.equal(chooseTournamentInstance([matinee({ state: 'settled' }), nightly()]).tournamentId, 'n1');
    assert.equal(chooseTournamentInstance([matinee({ state: 'live' }), nightly()]).tournamentId, 'm1');
    assert.equal(chooseTournamentInstance([matinee(), nightly({ viewer: { entered: true } })]).tournamentId, 'n1', 'an entered event wins');
    assert.equal(eventSwitchLabel(matinee(), '2026-12-03'), 'Today 1 PM CT');
    assert.equal(eventSwitchLabel(nightly(), '2026-12-03'), 'Tonight 8 PM CT');
    assert.equal(eventSwitchLabel(nightly({ localDate: '2026-12-04' }), '2026-12-03'), 'Dec 4 8 PM CT');
});

test('the deck, lobby headline and calendar feed follow the selected event', () => {
    const now = Date.parse('2026-12-03T18:00:00.000Z');
    assert.equal(buildLiveDeckModel({ tournament: matinee(), nowMs: now, signedIn: true }).whenLabel, '1:00 PM CT');
    assert.equal(buildLiveDeckModel({ tournament: nightly(), nowMs: now, signedIn: true }).whenLabel, '8:00 PM CT');
    assert.equal(
        buildLiveDeckModel({ tournament: matinee({ viewer: { entered: true } }), myRun: { entered: true, entrant: {}, history: [] }, nowMs: now, signedIn: true }).note,
        'Stay On This Page. Round 1 Opens Automatically At 1:00 PM CT.',
    );
    assert.equal(getTournamentHeadline(matinee(), now), 'Today At 1 PM CT');
    assert.equal(getTournamentHeadline(nightly(), now), 'Tonight At 8 PM CT');
    assert.equal(getTournamentHeadline(nightly({ localDate: '2026-12-04', startsAt: '2026-12-05T02:00:00.000Z' }), now), 'Next Nightly At 8 PM CT');

    // The Daily page's "Tonight's Nightly" card keeps pointing at the 8 PM CT event.
    assert.equal(nightlyInviteFromSchedule({ instances: [matinee(), nightly()] }, now).tournamentId, 'n1');
    assert.equal(nightlyInviteFromSchedule({ instances: [nightly()] }, now).tournamentId, 'n1');

    const feed = read('pages/api/trivia/nightly-calendar.ics.js');
    assert.match(feed, /nightly: \{ clock: '8 PM CT', long: '8:00 PM CT', start: '200000', uid: 'nightly-trivia-8pm-ct'/);
    assert.match(feed, /matinee: \{ clock: '1 PM CT', long: '1:00 PM CT', start: '130000'/);
    assert.match(feed, /DTSTART;TZID=America\/Chicago:20261202T\$\{feed\.start\}/, 'both feeds are pinned to America/Chicago');
    assert.match(feed, /slot: req\.query\?\.slot === 'matinee' \? 'matinee' : 'nightly'/);

    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /<TournamentEventSwitcher/);
    assert.ok(page.indexOf('<TournamentEventSwitcher') < page.indexOf('<TournamentCommandDeck'));
    const switcher = read('src/components/trivia/tournaments/TournamentEventSwitcher.jsx');
    assert.match(switcher, /if \(!hasSecondDailyEvent\(instances\)\) return null;/);
});

// Went live 2026-12-06: the per-slot unique index, a missed-Matinee health
// alert and the Matinee in the daily ops email.
test('the 1 PM Matinee is installed per slot, watched by health and reported by the digest', () => {
    const mig = (name) => readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
    const index = mig('20261207043132_trivia_second_daily_slot_index.sql');
    assert.match(index, /CREATE UNIQUE INDEX trivia_tournaments_v2_public_nightly_date_uidx\s+ON public\.trivia_tournaments \(schedule_timezone, scheduled_local_date, scheduled_local_time\)/);
    assert.match(index, /'code', 'missed_matinee_instance'/);
    assert.match(index, /pre-flight failed: two public instances already share a slot/);
    const digest = mig('20261207043501_trivia_daily_digest_reports_the_matinee.sql');
    assert.match(digest, /AND n\.scheduled_local_time = time '20:00'/);
    assert.match(digest, /'matinee', \(SELECT jsonb_build_object\(/);
    const render = readFileSync(new URL('../src/lib/dailyDigest/render.mjs', import.meta.url), 'utf8');
    assert.match(render, /rows\.push\(\['Matinee \(1 PM\)'/);
});
