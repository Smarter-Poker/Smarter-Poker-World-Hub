// Poker Near Me discovery (2026-12-01): search by game, stakes, buy-in and
// date; follow a room or series for event-driven alerts; record zero-result
// searches with a coarse place only; the city trip planner; dead ends that
// become next steps. Each block pins the behaviour a regression would break.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  buildCityTripShareUrl,
  cashGameEvidenceLabel,
  datesBetween,
  datesForTimeWindow,
  filterDailyTournamentRows,
  flattenDailyTournamentPayload,
  matchingCashGames,
  minutesOfDay,
  nextStepLinks,
  normalizeSearchGap,
  NEXT_STEP_ROUTES,
  parseBuyInBounds,
  readCityTripQuery,
  seriesOverlapsRange,
  splitPlaceLabel,
  validateCityTrip,
} from '../src/lib/poker-near-me/discoverySearch.mjs';
import { eventToTypeKey } from '../src/lib/push/push-prefs.js';

const read = (p) => readFileSync(p, 'utf8');
const ALERTS_SQL = 'supabase/migrations/20261201152725_pnm_follow_alerts.sql';
const GAPS_SQL = 'supabase/migrations/20261201152625_pnm_search_gaps.sql';

test('buy-in phrases parse to bounds and stakes never parse as a buy-in', () => {
  assert.deepEqual(parseBuyInBounds('daily tournaments under $100 this weekend'), { minBuyIn: null, maxBuyIn: 100, matched: 'under $100' });
  assert.deepEqual(parseBuyInBounds('$100-$300 plo'), { minBuyIn: 100, maxBuyIn: 300, matched: '$100-$300' });
  assert.deepEqual(parseBuyInBounds('between 50 and 200'), { minBuyIn: 50, maxBuyIn: 200, matched: 'between 50 and 200' });
  assert.equal(parseBuyInBounds('over $500').minBuyIn, 500);
  assert.equal(parseBuyInBounds('$1k+').minBuyIn, 1000);
  assert.equal(parseBuyInBounds('$100 or less').maxBuyIn, 100);
  assert.equal(parseBuyInBounds('2/5 nl tonight'), null);
  assert.equal(parseBuyInBounds('plo near me'), null);
});

test('date windows are viewer calendar dates, weekend is Friday to Sunday', () => {
  assert.deepEqual(datesForTimeWindow('this_weekend', '2026-12-01'), ['2026-12-04', '2026-12-05', '2026-12-06']);
  assert.deepEqual(datesForTimeWindow('this_weekend', '2026-12-05'), ['2026-12-05', '2026-12-06']);
  assert.deepEqual(datesForTimeWindow('this_weekend', '2026-12-06'), ['2026-12-06']);
  assert.deepEqual(datesForTimeWindow('today', '2026-12-31'), ['2026-12-31']);
  assert.deepEqual(datesForTimeWindow('tomorrow', '2026-12-31'), ['2027-01-01']);
  assert.equal(datesForTimeWindow('next_month', '2026-12-01').length, 0, 'month windows are series-only, never 30 schedule reads');
  assert.equal(datesBetween('2026-12-10', '2026-12-01'), null);
  assert.equal(datesBetween('2026-12-01', '2026-12-30'), null, 'a trip is capped');
});

