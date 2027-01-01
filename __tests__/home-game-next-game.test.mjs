// Which game is "next", and what the calendar file says about it (2026-12-22).
//
// The next game was the first row dated on or after UTC minus twelve hours. So
// last night's game that nobody closed hid the real next one until the following
// morning, and tonight's game stayed "next" with open seats after it started. The
// calendar file stamped the host's wall clock as UTC (a 7:00 PM Chicago game was
// exported as 1:00 PM), invented a start 24 hours away for a group with no game,
// and exported cancelled games. One definition now: nextGame in
// playerSchedule.mjs, read through readNextHomeGames.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gamesAhead, gameStart, nextGame } from '../src/lib/home-games/playerSchedule.mjs';
import * as schedule from '../src/lib/home-games/playerSchedule.mjs';
import * as publicSchedule from '../src/lib/home-games/publicScheduleServer.mjs';
import { discoverHomeGames } from '../src/lib/home-games/discoverServer.mjs';
import { directoryRow, freshOpenMatches } from '../src/lib/home-games/savedSearchMatch.mjs';
import { loadSurface, render, React } from './social-poker-card-harness.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const HOUR = 3600000;
const CHICAGO = 'America/Chicago';
const at = (iso) => Date.parse(iso);
const game = (id, scheduled_date, over = {}) => ({ id, group_id: 'g1', status: 'scheduled', scheduled_date, start_time: '19:00:00', timezone: null, max_players: 9, ...over });

// Rows as PostgREST filters them. `asked` keeps every filter value sent.
function database(tables) {
  const asked = [];
  class Query {
    constructor(table) { this.table = table; this.filters = []; this.start = 0; this.end = null; this.one = false; }
    select() { return this; }
    eq(key, v) { asked.push([this.table, key, v]); this.filters.push((r) => r[key] === v); return this; }
    in(key, values) { this.filters.push((r) => values.includes(r[key])); return this; }
    gte(key, v) { if (key === 'scheduled_date') this.filters.push((r) => r[key] >= v); return this; }
    or(v) { asked.push([this.table, 'or', v]); return this; }
    ilike(key, v) { asked.push([this.table, key, v]); return this; }
    lte() { return this; } not() { return this; } is() { return this; } order() { return this; }
    range(start, end) { this.start = start; this.end = end; return this; }
    maybeSingle() { this.one = true; return this; }
    then(resolve, reject) {
      const rows = tables[this.table] || [];
      if (rows.error) return Promise.resolve({ data: null, error: rows.error }).then(resolve, reject);
      const found = rows.filter((r) => this.filters.every((f) => f(r))).slice(this.start, this.end === null ? undefined : this.end + 1);
      return Promise.resolve({ data: this.one ? found[0] || null : found, error: null }).then(resolve, reject);
    }
  }
  return { asked, from: (table) => new Query(table), rpc: async () => ({ data: {}, error: null }) };
}
const group = (over = {}) => ({ id: 'g1', name: 'Friday Game', is_active: true, is_private: false, timezone: CHICAGO, state: 'IL', city: 'Joliet',
  default_game_type: 'nlh', default_stakes: '1/2', created_at: new Date().toISOString(), last_activity_at: new Date().toISOString(), member_count: 4, inactivity_hidden_sent_at: null, ...over });
const pages = [{ id: 'p1', linked_entity_type: 'home_group', linked_entity_id: 'g1', page_type: 'home_game', slug: 'friday-game', name: 'Friday Game',
  is_public: true, location_city: 'Joliet', location_state: 'IL' }];
// A room-clock date and time some hours from now.
function room(hours, zone = CHICAGO) {
  const text = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short', timeStyle: 'medium' }).format(Date.now() + hours * HOUR);
  return { scheduled_date: text.slice(0, 10), start_time: text.slice(11, 19), timezone: zone };
}

test('a start is read on the room clock, summer and winter, and a missing time is 7:00 PM', () => {
  assert.equal(gameStart(game('a', '2027-01-08'), CHICAGO), at('2027-01-09T01:00:00Z'));
  assert.equal(gameStart(game('a', '2027-07-09'), CHICAGO), at('2027-07-10T00:00:00Z'));
  assert.equal(gameStart(game('a', '2027-01-08', { timezone: 'America/New_York' }), CHICAGO), at('2027-01-09T00:00:00Z'), "the game's own zone wins");
  assert.equal(gameStart(game('a', '2027-01-08', { start_time: null }), CHICAGO), at('2027-01-09T01:00:00Z'));
  assert.equal(gameStart(game('a', '2027-01-08'), null), null);
  assert.equal(gameStart(null, CHICAGO), null);
});

