/**
 * Measured on an iPhone-sized screen on 2027-01-01: a tournament card had up to 14 buttons, a
 * room page 40 and five tools came with the Alerts page. What a player came to do is in front;
 * everything else is one tap away, and nothing was removed.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const between = (text, from, to) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));

test('a tournament card has two things to do in front of More', () => {
  const card = between(read('pages/hub/daily-tournaments.js'), 'const TournamentCard = memo(', '\n});');
  const actions = card.slice(card.indexOf('<div className="card-actions">'));
  const front = actions.slice(0, actions.indexOf('<details className="card-more">'));
  assert.deepEqual([...front.matchAll(/<([A-Z]\w+|button|a)\b/g)].map((m) => m[1]), ['TournamentReminderButton', 'GoingButton']);
  const more = between(actions, '<details className="card-more">', '</details>');
  for (const kept of ['daily-compare-room-link', 'daily-warmup-link', 'daily-report-outdated-btn', 'daily-log-tournament-link', 'daily-plan-toggle-btn', 'ShareTournamentButton', 'daily-commander-prereg-link', 'Structure PDF', 'daily-est-duration-pill']) assert.ok(more.includes(kept), kept);
});

test('a room page keeps its tools behind one door, and its schedule before its questions', () => {
  const page = read('pages/hub/venues/[id].js');
  const more = between(page, 'data-testid="venue-more"', '</details>');
  for (const kept of ['part="tools"', '<VenueTrustBreakdown', '<VenueProvenanceDrawer', '<VenueWarmupAndSessionCard', '<VenueFloorRulesSheet', '<FloorTruthMicroReport', '<CasinoFloorModeToggle', 'venue-compare-room-link', '<CalendarSubscribeMenu', 'Waze', 'Start Cash Session']) assert.ok(more.includes(kept), kept);
  const order = ['{/* UPCOMING TOURNAMENT SCHEDULE', 'Conversational People Also Ask', '{/* NEARBY VENUES SECTION'].map((part) => page.indexOf(part));
  assert.ok(order.every((at) => at > 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('what a page is stays in its HTML, closed until it is asked for', () => {
  const tab = read('pages/hub/poker-near-me/[pnmTab].js');
  assert.match(tab, /<details className="pnm-about">\s*<summary>About This Page<\/summary>\s*<HubPageSummary page=\{`pnm-\$\{canonicalSlug\}`\} \/>/);
  assert.match(tab, /<summary>Featured Poker Rooms<\/summary>\s*<section className="pnm-ssr-directory"/);
});

test('a phone starts Daily Tournaments with five filters and a way to the rest', () => {
  const page = read('pages/hub/daily-tournaments.js');
  assert.match(page, /data-all=\{allFilters\}/);
  assert.match(page, /'Fewer Filters' : 'All Filters'/);
  const css = read('src/styles/worlds/poker-near-me-smarterdesign.css');
  const hidden = between(css, '.filters-dropdown-group[data-all="false"]', '{display:none');
  for (const kept of ['dt-buyin-filter', 'dt-game-filter', 'dt-distance-filter', 'playing-tonight', 'pnm-clear-btn']) assert.ok(!hidden.includes(kept), kept);
  for (const id of hidden.match(/#dt-[a-z-]+/g)) assert.ok(page.includes(`id="${id.slice(1)}"`), id);
  for (const id of hidden.match(/data-testid="([^"]+)"/g)) assert.ok(page.includes(id), id);
});

test('a room says tournaments only while its schedule lists some', () => {
  const folder = new URL('../supabase/migrations/', import.meta.url);
  const sql = fs.readFileSync(new URL(fs.readdirSync(folder).find((f) => f.endsWith('_a_room_says_tournaments_only_while_some_are_listed.sql')), folder), 'utf8');
  assert.match(sql, /set has_tournaments = room\.lists/);
  assert.match(sql, /commander_enabled is not true and v\.is_claimed is not true/);
  // The collectors must go on reading a room whose word was taken away, or it could never come back.
  assert.match(read('scripts/tournament-schedule-daemon.py'), /"&has_tournaments=not\.is\.true"/);
});

test('a room card shows one day, in starting order, not every Saturday as one', async () => {
  const { scheduleOn } = await import('../src/lib/poker-near-me/venueListing.mjs');
  const row = (event_date, start_time, tournament_name) => ({ event_date, start_time, tournament_name, buy_in: 85, day_of_week: 'Saturday' });
  const rows = [row('2027-01-09', '12:00PM', 'Uber'), row('2027-01-02', '6:00PM', 'Night'), row('2027-01-02', '12:00PM', 'Uber'), row('2027-01-16', '12:00PM', 'Uber'), row('2027-01-02', '12:00PM', 'Uber'), row('2027-01-02', '9:00AM', 'Early')];
  assert.deepEqual(scheduleOn(rows, '2027-01-02').map((r) => r.tournament_name), ['Early', 'Uber', 'Night']);
  const api = read('pages/api/poker/venues.js');
  assert.equal(api.match(/scheduleOn\(/g).length, 4, 'charity rooms and regular rooms, today and next');
  assert.doesNotMatch(api, /day_of_week \|\| ''\)\.toLowerCase\(\) === (?:todayStr|nextDayStr)/);
});