test('daily tournament filters read published buy-in and game, and count unknowns separately', () => {
  const rows = flattenDailyTournamentPayload({ byTimeSlot: {
    morning: [{ id: 'a', venue_id: 1, buy_in: 60, game_type: 'NLH', event_date: '2026-12-05', start_time: '7:00PM' }],
    evening: [
      { id: 'b', venue_id: 2, buy_in: 150, game_type: 'NLH', event_date: '2026-12-05', start_time: '11:00AM' },
      { id: 'c', venue_id: 1, buy_in: null, game_type: 'NLH', event_date: '2026-12-05' },
      { id: 'd', venue_id: 3, buy_in: 80, game_type: 'PLO', event_date: '2026-12-04' },
    ],
    tbd: [{ id: 'a', venue_id: 1, buy_in: 60 }],
  } });
  assert.equal(rows.length, 4, 'flattening keeps each row once');
  const under100 = filterDailyTournamentRows(rows, { maxBuyIn: 100 });
  assert.deepEqual(under100.matches.map((r) => r.id), ['d', 'a']);
  assert.equal(under100.unknown, 1, 'a row with no published buy-in is unknown, never a match');
  const nlhNear = filterDailyTournamentRows(rows, { maxBuyIn: 100, gameType: 'NLH', venueIds: new Set(['1']) });
  assert.deepEqual(nlhNear.matches.map((r) => r.id), ['a']);
  assert.equal(minutesOfDay('12:15AM'), 15);
  assert.equal(minutesOfDay('7:00PM'), 19 * 60);
});

test('cash games match the live-tables catalog by stakes and game, and say when the count is unknown', () => {
  const entry = { games: [
    { game: '2/5 No Limit Holdem', observation_kind: 'catalog', live_count_known: false, tables_running: null },
    { game: '2/5 Pot Limit Omaha', observation_kind: 'observed', tables_running: 2 },
    { game: '1/3 No Limit Holdem', observation_kind: 'catalog' },
    { game: '2/5 No Limit Holdem', is_simulated: true, tables_running: 9 },
  ] };
  const nl = matchingCashGames(entry, { stakes: [2, 5], gameType: 'NLH' });
  assert.equal(nl.length, 1, 'modelled rows never count as a match');
  assert.match(cashGameEvidenceLabel(nl), /Listed, Live Count Unknown/);
  assert.match(cashGameEvidenceLabel(matchingCashGames(entry, { stakes: [2, 5], gameType: 'PLO' })), /2 Tables Reported/);
});

test('a zero-result search is stored with a coarse place only', () => {
  const gap = normalizeSearchGap({
    surface: 'global-search', query: 'PLO near 41.8781,-87.6298', city: 'Chicago 60601', state: 'il',
    filters: { game: 'PLO', lat: 41.8, userId: 'u1' }, userId: 'u1', lat: 41.8,
  });
  assert.deepEqual(Object.keys(gap).sort(), ['city', 'filters', 'query', 'state', 'surface']);
  assert.deepEqual(gap.filters, { game: 'PLO' });
  assert.doesNotMatch(gap.query, /\d{2}\.\d{3}/, 'decimal coordinates are stripped from the query');
  assert.equal(gap.city, 'Chicago');
  assert.equal(gap.state, 'IL');
  assert.equal(normalizeSearchGap({ surface: 'nowhere', query: 'x' }), null);
  assert.equal(normalizeSearchGap({ surface: 'global-search', query: '  ' }), null);
  assert.deepEqual(splitPlaceLabel('41.87, -87.62'), { city: '', state: '' }, 'a coordinate label is never a place');
});

test('the search gap table has no user or coordinate column and only the service role can reach it', () => {
  const sql = read(GAPS_SQL);
  const table = sql.slice(sql.indexOf('create table public.pnm_search_gaps'), sql.indexOf(');', sql.indexOf('create table public.pnm_search_gaps')));
  assert.ok(table.length > 100);
  assert.doesNotMatch(table, /user_id|latitude|longitude|\blat\b|\blng\b|ip_/i);
  assert.match(sql, /revoke all on public\.pnm_search_gaps from public, anon, authenticated, service_role;/);
  assert.match(sql, /grant select on public\.pnm_search_gaps to service_role;/);
  assert.match(sql, /grant execute on function public\.pnm_record_search_gap\(text, text, jsonb, text, text\) to service_role;/);
  assert.doesNotMatch(sql, /grant [^;]*pnm_search_gaps[^;]* to (anon|authenticated)/i);
  const api = read('pages/api/poker/search-gaps.js');
  assert.match(api, /normalizeSearchGap\(req\.body\)/, 'the API stores the normalized shape only');
  assert.match(read('pages/api/admin/pnm-search-gaps.js'), /profile\?\.is_admin !== true/, 'the staff report is admin-only');
  assert.ok(existsSync('pages/hub/admin/pnm-search-gaps.js'));
});

