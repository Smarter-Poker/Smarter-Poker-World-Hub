/**
 * Round 6 Complete Build, Fix & Enhancement Hardening Law Guard
 *
 * Covers every Wave A, Wave B, and Wave C deliverable across Poker Near Me:
 *  Wave A: 100% live-table aliases, rich tournament fields, markdown ingestion fixes,
 *          compact + ETag daily-tournaments, directory hygiene analyzer & admin API,
 *          collector rich-field merge & null-safe upsert, Canadian STATE_TZ, canary #9.
 *  Wave B: Smart Search minGuaranteed/openNow/open24h wiring, Next-Starting Event Banner,
 *          calendar-feed ETag + webcal:// Live Feed subscribe, Map Area bbox live-tables
 *          hydration, TournamentAlerts server pref hydration fix, Venue Detail whos-here
 *          Bearer auth fix, Check-In -> Log Session Bankroll link, offline cache enrichment.
 *  Wave C: Operator Triage/Hygiene/Gaps console (/admin/venue-reports), VenueTrustBreakdown,
 *          search-telemetry -> pnm_record_search_gap persistence, venue embed ?theme & ?view +
 *          Embed Customizer, series embed (/embed/series/[id]) + Copy Embed button,
 *          dynamic corridor OG card (/api/og/corridor-card) + corridor title/ogImage fix.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { analyzeDirectoryHygiene } from '../src/lib/poker-near-me/directoryHygiene.mjs';
import { findNextStartingTournament, buildWebcalFeedUrl } from '../src/lib/poker-near-me/tournamentValue.mjs';
import { filterDailyTournamentRows } from '../src/lib/poker-near-me/discoverySearch.mjs';
import { renderVenueMarkdown, renderSeriesMarkdown } from '../src/lib/seo/markdownIngestion.mjs';
import { normalizeVenueName } from '../src/lib/poker-near-me/venueMatching.js';
import { groupVenueDailyTournamentRows } from '../src/lib/poker-near-me/dailyTournamentData.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Wave A1: venueMatching resolves Shuffle 214 and SA Card House aliases', () => {
  assert.equal(normalizeVenueName('Shuffle 214'), normalizeVenueName('Dallas Poker Room'));
  assert.equal(normalizeVenueName('Shuffle 214 Dallas'), normalizeVenueName('Dallas Poker Room'));
  assert.equal(normalizeVenueName('SA Card House'), normalizeVenueName('SA Poker Club'));
  assert.equal(normalizeVenueName('SA Card House San Antonio'), normalizeVenueName('SA Poker Club'));
});

test('Wave A2: groupVenueDailyTournamentRows preserves rich tournament structure fields', () => {
  const nowIso = '2026-12-02T12:00:00Z';
  const grouped = groupVenueDailyTournamentRows(
    [
      {
        id: 1,
        venue_id: 1828,
        day_of_week: 'Daily',
        event_date: '2026-12-03',
        start_time: '7:00 PM',
        buy_in: 120,
        guaranteed: 5000,
        starting_stack: 25000,
        level_duration_minutes: 20,
        late_registration: 'Level 8',
        structure_sheet_url: 'https://smarter.poker/structures/daily.pdf',
        bounty_amount: 25,
        number_of_levels: 18,
        max_entries: 180,
        tournament_name: 'Nightly Deepstack',
        source_url: 'https://www.pokeratlas.com/poker-room/lodge/tournaments',
        is_active: true,
        data_quality: 'scraped_verified',
        last_scraped: nowIso,
      },
    ],
    Date.parse(nowIso)
  );
  assert.equal(grouped.length, 1);
  const row = grouped[0].schedules[0];
  assert.equal(row.level_duration_minutes, 20);
  assert.equal(row.late_registration, 'Level 8');
  assert.equal(row.structure_sheet_url, 'https://smarter.poker/structures/daily.pdf');
  assert.equal(row.bounty_amount, 25);
  assert.equal(row.number_of_levels, 18);
  assert.equal(row.max_entries, 180);
});

test('Wave A3: markdownIngestion renders real buy_in/guaranteed and camelCase series schedules', () => {
  const venueMd = renderVenueMarkdown({
    id: 1828,
    name: 'Test Poker Room',
    city: 'Austin',
    state: 'TX',
    games_offered: [],
    stakes_cash: ['1/3 NLH', '2/5 NLH'],
    daily_tournaments: [
      {
        schedules: [
          {
            day_of_week: 'Friday',
            start_time: '7:00 PM',
            tournament_name: 'Friday Freezeout',
            buy_in: 200,
            guaranteed: 15000,
            starting_stack: 30000,
            structure_speed: 'Deepstack',
          },
        ],
      },
    ],
  });
  assert.match(venueMd, /\$200/);
  assert.match(venueMd, /\$15,000 GTD/);
  assert.match(venueMd, /1\/3 NLH, 2\/5 NLH/);
  assert.doesNotMatch(venueMd, /Games Offered:\s*$/m);

  const seriesMd = renderSeriesMarkdown({
    name: 'Spring Poker Classic',
    venueName: 'Bellagio Poker Room',
    location: 'Las Vegas, NV',
    startDate: '2026-05-01',
    endDate: '2026-05-15',
    mainEventBuyin: 3500,
    mainEventGuaranteed: 2000000,
    totalEvents: 24,
    events: [
      { number: '1', name: 'Opening NLH', startDate: '2026-05-01', buyin: 600, guarantee: 250000 },
    ],
  });
  assert.match(seriesMd, /\$3,500/);
  assert.match(seriesMd, /\$2,000,000/);
  assert.match(seriesMd, /## Event Schedule/);
  assert.match(seriesMd, /Opening NLH/);
});

test('Wave A4 & A5: directoryHygiene detects coordinate collisions, stale rooms, and bad URLs', () => {
  const nowMs = Date.parse('2026-12-02T12:00:00Z');
  const report = analyzeDirectoryHygiene(
    [
      {
        id: 1,
        name: 'Room Alpha',
        city: 'Austin',
        state: 'TX',
        latitude: 30.2672,
        longitude: -97.7431,
        website: 'javascript:alert(1)',
        schedule_last_scraped_at: '2026-09-01T00:00:00Z',
        hours: '',
        phone: '',
        games_offered: [],
        stakes_cash: [],
      },
      {
        id: 2,
        name: 'Room Beta Duplicate Pin',
        city: 'Austin',
        state: 'TX',
        latitude: 30.2673,
        longitude: -97.7431,
        website: 'https://roombeta.example.com',
        schedule_last_scraped_at: '2026-12-01T00:00:00Z',
        hours: '24/7',
        phone: '512-555-0199',
        games_offered: ['NLH'],
        stakes_cash: ['1/3'],
      },
    ],
    { nowMs }
  );
  assert.equal(report.total_rooms, 2);
  assert.equal(report.counts.coordinate_collisions, 1);
  assert.equal(report.counts.stale_rooms, 1);
  assert.equal(report.counts.invalid_website, 1);
  assert.equal(report.counts.missing_hours, 1);
  assert.equal(report.counts.missing_phone, 1);
  assert.equal(report.counts.missing_games, 1);
  assert.equal(report.counts.missing_stakes, 1);
});

test('Wave A4 & A6-A9: API compact/ETag, directory-hygiene API, collector rich merge, CA STATE_TZ, canary #9', () => {
  const dtApi = read('pages/api/poker/daily-tournaments.js');
  assert.match(dtApi, /compact/);
  assert.match(dtApi, /ETag/);
  assert.match(dtApi, /304/);

  const hygieneApi = read('pages/api/admin/directory-hygiene.js');
  assert.match(hygieneApi, /analyzeDirectoryHygiene/);
  assert.match(hygieneApi, /private, no-store/);
  assert.match(hygieneApi, /is_admin/);

  const daemon = read('scripts/tournament-schedule-daemon.py');
  assert.match(daemon, /def merge_pa_next_data_rich_fields/);
  assert.match(daemon, /_PRESERVABLE_RICH_COLUMNS/);

  const seriesScraper = read('scripts/poker_series_scraper.py');
  assert.match(seriesScraper, /"ON":\s*"America\/Toronto"/);
  assert.match(seriesScraper, /"BC":\s*"America\/Vancouver"/);

  const canary = read('scripts/pnm_live_canary.py');
  assert.match(canary, /major_market_tournaments/);
});

test('Wave B1-B6: minGuaranteed filter, next-starting helper, webcal helper, map hydration, alerts fix, whos-here auth', () => {
  const filtered = filterDailyTournamentRows(
    [
      { id: 1, tournament_name: 'Small', buy_in: 100, guaranteed: 2000 },
      { id: 2, tournament_name: 'Big GTD', buy_in: 200, guaranteed: 25000 },
      { id: 3, tournament_name: 'No GTD', buy_in: 150, guaranteed: null },
    ],
    { minGuaranteed: 10000 }
  );
  assert.equal(filtered.matches.length, 1);
  assert.equal(filtered.matches[0].id, 2);
  assert.equal(filtered.unknown, 1);

  const next = findNextStartingTournament(
    [
      { id: 'late', day_of_week: 'Daily', start_time: '11:00 PM', tournament_name: 'Late Night', buy_in: 100 },
      { id: 'soon', day_of_week: 'Daily', start_time: '2:00 PM', tournament_name: 'Afternoon Deep', buy_in: 200 },
    ],
    'America/New_York',
    new Date('2026-12-02T17:00:00Z') // 12:00 PM EST
  );
  assert.equal(next?.tournament?.id, 'soon');
  assert.equal(next?.minutesRemaining, 120);

  assert.equal(
    buildWebcalFeedUrl('/api/poker/calendar-feed?venue_id=1828'),
    'webcal://smarter.poker/api/poker/calendar-feed?venue_id=1828'
  );

  const search = read('src/components/poker-near-me/GlobalSearchOverlay.jsx');
  assert.match(search, /minGuaranteed/);
  assert.match(search, /openNow/);
  assert.match(search, /open24h/);

  const calApi = read('pages/api/poker/calendar-feed.js');
  assert.match(calApi, /ETag/);
  assert.match(calApi, /304/);

  const trip = read('src/components/poker-near-me/CityTripPlanner.jsx');
  assert.match(trip, /buildWebcalFeedUrl/);
  assert.match(trip, /Subscribe Live Feed/);

  const mapPanel = read('src/components/poker-near-me/VenueMapPanel.jsx');
  assert.match(mapPanel, /\/api\/poker\/live-tables\?/);
  assert.match(mapPanel, /bbox/);

  const alerts = read('src/components/poker-near-me/TournamentAlerts.jsx');
  assert.match(alerts, /json\?\.prefs \|\| json\?\.preferences/);

  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /NextStartingEventBanner/);
  assert.match(venuePage, /VenueTrustBreakdown/);
  assert.match(venuePage, /Log Session/);
  const whosHereFetches = venuePage.match(/fetch\('\/api\/poker\/checkins\/whos-here\?venue_id='[\s\S]{0,180}?\}\s*\)/g) || [];
  assert.ok(whosHereFetches.length >= 2, 'expected both whos-here live refreshes');
  for (const call of whosHereFetches) {
    assert.match(call, /Authorization/, 'every whos-here refresh must send Bearer auth');
  }
});

test('Wave C1-C6: Admin Console, Trust Breakdown, Telemetry Gap Persistence, Embeds, and Corridor OG Cards', () => {
  const adminPage = read('pages/admin/venue-reports.js');
  assert.match(adminPage, /\/api\/admin\/venue-reports/);
  assert.match(adminPage, /\/api\/admin\/directory-hygiene/);
  assert.match(adminPage, /\/api\/admin\/pnm-search-gaps/);
  assert.match(adminPage, /\/auth\/mfa\?next=\/admin\/venue-reports/);
  assert.doesNotMatch(adminPage, /from ['"](?:lucide-react|react-icons)/);
  assert.doesNotMatch(adminPage, /[↻✓✗◆]/u);

  const telemetry = read('pages/api/poker/search-telemetry.js');
  assert.match(telemetry, /pnm_record_search_gap/);
  assert.match(telemetry, /normalizeSearchGap/);

  const venueEmbed = read('pages/embed/poker-venue/[slug].js');
  assert.match(venueEmbed, /pnm-embed-theme-light/);
  assert.match(venueEmbed, /initialView/);

  const statsBadge = read('src/components/poker-near-me/VenuePersonalStatsBadge.jsx');
  assert.doesNotMatch(statsBadge, /Subscribe Calendar/, 'the room page has one calendar button, the menu');
  assert.match(statsBadge, /Venue Embed Customizer/);

  const seriesEmbed = read('pages/embed/series/[id].js');
  assert.match(seriesEmbed, /fetchSeries/);
  assert.match(seriesEmbed, /pnm-series-embed-light/);
  assert.match(seriesEmbed, /Powered By Smarter\.Poker/);

  const seriesDetail = read('pages/hub/series/[id].js');
  assert.match(seriesDetail, /Copy Embed Widget/);
  assert.match(seriesDetail, /\/embed\/series\//);

  const corridorOg = read('pages/api/og/corridor-card.js');
  assert.match(corridorOg, /runtime:\s*'edge'/);
  assert.match(corridorOg, /ImageResponse/);

  const corridorPage = read('pages/poker-rooms/corridors/[slug].js');
  assert.match(corridorPage, /\/api\/og\/corridor-card\?title=/);
  assert.match(corridorPage, /corridor\.shortTitle\} - Live Poker Travel Corridor/);
});

test('the admin queue uses the same public hour rules and never counts partial coordinates or generic updates as evidence', () => {
  const nowMs = Date.parse('2026-12-29T12:00Z');
  const row = {id:1, name:'Venue', schedule_last_scraped_at:null, last_scraped:'2026-12-29T11:00Z',
    hours_weekday:'24/7', longitude:-87,latitude:null, logo_url:'  ',scrape_status:'regional_checked'};
  const report = analyzeDirectoryHygiene([row, {...row,id:2,latitude:'',scrape_status:'error',
    hours_weekday:'2pm - 2:59pm',schedule_last_scraped_at:'2027-01-01T00:00Z'}],{nowMs});
  assert.equal(report.counts.coordinate_collisions,0);
  for (const check of ['missing_hours','missing_pin','missing_logo','unknown_schedule']) assert.equal(report.counts[check],2);
  assert.equal(report.counts.regional_only,1);
  assert.equal(report.counts.read_errors,1);
  assert.deepEqual(report.review.map(x=>x.id),[1,2]);
  const full = analyzeDirectoryHygiene(Array.from({length:45},(_,id)=>({...row,id,latitude:42,
    schedule_last_scraped_at:'2026-08-01T00:00Z'})),{nowMs});
  assert.equal(full.stale_rooms.length,45);
  assert.equal(full.review.length,45);
  const ui = read('pages/admin/venue-reports.js');
  assert.doesNotMatch(ui,/hygiene\.samples/);
  assert.match(ui,/hygiene\.coordinate_collisions\.map/);
  assert.match(ui,/hygiene\.stale_rooms\.map/);
  assert.match(ui,/room\.issues\.includes/);
  assert.match(read('pages/api/poker/scraper-health.js'),/!reliableVenueHours\(v\)/);
});
