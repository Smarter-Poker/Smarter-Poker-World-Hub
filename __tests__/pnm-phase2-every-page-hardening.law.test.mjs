import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 2 Wave 1: shared poker APIs emit weak ETag / 304 / Vary: Accept-Encoding and compact payloads', () => {
  const etagRoutes = [
    'pages/api/poker/events-calendar.js',
    'pages/api/poker/series.js',
    'pages/api/poker/tours.js',
    'pages/api/poker/tour-schedule.js',
    'pages/api/poker/live-tables.js',
    'pages/api/poker/series-calendar.js',
  ];
  for (const route of etagRoutes) {
    const src = read(route);
    assert.match(src, /ETag/, `${route} must emit weak ETag`);
    assert.match(src, /304/, `${route} must handle If-None-Match 304`);
    assert.match(src, /Accept-Encoding/, `${route} must set Vary: Accept-Encoding`);
  }

  const eventsApi = read('pages/api/poker/events-calendar.js');
  assert.match(eventsApi, /minGuaranteed/, 'events-calendar API supports minGuaranteed filter');
  assert.match(eventsApi, /compact/, 'events-calendar API supports compact=1');

  const seriesApi = read('pages/api/poker/series.js');
  assert.match(seriesApi, /minGuaranteed/, 'series API supports minGuaranteed filter');
  assert.match(seriesApi, /compact/, 'series API supports compact=1');

  const tourScheduleApi = read('pages/api/poker/tour-schedule.js');
  assert.match(tourScheduleApi, /late_registration/, 'tour-schedule aliases late_registration from late_reg_levels');
  assert.match(tourScheduleApi, /Cache-Control/, 'tour-schedule emits Cache-Control');

  const seriesIcsApi = read('pages/api/poker/series-calendar.js');
  assert.match(seriesIcsApi, /inline/, 'series-calendar supports ?inline=1 for webcal subscriptions');

  const dailyApi = read('pages/api/poker/daily-tournaments.js');
  assert.match(dailyApi, /poker_atlas_url|pokerAtlasUrl/, 'daily-tournaments compact projection keeps external structure links');
});

test('Phase 2 Wave 1: OG cards avoid Satori-crashing emojis, sanitize text, and use 1200x630', () => {
  const toolCard = read('pages/api/og/tool-card.js');
  assert.match(toolCard, /pnm/, 'tool-card supports PNM brand presets');
  assert.match(toolCard, /poker-rooms/, 'tool-card supports poker-rooms brand preset');

  const seriesCard = read('pages/api/og/series-card.js');
  assert.doesNotMatch(seriesCard, /[\u{1F300}-\u{1FAFF}]/u, 'series-card must not contain raw emojis that crash Satori');
  assert.match(seriesCard, /Number\.isFinite/, 'series-card guards guaranteed parsing with Number.isFinite');

  const tourneyCard = read('pages/api/og/tournament-card.js');
  assert.match(tourneyCard, /width:\s*1200/, 'tournament-card uses standard 1200x630 dimensions');
  assert.match(tourneyCard, /height:\s*630/, 'tournament-card uses standard 1200x630 dimensions');
  assert.doesNotMatch(tourneyCard, /[\u{1F300}-\u{1FAFF}]/u, 'tournament-card must not contain raw emojis');
});

test('Phase 2 Wave 1: markdown ingestion, corridor link hygiene, and next.config.js query rewrites', () => {
  const mdLib = read('src/lib/seo/markdownIngestion.mjs');
  assert.match(mdLib, /export function renderIntentPageMarkdown/, 'markdownIngestion exports renderIntentPageMarkdown');
  assert.match(mdLib, /export function renderHomeGamesDirectoryMarkdown/, 'markdownIngestion exports renderHomeGamesDirectoryMarkdown');

  const byGame = read('src/content/guides/byGame.js');
  assert.doesNotMatch(byGame, /new-england-boston-foxwoods/, 'dead 404 corridor slug must stay replaced');
  const geojson = read('pages/api/ai/geo-directory.geojson.js');
  assert.doesNotMatch(geojson, /new-england-boston-foxwoods/, 'dead 404 corridor slug must stay replaced in geojson');

  const nextConfig = read('next.config.js');
  assert.match(nextConfig, /\/hub\/daily-tournaments/, 'next.config.js rewrites daily-tournaments?format=md');
  assert.match(nextConfig, /\/hub\/events-calendar/, 'next.config.js rewrites events-calendar?format=md');
  assert.match(nextConfig, /\/poker-rooms\/first-time-guide/, 'next.config.js rewrites first-time-guide?format=md');

  const hubSummary = read('src/components/seo/HubPageSummary.js');
  assert.match(hubSummary, /'poker-rooms'/, 'HubPageSummary includes poker-rooms entry');
});

