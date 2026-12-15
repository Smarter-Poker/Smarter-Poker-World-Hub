import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatRoomTimezoneAbbr,
  parseNaturalTournamentQuery,
  computeStructureScore,
  computeLateRegStatus,
  buildBankrollSessionHandoffUrl,
} from '../src/lib/poker-near-me/tournamentIntelligence.mjs';
import { buildLocationFaqJsonLd } from '../src/lib/seo/locationAeo.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 25 Law 1: events-calendar pushes SQL date bounds onto series queries and precomputes venueTodayById + sort minutes', () => {
  const ec = read('pages/api/poker/events-calendar.js');
  assert.match(ec, /\.lte\('start_date', rangeEndKey\)\s*\n\s*\.or\(`end_date\.gte\.\$\{rangeStartKey\},end_date\.is\.null`\)/, 'series queries must filter by calendar date window in SQL');
  assert.match(ec, /const venueTodayById = new Map\(\);/, 'venueTodayIso must be precomputed per venue instead of per tournament row');
  assert.match(ec, /const sortMinByEvent = new WeakMap\(\);/, 'sort comparator must precompute start_time minutes once per event');
});

test('Phase 25 Law 2: daily-tournaments compact mode strips Unknown venueType while preserving source_url; live-tables countsOnly emits Edge CDN headers while full live-tables stays private no-store', () => {
  const dt = read('pages/api/poker/daily-tournaments.js');
  assert.match(dt, /source_url: t\.source_url \?\? null/, 'compact mode must preserve source_url per Phase 18 contract');
  assert.match(dt, /venueType: t\.venueType && t\.venueType !== 'Unknown' \? t\.venueType : null/, 'compact mode must omit placeholder Unknown venueType');

  const lt = read('pages/api/poker/live-tables.js');
  assert.match(lt, /if \(countsOnlyMode && !req\.query\?\._rt && !payloadMetadata\.degraded && !commanderDegraded && !truncated\)/, 'countsOnly mode must gate Edge CDN caching on healthy non-_rt responses');
  assert.match(lt, /CDN-Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60'/, 'countsOnly mode must emit short Edge CDN cache headers');
  assert.match(lt, /private, no-store, max-age=0/, 'full live-tables responses must remain private, no-store, max-age=0');
});

test('Phase 25 Law 3: tournamentIntelligence parses natural-language queries, scores structures, computes late-reg status, and builds canonical Bankroll Manager handoff URLs', () => {
  const parsed = parseNaturalTournamentQuery('PLO under $200 tonight in Texas', new Date('2026-12-15T18:00:00Z'));
  assert.equal(parsed.matched, true);
  assert.equal(parsed.gameType, 'PLO');
  assert.equal(parsed.maxBuyin, 200);
  assert.equal(parsed.state, 'TX');
  assert.ok(parsed.day);

  const plainVenue = parseNaturalTournamentQuery('Bellagio');
  assert.equal(plainVenue.matched, false);
  assert.equal(plainVenue.remainingText, 'Bellagio');

  const deep = computeStructureScore({ starting_stack: 35000, level_duration_minutes: 40, format: 'Deepstack' });
  const hyper = computeStructureScore({ starting_stack: 5000, level_duration_minutes: 10, format: 'Hyper' });
  assert.equal(deep.label, 'Deep');
  assert.equal(hyper.label, 'Hyper');
  assert.ok(deep.score > hyper.score);

  assert.equal(formatRoomTimezoneAbbr('NV', 'America/Los_Angeles'), 'PT');
  assert.equal(formatRoomTimezoneAbbr('TX', null), 'CT');

  const lr = computeLateRegStatus(
    { start_time: '6:00 PM', late_registration: 'Lvl 6', level_duration_minutes: 20 },
    new Date('2026-12-15T19:00:00-06:00'),
    'America/Chicago'
  );
  assert.equal(lr?.state, 'late_reg_open');
  assert.equal(lr?.minutesRemaining, 60);

  const handoff = buildBankrollSessionHandoffUrl({
    venue_id: 1828,
    venue_name: 'Bellagio',
    tournament_name: '$200 Nightly NLH',
    buy_in: 200,
    game_type: 'NLH',
  });
  assert.ok(handoff.startsWith('/hub/bankroll-manager?'));
  assert.ok(handoff.includes('view=log-session'));
  assert.ok(handoff.includes('category=poker_mtt'));
  assert.ok(handoff.includes('venue_id=1828'));
  assert.ok(handoff.includes('game_type=NLH'));
});

test('Phase 25 Law 4: daily-tournaments renders room timezone abbreviation, canonical Bankroll handoff, and @media print schedule CSS', () => {
  const dtPage = read('pages/hub/daily-tournaments.js');
  assert.match(dtPage, /data-testid="daily-card-tz"/, 'TournamentCard must render explicit room-local timezone abbreviation');
  assert.match(dtPage, /buildBankrollSessionHandoffUrl\(t\)/, 'TournamentCard must use buildBankrollSessionHandoffUrl');
  assert.match(dtPage, /@media print\s*\{/, 'daily-tournaments must include ink-friendly @media print stylesheet');
});

test('Phase 25 Law 5: Geo-SEO Location FAQ JSON-LD includes @context, venue SSR exposes zip_code, and sitemap-tournaments uses DB evidence lastmod (never wall-clock today)', () => {
  const faq = buildLocationFaqJsonLd({
    stateName: 'Nevada',
    stateCode: 'NV',
    city: 'Las Vegas',
    venueCount: 25,
    topVenues: [{ name: 'Bellagio' }],
    canonicalUrl: 'https://smarter.poker/hub/poker-near-me/in/nv/las-vegas',
  });
  assert.equal(faq?.['@context'], 'https://schema.org');
  assert.equal(faq?.['@type'], 'FAQPage');

  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /'zip_code',\s*'zip'/, 'PUBLIC_VENUE_FIELDS must include zip_code/zip for Casino JSON-LD postalCode');

  const smTourn = read('pages/sitemap-tournaments.xml.js');
  assert.doesNotMatch(smTourn, /const todayIso = new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/, 'sitemap-tournaments must never stamp wall-clock today as lastmod');
  assert.match(smTourn, /fetchLatestTournamentEvidenceLastmod/, 'sitemap-tournaments must use DB evidence lastmod');
});

test('Phase 25 Law 6: post-deploy verifier probes real If-None-Match 304 and Playwright smoke covers mobile 390px modal + offline venue cache banner', () => {
  const verifier = read('scripts/pnm_post_deploy_verify.mjs');
  assert.match(verifier, /'If-None-Match': etag/, 'pnm_post_deploy_verify must send real If-None-Match conditional GET');
  assert.match(verifier, /etag304Ok/, 'pnm_post_deploy_verify must report etag304Ok');

  const smoke = read('scripts/pnm_playwright_smoke.mjs');
  assert.match(smoke, /mobile_daily_report_modal_and_overflow/, 'Playwright smoke must exercise mobile 390px modal open/close + overflow check');
  assert.match(smoke, /offline_venue_cache_banner/, 'Playwright smoke must exercise offline venue cache banner via setOffline(true)');
});

test('Phase 25 Law 7: daily-tournaments ETag excludes volatile lastUpdated for deterministic 304s, and VenueOfflineBanner is statically bundled + reactive to browser offline events', () => {
  const dt = read('pages/api/poker/daily-tournaments.js');
  const etagBlock = dt.slice(dt.indexOf('const etagHash ='), dt.indexOf('const etag ='));
  assert.doesNotMatch(etagBlock, /lastUpdated/, 'daily-tournaments etagHash must exclude volatile lastUpdated timestamp so cross-isolate If-None-Match returns 304');

  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /import VenueOfflineBanner from '\.\.\/\.\.\/\.\.\/src\/components\/poker-near-me\/VenueOfflineBanner';/, 'VenueOfflineBanner must be statically imported so it renders without a network chunk fetch while offline');
  assert.match(venuePage, /window\.addEventListener\('offline', onOffline\)/, 'venue detail page must react immediately to browser offline events');
  assert.match(venuePage, /\(isShowingOfflineCache \|\| isNetworkOffline\)/, 'VenueOfflineBanner must render when either offline fallback or browser offline state is active');
});
