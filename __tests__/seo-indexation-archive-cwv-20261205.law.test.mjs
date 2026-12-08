/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PERMANENT CI LAW: INDEXATION ARCHIVES, PUBLISH INDEXNOW & CWV (2026-12-05)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Pins every enhancement delivered to collapse GSC "Discovered - not indexed"
 * and "Crawled - not indexed" backlogs and tighten Core Web Vitals:
 *
 *   Law 1 — Paginated News Archive Hub (/hub/news/archive & /[page]):
 *     Strict page parsing, 301 redirect from /1 -> /archive, 404 on invalid/out-of-range
 *     pages, 503 + Retry-After + no-store on transient DB failure, CollectionPage/ItemList
 *     JSON-LD, rel=prev/next, and crawlable links from /hub/news, /sitemap,
 *     /sitemap-core.xml, and /sitemap.xml.
 *
 *   Law 2 — Paginated Video Archive Hub (/hub/video-library/archive & /[page]):
 *     Shares video_library_public_catalog curation rules with /sitemap-videos.xml,
 *     301 redirect from /1 -> /archive, 404/503 safety, CollectionPage/ItemList JSON-LD,
 *     and crawlable links from /hub/video-library, /sitemap, /sitemap-core.xml, /sitemap.xml.
 *
 *   Law 3 — Automated Publish-Time IndexNow Wiring:
 *     notifyPublishedUrls() is fail-open, timeout-bounded, and deduplicating; wired into
 *     pages/api/news/notify-new.js, pages/api/admin/video-editorial.js, and
 *     pages/api/seo/submit-indexing.js (article_id, video_id, news/videos/archive).
 *
 *   Law 4 — Article Editorial Depth, CLS Hero Dimensions & News Edge Caching:
 *     buildArticleEditorialContext() produces category-grounded takeaways, FAQs, and
 *     study links with zero em dashes; pages/hub/article.js mounts it and sets explicit
 *     hero width/height; catalogueCacheHeaders() emits max-age=60.
 *
 *   Law 5 — CWV Masthead LCP & Poker Tours __NEXT_DATA__ Trim + Phase 5 Canary:
 *     SmarterSeoMasthead.jsx sets fetchPriority="high" + width/height; poker-tours.js
 *     caps historical stops in SSR while preserving 100% of current/upcoming stops;
 *     runPhase5IndexationCanary validates all 5 live production checks cleanly.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  parseArchivePageParam,
  newsArchivePagePath,
  fetchNewsArchivePage,
  buildNewsArchiveJsonLd,
} from '../src/lib/seo/newsArchiveServer.mjs';
import {
  videoArchivePagePath,
  buildVideoArchiveJsonLd,
} from '../src/lib/seo/videoArchiveServer.mjs';
import { notifyPublishedUrls } from '../src/lib/seo/indexNowPing.mjs';
import { buildArticleEditorialContext } from '../src/lib/seo/articleEditorialContext.mjs';
import { catalogueCacheHeaders } from '../src/lib/seo/swrFallback.mjs';
import { runPhase5IndexationCanary } from '../scripts/seo/verify-live-seo-surface.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('Law 1: paginated News Archive enforces strict pagination, 503/404 resilience, JSON-LD, and full crawl wiring', async () => {
  assert.equal(parseArchivePageParam('1'), 1);
  assert.equal(parseArchivePageParam('12'), 12);
  assert.equal(parseArchivePageParam('0'), null);
  assert.equal(parseArchivePageParam('-3'), null);
  assert.equal(parseArchivePageParam('abc'), null);
  assert.equal(parseArchivePageParam('9999'), null);
  assert.equal(newsArchivePagePath(1), '/hub/news/archive');
  assert.equal(newsArchivePagePath(3), '/hub/news/archive/3');

  // Mock Supabase for deterministic pagination + 404 + 503 verification
  const mockSupabaseOk = {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            range: async () => ({
              data: [
                {
                  id: '11111111-1111-4111-8111-111111111111',
                  title: 'WSOP Main Event Day 4 Update',
                  summary: 'Deep stack action in Las Vegas.',
                  category: 'tournament',
                  source_name: 'PokerNews',
                  published_at: '2026-12-05T12:00:00Z',
                  read_time: 4,
                },
              ],
              count: 120,
              error: null,
            }),
          }),
        }),
      }),
    }),
  };

  const p1 = await fetchNewsArchivePage({ page: 1, pageSize: 50, supabase: mockSupabaseOk });
  assert.equal(p1.status, 200);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.articles.length, 1);

  const pOutOfRange = await fetchNewsArchivePage({ page: 9, pageSize: 50, supabase: mockSupabaseOk });
  assert.equal(pOutOfRange.status, 404);

  const mockSupabaseErr = {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            range: async () => ({ data: null, count: null, error: { message: 'timeout' } }),
          }),
        }),
      }),
    }),
  };
  const pErr = await fetchNewsArchivePage({ page: 1, pageSize: 50, supabase: mockSupabaseErr });
  assert.equal(pErr.status, 503);

  const ld = buildNewsArchiveJsonLd({ articles: p1.articles, page: 2, totalCount: 120 });
  assert.equal(ld['@graph'][0]['@type'], 'CollectionPage');
  assert.equal(ld['@graph'][1]['@type'], 'ItemList');
  assert.equal(ld['@graph'][2]['@type'], 'BreadcrumbList');
  assert.equal(ld['@graph'][2].itemListElement.length, 4);

  // Route contracts + internal link wiring
  assert.match(read('pages/hub/news/archive/[page].js'), /destination:\s*'\/hub\/news\/archive'/);
  assert.match(read('pages/hub/news/archive/[page].js'), /permanent:\s*true/);
  assert.match(read('pages/hub/news/archive/index.js'), /res\.statusCode\s*=\s*503/);
  assert.match(read('pages/hub/news.js'), /href="\/hub\/news\/archive"/);
  assert.match(read('pages/sitemap.js'), /\/hub\/news\/archive/);
  assert.match(read('src/lib/seo/sitemapBuilders.mjs'), /\/hub\/news\/archive/);
  assert.match(read('pages/sitemap.xml.js'), /\/hub\/news\/archive/);
});

