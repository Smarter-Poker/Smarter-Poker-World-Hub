import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COMMANDER_PAGES } from '../src/content/commander/seoCatalog.mjs';
import { COMMANDER_HUB_CARDS } from '../src/content/commander/hubMeta.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 87 Law 1: vs-pokerbros, vs-clubgg, and corporate-and-office-poker-nights exist in seoCatalog & hubMeta with 1:1 parity', () => {
  assert.equal(COMMANDER_HUB_CARDS.length, COMMANDER_PAGES.length, 'hubMeta cards and seoCatalog pages must match 1:1');
  const slugs = new Set(COMMANDER_PAGES.map((p) => p.slug));
  const cardSlugs = new Set(COMMANDER_HUB_CARDS.map((c) => c.slug));
  for (const slug of ['vs-pokerbros', 'vs-clubgg', 'corporate-and-office-poker-nights']) {
    assert.ok(slugs.has(slug), `seoCatalog.mjs missing ${slug}`);
    assert.ok(cardSlugs.has(slug), `hubMeta.mjs missing ${slug}`);
  }
});

test('Phase 87 Law 2: Live iframe embed backlink generators & Recruit Players share pack exist on home-game-partners', () => {
  const src = read('pages/club-commander/home-game-partners.js');
  assert.ok(src.includes('data-testid="home-game-iframe-embeds"'), 'Missing iframe embed section');
  assert.ok(src.includes('/tools/home-game-director?embed=1'), 'Missing blind clock iframe embed');
  assert.ok(src.includes('/tools/home-game-kit?embed=1'), 'Missing chip calculator iframe embed');
  assert.ok(src.includes('data-testid="home-game-recruit-share-pack"'), 'Missing recruit players share pack');
  assert.ok(!/[\u2014\u2013]/.test(src), 'home-game-partners.js must not contain em/en dashes');
});

test('Phase 87 Law 3: .ICS calendar invite export exists on home-game-qr-poster and interactive Host Readiness Checklist exists on host-guide', () => {
  const poster = read('pages/club-commander/home-game-qr-poster.js');
  assert.ok(poster.includes('data-testid="home-game-ics-download"'), 'Missing .ics download button');
  assert.ok(poster.includes('BEGIN:VCALENDAR') && poster.includes('text/calendar'), 'Missing VCALENDAR .ics generator');

  const guide = read('pages/hub/home-games/host-guide.js');
  assert.ok(guide.includes('data-testid="host-readiness-checklist"'), 'Missing interactive host readiness checklist');
  assert.ok(guide.includes('HOST_READINESS_STEPS'), 'Missing HOST_READINESS_STEPS');
});

test('Phase 87 Law 4: RSS autodiscovery spans 10 core Home Games pages with unique titles, and ES/PT pages wire localized presets', () => {
  const pages = [
    'pages/hub/home-games/host-guide.js',
    'pages/hub/home-games/in/index.js',
    'pages/club-commander/home-game-templates.js',
    'pages/club-commander/bar-poker-league-software.js',
    'pages/club-commander/charity-poker-tournament-software.js',
    'pages/club-commander/home-game-partners.js',
    'pages/club-commander/home-game-qr-poster.js',
    'pages/features/home-poker-games.js',
    'pages/es/juegos-poker-caseros.js',
    'pages/pt/jogos-poker-caseiros.js',
  ];
  const titles = new Set();
  for (const rel of pages) {
    const src = read(rel);
    assert.ok(src.includes('type="application/rss+xml"'), `${rel} missing application/rss+xml`);
    const m = src.match(/type="application\/rss\+xml"[\s\S]{0,180}?title="([^"]+)"/);
    assert.ok(m && m[1], `${rel} missing RSS title`);
    assert.ok(!titles.has(m[1]), `Duplicate RSS title "${m[1]}" in ${rel}`);
    titles.add(m[1]);
  }
  assert.ok(read('pages/es/juegos-poker-caseros.js').includes('data-testid="es-home-game-presets"'), 'ES page missing presets');
  assert.ok(read('pages/pt/jogos-poker-caseiros.js').includes('data-testid="pt-home-game-presets"'), 'PT page missing presets');
});

test('Phase 87 Law 5: Internal-Mesh Integrity — every href in HOME_GAME_MESH_LINKS resolves to a real page or seoCatalog slug', () => {
  const footerSrc = read('src/components/home-games/HomeGameSeoFooterKit.jsx');
  const meshBlock = footerSrc.slice(
    footerSrc.indexOf('export const HOME_GAME_MESH_LINKS = ['),
    footerSrc.indexOf('];', footerSrc.indexOf('export const HOME_GAME_MESH_LINKS = ['))
  );
  const hrefs = [...meshBlock.matchAll(/href:\s*'(\/[^']+)'/g)].map((m) => m[1]);
  assert.ok(hrefs.length >= 24, `Expected >= 24 Home Game mesh links, got ${hrefs.length}`);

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
  assert.deepEqual(broken, [], `Broken HOME_GAME_MESH_LINKS targets: ${broken.join(', ')}`);
});
