import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 81 Law 1: /club-commander/home-game-templates serves Markdown negotiation, SoftwareApplication + FAQPage JSON-LD, 5 templates, and HomeGameSeoFooterKit', () => {
  const src = read('pages/club-commander/home-game-templates.js');
  assert.ok(src.includes('text/markdown'), 'missing Markdown negotiation');
  assert.ok(src.includes("'@type': 'SoftwareApplication'"), 'missing SoftwareApplication JSON-LD');
  assert.ok(src.includes("'@type': 'FAQPage'"), 'missing FAQPage JSON-LD');
  assert.ok(src.includes('data-testid="home-game-templates-grid"'), 'missing templates grid');
  for (const id of ['house-rules', 'cash-ledger', 'league-points', 'chip-denoms', 'community-invite']) {
    assert.ok(src.includes(`id: '${id}'`), `missing template ${id}`);
  }
  assert.ok(src.includes('Club Commander Home Game Software (Free)'), 'missing accurate Club Commander Home Game pricing');
  assert.ok(src.includes('HomeGameSeoFooterKit'), 'missing HomeGameSeoFooterKit');
});

test('Phase 81 Law 2: Main /hub/home-games, individual [slug] pages, and both Home Game tools wire HomeGameSeoFooterKit', () => {
  const targets = [
    'pages/hub/home-games.js',
    'pages/hub/home-games/[slug].js',
    'pages/tools/home-game-director.js',
    'pages/tools/home-game-kit.js',
  ];
  for (const rel of targets) {
    const src = read(rel);
    assert.ok(src.includes('HomeGameSeoFooterKit'), `${rel} must mount HomeGameSeoFooterKit`);
  }
});

test('Phase 81 Law 3: HomeGameSeoFooterKit carries 15+ cross-links including /club-commander/home-game-templates', () => {
  const src = read('src/components/home-games/HomeGameSeoFooterKit.jsx');
  assert.ok(src.includes("'/club-commander/home-game-templates'"), 'HomeGameSeoFooterKit missing templates link');
  const hrefMatches = src.match(/href:\s*'\/[^']+'/g) || [];
  assert.ok(hrefMatches.length >= 15, `expected >= 15 mesh links, got ${hrefMatches.length}`);
});

test('Phase 81 Law 4: Sitemaps, IndexNow, edge warmer, 25-URL live canary, Club Commander mesh, and llms.txt include /club-commander/home-game-templates', () => {
  assert.ok(read('src/lib/seo/sitemapBuilders.mjs').includes("'/club-commander/home-game-templates'"));
  assert.ok(read('scripts/seo/ping-indexnow.mjs').includes("'/club-commander/home-game-templates'"));
  assert.ok(read('scripts/seo/warm-edge-cache.mjs').includes("'/club-commander/home-game-templates'"));
  assert.ok(read('src/components/commander/ClubCommanderSeoFooterKit.jsx').includes("'/club-commander/home-game-templates'"));
  assert.ok(read('public/llms.txt').includes('https://smarter.poker/club-commander/home-game-templates'));

  const canary = read('scripts/seo/audit-live-schema-and-ttfb.mjs');
  assert.ok(canary.includes("'/club-commander/home-game-templates'"));
  const canaryEntries = canary.match(/^\s*'\/[^']*'/gm) || [];
  assert.ok(canaryEntries.length >= 25, `expected >= 25 canary URLs, got ${canaryEntries.length}`);
});
