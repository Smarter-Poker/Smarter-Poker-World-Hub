import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 82 Law 1: /club-commander/bar-poker-league-software serves Markdown negotiation, $29 SoftwareApplication + FAQPage JSON-LD, and HomeGameSeoFooterKit', () => {
  const src = read('pages/club-commander/bar-poker-league-software.js');
  assert.ok(src.includes('text/markdown'), 'missing Markdown negotiation');
  assert.ok(src.includes("'@type': 'SoftwareApplication'"), 'missing SoftwareApplication JSON-LD');
  assert.ok(src.includes("price: '29'"), 'missing $29 offer parity');
  assert.ok(src.includes("'@type': 'FAQPage'"), 'missing FAQPage JSON-LD');
  assert.ok(src.includes('data-testid="bar-league-capabilities"'), 'missing bar-league-capabilities');
  assert.ok(src.includes('$29 A Month After 3 Months At $1 A Month'), 'missing accurate Club Commander Home Game pricing');
  assert.ok(src.includes('HomeGameSeoFooterKit'), 'missing HomeGameSeoFooterKit');
});

test('Phase 82 Law 2: /api/ai/home-games exposes partner badges, templates, host guide, bar league, and Club Commander Home Game software URLs', () => {
  const src = read('pages/api/ai/home-games.js');
  for (const key of ['directory_by_state_url', 'near_me_url', 'host_guide_url', 'partner_badges_url', 'templates_url', 'bar_league_software_url', 'club_commander_home_game_software']) {
    assert.ok(src.includes(key), `/api/ai/home-games missing ${key}`);
  }
});

test('Phase 82 Law 3: Compare & Guide Home Games landers wire HomeGameSeoFooterKit and mesh carries >= 16 links', () => {
  assert.ok(read('pages/compare/best-poker-home-game-apps.js').includes('HomeGameSeoFooterKit'));
  assert.ok(read('pages/guides/how-to-run-a-poker-home-game-league.js').includes('HomeGameSeoFooterKit'));
  const meshSrc = read('src/components/home-games/HomeGameSeoFooterKit.jsx');
  assert.ok(meshSrc.includes("'/club-commander/bar-poker-league-software'"));
  const hrefMatches = meshSrc.match(/href:\s*'\/[^']+'/g) || [];
  assert.ok(hrefMatches.length >= 16, `expected >= 16 mesh links, got ${hrefMatches.length}`);
});

test('Phase 82 Law 4: Sitemaps, IndexNow, edge warmer, 26-URL live canary, llms.txt & llms-full.txt include /club-commander/bar-poker-league-software', () => {
  assert.ok(read('src/lib/seo/sitemapBuilders.mjs').includes("'/club-commander/bar-poker-league-software'"));
  assert.ok(read('scripts/seo/ping-indexnow.mjs').includes("'/club-commander/bar-poker-league-software'"));
  assert.ok(read('scripts/seo/warm-edge-cache.mjs').includes("'/club-commander/bar-poker-league-software'"));
  assert.ok(read('public/llms.txt').includes('https://smarter.poker/club-commander/bar-poker-league-software'));
  assert.ok(read('public/llms-full.txt').includes('https://smarter.poker/club-commander/bar-poker-league-software'));
  assert.ok(read('public/llms-full.txt').includes('https://smarter.poker/club-commander/home-game-partners'));
  assert.ok(read('public/llms-full.txt').includes('https://smarter.poker/club-commander/home-game-templates'));

  const canary = read('scripts/seo/audit-live-schema-and-ttfb.mjs');
  assert.ok(canary.includes("'/club-commander/bar-poker-league-software'"));
  const canaryEntries = canary.match(/^\s*'\/[^']*'/gm) || [];
  assert.ok(canaryEntries.length >= 26, `expected >= 26 canary URLs, got ${canaryEntries.length}`);
});
