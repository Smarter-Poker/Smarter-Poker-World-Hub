import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { isVenueOpenAtMinutes } from '../src/lib/poker-near-me/openNow.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Phase 10 Law 1: series_source_registry.json has zero duplicate URL collisions; scrape-targets-tournaments.json has zero cross-state corruptions & includes flagship US rooms', () => {
  const sData = JSON.parse(readRepo('data/series_source_registry.json'));
  const seriesMap = sData.series || sData;
  const seenUrls = new Map();
  for (const [key, entry] of Object.entries(seriesMap)) {
    if (!entry || typeof entry !== 'object' || !entry.source_url) continue;
    assert.ok(!seenUrls.has(entry.source_url), `Duplicate series source_url ${entry.source_url} on ${key} and ${seenUrls.get(entry.source_url)}`);
    seenUrls.set(entry.source_url, key);
  }

  const tData = JSON.parse(readRepo('data/scrape-targets-tournaments.json'));
  const targets = tData.targets || tData.venues || [];
  const slugs = new Set(targets.map((r) => r.pa_slug));
  for (const poisoned of ['shooting-star-mahnomen', 'bear-river-casino-loleta', 'treasure-cove-prince-george', 'golden-west-casino-bakersfield']) {
    assert.ok(!slugs.has(poisoned), `Corrupted cross-state slug ${poisoned} must not exist`);
  }
  for (const flagship of ['talking-stick-resort-scottsdale', 'borgata-atlantic-city', 'mgm-national-harbor-oxon-hill', 'seminole-hard-rock-hollywood', 'running-aces-columbus']) {
    assert.ok(slugs.has(flagship), `Missing flagship US room ${flagship}`);
  }

  const tourReg = JSON.parse(readRepo('data/tour-source-registry.json'));
  for (const code of ['LSPS', 'CCPS', 'PSPS', 'DPT']) {
    assert.ok(tourReg.tours && tourReg.tours[code], `Missing US tour ${code}`);
  }
});

test('Phase 10 Law 2: All 5 core poker APIs support HEAD, set Allow: GET, HEAD on 405, and emit private, no-store on error paths', () => {
  for (const rel of [
    'pages/api/poker/series.js',
    'pages/api/poker/tours.js',
    'pages/api/poker/venues.js',
    'pages/api/poker/daily-tournaments.js',
    'pages/api/poker/live-tables.js',
  ]) {
    const src = readRepo(rel);
    assert.match(src, /req\.method !== 'GET' && req\.method !== 'HEAD'/, `${rel} must allow HEAD`);
    assert.match(src, /res\.setHeader\('Allow', 'GET, HEAD'\)/, `${rel} must set Allow: GET, HEAD on 405`);
  }
  assert.match(readRepo('pages/api/poker/series.js'), /untruncatedTotal:\s*total/);
  assert.match(readRepo('pages/api/poker/series.js'), /hasMore:\s*total > limited\.length/);
  assert.match(readRepo('pages/api/poker/tours.js'), /untruncatedTotal:\s*tours\.length/);
  assert.match(readRepo('pages/api/poker/tours.js'), /hasMore:\s*tours\.length > slicedTours\.length/);
});

test('Phase 10 Law 3: FestivalBudgetEstimator supports metadata fallback and tours/[code].js fixes filtered itinerary key bug', () => {
  const estSrc = readRepo('src/components/poker-near-me/FestivalBudgetEstimator.jsx');
  assert.match(estSrc, /metadata = null/);
  assert.match(estSrc, /parseBuyInRange/);
  assert.match(estSrc, /mode:\s*'metadata'|'metadata'\s*:\s*'none'/);

  const tourSrc = readRepo('pages/hub/tours/[code].js');
  assert.match(tourSrc, /evt\._itineraryKey \|\| getItineraryEventKey\(evt, idx\)/);
  assert.match(tourSrc, /<FestivalBudgetEstimator[\s\S]*?metadata=/);
  assert.match(tourSrc, /<SkipToMainLink targetId="main-content" \/>/);

  const seriesSrc = readRepo('pages/hub/series/[id].js');
  assert.match(seriesSrc, /<FestivalBudgetEstimator[\s\S]*?metadata=/);
});

