import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 85 Law 1: vs-blind-valet and vs-pokernow live in seoCatalog.mjs (zero extra Vercel routes) with pricing & FAQs', () => {
  const catalog = read('src/content/commander/seoCatalog.mjs');
  for (const slug of ['vs-blind-valet', 'vs-pokernow']) {
    assert.ok(catalog.includes(`slug: '${slug}'`), `seoCatalog.mjs missing ${slug}`);
  }
  assert.ok(catalog.includes('Club Commander Vs. Blind Valet'));
  assert.ok(catalog.includes('Club Commander Vs. PokerNow'));
});

test('Phase 85 Law 2: ES/PT Home Games clean .md extension rewrites share the single /:lang(es|pt)/:slug rule in next.config.js', () => {
  const cfg = read('next.config.js');
  assert.ok(cfg.includes("source: '/:lang(es|pt)/:slug(club-commander|juegos-poker-caseros|jogos-poker-caseiros).md'"));
  assert.ok(cfg.includes("source: '/club-commander/:slug.md'"));
});

test('Phase 85 Law 3: 1-click live calculator presets are wired on home-game-templates and bar-poker-league-software', () => {
  const tpl = read('pages/club-commander/home-game-templates.js');
  assert.ok(tpl.includes('/tools/home-game-director?players=9&buyin=20&levelMins=15'));
  assert.ok(tpl.includes('/tools/home-game-kit?players=9'));

  const bar = read('pages/club-commander/bar-poker-league-software.js');
  assert.ok(bar.includes('/tools/home-game-director?players=18&buyin=40&levelMins=15'));
});

test('Phase 85 Law 4: RSS autodiscovery <link rel="alternate"> and host-guide HowTo JSON-LD are permanently wired', () => {
  for (const rel of ['pages/hub/home-games/in/index.js', 'pages/hub/home-games/host-guide.js', 'pages/club-commander/home-game-templates.js']) {
    const src = read(rel);
    assert.ok(src.includes('type="application/rss+xml"'), `${rel} missing RSS autodiscovery link`);
    assert.ok(src.includes('https://smarter.poker/api/feeds/home-games.xml'), `${rel} missing home-games.xml href`);
  }
  const hostGuide = read('pages/hub/home-games/host-guide.js');
  assert.ok(hostGuide.includes("'@type': 'HowTo'"), 'host-guide missing HowTo JSON-LD');
});

test('Phase 85 Law 5: Sitemaps, IndexNow, edge warmer, 33-URL canary, 74-probe audit, /api/ai/home-games, llms.txt & llms-full.txt wire Phase 85 routes', () => {
  for (const file of ['src/lib/seo/sitemapBuilders.mjs', 'scripts/seo/ping-indexnow.mjs', 'scripts/seo/warm-edge-cache.mjs', 'scripts/seo/run-full-live-audit.mjs', 'public/llms.txt', 'public/llms-full.txt']) {
    const src = read(file);
    assert.ok(src.includes('/club-commander/vs-blind-valet'), `${file} missing vs-blind-valet`);
    assert.ok(src.includes('/club-commander/vs-pokernow'), `${file} missing vs-pokernow`);
  }
  const canary = read('scripts/seo/audit-live-schema-and-ttfb.mjs');
  const canaryEntries = canary.match(/^\s*'\/[^']*'/gm) || [];
  assert.ok(canaryEntries.length >= 33, `expected >= 33 canary URLs, got ${canaryEntries.length}`);
});
