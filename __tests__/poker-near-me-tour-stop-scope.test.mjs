import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test as nodeTest, mock } from 'node:test';
import vm from 'node:vm';
import * as eventTruth from '../src/lib/poker-near-me/tourScheduleData.mjs';
import { databaseTourStops, tourScheduleSourceIdentity, tourStopIdentityKey } from '../src/lib/poker/tourSchedule.mjs';
import { tourCalendarToday } from '../src/lib/poker-near-me/tourStopCalendar.mjs';
import { decodeScrapedTournamentText, fetchAllRows } from '../src/lib/poker-near-me/dailyTournamentData.mjs';
import { serviceRoleKeyDoubleFor } from './helpers/service-role-key-double.mjs';

// The fixtures are dated (the summary stop runs 2026-12-01 to 2026-12-10), so the
// suite pins the clock it classifies against. Unpinned, the summary turned
// "current" on 2026-12-01 and every pull request failed this file.
// The pinned clock is on only while one of this file's tests runs. It was once
// switched on for the whole process at import time, which broke the next file
// to use fake timers when both were imported into one process.
const PINNED_NOW = Date.parse('2026-11-15T18:00:00Z');
function test(name, fn) {
  return nodeTest(name, async (t) => {
    mock.timers.enable({ apis: ['Date'], now: PINNED_NOW });
    try {
      await fn(t);
    } finally {
      mock.timers.reset();
    }
  });
}

const source = readFileSync(new URL('../pages/api/poker/tour-schedule.js', import.meta.url), 'utf8')
  .replace(/^import[\s\S]*?;\n/gm, '')
  .replace('export default async function handler', 'async function handler');
const summary = {
  id: 'source-summary', tour_code: 'TEST', stop_name: 'Confirmed festival',
  stop_venue: 'Confirmed room', stop_city: 'Las Vegas', stop_state: 'NV',
  event_name: 'Main Event', buy_in: 1700,
  start_date: '2026-12-01', stop_start_date: '2026-12-01', stop_end_date: '2026-12-10',
  data_quality: 'manual_research', source_url: 'https://official.example/schedule',
  scrape_timestamp: '2026-10-01T00:00:00Z',
  scrape_html_hash: 'phase7b-manual-research', notes: 'Stop-level placeholder row; events TBA',
};
async function request(rows, query = {}, failure = null, failAt = -1, liveTour = null) {
  let offset = 0;
  const chain = new Proxy({}, { get: (_target, property) => property === 'then'
    ? (resolve) => Promise.resolve({ data: rows.slice(offset, offset + 1000), error: offset === failAt ? { message: 'later-page failure' } : failure }).then(resolve)
    : property === 'range' ? (start) => { offset = start; return chain; }
    : () => chain });
  const registryQuery = {
    select() { return this; }, eq() { return this; }, maybeSingle() { return { data: liveTour, error: null }; },
  };
  const context = vm.createContext({
    // 2026-12-11 (security wave 2): the server-key resolver, as a configured server.
    ...serviceRoleKeyDoubleFor(),
    ...eventTruth, databaseTourStops, tourScheduleSourceIdentity, tourStopIdentityKey, tourCalendarToday,
    decodeScrapedTournamentText, fetchAllRows,
    createClient: () => ({ from: (table) => table === 'tour_source_registry' ? registryQuery : chain }),
    applyRateLimit: () => true, LIMITS: { read: {} }, reportApiError: () => {},
    tourRegistry: { tours: { TEST: { official_website: 'https://official.example' } } },
    process: { env: {} }, console: { warn: () => {} },
  });
  vm.runInContext(`${source}; this.handler = handler;`, context);
  const response = { setHeader() {}, status(value) { this.code = value; return this; }, json(body) { this.body = JSON.parse(JSON.stringify(body)); return this; } };
  await context.handler({ method: 'GET', query: { tour_code: 'TEST', ...query } }, response);
  return response;
}

test('sourced stop dates survive without fabricated event prices or games', async () => {
  const response = await request([summary], { all_stops: 'true' });
  assert.equal(response.code, 200);
  assert.equal(response.body.total_stops, 1);
  assert.equal(response.body.total_events, 0);
  assert.deepEqual(response.body.stops[0].events, []);
  assert.equal(response.body.stops[0].schedule_scope, 'stop_summary');
  assert.equal(response.body.stops[0].source_url, summary.source_url);
  assert.equal(JSON.stringify(response.body).includes('1700'), false);
  assert.equal((await request([summary])).body.total_events, 0);
});

test('concrete source-evidenced events retain real price while unknown game stays unknown', async () => {
  const row = { ...summary, notes: '', data_quality: 'scraped_verified',
    event_name: '$400 Event #2', event_number: 2, buy_in: 400,
    scrape_html_hash: 'a'.repeat(64), game_type: null };
  const response = await request([row]);
  assert.equal(response.body.total_events, 1);
  assert.equal(response.body.events[0].buy_in, 400);
  assert.equal(response.body.events[0].game_type, 'TBD');
});

test('source mismatch and failed database read never certify a stop', async () => {
  assert.equal((await request([{ ...summary, source_url: 'https://other.example/schedule' }], { all_stops: 'true' })).body.total_stops, 0);
  assert.equal((await request([], {}, { message: 'unavailable' })).code, 503);
});

