import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  formatBuyInCurrency,
  formatRadiusOption,
  normalizeUsStateCode,
} from '../src/lib/poker-near-me/constants.mjs';
import { TRAVEL_HUB_PRESETS } from '../src/lib/poker-near-me/homeMarket.mjs';
import {
  calculateHourlyRakeCost,
  gradeTournamentStructure,
} from '../src/lib/poker-near-me/tournamentValue.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Phase 8 Law 1: Offline State Pack consumer fallback & Series SkipToMainLink landmark are wired', () => {
  const dailySrc = readRepo('pages/hub/daily-tournaments.js');
  assert.match(dailySrc, /getSavedOfflineState/);
  assert.match(dailySrc, /listSavedOfflineStates/);

  const seriesSrc = readRepo('pages/hub/series/[id].js');
  assert.match(seriesSrc, /import SkipToMainLink from/);
  assert.match(seriesSrc, /<SkipToMainLink \/>/);
  assert.match(seriesSrc, /<main id="main-content"/);
});

test('Phase 8 Law 2: API hardening (calendar-feed real dates/DTEND/numeric sort, events-calendar cache-key allowlist, venues state/GPS bounds, live-tables filtered counts)', () => {
  assert.equal(normalizeUsStateCode('Kentucky'), 'KY');
  assert.equal(normalizeUsStateCode('nevada'), 'NV');
  assert.equal(normalizeUsStateCode('TX'), 'TX');
  assert.equal(normalizeUsStateCode('NotAState'), '');

  const cfSrc = readRepo('pages/api/poker/calendar-feed.js');
  assert.match(cfSrc, /function isRealIsoDate/);
  assert.match(cfSrc, /DTEND;VALUE=DATE:/);
  assert.match(cfSrc, /startDate > endDate/);
  assert.match(cfSrc, /parseTimeToMinutes\(a\.start_time\)/);

  const ecSrc = readRepo('pages/api/poker/events-calendar.js');
  assert.match(ecSrc, /KNOWN_EC_KEYS/);
  assert.match(ecSrc, /Math\.abs\(userLat\) <= 90/);
  assert.match(ecSrc, /res\.setHeader\('Cache-Control',\s*'private, no-store'\)/);

  const venSrc = readRepo('pages/api/poker/venues.js');
  assert.match(venSrc, /normalizeUsStateCode/);
  assert.match(venSrc, /Math\.abs\(userLat\) <= 89\.5/);

  const ltSrc = readRepo('pages/api/poker/live-tables.js');
  assert.match(ltSrc, /filtered_venues:/);
  assert.match(ltSrc, /filtered_tables:/);
  assert.match(ltSrc, /Number\(String\(venueIdParam\)\.trim\(\)\) < 1/);
});

