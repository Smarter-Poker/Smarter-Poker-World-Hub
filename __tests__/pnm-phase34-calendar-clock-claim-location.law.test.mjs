import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 34: calendar-feed emits Commander registration/clock URLs and structure metadata in VEVENTs', () => {
  const calApi = read('pages/api/poker/calendar-feed.js');
  assert.match(calApi, /\/hub\/commander\/tournament\/\$\{cmdTournamentId\}\/register/);
  assert.match(calApi, /\/hub\/commander\/tournament\/\$\{cmdTournamentId\}\/clock/);
  assert.match(calApi, /Late Reg:\s*\$\{t\.late_registration\}/);
  assert.match(calApi, /toLocaleString\('en-US'\)/);
});

test('Phase 34: Commander tournament register and clock pages capture inbound ref, link to venue, and handle registration/late_reg_open/paused states', () => {
  const regPage = read('pages/hub/commander/tournament/[id]/register.js');
  const clockPage = read('pages/hub/commander/tournament/[id]/clock.js');

  assert.match(regPage, /captureInboundPnmReferral\(\{\s*surface:\s*'commander_tournament_register'/);
  assert.match(regPage, /\['registering',\s*'registration',\s*'scheduled'\]\.includes\(tournament\.status\)/);
  assert.match(regPage, /tournament\.late_reg_open === true/);
  assert.match(regPage, /\/hub\/venues\/\$\{encodeURIComponent\(String\(resolvedVenueId\)\)\}/);

  assert.match(clockPage, /captureInboundPnmReferral\(\{\s*surface:\s*'commander_tournament_clock'/);
  assert.match(clockPage, /tournament\.status === 'paused'/);
  assert.match(clockPage, /\/hub\/venues\/\$\{encodeURIComponent\(String\(resolvedVenueId\)\)\}/);
  assert.match(clockPage, /\/hub\/commander\/tournament\/\$\{encodeURIComponent\(String\(id\)\)\}\/register/);
});

test('Phase 34: commander_register_click is allowlisted and claim-venue preserves from/ref and venue preload feedback', () => {
  const attrLib = read('src/lib/poker-near-me/attribution.js');
  const telemetryApi = read('pages/api/poker/search-telemetry.js');
  const claimPage = read('pages/hub/poker-near-me/claim-venue.js');

  assert.match(attrLib, /'commander_register_click'/);
  assert.match(telemetryApi, /'commander_register_click'/);
  assert.match(claimPage, /captureInboundPnmReferral\(\{\s*surface:\s*'claim_venue'/);
  assert.match(claimPage, /returnParams\.set\('from', inboundFrom\)/);
  assert.match(claimPage, /preloadNotice/);
});

test('Phase 34: location directory emits GeoCoordinates JSON-LD, overflow Commander badges, and game-page Commander flags', () => {
  const locationPage = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  const structuredData = read('src/lib/poker-near-me/structuredData.js');
  const gamePage = read('pages/hub/poker-near-me/in/[state]/games/[game].js');

  assert.match(locationPage, /Club Commander Live/);
  assert.match(structuredData, /'@type':\s*'GeoCoordinates'/);
  assert.match(gamePage, /commander_enabled:\s*Boolean\(room\.commander_enabled\)/);
});