test('classification reads beyond the first thousand and fails closed on a later-page error', async () => {
  const rows = [...Array(1000).fill({ ...summary, data_quality: 'stale' }), summary];
  assert.equal((await request(rows, { all_stops: 'true' })).body.total_stops, 1);
  assert.equal((await request(rows, { all_stops: 'true' }, null, 1000)).code, 503);
});

test('repeated names on different dates and overlapping stops are all retained', async () => {
  const rows = [summary, { ...summary, stop_start_date: '2027-12-01', start_date: '2027-12-01', stop_end_date: '2027-12-10' },
    { ...summary, stop_name: 'Concurrent festival', start_date: '2026-01-01', stop_start_date: '2026-01-01', stop_end_date: '2029-01-01' },
    { ...summary, stop_name: 'Another concurrent festival', start_date: '2026-01-01', stop_start_date: '2026-01-01', stop_end_date: '2029-01-01' }];
  const response = await request(rows, { all_stops: 'true' });
  assert.equal(response.body.total_stops, 4);
  assert.equal(response.body.stops.filter(stop => stop.stop_type === 'current').length, 2);
});

test('one physical stop combines punctuation variants without deleting its event or provenance', async () => {
  const event = { ...summary, id: 'event', stop_name: 'Confirmed festival - Main tour',
    stop_end_date: null, event_number: 1, event_name: 'Opening event',
    notes: '', data_quality: 'scraped_verified', scrape_html_hash: 'a'.repeat(64) };
  const sourceSummary = { ...summary, stop_name: 'Confirmed festival \u2014 Main tour',
    stop_end_date: summary.stop_start_date };
  const before = JSON.stringify([sourceSummary, event]);
  const response = await request([sourceSummary, event], { all_stops: 'true' });
  assert.equal(response.code, 200);
  assert.equal(response.body.total_stops, 1);
  assert.equal(response.body.total_events, 1);
  assert.equal(response.body.stops[0].events[0].id, 'event');
  assert.equal(response.body.stops[0].source_url, summary.source_url);
  assert.equal(JSON.stringify([sourceSummary, event]), before);
});

test('different physical ranges, venues and years are never deduplicated', async () => {
  const rows = [summary,
    { ...summary, stop_end_date: '2026-12-12' },
    { ...summary, stop_venue: 'Another room' },
    { ...summary, start_date: '2027-12-01', stop_start_date: '2027-12-01', stop_end_date: '2027-12-10' }];
  assert.equal((await request(rows, { all_stops: 'true' })).body.total_stops, 4);
});

test('new tour codes use the live source registry and the Wynn PDF is scoped to its three series', async () => {
  const pdf = 'https://cdn.wynnresorts.com/image/upload/v1757097329/visitwynn_pdfs_files/Poker/WPT/WPT_World_Championship_Schedule.pdf';
  for (const code of ['EASTERNPT', 'WPT', 'WPTPRIME', 'CLUBWPTG']) {
    const tour = { tour_code: code, official_website: code === 'EASTERNPT' ? 'https://www.easternpokertour.com' : 'https://www.worldpokertour.com' };
    const url = code === 'EASTERNPT' ? tour.official_website + '/announcements' : pdf;
    const response = await request([{ ...summary, tour_code: code, source_url: url }], { tour_code: code, all_stops: 'true' }, null, -1, tour);
    assert.equal(response.body.stops[0].source_url, url);
  }
  assert.equal(databaseTourStops([{ ...summary, source_url: pdf }], [{ tour_code: 'TEST' }]).length, 0);
  assert.equal(databaseTourStops([{ ...summary, tour_code: 'WPT', source_url: pdf + '.other' }], [{ tour_code: 'WPT' }]).length, 0);
});

test('Wynn rules require exact championship, venue, full dates and scoped CDN path', async () => {
  const source_url = 'https://cdn.wynnresorts.com/image/upload/v1750864036/visitwynn_pdfs_files/Poker/WPT/WPT_World_Championship_Structures.pdf';
  for (const [tour_code, stop_name] of [['CLUBWPTG','Super Gold Million Mystery Bounty'],['WPTPRIME','WPT Prime Championship']]) {
    const tour = {tour_code, official_website:'https://www.worldpokertour.com'};
    const event = {...summary, tour_code, stop_name, source_url, stop_venue:'Wynn Las Vegas', stop_city:'Las Vegas', stop_state:'NV'};
    assert.equal((await request([event],{tour_code,all_stops:'true'},null,-1,tour)).body.stops[0].source_url,source_url);
    for (const patch of [{stop_name:'Other Series'}, {stop_venue:'Other Room'}, {stop_end_date:null},
      {source_url:source_url+'.other'}, {source_url:source_url.replace('cdn.wynnresorts.com','foreign.test')}]) {
      assert.deepEqual(databaseTourStops([{...event,...patch}],[tour]),[]);
    }
  }
  const article = 'https://www.worldpokertour.com/article/everything-you-need-to-know-about-the-clubwpt-gold-5m-freeroll/';
  assert.deepEqual(databaseTourStops([{...summary, tour_code:'CLUBWPTG', source_url:article, data_quality:'scraped_inferred',
    scrape_script:'tour_stealth_scraper.py',scrape_html_hash:'a'.repeat(64)}],[{tour_code:'CLUBWPTG',official_website:'https://www.worldpokertour.com'}]),[]);
});
