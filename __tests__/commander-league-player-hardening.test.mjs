/**
 * Player Poker Leagues pages: 2026-12-13 hardening.
 * docs/changelog/2026-12-13-hub-leagues-player-hardening.md lists each defect.
 *
 * Pure helper tests pin how each Commander response field is read; source law
 * tests pin that the pages stopped reading fields the server never sends, never
 * call the staff-only /standings route, and refresh an expired session.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  mapMyLeagueRows,
  formatMyLeagueRank,
  classifyLeagueStatus,
  LeagueLoadError,
  leagueErrorKind,
  normalizeLeagueEvents,
  formatLeagueEventTime,
  isHistoryEntryPlayed,
  normalizeMySeason,
  showMakeFinalChance,
  formatSimulationsLine,
  formatFinalizationBanner,
  safeHttpsUrl,
  normalizeSponsor,
  normalizePayoutLadder,
  normalizeHallOfFame,
  formatHallOfFameSubtitle,
  normalizeLeagueRankings,
  joinErrorMessage,
  disputeErrorMessage,
} from '../src/lib/commanderLeagueDisplay.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const LIST = 'pages/hub/commander/leagues/index.js';
const DETAIL = 'pages/hub/commander/leagues/[id].js';
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

// 1 + 2. My Leagues
test('My Leagues reads rank, qualified and clinched from the row and hides dead leagues', () => {
  const rows = mapMyLeagueRows([
    { league_id: 'a', rank: 3, points: 120, events_played: 4, total_players: 22, qualified: true, clinched: false, commander_leagues: { id: 'a', name: 'Tuesday League', status: 'active' } },
    { league_id: 'b', rank: null, points: 0, events_played: 0, commander_leagues: { id: 'b', name: 'New League', status: 'upcoming' } },
    { league_id: 'c', rank: 1, commander_leagues: { id: 'c', name: 'Old', status: 'archived' } },
    { league_id: 'd', rank: 1, commander_leagues: { id: 'd', name: 'Gone', status: 'cancelled' } },
    { league_id: 'e', rank: 1, commander_leagues: { id: 'e', name: 'Draft', status: 'draft' } },
    { league_id: 'f', rank: 2, commander_leagues: { id: 'f', name: 'Practice', status: 'active', is_practice: true } },
    { league_id: 'g', rank: 5, clinched: true, commander_leagues: { id: 'g', name: 'Done', status: 'completed' } },
    null,
  ]);
  assert.deepEqual(rows.map((r) => r.id), ['a', 'b', 'g']);
  assert.equal(rows[0].rank, 3);
  assert.equal(rows[0].qualified, true);
  assert.equal(rows[2].clinched, true);
  assert.equal(formatMyLeagueRank(rows[0].rank, rows[0].total_players), 'Rank #3 Of 22');
  assert.equal(formatMyLeagueRank(rows[1].rank), 'Not Yet Ranked');
  assert.equal(formatMyLeagueRank(0), 'Not Yet Ranked');
  assert.equal(formatMyLeagueRank(7), 'Rank #7');
});

test('the list page reads the mapped row, never my_rank, and never prints Rank #--', () => {
  const src = strip(read(LIST));
  assert.match(src, /mapMyLeagueRows\(/);
  assert.match(src, /formatMyLeagueRank\(league\.rank/);
  assert.doesNotMatch(src, /my_rank/);
  assert.doesNotMatch(src, /'--'/);
});

// 3. List cards
test('league cards read events_count and champion_name, not organizer, venue or accrued pool', () => {
  const src = strip(read(LIST));
  const cardMatch = src.match(/function LeagueCard\([\s\S]*?\nfunction MyLeagueCard\(/);
  assert.ok(cardMatch, 'LeagueCard component must exist');
  const cardSrc = cardMatch[0];
  assert.match(cardSrc, /league\.events_count/);
  assert.match(cardSrc, /league\.champion_name/);
  assert.doesNotMatch(cardSrc, /organizer_name|venue_name|accrued_prize_pool|League Organizer/);
  assert.doesNotMatch(src, /organizer_name|accrued_prize_pool|League Organizer/);
});

// 4. Session refresh and no staff route
test('league pages refresh an expired session and never call the staff-only standings route', () => {
  for (const file of [LIST, DETAIL]) {
    const src = strip(read(file));
    assert.doesNotMatch(src, /\bgetAccessToken\b/, `${file} must not read the raw stored token`);
    assert.match(src, /await getFreshAccessToken\(\)/, `${file} refreshes through the SDK session`);
    assert.doesNotMatch(src, /leagues\/\$\{id\}\/standings/, `${file} must not call the staff /standings route`);
  }
});

// 4 + 6 + 10. Status classification
test('a 401 is Sign In, a 404 is Not Found, and 5xx or network is an error with Retry', () => {
  assert.equal(classifyLeagueStatus(200), 'ok');
  assert.equal(classifyLeagueStatus(401), 'sign_in');
  assert.equal(classifyLeagueStatus(404), 'not_found');
  assert.equal(classifyLeagueStatus(500), 'error');
  assert.equal(classifyLeagueStatus(503), 'error');
  assert.equal(classifyLeagueStatus(0), 'error');
  assert.equal(leagueErrorKind(new LeagueLoadError(404)), 'not_found');
  assert.equal(leagueErrorKind(new LeagueLoadError(502)), 'error');
  assert.equal(leagueErrorKind(new LeagueLoadError(0)), 'error');
  assert.equal(leagueErrorKind(new Error('boom')), 'error');
  assert.equal(leagueErrorKind(null), null);
});

test('detail page shows Sign In, Not Available and Retry states for standings and the league', () => {
  const src = strip(read(DETAIL));
  assert.match(src, /standingsState === 'sign_in'/);
  assert.match(src, /Sign In To See Standings/);
  assert.match(src, /standingsState === 'not_found'/);
  assert.match(src, /standingsState === 'error'/);
  assert.match(src, /leagueErrorKind\(leagueError\)/);
  assert.match(src, /<RetryButton onRetry=/);
  // The not-found / error screen renders inside the page shell.
  const at = src.indexOf('if (!league) {');
  assert.notEqual(at, -1);
  assert.match(src.slice(at, at + 400), /<CommanderPageShell>/);
});

test('list page shows a Retry error distinct from No Leagues Found', () => {
  const src = strip(read(LIST));
  assert.match(src, /leaguesError && !swrData/);
  assert.match(src, /Leagues Could Not Load/);
  assert.match(src, /No Leagues Found/);
  assert.match(src, /throw new LeagueLoadError/);
});

// 5. Join
test('join shows its errors and success and revalidates My Season', () => {
  assert.equal(joinErrorMessage('ALREADY_JOINED', 400), 'You Are Already In This League');
  assert.equal(joinErrorMessage('LEAGUE_CLOSED', 400), 'This League Is Closed To New Entries');
  assert.equal(joinErrorMessage('', 500), 'Could Not Join The League. Please Try Again');
  const src = strip(read(DETAIL));
  const join = src.slice(src.indexOf('async function handleJoinLeague'), src.indexOf('if (!mounted || loading)'));
  assert.match(join, /setJoinError\(joinErrorMessage/);
  assert.match(join, /setJoinSuccess\(/);
  assert.match(join, /refreshMySeason\(\)/);
  assert.doesNotMatch(join, /console\.warn\('Join failed/);
  assert.match(src, /\{joinError && \(/);
});

// 7. Events
test('events merge scored public-standings events with upcoming scheduled events', () => {
  const { upcoming, completed } = normalizeLeagueEvents({
    scored: [
      { tournament_id: 't1', status: 'completed', name: 'Week 1', date: '2026-11-03', players: 24, buyin: 60, multiplier: 1, winner_name: 'Dana K.', points_awarded: 812 },
      { tournament_id: 't2', status: 'completed', name: 'Week 2 Major', date: '2026-11-10', players: 30, buyin: 100, multiplier: 2, winner_name: null, points_awarded: 0 },
    ],
    scheduled: [
      { id: 't9', name: 'Week 4', scheduled_start: '2026-12-22T01:00:00Z', buyin: 60, status: 'scheduled', multiplier: 1 },
      { id: 't8', name: 'Week 3', scheduled_start: '2026-12-15T01:00:00Z', buyin: 60, status: 'registering', multiplier: 1 },
      { id: 't2', name: 'Duplicate', scheduled_start: '2026-11-10T01:00:00Z', buyin: 100, status: 'scheduled', multiplier: 2 },
    ],
  });
  assert.deepEqual(completed.map((e) => e.key), ['t2', 't1']);
  assert.deepEqual(upcoming.map((e) => e.key), ['t8', 't9']);
  assert.equal(completed[1].players, 24);
  assert.equal(completed[0].multiplier, 2);
  assert.equal(completed[1].winner_name, 'Dana K.');
  // A completed event is date-only: no clock, never 'TBD'.
  assert.equal(completed[0].has_time, false);
  assert.equal(formatLeagueEventTime(completed[0]), '');
  assert.notEqual(formatLeagueEventTime(upcoming[0]), '');
  assert.notEqual(formatLeagueEventTime(upcoming[0]), 'TBD');

  const src = strip(read(DETAIL));
  assert.match(src, /normalizeLeagueEvents\(\{ scored: sd\.events, scheduled: leagueData\.data\.events \}\)/);
  assert.doesNotMatch(src, /event\?\.(?:field_size|points_multiplier|buyin_amount)|formatEventTime/);
});

// 8. Rank history
test('a rank-history entry the player sat out reads Did Not Play with no points', () => {
  assert.equal(isHistoryEntryPlayed({ played: false, tournament_name: 'X' }), false);
  assert.equal(isHistoryEntryPlayed({ played: true }), true);
  assert.equal(isHistoryEntryPlayed({ tournament_id: null, tournament_name: null, points: 0 }), false);
  const season = normalizeMySeason({
    me: { rank: null, points: 0, events_played: 0 },
    history: [
      { event_date: '2026-11-03', tournament_id: 't1', tournament_name: 'Week 1', finish_position: 2, points: 90, rank_after: 3, played: true },
      { event_date: '2026-11-10', tournament_id: null, tournament_name: null, points: 0, rank_after: 5, played: false },
    ],
  });
  assert.equal(season.me.rank, null);
  assert.equal(season.history[1].played, false);
  assert.equal(season.history[1].tournament_name, 'Did Not Play');
  assert.equal(season.history[1].points, 0);
  const src = strip(read(DETAIL));
  assert.match(src, /h\.played \? h\.tournament_name : 'Did Not Play'/);
  assert.match(src, /\{h\.played && \(/);
});

// 9. points_from_cut
test('the cut-line gap reads points_from_cut', () => {
  const src = strip(read(DETAIL));
  assert.match(src, /myEntry\.points_from_cut/);
  assert.doesNotMatch(src, /points_to_cut_line/);
});

// 11. Projection tiles
test('no cut hides Chance To Make The Final; one simulation prints no simulations line', () => {
  const noCut = normalizeMySeason({ projection: { make_final_pct: null, win_season_pct: 12, simulations: 1 } }).projection;
  assert.equal(noCut.make_final_pct, null);
  assert.equal(showMakeFinalChance(noCut), false);
  assert.equal(formatSimulationsLine(noCut), '');
  const withCut = normalizeMySeason({ projection: { make_final_pct: 0, win_season_pct: 0, simulations: 5000 } }).projection;
  assert.equal(showMakeFinalChance(withCut), true);
  assert.equal(formatSimulationsLine(withCut), 'Based On 5,000 Simulated Finishes');
  const src = strip(read(DETAIL));
  assert.match(src, /showMakeFinalChance\(projection\) && \(/);
  assert.doesNotMatch(src, /projection\.simulations > 0/);
});

// 12. Hall of Fame
test('Hall Of Fame names each entry with its league and season', () => {
  const [a, b] = normalizeHallOfFame([
    { league_name: 'Tuesday League', season_label: 'Fall 2026', champion_name: 'Dana K.', points: 1430 },
    { champion_name: 'Sam' },
  ]);
  assert.equal(a.champion_name, 'Dana K.');
  assert.equal(formatHallOfFameSubtitle(a), 'Tuesday League - Fall 2026');
  assert.equal(formatHallOfFameSubtitle(b), 'Past Season');
  assert.match(strip(read(DETAIL)), /formatHallOfFameSubtitle\(champ\)/);
});

// 13a. Rankings
test('Smarter.Poker Rankings shows the top 25 from the public league-rankings route', () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ rank: i + 1, name: `P${i + 1}`, rating: 100 - i, leagues: 2, league_leads: 0, wins: 1, events: 9, best_finish: { rank: 1, field: 20, league: 'L' } }));
  const out = normalizeLeagueRankings({ leagues_counted: 4, players_ranked: 50, rankings: rows }, 25);
  assert.equal(out.rankings.length, 25);
  assert.equal(out.rankings[0].best_finish.field, 20);
  assert.equal(out.players_ranked, 50);
  assert.deepEqual(normalizeLeagueRankings(null).rankings, []);
  const src = strip(read(LIST));
  assert.match(src, /\/api\/commander\/public\/league-rankings\?limit=50/);
  assert.match(src, /useSWR\(mounted \? LEAGUE_RANKINGS_URL : null/);
  assert.match(src, /<LeagueRankingsSection/);
});

// 13b. Sponsor
test('a sponsor link is only rendered for an https URL', () => {
  assert.equal(safeHttpsUrl('https://example.com/a'), 'https://example.com/a');
  assert.equal(safeHttpsUrl('http://example.com'), null);
  assert.equal(safeHttpsUrl('javascript:alert(1)'), null);
  assert.equal(safeHttpsUrl(null), null);
  const s = normalizeSponsor({ name: 'Acme', tagline: 'Hi', url: 'http://acme.test', logo_url: 'https://acme.test/l.png' });
  assert.equal(s.url, null);
  assert.equal(s.logo_url, 'https://acme.test/l.png');
  assert.equal(normalizeSponsor({ name: '' }), null);
  const src = strip(read(DETAIL));
  assert.match(src, /Presented By/);
  assert.match(src, /sponsor\.url \? \(/);
});

// 13c. Payout ladder
test('projected season payouts come from payout_ladder', () => {
  const ladder = normalizePayoutLadder([{ place: 2, pct: 30, amount: 300, player_name: 'B' }, { place: 1, pct: 50, amount: 500, player_name: 'A' }, { pct: 5 }]);
  assert.deepEqual(ladder.map((r) => r.place), [1, 2]);
  assert.equal(ladder[0].amount, 500);
  assert.match(strip(read(DETAIL)), /Projected Season Payouts/);
});

// 13d. Finalization
test('finalized standings announce the review window or that it closed', () => {
  assert.equal(formatFinalizationBanner(null), '');
  assert.equal(formatFinalizationBanner({ finalized: false }), '');
  const now = Date.parse('2026-12-13T12:00:00Z');
  assert.match(formatFinalizationBanner({ finalized: true, review_until: '2026-12-20T12:00:00Z' }, now), /^Final Standings Published - Questions Accepted Until /);
  assert.equal(formatFinalizationBanner({ finalized: true, review_until: '2026-12-01T12:00:00Z' }, now), 'Final Standings Published - Review Window Closed');
  assert.equal(formatFinalizationBanner({ finalized: true, review_until: null }, now), 'Final Standings Published - Review Window Closed');
});

// 13e + 14. Dispute
test('Question My Points can name an event, explains NOT_IN_LEAGUE and its SWR key is mounted-gated', () => {
  assert.equal(disputeErrorMessage('NOT_IN_LEAGUE', 403, 'x'), 'Only Players In This League Can Question Points');
  assert.equal(disputeErrorMessage('', 500, ''), 'Could Not Send Your Question');
  assert.equal(disputeErrorMessage('', 409, 'You Already Have An Open Question'), 'You Already Have An Open Question');
  const src = strip(read(DETAIL));
  assert.match(src, /tournament_id: tournamentId/);
  assert.match(src, /disputeEvents=\{completedEvents\.filter\(ev => ev\.tournament_id\)\}/);
  assert.match(src, /useSWR\(mounted && id && hasMySeason \? `\/api\/commander\/leagues\/\$\{id\}\/dispute` : null/);
});

// 15. No realtime on raw league tables
test('league pages poll the API instead of subscribing to raw league tables', () => {
  for (const [file, interval] of [[LIST, 60000], [DETAIL, 30000]]) {
    const src = strip(read(file));
    assert.doesNotMatch(src, /postgres_changes/, `${file} must not subscribe to postgres_changes`);
    assert.doesNotMatch(src, /table:\s*'commander_league(?:s|_standings)'/, `${file} must not name a raw league table`);
    assert.doesNotMatch(src, /src\/lib\/supabase'/, `${file} no longer needs the Supabase client`);
    assert.match(src, new RegExp(`refreshInterval: ${interval}, revalidateOnFocus: true`), `${file} polls every ${interval} ms`);
  }
});