test('Phase 2 Wave 2: core PNM panels, venue detail, lobby, and compare upgrades hold', () => {
  const dailyPanel = read('src/components/poker-near-me/DailyTournamentsPanel.jsx');
  assert.match(dailyPanel, /Number\.isFinite|buy_in\s*==\s*null|buyin\s*==\s*null/, 'DailyTournamentsPanel handles null buy-ins cleanly');

  const comparePage = read('pages/hub/poker-near-me/compare.js');
  assert.match(comparePage, /compact=1/, 'compare page requests compact daily-tournaments payload');
  assert.match(comparePage, /metricsLoading/, 'compare page tracks per-venue metricsLoading state');
  assert.match(comparePage, /tool-card\?tool=pnm/, 'compare page sets dynamic OG card');

  const venueDetail = read('pages/hub/venues/[id].js');
  assert.match(venueDetail, /compact=1/, 'venue detail requests compact tournament payload');
  assert.match(venueDetail, /formatMoney/, 'venue detail uses consistent formatMoney helper');

  const roadTrip = read('src/components/poker-near-me/RoadTripPlanner.jsx');
  assert.match(roadTrip, /buildWebcalFeedUrl|webcal:\/\//, 'RoadTripPlanner supports live webcal subscription');
});

test('Phase 2 Wave 3A: geo-directory, intent pages, and all 6 home-games pages stay hardened', () => {
  for (const geoPage of [
    'pages/hub/poker-near-me/in/index.js',
    'pages/hub/poker-near-me/in/[state]/index.js',
    'pages/hub/poker-near-me/in/[state]/[city].js',
  ]) {
    const src = read(geoPage);
    assert.match(src, /Vary.*Accept|Accept.*Vary/i, `${geoPage} sets Vary: Accept`);
  }

  for (const intentPage of [
    'pages/hub/poker-near-me/in/[state]/[city]/this-weekend.js',
    'pages/hub/poker-near-me/in/[state]/games/[game].js',
    'pages/hub/poker-near-me/in/[state]/tournaments/[intent].js',
  ]) {
    const src = read(intentPage);
    assert.match(src, /renderIntentPageMarkdown/, `${intentPage} serves markdown for AI agents`);
    assert.match(src, /Vary.*Accept|Accept.*Vary/i, `${intentPage} sets Vary: Accept`);
  }

  const hgIndex = read('pages/hub/home-games.js');
  assert.doesNotMatch(hgIndex, /trust-desc/, 'broken trust-desc sort option stays removed');
  assert.match(hgIndex, /next-game/, 'home-games index supports next-game sort');

  const hgNearMe = read('pages/hub/home-games/near-me.js');
  assert.match(hgNearMe, /AbortController/, 'home-games near-me uses AbortController for safe fetches');
  assert.match(hgNearMe, /no-store/, 'home-games near-me prevents caching empty DB fallback');

  for (const hgGeo of [
    'pages/hub/home-games/in/index.js',
    'pages/hub/home-games/in/[state]/index.js',
    'pages/hub/home-games/in/[state]/[city].js',
  ]) {
    const src = read(hgGeo);
    assert.match(src, /renderHomeGamesDirectoryMarkdown/, `${hgGeo} supports ?format=md`);
    assert.doesNotMatch(src, /Free While In Beta/, `${hgGeo} removes stale Free While In Beta copy`);
  }
  assert.match(read('pages/hub/home-games/in/[state]/index.js'), /FaqSection/, 'home-games state page visibly renders FAQPage');
  assert.match(read('pages/hub/home-games/in/[state]/[city].js'), /FaqSection/, 'home-games city page visibly renders FAQPage');
});

test('Phase 2 Wave 3B: daily-tournaments, events-calendar, series, tours, and embeds stay hardened', () => {
  const dt = read('pages/hub/daily-tournaments.js');
  assert.match(dt, /compact=1|compact:\s*'1'/, 'daily-tournaments fetches compact payload');
  assert.match(dt, /NextStartingEventBanner/, 'daily-tournaments mounts NextStartingEventBanner');
  assert.match(dt, /buildWebcalFeedUrl|webcal:\/\//, 'daily-tournaments offers live webcal subscribe');

  const ec = read('pages/hub/events-calendar.js');
  assert.doesNotMatch(ec, /google\.com\/s2\/favicons/, 'events-calendar does not leak requests to google favicons');
  assert.match(ec, /PokerIdentityMark/, 'events-calendar uses first-party PokerIdentityMark');
  assert.match(ec, /minGuaranteed/, 'events-calendar supports minGuaranteed filter');

  const ps = read('pages/hub/poker-series.js');
  assert.match(ps, /\/api\/poker\/series\?upcoming=true&limit=999/, 'poker-series preserves canonical SSR fallback key');
  assert.match(ps, /minGuaranteed/, 'poker-series supports minGuaranteed filter');

  const sd = read('pages/hub/series/[id].js');
  assert.match(sd, /buildSeriesMetaDescription/, 'series detail enriches SeriesHead meta description from events');
  assert.match(sd, /webcal:\/\//, 'series detail offers live webcal subscription');

  const pt = read('pages/hub/poker-tours.js');
  assert.match(pt, /totalMatchingStops/, 'poker-tours deduplicates totalMatchingStops');

  const td = read('pages/hub/tours/[code].js');
  assert.match(td, /st\.timing === 'past'/, 'tour detail matches timing === past for Past Editions');
  assert.match(td, /webcal:\/\//, 'tour detail offers live webcal subscription');

  for (const embedFile of ['pages/embed/poker-venue/[slug].js', 'pages/embed/series/[id].js']) {
    const src = read(embedFile);
    assert.match(src, /pnm-embed-height/, `${embedFile} posts ResizeObserver height updates`);
    assert.match(src, /Accept-Encoding/, `${embedFile} sets Vary: Accept-Encoding`);
  }
});

test('Phase 2 Wave 4: poker-rooms guides and admin consoles stay hardened and accessible', () => {
  const byGamePage = read('pages/poker-rooms/by-game/[game].js');
  assert.match(byGamePage, /shortTitle.*Live Poker Rooms/, 'by-game detail uses unique game-specific page title');

  const statesIdx = read('pages/poker-rooms/states/index.js');
  assert.doesNotMatch(statesIdx, /15-State Regulatory Index/, 'states index reflects all 51 jurisdictions');

  const seasonal = read('pages/poker-rooms/seasonal-calendar.js');
  assert.doesNotMatch(seasonal, /&Harrah's/, 'seasonal-calendar typo stays fixed');
  assert.match(seasonal, /Active Right Now/, 'seasonal-calendar highlights active month');

  const disputes = read('pages/poker-rooms/security-and-disputes-guide.js');
  assert.doesNotMatch(disputes, /Floor RulingOr Pot/, 'security-and-disputes typo stays fixed');

  const firstTime = read('pages/poker-rooms/first-time-guide.js');
  assert.match(firstTime, /Number\.isFinite\(parsedTip\)/, 'first-time-guide allows $0 tip without resetting');
  assert.match(firstTime, /getVenueStats/, 'first-time-guide uses live ISR venue stats');

  const guidesIdx = read('pages/poker-rooms/guides/index.js');
  assert.match(guidesIdx, /getVenueStats/, 'guides index uses live ISR venue stats');
  assert.match(guidesIdx, /\/hub\/poker-near-me\/lobby/, 'guides index points to /hub/poker-near-me/lobby');

  const intlIdx = read('pages/poker-rooms/international/index.js');
  assert.match(intlIdx, /HubPageSummary/, 'international index mounts HubPageSummary');

  for (const adminPage of [
    'pages/admin/venue-integrity.js',
    'pages/admin/venue-reports.js',
    'pages/admin/venue-contributions.js',
  ]) {
    const src = read(adminPage);
    assert.match(src, /\/admin\/venue-integrity/, `${adminPage} cross-links to venue-integrity`);
    assert.match(src, /\/admin\/venue-reports/, `${adminPage} cross-links to venue-reports`);
    assert.match(src, /\/hub\/poker-near-me\/map/, `${adminPage} cross-links to live map`);
  }

  const reportsAdmin = read('pages/admin/venue-reports.js');
  assert.match(reportsAdmin, /<Head>[\s\S]*<title>/, 'venue-reports sets document title via Head');
  assert.doesNotMatch(reportsAdmin, /name="robots"/, 'venue-reports never weakens OperatorConsoleShell robots header');

  const integrityCss = read('styles/VenueIntegrityConsole.module.css');
  assert.doesNotMatch(integrityCss, /font-size:\s*(?:8|9|10|11)px/, 'VenueIntegrityConsole.module.css eliminates sub-12px micro-text');
});
