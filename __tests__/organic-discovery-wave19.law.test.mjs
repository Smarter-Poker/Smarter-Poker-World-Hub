/**
 * WAVE 19 PERMANENT ORGANIC DISCOVERY, MULTILINGUAL, PROGRAMMATIC & TECHNICAL SEO LAWS
 * ------------------------------------------------------------------------------------
 * Locks down every Wave 19 contract:
 *   Law 1: All 10 Commercial & Finder Markdown Mirrors + pvp-lobby / drills Markdown Mirrors
 *   Law 2: Public GTO Drill Landers, /compare/finder & Zero-Login CompareMiniTryout
 *   Law 3: Spanish/Portuguese Tool Hubs (hreflang) + 24 PLO/Push-Fold Micro-Landers + Share Permalinks
 *   Law 4: Thin SSR Depth Upgrade (5 Flagship Pages + FAQPage) & Token-Guarded PA/HHU Replay Launchers
 *   Law 5: Automated Daily IndexNow Cron, Vercel/Next Edge Cache Headers, AI Corpora & Visibility Audit
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const absPath = (rel) => path.join(ROOT, rel);
const readText = (rel) => fs.readFileSync(absPath(rel), 'utf8');

const BANNED_HEX_RE = /#(?:7c3aed|a855f7|8b5cf6|c084fc|d946ef|ec4899|fbbf24|f59e0b|eab308|d97706)\b/i;

test('Law 1: Commercial Compare Hubs, Finder, pvp-lobby & Drills Emit 200 Markdown Mirrors', () => {
  const compareMd = readText('pages/api/compare-markdown.js');
  for (const slug of [
    'best-free-gto-wizard-alternatives',
    'best-free-plo-trainers-and-calculators',
    'best-free-pko-bounty-calculators',
    'best-free-poker-preflop-charts-and-range-trainers',
    'best-free-online-poker-clubs-with-friends',
    'best-free-poker-odds-calculators',
    'best-free-poker-icm-calculators',
    'best-live-poker-room-finders',
    'best-free-poker-courses',
    'finder',
  ]) {
    assert.match(compareMd, new RegExp(`['"]?${slug.replace(/-/g, '\\-')}['"]?\\s*:`), `compare-markdown.js must handle ${slug}`);
  }
  assert.match(compareMd, /renderWithLiveVenueStats/, 'compare-markdown.js must read live venue stats');

  const hubMd = readText('pages/api/hub-tool-markdown.js');
  assert.ok(hubMd.includes('/hub/training/pvp-lobby'), 'hub-tool-markdown.js must handle /hub/training/pvp-lobby');
  assert.ok(hubMd.includes('/hub/training/gto-vs-exploitative'), 'hub-tool-markdown.js must handle /hub/training/gto-vs-exploitative');
  assert.ok(hubMd.includes('/hub/training/drills/'), 'hub-tool-markdown.js must handle /hub/training/drills/<gameId>');
  assert.ok(hubMd.includes('/es/herramientas-poker'), 'hub-tool-markdown.js must handle /es/herramientas-poker');
  assert.ok(hubMd.includes('/pt/ferramentas-poker'), 'hub-tool-markdown.js must handle /pt/ferramentas-poker');

  const nextCfg = readText('next.config.js');
  assert.ok(nextCfg.includes('/es/herramientas-poker.md'), 'next.config.js must rewrite /es/herramientas-poker.md');
  assert.ok(nextCfg.includes('/pt/ferramentas-poker.md'), 'next.config.js must rewrite /pt/ferramentas-poker.md');
});

test('Law 2: Public GTO Drill Landers, /compare/finder & CompareMiniTryout Are Wired Cleanly', () => {
  const newFiles = [
    'pages/hub/training/drills/[gameId].js',
    'pages/compare/finder.js',
    'src/components/seo/CompareMiniTryout.jsx',
  ];
  for (const rel of newFiles) {
    assert.ok(fs.existsSync(absPath(rel)), `Missing Wave 19 file: ${rel}`);
    const src = readText(rel);
    assert.doesNotMatch(src, /\u2014/, `${rel} must contain ZERO em dashes`);
    assert.doesNotMatch(src, /\u2013/, `${rel} must contain ZERO en dashes`);
    assert.doesNotMatch(src, BANNED_HEX_RE, `${rel} must contain ZERO banned hex colors`);
  }

  const drillSrc = readText('pages/hub/training/drills/[gameId].js');
  assert.match(drillSrc, /LearningResource/, 'drills/[gameId].js must emit LearningResource JSON-LD');
  assert.match(drillSrc, /setPublicSeoHtmlCache/, 'drills/[gameId].js must set edge cache headers');
  assert.match(drillSrc, /data-drill-lander-game/, 'drills/[gameId].js must expose data-drill-lander-game');

  const finderSrc = readText('pages/compare/finder.js');
  assert.match(finderSrc, /data-compare-tool-finder="true"/, 'finder.js must expose data-compare-tool-finder');
  assert.doesNotMatch(finderSrc, /<Link[^>]+href="\/hub\/club-arena/, 'finder.js must never use Next Link for /hub/club-arena');

  for (const [rel, mode] of [
    ['pages/compare/best-free-gto-wizard-alternatives.js', 'gto'],
    ['pages/compare/best-free-plo-trainers-and-calculators.js', 'plo'],
    ['pages/compare/best-free-pko-bounty-calculators.js', 'pko'],
  ]) {
    const src = readText(rel);
    assert.match(src, new RegExp(`CompareMiniTryout[^>]+mode="${mode}"`), `${rel} must mount CompareMiniTryout mode="${mode}"`);
    assert.ok(src.includes('/compare/finder'), `${rel} must cross-link /compare/finder`);
  }
});

test('Law 3: ES/PT Tool Hubs, 24 PLO/Push-Fold Programmatic Landers & Shareable Calculator Permalinks', async () => {
  const { PLO_MATCHUP_SPOTS, PUSH_FOLD_SPOTS } = await import('../src/content/tools/ploAndPushFoldSpots.mjs');
  assert.equal(PLO_MATCHUP_SPOTS.length, 12, 'Must provide 12 canonical PLO4/PLO5 matchup spots');
  assert.equal(PUSH_FOLD_SPOTS.length, 12, 'Must provide 12 canonical Short-Stack Push/Fold spots');

  for (const rel of [
    'pages/es/herramientas-poker.js',
    'pages/pt/ferramentas-poker.js',
    'pages/tools/plo-matchups/[slug].js',
    'pages/tools/push-fold/[slug].js',
  ]) {
    assert.ok(fs.existsSync(absPath(rel)), `Missing Wave 19 route: ${rel}`);
    const src = readText(rel);
    assert.doesNotMatch(src, /\u2014/, `${rel} must contain ZERO em dashes`);
    assert.doesNotMatch(src, /\u2013/, `${rel} must contain ZERO en dashes`);
    assert.doesNotMatch(src, BANNED_HEX_RE, `${rel} must contain ZERO banned hex colors`);
  }

  for (const rel of ['pages/es/herramientas-poker.js', 'pages/pt/ferramentas-poker.js']) {
    const src = readText(rel);
    assert.match(src, /hrefLang="es"/i, `${rel} must declare hreflang="es"`);
    assert.match(src, /hrefLang="pt"/i, `${rel} must declare hreflang="pt"`);
    assert.match(src, /hrefLang="en"/i, `${rel} must declare hreflang="en"`);
  }

  assert.match(readText('pages/hub/training/icm-calculator.js'), /data-icm-share-permalink="true"/, 'icm-calculator.js must expose shareable permalink control');
  assert.match(readText('pages/hub/training/equity-calculator.js'), /data-equity-share-permalink="true"/, 'equity-calculator.js must expose shareable permalink control');
});

test('Law 4: Upgraded Flagship SSR Depth & Token-Guarded PA/HHU Sister-Spot Replay Launchers', () => {
  const checks = [
    ['pages/hub/personal-assistant/index.js', /data-pa-seo-guide="true"/],
    ['pages/hub/training/weakness-scanner.js', /data-weakness-seo-guide="true"/],
    ['pages/hub/training/hand-history-upload.js', /data-hhu-seo-guide="true"/],
    ['pages/hub/training/hand-history-upload.js', /data-hhu-replay-sister-spots="true"/],
    ['pages/hub/training/coach-mode.js', /data-coach-seo-guide="true"/],
    ['pages/hub/training/custom-solve.js', /data-custom-solve-seo-guide="true"/],
    ['pages/hub/personal-assistant/leaks.js', /data-pa-replay-sister-spots="true"/],
  ];
  for (const [rel, rx] of checks) {
    assert.match(readText(rel), rx, `${rel} must satisfy ${rx}`);
  }
});

test('Law 5: Automated Daily IndexNow Cron, Edge Cache Headers, Sitemap Wiring & Visibility Audit', () => {
  const cronSrc = readText('pages/api/cron/seo-indexnow.js');
  assert.match(cronSrc, /validateCronAuth/, 'seo-indexnow.js must enforce CRON_SECRET auth');
  assert.match(cronSrc, /pingIndexNow/, 'seo-indexnow.js must call pingIndexNow');

  const openclawSrc = readText('scripts/openclaw-cron-dispatcher.py');
  assert.ok(
    openclawSrc.includes("'/api/cron/seo-indexnow'"),
    'scripts/openclaw-cron-dispatcher.py must schedule /api/cron/seo-indexnow',
  );

  const sitemapBuilders = readText('src/lib/seo/sitemapBuilders.mjs');
  for (const needle of ['/compare/finder', '/es/herramientas-poker', '/pt/ferramentas-poker', '/tools/plo-matchups/', '/tools/push-fold/', '/hub/training/drills/']) {
    assert.ok(sitemapBuilders.includes(needle), `sitemapBuilders.mjs must include ${needle}`);
  }

  const llmsTxt = readText('public/llms.txt');
  const llmsFull = readText('public/llms-full.txt');
  for (const url of ['/compare/finder', '/es/herramientas-poker', '/pt/ferramentas-poker', '/hub/training/drills/cash-002', '/tools/plo-matchups/aakk-ds-vs-jt98-ds', '/tools/push-fold/10bb-btn-push-fold']) {
    assert.ok(llmsTxt.includes(url), `public/llms.txt must link ${url}`);
    assert.ok(llmsFull.includes(url), `public/llms-full.txt must link ${url}`);
  }

  if (fs.existsSync(absPath('scripts/seo/visibility-audit.mjs'))) {
    const visSrc = readText('scripts/seo/visibility-audit.mjs');
    assert.ok(visSrc.includes('OAI-SearchBot'), 'visibility-audit.mjs must test OAI-SearchBot');
    assert.ok(visSrc.includes('PerplexityBot'), 'visibility-audit.mjs must test PerplexityBot');
    assert.ok(visSrc.includes('Claude-SearchBot'), 'visibility-audit.mjs must test Claude-SearchBot');
  }
});

test('XML, HTML, AI and indexing surface only nonredirecting drill briefings', async () => {
  const { STATIC_PAGES } = await import('../src/lib/seo/sitemapBuilders.mjs');
  const { TRAINING_LIBRARY } = await import('../src/data/TRAINING_LIBRARY.js');
  const { isFixedFlopGame } = await import('../src/lib/training/pioV31GameIds.mjs');
  const { reviewedGameId } = await import('../src/lib/training/trainingReviewCoverage.mjs');
  const expected = TRAINING_LIBRARY.filter(g => reviewedGameId(g.id) && isFixedFlopGame(g.id))
    .map(g => '/hub/training/drills/' + g.id).sort();
  assert.ok(expected.length > 0);
  assert.deepEqual(STATIC_PAGES.map(p => p.path).filter(p => p.startsWith('/hub/training/drills/')).sort(), expected);
  for (const file of ['pages/sitemap.js', 'pages/sitemap.xml.js']) {
    assert.match(readText(file), /reviewedGameId\(game.id\) && isFixedFlopGame\(game.id\)/);
  }
  for (const file of ['public/llms.txt', 'public/llms-full.txt', 'pages/api/ai/rag-chunks.js', 'pages/api/ai/corpus.js',
    'scripts/seo/ping-indexnow.mjs', 'scripts/seo/visibility-audit.mjs', 'pages/api/cron/seo-indexnow.js']) {
    const links = readText(file).match(/\/hub\/training\/drills\/[a-z0-9-]+/g) || [];
    assert.ok(links.length, file);
    for (const url of links) assert.ok(expected.includes(url), file + ' advertises ' + url);
  }
});

test('public directory connects Arena, Commander, practice and equity pages', () => {
  const source = readText('pages/sitemap.js');
  for (const href of ['/hub/club-arena', '/hub/club-arena/help', '/hub/commander', '/features/club-commander',
    '/hub/commander/venues', '/daily-spot', '/daily-tournaments/california/los-angeles',
    '/daily-tournaments/oklahoma/durant', '/hub/trivia/endless', '/hub/trivia/mixed', '/hub/trivia/time-attack']) {
    assert.ok(source.includes("href: '" + href + "'"), href);
  }
  assert.match(source, /handMatchups: TOOL_HAND_MATCHUPS.map/);
  assert.match(source, /items=\{handMatchups\}/);
  assert.match(readText('pages/hub/magazine/table-tent.js'), /key="canonical" rel="canonical"/);
});
