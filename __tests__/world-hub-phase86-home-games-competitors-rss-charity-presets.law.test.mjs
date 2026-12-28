import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 86 Law 1: vs-blinds-are-up and vs-pokerrrr-2 exist in seoCatalog & hubMeta with 1:1 parity and clean copy', () => {
  const catalog = read('src/content/commander/seoCatalog.mjs');
  const hubMeta = read('src/content/commander/hubMeta.mjs');

  for (const slug of ['vs-blinds-are-up', 'vs-pokerrrr-2']) {
    assert.ok(catalog.includes(`slug: '${slug}'`), `seoCatalog.mjs missing ${slug}`);
    assert.ok(hubMeta.includes(`slug: '${slug}'`), `hubMeta.mjs missing ${slug}`);
  }

  assert.ok(!/100%\s+free|always\s+free/i.test(catalog), 'seoCatalog.mjs must not use forbidden free-claim phrasing');
});

test('Phase 86 Law 2: RSS 2.0 home-games feed includes all 4 competitor capture pages', () => {
  const feed = read('pages/api/feeds/home-games.xml.js');
  for (const slug of ['vs-blind-valet', 'vs-pokernow', 'vs-blinds-are-up', 'vs-pokerrrr-2']) {
    assert.ok(feed.includes(`/club-commander/${slug}`), `home-games.xml.js missing ${slug}`);
  }
});

test('Phase 86 Law 3: RSS autodiscovery link tag with unique title is wired across all 7 core Home Games pages', () => {
  const pages = [
    'pages/hub/home-games/host-guide.js',
    'pages/hub/home-games/in/index.js',
    'pages/club-commander/home-game-templates.js',
    'pages/club-commander/bar-poker-league-software.js',
    'pages/club-commander/charity-poker-tournament-software.js',
    'pages/club-commander/home-game-partners.js',
    'pages/club-commander/home-game-qr-poster.js',
  ];
  const titles = new Set();
  for (const rel of pages) {
    const src = read(rel);
    assert.ok(src.includes('type="application/rss+xml"'), `${rel} missing application/rss+xml link`);
    assert.ok(src.includes('https://smarter.poker/api/feeds/home-games.xml'), `${rel} missing home-games.xml href`);
    const m = src.match(/type="application\/rss\+xml"[\s\S]{0,180}?title="([^"]+)"/);
    assert.ok(m && m[1], `${rel} missing RSS link title`);
    assert.ok(!titles.has(m[1]), `Duplicate RSS link title "${m[1]}" in ${rel}`);
    titles.add(m[1]);
  }
});

test('Phase 86 Law 4: Charity tournament software page wires 1-click live calculator presets', () => {
  const src = read('pages/club-commander/charity-poker-tournament-software.js');
  assert.ok(src.includes('data-testid="charity-calculator-presets"'), 'Missing charity-calculator-presets container');
  assert.ok(src.includes('/tools/home-game-director?players=36&buyin=100&levelMins=20'), 'Missing 36-player charity preset');
  assert.ok(src.includes('/tools/home-game-director?players=54&buyin=150&levelMins=20'), 'Missing 54-player charity preset');
  assert.ok(src.includes('/tools/home-game-kit?format=tournament&players=10&set=1000&preset=t25000'), 'Missing 1000-chip charity kit preset');
});

test('Phase 86 Law 5: Full ecosystem wiring across footers, AI feed, sitemap, IndexNow, edge warm, canary, full audit, and llms manifests', () => {
  const targets = [
    'src/components/home-games/HomeGameSeoFooterKit.jsx',
    'src/components/commander/ClubCommanderSeoFooterKit.jsx',
    'pages/api/ai/home-games.js',
    'src/lib/seo/sitemapBuilders.mjs',
    'scripts/seo/ping-indexnow.mjs',
    'scripts/seo/warm-edge-cache.mjs',
    'scripts/seo/audit-live-schema-and-ttfb.mjs',
    'scripts/seo/run-full-live-audit.mjs',
    'public/llms.txt',
    'public/llms-full.txt',
  ];

  for (const rel of targets) {
    const src = read(rel);
    assert.ok(src.includes('vs-blinds-are-up'), `${rel} missing vs-blinds-are-up`);
    assert.ok(src.includes('vs-pokerrrr-2'), `${rel} missing vs-pokerrrr-2`);
  }
});
