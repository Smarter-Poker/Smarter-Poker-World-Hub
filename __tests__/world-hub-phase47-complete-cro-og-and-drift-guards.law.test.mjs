import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 47 Law 1: /api/og/daily-spot rate-limits, escapes XML, and pages/daily-spot.js wires verified share card link', () => {
  const ogSrc = fs.readFileSync(path.join(ROOT, 'pages/api/og/daily-spot.js'), 'utf8');
  assert.match(ogSrc, /from '\.\.\/\.\.\/\.\.\/src\/lib\/apiRateLimit\.js'/);
  assert.match(ogSrc, /applyRateLimit\(req,\s*res,\s*LIMITS\.read\)/);
  assert.match(ogSrc, /escXml\(/);
  assert.match(ogSrc, /image\/svg\+xml/);

  const spotSrc = fs.readFileSync(path.join(ROOT, 'pages/daily-spot.js'), 'utf8');
  assert.match(spotSrc, /\/api\/og\/daily-spot\?day=/);
  assert.match(spotSrc, /data-testid="daily-spot-verified-card-link"/);
});

test('Phase 47 Law 2: All 8 repaired Hub pages declare canonical and meta description', () => {
  for (const rel of [
    'pages/hub/poker-arena.js',
    'pages/hub/poker-near-me/claim-venue.js',
    'pages/hub/daily-rewards/index.js',
    'pages/hub/daily-rewards/collection.js',
    'pages/hub/live/guest.js',
    'pages/hub/training/reports.js',
    'pages/hub/training/arena/[gameId].js',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const hasCanonical = /rel="canonical"/.test(src) || /canonical=/.test(src);
    const hasDescription = /name="description"/.test(src) || /description=/.test(src);
    assert.ok(hasCanonical, `${rel} must include rel="canonical"`);
    assert.ok(hasDescription, `${rel} must include meta description`);
  }
  const tourneySrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training/tournament/[id].js'), 'utf8');
  assert.match(tourneySrc, /canonical=\{/);
});

test('Phase 47 Law 3: Top guarantees freshness block, printable preflop chart CTA, ?venue= embed preview, and unified sitemapBuilders', () => {
  const dailySrc = fs.readFileSync(path.join(ROOT, 'pages/daily-tournaments/index.js'), 'utf8');
  assert.match(dailySrc, /data-testid="daily-tournaments-top-guarantees"/);

  const preflopSrc = fs.readFileSync(path.join(ROOT, 'pages/tools/preflop-ranges.js'), 'utf8');
  assert.match(preflopSrc, /data-testid="preflop-printable-chart-btn"/);
  assert.match(preflopSrc, /window\.print/);

  const embedsSrc = fs.readFileSync(path.join(ROOT, 'pages/tools/embeds.js'), 'utf8');
  assert.match(embedsSrc, /router\?\.query\?\.venue/);
  assert.match(embedsSrc, /<SmarterScheduleAlertBar\b/);

  const smSrc = fs.readFileSync(path.join(ROOT, 'src/lib/seo/sitemapBuilders.mjs'), 'utf8');
  assert.match(smSrc, /path:\s*'\/daily-tournaments'/);
});

test('Phase 47 Law 4: All 10 remaining flagship tool, research, compare, and series-guide pages mount SmarterScheduleAlertBar', () => {
  for (const rel of [
    'pages/tools/gto-leak-finder/index.js',
    'pages/tools/odds/[matchup].js',
    'pages/tools/plo-matchups/[slug].js',
    'pages/tools/push-fold/[slug].js',
    'pages/research/2027-us-live-poker-room-and-tournament-index.js',
    'pages/research/[slug].js',
    'pages/research/annual-state-of-poker-2026.js',
    'pages/research/benchmarks.js',
    'pages/compare/finder.js',
    'pages/poker-series/guides/index.js',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<SmarterScheduleAlertBar\b/, `${rel} must mount SmarterScheduleAlertBar`);
  }
});

test('Phase 47 Law 5 (AI Discovery Drift-Guard): Flagship routes stay synced across llms.txt, llms-full.txt, and SEOHead.js .md map', () => {
  const llms = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
  const llmsFull = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
  const seoHead = fs.readFileSync(path.join(ROOT, 'src/components/seo/SEOHead.js'), 'utf8');

  const flagshipRoutes = [
    '/daily-spot',
    '/es/poker-academy',
    '/pt/poker-academy',
    '/es/poker-trivia',
    '/pt/poker-trivia',
    '/tools/preflop-ranges',
    '/tools/icm-calculator',
    '/verification-methodology',
    '/research',
  ];

  for (const route of flagshipRoutes) {
    assert.ok(llms.includes(`https://smarter.poker${route}`), `public/llms.txt missing ${route}`);
    assert.ok(llmsFull.includes(`https://smarter.poker${route}`), `public/llms-full.txt missing ${route}`);
    assert.ok(seoHead.includes(`'${route}'`), `SEOHead.js missing .md auto-resolution branch for ${route}`);
  }
});