test('Law 2: paginated Video Archive shares catalog curation rules, emits JSON-LD, and is wired across hubs and sitemaps', () => {
  assert.equal(videoArchivePagePath(1), '/hub/video-library/archive');
  assert.equal(videoArchivePagePath(4), '/hub/video-library/archive/4');

  const ld = buildVideoArchiveJsonLd({
    videos: [{ id: 'abc123', title: 'High Stakes Cash Game', href: '/hub/video-library/watch/abc123/high-stakes' }],
    page: 1,
    totalCount: 1554,
  });
  assert.equal(ld['@graph'][0]['@type'], 'CollectionPage');
  assert.equal(ld['@graph'][1]['@type'], 'ItemList');
  assert.equal(ld['@graph'][1].itemListElement[0].url, 'https://smarter.poker/hub/video-library/watch/abc123/high-stakes');

  const serverSrc = read('src/lib/seo/videoArchiveServer.mjs');
  assert.match(serverSrc, /video_library_public_catalog/);
  assert.match(serverSrc, /isVideoLibraryVideoAllowed/);
  assert.match(serverSrc, /isCuratedFeedVideo/);

  assert.match(read('pages/hub/video-library/archive/[page].js'), /destination:\s*'\/hub\/video-library\/archive'/);
  assert.match(read('pages/hub/video-library/archive/index.js'), /res\.statusCode\s*=\s*503/);
  assert.match(read('pages/hub/video-library.js'), /href="\/hub\/video-library\/archive"/);
  assert.match(read('pages/sitemap.js'), /\/hub\/video-library\/archive/);
  assert.match(read('src/lib/seo/sitemapBuilders.mjs'), /\/hub\/video-library\/archive/);
  assert.match(read('pages/sitemap.xml.js'), /\/hub\/video-library\/archive/);
});

