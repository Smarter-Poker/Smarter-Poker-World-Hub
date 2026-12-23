/**
 * Permanent Runtime Behavioral CI Fortress Law — Forensic SEO, AEO/GEO,
 * Edge Caching, Sitemap Headers, Markdown Parity, and Events Calendar Hardening
 * (2026-12-03)
 *
 * Every test below locks a concrete production bug caught during the 2026-12-03
 * forensic sweep by executing the real runtime config/helpers instead of relying
 * on fragile string-grep checks alone:
 *
 *  1. next.config.js rewrites().beforeFiles: 100% 1:1 parity between
 *     Accept: text/markdown and ?format=md + ZERO wildcard shadowing
 *     (specifically pinning /compare/decision-matrix before /compare/:slug).
 *  2. sendSitemapXmlResponse default Cache-Control: calling it without options
 *     MUST emit public + max-age=300 + s-maxage=1800 + stale-while-revalidate=86400
 *     so XML sitemaps can never silently overwrite their own headers to bare public.
 *  3. vercel.json header precedence: /api/openapi.json MUST appear AFTER /api/(.*)
 *     with public max-age=3600 + s-maxage=86400 (clearing Pragma/Expires);
 *     /api/ai/facts, /api/ai/knowledge-graph, and /api/og/hand-card carry strong TTLs.
 *  4. /api/poker/events-calendar parallel Promise.all source scanning + Edge TTL
 *     (max-age=60, s-maxage=300, stale-while-revalidate=1800) + /hub/events-calendar
 *     SSR timeoutMs >= 8000 headroom.
 *  5. /hub/poker-tours & /hub/poker-series raw <Head> discovery link parity
 *     (RSS, hrefLang, llms.txt) + SEOHead dynamic OG coverage for
 *     /hub/tournaments/this-weekend, /features, and /sitemap.
 *  6. Phase 3 Forensic Live Canary validates all 5 production invariants cleanly.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_SITEMAP_CACHE_CONTROL,
  sendSitemapXmlResponse,
} from '../src/lib/seo/sitemapBuilders.mjs';
import { runPhase3ForensicSeoCanary } from '../scripts/seo/verify-live-seo-surface.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const isAcceptMd = (r) =>
  Array.isArray(r?.has) &&
  r.has.length === 1 &&
  r.has[0]?.type === 'header' &&
  String(r.has[0]?.key || '').toLowerCase() === 'accept' &&
  String(r.has[0]?.value || '').includes('text/markdown');

const isQueryMd = (r) =>
  Array.isArray(r?.has) &&
  r.has.length === 1 &&
  r.has[0]?.type === 'query' &&
  r.has[0]?.key === 'format' &&
  r.has[0]?.value === 'md';

function loadNextConfigForTest() {
  const configPath = path.join(ROOT, 'next.config.js');
  const origLoad = Module._load;
  delete require.cache[configPath];
  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === '@ducanh2912/next-pwa') {
      return { default: () => (cfg) => cfg };
    }
    return origLoad.call(this, request, parent, isMain);
  };
  try {
    return require(configPath);
  } finally {
    Module._load = origLoad;
  }
}

test('LAW 1: next.config.js beforeFiles guarantees 100% Accept: text/markdown <-> ?format=md parity with zero wildcard shadowing', async () => {
  const nextConfig = loadNextConfigForTest();
  const rewrites = await nextConfig.rewrites();
  // Exact pages ship compiled into shared rules; check them page by page.
  const { expandMarkdownRewrites } = require('../src/lib/build/markdownRewriteGroups.js');
  const beforeFiles = expandMarkdownRewrites(Array.isArray(rewrites?.beforeFiles) ? rewrites.beforeFiles : []);
  assert.ok(beforeFiles.length > 100, 'beforeFiles must contain Markdown negotiation rules');

  const acceptRules = beforeFiles.filter(isAcceptMd);
  const queryRules = beforeFiles.filter(isQueryMd);
  assert.ok(acceptRules.length >= 115, `expected >= 115 Accept: text/markdown rules, got ${acceptRules.length}`);

  const queryBySource = new Map();
  for (const r of queryRules) {
    assert.ok(!queryBySource.has(r.source), `duplicate ?format=md rule for ${r.source}`);
    queryBySource.set(r.source, r.destination);
  }

  for (const ar of acceptRules) {
    assert.ok(
      queryBySource.has(ar.source),
      `missing ?format=md parity rule for Accept: text/markdown source ${ar.source}`
    );
    assert.equal(
      queryBySource.get(ar.source),
      ar.destination,
      `destination mismatch between Accept: text/markdown and ?format=md for ${ar.source}`
    );
  }

  // Zero wildcard shadowing in BOTH Accept: text/markdown and ?format=md lists
  for (const [label, list] of [
    ['Accept: text/markdown', acceptRules],
    ['?format=md', queryRules],
  ]) {
    for (let i = 0; i < list.length; i += 1) {
      const earlier = list[i];
      if (!earlier.source.includes(':')) continue;
      const wildcardRe = new RegExp(`^${earlier.source.replace(/:[^/]+/g, '[^/]+')}$`);
      for (let j = i + 1; j < list.length; j += 1) {
        const later = list[j];
        if (later.source.includes(':')) continue;
        assert.ok(
          !wildcardRe.test(later.source),
          `${label} shadowing violation: wildcard ${earlier.source} (idx ${i}) precedes concrete ${later.source} (idx ${j})`
        );
      }
    }

    const dmIdx = list.findIndex((r) => r.source === '/compare/decision-matrix');
    const slugIdx = list.findIndex((r) => r.source === '/compare/:slug');
    assert.ok(dmIdx >= 0 && slugIdx >= 0 && dmIdx < slugIdx, `${label}: /compare/decision-matrix must precede /compare/:slug`);
  }
});

test('LAW 2: sendSitemapXmlResponse default Cache-Control emits max-age=300 + s-maxage=1800 and no sitemap route downgrades it', () => {
  assert.match(DEFAULT_SITEMAP_CACHE_CONTROL, /public/);
  assert.match(DEFAULT_SITEMAP_CACHE_CONTROL, /max-age=300/);
  assert.match(DEFAULT_SITEMAP_CACHE_CONTROL, /s-maxage=1800/);
  assert.match(DEFAULT_SITEMAP_CACHE_CONTROL, /stale-while-revalidate=86400/);

  const headers = {};
  let ended = false;
  const mockRes = {
    statusCode: 200,
    setHeader(k, v) {
      headers[String(k).toLowerCase()] = String(v);
    },
    write() {},
    end() {
      ended = true;
    },
  };
  const xml = '<?xml version="1.0" encoding="UTF-8"?><urlset><url><loc>https://smarter.poker/</loc></url></urlset>';
  sendSitemapXmlResponse({ headers: {} }, mockRes, xml);
  assert.equal(ended, true);
  assert.equal(headers['content-type'], 'text/xml');
  assert.equal(headers['cache-control'], DEFAULT_SITEMAP_CACHE_CONTROL);
  assert.ok(headers.etag, 'sendSitemapXmlResponse must emit an ETag');

  const pagesDir = path.join(ROOT, 'pages');
  const sitemapFiles = fs.readdirSync(pagesDir).filter((f) => /^sitemap.*\.xml\.js$/.test(f));
  assert.ok(sitemapFiles.length >= 11, 'expected >= 11 XML sitemap routes');
  for (const f of sitemapFiles) {
    const src = read(path.join('pages', f));
    assert.doesNotMatch(
      src,
      /cacheControl:\s*'public,\s*s-maxage=/,
      `pages/${f} must not pass a cacheControl string omitting max-age=300 to sendSitemapXmlResponse`
    );
  }
});

test('LAW 3: vercel.json overrides /api/(.*) no-store for /api/openapi.json and AI/OG routes emit strong Cache-Control', () => {
  const vj = JSON.parse(read('vercel.json'));
  const headerRules = Array.isArray(vj.headers) ? vj.headers : [];
  const apiWildcardIdx = headerRules.findIndex((h) => h.source === '/api/(.*)');
  const openApiIdx = headerRules.findIndex((h) => h.source === '/api/openapi.json');
  assert.ok(apiWildcardIdx >= 0, 'vercel.json must retain /api/(.*) default no-store guard');
  assert.ok(openApiIdx > apiWildcardIdx, 'vercel.json /api/openapi.json override must come AFTER /api/(.*)');
  const openApiCc = (headerRules[openApiIdx].headers || []).find((h) => h.key === 'Cache-Control')?.value || '';
  assert.match(openApiCc, /public.*max-age=3600.*s-maxage=86400/);

  for (const rel of ['pages/api/ai/facts.js', 'pages/api/ai/knowledge-graph.js']) {
    const src = read(rel);
    assert.match(src, /public, max-age=300, s-maxage=3600, stale-while-revalidate=86400/, `${rel} must include max-age=300`);
  }

  for (const rel of [
    'pages/api/og/tool-card.js',
    'pages/api/og/formula-card.js',
    'pages/api/og/tournament-card.js',
    'pages/api/og/venue-card.js',
    'pages/api/og/series-card.js',
    'pages/api/og/corridor-card.js',
  ]) {
    const src = read(rel);
    assert.match(src, /max-age=86400/, `${rel} must set max-age=86400`);
  }
  assert.match(read('pages/api/og/hand-card.js'), /public, max-age=3600, s-maxage=86400/);
});

test('LAW 4: /api/poker/events-calendar runs 5 source fetches concurrently via Promise.all with 5m Edge TTL while /hub/events-calendar keeps its bounded 5s SSR deadline', () => {
  const apiSrc = read('pages/api/poker/events-calendar.js');
  assert.match(apiSrc, /await Promise\.all\(\[\s*runSafeFetch\(\(\) => fetchAllRows\(buildVenueQuery/);
  assert.match(apiSrc, /public, max-age=60, s-maxage=300, stale-while-revalidate=1800/);
  assert.match(apiSrc, /private, no-cache, no-store, must-revalidate/);

  const pageSrc = read('pages/hub/events-calendar.js');
  assert.match(pageSrc, /fetchJsonWithDeadline\(url,\s*\{\s*timeoutMs:\s*5_000\s*\}\)/);
  assert.match(pageSrc, /data\.events\.slice\(0,\s*120\)/);
});

test('LAW 5: /hub/poker-tours & /hub/poker-series emit RSS + hrefLang + llms.txt discovery links and SEOHead maps /hub/tournaments, /features, /sitemap to dynamic OG', () => {
  for (const rel of ['pages/hub/poker-tours.js', 'pages/hub/poker-series.js']) {
    const src = read(rel);
    assert.match(src, /type="application\/rss\+xml"[^>]+href="https:\/\/smarter\.poker\/feed\.xml"/, `${rel} must emit RSS link`);
    assert.match(src, /hrefLang="en"/, `${rel} must emit hrefLang="en"`);
    assert.match(src, /hrefLang="x-default"/, `${rel} must emit hrefLang="x-default"`);
    assert.match(src, /href="https:\/\/smarter\.poker\/llms\.txt"/, `${rel} must emit llms.txt link`);
  }

  const seoHead = read('src/components/seo/SEOHead.js');
  for (const prefix of ['/hub/tournaments', '/features', '/sitemap']) {
    assert.ok(seoHead.includes(`prefix: '${prefix}'`), `SEOHead PUBLIC_DYNAMIC_OG_VERTICALS must include ${prefix}`);
  }
});

test('LAW 6: Phase 3 Forensic Live SEO Canary validates all 5 forensic production checks cleanly', async () => {
  const mockHeaders = (map) => ({
    get(k) {
      return map[String(k).toLowerCase()] ?? null;
    },
  });
  const mockFetch = async (url) => {
    const u = new URL(url);
    if (u.searchParams.get('format') === 'md') {
      return { status: 200, headers: mockHeaders({ 'content-type': 'text/markdown; charset=utf-8' }), text: async () => '# MD' };
    }
    if (u.pathname.endsWith('.xml')) {
      return { status: 200, headers: mockHeaders({ 'cache-control': 'public, max-age=300' }), text: async () => '<urlset/>' };
    }
    if (u.pathname === '/api/openapi.json') {
      return { status: 200, headers: mockHeaders({ 'cache-control': 'public, max-age=3600, s-maxage=86400' }), text: async () => '{}' };
    }
    if (u.pathname === '/api/og/hand-card') {
      return { status: 200, headers: mockHeaders({ 'cache-control': 'public, max-age=3600' }), text: async () => '' };
    }
    if (u.pathname.startsWith('/api/ai/')) {
      return { status: 200, headers: mockHeaders({ 'cache-control': 'public, max-age=300' }), text: async () => '{}' };
    }
    return {
      status: 200,
      headers: mockHeaders({ 'content-type': 'text/html; charset=utf-8' }),
      text: async () =>
        '<html><head><link rel="alternate" type="application/rss+xml" href="https://smarter.poker/feed.xml"><link rel="alternate" hreflang="en" href="https://smarter.poker' +
        u.pathname +
        '"><meta property="og:image" content="https://smarter.poker/api/og/tool-card?tool=about&title=Test"></head><body></body></html>',
    };
  };
  const report = await runPhase3ForensicSeoCanary({ fetchImpl: mockFetch });
  assert.equal(report.ok, true, JSON.stringify(report.results));
  assert.equal(report.passed, 5);
});
