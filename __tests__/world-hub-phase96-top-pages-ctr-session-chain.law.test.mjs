/**
 * World Hub Phase 96 Regression Law
 * Top-25 Money Pages SERP CTR Hygiene, Multi-Mode Crawl-Budget Protection,
 * and Site-Wide Next-Step Session Chaining (0 New Next.js Routes).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setPublicSeoHtmlCache } from '../src/lib/seo/edgeCacheHeaders.mjs';
import {
  TOP_25_MONEY_PAGES,
  SESSION_CHAIN_REQUIRED_PATHS,
  NOINDEX_QUERY_PROBES,
} from '../scripts/seo/audit-top-money-pages.mjs';

const ROOT = process.cwd();

function mockRes() {
  const headers = new Map();
  return {
    headers,
    setHeader(k, v) {
      headers.set(String(k).toLowerCase(), String(v));
    },
    getHeader(k) {
      return headers.get(String(k).toLowerCase());
    },
  };
}

test('Phase 96 Law 1: setPublicSeoHtmlCache emits X-Robots-Tag: noindex, follow for embed, print, preview, and widget modes', () => {
  for (const mode of ['embed=1', 'embed=true', 'print=1', 'preview=1', 'widget=1']) {
    const res = mockRes();
    setPublicSeoHtmlCache(res, { req: { url: `/tools/poker-odds-calculator?${mode}` } });
    assert.equal(
      res.headers.get('x-robots-tag'),
      'noindex, follow',
      `Expected noindex, follow for ?${mode}`
    );
  }
  const cleanRes = mockRes();
  setPublicSeoHtmlCache(cleanRes, { req: { url: '/tools/poker-odds-calculator' } });
  assert.equal(cleanRes.headers.get('x-robots-tag'), undefined);
});

test('Phase 96 Law 2: core calculator SSR pages pass { req } to setPublicSeoHtmlCache', () => {
  const pages = [
    'pages/tools/poker-odds-calculator.js',
    'pages/tools/icm-calculator.js',
    'pages/tools/pot-odds-calculator.js',
    'pages/tools/bankroll-calculator.js',
  ];
  for (const rel of pages) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(
      src,
      /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{\s*req\s*\}\s*\)/,
      `${rel} must pass { req } into setPublicSeoHtmlCache(res, { req })`
    );
  }
});

test('Phase 96 Law 3: Top-25 SERP title and description lengths stay within non-truncating SERP bounds', () => {
  const potOddsSrc = fs.readFileSync(path.join(ROOT, 'pages/tools/pot-odds-calculator.js'), 'utf8');
  const titleMatch = potOddsSrc.match(/const pageTitle = '([^']+)'/);
  assert.ok(titleMatch, 'pot-odds-calculator must declare pageTitle');
  assert.ok(
    titleMatch[1].length + ' | Smarter.Poker'.length <= 60,
    `pot-odds-calculator full title must be <= 60 chars (got ${titleMatch[1].length + 16})`
  );

  const directorSrc = fs.readFileSync(path.join(ROOT, 'pages/tools/home-game-director.js'), 'utf8');
  const dirDesc = directorSrc.match(/const pageDesc =\s*'([^']+)'/);
  assert.ok(dirDesc && dirDesc[1].length <= 158, 'home-game-director pageDesc must be <= 158 chars');

  const pokerToolsSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/poker-tools.js'), 'utf8');
  const oddsDesc = pokerToolsSrc.match(
    /router\.pathname === '\/tools\/poker-odds-calculator' \? "([^"]+)"/
  );
  assert.ok(oddsDesc && oddsDesc[1].length <= 158, 'poker-odds-calculator description must be <= 158 chars');
});

test('Phase 96 Law 4: NextStepSessionChain is wired onto all 9 core Top-25 calculator and home-game money pages', () => {
  const wiredFiles = [
    'pages/tools/poker-odds-calculator.js',
    'pages/tools/icm-calculator.js',
    'pages/tools/pot-odds-calculator.js',
    'pages/tools/bankroll-calculator.js',
    'pages/tools/home-game-director.js',
    'pages/tools/home-game-kit.js',
    'pages/club-commander/[slug].js',
    'pages/hub/home-games.js',
    'pages/hub/home-games/host-guide.js',
  ];
  for (const rel of wiredFiles) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<NextStepSessionChain\b/, `${rel} must render <NextStepSessionChain />`);
  }
  assert.equal(TOP_25_MONEY_PAGES.length, 25);
  assert.equal(SESSION_CHAIN_REQUIRED_PATHS.size, 9);
  assert.equal(NOINDEX_QUERY_PROBES.length, 3);
});
