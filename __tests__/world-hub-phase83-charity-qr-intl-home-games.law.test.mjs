import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 83 Law 1: /club-commander/charity-poker-tournament-software serves Markdown, $199 SoftwareApplication + FAQPage JSON-LD, and HomeGameSeoFooterKit', () => {
  const src = read('pages/club-commander/charity-poker-tournament-software.js');
  assert.ok(src.includes('text/markdown'));
  assert.ok(src.includes("'@type': 'SoftwareApplication'"));
  assert.ok(src.includes("price: '199'"));
  assert.ok(src.includes("'@type': 'FAQPage'"));
  assert.ok(src.includes('Charity $199'));
  assert.ok(src.includes('HomeGameSeoFooterKit'));
});

test('Phase 83 Law 2: /club-commander/home-game-qr-poster serves Markdown, SoftwareApplication + FAQPage JSON-LD, print poster builder, and HomeGameSeoFooterKit', () => {
  const src = read('pages/club-commander/home-game-qr-poster.js');
  assert.ok(src.includes('text/markdown'));
  assert.ok(src.includes("'@type': 'SoftwareApplication'"));
  assert.ok(src.includes("'@type': 'FAQPage'"));
  assert.ok(src.includes('data-testid="home-game-qr-poster-builder"'));
  assert.ok(src.includes('HomeGameSeoFooterKit'));
});

test('Phase 83 Law 3: Spanish & Portuguese Home Games landers serve Markdown, hreflang tags, FAQPage JSON-LD, and HomeGameSeoFooterKit', () => {
  for (const rel of ['pages/es/juegos-poker-caseros.js', 'pages/pt/jogos-poker-caseiros.js']) {
    const src = read(rel);
    assert.ok(src.includes('text/markdown'), `${rel} missing Markdown`);
    assert.ok(src.includes('hrefLang="es"'), `${rel} missing es hreflang`);
    assert.ok(src.includes('hrefLang="pt"'), `${rel} missing pt hreflang`);
    assert.ok(src.includes("'@type': 'FAQPage'"), `${rel} missing FAQPage`);
    assert.ok(src.includes('HomeGameSeoFooterKit'), `${rel} missing HomeGameSeoFooterKit`);
  }
});

test('Phase 83 Law 4: run-full-live-audit.mjs guards all Home Games routes + ?format=md + /api/ai/home-games, and canary has >= 30 URLs', () => {
  const audit = read('scripts/seo/run-full-live-audit.mjs');
  for (const p of ['/club-commander/home-game-partners', '/club-commander/home-game-templates', '/club-commander/bar-poker-league-software', '/club-commander/charity-poker-tournament-software', '/club-commander/home-game-qr-poster', '/es/juegos-poker-caseros', '/pt/jogos-poker-caseiros', '/api/ai/home-games']) {
    assert.ok(audit.includes(`'${p}'`), `run-full-live-audit.mjs missing ${p}`);
  }
  const canary = read('scripts/seo/audit-live-schema-and-ttfb.mjs');
  const canaryEntries = canary.match(/^\s*'\/[^']*'/gm) || [];
  assert.ok(canaryEntries.length >= 30, `expected >= 30 canary URLs, got ${canaryEntries.length}`);
});

test('Phase 83 Law 5: Sitemaps, IndexNow, edge warmer, /api/ai/home-games, llms.txt & llms-full.txt wire all 4 Phase 83 routes', () => {
  const urls = ['/club-commander/charity-poker-tournament-software', '/club-commander/home-game-qr-poster', '/es/juegos-poker-caseros', '/pt/jogos-poker-caseiros'];
  for (const file of ['src/lib/seo/sitemapBuilders.mjs', 'scripts/seo/ping-indexnow.mjs', 'scripts/seo/warm-edge-cache.mjs', 'public/llms.txt', 'public/llms-full.txt']) {
    const src = read(file);
    for (const u of urls) {
      assert.ok(src.includes(u), `${file} missing ${u}`);
    }
  }
  const aiApi = read('pages/api/ai/home-games.js');
  assert.ok(aiApi.includes('charity_software_url'));
  assert.ok(aiApi.includes('qr_poster_url'));
  assert.ok(aiApi.includes('international_urls'));
});
