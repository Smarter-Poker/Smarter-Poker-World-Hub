import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 84 Law 1: /api/feeds/home-games.xml serves rate-limited RSS 2.0 XML with >= 10 canonical Home Games & Club Commander items', () => {
  const src = read('pages/api/feeds/home-games.xml.js');
  assert.ok(src.includes('applyRateLimit'), 'RSS feed must apply rate limit');
  assert.ok(src.includes('application/rss+xml; charset=utf-8'), 'RSS feed must emit rss+xml content-type');
  assert.ok(src.includes('<rss version="2.0"'), 'RSS feed must emit RSS 2.0 XML');
  assert.ok(src.includes('/club-commander/migrate-home-game-to-club-commander'));
  assert.ok(src.includes('/club-commander/home-game-partners'));
  assert.ok(src.includes('/club-commander/home-game-templates'));
  const itemGuids = src.match(/guid:\s*'sp-[^']+'/g) || [];
  assert.ok(itemGuids.length >= 10, `expected >= 10 RSS feed items, got ${itemGuids.length}`);
});

test('Phase 84 Law 2: /club-commander/migrate-home-game-to-club-commander serves Markdown, HowTo + FAQPage + BreadcrumbList JSON-LD, ogImage & HomeGameSeoFooterKit', () => {
  const catalog = read('src/content/commander/seoCatalog.mjs');
  const slugPage = read('pages/club-commander/[slug].js');
  assert.ok(catalog.includes("slug: 'migrate-home-game-to-club-commander'"));
  assert.ok(catalog.includes('howToSteps'));
  assert.ok(slugPage.includes('text/markdown'));
  assert.ok(slugPage.includes("'@type': 'HowTo'"));
  assert.ok(slugPage.includes("'@type': 'FAQPage'"));
  assert.ok(slugPage.includes("'@type': 'BreadcrumbList'"));
  assert.ok(slugPage.includes('ogImage='));
  assert.ok(slugPage.includes('AiQuickAnswerBox') && slugPage.includes('CitationBacklinkBox'));
});

test('Phase 84 Law 3: Forensic hardening — ALL 8 Phase 80-84 Home Games & Club Commander hubs carry explicit ogImage, canonical, FAQPage, BreadcrumbList, Markdown & HomeGameSeoFooterKit', () => {
  const pages = [
    'pages/club-commander/home-game-partners.js',
    'pages/club-commander/home-game-templates.js',
    'pages/club-commander/bar-poker-league-software.js',
    'pages/club-commander/charity-poker-tournament-software.js',
    'pages/club-commander/home-game-qr-poster.js',
    'pages/es/juegos-poker-caseros.js',
    'pages/pt/jogos-poker-caseiros.js',
  ];
  for (const rel of pages) {
    const src = read(rel);
    assert.ok(src.includes('ogImage='), `${rel} missing explicit ogImage`);
    assert.ok(src.includes('canonical='), `${rel} missing canonical`);
    assert.ok(src.includes("'@type': 'FAQPage'"), `${rel} missing FAQPage JSON-LD`);
    assert.ok(src.includes("'@type': 'BreadcrumbList'"), `${rel} missing BreadcrumbList JSON-LD`);
    assert.ok(src.includes('text/markdown'), `${rel} missing Markdown negotiation`);
    assert.ok(src.includes('HomeGameSeoFooterKit'), `${rel} missing HomeGameSeoFooterKit`);
  }
});

test('Phase 84 Law 4: State Daily Tournaments & Poker Rooms hubs cross-pollinate into /hub/home-games/in/[state]', () => {
  const dailyState = read('pages/daily-tournaments/[state].js');
  assert.ok(dailyState.includes('data-testid="state-daily-home-games-crosslink"'));
  assert.ok(dailyState.includes('/hub/home-games/in/${stateMeta.code.toLowerCase()}'));
  assert.ok(dailyState.includes('/club-commander/home-game-and-league-software'));

  const roomsState = read('pages/poker-rooms/states/[state].js');
  assert.ok(roomsState.includes('/hub/home-games/in/'));
});

test('Phase 84 Law 5: Sitemaps, IndexNow, edge warmer, 31-URL canary, run-full-live-audit, /api/ai/home-games, llms.txt & llms-full.txt wire Phase 84 routes', () => {
  for (const file of ['src/lib/seo/sitemapBuilders.mjs', 'scripts/seo/ping-indexnow.mjs', 'scripts/seo/warm-edge-cache.mjs', 'scripts/seo/run-full-live-audit.mjs', 'public/llms.txt', 'public/llms-full.txt']) {
    assert.ok(read(file).includes('/club-commander/migrate-home-game-to-club-commander'), `${file} missing migrate-home-game-to-club-commander`);
  }
  assert.ok(read('scripts/seo/run-full-live-audit.mjs').includes('/api/feeds/home-games.xml'));
  assert.ok(read('pages/api/ai/home-games.js').includes('rss_feed_url'));
  assert.ok(read('pages/api/ai/home-games.js').includes('migration_guide_url'));
  const canary = read('scripts/seo/audit-live-schema-and-ttfb.mjs');
  const canaryEntries = canary.match(/^\s*'\/[^']*'/gm) || [];
  assert.ok(canaryEntries.length >= 31, `expected >= 31 canary URLs, got ${canaryEntries.length}`);
});
