import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 80 Law 1: HomeGameSeoFooterKit wires AEO, CRO, UnlockGate, 14-link mesh, AI prompt, citation box, and exit intent', () => {
  const src = read('src/components/home-games/HomeGameSeoFooterKit.jsx');
  assert.ok(src.includes('AiQuickAnswerBox'), 'missing AiQuickAnswerBox');
  assert.ok(src.includes('SmarterConversionCta'), 'missing SmarterConversionCta');
  assert.ok(src.includes('SmarterAccountUnlockGate'), 'missing SmarterAccountUnlockGate');
  assert.ok(src.includes('variant="live-venue-intel"'), 'must use valid live-venue-intel PRESETS key');
  assert.ok(src.includes('AiPromptLauncher'), 'missing AiPromptLauncher');
  assert.ok(src.includes('CitationBacklinkBox'), 'missing CitationBacklinkBox');
  assert.ok(src.includes('SmarterExitIntentOffer'), 'missing SmarterExitIntentOffer');
  assert.ok(src.includes('data-testid="home-games-internal-mesh"'), 'missing home-games-internal-mesh');
  assert.ok(src.includes('/club-commander/home-game-and-league-software'), 'missing Club Commander Home Games link');
  assert.ok(src.includes('/club-commander/home-game-partners'), 'missing Home Games Partners link');
  assert.ok(src.includes('Club Commander Home Game Software (Free)') || src.includes('Club Commander Home Game Software Free'), 'missing accurate Club Commander Home Game pricing');
  const hrefMatches = src.match(/href:\s*'\/[^']+'/g) || [];
  assert.ok(hrefMatches.length >= 14, `expected >= 14 mesh links, got ${hrefMatches.length}`);
});

test('Phase 80 Law 2: /club-commander/home-game-partners serves Markdown negotiation, SoftwareApplication + FAQPage JSON-LD, and HTML/Markdown backlink badges', () => {
  const src = read('pages/club-commander/home-game-partners.js');
  assert.ok(src.includes('text/markdown'), 'missing Markdown negotiation');
  assert.ok(src.includes("'@type': 'SoftwareApplication'"), 'missing SoftwareApplication JSON-LD');
  assert.ok(src.includes("'@type': 'FAQPage'"), 'missing FAQPage JSON-LD');
  assert.ok(src.includes('data-testid="home-game-badge-generator"'), 'missing badge generator');
  assert.ok(src.includes('https://smarter.poker/club-commander/home-game-and-league-software'), 'missing Club Commander Home Games backlink target');
  assert.ok(src.includes('https://smarter.poker/hub/home-games'), 'missing Home Games directory backlink target');
  assert.ok(src.includes('Club Commander Home Game Software (Free)') || src.includes('Club Commander Home Game Software Free'), 'missing Club Commander pricing parity');
  assert.ok(src.includes('HomeGameSeoFooterKit'), 'missing HomeGameSeoFooterKit');
});

test('Phase 80 Law 3: All 6 core Home Games SEO/GEO/feature pages wire HomeGameSeoFooterKit and /hub/home-games/in emits FAQPage JSON-LD', () => {
  const pages = [
    'pages/hub/home-games/in/index.js',
    'pages/hub/home-games/in/[state]/index.js',
    'pages/hub/home-games/in/[state]/[city].js',
    'pages/hub/home-games/host-guide.js',
    'pages/hub/home-games/near-me.js',
    'pages/features/home-poker-games.js',
  ];
  for (const rel of pages) {
    const src = read(rel);
    assert.ok(src.includes('HomeGameSeoFooterKit'), `${rel} must wire HomeGameSeoFooterKit`);
  }
  const indexSrc = read('pages/hub/home-games/in/index.js');
  assert.ok(indexSrc.includes("'@type': 'FAQPage'"), 'pages/hub/home-games/in/index.js must emit FAQPage JSON-LD');
});

test('Phase 80 Law 4: Sitemaps, IndexNow, edge warmer, 24-URL live canary, Club Commander mesh, and llms.txt include Home Games & Partners', () => {
  const sitemap = read('src/lib/seo/sitemapBuilders.mjs');
  assert.ok(sitemap.includes("'/hub/home-games/host-guide'"), 'sitemap missing host-guide');
  assert.ok(sitemap.includes("'/club-commander/home-game-partners'"), 'sitemap missing partners');

  const indexNow = read('scripts/seo/ping-indexnow.mjs');
  for (const p of ['/hub/home-games', '/hub/home-games/in', '/hub/home-games/host-guide', '/club-commander/home-game-partners', '/club-commander/home-game-and-league-software']) {
    assert.ok(indexNow.includes(`'${p}'`), `ping-indexnow missing ${p}`);
  }

  const warmer = read('scripts/seo/warm-edge-cache.mjs');
  assert.ok(warmer.includes("'/club-commander/home-game-partners'"), 'warmer missing partners');
  assert.ok(warmer.includes("'/hub/home-games/in'"), 'warmer missing in');

  const canary = read('scripts/seo/audit-live-schema-and-ttfb.mjs');
  assert.ok(canary.includes("'/club-commander/home-game-partners'"), 'canary missing partners');
  assert.ok(canary.includes("'/hub/home-games/in'"), 'canary missing in');
  const canaryEntries = canary.match(/^\s*'\/[^']*'/gm) || [];
  assert.ok(canaryEntries.length >= 24, `expected >= 24 canary URLs, got ${canaryEntries.length}`);

  const commanderKit = read('src/components/commander/ClubCommanderSeoFooterKit.jsx');
  assert.ok(commanderKit.includes("'/club-commander/home-game-partners'"), 'ClubCommanderSeoFooterKit missing partners link');

  const llms = read('public/llms.txt');
  assert.ok(llms.includes('https://smarter.poker/club-commander/home-game-partners'), 'llms.txt missing partners');
  assert.ok(llms.includes('https://smarter.poker/hub/home-games/host-guide'), 'llms.txt missing host-guide');
});