test('the next game is the earliest one still ahead in its own zone', () => {
  const last = game('last', '2027-01-07'); const tonight = game('tonight', '2027-01-08'); const next = game('next', '2027-01-15');
  const pick = (iso, list = [last, tonight, next]) => nextGame(list, CHICAGO, at(iso))?.id;
  assert.equal(pick('2027-01-08T06:30:00Z'), 'tonight', 'half past midnight: last night is over');
  assert.equal(pick('2027-01-09T00:59:00Z'), 'tonight', 'a minute before the start, already the 9th in UTC');
  assert.equal(pick('2027-01-09T01:00:00Z'), 'next', 'started');
  assert.equal(pick('2027-01-16T02:00:00Z'), undefined);
  assert.equal(pick('2027-01-01T00:00:00Z', [next, tonight]), 'tonight', 'whatever order the rows arrive in');
  // 8:00 PM in New York comes before 7:30 PM in Chicago.
  assert.equal(pick('2027-01-08T12:00:00Z', [game('chicago', '2027-01-08', { start_time: '19:30:00' }), game('newyork', '2027-01-08', { start_time: '20:00:00', timezone: 'America/New_York' })]), 'newyork');
  // A game whose zone cannot be read counts only once its date is ahead everywhere.
  assert.equal(nextGame([game('x', '2027-01-08')], null, at('2027-01-08T12:00:00Z')), null);
  assert.equal(nextGame([game('x', '2027-01-08')], null, at('2027-01-06T12:00:00Z')).id, 'x');
  assert.equal(nextGame([], CHICAGO), null);
});

test('discovery offers the real next game, never a finished or started one', async () => {
  const listed = async (games) => (await discoverHomeGames(database({ commander_home_groups: [group()], social_pages: pages, commander_home_games: games }), {})).body.groups[0];
  const next = game('next', null, { ...room(24 * 7), title: 'Next Friday' });
  const over = game('over', null, { ...room(-8), title: 'Never Closed' });
  const started = game('started', null, { ...room(-1), title: 'Started, Never Marked' });
  const row = await listed([over, started, next]);
  assert.equal(row.next_game_title, 'Next Friday');
  assert.equal(directoryRow(row).next_game_id, 'next');
  assert.equal(directoryRow({ ...row, next_game_format: 'cash' }).has_tournaments, false);
  assert.equal(directoryRow({ ...row, next_game_format: 'tournament' }).has_tournaments, true);
  assert.equal(directoryRow({ ...row, next_game_rsvp_closed: true }).next_game_rsvp_closed, true);
  assert.equal(row.next_game_seats_left, 9);
  assert.equal(freshOpenMatches([directoryRow(row)], []).length, 1);
  const none = await listed([over, started]);
  assert.deepEqual([none.next_game_date, none.next_game_seats_left], [null, null], 'no open seats are offered at a game already under way');
  assert.deepEqual(freshOpenMatches([directoryRow(none)], []), [], 'and no saved search alert announces it');
  // A game being played is Playing Now, not the next game.
  assert.equal((await listed([game('live', null, { ...room(1), status: 'in_progress' }), next])).next_game_title, 'Next Friday');
  await assert.rejects(discoverHomeGames(database({ commander_home_groups: [group()], social_pages: pages, commander_home_games: { error: new Error('down') } }), {}), /down/);
});

test('a search with a period reaches the database as that name', async () => {
  const sent = async (params) => { const db = database({}); await discoverHomeGames(db, params);
    return db.asked.filter(([, key, v]) => key === 'city' || (key === 'or' && v.startsWith('name.ilike'))).map(([, , v]) => v); };
  const [pattern] = await sent({ search: 'St. Louis' });
  assert.equal(pattern, 'name.ilike.%St_ Louis%,city.ilike.%St_ Louis%,state.ilike.%St_ Louis%');
  // `_` is LIKE's any-one-character, so it finds the name as it is stored.
  const like = new RegExp('^' + pattern.split(',')[1].slice('city.ilike.'.length).replaceAll('%', '.*').replaceAll('_', '.') + '$', 'i');
  assert.match('St. Louis', like); assert.match('East St. Louis', like); assert.doesNotMatch('Saint Louis', like);
  assert.deepEqual(await sent({ city: 'St. Paul' }), ['%St_ Paul%']);
  // No delimiter of the filter grammar survives, and typed wildcards stay literal.
  const [hostile] = await sent({ search: 'a,is_private.eq.true)(50%_x\\' });
  assert.equal(hostile.split(',')[0], 'name.ilike.%a_is\\_private_eq_true__50\\%\\_x\\\\%');
  assert.equal(hostile.split(',').length, 3);
});

