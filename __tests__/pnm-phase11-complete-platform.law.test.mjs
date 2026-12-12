import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { classifyWaitlistPressure } from '../src/lib/poker-near-me/tournamentValue.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Phase 11 Law 1: scrape-targets-tournaments.json has zero duplicate pa_slugs, zero poisoned fuzzy collisions, and covers flagship NV/TX/FL/CA/PA/MI rooms', () => {
  const tData = JSON.parse(readRepo('data/scrape-targets-tournaments.json'));
  const targets = tData.targets || tData.venues || [];
  const seen = new Set();
  for (const row of targets) {
    assert.ok(row.pa_slug, 'every target must have a pa_slug');
    assert.ok(!seen.has(row.pa_slug), `Duplicate pa_slug ${row.pa_slug}`);
    seen.add(row.pa_slug);
  }
  for (const bad of ['stars-casino-tracy', 'treasure-island-welch', 'fortune-poker-club-houston', 'horseshoe-indy-shelbyville']) {
    assert.ok(!seen.has(bad), `Poisoned fuzzy slug ${bad} must not remain`);
  }
  for (const flagship of [
    'venetian-las-vegas',
    'resorts-world-las-vegas',
    'texas-card-house-austin',
    'texas-card-house-dallas',
    'prime-social-houston',
    'palm-beach-kennel-club-west-palm-beach',
    'bicycle-casino-bell-gardens',
    'live-casino-hotel-philadelphia',
    'motorcity-casino-detroit',
  ]) {
    assert.ok(seen.has(flagship), `Missing flagship US room ${flagship}`);
  }
});

test('Phase 11 Law 2: daily-tournaments.js paginates DOM rendering (visibleCount), memoizes TournamentCard, and wires grade filter, CSV export & multi-event session plan tray', () => {
  const dt = readRepo('pages/hub/daily-tournaments.js');
  assert.match(dt, /const \[visibleCount, setVisibleCount\] = useState\(60\)/);
  assert.match(dt, /sortedTournaments\.slice\(0, visibleCount\)/);
  assert.match(dt, /data-testid="daily-load-more-btn"/);
  assert.match(dt, /const TournamentCard = (?:React\.)?memo\(/);
  assert.match(dt, /data-testid="daily-grade-filter"/);
  assert.match(dt, /data-testid="daily-export-csv-btn"/);
  assert.match(dt, /data-testid="daily-session-plan-tray"/);
  assert.match(dt, /data-testid="daily-plan-toggle-btn"/);
});

test('Phase 11 Law 3: High-cardinality PNM list cards are wrapped in React.memo with lazy/async image decoding', () => {
  for (const rel of [
    'src/components/poker-near-me/VenueCard.js',
    'src/components/poker-near-me/TourCard.js',
    'src/components/poker-near-me/RichTourCard.jsx',
    'src/components/poker-near-me/SeriesCard.js',
    'src/components/poker-series/TourCard.js',
  ]) {
    assert.match(readRepo(rel), /export default (?:React\.)?memo\(/, `${rel} must be wrapped in React.memo`);
  }
  assert.match(readRepo('src/components/poker-near-me/TourCard.js'), /loading="lazy"[\s\S]*?decoding="async"/);
  assert.match(readRepo('src/components/poker-near-me/RichTourCard.jsx'), /loading="lazy" decoding="async"/);
});

test('Phase 11 Law 4: events-calendar.js pagination uses filteredEvents totalFiltered and resets visibleCount on filter change', () => {
  const ec = readRepo('pages/hub/events-calendar.js');
  assert.match(ec, /totalFiltered:\s*filteredEvents\.length/);
  assert.match(ec, /visibleCount < dateGroups\.totalFiltered/);
  assert.match(ec, /setVisibleCount\(50\)/);
});

test('Phase 11 Law 5: classifyWaitlistPressure classifies Walk-In Friendly / Short / Moderate / Heavy Wait accurately and is wired on compare.js & LiveGamesFeed.jsx', () => {
  assert.equal(classifyWaitlistPressure(0, 0), null);
  assert.deepEqual(classifyWaitlistPressure(12, 0), { tier: 'walk_in', label: 'Walk-In Friendly', ratio: 0 });
  assert.equal(classifyWaitlistPressure(10, 5).tier, 'short_wait');
  assert.equal(classifyWaitlistPressure(10, 12).tier, 'moderate_wait');
  assert.equal(classifyWaitlistPressure(10, 25).tier, 'heavy_wait');

  const cmp = readRepo('pages/hub/poker-near-me/compare.js');
  assert.match(cmp, /classifyWaitlistPressure/);
  assert.match(cmp, /data-testid="compare-waitlist-pressure"/);
  assert.match(cmp, /data-testid="compare-structure-grade"/);
  assert.match(cmp, /<VenueOfflineBanner/);

  const lgf = readRepo('src/components/poker-near-me/LiveGamesFeed.jsx');
  assert.match(lgf, /data-testid="live-walkin-pill"/);
  assert.match(lgf, /Walk-In Friendly/);
});

test('Phase 11 Law 6: poker-series.js and poker-tours.js bind / search focus shortcut and poker-series.js supports Sort: Highest Guarantee', () => {
  const ps = readRepo('pages/hub/poker-series.js');
  assert.match(ps, /e\.key === '\/'/);
  assert.match(ps, /case 'gtd':/);
  assert.match(ps, /value="gtd">Sort: Highest Guarantee/);

  const pt = readRepo('pages/hub/poker-tours.js');
  assert.match(pt, /e\.key === '\/'/);
});

test('Phase 11 Law 7: seriesSeo.mjs and tourPageSeo.js use dynamic OG card URLs in JSON-LD instead of generic og-default.png', () => {
  const sSeo = readRepo('src/lib/poker-near-me/seriesSeo.mjs');
  assert.match(sSeo, /event\.image = v\.logoUrl \|\| seriesOgImage\(v\);/);

  const tSeo = readRepo('src/lib/seo/tourPageSeo.js');
  assert.match(tSeo, /\/api\/og\/tool-card\?tool=tours/);
});
