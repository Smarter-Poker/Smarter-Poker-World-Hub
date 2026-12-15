import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 26 Law 1: degraded venue SSR sets private no-store + noindex (soft-404 shield) and events-calendar tightens SSR s-maxage skew window', () => {
  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /if \(!venue\) \{\s*\/\/ Degraded SSR fallback[\s\S]*?res\?\.setHeader\?\.\('Cache-Control', 'private, no-store'\);/, 'degraded venue SSR fallback must disable edge caching');
  assert.match(venuePage, /noindex=\{!isIndexable \|\| !venue\}/, 'degraded venue SSR fallback must emit noindex to prevent soft-404 indexing');

  const ecPage = read('pages/hub/events-calendar.js');
  assert.match(ecPage, /'public, max-age=0, s-maxage=60, stale-while-revalidate=120'/, 'events-calendar SSR must use tight 60s s-maxage to prevent deploy-window HTML/JS skew');
});

test('Phase 26 Law 2: events-calendar wires 1-click Bankroll Manager handoff and keyboard shortcuts (/, m, l, c)', () => {
  const ecPage = read('pages/hub/events-calendar.js');
  assert.match(ecPage, /data-testid="ec-log-tournament-link"/, 'EventCard must expose 1-click Log Tournament Bankroll handoff');
  assert.match(ecPage, /\/hub\/bankroll-manager\?view=log-session&category=poker_mtt/, 'EventCard Bankroll link must use canonical poker_mtt handoff');
  assert.match(ecPage, /e\.key === '\/'[\s\S]*?ec-search-input/, 'events-calendar must support / keyboard shortcut to focus search');
  assert.match(ecPage, /e\.key === 'c' \|\| e\.key === 'C'/, 'events-calendar must support m/l/c view switching shortcuts');
});

test('Phase 26 Law 3: daily-tournaments wires Compare Top 3 Tonight, Webcal Subscribe, and / search shortcut', () => {
  const dtPage = read('pages/hub/daily-tournaments.js');
  assert.match(dtPage, /data-testid="daily-compare-top3-link"/, 'daily-tournaments must expose Compare Top 3 auto-shortlist link');
  assert.match(dtPage, /data-testid="daily-webcal-subscribe-link"/, 'daily-tournaments must expose Webcal Subscribe Calendar link');
  assert.match(dtPage, /webcal:\/\/smarter\.poker\/api\/poker\/calendar-feed/, 'Webcal subscribe link must target /api/poker/calendar-feed');
  assert.match(dtPage, /e\.key !== '\/'[\s\S]*?venue-search/, 'daily-tournaments must support / keyboard shortcut to focus search');
});

test('Phase 26 Law 4: PokerNearMeLocationPage places SkipToMainLink before hero, exposes Compare Top 3 testid, and Playwright smoke enforces WCAG landmark audit', () => {
  const locPage = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  const skipIdx = locPage.indexOf('<SkipToMainLink targetId="main-content" />');
  const heroIdx = locPage.indexOf('<div className="pnm-location-hero">');
  assert.ok(skipIdx > 0 && heroIdx > 0 && skipIdx < heroIdx, 'SkipToMainLink must precede the location hero landmark');
  assert.match(locPage, /data-testid="location-compare-top3-link"/, 'LocationPage must expose location-compare-top3-link');

  const smoke = read('scripts/pnm_playwright_smoke.mjs');
  assert.match(smoke, /a11yIssues/, 'Playwright smoke must enforce automated WCAG landmark/skip-link audit');
});
