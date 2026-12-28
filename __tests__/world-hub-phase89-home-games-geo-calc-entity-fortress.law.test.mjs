import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COMMANDER_PAGES } from '../src/content/commander/seoCatalog.mjs';
import { COMMANDER_HUB_CARDS } from '../src/content/commander/hubMeta.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 89 Law 1: vs-pppoker, college-and-fraternity-poker-nights, and bachelor-party-and-private-event-poker exist in seoCatalog & hubMeta with 1:1 parity', () => {
  assert.equal(COMMANDER_HUB_CARDS.length, COMMANDER_PAGES.length, 'hubMeta and seoCatalog must match 1:1');
  const slugs = new Set(COMMANDER_PAGES.map((p) => p.slug));
  for (const slug of ['vs-pppoker', 'college-and-fraternity-poker-nights', 'bachelor-party-and-private-event-poker']) {
    assert.ok(slugs.has(slug), `seoCatalog.mjs missing ${slug}`);
  }
});

test('Phase 89 Law 2: Bidirectional City GEO Cross-Pollination & Top-State Quick-Jump Bar + DataFeed JSON-LD', () => {
  const cityHg = read('pages/hub/home-games/in/[state]/[city].js');
  assert.ok(cityHg.includes('data-testid="city-home-games-geo-crosslinks"'), 'City Home Games missing GEO crosslinks');
  assert.ok(cityHg.includes('/club-commander/cities/'), 'City Home Games missing Club Commander city link');

  const cityCmdr = read('pages/club-commander/cities/[city].js');
  assert.ok(cityCmdr.includes('data-testid="commander-city-home-games-crosslink"'), 'Club Commander city missing Home Games crosslink');

  const inIdx = read('pages/hub/home-games/in/index.js');
  assert.ok(inIdx.includes('data-testid="in-states-quick-jump"'), 'in/index.js missing Top-State quick-jump bar');
  assert.ok(inIdx.includes("'@type': 'DataFeed'"), 'in/index.js missing DataFeed JSON-LD');
});

test('Phase 89 Law 3: Interactive League Points Calculator, Recurring Weekly .ICS, Host Starter Packet & Social Share', () => {
  const bar = read('pages/club-commander/bar-poker-league-software.js');
  assert.ok(bar.includes('data-testid="bar-league-points-calculator"'), 'Missing interactive bar league points calculator');

  const tpl = read('pages/club-commander/home-game-templates.js');
  assert.ok(tpl.includes('data-testid="print-host-starter-packet"'), 'Missing Print Complete Host Starter Packet');
  assert.ok(tpl.includes('data-testid="templates-weekly-ics-download"') && tpl.includes('RRULE:FREQ=WEEKLY'), 'Missing recurring weekly .ics export');
  assert.ok(tpl.includes('data-testid="share-templates-reddit"') && tpl.includes('https://wa.me/'), 'Missing Reddit/WhatsApp social share links');
});

test('Phase 89 Law 4: Entity Graph @id linking (#organization & #software) spans all 5 standalone Club Commander Home Games pages + ES/PT bidirectional links', () => {
  const standalonePages = [
    'pages/club-commander/bar-poker-league-software.js',
    'pages/club-commander/charity-poker-tournament-software.js',
    'pages/club-commander/home-game-partners.js',
    'pages/club-commander/home-game-qr-poster.js',
    'pages/club-commander/home-game-templates.js',
  ];
  for (const rel of standalonePages) {
    const src = read(rel);
    assert.ok(src.includes('https://smarter.poker/#organization'), `${rel} missing #organization @id`);
    assert.ok(src.includes('https://smarter.poker/club-commander#software'), `${rel} missing #software @id`);
  }
  assert.ok(read('pages/es/club-commander.js').includes('/es/juegos-poker-caseros'), 'ES Club Commander missing ES Home Games link');
  assert.ok(read('pages/pt/club-commander.js').includes('/pt/jogos-poker-caseiros'), 'PT Club Commander missing PT Home Games link');
});

test('Phase 89 Law 5: RSS feed has >= 20 items and run-full-live-audit.mjs verifies live RSS, /api/ai/home-games & mcp-registry.json', () => {
  const rss = read('pages/api/feeds/home-games.xml.js');
  const itemCount = (rss.match(/guid:\s*'sp-/g) || []).length;
  assert.ok(itemCount >= 20, `Expected >= 20 RSS items, got ${itemCount}`);

  const audit = read('scripts/seo/run-full-live-audit.mjs');
  assert.ok(audit.includes('/api/feeds/home-games.xml') && audit.includes('rssItems < 20'), 'run-full-live-audit.mjs missing RSS payload check');
  assert.ok(audit.includes('/.well-known/mcp-registry.json'), 'run-full-live-audit.mjs missing mcp-registry check');
});
