import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COMMANDER_PAGES } from '../src/content/commander/seoCatalog.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 88 Law 1: Home Game Director has 1-click Print Blind & Payout Sheet button and live-state signup attribution', () => {
  const dir = read('pages/tools/home-game-director.js');
  assert.ok(dir.includes('data-testid="print-blind-payout-sheet"'), 'Missing print-blind-payout-sheet button');
  assert.ok(dir.includes('@media print'), 'Missing @media print stylesheet');
  assert.ok(dir.includes('source=home-games&src=home-game-director'), 'Missing source=home-games attribution on home-game-director');

  const kit = read('pages/tools/home-game-kit.js');
  assert.ok(kit.includes('source=home-games&src=home-game-kit'), 'Missing source=home-games attribution on home-game-kit');
});

test('Phase 88 Law 2: RSS autodiscovery spans all 15 core Home Games pages with unique titles', () => {
  const pages = [
    'pages/hub/home-games/host-guide.js',
    'pages/hub/home-games/in/index.js',
    'pages/hub/home-games/near-me.js',
    'pages/club-commander/home-game-templates.js',
    'pages/club-commander/bar-poker-league-software.js',
    'pages/club-commander/charity-poker-tournament-software.js',
    'pages/club-commander/home-game-partners.js',
    'pages/club-commander/home-game-qr-poster.js',
    'pages/features/home-poker-games.js',
    'pages/es/juegos-poker-caseros.js',
    'pages/pt/jogos-poker-caseiros.js',
    'pages/tools/home-game-director.js',
    'pages/tools/home-game-kit.js',
    'pages/compare/best-poker-home-game-apps.js',
    'pages/guides/how-to-run-a-poker-home-game-league.js',
  ];
  const titles = new Set();
  for (const rel of pages) {
    const src = read(rel);
    assert.ok(src.includes('type="application/rss+xml"'), `${rel} missing application/rss+xml`);
    const m = src.match(/type="application\/rss\+xml"[\s\S]{0,200}?title="([^"]+)"/);
    assert.ok(m && m[1], `${rel} missing RSS link title`);
    assert.ok(!titles.has(m[1]), `Duplicate RSS link title "${m[1]}" in ${rel}`);
    titles.add(m[1]);
  }
});

test('Phase 88 Law 3: Top-State Quick-Jump Bar exists on near-me and GEO cross-pollination exists on in/[state]', () => {
  const nearMe = read('pages/hub/home-games/near-me.js');
  assert.ok(nearMe.includes('data-testid="near-me-top-states-bar"'), 'Missing near-me-top-states-bar');

  const statePage = read('pages/hub/home-games/in/[state]/index.js');
  assert.ok(statePage.includes('data-testid="state-home-games-geo-crosslinks"'), 'Missing state-home-games-geo-crosslinks');
  assert.ok(statePage.includes('/daily-tournaments/'), 'Missing daily-tournaments state cross-link');
  assert.ok(statePage.includes('/club-commander/states/'), 'Missing club-commander state cross-link');
});

test('Phase 88 Law 4: Entity Graph @id linking on /club-commander/[slug] and Home Games URLs in mcp-registry.json', () => {
  const slugPage = read('pages/club-commander/[slug].js');
  assert.ok(slugPage.includes('https://smarter.poker/#organization'), 'Missing #organization @id on /club-commander/[slug]');
  assert.ok(slugPage.includes('https://smarter.poker/club-commander#software'), 'Missing #software @id on /club-commander/[slug]');

  const registry = JSON.parse(read('public/.well-known/mcp-registry.json'));
  assert.equal(registry.home_games_rss_url, 'https://smarter.poker/api/feeds/home-games.xml');
  assert.equal(registry.home_games_api_url, 'https://smarter.poker/api/ai/home-games');
});

test('Phase 88 Law 5: COMMANDER_MESH_LINKS Integrity — every href in ClubCommanderSeoFooterKit resolves to a real page or seoCatalog slug', () => {
  const footerSrc = read('src/components/commander/ClubCommanderSeoFooterKit.jsx');
  const start = footerSrc.indexOf('const COMMANDER_MESH_LINKS = [');
  const meshBlock = footerSrc.slice(start, footerSrc.indexOf('];', start));
  const hrefs = [...meshBlock.matchAll(/href:\s*'(\/[^']+)'/g)].map((m) => m[1]);
  assert.ok(hrefs.length >= 26, `Expected >= 26 Club Commander mesh links, got ${hrefs.length}`);

  const catalogSlugs = new Set(COMMANDER_PAGES.map((p) => `/club-commander/${p.slug}`));
  const broken = [];
  for (const href of hrefs) {
    if (catalogSlugs.has(href)) continue;
    const relJs = path.join(ROOT, 'pages', `${href}.js`);
    const relIdx = path.join(ROOT, 'pages', href, 'index.js');
    if (!fs.existsSync(relJs) && !fs.existsSync(relIdx)) {
      broken.push(href);
    }
  }
  assert.deepEqual(broken, [], `Broken COMMANDER_MESH_LINKS targets: ${broken.join(', ')}`);
});
