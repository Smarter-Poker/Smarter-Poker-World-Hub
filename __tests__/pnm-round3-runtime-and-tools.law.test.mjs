/**
 * Hardening law: Poker Near Me Round 3 runtime API handler integration,
 * tournament value / late-reg intelligence, offline casino cache, modular
 * venue query helpers, calendar-feed ICS builder, geo-intent game aliases,
 * and ecosystem bridges (2026-12-02).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  computeEntriesToCover,
  computeStartingStackBBs,
  parseTimeToMinutes,
  describeLateRegWindow,
  describeVenueVisitorRules,
  buildVenueNavigationLinks,
} from '../src/lib/poker-near-me/tournamentValue.mjs';
import {
  resolveStateAbbrev,
  calculateDistance,
  computeCharitySchedule,
  capVenues,
} from '../src/lib/poker-near-me/venueQueryHelpers.mjs';
import {
  writePnmOfflineCache,
  readPnmOfflineCache,
  clearPnmOfflineCache,
} from '../src/lib/poker-near-me/offlineCache.js';
import * as calendarExport from '../src/lib/poker-near-me/calendarExport.mjs';
import * as dailyTournamentData from '../src/lib/poker-near-me/dailyTournamentData.mjs';
import * as tournamentValue from '../src/lib/poker-near-me/tournamentValue.mjs';
import * as commanderTournamentDisplay from '../src/lib/poker-near-me/commanderTournamentDisplay.mjs';
import { serviceRoleKeyDoubleFor, isServiceRoleKeySpecifier } from './helpers/service-role-key-double.mjs';
// 2026-12-11 (security wave 2): routes resolve their server key through src/lib/server/serviceRoleKey.js;
// these suites run as a configured server.
const SERVICE_ROLE_KEY_DOUBLE = serviceRoleKeyDoubleFor();


const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

async function loadCalendarFeedModule(mockSupabaseClient) {
  const source = read('pages/api/poker/calendar-feed.js');
  const mod = new vm.SourceTextModule(source, { identifier: 'calendar-feed.js' });
  await mod.link(async (specifier) => {
    if (specifier === 'node:crypto' || specifier === 'crypto') {
      return new vm.SyntheticModule(['default', ...Object.keys(crypto)], function () {
        this.setExport('default', crypto);
        for (const [k, v] of Object.entries(crypto)) this.setExport(k, v);
      });
    }
    if (specifier.includes('supabaseServerClient')) {
      const m = new vm.SyntheticModule(['createClient'], function () {
        this.setExport('createClient', () => mockSupabaseClient);
      });
      return m;
    }
    if (specifier.includes('apiRateLimit')) {
      const m = new vm.SyntheticModule(['applyRateLimit'], function () {
        this.setExport('applyRateLimit', () => true);
      });
      return m;
    }
    if (/\/(?:calendarSchedule|listedRooms|pnmToday)\.mjs$/.test(specifier)) {
      const module = await import('../src/lib/poker-near-me/' + specifier.split('/').pop());
      return new vm.SyntheticModule(Object.keys(module), function () {
        for (const [k,v] of Object.entries(module)) this.setExport(k,v);
      });
    }
    if (specifier.includes('calendarExport')) {
      return new vm.SyntheticModule(Object.keys(calendarExport), function () {
        for (const [k, v] of Object.entries(calendarExport)) this.setExport(k, v);
      });
    }
    if (specifier.includes('commanderTournamentDisplay')) {
      return new vm.SyntheticModule(Object.keys(commanderTournamentDisplay), function () {
        for (const [k, v] of Object.entries(commanderTournamentDisplay)) this.setExport(k, v);
      });
    }
    if (specifier.includes('dailyTournamentData')) {
      return new vm.SyntheticModule(Object.keys(dailyTournamentData), function () {
        for (const [k, v] of Object.entries(dailyTournamentData)) this.setExport(k, v);
      });
    }
    if (specifier.includes('tournamentValue')) {
      return new vm.SyntheticModule(Object.keys(tournamentValue), function () {
        for (const [k, v] of Object.entries(tournamentValue)) this.setExport(k, v);
      });
    }
    if (specifier.includes('seriesRouteIdentity')) {
      const seriesRouteIdentity = await import('../src/lib/poker-near-me/seriesRouteIdentity.mjs');
      return new vm.SyntheticModule(Object.keys(seriesRouteIdentity), function () {
        for (const [k, v] of Object.entries(seriesRouteIdentity)) this.setExport(k, v);
      });
    }
    if (specifier.includes('commanderTournamentBridge')) {
      const commanderTournamentBridge = await import('../src/lib/poker-near-me/commanderTournamentBridge.mjs');
      return new vm.SyntheticModule(Object.keys(commanderTournamentBridge), function () {
        for (const [k, v] of Object.entries(commanderTournamentBridge)) this.setExport(k, v);
      });
    }
    if (isServiceRoleKeySpecifier(specifier)) {
      return new vm.SyntheticModule(Object.keys(SERVICE_ROLE_KEY_DOUBLE), function () {
        for (const [k, v] of Object.entries(SERVICE_ROLE_KEY_DOUBLE)) this.setExport(k, v);
      });
    }
    throw new Error(`Unexpected specifier: ${specifier}`);
  });
  await mod.evaluate();
  return mod.namespace;
}

function createMockRes() {
  const headers = {};
  let statusCode = 200;
  let body = null;
  return {
    headersSent: false,
    setHeader(k, v) { headers[String(k).toLowerCase()] = v; },
    getHeader(k) { return headers[String(k).toLowerCase()]; },
    status(code) { statusCode = code; return this; },
    json(payload) { body = payload; this.headersSent = true; return this; },
    send(payload) { body = payload; this.headersSent = true; return this; },
    end() { this.headersSent = true; return this; },
    get _status() { return statusCode; },
    get _body() { return body; },
    get _headers() { return headers; },
  };
}

test('tournamentValue helpers compute entries-to-cover, BB depth, late-reg window, visitor rules, and nav links', () => {
  const cover = computeEntriesToCover(25000, 200);
  assert.equal(cover.entries, 125);
  assert.equal(cover.label, '125 Entries To Cover');
  assert.equal(computeEntriesToCover(0, 200), null);

  const depth = computeStartingStackBBs('40,000', 200);
  assert.equal(depth.bbs, 200);
  assert.equal(depth.depth, 'Deepstack');
  assert.equal(depth.label, '200 BB Start');

  assert.equal(parseTimeToMinutes('7:30 PM'), 19 * 60 + 30);
  assert.equal(parseTimeToMinutes('12:00 AM'), 0);
  assert.equal(parseTimeToMinutes('14:15'), 14 * 60 + 15);

  // 19:00 America/New_York on 2026-12-02 -> 2026-12-03T00:00:00Z
  const nowUtc = new Date('2026-12-03T00:00:00Z');
  const soon = describeLateRegWindow({ start_time: '8:00 PM', event_date: '2026-12-02' }, 'America/New_York', nowUtc);
  assert.equal(soon.status, 'starting_soon');
  assert.equal(soon.label, 'Starts In 1h 0m');

  const openReg = describeLateRegWindow(
    { start_time: '6:30 PM', event_date: '2026-12-02', late_reg_levels: 6, blind_levels: '20 min' },
    'America/New_York',
    nowUtc,
  );
  assert.equal(openReg.status, 'late_reg_open');
  assert.equal(openReg.minutesRemaining, 90);
  assert.equal(openReg.label, 'Late Reg Open · 1h 30m Left');

  const txClub = describeVenueVisitorRules({ venue_type: 'poker_club', state: 'TX' });
  assert.equal(txClub.badge, 'Texas Social Card Club');
  assert.doesNotMatch(txClub.detail, /—/);

  const nav = buildVenueNavigationLinks({ name: 'Bellagio', latitude: 36.1126, longitude: -115.1767 });
  assert.match(nav.googleMaps, /36\.1126,-115\.1767/);
  assert.match(nav.waze, /waze\.com/);
  assert.match(nav.uber, /m\.uber\.com/);
});

test('venueQueryHelpers preserve state lookup, Haversine distance, charity schedule, and capVenues', () => {
  assert.equal(resolveStateAbbrev('Texas'), 'TX');
  assert.equal(resolveStateAbbrev('nv'), 'NV');
  assert.equal(resolveStateAbbrev('NotAState'), null);

  const distKm = calculateDistance(36.1126, -115.1767, 36.1126, -115.1767);
  assert.equal(distKm, 0);

  const charity = computeCharitySchedule({
    monday: { open: true, location: 'Elks Lodge', start_time: '2:00 PM', buy_in: 100 },
    tuesday: { open: true, location: 'Elks Lodge', start_time: '2:00 PM', buy_in: 100 },
    wednesday: { open: true, location: 'Elks Lodge', start_time: '2:00 PM', buy_in: 100 },
    thursday: { open: true, location: 'Elks Lodge', start_time: '2:00 PM', buy_in: 100 },
    friday: { open: true, location: 'Elks Lodge', start_time: '2:00 PM', buy_in: 100 },
    saturday: { open: true, location: 'Elks Lodge', start_time: '2:00 PM', buy_in: 100 },
    sunday: { open: true, location: 'Elks Lodge', start_time: '2:00 PM', buy_in: 100 },
  });
  assert.equal(charity.isOpenToday, true);
  assert.equal(charity.todayLocation, 'Elks Lodge');

  const rows = [
    { id: 1 }, { id: 2 }, { id: 3 },
    { id: 's1', _merged_social: true }, { id: 's2', _merged_social: true }, { id: 's3', _merged_social: true },
  ];
  const capped = capVenues(rows, 2);
  assert.equal(capped.filter((r) => !r._merged_social).length, 2);
  assert.equal(capped.filter((r) => r._merged_social).length, 1);
});

test('calendar-feed builds valid RFC 5545 ICS and fails closed on invalid input', async () => {
  const { buildVenueTournamentsIcs, default: calendarFeedHandler } = await loadCalendarFeedModule({});
  const ics = buildVenueTournamentsIcs({
    calendarName: 'Bellagio, NV Poker Schedule',
    venuesById: new Map([[2499, { id: 2499, name: 'Bellagio Poker Room', address: '3600 S Las Vegas Blvd', city: 'Las Vegas', state: 'NV', timezone: 'America/Los_Angeles' }]]),
    tournaments: [{
      id: 99,
      venue_id: 2499,
      event_date: '2026-12-05',
      start_time: '11:00 AM',
      buy_in: 200,
      guaranteed: 10000,
      tournament_name: 'Daily Deepstack',
    }],
  });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;TZID=America\/Los_Angeles:20261205T110000/);
  assert.match(ics, /X-WR-CALNAME:Bellagio\\, NV Poker Schedule/);
  assert.match(ics, /END:VCALENDAR\r\n$/);

  const badReq = { method: 'GET', query: { venue_id: 'not-a-number' }, headers: {}, socket: { remoteAddress: '127.0.0.1' } };
  const badRes = createMockRes();
  await calendarFeedHandler(badReq, badRes);
  assert.equal(badRes._status, 400);
  assert.equal(badRes._headers['cache-control'], 'private, no-store');

  const postReq = { method: 'POST', query: {}, headers: {}, socket: { remoteAddress: '127.0.0.1' } };
  const postRes = createMockRes();
  await calendarFeedHandler(postReq, postRes);
  assert.equal(postRes._status, 405);
});

test('calendar-feed rejects invalid date ranges and >12 venue_ids fail-closed', async () => {
  const { default: calendarFeedHandler } = await loadCalendarFeedModule({});
  const badDateReq = { method: 'GET', query: { venue_id: '1828', start: '12/02/2026' }, headers: {}, socket: { remoteAddress: '127.0.0.1' } };
  const badDateRes = createMockRes();
  await calendarFeedHandler(badDateReq, badDateRes);
  assert.equal(badDateRes._status, 400);
  assert.equal(badDateRes._headers['cache-control'], 'private, no-store');

  const tooManyReq = { method: 'GET', query: { venue_ids: '1,2,3,4,5,6,7,8,9,10,11,12,13' }, headers: {}, socket: { remoteAddress: '127.0.0.1' } };
  const tooManyRes = createMockRes();
  await calendarFeedHandler(tooManyReq, tooManyRes);
  assert.equal(tooManyRes._status, 400);
});

test('offlineCache handles SSR safely when window is undefined', () => {
  assert.equal(writePnmOfflineCache('test', { ok: true }), false);
  assert.equal(readPnmOfflineCache('test'), null);
  assert.doesNotThrow(() => clearPnmOfflineCache('test'));
});

test('Round 3 ecosystem bridges, aliases, and Past Editions stay wired in source', () => {
  const gamesPage = read('pages/hub/poker-near-me/in/[state]/games/[game].js');
  assert.match(gamesPage, /GAME_SLUG_ALIASES/);
  assert.match(gamesPage, /'pot-limit-omaha': 'plo'/);

  const venueCompare = read('src/components/poker-near-me/VenueCompare.jsx');
  assert.match(venueCompare, /initialSelectedIds = \[\]/);

  const favPanel = read('src/components/poker-near-me/FavoritesTabPanel.jsx');
  assert.match(favPanel, /poker-near-me\/compare\?venues=/);

  const pnmTab = read('pages/hub/poker-near-me/[pnmTab].js');
  assert.match(pnmTab, /checkinCounts=\{checkinCounts\}/);

  const bankroll = read('pages/hub/bankroll-manager.js');
  assert.match(bankroll, /router\.query\.venue_name/);

  const dailyPanel = read('src/components/poker-near-me/DailyTournamentsTabPanel.jsx');
  assert.match(dailyPanel, /computeEntriesToCover/);
  assert.match(dailyPanel, /Log Entry/);

  const tripPlanner = read('src/components/poker-near-me/CityTripPlanner.jsx');
  assert.match(tripPlanner, /\/api\/poker\/calendar-feed\?venue_ids=/);

  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(read('src/components/poker-near-me/VenueWarmupAndSessionCard.jsx'), /Start Cash Session/);
  assert.doesNotMatch(venuePage, /Start Cash Session/, 'one button, not two');
  assert.match(venuePage, /Subscribe Schedule \(ICS\)/);
  assert.match(venuePage, /describeVenueVisitorRules/);
  assert.match(venuePage, /writePnmOfflineCache/);

  const tourPage = read('pages/hub/tours/[code].js');
  assert.match(tourPage, /Past Editions/);
});

test('public subscriptions bind the exact selection, local weekday, cancellations and revalidation to returned events', async () => {
  const venue = {id:31, name:'Phoenix Room', venue_type:'casino', is_active:true, commander_enabled:true,
    state:'AZ', address:'Main Street', timezone:'America/Phoenix'};
  const hidden = {...venue, id:33, venue_type:'home_group', address:'Secret Street', home_group_id:71};
  const row = {id:'200',venue_id:31,event_date:'2099-01-01',start_time:'11:15 AM',day_of_week:'Daily',
    tournament_name:'First Event',data_quality:'manual_research',is_active:true};
  const cancelled = {id:'900',venue_id:31,scheduled_start:'2099-01-01T22:15:00Z',updated_at:'2098-12-25T02:15:00Z'};
  const db = {from(table){
    let cancellation = false, broadcast = false;
    return {
      select(){return this;},in(){return this;},or(){return this;},order(){return this;},limit(){return this;},
      range(){return this;},gte(){return this;},lte(){return this;},not(){return this;},is(){return this;},
      eq(field,value){
        if (field==='status' && value==='cancelled') cancellation=true;
        if (field==='broadcast_to_smarter' && value===true) broadcast=true;
        return this;
      },
      then(resolve, reject){
        if (table==='poker_venues') return resolve({data:[venue,hidden]});
        if (table==='commander_tournaments') {
          if (cancellation && !broadcast) return reject(new Error('Missing public broadcast boundary'));
          return resolve({data:cancellation ? [cancelled,{...cancelled,id:'999',settings:{is_test_data:true}}] : []});
        }
        if (table==='venue_daily_tournaments') return resolve({data:[row,{...row,venue_id:33,id:'712',tournament_name:'Private Game'},
          {...row,id:'201',tournament_name:'Another Event'},{...row,id:'202',event_date:'2020-01-01',tournament_name:'Expired'}]});
        return reject(new Error('Unexpected calendar table ' + table));
      },
    };
  }};
  const {default:handler}=await loadCalendarFeedModule(db);
  async function get(query, tag) {
    const res=createMockRes();
    await handler({method:'GET',query,headers:{'if-none-match':tag}},res);
    return res;
  }
  const selected={venue_ids:'31,33',day:'all',tournament_ids:'200~2099-01-01,cmd_900~2099-01-01'};
  const initial=await get(selected);
  assert.equal(initial._status,200);
  assert.equal(initial._body.match(/BEGIN:VEVENT/g).length,2);
  assert.match(initial._body,/UID:pnm-vdt-cmd_900@smarter.poker/);
  assert.match(initial._body,/LAST-MODIFIED:20981225T021500Z\r\nSTATUS:CANCELLED/);
  assert.match(initial._body,/DTSTART;TZID=America\/Phoenix:20990101T111500/);
  assert.doesNotMatch(initial._body,/Secret Street|Private Game|Another Event|Expired|cmd_999|\/register/);
  assert.equal((await get(selected,initial._headers.etag))._status,304);
  venue.address='Moved Room';
  const moved = await get(selected,initial._headers.etag);
  assert.equal(moved._status,200);
  assert.match(moved._body,/Moved Room/);
  row.event_date='2099-01-02';
  const changed = await get(selected,moved._headers.etag);
  assert.match(changed._body,/UID:pnm-vdt-200@smarter.poker/);
  assert.match(changed._body,/DTSTART;TZID=America\/Phoenix:20990102T111500/);
  assert.doesNotMatch((await get({venue_id:'31',day:'Monday'}))._body,/BEGIN:VEVENT/);
  assert.equal((await get({...selected,tournament_ids:'bad'}))._status,400);
  assert.equal((await get({...selected,day:['Friday','Monday']}))._status,400);
  assert.equal((await get({venue_id:'31',event_ids:'1'}))._status,400);
  assert.equal((await get({...selected,series_ids:'54'}))._status,400);
});