function calendar(tables) {
  const db = database(tables);
  const { module } = loadSurface('pages/api/social/calendar-ics.js', { mocks: {
    'src/lib/supabaseServerClient.js': { createClient: () => db },
    'src/lib/server/serviceRoleKey.js': { requireServiceRoleKey: () => 'fixture', sendServiceKeyMissing: () => false },
    'src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { read: {} } },
    'src/lib/apiErrorHandler.js': { reportApiError: () => {} },
    'src/lib/home-games/locationUtils.js': locations,
    'src/lib/home-games/playerSchedule.mjs': schedule,
    'src/lib/home-games/publicScheduleServer.mjs': publicSchedule,
  } });
  return async (query) => {
    const res = { statusCode: 200, headersSent: false, setHeader() {}, status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }, send(text) { this.text = text; return this; } };
    await module.default({ method: 'GET', query, headers: {} }, res);
    return { code: res.statusCode, start: res.text?.match(/DTSTART:(\S+)/)?.[1], end: res.text?.match(/DTEND:(\S+)/)?.[1], text: res.text };
  };
}

test('the calendar file has the moment the game starts, not the wall clock stamped as UTC', async () => {
  const ask = calendar({ commander_home_groups: [group()], commander_home_games: [
    game('winter', '2027-01-08'), game('summer', '2027-07-09'), game('eastern', '2027-01-08', { timezone: 'America/New_York' }),
    game('cancelled', '2027-01-08', { status: 'cancelled' }), game('draft', '2027-01-08', { status: 'draft' })] });
  const event = (id) => ask({ type: 'home_game', id });
  assert.deepEqual([(await event('winter')).start, (await event('winter')).end], ['20270109T010000Z', '20270109T050000Z'], '7:00 PM in Chicago');
  assert.equal((await event('summer')).start, '20270710T000000Z', 'daylight time');
  assert.equal((await event('eastern')).start, '20270109T000000Z');
  assert.equal((await event('cancelled')).code, 404);
  assert.equal((await event('draft')).code, 404, 'a draft is not public');
});

test('a group exports its own next game, and nothing is invented when there is none', async () => {
  const next = room(48);
  const ask = (games, over) => calendar({ commander_home_groups: [group(over)], commander_home_games: games })({ type: 'home_game', id: 'g1', title: 'Ignored', date: '2020-01-01' });
  const good = await ask([game('over', null, room(-3)), game('next', null, { ...next, title: 'Next Friday' })]);
  assert.equal(good.code, 200);
  assert.equal(good.start, new Date(gameStart(next)).toISOString().replace(/[-:]|\.\d+/g, ''));
  assert.match(good.text, /SUMMARY:Next Friday/);
  assert.match(good.text, /UID:sp-homegame-next@/);
  assert.equal((await ask([])).code, 404);
  assert.equal((await ask([game('over', null, room(-3)), game('off', null, { ...next, status: 'cancelled' })])).code, 404);
  assert.equal((await ask([game('next', null, next)], { is_private: true })).code, 404);
  const quiet = { created_at: '2000-01-01', last_activity_at: '2001-01-01' };
  assert.equal((await ask([game('next', null, next)], quiet)).code, 200, 'quiet is not hidden');
  assert.equal((await ask([game('next', null, next)], { ...quiet, inactivity_hidden_sent_at: '2026-12-01' })).code, 404);
  assert.equal((await ask({ error: new Error('down') })).code, 500, 'a failed read is not "no game"');
});

test('saved calendar links check the current Commander listing and never promise automatic disclosure', async () => {
  const run = (social_pages) => calendar({ commander_home_groups: [group()], social_pages,
    commander_home_games: [game('evt', null, room(48))] });
  for (const id of ['g1', 'evt']) {
    const ask = (links) => run(links)({ type: 'home_game', id });
    for (const blocked of [{ is_public: false }, { is_public: null }, { home_listing: { paused: true } }]) {
      const result = await ask([{ ...pages[0], ...blocked }]);
      assert.equal(result.code, 404);
      assert.equal(result.text, undefined);
    }
    assert.equal((await ask({ error: new Error('unavailable') })).code, 500);
    const event = await ask(pages);
    assert.equal(event.code, 200);
    const unfolded = event.text.replace(/\r\n /g, '');
    assert.match(unfolded, /Contact the host directly for the address/i);
    assert.doesNotMatch(unfolded, /revealed after|RSVP approval/i);
    assert.ok(unfolded.includes('/hub/home-games/friday-game'));
  }
});

