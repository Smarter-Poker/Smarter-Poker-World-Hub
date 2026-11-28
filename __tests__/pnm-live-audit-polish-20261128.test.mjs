/**
 * Poker Near Me live audit polish regression pins (2026-11-28).
 *
 * Covers the real live Chromium/WebKit defects surfaced on https://smarter.poker:
 * 1. Blue-on-blue primary CTA labels in Enable Location & Manual Location modals
 *    (.pnc-ink--blue set -webkit-text-fill-color over cobalt primary plates).
 * 2. Tablet 768px Family Nav overflow ("Locations" spilled into "Events" when
 *    10-column grid activated at 760px instead of 960px).
 * 3. Breadcrumb "/" vertical zigzag misalignment on /hub/tours/[code] and
 *    /hub/series/[id] (block 44px links vs flex-centered "/" separators).
 * 4. Command Menu .sp-command-search overlapping top 13.7px of the first
 *    .sp-menu-row ("Poker Near Me Command Deck") due to a stale sticky top
 *    offset applied to a position: relative element.
 * 5. 70px/80px blank void above breadcrumb on /hub/series/[id] (.series-page).
 * 6. Search box icon-to-text gap on /hub/poker-series, labeled "Close" chrome
 *    key on Global Search overlay, and non-clipping 393px placeholders in
 *    Lobby, Global Search, and Road Trip Planner.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. Primary/cobalt console plates reset -webkit-text-fill-color to #ffffff for >7:1 contrast', () => {
  const consoleCss = read('src/styles/worlds/poker-near-me-console.css');
  const plateRule = consoleCss.match(
    /\.pnc\[data-pnm-console='painted-chassis-v1'\] \.pnc-plate \.pnc-plate__text\[class\*='pnc-ink--'\]\s*\{([^}]*)\}/,
  );
  assert.ok(plateRule, 'expected plate text ink override rule in poker-near-me-console.css');
  assert.match(plateRule[1], /color:\s*#ffffff\s*!important;/);
  assert.match(plateRule[1], /-webkit-text-fill-color:\s*#ffffff\s*!important;/);

  const sdCss = read('src/styles/worlds/poker-near-me-smarterdesign.css');
  assert.match(sdCss, /\.pnc-ink--gold\s*\{[^}]*-webkit-text-fill-color:\s*#86daff\s*!important;/);
  assert.match(sdCss, /\.pnc-ink--muted\s*\{[^}]*-webkit-text-fill-color:\s*#bdd0e2\s*!important;/);
  assert.match(sdCss, /\.pnc-ink--white\s*\{[^}]*-webkit-text-fill-color:\s*#f2f7ff\s*!important;/);
});

test('2. Family Nav keeps 5x2 grid on 768px tablets and switches to 10 columns only at >=960px', () => {
  const navCss = read('src/styles/worlds/poker-near-me-console-nav.css');
  assert.doesNotMatch(navCss, /@media\s*\(min-width:\s*760px\)\s*\{[\s\S]*?repeat\(10/);
  assert.match(
    navCss,
    /@media\s*\(min-width:\s*960px\)\s*\{\s*\.pnm-console-family-nav__rail\s*\{\s*grid-template-columns:\s*repeat\(10,\s*minmax\(0,\s*1fr\)\);/,
  );
});

test('3. Breadcrumb links use inline-flex centering on tour and series detail pages', () => {
  for (const file of ['pages/hub/tours/[code].js', 'pages/hub/series/[id].js']) {
    const src = read(file);
    const linkRule = src.match(/\.breadcrumb-link\s*\{([^}]*)\}/);
    assert.ok(linkRule, `expected .breadcrumb-link rule in ${file}`);
    assert.match(linkRule[1], /display:\s*inline-flex;/, `${file} .breadcrumb-link must be inline-flex`);
    assert.match(linkRule[1], /align-items:\s*center;/, `${file} .breadcrumb-link must align-items: center`);
    assert.match(linkRule[1], /min-height:\s*44px;/, `${file} .breadcrumb-link must preserve 44px touch target`);

    const sepRule = src.match(/\.breadcrumb-sep\s*\{([^}]*)\}/);
    assert.ok(sepRule, `expected .breadcrumb-sep rule in ${file}`);
    assert.match(sepRule[1], /display:\s*inline-flex;/, `${file} .breadcrumb-sep must be inline-flex`);
    assert.match(sepRule[1], /align-items:\s*center;/, `${file} .breadcrumb-sep must align-items: center`);
  }
});

test('4. Command Menu .sp-command-search stays in flow with top: auto (no overlap onto first row)', () => {
  const menuCss = read('src/styles/worlds/poker-near-me-console-menu.css');
  const searchRule = menuCss.match(
    /body\.world-poker-near-me \.sp-drawer\[data-pnm-console='painted-command-drawer-v1'\] \.sp-command-search\s*\{([^}]*)\}/,
  );
  assert.ok(searchRule, 'expected .sp-command-search rule in poker-near-me-console-menu.css');
  assert.match(searchRule[1], /top:\s*auto\s*!important;/);
  assert.doesNotMatch(searchRule[1], /var\(--pnm-row-height\)/);
});

test('5. Series detail .series-page removes the legacy 70px/80px blank top padding void', () => {
  const seriesSrc = read('pages/hub/series/[id].js');
  const baseRule = seriesSrc.match(/\.series-page\s*\{([^}]*)\}/);
  assert.ok(baseRule, 'expected base .series-page rule');
  assert.match(baseRule[1], /padding:\s*20px 16px 60px;/);
  assert.doesNotMatch(seriesSrc, /\.series-page\s*\{[^}]*padding:\s*(?:70|80)px/);
  assert.match(seriesSrc, /@media\s*\(max-width:\s*768px\)\s*\{\s*\.series-page\s*\{\s*padding:\s*12px 12px 40px;/);
});

test('6. Search icon gap, labeled Close chrome key, and non-clipping 393px placeholders', () => {
  // (a) /hub/poker-series search input left padding
  const cmdCss = read('src/styles/worlds/poker-near-me-command-surfaces.css');
  const inputRule = cmdCss.match(/body\.world-poker-near-me \.tours-search-bar-input\s*\{([^}]*)\}/);
  assert.ok(inputRule, 'expected .tours-search-bar-input rule in poker-near-me-command-surfaces.css');
  assert.match(inputRule[1], /padding:\s*0 10px 0 10px\s*!important;/);

  const seriesListSrc = read('pages/hub/poker-series.js');
  assert.match(seriesListSrc, /\.tours-search-bar-input\s*\{[^}]*padding-left:\s*10px;/);

  // (b) Global Search overlay labeled Close chrome key (44px+ tall)
  const gsoSrc = read('src/components/poker-near-me/GlobalSearchOverlay.jsx');
  assert.match(
    gsoSrc,
    /<button type="button" className="gso-back sp-icon-btn" onClick=\{onClose\} aria-label="Close" style=\{\{ '--sp-btn-size': '44px' \}\}>\s*<span className="gso-back__label">Close<\/span>\s*<\/button>/,
  );
  const gsoCss = read('src/styles/worlds/poker-near-me-console-search.css');
  const backRule = gsoCss.match(/body\.world-poker-near-me \.gso-console-overlay\[role='dialog'\] \.gso-back\s*\{([^}]*)\}/);
  assert.ok(backRule, 'expected .gso-back chrome key rule in poker-near-me-console-search.css');
  assert.match(backRule[1], /min-width:\s*72px\s*!important;/);
  assert.match(backRule[1], /min-height:\s*44px\s*!important;/);
  assert.match(backRule[1], /chrome-row\.webp/);

  // (c) Non-clipping 393px placeholders in Lobby, Global Search, and Road Trip Planner
  const lobbySrc = read('src/components/poker-near-me/lobby/LobbyOverlay.jsx');
  assert.match(lobbySrc, /searchQuery \|\| 'Search Venues, Tours, Series'/);
  assert.match(gsoSrc, /placeholder="Search Venues, Tours, Series"/);

  const rtpSrc = read('src/components/poker-near-me/RoadTripPlanner.jsx');
  assert.match(rtpSrc, /placeholder="Origin, Dallas, TX"/);
  assert.match(rtpSrc, /placeholder="Destination, Las Vegas, NV"/);
});