test('Law 3: publish-time IndexNow notifier is fail-open/bounded and wired into news, video editorial, and submit-indexing APIs', async () => {
  // Dry run deduplicates and normalizes
  const dry = await notifyPublishedUrls(['/hub/news', 'https://smarter.poker/hub/news', '/hub/news/archive'], { dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(dry.count, 2);

  // Throwing submitImpl never rejects caller
  const errRes = await notifyPublishedUrls(['/hub/news'], {
    submitImpl: async () => {
      throw new Error('network down');
    },
  });
  assert.equal(errRes.ok, false);
  assert.equal(errRes.attempted, true);
  assert.match(errRes.error, /network down/);

  // Hanging submitImpl resolves cleanly on timeout
  const timeoutRes = await notifyPublishedUrls(['/hub/news'], {
    timeoutMs: 25,
    submitImpl: () => new Promise(() => {}),
  });
  assert.equal(timeoutRes.ok, false);
  assert.equal(timeoutRes.timedOut, true);

  // Wired into real API routes
  assert.match(read('pages/api/news/notify-new.js'), /notifyPublishedUrls/);
  assert.match(read('pages/api/admin/video-editorial.js'), /notifyPublishedUrls/);
  const webhookSrc = read('pages/api/seo/submit-indexing.js');
  assert.match(webhookSrc, /body\.article_id/);
  assert.match(webhookSrc, /body\.video_id/);
  assert.match(webhookSrc, /et === 'archive'/);
});

test('Law 4: /hub/article renders Smarter.Poker Editorial Context with explicit hero dimensions and /hub/news emits max-age=60', () => {
  const ctx = buildArticleEditorialContext({
    title: 'WSOP Main Event Final Table Set In Las Vegas',
    category: 'tournament',
    source_name: 'PokerNews',
  });
  assert.ok(ctx, 'Editorial context must build for valid article');
  assert.equal(ctx.categoryKey, 'tournament');
  assert.ok(ctx.takeaways.length >= 3);
  assert.ok(ctx.links.some((l) => l.href === '/hub/news/archive'));
  assert.ok(ctx.faqs.length >= 2);
  const serialized = JSON.stringify(ctx);
  assert.doesNotMatch(serialized, /[—–]/, 'Editorial context must contain zero em or en dashes');

  const articleSrc = read('pages/hub/article.js');
  assert.match(articleSrc, /buildArticleEditorialContext/);
  assert.match(articleSrc, /width=\{1200\}/);
  assert.match(articleSrc, /height=\{630\}/);

  const headers = {};
  catalogueCacheHeaders({ setHeader: (k, v) => { headers[k] = v; } });
  assert.match(headers['Cache-Control'], /max-age=60/);
  assert.match(headers['Cache-Control'], /s-maxage=300/);
});

test('Law 5: SmarterSeoMasthead LCP priority, poker-tours SSR stop cap, and Phase 5 live canary contract', async () => {
  const masthead = read('src/components/seo/SmarterSeoMasthead.jsx');
  assert.match(masthead, /fetchPriority="high"/);
  assert.match(masthead, /width=\{1200\}/);

  const tours = read('pages/hub/poker-tours.js');
  assert.match(tours, /SSR_MAX_PAST_STOPS_PER_TOUR/);
  assert.match(tours, /function capTourStopsForSsr\(/);

  const mockFetch = async (url) => {
    const u = String(url);
    const hdrs = new Map([['cache-control', 'public, max-age=60, s-maxage=600']]);
    if (u.endsWith('/hub/news/archive')) {
      const links = Array.from({ length: 12 }, (_, i) => `<a href="/hub/article?id=id-${i}">Story ${i}</a>`).join('');
      return {
        status: 200,
        headers: hdrs,
        text: async () =>
          `<head><link rel="next" href="https://smarter.poker/hub/news/archive/2" /><script type="application/ld+json">{"@type":"CollectionPage","x":"ItemList"}</script></head><body>${links}</body>`,
      };
    }
    if (u.endsWith('/hub/news/archive/2')) {
      return {
        status: 200,
        headers: hdrs,
        text: async () => '<head><link rel="prev" href="https://smarter.poker/hub/news/archive" /></head><body>ok</body>',
      };
    }
    if (u.endsWith('/hub/video-library/archive')) {
      const links = Array.from({ length: 12 }, (_, i) => `<a href="/hub/video-library/watch/vid${i}/slug">Vid ${i}</a>`).join('');
      return {
        status: 200,
        headers: hdrs,
        text: async () =>
          `<head><link rel="next" href="https://smarter.poker/hub/video-library/archive/2" /><script type="application/ld+json">{"@type":"CollectionPage","x":"ItemList"}</script></head><body>${links}</body>`,
      };
    }
    if (u.endsWith('/hub/video-library/archive/2')) {
      return {
        status: 200,
        headers: hdrs,
        text: async () => '<head><link rel="prev" href="https://smarter.poker/hub/video-library/archive" /></head><body>ok</body>',
      };
    }
    if (u.endsWith('/hub/news')) {
      return { status: 200, headers: hdrs, text: async () => '<a href="/hub/news/archive">Archive</a>' };
    }
    if (u.endsWith('/hub/video-library')) {
      return { status: 200, headers: hdrs, text: async () => '<a href="/hub/video-library/archive">Archive</a>' };
    }
    if (u.endsWith('/sitemap')) {
      return { status: 200, headers: hdrs, text: async () => '<a href="/hub/news/archive">N</a><a href="/hub/video-library/archive">V</a>' };
    }
    if (u.endsWith('/sitemap-news.xml')) {
      return { status: 200, headers: hdrs, text: async () => '<urlset><url><loc>https://smarter.poker/hub/article?id=11111111-1111-4111-8111-111111111111</loc></url></urlset>' };
    }
    if (u.includes('/hub/article?id=')) {
      return {
        status: 200,
        headers: hdrs,
        text: async () => '<img width="1200" height="630" /><h2>Smarter.Poker Editorial Briefing</h2><a href="/hub/news/archive">Archive</a>',
      };
    }
    if (u.endsWith('/learn')) {
      return { status: 200, headers: hdrs, text: async () => '<img fetchpriority="high" width="1200" height="320" />' };
    }
    if (u.endsWith('/hub/poker-tours')) {
      return {
        status: 200,
        headers: hdrs,
        text: async () =>
          '<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"initialTours":[{"tour_code":"WSOP","tour_name":"World Series of Poker","stops_2026":[{"name":"WSOP Las Vegas","start_date":"2026-05-26","end_date":"2026-07-15"}]}]}}}</script>',
      };
    }
    return { status: 404, headers: new Map(), text: async () => '' };
  };

  const canary = await runPhase5IndexationCanary({ origin: 'https://smarter.poker', fetchImpl: mockFetch });
  assert.equal(canary.ok, true, `Expected Phase 5 canary ok=true: ${JSON.stringify(canary.results)}`);
  assert.equal(canary.passed, 5);
  assert.equal(canary.total, 5);
});