test('a listing sent by title keeps its printed time, and needs a date', async () => {
  const ask = calendar({ commander_tournaments: [{ id: 't1', name: 'Main', scheduled_start: '2027-01-08T19:00:00-06:00', status: 'scheduled' },
    { id: 't2', name: 'Off', scheduled_start: '2027-01-08T19:00:00-06:00', status: 'cancelled' }, { id: 't3', name: 'Undated', scheduled_start: null }] });
  // No zone is known here, so the time floats: no Z, shown exactly as printed.
  assert.deepEqual([(await ask({ title: 'Nightly', date: '2027-01-08', time: '19:00' })).start, (await ask({ title: 'Nightly', date: '2027-01-08', time: '7:15 PM' })).start], ['20270108T190000', '20270108T191500']);
  assert.equal((await ask({ title: 'Nightly', date: '2027-01-08', time: '12:05 AM' })).start, '20270108T000500');
  assert.equal((await ask({ title: 'Nightly' })).code, 400);
  assert.equal((await ask({ title: 'Nightly', date: 'soon' })).code, 400);
  assert.equal((await ask({ type: 'tournament', id: 't1' })).start, '20270109T010000Z');
  assert.equal((await ask({ type: 'tournament', id: 't2' })).code, 404);
  assert.equal((await ask({ type: 'tournament', id: 't3' })).code, 404);
});

