import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatRoomTimezoneAbbr,
  parseNaturalTournamentQuery,
  computeLateRegStatus,
  buildBankrollSessionHandoffUrl,
} from '../src/lib/poker-near-me/tournamentIntelligence.mjs';
import { buildLocationPaaQuestions } from '../src/lib/seo/locationAeo.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 27 Law 1: venues.js clears CDN-Cache-Control and Vercel-CDN-Cache-Control on degraded/private/catch paths, commanderBridge propagates degraded flag, and APIs support HEAD', () => {
  const venuesApi = read('pages/api/poker/venues.js');
  assert.match(venuesApi, /const setNoStoreHeaders = \(\) => \{[\s\S]*?CDN-Cache-Control', 'private, no-store'[\s\S]*?Vercel-CDN-Cache-Control', 'private, no-store'/, 'venues.js must clear CDN cache headers on degraded and private UUID responses');
  assert.match(venuesApi, /if \(directory\.degraded\) \{\s*res\.setHeader\('CDN-Cache-Control', 'private, no-store'\);/, 'view=directory degraded fallback must clear CDN cache headers');
  assert.match(venuesApi, /if \(isUuid\) \{\s*\/\/ Phase 41[\s\S]*?setNoStoreHeaders\(\);/, 'private home-game UUID detail must clear CDN cache headers');

  const bridge = read('src/lib/poker-near-me/commanderBridge.mjs');
  assert.match(bridge, /const markDegraded = \(\) => \{ degraded = true; \};/, 'commanderBridge must track DB query failures');
  assert.match(bridge, /return \{ commanderVenues, commanderGamesFlat, homeGameVenues, homeGamesFlat, degraded \};/, 'commanderBridge must return degraded flag');

  const liveTables = read('pages/api/poker/live-tables.js');
  assert.match(liveTables, /if \(commanderBridge\?\.degraded\) commanderDegraded = true;/, 'live-tables must propagate commanderBridge.degraded');

  const ecApi = read('pages/api/poker/events-calendar.js');
  assert.match(ecApi, /req\.method !== 'GET' && req\.method !== 'HEAD'/, 'events-calendar API must accept HEAD');
  assert.match(ecApi, /canonical_venue_id, source, data_quality/, 'events-calendar buildVenueQuery must select source and data_quality for isListedRoom');

  const calFeed = read('pages/api/poker/calendar-feed.js');
  assert.match(calFeed, /req\.method !== 'GET' && req\.method !== 'HEAD'/, 'calendar-feed API must accept HEAD');
});

test('Phase 27 Law 2: daily-tournaments Webcal link uses selectedState.abbr + valid day fallback, removes duplicate / listener, fixes @media print selectors, and enforces 16px modal inputs', () => {
  const dt = read('pages/hub/daily-tournaments.js');
  assert.doesNotMatch(dt, /encodeURIComponent\(selectedState\)/, 'daily-tournaments must never pass selectedState object directly to encodeURIComponent');
  assert.ok(dt.includes("selectedState ? `state=${encodeURIComponent(selectedState.abbr)}&` : ''}day=${encodeURIComponent((selectedDay || 'all').toLowerCase())}"), 'Webcal must always include the selected day, even with a state filter');
  assert.ok(dt.includes('calendar-feed?day=all&${exactSelection}'), 'additional filters require a public event selection');
  assert.doesNotMatch(dt, /onSlashKey/, 'daily-tournaments must not register a duplicate / keydown listener');
  assert.match(dt, /@media print \{\s*\.space-bg, \.space-overlay, \.dt-header/, '@media print must target actual daily-tournaments classes (.dt-page, .dt-header, .day-selector)');
  assert.match(dt, /formatRoomTimezoneAbbr\(t\.state, t\.timezone \|\| t\.venue_timezone\)/, 'TournamentCard must pass t.timezone || t.venue_timezone');
});

test('Phase 27 Law 3: events-calendar renders ec-log-tournament-link unconditionally outside hasStructureMeta and guards keyboard shortcuts against open modals', () => {
  const ec = read('pages/hub/events-calendar.js');
  assert.match(ec, /if \(e\.metaKey \|\| e\.ctrlKey \|\| e\.altKey \|\| showLocationModal \|\| menuOpen\) return;/, 'events-calendar keyboard shortcuts must not fire when a modal or menu is open');
  const schedulePdfEnd = ec.indexOf('Schedule PDF');
  const logLinkIdx = ec.indexOf('data-testid="ec-log-tournament-link"');
  const closingStructureGate = ec.indexOf('        )}', schedulePdfEnd);
  assert.ok(closingStructureGate > 0 && logLinkIdx > closingStructureGate, 'ec-log-tournament-link must render outside the hasStructureMeta conditional');
});

test('Phase 27 Law 4: venues/[id].js passes offlineFallback.cachedAt to VenueOfflineBanner and eliminates banned amber hues; LocationPage places SkipToMainLink before UniversalHeader', () => {
  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /cachedAt=\{offlineFallback\?\.cachedAt\}/, 'VenueOfflineBanner must receive offlineFallback.cachedAt (not savedAt)');
  assert.doesNotMatch(venuePage, /rgba\(251, 191, 36/, 'active-series-conflict-banner must not use banned amber hue');
  assert.doesNotMatch(venuePage, /background:\s*#2b210e/, 'venue-location-integrity__signal must not use banned amber/brown hue');

  const locPage = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  const skipIdx = locPage.indexOf('<SkipToMainLink targetId="main-content" />');
  const headerIdx = locPage.indexOf('<UniversalHeader');
  assert.ok(skipIdx > 0 && headerIdx > 0 && skipIdx < headerIdx, 'SkipToMainLink must precede UniversalHeader for WCAG 2.4.1');

  const noStateQs = buildLocationPaaQuestions({ city: 'Las Vegas', venueCount: 5 });
  assert.doesNotMatch(noStateQs[0].question, /,\s*\?$/, 'city FAQ question must not emit trailing comma when state is omitted');
});

test('Phase 27 Law 5: tournamentIntelligence fixes >=/<= operators, $100+20 fee strings, midnight late-reg wraparound, multi-zone IANA TZs, and venue_id > 0', () => {
  const ge = parseNaturalTournamentQuery('NLH >= $500');
  assert.equal(ge.minBuyin, 500);
  assert.equal(ge.maxBuyin, null);

  const le = parseNaturalTournamentQuery('PLO <= 300');
  assert.equal(le.maxBuyin, 300);

  const fee = parseNaturalTournamentQuery('NLH $100+20 Friday');
  assert.equal(fee.minBuyin, null);

  const multiIn = parseNaturalTournamentQuery('NLH in person in Texas');
  assert.equal(multiIn.state, 'TX');

  // Midnight wraparound: 11:30 PM start + 60m late reg checked at 12:15 AM -> 15m left
  const lateNight = computeLateRegStatus(
    { start_time: '11:30 PM', late_registration: '60m' },
    new Date('2026-12-15T00:15:00-06:00'),
    'America/Chicago'
  );
  assert.equal(lateNight?.state, 'late_reg_open');
  assert.equal(lateNight?.minutesRemaining, 15);

  // Multi-zone IANA resolution (Tell City IN is Central, not Eastern)
  assert.equal(formatRoomTimezoneAbbr('IN', 'America/Indiana/Tell_City'), 'CT');
  assert.equal(formatRoomTimezoneAbbr('MI', 'America/Menominee'), 'CT');

  // venue_id=0 must not be emitted
  const zeroUrl = buildBankrollSessionHandoffUrl({ venue_id: 0, venue_name: 'Test Room', buy_in: 100 });
  assert.doesNotMatch(zeroUrl, /venue_id=0/);
});

test('Phase 27 Law 6: pnm_post_deploy_verify enforces etag304Ok across all 6 APIs in exit gate and pnm_playwright_smoke validates single <main> + Webcal href', () => {
  const verifier = read('scripts/pnm_post_deploy_verify.mjs');
  assert.match(verifier, /!etag304Ok \|\| !coverageFloorsOk/, 'pnm_post_deploy_verify must fail exit code when etag304Ok is false');
  assert.match(verifier, /toursTel\.etag304Ok && seriesTel\.etag304Ok/, 'etag304Ok must check all 6 probed endpoints');

  const smoke = read('scripts/pnm_playwright_smoke.mjs');
  assert.match(smoke, /document\.querySelectorAll\('main'\)/, 'Playwright smoke must check total <main> count');
  assert.match(smoke, /daily-webcal-subscribe-link/, 'Playwright smoke must validate daily-webcal-subscribe-link href');
});
