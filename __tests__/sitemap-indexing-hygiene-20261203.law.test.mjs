/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PERMANENT CI LAW: SITEMAP INDEXING HYGIENE & GSC RESILIENCE (2026-12-03)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Prevents regressions that trigger Google Search Console sitemap-indexing alerts:
 *
 *   Law 1 — Zero-Noindex Sitemap Contract:
 *     No static route emitted in /sitemap.xml or src/lib/seo/sitemapBuilders.mjs
 *     (CORE_PAGES, TOOL_PAGES, AUTHORITY_PAGES, COMPARE_PAGES, LEARN_PAGES) may
 *     unconditionally mark itself `noindex` or render <TrainingGameEntry> without
 *     `indexable={true}`.
 *
 *   Law 2 — Final Table Sim Indexability & Summary Schema Contract:
 *     /hub/training/final-table-sim (listed in /sitemap.xml and /sitemap-core.xml)
 *     MUST pass `indexable={true}` and `canonical="/hub/training/final-table-sim"`
 *     to TrainingGameEntry AND render `<HubPageSummary page="training-final-table-sim" />`.
 *     TrainingGameEntry MUST keep `noindex` by default for non-sitemap internal
 *     game entry routes while honoring `indexable` and `canonical`.
 *
 *   Law 3 — Article SSR Transient-Error Resilience & Edge Caching:
 *     pages/hub/article.js MUST return HTTP 503 + Retry-After + Cache-Control: no-store
 *     on transient Supabase/config errors (never HTTP 200 + noindex Soft 404),
 *     MUST keep HTTP 404 for genuinely missing articles, and MUST emit explicit
 *     browser + CDN Cache-Control (max-age + s-maxage) on healthy articles.
 *
 *   Law 4 — Dynamic Sitemap Empty-On-Failure 503 Guard:
 *     pages/sitemap-news.xml.js, pages/sitemap-series.xml.js, and
 *     pages/sitemap-venues.xml.js MUST refuse to emit or cache an empty 200 OK
 *     <urlset> on upstream failure (returning HTTP 503 + Retry-After + no-store).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

function resolveStaticPageFile(routePath) {
  const clean = String(routePath || '').split('?')[0].replace(/\/+$/, '') || '/';
  const candidates =
    clean === '/'
      ? ['pages/index.js', 'pages/index.jsx', 'pages/index.tsx']
      : [
          `pages${clean}.js`,
          `pages${clean}.jsx`,
          `pages${clean}.tsx`,
          `pages${clean}/index.js`,
          `pages${clean}/index.jsx`,
          `pages${clean}/index.tsx`,
        ];
  for (const rel of candidates) {
    if (fs.existsSync(path.join(REPO, rel))) return rel;
  }
  return null;
}

function extractLiteralSitemapPaths(source) {
  const paths = new Set();
  const re = /path:\s*['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    const p = m[1].trim();
    if (p.startsWith('/') && !p.includes('${') && !p.includes('[')) {
      paths.add(p);
    }
  }
  return [...paths];
}

