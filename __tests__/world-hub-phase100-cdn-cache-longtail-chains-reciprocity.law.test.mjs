/**
 * World Hub Phase 100 Regression Law
 * Vercel Edge CDN Cache Headers (CDN-Cache-Control & Vercel-CDN-Cache-Control),
 * 9 Programmatic Long-Tail Session-Chain Templates, Cross-Page SERP Uniqueness,
 * Bilingual Hreflang Reciprocity, and 54-Check Live Crawl Infrastructure Gate
 * (0 New Next.js Routes).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setPublicSeoHtmlCache } from '../src/lib/seo/edgeCacheHeaders.mjs';
import {
  LONGTAIL_CLUSTER_PROBES,
  HREFLANG_RECIPROCITY_PROBES,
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

test('Phase 100 Law 1: setPublicSeoHtmlCache emits CDN-Cache-Control and Vercel-CDN-Cache-Control alongside Cache-Control', () => {
  const res = mockRes();
  setPublicSeoHtmlCache(res, { sMaxAge: 900, staleWhileRevalidate: 86400, req: { url: '/daily-tournaments' } });
  assert.equal(
    res.headers.get('cdn-cache-control'),
    'public, s-maxage=900, stale-while-revalidate=86400'
  );
  assert.equal(
    res.headers.get('vercel-cdn-cache-control'),
    'public, s-maxage=900, stale-while-revalidate=86400'
  );
  assert.equal(
    res.headers.get('cache-control'),
    'public, max-age=0, s-maxage=900, stale-while-revalidate=86400'
  );
});

test('Phase 100 Law 2: all 9 programmatic long-tail templates render NextStepSessionChain', () => {
  const templates = [
    'pages/poker-rooms/guides/[city].js',
    'pages/hub/trivia/quiz/[topic].js',
    'pages/learn/hud-stats/[stat].js',
    'pages/learn/formulas/[slug].js',
    'pages/learn/leaks/[slug].js',
    'pages/learn/tournament-stages/[stage].js',
    'pages/research/[slug].js',
    'pages/compare/decision-matrix.js',
    'pages/features/index.js',
  ];
  for (const rel of templates) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<NextStepSessionChain\b/, `${rel} must render <NextStepSessionChain />`);
  }
});

test('Phase 100 Law 3: all 8 SSR long-tail templates pass req to setPublicSeoHtmlCache', () => {
  const ssrPages = [
    'pages/hub/trivia/quiz/[topic].js',
    'pages/learn/hud-stats/[stat].js',
    'pages/learn/formulas/[slug].js',
    'pages/learn/leaks/[slug].js',
    'pages/learn/tournament-stages/[stage].js',
    'pages/research/[slug].js',
    'pages/compare/decision-matrix.js',
    'pages/features/index.js',
  ];
  for (const rel of ssrPages) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(
      src,
      /setPublicSeoHtmlCache\s*\(\s*res\s*,\s*\{[^}]*\breq\b[^}]*\}\s*\)/,
      `${rel} must pass req to setPublicSeoHtmlCache`
    );
  }
});

test('Phase 100 Law 4: 54-check live audit gate enforces SERP uniqueness, long-tail clusters, hreflang reciprocity, and robots/sitemap/llms', () => {
  assert.equal(LONGTAIL_CLUSTER_PROBES.length, 4);
  assert.equal(HREFLANG_RECIPROCITY_PROBES.length, 4);
  const auditSrc = fs.readFileSync(path.join(ROOT, 'scripts/seo/audit-top-money-pages.mjs'), 'utf8');
  assert.match(auditSrc, /seenTitles/);
  assert.match(auditSrc, /seenDescs/);
  assert.match(auditSrc, /\/robots\.txt/);
  assert.match(auditSrc, /\/sitemap\.xml/);
  assert.match(auditSrc, /\/llms\.txt/);
});
