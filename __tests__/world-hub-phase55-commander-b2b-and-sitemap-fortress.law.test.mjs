import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildPokerVenueSitemapUrls } from '../src/lib/poker-near-me/sitemapRoutes.js';
import { COMMANDER_HUB_CARDS } from '../src/content/commander/hubMeta.mjs';
import { COMMANDER_PAGES, findCommanderPage } from '../src/content/commander/seoCatalog.mjs';
import { COMMANDER_STATE_MARKETS, findCommanderStateMarket } from '../src/content/commander/stateMarkets.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 55 Sitemap Fortress: merged venues (canonical_venue_id != id) never enter sitemap-venues.xml', () => {
  const urls = buildPokerVenueSitemapUrls([
    { id: '1001', name: 'Canonical Room', state: 'NV', city: 'Las Vegas', venue_type: 'casino', is_active: true },
    { id: '1002', name: 'Merged Alias Room', state: 'NV', city: 'Las Vegas', venue_type: 'casino', is_active: true, canonical_venue_id: '1001' },
    { id: '1003', name: 'Self Canonical Room', state: 'TX', city: 'Austin', venue_type: 'cardroom', is_active: true, canonical_venue_id: '1003' },
  ]);
  const paths = urls.map((u) => u.path);
  assert.ok(paths.includes('/hub/venues/1001'), 'canonical venue must be included');
  assert.ok(paths.includes('/hub/venues/1003'), 'self-canonical venue must be included');
  assert.ok(!paths.includes('/hub/venues/1002'), 'merged venue with canonical_venue_id !== id must never enter sitemap-venues.xml');
});

test('Phase 55 Sitemap Fortress: static sitemapBuilders.mjs paths never collide with unconditional next.config.js redirects', () => {
  const sitemapSrc = read('src/lib/seo/sitemapBuilders.mjs');
  const nextCfgSrc = read('next.config.js');
  const redirectsStart = nextCfgSrc.indexOf('async redirects()');
  const rewritesStart = nextCfgSrc.indexOf('async rewrites()', redirectsStart);
  assert.ok(redirectsStart > 0 && rewritesStart > redirectsStart, 'next.config.js must contain redirects() before rewrites()');

  const redirectsBlock = nextCfgSrc.slice(redirectsStart, rewritesStart);
  const sitemapPaths = new Set(
    [...sitemapSrc.matchAll(/\{\s*path:\s*'(\/[^']+)'/g)].map((m) => m[1]),
  );
  assert.ok(sitemapPaths.size >= 50, 'must inspect static sitemapBuilders paths');

  // Collect unconditional static redirect sources (lines without `has:` or dynamic `:param`)
  const collisions = [];
  for (const match of redirectsBlock.matchAll(/\{\s*source:\s*'(\/[^':*()]+)'\s*,\s*destination:\s*'([^']+)'\s*,\s*permanent:\s*(true|false)\s*,?\s*\}/g)) {
    const srcPath = match[1];
    if (sitemapPaths.has(srcPath)) {
      collisions.push(`${srcPath} -> ${match[2]}`);
    }
  }
  assert.deepEqual(collisions, [], `Sitemap paths must never collide with next.config.js redirects: ${collisions.join(', ')}`);
});

test('Phase 55 Club Commander B2B Fortress: 13 sub-pages, 10 state markets, Room Audit, Embed Builder, ES/PT hreflang, dynamic OG & tournament cross-links', () => {
  assert.ok(COMMANDER_PAGES.length >= 14, `Club Commander must have >= 14 sub-pages, got ${COMMANDER_PAGES.length}`);
  assert.equal(COMMANDER_HUB_CARDS.length, COMMANDER_PAGES.length, 'hubMeta cards and seoCatalog pages must match 1:1');
  for (const p of COMMANDER_PAGES) {
    assert.ok(p.title.length <= 44, `${p.slug} title must be <= 44c, got ${p.title.length}`);
    assert.ok(!/[\u2014\u2013]/.test(JSON.stringify(p)), `${p.slug} must have zero em/en dashes`);
  }

  for (const migSlug of ['migrate-from-bravo-poker-live', 'migrate-from-pokeratlas-tablecaptain']) {
    const page = findCommanderPage(migSlug);
    assert.ok(page && Array.isArray(page.howToSteps) && page.howToSteps.length >= 4, `${migSlug} must include >= 4 HowTo steps`);
  }

  assert.ok(COMMANDER_STATE_MARKETS.length >= 10, 'must ship at least 10 top U.S. state B2B markets');
  for (const st of COMMANDER_STATE_MARKETS) {
    assert.ok(st.title.length <= 44, `state ${st.slug} title must be <= 44c, got ${st.title.length}`);
    assert.ok(findCommanderStateMarket(st.slug), `findCommanderStateMarket(${st.slug}) must resolve`);
    assert.ok(!/[\u2014\u2013]/.test(JSON.stringify(st)), `state ${st.slug} must have zero em/en dashes`);
  }

  const ogSrc = read('pages/api/og/club-commander.js');
  assert.match(ogSrc, /new ImageResponse/);

  const hubSrc = read('pages/club-commander/index.js');
  assert.match(hubSrc, /hrefLang="es"/);
  assert.match(hubSrc, /hrefLang="pt"/);
  assert.match(hubSrc, /\/api\/og\/club-commander/);
  assert.match(hubSrc, /SpeakableSpecification/);
  assert.match(hubSrc, /\/club-commander\/room-audit/);

  const slugSrc = read('pages/club-commander/[slug].js');
  assert.match(slugSrc, /'@type': 'HowTo'/);
  assert.match(slugSrc, /<CommanderEmbedBuilder \/>/);
  assert.match(slugSrc, /\/api\/og\/club-commander/);

  const auditSrc = read('pages/club-commander/room-audit.js');
  assert.match(auditSrc, /<CommanderRoomAudit \/>/);
  assert.match(auditSrc, /res\.setHeader\('Vary',\s*'Accept'\)/);

  const esSrc = read('pages/es/club-commander.js');
  const ptSrc = read('pages/pt/club-commander.js');
  assert.match(esSrc, /hrefLang="pt"/);
  assert.match(ptSrc, /hrefLang="es"/);

  const nextCfg = read('next.config.js');
  for (const rw of ['/club-commander/:slug.md', '/club-commander/states/:state.md']) {
    assert.ok(nextCfg.includes(`'${rw}'`), `next.config.js must rewrite ${rw}`);
  }
  assert.ok(
    nextCfg.includes("'/:lang(es|pt)/club-commander.md'") ||
      nextCfg.includes("'/:lang(es|pt)/:slug(club-commander|juegos-poker-caseros|jogos-poker-caseiros).md'"),
    'next.config.js must rewrite /:lang(es|pt)/club-commander.md'
  );

  const stateDaily = read('pages/daily-tournaments/[state].js');
  const cityDaily = read('pages/daily-tournaments/[state]/[city].js');
  for (const href of ['/daily-tournaments/tonight', '/daily-tournaments/plo', '/daily-tournaments/guaranteed', '/daily-tournaments/seniors', '/club-commander']) {
    assert.ok(stateDaily.includes(`href="${href}"`), `daily-tournaments/[state].js must cross-link ${href}`);
    assert.ok(cityDaily.includes(`href="${href}"`), `daily-tournaments/[state]/[city].js must cross-link ${href}`);
  }
});