test('Law 1: zero static sitemap-listed pages emit unconditional noindex or unindexed TrainingGameEntry', () => {
  const sitemapXmlSrc = read('pages/sitemap.xml.js');
  const buildersSrc = read('src/lib/seo/sitemapBuilders.mjs');

  const allStaticPaths = new Set([
    ...extractLiteralSitemapPaths(sitemapXmlSrc),
    ...extractLiteralSitemapPaths(buildersSrc),
  ]);
  assert.ok(allStaticPaths.size >= 80, `Expected >= 80 literal sitemap paths, got ${allStaticPaths.size}`);

  const violations = [];
  for (const routePath of allStaticPaths) {
    const file = resolveStaticPageFile(routePath);
    if (!file) continue;
    const src = read(file);

    // Check 1: Unconditional <meta name="robots" content="...noindex...">
    if (/<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(src)) {
      // Allow only when clearly gated behind a not-found / error branch
      const isGated = /\bif\s*\(\s*!|\bnotFound\b|\berror\b/i.test(src);
      if (!isGated) {
        violations.push(`${routePath} (${file}): unconditional meta robots noindex`);
      }
    }

    // Check 2: Unconditional <SEOHead ... noindex={true} /> or bare `noindex` prop
    const seoHeadBlocks = src.match(/<SEOHead\b[\s\S]*?\/>/g) || [];
    if (seoHeadBlocks.length === 1) {
      const tag = seoHeadBlocks[0];
      if (/\bnoindex(?:\s*=\s*\{\s*true\s*\})?(?=[\s/>])/.test(tag)) {
        violations.push(`${routePath} (${file}): single SEOHead has unconditional noindex`);
      }
    }

    // Check 3: Renders <TrainingGameEntry ... /> without indexable={true}
    if (/<TrainingGameEntry\b/.test(src)) {
      const entryBlocks = src.match(/<TrainingGameEntry\b[\s\S]*?\/>/g) || [];
      for (const block of entryBlocks) {
        if (!/\bindexable\s*=\s*\{\s*true\s*\}/.test(block)) {
          violations.push(`${routePath} (${file}): renders <TrainingGameEntry> without indexable={true}`);
        }
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Sitemap-listed page(s) emit noindex:\n  ${violations.join('\n  ')}`,
  );
});

test('Law 2: /hub/training/final-table-sim is indexable with self-canonical and HubPageSummary, while TrainingGameEntry defaults noindex', () => {
  const entrySrc = read('src/components/training/TrainingGameEntry.jsx');
  assert.match(entrySrc, /\bindexable\s*=\s*false\b/, 'TrainingGameEntry must default indexable = false for non-sitemap entry routes');
  assert.match(entrySrc, /\bcanonical\b/, 'TrainingGameEntry must accept canonical prop');
  assert.match(
    entrySrc,
    /<SEOHead[^>]*canonical=\{canonical\}[^>]*noindex=\{!indexable\}/,
    'TrainingGameEntry must pass canonical and noindex={!indexable} to SEOHead',
  );

  const ftsSrc = read('pages/hub/training/final-table-sim.js');
  assert.match(ftsSrc, /canonical="\/hub\/training\/final-table-sim"/, 'final-table-sim must pass self-referencing canonical');
  assert.match(ftsSrc, /indexable=\{true\}/, 'final-table-sim must opt into indexing via indexable={true}');
  assert.match(
    ftsSrc,
    /<HubPageSummary\s+page="training-final-table-sim"\s*\/>/,
    'final-table-sim must render HubPageSummary for structured copy and schema',
  );
});

test('Law 3: pages/hub/article.js returns 503 + Retry-After + no-store on transient SSR errors and caches healthy articles', () => {
  const src = read('pages/hub/article.js');
  const gsspIdx = src.indexOf('export async function getServerSideProps');
  assert.ok(gsspIdx >= 0, 'pages/hub/article.js must export getServerSideProps');
  const gssp = src.slice(gsspIdx, gsspIdx + 2800);

  const count503 = (gssp.match(/res\.statusCode\s*=\s*503/g) || []).length;
  assert.ok(count503 >= 3, `Expected >= 3 HTTP 503 transient-error branches in article getServerSideProps, found ${count503}`);
  assert.match(gssp, /res\.setHeader\('Retry-After',\s*'300'\)/, '503 branches must emit Retry-After header');
  assert.match(gssp, /res\.setHeader\('Cache-Control',\s*'no-store'\)/, '503 branches must emit Cache-Control: no-store');
  assert.match(gssp, /res\.statusCode\s*=\s*404/, 'Missing articles must still return HTTP 404');
  assert.match(
    gssp,
    /res\.setHeader\('Cache-Control',\s*'public,\s*max-age=60,\s*s-maxage=600,\s*stale-while-revalidate=3600'\)/,
    'Healthy articles must emit explicit browser + CDN Cache-Control',
  );
  assert.match(src, /initialError\s*=\s*null/, 'ArticlePage must accept initialError from SSR so 503 renders error state');
});

test('Law 4: dynamic database sitemaps refuse to emit or cache an empty 200 OK urlset on upstream failure', () => {
  const files = [
    'pages/sitemap-news.xml.js',
    'pages/sitemap-series.xml.js',
    'pages/sitemap-venues.xml.js',
  ];
  for (const rel of files) {
    const src = read(rel);
    assert.match(src, /res\.statusCode\s*=\s*503/, `${rel} must return HTTP 503 when upstream yields 0 URLs`);
    assert.match(src, /res\.setHeader\('Retry-After',\s*'600'\)/, `${rel} must set Retry-After on 503`);
    assert.match(src, /res\.setHeader\('Cache-Control',\s*'no-store'\)/, `${rel} must set Cache-Control: no-store on 503`);
  }
});

test('Law 5: Phase 4 GSC Sitemap Live Canary validates /hub/training/final-table-sim and news article SSR cleanly', async () => {
  const { runPhase4GscSitemapCanary } = await import('../scripts/seo/verify-live-seo-surface.mjs');
  const mockFetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/hub/training/final-table-sim')) {
      return {
        status: 200,
        headers: new Map([['cache-control', 'public, max-age=60']]),
        text: async () =>
          '<html><head><meta name="robots" content="index, follow" /><link rel="canonical" href="https://smarter.poker/hub/training/final-table-sim" /><script type="application/ld+json">{"@type":"WebPage"}</script></head></html>',
      };
    }
    if (u.endsWith('/sitemap-news.xml')) {
      return {
        status: 200,
        headers: new Map([['cache-control', 'public, max-age=300']]),
        text: async () =>
          '<urlset><url><loc>https://smarter.poker/hub/article?id=11111111-1111-4111-8111-111111111111</loc></url></urlset>',
      };
    }
    if (u.includes('/hub/article?id=')) {
      return {
        status: 200,
        headers: new Map([['cache-control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=3600']]),
        text: async () =>
          '<html><head><meta name="robots" content="index, follow" /><link rel="canonical" href="https://smarter.poker/hub/article?id=11111111-1111-4111-8111-111111111111" /><script type="application/ld+json">{"@type":"NewsArticle"}</script></head></html>',
      };
    }
    return { status: 404, headers: new Map(), text: async () => '' };
  };
  const res = await runPhase4GscSitemapCanary({ origin: 'https://smarter.poker', fetchImpl: mockFetch });
  assert.equal(res.ok, true, `Expected Phase 4 canary ok=true: ${JSON.stringify(res.results)}`);
  assert.equal(res.passed, 2);
  assert.equal(res.total, 2);
});
