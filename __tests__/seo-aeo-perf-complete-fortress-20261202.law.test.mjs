/**
 * Permanent CI Fortress Law (2026-12-02)
 * Guards the complete 14-item SEO, AEO/GEO, Caching, IndexNow, Markdown Mirror,
 * __NEXT_DATA__ Trim, and Live Canary upgrade across Smarter.Poker World Hub.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runLiveSeoCanary, LIVE_SEO_CANARY_CHECKS } from '../scripts/seo/verify-live-seo-surface.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. SEOHead.js wires E-E-A-T reviewedBy/author JSON-LD, hreflang, RSS, llms.txt, and /tools/odds/ markdown link', () => {
  const src = read('src/components/seo/SEOHead.js');
  assert.match(src, /props\.ogImage \|\| productOgImage\(pathname\)/);
  assert.match(src, /export function resolveEditorialDeskEntity\(/);
  assert.match(src, /export function enrichEditorialAuthorityJsonLd\(/);
  // A desk is the author; reviewedBy names a real person or is absent (named-reviewers-are-real-people.law).
  assert.match(src, /next\.reviewedBy = reviewerPerson\(reviewed\.reviewer\);/);
  assert.match(src, /key="alternate-rss"/);
  assert.match(src, /type="application\/rss\+xml"/);
  assert.match(src, /key="alternate-llms"/);
  assert.match(src, /href="https:\/\/smarter\.poker\/llms\.txt"/);
  assert.match(src, /key="hreflang-en"/);
  assert.match(src, /key="hreflang-default"/);
  assert.match(src, /pathname\.startsWith\('\/tools\/odds\/'\)/);
});

// A request-aware call keeps cache defaults while also letting the helper
// mark preview variants noindex. No other option is allowed on these routes.
const cacheCall = /^\s*setPublicSeoHtmlCache\(res(?:,\s*\{\s*req\s*\})?\);\s*$/m;
test('the public cache contract accepts only the response and optional request shorthand', async () => {
  assert.match('  setPublicSeoHtmlCache(res);', cacheCall);
  assert.match('  setPublicSeoHtmlCache(res, { req });', cacheCall);
  for (const invalid of ['// setPublicSeoHtmlCache(res);', 'setPublicSeoHtmlCache(req);',
    'setPublicSeoHtmlCache(res, { varyAccept: false });', 'setPublicSeoHtmlCache(res, { req: other });']) {
    assert.doesNotMatch(invalid, cacheCall);
  }
  const { setPublicSeoHtmlCache } = await import('../src/lib/seo/edgeCacheHeaders.mjs');
  for (const options of [undefined, { req: { url: '/learn/formulas/example?preview=1' } }]) {
    const headers = new Map([['Vary', 'Origin']]);
    setPublicSeoHtmlCache({
      getHeader: (k) => headers.get(k),
      setHeader: (k, v) => headers.set(k, v),
    }, options);
    assert.equal(headers.get('Vary'), 'Origin, Accept');
    assert.equal(headers.get('Cache-Control'), 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
    assert.equal(headers.get('X-Robots-Tag'), options ? 'noindex, follow' : undefined);
  }
});

test('2. All 16 previously uncached public SSR routes call setPublicSeoHtmlCache on their HTML branch', () => {
  const routes = [
    'pages/authors/[slug].js',
    'pages/authors/index.js',
    'pages/editorial-standards.js',
    'pages/verification-methodology.js',
    'pages/learn/format-migration-guide.js',
    'pages/learn/formulas/[slug].js',
    'pages/learn/formulas/index.js',
    'pages/learn/hud-stats/[stat].js',
    'pages/learn/hud-stats/index.js',
    'pages/learn/leaks/[slug].js',
    'pages/learn/leaks/index.js',
    'pages/learn/mental-game.js',
    'pages/learn/poker-as-a-business.js',
    'pages/learn/poker-myths-debunked.js',
    'pages/learn/tournament-stages/[stage].js',
    'pages/learn/tournament-stages/index.js',
  ];
  for (const rel of routes) {
    const src = read(rel);
    assert.match(src, /import\s*\{\s*setPublicSeoHtmlCache\s*\}\s*from/, `${rel} must import setPublicSeoHtmlCache`);
    assert.match(src, cacheCall, `${rel} must call setPublicSeoHtmlCache(res)`);
  }
});

test('3. Final 5 public tools templates mount CitationBacklinkBox for 100% E-E-A-T desk coverage', () => {
  const pages = [
    'pages/tools/icm-calculator.js',
    'pages/tools/poker-odds-calculator.js',
    'pages/tools/preflop-ranges.js',
    'pages/tools/preflop-ranges/[position].js',
    'pages/tools/odds/[matchup].js',
  ];
  for (const rel of pages) {
    const src = read(rel);
    assert.match(src, /import CitationBacklinkBox from/, `${rel} must import CitationBacklinkBox`);
    assert.match(src, /<CitationBacklinkBox/, `${rel} must render CitationBacklinkBox`);
  }
});

test('4. OG image routes and 11 dynamic XML sitemaps set strong Edge CDN Cache-Control TTLs', () => {
  const toolCard = read('pages/api/og/tool-card.js');
  const tourneyCard = read('pages/api/og/tournament-card.js');
  assert.match(toolCard, /public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400/);
  assert.match(tourneyCard, /public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400/);

  const sitemaps = [
    'pages/sitemap_index.xml.js',
    'pages/sitemap-core.xml.js',
    'pages/sitemap-venues.xml.js',
    'pages/sitemap-tournaments.xml.js',
    'pages/sitemap-series.xml.js',
    'pages/sitemap-learn.xml.js',
    'pages/sitemap-compare.xml.js',
    'pages/sitemap-news.xml.js',
    'pages/sitemap-videos.xml.js',
    'pages/sitemap-tools.xml.js',
    'pages/sitemap-authority.xml.js',
  ];
  for (const rel of sitemaps) {
    const src = read(rel);
    assert.match(
      src,
      /public, max-age=300, s-maxage=1800, stale-while-revalidate=86400/,
      `${rel} must set upgraded Edge Cache-Control`
    );
  }
});

test('5. IndexNow outreach payload uses real verified 32-hex keyLocation and /sitemap links all authority hubs', () => {
  const outreach = read('pages/api/seo/outreach-generator.js');
  assert.match(outreach, /import\s*\{\s*getIndexNowKey\s*\}\s*from/);
  assert.match(outreach, /keyLocation:\s*`https:\/\/smarter\.poker\/\$\{activeKey\}\.txt`/);
  assert.match(outreach, /https:\/\/smarter\.poker\/authors\/quantitative-solver-desk/);
  assert.match(outreach, /https:\/\/smarter\.poker\/compare\/decision-matrix/);

  const htmlSitemap = read('pages/sitemap.js');
  assert.match(htmlSitemap, /\/authors/);
  assert.match(htmlSitemap, /\/authors\/quantitative-solver-desk/);
  assert.match(htmlSitemap, /\/compare\/decision-matrix/);
  assert.match(htmlSitemap, /\/tools\/odds\/aa-vs-kk/);
});

test('6. Decision matrix emits FAQPage + SpeakableSpecification and SSG detail routes trim peer __NEXT_DATA__', () => {
  const matrix = read('pages/compare/decision-matrix.js');
  assert.match(matrix, /'@type':\s*'FAQPage'/);
  assert.match(matrix, /'@type':\s*'SpeakableSpecification'/);
  assert.match(matrix, /data-testid="decision-matrix-summary"/);

  const seriesSlug = read('pages/poker-series/guides/[slug].js');
  assert.match(seriesSlug, /\.map\(\(\{\s*slug,\s*cityState,\s*name,\s*mainEventBuyIn\s*\}\)/);

  const rulesSlug = read('pages/rules/[slug].js');
  assert.match(rulesSlug, /\.map\(\(\{\s*slug,\s*title\s*\}\)/);

  const gamesVariant = read('pages/games/[variant].js');
  assert.match(gamesVariant, /\.map\(\(\{\s*slug,\s*name,\s*holeCards\s*\}\)/);
});

test('7. next.config.js wires /rss.xml 301, .well-known caching, 6 vertical ?format=md rewrites, and llms.txt parity', () => {
  const cfg = read('next.config.js');
  assert.match(cfg, /source:\s*'\/rss\.xml',\s*destination:\s*'\/feed\.xml',\s*permanent:\s*true/);
  assert.match(cfg, /source:\s*'\/\.well-known\/:file\(mcp-registry\.json\|mcp\.json\|ai-plugin\.json\|ai-facts\.json\|agent\.json\)'/);
  for (const route of ['/rules/:slug', '/games/:slug', '/glossary/:slug', '/poker-rooms/guides/:city', '/poker-series/guides/:slug', '/tools/odds/:matchup']) {
    assert.ok(cfg.includes(`source: '${route}'`), `next.config.js must rewrite ${route}`);
  }
  const mdApi = read('pages/api/hub-tool-markdown.js');
  assert.match(mdApi, /cleanPath\.startsWith\('\/tools\/odds\/'\)/);

  for (const rel of ['public/llms.txt', 'public/llms-full.txt']) {
    const txt = read(rel);
    assert.match(txt, /sitemap-tools\.xml/, `${rel} must list sitemap-tools.xml`);
    assert.match(txt, /sitemap-authority\.xml/, `${rel} must list sitemap-authority.xml`);
    assert.match(txt, /\/feed\.xml/, `${rel} must list /feed.xml`);
    assert.match(txt, /\/tools\/odds\/aa-vs-kk/, `${rel} must list /tools/odds/aa-vs-kk`);
  }
});

test('8. On-demand live SEO canary script validates all 10 production invariants cleanly', async () => {
  assert.equal(LIVE_SEO_CANARY_CHECKS.length, 10);
  const fakeKey = '0123456789abcdef0123456789abcdef';
  const mockHeaders = (map) => ({
    get(k) {
      return map[String(k).toLowerCase()] ?? null;
    },
  });
  const mockFetch = async (url) => {
    const u = new URL(url);
    if (u.pathname === '/api/health') {
      return { status: 200, headers: mockHeaders({}), json: async () => ({ status: 'ok', commitSha: 'abc123', deploymentId: 'dpl_1' }) };
    }
    if (u.pathname === '/robots.txt') {
      const sitemaps = Array.from({ length: 11 }, (_, i) => `Sitemap: https://smarter.poker/s${i}.xml`).join('\n');
      const allows = Array.from({ length: 19 }, () => 'Allow: /api/og/').join('\n');
      return {
        status: 200,
        headers: mockHeaders({}),
        text: async () => `${allows}\n${sitemaps}\nSitemap: https://smarter.poker/sitemap-tools.xml\nSitemap: https://smarter.poker/sitemap-authority.xml\n`,
      };
    }
    if (u.pathname === '/rss.xml') {
      return { status: 308, headers: mockHeaders({ location: '/feed.xml' }), text: async () => '' };
    }
    if (u.pathname === '/.well-known/mcp-registry.json') {
      return { status: 200, headers: mockHeaders({ 'cache-control': 'public, max-age=300, s-maxage=1800' }), text: async () => '{}' };
    }
    if (u.pathname === '/api/seo/indexnow') {
      return {
        status: 200,
        headers: mockHeaders({}),
        json: async () => ({ key: fakeKey, keyLocation: `https://smarter.poker/${fakeKey}.txt` }),
      };
    }
    if (u.pathname === `/${fakeKey}.txt`) {
      return { status: 200, headers: mockHeaders({}), text: async () => fakeKey };
    }
    if (u.pathname.startsWith('/api/og/')) {
      return { status: 200, headers: mockHeaders({ 'cache-control': 'public, max-age=86400' }), text: async () => '' };
    }
    if (u.searchParams.get('format') === 'md') {
      return { status: 200, headers: mockHeaders({ 'content-type': 'text/markdown; charset=utf-8' }), text: async () => '# Markdown' };
    }
    if (u.pathname === '/sitemap') {
      return { status: 200, headers: mockHeaders({}), text: async () => '<a href="/authors"></a><a href="/compare/decision-matrix"></a><a href="/tools/odds/aa-vs-kk"></a>' };
    }
    const deskMap = {
      '/rules/texas-holdem': '/authors/quantitative-solver-desk',
      '/poker-rooms/guides/las-vegas': '/authors/live-venue-intelligence-team',
      '/poker-series/guides/wsop-las-vegas': '/authors/tournament-icm-research-group',
      '/compare/decision-matrix': '/authors/ai-mcp-protocol-engineering',
      '/tools/icm-calculator': '/authors/tournament-icm-research-group',
      '/tools/odds/aa-vs-kk': '/authors/quantitative-solver-desk',
    };
    const desk = deskMap[u.pathname] || '/authors/quantitative-solver-desk';
    return {
      status: 200,
      headers: mockHeaders({ 'cache-control': 'public, max-age=0, s-maxage=3600' }),
      text: async () =>
        `<html><head><link rel="alternate" type="application/rss+xml" href="https://smarter.poker/feed.xml"><link rel="alternate" hreflang="en" href="https://smarter.poker${u.pathname}"><script type="application/ld+json">{"reviewedBy":{"url":"https://smarter.poker${desk}"}}</script></head><body><div data-testid="citation-editorial-desk-bar"><a href="${desk}">Desk</a></div></body></html>`,
    };
  };

  const report = await runLiveSeoCanary({ expectedSha: 'abc123', fetchImpl: mockFetch });
  assert.equal(report.ok, true, JSON.stringify(report.results));
  assert.equal(report.passed, 10);
});

test('9. Serverless IndexNow fallback matches public/<key>.txt and Markdown detail renderers resolve alias slugs', async () => {
  const { getIndexNowKey, VERIFIED_INDEXNOW_KEY } = await import('../src/lib/seo/indexingService.mjs');
  const keyFilePath = path.join(ROOT, 'public', `${VERIFIED_INDEXNOW_KEY}.txt`);
  assert.equal(fs.existsSync(keyFilePath), true, 'public/<VERIFIED_INDEXNOW_KEY>.txt must exist on disk');
  assert.equal(fs.readFileSync(keyFilePath, 'utf8').trim(), VERIFIED_INDEXNOW_KEY);
  assert.equal(getIndexNowKey('/nonexistent-serverless-root'), VERIFIED_INDEXNOW_KEY);

  const {
    renderRuleDetailMarkdown,
    renderGameVariantMarkdown,
    renderMarketGuideCityMarkdown,
  } = await import('../src/lib/seo/markdownIngestion.mjs');
  assert.match(renderRuleDetailMarkdown('texas-holdem') || '', /Official Poker Floor Ruling/);
  assert.match(renderGameVariantMarkdown('pot-limit-omaha') || '', /Pot-Limit Omaha/);
  assert.match(renderMarketGuideCityMarkdown('las-vegas') || '', /Las Vegas/);
});
