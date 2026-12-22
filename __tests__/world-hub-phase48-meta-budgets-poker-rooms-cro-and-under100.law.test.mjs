import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 48 Law 1: All 16 tightened public vertical pages have source SEOHead description <= 160 chars', () => {
  const files = [
    'pages/compare/decision-matrix.js',
    'pages/learn/board-textures/index.js',
    'pages/learn/formulas/index.js',
    'pages/learn/hands/index.js',
    'pages/learn/hud-stats/index.js',
    'pages/learn/mental-game.js',
    'pages/learn/online-vs-live-poker.js',
    'pages/learn/player-types/index.js',
    'pages/learn/poker-as-a-business.js',
    'pages/learn/poker-hand-rankings.js',
    'pages/learn/poker-myths-debunked.js',
    'pages/learn/tournament-stages/index.js',
    'pages/poker-rooms/by-game/index.js',
    'pages/poker-rooms/security-and-disputes-guide.js',
    'pages/tools/mixed-game-placards.js',
    'pages/tools/promo-ev-calculator.js',
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const m = src.match(/<SEOHead[\s\S]*?description="([^"]+)"/);
    assert.ok(m, `${rel} must have static SEOHead description`);
    assert.ok(
      m[1].length >= 115 && m[1].length <= 160,
      `${rel} description length ${m[1].length} out of [115..160]: "${m[1]}"`,
    );
  }
});

test('Phase 48 Law 2: 100% of remaining 12 pages/poker-rooms/* routes mount SmarterScheduleAlertBar', () => {
  for (const rel of [
    'pages/poker-rooms/by-game/index.js',
    'pages/poker-rooms/by-game/[game].js',
    'pages/poker-rooms/corridors/index.js',
    'pages/poker-rooms/corridors/[slug].js',
    'pages/poker-rooms/international/index.js',
    'pages/poker-rooms/international/[slug].js',
    'pages/poker-rooms/guides/index.js',
    'pages/poker-rooms/states/index.js',
    'pages/poker-rooms/comps-and-tipping-guide.js',
    'pages/poker-rooms/first-time-guide.js',
    'pages/poker-rooms/seasonal-calendar.js',
    'pages/poker-rooms/security-and-disputes-guide.js',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<SmarterScheduleAlertBar\b/, `${rel} must mount SmarterScheduleAlertBar`);
  }
});

test('Phase 48 Law 3: /daily-tournaments/under-100 ships SSR, ?format=md rewrite before :state, sitemap, llms.txt, llms-full.txt, and index link', () => {
  const pageSrc = fs.readFileSync(path.join(ROOT, 'pages/daily-tournaments/under-100.js'), 'utf8');
  assert.match(pageSrc, /text\/markdown; charset=utf-8/);
  assert.match(pageSrc, /<SmarterScheduleAlertBar\b/);
  assert.match(pageSrc, /<SmarterScheduleEmbedBox\b/);
  assert.match(pageSrc, /data-testid="under-100-tournaments-list"/);

  const cfg = fs.readFileSync(path.join(ROOT, 'next.config.js'), 'utf8');
  const underIdx = cfg.indexOf("source: '/daily-tournaments/:filter(under-100|");
  const stateIdx = cfg.indexOf("source: '/daily-tournaments/:state.md'");
  assert.ok(underIdx > 0 && stateIdx > 0 && underIdx < stateIdx, 'under-100.md filter rewrite must precede :state.md');

  const sm = fs.readFileSync(path.join(ROOT, 'src/lib/seo/sitemapBuilders.mjs'), 'utf8');
  assert.match(sm, /path:\s*'\/daily-tournaments\/under-100'/);

  const llms = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
  const llmsFull = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
  assert.ok(llms.includes('https://smarter.poker/daily-tournaments/under-100.md'));
  assert.ok(llmsFull.includes('https://smarter.poker/daily-tournaments/under-100.md'));

  const indexSrc = fs.readFileSync(path.join(ROOT, 'pages/daily-tournaments/index.js'), 'utf8');
  assert.ok(indexSrc.includes('/daily-tournaments/under-100'));
});