const CITY = 'pages/hub/home-games/in/[state]/[city].js';
test('the city page offers the calendar button only when a group has a next game', async () => {
  const load = (games) => loadSurface(CITY, { expose: ['GameCard'], mocks: {
    '@supabase/supabase-js': { createClient: () => database({ commander_home_groups: [group()], social_pages: pages, commander_home_games: games }) },
    'src/lib/server/serviceRoleKey.js': { serviceRoleKeyOrNull: () => 'fixture' },
    'src/lib/home-games/locationUtils.js': locations,
    'src/lib/home-games/geoDirectoryServer.mjs': directory,
    'src/lib/home-games/publicScheduleServer.mjs': publicSchedule,
  } });
  const before = process.env.NEXT_PUBLIC_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://qualification.invalid';
  try {
    const card = async (games) => {
      const { module, exposed } = load(games);
      const res = { setHeader() {} };
      const { props } = await module.getServerSideProps({ params: { state: 'il', city: 'joliet' }, res, req: {}, query: {} });
      assert.equal(props.games.length, 1, 'the game is listed either way');
      assert.ok(!JSON.stringify(props).includes(CHICAGO), 'nothing new about the group reaches the page');
      return render(React.createElement(exposed.GameCard, { game: props.games[0] }));
    };
    assert.match(await card([game('next', null, room(48))]), /calendar-ics\?type=home_game&amp;id=g1"[^>]*>Add To Calendar \(\.ICS\)/);
    assert.doesNotMatch(await card([]), /Add To Calendar/);
    assert.doesNotMatch(await card([game('over', null, room(-3))]), /Add To Calendar/);
    assert.doesNotMatch(await card({ error: new Error('down') }), /Add To Calendar/, 'a failed schedule read hides the button, not the page');
  } finally { if (before === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = before; }
});

test('near me offers the calendar button only for a dated game', () => {
  const page = read('pages/hub/home-games/near-me.js');
  assert.match(page, /\{g\.next_game_date && <a\s*href=\{`\/api\/social\/calendar-ics\?type=home_game&id=\$\{encodeURIComponent\(String\(g\.id\)\)\}`\}/);
  assert.equal(page.match(/calendar-ics/g).length, 1);
});

test('both public game pages list only games still ahead in the room\'s zone', () => {
  const now = Date.parse('2027-01-09T04:00:00Z'); // 10 PM Friday in Chicago
  const at = (id, scheduled_date, start_time) => ({ id, scheduled_date, start_time });
  assert.deepEqual(gamesAhead([at('last night', '2027-01-07', '19:00'), at('started', '2027-01-08', '19:00'), at('late', '2027-01-08', '23:00'), at('tomorrow', '2027-01-09', '19:00')], CHICAGO, now).map((g) => g.id), ['late', 'tomorrow']);
  for (const path of ['pages/api/public/home-games/[slug].js', 'pages/api/public/home-game/[code].js']) {
    const route = read(path);
    assert.match(route, /gamesAhead\(upcomingGames, group\.timezone\)/, path);
    assert.doesNotMatch(route, /12 \* 60 \* 60/, path);
  }
});

test('the next game is chosen in one place', () => {
  const core = read('src/lib/home-games/discoverServer.mjs');
  assert.match(core, /await readNextHomeGames\(supabase, groupList, \{/);
  assert.doesNotMatch(core, /\.from\('commander_home_games'\)|12 \* 60 \* 60/, 'discovery holds no cutoff of its own');
  for (const path of [CITY, 'pages/api/social/calendar-ics.js']) assert.match(read(path), /readNextHomeGames\(/);
});

import * as directory from '../src/lib/home-games/geoDirectoryServer.mjs';
import * as locations from '../src/lib/home-games/locationUtils.js';

import { tournamentCard, offeredGames, gameMatches } from '../src/lib/home-games/venueSchedule.mjs';
import { discoverPages, directoryFilter } from '../src/lib/home-games/savedSearchMatch.mjs';

test('venue cards use dated local occurrences only, never the regular Saturday template', () => {
  const now = Date.parse('2026-12-27T03:00Z');
  const group = { id:'g', timezone:'America/Chicago', settings:{ tournaments:[{ name:'Bounty' }] } };
  const event = { id:'a', group_id:'g', scheduled_date:'2026-12-26', start_time:'22:00', format:'tournament',status:'confirmed' };
  assert.deepEqual(tournamentCard(group, null, now), []);
  assert.equal(tournamentCard(group, event, now)[0]._is_today, true);
  assert.equal(tournamentCard(group, {...event,scheduled_date:'2026-12-28'}, now)[0]._days_away, 2);
  for (const change of [{start_time:'19:00'}, {format:'cash'}, {status:'cancelled'}, {group_id:'other'}, {status:'playing'}]) {
    assert.deepEqual(tournamentCard(group, {...event,...change}, now), []);
  }
});

test('directory and saved filters retain secondary tables and normalize Holdem', async () => {
  const group = { id:'g', default_game_type:'nlhe', settings:{tables:[{game_type:'plo'}, {game_type:'nlh'}]} };
  const games = offeredGames(group);
  assert.deepEqual(games, ['NLH','PLO']);
  for (const key of ['nlh','nlhe','plo']) assert.equal(gameMatches(games,key), true);
  const row = directoryRow({...group, games_offered:games});
  assert.equal(directoryFilter([row], {filters:{gameType:'plo'}}, null).length, 1);
  const pages = await discoverPages(async offset => ({success:true, groups:offset ? [group] : [], pagination:{has_more:!offset,next_offset:50}}));
  assert.deepEqual(pages,[group]);
  await assert.rejects(discoverPages(async () => ({success:true,groups:[],pagination:{has_more:true,next_offset:0}})),/Invalid Discovery/);
});

import { readTravelPrompt, validTrip } from '../src/lib/home-games/travelSearch.mjs';
import { discoveryParams, sameSavedValue, savedSearchMatches, alertBlocker } from '../src/lib/home-games/savedSearchMatch.mjs';
import { saveSearch, setSavedSearchAlerts } from '../src/lib/home-games/savedSearchStore.mjs';

test('travel prompts resolve on the destination clock and keep the original sentence private', () => {
  const now = new Date('2027-01-01T01:00:00Z');
  assert.deepEqual(readTravelPrompt('Beginner cash PLO $1/$2 near Joliet, IL this weekend with open seats', now), {
    tripCity: 'Joliet', selectedState: 'IL', tripFrom: '2027-01-01', tripTo: '2027-01-03',
    gameType: 'plo', format: 'cash', tripStakes: '1/2', open: true, beginners: true,
  });
  assert.deepEqual(readTravelPrompt('NLH near Omaha, NE tonight', now), {
    tripCity: 'Omaha', selectedState: 'NE', tripFrom: '2026-12-31', tripTo: '2026-12-31', gameType: 'nlh',
  });
  assert.deepEqual(readTravelPrompt('Mixed tournaments in Las Vegas, NV from 2027-03-01 through 2027-03-03', now), {
    tripCity: 'Las Vegas', selectedState: 'NV', tripFrom: '2027-03-01', tripTo: '2027-03-03', gameType: 'mixed', format: 'tournament',
  });
  assert.deepEqual(readTravelPrompt('Cash PLO near me', now), { format: 'cash', gameType: 'plo' });
  assert.deepEqual(readTravelPrompt('NLH in Las Vegas NV Friday through Sunday', now), {
    tripCity: 'Las Vegas', selectedState: 'NV', gameType: 'nlh', tripFrom: '2027-01-01', tripTo: '2027-01-03',
  });
  assert.deepEqual(readTravelPrompt('???', now), {});
});

test('a saved trip searches later occurrences before picking the next one and never sends home GPS', async () => {
  const day = n => room(24 * n);
  const options = { game_type: 'plo', format: 'cash', stakes: '$1/$2' };
  const from = day(5), to = day(7);
  const filters = { tripCity: 'Joliet', selectedState: 'IL', tripFrom: from.scheduled_date, tripTo: to.scheduled_date,
    gameType: 'plo', format: 'cash', tripStakes: '1/2', radius: 'Any' };
  assert.ok(validTrip(filters));
  const value = { filters, prefs: { open: true }, sortBy: 'next-game', search: '' };
  const origin = { lat: 20, lng: -70 };
  const query = discoveryParams(value, origin, { keepRadius: true });
  assert.deepEqual(query, { limit: '100', city: 'Joliet', state: 'IL', trip_from: filters.tripFrom, trip_to: filters.tripTo,
    trip_stakes: '1/2', trip_game: 'plo', trip_format: 'cash' });
  const list = async (changes = {}, overrides = {}) => {
    const db = database({ commander_home_groups: [group(overrides)], social_pages: pages, commander_home_games: [
      game('early', null, { ...day(2), ...options }), game('variant', null, { ...from, ...options, game_type: 'nlh' }),
      game('price', null, { ...from, ...options, stakes: '2/5' }), game('format', null, { ...from, ...options, format: 'tournament' }),
      game('trip', null, { ...to, ...options }), game('late', null, { ...day(10), ...options }),
    ] });
    return (await discoverHomeGames(db, { ...query, ...changes })).body.groups;
  };
  const groups = await list();
  assert.deepEqual(groups.map(g => g.next_game_id), ['trip']);
  assert.deepEqual(await list({ trip_to: from.scheduled_date }), []);
  assert.deepEqual((await list({ trip_from: '', trip_to: '' })).map(g => g.next_game_id), ['early']);
  assert.deepEqual((await list({ city: '', trip_from: '', trip_to: '' })).map(g => g.next_game_id), ['early']);
  assert.deepEqual(await list({}, { city: 'West Joliet' }), []);
  assert.deepEqual(await list({}, { is_private: true }), []);
  const rows = savedSearchMatches(value, groups);
  assert.deepEqual(freshOpenMatches(rows, []).map(row => row.next_game_id), ['trip']);
  assert.equal(alertBlocker(value, null), null);
  for (const [key, other] of Object.entries({ tripCity: 'Chicago', tripFrom: day(4).scheduled_date, tripTo: day(9).scheduled_date, tripStakes: '2/5' })) {
    assert.equal(sameSavedValue(value, { ...value, filters: { ...filters, [key]: other } }), false);
  }
  const calls = [];
  const account = { rpc: async (name, args) => {
    calls.push([name, args]);
    return { data: { searches: [{ id: 'saved', name: 'Trip', value: structuredClone(calls[0][1].p_value) }] } };
  } };
  const [saved] = (await saveSearch(account, 'Trip', value, [])).searches;
  assert.ok(sameSavedValue(saved.value, value));
  assert.deepEqual(discoveryParams(saved.value, null), query);
  await setSavedSearchAlerts(account, saved, true, origin);
  assert.deepEqual(calls[1], ['hg_set_saved_search_alerts', { p_id: 'saved', p_on: true, p_lat: null, p_lng: null }]);
});

test('invalid trip searches are refused before any database read', async () => {
  const base = { city: 'Joliet', state: 'IL', trip_from: '2027-01-02', trip_to: '2027-01-03' };
  for (const change of [{ trip_to: '2027-01-01' }, { city: '123 Private St' }, { state: ['IL'] },
    { trip_to: '2027-02-29' }, { trip_stakes: '$0/$2' }, { trip_game: 'unknown' }, { lat: 41 }, { radius_miles: 50 }]) {
    const result = await discoverHomeGames(() => assert.fail('must not query'), { ...base, ...change });
    assert.equal(result.status, 400);
  }
});
