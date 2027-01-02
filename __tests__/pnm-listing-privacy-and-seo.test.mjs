// POKER NEAR ME: WHAT IS LISTED, WHAT IS PUBLIC, WHAT IS INDEXED (2026-11-30).
//
// Regression guards for the fixes from the 2026-11-29 Poker Near Me audit:
//   1. /api/poker/venues: CDN caching, an explicit public column list, a real
//      `total`, running club tournaments counted, Grand Victoria (3109)
//      listed again and the exclusion list read from one module;
//   2. check-in streak/badges/leaderboard no longer expose anybody's presence;
//   3. an unverified self-registration (3485) is not listed or in the sitemap;
//   4. JSON-LD images are ours, empty Home Games state pages are noindex,
//      titles never say "Poker Poker Room", invalid phones are not shown;
//   5. nearby rooms are near, event tabs do not server-render a room list,
//      unknown tab slugs are 404s.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as venueCount from '../src/lib/venueCount.mjs';

import {
  applyListedRoomFilter,
  EXCLUDED_VENUE_IDS,
  isExcludedVenueId,
  isListedRoom,
  LISTED_ROOM_SQL,
} from '../src/lib/poker-near-me/listedRooms.mjs';
import { redactPublicVenue } from '../src/lib/poker-near-me/publicVenuePrivacy.mjs';
import { isPublishablePhone, publicPhone } from '../src/lib/poker-near-me/phoneNumbers.mjs';
import {
  INTERNAL_VENUE_COLUMNS,
  PUBLIC_VENUE_COLUMNS,
  PUBLIC_VENUE_SELECT,
  projectPublicVenueRow,
} from '../src/lib/poker-near-me/publicVenueFields.mjs';
import {
  HOME_GAME_LIST_CACHE_CONTROL,
  PRIVATE_CACHE_CONTROL,
  ROOM_LIST_CACHE_CONTROL,
  venueCacheControl,
} from '../src/lib/poker-near-me/venueApiCache.mjs';
import { listedRoomTotal, matchesScheduleDay, uniqueScheduleEntries } from '../src/lib/poker-near-me/venueListing.mjs';
import { clubTournamentCountFilter, isCountedClubTournament } from '../src/lib/poker-near-me/clubTournamentCounts.mjs';
import { CHECKIN_BADGES, computeCheckinBadges, computeCheckinStreak } from '../src/lib/poker-near-me/checkinBadges.mjs';
import { publicLeaderboardEntries } from '../src/lib/poker-near-me/checkinLeaderboard.mjs';
import { hostedImageUrl, hostedVenueImageUrl } from '../src/lib/poker-near-me/hostedVenueImage.mjs';
import { buildLocationDirectorySchema } from '../src/lib/poker-near-me/structuredData.js';
import { nearbyRoomsForCity } from '../src/lib/poker-near-me/nearbyRooms.mjs';
import { venueTitle, venueTitleCandidates } from '../src/lib/seo/venueTitle.js';
import { isHomeGameStatePageIndexable } from '../src/lib/seo/homeGameIndexing.mjs';
import { tabServerContent, tabServesDirectory } from '../src/lib/poker-near-me/tabServerContent.mjs';
import { buildSnapshotVenueDirectory } from '../src/lib/poker-near-me/venueDirectoryServer.js';
import { buildPokerVenueSitemapUrls } from '../src/lib/poker-near-me/sitemapRoutes.js';
import { serviceRoleKeyDoubleFor, isServiceRoleKeySpecifier } from './helpers/service-role-key-double.mjs';
// 2026-12-11 (security wave 2): routes resolve their server key through src/lib/server/serviceRoleKey.js;
// these suites run as a configured server.
const SERVICE_ROLE_KEY_DOUBLE = serviceRoleKeyDoubleFor();


const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const require = createRequire(import.meta.url);
const EMOJI = /\p{Extended_Pictographic}/u;

