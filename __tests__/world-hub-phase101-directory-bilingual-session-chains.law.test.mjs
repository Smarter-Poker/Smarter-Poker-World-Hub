/**
 * World Hub Phase 101 Regression Law
 * 13 Remaining Directory Index & Bilingual ES/PT Hub Session Chains,
 * Explicit SSR req Crawl-Budget Hygiene, and 60-Check Live Audit Gate
 * (0 New Next.js Routes).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DIRECTORY_INDEX_PROBES,
  HREFLANG_RECIPROCITY_PROBES,
} from '../scripts/seo/audit-top-money-pages.mjs';

const ROOT = process.cwd();

test('Phase 101 Law 1: all 13 directory index and bilingual ES/PT hubs render NextStepSessionChain', () => {
  const pages = [
    'pages/tools/index.js',
    'pages/poker-rooms/guides/index.js',
    'pages/poker-rooms/by-game/index.js',
    'pages/poker-rooms/corridors/index.js',
    'pages/learn/formulas/index.js',
    'pages/learn/hud-stats/index.js',
    'pages/learn/leaks/index.js',
    'pages/learn/tournament-stages/index.js',
    'pages/charity/index.js',
    'pages/es/herramientas-poker.js',
    'pages/pt/ferramentas-poker.js',
    'pages/es/juegos-poker-caseros.js',
    'pages/pt/jogos-poker-caseiros.js',
  ];
  for (const rel of pages) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<NextStepSessionChain\b/, `${rel} must render <NextStepSessionChain />`);
  }
});

test('Phase 101 Law 2: all 8 SSR directory index pages pass req to setPublicSeoHtmlCache', () => {
  const checks = [
    ['pages/tools/index.js', /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{\s*req\s*\}\s*\)/],
    ['pages/poker-rooms/by-game/index.js', /setPublicSeoHtmlCache\s*\(\s*context\.res\s*,\s*\{\s*req:\s*context\.req\s*\}\s*\)/],
    ['pages/poker-rooms/corridors/index.js', /setPublicSeoHtmlCache\s*\(\s*context\.res\s*,\s*\{\s*req:\s*context\.req\s*\}\s*\)/],
    ['pages/learn/formulas/index.js', /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{\s*req\s*\}\s*\)/],
    ['pages/learn/hud-stats/index.js', /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{\s*req\s*\}\s*\)/],
    ['pages/learn/leaks/index.js', /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{\s*req\s*\}\s*\)/],
    ['pages/learn/tournament-stages/index.js', /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{\s*req\s*\}\s*\)/],
    ['pages/charity/index.js', /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{\s*req\s*\}\s*\)/],
  ];
  for (const [rel, pattern] of checks) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, pattern, `${rel} must pass req to setPublicSeoHtmlCache`);
  }
});

test('Phase 101 Law 3: 60-check live audit gate covers 6 directory index probes, bilingual session chaining, and /charity single-canonical deduplication', () => {
  assert.equal(DIRECTORY_INDEX_PROBES.length, 6);
  assert.equal(HREFLANG_RECIPROCITY_PROBES.length, 4);
  const auditSrc = fs.readFileSync(path.join(ROOT, 'scripts/seo/audit-top-money-pages.mjs'), 'utf8');
  assert.match(auditSrc, /DIRECTORY_INDEX_PROBES/);
  assert.match(auditSrc, /hasEn && hasEs && hasPt && hasChain/);

  const charitySrc = fs.readFileSync(path.join(ROOT, 'pages/charity/index.js'), 'utf8');
  assert.match(
    charitySrc,
    /<link\s+key="canonical"\s+rel="canonical"\s+href=\{CANONICAL_URL\}\s*\/>/,
    'pages/charity/index.js must set key="canonical" so Next.js Head deduplicates _app.js defaultCanonical'
  );
});