test('follow alerts are delivered by triggers on the collectors’ inserts, never by a poller, and never twice', () => {
  const sql = read(ALERTS_SQL);
  const code = sql.replace(/--.*$/gm, '');
  for (const table of ['venue_daily_tournaments', 'poker_series', 'poker_events']) {
    assert.match(code, new RegExp(`after insert on public\\.${table}\\s+referencing new table as added\\s+for each statement`), `${table} alerts fire from its own insert`);
  }
  assert.doesNotMatch(code, /cron|pg_net|schedule\(|net\.http/i, 'no scheduled or polling delivery');
  assert.match(code, /primary key \(user_id, alert_key\)/, 'the never-twice ledger is a primary key');
  const send = code.slice(code.indexOf('function public.pnm_follow_alert_send'), code.indexOf('$$;', code.indexOf('function public.pnm_follow_alert_send')));
  assert.ok(send.indexOf('pnm_follow_alert_deliveries') < send.indexOf('insert into public.notifications'), 'the key is claimed before the notification is written');
  assert.match(send, /if not found then\s+return null;/);
  assert.match(code, /mute_all is true/);
  assert.match(code, /venue_alerts/);
  assert.match(code, /exception when others then\s+raise warning/, 'an alert failure never fails the collector write');
  assert.equal(eventToTypeKey('pnm_follow_update'), 'venue_alert', 'the push obeys the Venue Alerts switch');
});

test('one follower\u2019s failed alert never rolls back another follower\u2019s alert', () => {
  const sql = read('supabase/migrations/20261201160557_pnm_follow_alerts_per_recipient.sql').replace(/--.*$/gm, '');
  const fns = ['pnm_follow_alerts_on_tournaments', 'pnm_follow_alerts_on_series', 'pnm_follow_alerts_on_series_events'];
  assert.equal(fns.length, 3);
  for (const fn of fns) {
    const start = sql.indexOf(`function public.${fn}()`);
    assert.ok(start >= 0, `${fn} is redefined`);
    const body = sql.slice(start, sql.indexOf('$$;', start));
    const loop = body.slice(body.indexOf('    loop'), body.lastIndexOf('end loop;'));
    assert.match(loop, /^\s*loop\s+begin/, `${fn} opens a subtransaction per recipient`);
    assert.match(loop, /exception when others then\s+raise warning 'pnm follow alert for user/, `${fn} contains one recipient's failure`);
  }
});

test('follow alerts are explicit consent: the API reads identity from the JWT and the Saved panel asks', () => {
  const api = read('pages/api/poker/follow-alerts.js');
  assert.match(api, /getServerUserWithFallback\(req, sb\)/);
  assert.doesNotMatch(api, /req\.(body|query)\.user_id/);
  assert.match(read('src/components/poker-near-me/FavoritesTabPanel.jsx'), /<FollowAlertsPanel venueIds=\{alertVenueIds\} seriesIds=\{savedSeriesIds\} \/>/);
  assert.match(read('src/components/poker-near-me/FollowAlertsPanel.jsx'), /aria-pressed=\{target\.following\}/);
});

test('the city trip planner shares destination and dates only', () => {
  const ok = validateCityTrip({ place: 'Las Vegas, NV', start: '2026-12-18', end: '2026-12-21' });
  assert.deepEqual(ok.dates, ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21']);
  assert.ok(validateCityTrip({ place: 'Las Vegas', start: '2026-12-18', end: '2026-12-21' }).error);
  assert.ok(validateCityTrip({ place: 'Las Vegas, NV', start: '2026-12-21', end: '2026-12-18' }).error);
  const url = buildCityTripShareUrl({ city: 'Las Vegas', state: 'NV', start: '2026-12-18', end: '2026-12-21' });
  assert.equal(url, '/hub/poker-near-me/roadtrip?tripCity=Las+Vegas%2C+NV&tripStart=2026-12-18&tripEnd=2026-12-21');
  const q = Object.fromEntries(new URLSearchParams(url.split('?')[1]));
  assert.deepEqual(readCityTripQuery(q), { place: 'Las Vegas, NV', start: '2026-12-18', end: '2026-12-21' });
  assert.equal(seriesOverlapsRange({ start_date: '2026-11-16', end_date: '2026-12-23' }, '2026-12-18', '2026-12-21'), true, 'a series already running counts');
  assert.equal(seriesOverlapsRange({ start_date: '2026-12-24', end_date: '2027-01-10' }, '2026-12-18', '2026-12-21'), false);
  assert.match(read('src/components/poker-near-me/MoreTabPanel.jsx'), /<CityTripPlanner /);
});

test('dead ends link only to existing pages, never to a redirecting URL', () => {
  const routes = Object.values(NEXT_STEP_ROUTES);
  assert.equal(routes.length, 4);
  const pageFor = {
    '/hub/club-arena': null, // served by the Club Arena client (Hetzner), not a pages/ file
    '/hub/training/category/cash': 'pages/hub/training/category/[categoryId].js',
    '/hub/training/category/mtt': 'pages/hub/training/category/[categoryId].js',
    '/hub/bankroll-manager': 'pages/hub/bankroll-manager.js',
  };
  for (const route of routes) {
    assert.ok(route in pageFor, `${route} is a known destination`);
    assert.doesNotMatch(route, /\/$/, 'no trailing slash (308 to the bare path)');
    assert.notEqual(route, '/hub/poker-near-me');
    assert.notEqual(route, '/hub/bankroll', '/hub/bankroll redirects to the bankroll manager');
    if (pageFor[route]) assert.ok(existsSync(pageFor[route]), `${pageFor[route]} exists`);
  }
  const empty = nextStepLinks({ kind: 'cash', context: 'empty' });
  assert.equal(empty.length, 3);
  assert.equal(empty[0].href, '/hub/club-arena');
  assert.equal(nextStepLinks({ kind: 'tournament', context: 'trip' })[0].href, '/hub/training/category/mtt');
  const surfaces = [
    'src/components/poker-near-me/GlobalSearchOverlay.jsx',
    'src/components/poker-near-me/LiveGamesFeed.jsx',
    'src/components/poker-near-me/DailyTournamentsTabPanel.jsx',
    'src/components/poker-near-me/CityTripPlanner.jsx',
  ];
  assert.equal(surfaces.length, 4);
  for (const file of surfaces) assert.match(read(file), /<DiscoveryNextSteps /, `${file} turns its empty state into next steps`);
});

test('global search runs daily tournaments, live catalog rows and zero-result recording', () => {
  const src = read('src/components/poker-near-me/GlobalSearchOverlay.jsx');
  assert.match(src, /result\.buyIn = parseBuyInBounds\(q\)/);
  assert.match(src, /\/api\/poker\/daily-tournaments\?\$\{qs\}/);
  assert.match(src, /readVenuePage\('\/api\/poker\/live-tables'\)/);
  assert.match(src, /recordSearchGap\(\{\s*surface: 'global-search'/);
  assert.doesNotMatch(src, /recordSearchGap\([^)]*userLocation/, 'coordinates never reach the gap record');
});

test('home operations are admin scoped and invitations require an explicit action', () => {
  const api = read('pages/api/admin/pnm-search-gaps.js');
  assert.match(api, /await authorize[^]*?return;[^]*?adm\.rpc\('hg_desk_ops'\)/);
  assert.match(api, /withAdminSecondFactor\(handler/);
  assert.match(api, /private, no-store/);
  const join = read('pages/hub/commander/home-games/join.js');
  assert.match(join, /history\.replaceState/);
  assert.match(join, /setState\('consent'\);return/);
  assert.match(join, /sessionStorage\.removeItem\('hg-entry-key'\)/);
  for(const file of ['src/components/home-games/HomeCommunity.jsx','pages/hub/commander/home-games/[id]/manage.js']) assert.ok(read(file).includes('<HomePlanner'));
});

test('venue weekend shortcuts follow the room date across midnight, DST and year boundaries', async () => {
  const {getLocalDateKey,nextGameDate}=await import('../src/lib/home-games/playerSchedule.mjs');
  const now=new Date('2026-12-18T03:00:00Z');
  assert.equal(nextGameDate(getLocalDateKey('Pacific/Honolulu',now),5),'2026-12-18');
  assert.equal(nextGameDate(getLocalDateKey('Asia/Tokyo',now),5),'2026-12-25');
  assert.equal(nextGameDate('2026-03-07',0),'2026-03-08');
  assert.equal(nextGameDate('2026-12-31',6),'2027-01-02');
  const roster=read('src/components/home-games/HomeRoster.jsx');
  assert.match(roster,/homeGameUrl\(\{club_code:result.code\}\)/);
  assert.match(roster,/invitation.hash=new URLSearchParams\(\{claim:result.key\}/);
});

test('hydrated invite history and repeated planner renders preserve privacy and unique controls',()=>{
  const join=read('pages/hub/commander/home-games/join.js');
  assert.match(join,/router\.isReady && router\.asPath\.includes\('#pass='\)/);
  assert.match(join,/router\.replace\(clean,undefined,\{shallow:true,scroll:false\}/);
  assert.match(join,/as:clean,url:clean/);
  assert.match(join,/\[router\.isReady,router\.asPath\]/);
  const planner=read('src/components/home-games/HomePlanner.jsx');
  assert.ok(planner.includes("<Arrival key={'arrival:'+game}"));
  assert.ok(planner.includes("<GameNotes key={'discussion:'+game}"));
});

test('night mode is reachable from the host and member views and reuses the authoritative actions',()=>{
  const group=read('src/components/home-games/HomeCommunity.jsx');
  const staff=read('pages/hub/commander/home-games/[id]/manage.js');
  const desk=read('src/components/home-games/GameDesk.jsx');
  assert.ok(staff.includes("activeTab==='night' && isGroupStaff && <GameDesk manage"));
  assert.ok(group.includes("tab==='tools' && <GameDesk"));
  for(const action of ['hg_game_desk','<HomeGameLineup','<HomeAnnouncement','<HomePlanner','cancel_home_game','/api/commander/home-games/events/','visibilitychange'])assert.ok(desk.includes(action));
  assert.ok(read('pages/hub/commander/home-games/join.js').includes("p_action:'referral_code'"));
});

test('Game Night uses current event and server acknowledgement before counting approvals and inviting players',()=>{
  const desk=read('src/components/home-games/GameDesk.jsx');
  for(const expected of ["r.game_id!==game.id","r.status==='pending'&&r.response==='yes'&&!r.is_confirmed",
    "action:'approve'","r?.id!==person.id","!r.is_confirmed","hg_continuity","<HomeTrust","listenToLineup(groupId",
    "audience:'return'","draft.gameId??gameId","row.floor?.matchingLayouts"]) assert.ok(desk.includes(expected),expected);
  assert.ok(!desk.includes("if(action==='commit')announce("),'Game Is On uses the deduplicated opt-in trigger');
  const planner=read('src/components/home-games/HomePlanner.jsx');
  assert.ok(planner.includes('listenToLineup(groupId')&&planner.includes('detach()'));
  const trust=read('src/components/home-games/HomeTrust.jsx');
  assert.ok(trust.includes("supabase.rpc('hg_trust'")&&trust.includes("data.left"));
});