/** Compile a Pages Router module to CommonJS with injected dependencies. */
function compile(rel, modules) {
  const ts = require('typescript');
  const code = ts.transpileModule(read(rel), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)((name) => {
    if (modules[name]) return modules[name];
    if (isServiceRoleKeySpecifier(name)) return SERVICE_ROLE_KEY_DOUBLE;
    if (name === 'react' || name === 'react/jsx-runtime') return require(name);
    throw new Error(`Unexpected dependency ${name}`);
  }, module, module.exports);
  return module.exports;
}

function response() {
  const out = { statusCode: 200, headers: {}, body: undefined };
  return {
    out,
    setHeader(k, v) { out.headers[k.toLowerCase()] = v; },
    status(code) { out.statusCode = code; return this; },
    json(body) { out.body = body; return this; },
  };
}

/* ------------------------------------------------------------------ *
 * 1. The listed-room condition.
 * ------------------------------------------------------------------ */

test('Grand Victoria (3109) is listed again and the exclusion list lives in one module', () => {
  assert.deepEqual([...EXCLUDED_VENUE_IDS], []);
  assert.equal(isExcludedVenueId(3109), false);
  assert.equal(isListedRoom({ id: 3109, name: 'Grand Victoria Casino', city: 'Elgin', state: 'IL', venue_type: 'casino', is_active: true, is_suppressed: false, source: null, data_quality: 'unverified' }), true);
  assert.doesNotMatch(LISTED_ROOM_SQL, /3109/);
  // Nobody types the id any more.
  for (const rel of [
    'pages/hub/poker-near-me/[pnmTab].js',
    'pages/api/poker/platform-counts.js',
    'pages/api/poker/venues.js',
    'src/lib/magazine/vaultHarvester.mjs',
    'pages/api/news/magazine-rooms.js',
  ]) {
    assert.doesNotMatch(read(rel), /[!=]==?\s*3109\b|neq\('id',\s*3109\)/, `${rel} must read the exclusion list from listedRooms.mjs`);
  }
  assert.match(read('pages/api/poker/platform-counts.js'), /applyListedRoomFilter\(/);
  assert.match(read('pages/hub/poker-near-me/[pnmTab].js'), /isExcludedVenueId\(/);
  // The outage snapshot lists it too, so /hub/poker-near-me/in/il/elgin has a room.
  const snapshot = JSON.parse(read('data/poker-venue-directory-snapshot.json'));
  const directory = buildSnapshotVenueDirectory({ params: { limit: 1000, state: 'IL' }, venues: snapshot.venues, metadata: snapshot.metadata });
  assert.ok(directory.data.some((v) => v.id === 3109 && v.city === 'Elgin'));
});

test('an unverified self-registration is not a listed room, in the database filter or in memory', () => {
  const calls = [];
  const builder = new Proxy({}, { get: (_, method) => (...args) => { calls.push([method, ...args]); return builder; } });
  applyListedRoomFilter(builder);
  assert.ok(calls.some(([m, v]) => m === 'or' && v === 'source.is.null,source.neq.self_registration,data_quality.in.(scraped_verified,canonical)'));
  const selfRegistered = { id: 3485, name: 'A Person', city: 'Oak Lawn', state: 'IL', venue_type: 'poker_room', is_active: true, is_suppressed: false, source: 'self_registration', data_quality: 'unverified' };
  assert.equal(isListedRoom(selfRegistered), false);
  assert.equal(isListedRoom({ ...selfRegistered, data_quality: 'scraped_verified' }), true, 'listed once verified');
  // Not on the location pages, and not in the sitemap.
  const snapshot = JSON.parse(read('data/poker-venue-directory-snapshot.json'));
  const directory = buildSnapshotVenueDirectory({ params: { limit: 1000 }, venues: [...snapshot.venues, selfRegistered], metadata: snapshot.metadata });
  assert.equal(directory.data.some((v) => v.id === 3485), false);
  assert.equal(buildPokerVenueSitemapUrls(directory.data).some((u) => u.path === '/hub/venues/3485'), false);
  assert.equal(snapshot.venues.some((v) => v.id === 3485), false, 'the checked-in snapshot does not carry it');
});

/* ------------------------------------------------------------------ *
 * 2. /api/poker/venues.
 * ------------------------------------------------------------------ */

test('the venues API selects an explicit public column list and projects every room onto it', () => {
  const api = read('pages/api/poker/venues.js');
  assert.doesNotMatch(api, /\.select\('\*'\)/, 'no select(*) on poker_venues');
  assert.match(api, /\.select\(PUBLIC_VENUE_SELECT, \{ count: 'exact' \}\)/);
  assert.match(api, /projectPublicVenueRow\(v\)/);
  assert.match(api, /const venue = projectPublicVenueRow\(venues\[0\]\)/);
  for (const column of INTERNAL_VENUE_COLUMNS) {
    assert.equal(PUBLIC_VENUE_COLUMNS.includes(column), false, `${column} is not public`);
  }
  const row = projectPublicVenueRow({
    id: 2317, name: 'Par-A-Dice', city: 'East Peoria', state: 'IL', phone: '(309) 699-7711',
    staff_pin_required: true, commission_type: 'time', waitlist_settings: {}, tournament_settings: {},
    primary_contact_id: 'c', claimed_by: 'u', search_vector: "'x':1", scrape_html_hash: 'h', scrape_batch_id: 'b',
    daily_tournaments: [], distance_mi: 3, location_quality: { status: 'verified' },
  });
  assert.deepEqual(Object.keys(row).sort(), ['city', 'daily_tournaments', 'distance_mi', 'id', 'location_quality', 'name', 'phone', 'state']);
  // Home groups and merged social pages are not poker_venues rows.
  const homeGame = { id: '00000000-0000-4000-8000-000000000001', venue_type: 'home_game', settings: {} };
  assert.equal(projectPublicVenueRow(homeGame), homeGame);
  assert.equal(PUBLIC_VENUE_SELECT.includes('*'), false);
});

test('anonymous venue lists are CDN cached; Home Game lists for no longer than the Home Games directory', () => {
  assert.equal(venueCacheControl({ req: { headers: {} } }), ROOM_LIST_CACHE_CONTROL);
  assert.equal(venueCacheControl({ req: { headers: {} }, homeGames: true }), HOME_GAME_LIST_CACHE_CONTROL);
  assert.equal(venueCacheControl({ req: { headers: { authorization: 'Bearer x' } } }), PRIVATE_CACHE_CONTROL);
  assert.match(HOME_GAME_LIST_CACHE_CONTROL, /^public, s-maxage=\d+, stale-while-revalidate=\d+$/);
  const sMaxAge = (v) => Number(/s-maxage=(\d+)/.exec(v)[1]);
  const swr = (v) => Number(/stale-while-revalidate=(\d+)/.exec(v)[1]);
  const homeGamesPage = read('pages/hub/home-games/in/[state]/index.js');
  const pagePolicy = /'public, s-maxage=(\d+), stale-while-revalidate=(\d+)'/.exec(homeGamesPage);
  assert.ok(pagePolicy, 'the Home Games directory states its own window');
  assert.ok(sMaxAge(HOME_GAME_LIST_CACHE_CONTROL) + swr(HOME_GAME_LIST_CACHE_CONTROL) <= Number(pagePolicy[1]) + Number(pagePolicy[2]));
  const api = read('pages/api/poker/venues.js');
  assert.doesNotMatch(api.slice(api.indexOf('const maxResults ='), api.indexOf('let venues = [];')), /private, no-store/, 'the unfiltered list is no longer no-store');
});

test('total is the real number of listed rooms, never the page size', () => {
  const page = [
    ...Array.from({ length: 200 }, (_, i) => ({ id: i + 1, venue_type: 'casino' })),
    { id: 'sp-1', venue_type: 'charity', _merged_social: true },
    { id: 'sp-2', venue_type: 'home_game', _merged_social: true },
    { id: 'uuid', venue_type: 'home_game', _merged_social: true },
  ];
  assert.equal(listedRoomTotal({ venues: page, matchedCount: 465, offset: 0, hasMore: true }), 465);
  assert.equal(listedRoomTotal({ venues: page.slice(0, 120), matchedCount: 465, offset: 400, hasMore: false }), 465);
  // Everything in one answer: count the rooms after every filter, not merged entries.
  assert.equal(listedRoomTotal({ venues: page, matchedCount: 999, offset: 0, hasMore: false }), 200);
  const api = read('pages/api/poker/venues.js');
  assert.match(api, /const total = listedRoomTotal\(\{ venues, matchedCount, offset, hasMore \}\)/);
  assert.match(api, /matchedCount = Number\.isFinite\(dbCount\) \? dbCount : null/);
});

test('a published tournament runs on its date only, and a card lists each tournament once', () => {
  const sundays = ['2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20'].map((event_date) => ({
    event_date, day_of_week: 'sunday', flags: ['pa_calendar'], start_time: '2:00PM', tournament_name: 'Green Chip Bounty', buy_in: 85, game_type: 'NLH',
  }));
  const today = { date: '2026-11-29', dayOfWeek: 'sunday' };
  assert.deepEqual(sundays.filter((row) => matchesScheduleDay(row, today)).map((r) => r.event_date), ['2026-11-29']);
  const template = { day_of_week: 'sunday', is_recurring: true, start_time: '2:00 PM', tournament_name: 'Green Chip Bounty', buy_in: 85, game_type: 'NLH' };
  assert.equal(matchesScheduleDay(template, today), false);
  assert.equal(matchesScheduleDay({ ...sundays[0], flags: ['pnm_recurring_projection'] }, today), false);
  assert.equal(uniqueScheduleEntries([template, sundays[0]]).length, 1);
});

test('club tournament counts include tournaments that are running', () => {
  const now = Date.parse('2026-11-30T03:00:00Z');
  assert.equal(isCountedClubTournament({ status: 'RUNNING', start_time: '2026-11-30T01:00:00Z' }, now), true);
  assert.equal(isCountedClubTournament({ status: 'LATE_REG', start_time: '2026-11-30T02:00:00Z' }, now), true);
  assert.equal(isCountedClubTournament({ status: 'REGISTERING', start_time: '2026-11-30T05:00:00Z' }, now), true);
  assert.equal(isCountedClubTournament({ status: 'REGISTERING', start_time: '2026-11-29T05:00:00Z' }, now), false);
  assert.equal(isCountedClubTournament({ status: 'COMPLETED', start_time: '2026-11-30T05:00:00Z' }, now), false);
  assert.equal(
    clubTournamentCountFilter('2026-11-30T03:00:00.000Z'),
    'and(status.in.(ANNOUNCED,REGISTERING),start_time.gte.2026-11-30T03:00:00.000Z),status.in.(LATE_REG,RUNNING,BAGGED)',
  );
  const api = read('pages/api/poker/venues.js');
  assert.match(api, /\.or\(clubTournamentCountFilter\(new Date\(\)\.toISOString\(\)\)\)/);
  assert.doesNotMatch(api, /'SCHEDULED'/, 'SCHEDULED is not a tournaments status');
});

/* ------------------------------------------------------------------ *
 * 3. Check-in privacy.
 * ------------------------------------------------------------------ */

function checkinModules({ user = null, rows = [], reads = [], friends = [] } = {}) {
  const db = {
    from(table) {
      const q = { table, filters: [] };
      const builder = {
        select() { return builder; },
        eq(column, value) { q.filters.push([column, value]); return builder; },
        gte() { return builder; }, in(column, value) { q.filters.push([column, value]); return builder; },
        or() { return builder; }, order() { return builder; },
        limit() { reads.push(q); return Promise.resolve({ data: table === 'venue_checkins' ? rows : [], error: null }); },
        then(resolve, reject) {
          reads.push(q);
          const data = table === 'friendships' ? friends : table === 'profiles' ? [{ id: 'friend', display_name: 'Pat', username: 'pat', avatar_url: 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/pat.png' }] : [];
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
  };
  return {
    '../../../../src/lib/serverAuth': { getServerUserWithFallback: async () => (user ? { user: { id: user } } : { user: null, error: 'No token' }) },
    '../../../../src/lib/supabaseServerClient': { createClient: () => db },
    // The streak reads the caller's own check-ins with the caller's token (2026-12-11).
    '../../../../src/lib/server/callerSupabase': { callerSupabase: () => db },
    '../../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
    '../../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
  };
}

test('streak and badges answer only the signed-in caller, from the JWT', async () => {
  const badgesModule = await import('../src/lib/poker-near-me/checkinBadges.mjs');
  const leaderboardModule = await import('../src/lib/poker-near-me/checkinLeaderboard.mjs');
  for (const rel of ['pages/api/poker/checkins/streak.js', 'pages/api/poker/checkins/badges.js']) {
    // Anonymous: refused before any read.
    let reads = [];
    let route = compile(rel, { ...checkinModules({ reads }), '../../../../src/lib/poker-near-me/checkinBadges.mjs': badgesModule, '../../../../src/lib/poker-near-me/checkinLeaderboard.mjs': leaderboardModule });
    let res = response();
    await route.default({ method: 'GET', query: { user_id: 'victim' }, headers: {} }, res);
    assert.equal(res.out.statusCode, 401, `${rel} refuses an anonymous caller`);
    assert.equal(reads.length, 0, `${rel} reads nothing for an anonymous caller`);
    assert.equal(res.out.headers['cache-control'], 'private, no-store');

    // Signed in as A, asking for B: refused.
    reads = [];
    route = compile(rel, { ...checkinModules({ user: 'caller', reads }), '../../../../src/lib/poker-near-me/checkinBadges.mjs': badgesModule });
    res = response();
    await route.default({ method: 'GET', query: { user_id: 'victim' }, headers: { authorization: 'Bearer t' } }, res);
    assert.equal(res.out.statusCode, 403, `${rel} never answers for somebody else`);
    assert.equal(reads.length, 0);

    // Signed in as A: A's own rows, keyed by the JWT identity.
    reads = [];
    route = compile(rel, { ...checkinModules({ user: 'caller', reads, rows: [{ venue_id: 1, created_at: '2026-11-29T20:00:00Z' }] }), '../../../../src/lib/poker-near-me/checkinBadges.mjs': badgesModule });
    res = response();
    await route.default({ method: 'GET', query: {}, headers: { authorization: 'Bearer t' } }, res);
    assert.equal(res.out.statusCode, 200);
    assert.ok(reads.some((q) => q.table === 'venue_checkins' && q.filters.some(([c, v]) => c === 'user_id' && v === 'caller')));
    assert.doesNotMatch(read(rel), /\.eq\('user_id', user_id\)/, `${rel} must not key on the query string`);
  }
});

test('the venue leaderboard never returns a user id and names only the caller and their friends', async () => {
  const leaderboardModule = await import('../src/lib/poker-near-me/checkinLeaderboard.mjs');
  const listedPlayers = await import('../src/lib/server/listedPlayers.mjs');
  const stranger = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const friend = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const rows = [
    { user_id: stranger, user_name: 'Real Name One' },
    { user_id: stranger, user_name: 'Real Name One' },
    { user_id: friend, user_name: 'Pat Friend' },
  ];
  const venueCheckins = (modules) => {
    const db = modules['../../../../src/lib/supabaseServerClient'].createClient();
    const from = db.from.bind(db);
    db.from = (table) => {
      const b = from(table);
      if (table === 'hub_listed_profiles') {
        const players = [{ id: friend, username: 'pat', display_name: 'Pat' }, { id: stranger }];
        b.in = (_, ids) => Promise.resolve({ data: players.filter(p => ids.includes(p.id)), error: null });
      }
      if (table === 'venue_checkins') b.limit = () => Promise.resolve({ data: rows, error: null });
      return b;
    };
    return { ...modules, '../../../../src/lib/server/listedPlayers.mjs': listedPlayers, '../../../../src/lib/supabaseServerClient': { createClient: () => db } };
  };

  // Anonymous.
  let route = compile('pages/api/poker/checkins/leaderboard.js', { ...venueCheckins(checkinModules()), '../../../../src/lib/poker-near-me/checkinLeaderboard.mjs': leaderboardModule });
  let res = response();
  await route.default({ method: 'GET', query: { venue_id: '10' }, headers: {} }, res);
  assert.equal(res.out.statusCode, 200);
  const anonymous = res.out.body.leaders;
  assert.equal(anonymous.length, 2);
  assert.ok(anonymous.every((l) => !('user_id' in l)), 'no user id, for anybody');
  assert.ok(anonymous.every((l) => l.full_name === 'Player' && l.avatar_url === null && l.username === null));
  assert.deepEqual(anonymous.map((l) => l.count), [2, 1]);
  assert.equal(JSON.stringify(res.out.body).includes('Real Name One'), false);

  // Signed in with "friend" as an accepted friend.
  route = compile('pages/api/poker/checkins/leaderboard.js', {
    ...venueCheckins(checkinModules({ user: 'caller', friends: [{ user_id: 'caller', friend_id: friend }] })),
    '../../../../src/lib/poker-near-me/checkinLeaderboard.mjs': leaderboardModule,
  });
  res = response();
  await route.default({ method: 'GET', query: { venue_id: '10' }, headers: { authorization: 'Bearer t' } }, res);
  const named = res.out.body.leaders;
  assert.equal(named.find((l) => l.full_name === 'Pat').username, 'pat');
  assert.equal(named[0].full_name, 'Player', 'a stranger stays anonymous to a signed-in caller');
  assert.ok(named.every((l) => !('user_id' in l)));
  assert.equal(publicLeaderboardEntries([{ user_id: 'x', count: 1 }])[0].user_id, undefined);
});

test('check-in badges carry no emoji and are defined once', () => {
  for (const rel of ['pages/api/poker/checkins/badges.js', 'pages/api/poker/profile-aggregate.js', 'src/lib/poker-near-me/checkinBadges.mjs']) {
    assert.equal(EMOJI.test(read(rel)), false, `${rel} contains an emoji`);
  }
  assert.equal(CHECKIN_BADGES.length, 12);
  for (const badge of CHECKIN_BADGES) assert.equal(EMOJI.test(badge.icon), false, badge.id);
  assert.match(read('pages/api/poker/profile-aggregate.js'), /computeCheckinBadges\(/);
  const { badges, nextBadge } = computeCheckinBadges({ total: 12, maxAtOneVenue: 3, uniqueVenues: 2, uniqueStates: 1, longestStreak: 2 });
  assert.deepEqual(badges.map((b) => b.id), ['first_timer', 'regular']);
  assert.equal(nextBadge.id, 'veteran');
  const streak = computeCheckinStreak([{ created_at: '2026-11-28T10:00:00Z' }, { created_at: '2026-11-29T10:00:00Z' }], Date.parse('2026-11-29T12:00:00Z'));
  assert.deepEqual(streak, { currentStreak: 2, longestStreak: 2, totalCheckins: 2, lastCheckinDate: '2026-11-29' });
});

/* ------------------------------------------------------------------ *
 * 4. SEO and published facts.
 * ------------------------------------------------------------------ */

test('a phone that is not a valid ten-digit NANP number is never published', () => {
  for (const bad of ['8907300127', '890-730-0127', '(011) 555-1234', '(212) 155-1234', '911-555-1234', '555-0100', '(312) 555-0142', 'call us']) {
    assert.equal(isPublishablePhone(bad), false, bad);
  }
  for (const good of ['(702) 676-7680', '419-279-8830', '+1 847 468 7000', '8474687000']) {
    assert.equal(publicPhone(good), good, good);
  }
  assert.equal(publicPhone('(847) 468-7000 ext. 12'), '(847) 468-7000');
  assert.equal(redactPublicVenue({ id: 2942, name: 'The Rose Social Club', phone: '8907300127' }).phone, null);
  // The checked-in public files carry none either.
  for (const rel of ['data/poker-venue-directory-snapshot.json', 'public/data/poker-venue-directory-snapshot.json']) {
    const rows = JSON.parse(read(rel)).venues;
    assert.deepEqual(rows.filter((v) => v.phone && !isPublishablePhone(v.phone)).map((v) => v.id), [], rel);
  }
});

test('location JSON-LD publishes only images we host', () => {
  assert.equal(hostedImageUrl('https://pokeratlas-images-production.s3.amazonaws.com/x.png'), null);
  assert.equal(hostedImageUrl('//cdn.example.com/x.png'), null);
  assert.equal(hostedImageUrl('/images/venues/plates/1823.webp'), 'https://smarter.poker/images/venues/plates/1823.webp');
  const mirrored = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/9999.png';
  assert.equal(hostedVenueImageUrl({ id: 999999, logo_url: mirrored, profile_photo_url: 'https://scontent.fbcdn.net/x.jpg' }), mirrored);
  assert.equal(hostedVenueImageUrl({ id: 999999, profile_photo_url: 'https://www.empirepokerclub.com/favicon.ico' }), null);
  const schema = buildLocationDirectorySchema({
    title: 'Poker Rooms In Texas', description: 'x', canonical: 'https://smarter.poker/hub/poker-near-me/in/tx', stateCode: 'TX', stateName: 'Texas',
    venues: [
      { id: 999998, name: 'Third Party', city: 'Austin', state: 'TX', profile_photo_url: 'https://pokeratlas-images-production.s3.amazonaws.com/x.png' },
      { id: 1823, name: 'Plate Room', city: 'Austin', state: 'TX', profile_photo_url: 'https://scontent.fbcdn.net/x.jpg' },
    ],
  });
  const items = JSON.stringify(schema);
  assert.equal(items.includes('pokeratlas-images-production'), false);
  assert.equal(items.includes('fbcdn'), false);
  assert.ok(items.includes('https://smarter.poker/images/venues/plates/1823.webp'));
  const location = read('src/lib/poker-near-me/locationPages.js');
  assert.match(location, /profile_photo_url: hostedImageUrl\(row\.logo_url\) \|\| hostedImageUrl\(row\.profile_photo_url\)/);
});

test('a Home Games state page with no games is noindex', () => {
  assert.equal(isHomeGameStatePageIndexable({ games: [] }), false);
  assert.equal(isHomeGameStatePageIndexable({ games: [{ slug: 'x' }], directoryUnavailable: true }), false);
  assert.equal(isHomeGameStatePageIndexable({ games: [{ slug: 'x' }] }), true);
  assert.equal(isHomeGameStatePageIndexable({ games: [], publicCount: 3 }), true, 'a league night is a game');
  assert.equal(isHomeGameStatePageIndexable({ games: [], publicCount: 3, directoryUnavailable: true }), false);
  assert.match(read('pages/hub/home-games/in/[state]/index.js'), /noindex=\{!isHomeGameStatePageIndexable\(\{ games, publicCount, directoryUnavailable \}\)\}/);
});

test('a venue title never says "Poker Poker Room"', () => {
  for (const name of ['Full House Poker', 'Chasers Poker Room', 'Legends Poker Room', 'CCG Poker']) {
    for (const [city, state] of [['Eugene', 'OR'], ['Salem', 'NH'], ['A Very Long City Name Indeed', 'TX']]) {
      assert.doesNotMatch(venueTitle({ name, city, state }), /Poker\s+Poker|Poker Room Poker Room/i, `${name}, ${city}`);
      for (const candidate of venueTitleCandidates({ name, city, state })) {
        assert.doesNotMatch(candidate, /Poker\s+Poker|Poker Room Poker Room/i, candidate);
      }
    }
  }
  assert.match(venueTitle({ name: 'Borgata Hotel Casino', city: 'Atlantic City', state: 'NJ' }), /Borgata Hotel Casino/);
});

/* ------------------------------------------------------------------ *
 * 5. Listing pages.
 * ------------------------------------------------------------------ */

test('nearby rooms on a small-city page are near, nearest first, and none is said when none is near', () => {
  const at = (id, name, city, lat, lng) => ({ id, name, city, state: 'NV', latitude: lat, longitude: lng, location_quality: { mappable: true } });
  const stateline = [at(2178, 'Ballys Lake Tahoe', 'Stateline', 38.959, -119.942)];
  const others = [
    at(1, 'Bellagio', 'Las Vegas', 36.1126, -115.1767),
    at(2, 'Aria', 'Las Vegas', 36.1072, -115.1765),
    at(3, 'Atlantis Casino', 'Reno', 39.4889, -119.7934),
    at(4, 'Peppermill', 'Reno', 39.5023, -119.7854),
    { ...at(5, 'Unplaced', 'Carson City', null, null) },
  ];
  const nearby = nearbyRoomsForCity({ cityVenues: stateline, otherVenues: others });
  assert.deepEqual(nearby.map((v) => v.name), ['Atlantis Casino', 'Peppermill']);
  assert.ok(nearby.every((v) => v.distance_mi <= 60));
  assert.deepEqual(nearbyRoomsForCity({ cityVenues: stateline, otherVenues: others.slice(0, 2) }), []);
  assert.deepEqual(nearbyRoomsForCity({ cityVenues: [at(9, 'No Pin', 'Somewhere', null, null)], otherVenues: others }), []);
  const page = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  assert.doesNotMatch(page, /Within Easy Driving Distance/);
  assert.match(page, /No Other Poker Rooms Within \{nearbyRadiusMiles\} Miles/);
  assert.match(read('src/lib/poker-near-me/locationPages.js'), /nearbyRoomsForCity\(\{/);
});

test('event tabs do not server-render a room list as their content, and the rail never says "No events" while loading', () => {
  for (const slug of ['series', 'tours', 'daily-tournaments', 'events-calendar']) {
    assert.equal(tabServesDirectory(slug), false, slug);
    assert.match(tabServerContent(slug).href, /^\/hub\//);
  }
  for (const slug of ['venues', 'map', 'live-games', 'saved', 'more', 'roadtrip', 'alerts']) {
    assert.equal(tabServesDirectory(slug), true, slug);
  }
  const page = read('pages/hub/poker-near-me/[pnmTab].js');
  assert.match(page, /if \(!tabServesDirectory\(canonicalSlug\)\) \{[\s\S]*?initialDirectory: null/);
  assert.match(page, /serverTabContent\.kind === 'directory' && initialVenues\.length > 0/);
  assert.match(page, /tournaments: null,/);

  const rail = compile('src/components/poker-near-me/DiscoveryStatusRail.jsx', {
    '../../lib/venueCount.mjs': venueCount,
  });
  assert.equal(rail.scheduleLabel({ tournamentCount: null }), 'Loading');
  assert.equal(rail.scheduleLabel({ tournamentCount: null, tournamentsUnavailable: true }), 'Unavailable');
  assert.equal(rail.scheduleLabel({ tournamentCount: 0 }), 'No events reported');
  assert.equal(rail.scheduleLabel({ tournamentCount: 12, tournamentDay: 'today' }), '12 today');
});

test('an unknown Poker Near Me tab slug is a 404, aliases still redirect', async () => {
  const { normalizeRouteSlug } = await import('../src/components/poker-near-me/discoveryController.js');
  for (const slug of ['bogus-tab', 'besttime', 'nearmenow', 'tripcost', 'social']) {
    assert.equal(normalizeRouteSlug(slug), null, slug);
  }
  assert.equal(normalizeRouteSlug('live'), 'live-games');
  const page = read('pages/hub/poker-near-me/[pnmTab].js');
  const ssr = page.slice(page.indexOf('export async function getServerSideProps'));
  assert.match(ssr, /const canonicalSlug = normalizeRouteSlug\(requestedSlug\);\s*if \(!canonicalSlug\) return \{ notFound: true \};/);
  assert.doesNotMatch(ssr, /normalizeRouteSlug\(requestedSlug\) \|\| 'venues'/);
});