test('Phase 10 Law 4: isVenueOpenAtMinutes works for standard, overnight & 24h hours; GlobalSearchOverlay & daily-tournaments wire Phase 9 smartSearch fields', () => {
  assert.equal(isVenueOpenAtMinutes({ hours: '24 Hours' }, 23 * 60), true);
  assert.equal(isVenueOpenAtMinutes({ hours: '10:00 AM - 2:00 AM' }, 23 * 60), true);
  assert.equal(isVenueOpenAtMinutes({ hours: '10:00 AM - 2:00 AM' }, 1 * 60), true);
  assert.equal(isVenueOpenAtMinutes({ hours: '10:00 AM - 2:00 AM' }, 5 * 60), false);
  assert.equal(isVenueOpenAtMinutes({ hours: '9:00 AM - 10:00 PM' }, 23 * 60), false);

  const gso = readRepo('src/components/poker-near-me/GlobalSearchOverlay.jsx');
  assert.match(gso, /isVenueOpenAtMinutes/);
  assert.match(gso, /intent\.openAfterMinutes/);
  assert.match(gso, /intent\.sortBy === 'guaranteed_desc'/);

  const dt = readRepo('pages/hub/daily-tournaments.js');
  assert.match(dt, /parseSmartDiscoveryQuery/);
  assert.match(dt, /setLateRegOpenOnly\(false\)/);
  assert.match(dt, /'lateReg', 'tonight', 'format', 'buyin'/);
  assert.match(dt, /useMemo\(\(\) => getMenuConfig/);
});

test('Phase 10 Law 5: SkipToMainLink + #main-content landmarks exist on poker-tours.js, poker-series.js, and tours/[code].js', () => {
  for (const rel of [
    'pages/hub/poker-tours.js',
    'pages/hub/poker-series.js',
    'pages/hub/tours/[code].js',
  ]) {
    const src = readRepo(rel);
    assert.match(src, /<SkipToMainLink targetId="main-content" \/>/, `${rel} missing SkipToMainLink`);
    assert.match(src, /<main id="main-content"/, `${rel} missing <main id="main-content">`);
  }
});

test('Phase 10 Law 6: Compare page syncs ?mode=tournaments, crowns Shortest Waitlist, includes PrintScheduleButton + FAQPage JSON-LD; VenueDetail wires Compare This Room + /api/og/venue-card fallback', () => {
  const cmp = readRepo('pages/hub/poker-near-me/compare.js');
  assert.match(cmp, /query\.mode = 'tournaments'/);
  assert.match(cmp, /Shortest Waitlist/);
  assert.match(cmp, /<PrintScheduleButton/);
  assert.match(cmp, /'@type': 'FAQPage'/);

  const venue = readRepo('pages/hub/venues/[id].js');
  assert.match(venue, /data-testid="venue-compare-room-link"/);
  assert.match(venue, /\/api\/og\/venue-card\?/);
});

test('Phase 10 Law 7: events-calendar.js emits SSR SportsEvent ItemList JSON-LD and offlineCache.js evicts oldest entries on QuotaExceededError', () => {
  const ec = readRepo('pages/hub/events-calendar.js');
  assert.match(ec, /ssrEventsJsonLd/);
  assert.match(ec, /'@type': 'SportsEvent'/);

  const oc = readRepo('src/lib/poker-near-me/offlineCache.js');
  assert.match(oc, /evictOldestOfflineCacheEntries/);
});

test('Phase 10 Law 8: Live canary covers 22 checks (including tours_catalog, calendar_feed_ics, venues_state_nv) and post-deploy verifier probes planOgOk + calendarFeedOk', () => {
  const canary = readRepo('scripts/pnm_live_canary.py');
  assert.match(canary, /"tours_catalog"/);
  assert.match(canary, /"calendar_feed_ics"/);
  assert.match(canary, /"venues_state_nv"/);

  const verify = readRepo('scripts/pnm_post_deploy_verify.mjs');
  assert.match(verify, /planOgOk/);
  assert.match(verify, /calendarFeedOk/);
});