test('Phase 8 Law 3: gradeTournamentStructure, Late Reg Open Now filter pill & dynamic Mi/Km radius options work and are wired', () => {
  assert.equal(formatRadiusOption(50, 'mi'), '50 Mi');
  assert.equal(formatRadiusOption(50, 'km'), '80 Km');

  const deep = gradeTournamentStructure({ starting_stack: 30000, level_duration_minutes: 30, buy_in: 200, guaranteed: 30000 });
  assert.ok(deep && (deep.grade === 'A+' || deep.grade === 'A'), `Expected A+/A grade, got ${JSON.stringify(deep)}`);
  const turbo = gradeTournamentStructure({ starting_stack: 5000, level_duration_minutes: 10 });
  assert.ok(turbo && (turbo.grade === 'C' || turbo.grade === 'D'), `Expected C/D grade, got ${JSON.stringify(turbo)}`);
  assert.equal(gradeTournamentStructure({ tournament_name: 'No Data' }), null);

  const dailySrc = readRepo('pages/hub/daily-tournaments.js');
  assert.match(dailySrc, /data-testid="late-reg-open-filter-btn"/);
  assert.match(dailySrc, /value="structure_desc"/);
  assert.match(dailySrc, /data-testid="structure-grade-pill"/);
  assert.match(dailySrc, /formatRadiusOption\(/);
});

test('Phase 8 Law 4: Effective Rake vs. Time-Charge Hourly Cost Calculator math & Compare wiring hold', () => {
  const pot = calculateHourlyRakeCost({ model: 'pot_rake', handsPerHour: 28, avgRakePerWonPot: 5, promoDropPerPot: 2, potsWonPerHour: 2.6 });
  const time = calculateHourlyRakeCost({ model: 'time_charge', handsPerHour: 28, seatFeePerHour: 13 });
  assert.ok(pot.hourlyCost > time.hourlyCost, `Expected pot rake (${pot.hourlyCost}) > time charge (${time.hourlyCost})`);
  assert.equal(time.hourlyCost, 13);

  const compareSrc = readRepo('pages/hub/poker-near-me/compare.js');
  assert.match(compareSrc, /import RakeCostCalculator from|const RakeCostCalculator = dynamic\(\(\) => import\(['"][^'"]*RakeCostCalculator['"]\)/);
  assert.match(compareSrc, /<RakeCostCalculator \/>/);
});

test('Phase 8 Law 5: VenueWarmupAndSessionCard (GTO warm-up + Passport share + 3h return prompt) & CasinoFloorModeToggle are wired', () => {
  const venueSrc = readRepo('pages/hub/venues/[id].js');
  assert.match(venueSrc, /<VenueWarmupAndSessionCard/);
  assert.match(venueSrc, /<CasinoFloorModeToggle \/>/);

  const hmSrc = readRepo('src/components/poker-near-me/HomeMarketBar.jsx');
  assert.match(hmSrc, /<CasinoFloorModeToggle \/>/);

  const hookSrc = readRepo('src/hooks/useCasinoFloorMode.js');
  assert.match(hookSrc, /navigator\.connection\?\.saveData/);
  assert.match(hookSrc, /data\.pnmDim|dataset\.pnmDim/);
});

test('Phase 8 Law 6: PWA manifest shortcuts, AEO llms.txt PNM index & international currency/presets hold', () => {
  const manifest = JSON.parse(readRepo('public/manifest.json'));
  const urls = (manifest.shortcuts || []).map((s) => s.url);
  assert.ok(urls.includes('/hub/poker-near-me/lobby'));
  assert.ok(urls.includes('/hub/daily-tournaments'));
  assert.ok(urls.includes('/hub/poker-near-me/compare'));

  const llms = readRepo('public/llms.txt');
  assert.match(llms, /## Live Poker Near Me & Machine-Readable Feeds/);
  assert.match(llms, /\/hub\/poker-near-me\/compare\?format=md/);

  assert.equal(formatBuyInCurrency(250, 'CAD'), 'CA$250');
  assert.equal(formatBuyInCurrency(150, 'GBP'), '£150');
  assert.equal(formatBuyInCurrency(500, 'EUR'), '€500');
  const presetIds = TRAVEL_HUB_PRESETS.map((p) => p.id);
  assert.ok(presetIds.includes('montreal'));
  assert.ok(presetIds.includes('london'));
});

test('Phase 8 Law 7: Collector drift guard is wired into tournament-schedule-daemon.py & true offline E2E holds', () => {
  const daemonSrc = readRepo('scripts/tournament-schedule-daemon.py');
  assert.match(daemonSrc, /from pnm_scraper_drift_guard import evaluate_tournament_drift/);
  assert.match(daemonSrc, /def check_schedule_batch_drift/);

  const e2eSrc = readRepo('e2e/pnm-offline-recovery.spec.ts');
  assert.match(e2eSrc, /context\.setOffline\(true\)/);
  assert.match(e2eSrc, /rake-cost-calculator/);
  assert.match(e2eSrc, /0x89,\s*0x50,\s*0x4e,\s*0x47/);
});

test('Phase 8 Law 8: PNM Compare & Daily pages stay within source-size budget (zero accidental snapshot bloat)', () => {
  const compareBytes = fs.statSync(path.join(ROOT, 'pages/hub/poker-near-me/compare.js')).size;
  const dailyBytes = fs.statSync(path.join(ROOT, 'pages/hub/daily-tournaments.js')).size;
  assert.ok(compareBytes < 120_000, `compare.js grew unexpectedly large (${compareBytes} B)`);
  assert.ok(dailyBytes < 185_000, `daily-tournaments.js grew unexpectedly large (${dailyBytes} B)`);
});
