import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 13 Law 1: tournament-schedule-daemon fixes PA day-pill mapping, uses 5-day unproven retry, and runs auto-enrichment post-cycle', () => {
  const src = read('scripts/tournament-schedule-daemon.py');
  assert.match(src, /_PA_DAY_MAP\s*=\s*\{/, 'daemon must define _PA_DAY_MAP for explicit weekday pill text mapping');
  assert.match(src, /_PA_DAY_MAP\.get\(/, 'parse_pa_html must map captured weekday text via _PA_DAY_MAP');
  assert.match(src, /RETRY_UNPROVEN_DAYS\s*=\s*5\b/, 'RETRY_UNPROVEN_DAYS must be lowered to 5 days');
  assert.match(src, /run_enrichment_pass\(dry_run=False\)/, 'daemon must automatically invoke run_enrichment_pass(dry_run=False) after flushing cycle');
});

test('Phase 13 Law 2: daily-tournaments ships High-Value filter, Share Card & .ics export in Session Plan tray, Submit Missing Schedule modal, and multi-event plan-card OG', () => {
  const daily = read('pages/hub/daily-tournaments.js');
  const planOg = read('pages/api/og/plan-card.js');

  assert.match(daily, /data-testid="daily-value-filter-btn"/, 'daily-tournaments must include High-Value / Overlay Watch filter button');
  assert.match(daily, /data-testid="daily-plan-share-card"/, 'Session Plan tray must include Share Session Card action');
  assert.match(daily, /data-testid="daily-plan-export-ics"/, 'Session Plan tray must include Export Plan .ics action');
  assert.match(daily, /handleExportPlanIcs/, 'daily-tournaments must implement handleExportPlanIcs');
  assert.match(daily, /data-testid="daily-open-submit-modal-btn"/, 'daily-tournaments must expose Submit Missing Schedule trigger');
  assert.match(daily, /data-testid="daily-submit-schedule-modal"/, 'daily-tournaments must render Submit Missing Schedule modal');
  assert.match(daily, /aria-label="Close Submit Schedule Modal"/, 'Submit Schedule modal must have a labeled Close button');

  assert.match(planOg, /eventsParam/, 'pages/api/og/plan-card.js must support multi-event events query parameter');
});

test('Phase 13 Law 3: compare page renders Head-to-Head Top Daily Tournament Matchup inside Tournament Structures mode', () => {
  const compare = read('pages/hub/poker-near-me/compare.js');
  assert.match(compare, /data-testid="compare-h2h-tournaments"/, 'compare page must render Head-to-Head Top Daily Tournament Matchup');
});

test('Phase 13 Law 4: poker-series shows compact metadata pills on index rows #13+ and poker-tours uses VenueOfflineBanner', () => {
  const series = read('pages/hub/poker-series.js');
  const tours = read('pages/hub/poker-tours.js');

  assert.match(series, /data-testid="series-more-meta"/, 'poker-series index rows #13+ must display compact metadata pills');
  assert.match(tours, /<VenueOfflineBanner\b/, 'poker-tours must render VenueOfflineBanner on SWR error');
});

test('Phase 13 Law 5: poker-near-me-smarterdesign.css includes content-visibility on .tournament-card and @media print rules', () => {
  const css = read('src/styles/worlds/poker-near-me-smarterdesign.css');
  assert.match(css, /\.tournament-card[\s\S]*?content-visibility:\s*auto;/, '.tournament-card must set content-visibility: auto');
  assert.match(css, /@media\s+print\b/, 'shared PNM stylesheet must include @media print schedule rules');
});

test('Phase 13 Law 6: seriesEventSchema and tourPageSeo use dynamic OG card routes instead of static og-default.png', () => {
  const seriesSeo = read('src/lib/seo/seriesEventSchema.mjs');
  const tourSeo = read('src/lib/seo/tourPageSeo.js');

  assert.doesNotMatch(seriesSeo, /og-default\.png/, 'seriesEventSchema must not fall back to og-default.png');
  assert.match(seriesSeo, /\/api\/og\/series-card/, 'seriesEventSchema must use dynamic /api/og/series-card');
  assert.doesNotMatch(tourSeo, /og-default\.png/, 'tourPageSeo must not fall back to og-default.png');
  assert.match(tourSeo, /\/api\/og\/tool-card\?tool=tours/, 'tourPageSeo must use dynamic /api/og/tool-card?tool=tours');
});

test('Phase 13 Law 7: live canary enforces check #23 daily_nightly_preservation and reusable 6-route Playwright smoke verifier exists', () => {
  const canary = read('scripts/pnm_live_canary.py');
  const smoke = read('scripts/pnm_playwright_smoke.mjs');

  assert.match(canary, /daily_nightly_preservation/, 'pnm_live_canary.py must include check #23 daily_nightly_preservation');
  assert.match(smoke, /\/hub\/daily-tournaments/, 'pnm_playwright_smoke.mjs must check /hub/daily-tournaments');
  assert.match(smoke, /\/hub\/poker-near-me\/compare/, 'pnm_playwright_smoke.mjs must check /hub/poker-near-me/compare');
  assert.match(smoke, /\/hub\/poker-series/, 'pnm_playwright_smoke.mjs must check /hub/poker-series');
  assert.match(smoke, /\/hub\/poker-tours/, 'pnm_playwright_smoke.mjs must check /hub/poker-tours');
});
