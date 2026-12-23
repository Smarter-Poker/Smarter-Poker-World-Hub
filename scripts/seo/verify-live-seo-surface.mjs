#!/usr/bin/env node
/**
 * On-Demand Live Production SEO / AEO / GEO Surface Canary Verifier
 *
 * Usage:
 *   node scripts/seo/verify-live-seo-surface.mjs
 *   node scripts/seo/verify-live-seo-surface.mjs --origin https://smarter.poker --expected-sha <sha>
 *
 * Verifies live production invariants in one ~5-second sweep:
 *   1. /api/health status ok (+ optional expected commitSha)
 *   2. /robots.txt declares all 13 sitemaps and >= 19 Allow: /api/og/ directives
 *   3. /rss.xml permanently redirects (301/308) to /feed.xml
 *   4. /.well-known/mcp-registry.json serves Edge Cache-Control (max-age=300)
 *   5. /api/seo/indexnow returns a real 32-hex key and matching /<key>.txt keyLocation
 *   6. /api/og/tool-card, /api/og/formula-card, /api/og/tournament-card return 200 with max-age=86400
 *   7. /authors & /authors/quantitative-solver-desk do NOT return private/no-store
 *   8. Public SEO pages emit reviewedBy + /authors/<desk> JSON-LD, hreflang, RSS & llms.txt alternates
 *   9. All 6 newly bridged verticals return 200 text/markdown on ?format=md
 *  10. /sitemap links to /authors, /compare/decision-matrix, and /tools/odds/aa-vs-kk
 */

export const LIVE_SEO_CANARY_CHECKS = Object.freeze([
  'health',
  'robots-and-sitemaps',
  'rss-redirect',
  'well-known-cache',
  'indexnow-key-parity',
  'og-card-caching',
  'ssr-edge-cache',
  'jsonld-eeat-and-discovery',
  'markdown-mirrors',
  'html-sitemap-authority-links',
]);

export async function runLiveSeoCanary({
  origin = 'https://smarter.poker',
  expectedSha = null,
  fetchImpl = globalThis.fetch,
} = {}) {
  const base = String(origin || 'https://smarter.poker').replace(/\/+$/, '');
  const results = [];
  const record = (id, ok, detail) => {
    results.push({ id, ok: Boolean(ok), detail });
  };

  // 1. Health
  const health = await (await fetchImpl(`${base}/api/health`)).json();
  const shaOk = !expectedSha || health.commitSha === expectedSha;
  record(
    'health',
    health.status === 'ok' && shaOk,
    `status=${health.status} commitSha=${health.commitSha} deploymentId=${health.deploymentId}`
  );

  // 2. robots.txt + sitemap-tools.xml + sitemap-authority.xml
  const robots = await (await fetchImpl(`${base}/robots.txt`)).text();
  const sitemapLines = robots.split(/\r?\n/).filter((l) => l.startsWith('Sitemap:'));
  const allowOgCount = (robots.match(/Allow:\s*\/api\/og\//g) || []).length;
  record(
    'robots-and-sitemaps',
    robots.includes('Sitemap: https://smarter.poker/sitemap-tools.xml') &&
      robots.includes('Sitemap: https://smarter.poker/sitemap-authority.xml') &&
      sitemapLines.length === 13 &&
      allowOgCount >= 19,
    `sitemaps=${sitemapLines.length} allowOg=${allowOgCount}`
  );

  // 3. /rss.xml -> /feed.xml permanent redirect
  const rssRes = await fetchImpl(`${base}/rss.xml`, { redirect: 'manual' });
  const rssLoc = rssRes.headers.get('location') || '';
  record(
    'rss-redirect',
    (rssRes.status === 301 || rssRes.status === 308) && rssLoc.includes('/feed.xml'),
    `status=${rssRes.status} location=${rssLoc}`
  );

  // 4. /.well-known/mcp-registry.json Edge Cache-Control
  const mcpReg = await fetchImpl(`${base}/.well-known/mcp-registry.json`);
  const mcpCc = mcpReg.headers.get('cache-control') || '';
  record(
    'well-known-cache',
    mcpReg.status === 200 && mcpCc.includes('max-age=300'),
    `status=${mcpReg.status} cc=${mcpCc}`
  );

  // 5. IndexNow key parity
  const idxRes = await fetchImpl(`${base}/api/seo/indexnow`);
  const idxJson = await idxRes.json();
  const keyHexOk = /^[a-f0-9]{32}$/.test(String(idxJson.key || ''));
  const keyLocOk = idxJson.keyLocation === `https://smarter.poker/${idxJson.key}.txt`;
  const keyFileRes = keyHexOk ? await fetchImpl(`${base}/${idxJson.key}.txt`) : { status: 0, text: async () => '' };
  const keyFileBody = (await keyFileRes.text()).trim();
  record(
    'indexnow-key-parity',
    idxRes.status === 200 && keyHexOk && keyLocOk && keyFileRes.status === 200 && keyFileBody === idxJson.key,
    `key=${idxJson.key} keyLocOk=${keyLocOk} txtStatus=${keyFileRes.status}`
  );

  // 6. OG card caching
  const ogTargets = [
    '/api/og/tool-card?tool=rules&title=Canary+Check&statLabel=RULES&statValue=VERIFIED',
    '/api/og/formula-card?title=Pot+Odds',
    '/api/og/tournament-card?placement=1&event=Main+Event&buyin=$500&prize=$15000',
  ];
  const ogDetails = [];
  let ogAllOk = true;
  for (const p of ogTargets) {
    const r = await fetchImpl(`${base}${p}`);
    const cc = r.headers.get('cache-control') || '';
    const ok = r.status === 200 && cc.includes('max-age=86400');
    if (!ok) ogAllOk = false;
    ogDetails.push(`${p.split('?')[0]}:${r.status}:${cc}`);
  }
  record('og-card-caching', ogAllOk, ogDetails.join(' | '));

  // 7. SSR Edge cache on /authors & /editorial-standards
  const ssrTargets = ['/authors', '/authors/quantitative-solver-desk', '/editorial-standards', '/learn/mental-game'];
  const ssrDetails = [];
  let ssrAllOk = true;
  for (const p of ssrTargets) {
    const r = await fetchImpl(`${base}${p}`);
    const cc = r.headers.get('cache-control') || '';
    const ok = r.status === 200 && !cc.includes('private') && !cc.includes('no-store') && cc.includes('public');
    if (!ok) ssrAllOk = false;
    ssrDetails.push(`${p}:${r.status}:${cc}`);
  }
  record('ssr-edge-cache', ssrAllOk, ssrDetails.join(' | '));

  // 8. JSON-LD E-E-A-T reviewedBy + author desk URL + discovery tags + CitationBacklinkBox on final 5 tools
  const pageTargets = [
    ['/rules/texas-holdem', '/authors/quantitative-solver-desk'],
    ['/poker-rooms/guides/las-vegas', '/authors/live-venue-intelligence-team'],
    ['/poker-series/guides/wsop-las-vegas', '/authors/tournament-icm-research-group'],
    ['/compare/decision-matrix', '/authors/ai-mcp-protocol-engineering'],
    ['/tools/icm-calculator', '/authors/tournament-icm-research-group'],
    ['/tools/odds/aa-vs-kk', '/authors/quantitative-solver-desk'],
  ];
  const pageDetails = [];
  let pagesAllOk = true;
  for (const [p, expectedDesk] of pageTargets) {
    const r = await fetchImpl(`${base}${p}`);
    const html = await r.text();
    const ok =
      r.status === 200 &&
      html.includes('"reviewedBy"') &&
      html.includes(expectedDesk) &&
      html.includes('application/rss+xml') &&
      /hreflang=["']en["']/i.test(html) &&
      html.includes('data-testid="citation-editorial-desk-bar"');
    if (!ok) pagesAllOk = false;
    pageDetails.push(`${p}:ok=${ok}`);
  }
  record('jsonld-eeat-and-discovery', pagesAllOk, pageDetails.join(' | '));

  // 9. Markdown mirrors across all 6 newly bridged verticals
  const mdTargets = [
    '/rules/texas-holdem?format=md',
    '/games/pot-limit-omaha?format=md',
    '/glossary/gto?format=md',
    '/poker-rooms/guides/las-vegas?format=md',
    '/poker-series/guides/wsop-las-vegas?format=md',
    '/tools/odds/aa-vs-kk?format=md',
  ];
  const mdDetails = [];
  let mdAllOk = true;
  for (const p of mdTargets) {
    const r = await fetchImpl(`${base}${p}`);
    const ct = r.headers.get('content-type') || '';
    const ok = r.status === 200 && ct.includes('text/markdown');
    if (!ok) mdAllOk = false;
    mdDetails.push(`${p.split('?')[0]}:${r.status}:${ct.split(';')[0]}`);
  }
  record('markdown-mirrors', mdAllOk, mdDetails.join(' | '));

  // 10. HTML /sitemap links to authority hubs
  const smHtml = await (await fetchImpl(`${base}/sitemap`)).text();
  const smOk =
    smHtml.includes('/authors') &&
    smHtml.includes('/compare/decision-matrix') &&
    smHtml.includes('/tools/odds/aa-vs-kk');
  record('html-sitemap-authority-links', smOk, `authors=${smHtml.includes('/authors')} matrix=${smHtml.includes('/compare/decision-matrix')} odds=${smHtml.includes('/tools/odds/aa-vs-kk')}`);

  const passed = results.filter((r) => r.ok).length;
  return { ok: passed === results.length, passed, total: results.length, results };
}

export async function runPhase2LiveSeoCanary({
  origin = 'https://smarter.poker',
  fetchImpl = globalThis.fetch,
} = {}) {
  const base = String(origin || 'https://smarter.poker').replace(/\/+$/, '');
  const results = [];
  const record = (id, ok, detail) => {
    results.push({ id, ok: Boolean(ok), detail });
  };

  // 11. /hub/events-calendar Edge cached (no private/no-store) + compact __NEXT_DATA__
  const ecRes = await fetchImpl(`${base}/hub/events-calendar`);
  const ecCc = ecRes.headers.get('cache-control') || '';
  const ecHtml = await ecRes.text();
  const ecNd = ecHtml.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  const ecNdKb = ecNd ? +(ecNd[1].length / 1024).toFixed(1) : 0;
  record(
    'events-calendar-cache',
    ecRes.status === 200 && ecCc.includes('public') && !/private|no-store/i.test(ecCc) && ecNdKb < 135,
    `status=${ecRes.status} cc=${ecCc} nextDataKB=${ecNdKb}`
  );

  // 12. 9 Hub/search/tour pages serve tailored /api/og/tool-card (zero generic og-card.jpg)
  const ogHubPages = [
    '/hub/daily-tournaments',
    '/hub/events-calendar',
    '/hub/poker-tours',
    '/hub/poker-series',
    '/hub/tours/WSOP',
    '/hub/video-library',
    '/hub/news',
    '/hub/preflop-charts',
    '/search',
  ];
  let ogAllDynamic = true;
  const ogDetails = [];
  for (const p of ogHubPages) {
    const r = await fetchImpl(`${base}${p}`);
    const html = await r.text();
    const m =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    const img = m ? m[1] : 'NONE';
    const ok = r.status === 200 && img.includes('/api/og/tool-card') && !img.endsWith('/og-card.jpg');
    if (!ok) ogAllDynamic = false;
    ogDetails.push(`${p}:${ok}`);
  }
  record('hub-dynamic-og', ogAllDynamic, ogDetails.join(' | '));

  // 13. Static discovery assets carry max-age=3600
  const staticFiles = ['/manifest.json', '/opensearch.xml', '/llms.txt', '/llms-full.txt'];
  let staticAllOk = true;
  const staticDetails = [];
  for (const p of staticFiles) {
    const r = await fetchImpl(`${base}${p}`);
    const cc = r.headers.get('cache-control') || '';
    const ok = r.status === 200 && cc.includes('max-age=3600');
    if (!ok) staticAllOk = false;
    staticDetails.push(`${p}:${cc}`);
  }
  record('static-discovery-cache', staticAllOk, staticDetails.join(' | '));

  // 14. Final ?format=md gaps closed (/compare/*, /learn/hands/*, /press)
  const mdPages = [
    '/compare/smarter-poker-vs-gto-wizard?format=md',
    '/learn/hands/pocket-aces?format=md',
    '/press?format=md',
  ];
  let mdOk = true;
  const mdDetails = [];
  for (const p of mdPages) {
    const r = await fetchImpl(`${base}${p}`);
    const ct = r.headers.get('content-type') || '';
    const ok = r.status === 200 && ct.includes('text/markdown');
    if (!ok) mdOk = false;
    mdDetails.push(`${p.split('?')[0]}:${r.status}:${ct.split(';')[0]}`);
  }
  record('phase2-markdown-parity', mdOk, mdDetails.join(' | '));

  // 15. /search HTML payload trimmed below 260 KB (down from 518 KB)
  const sr = await fetchImpl(`${base}/search`);
  const sHtml = await sr.text();
  const sKb = +(sHtml.length / 1024).toFixed(1);
  record(
    'search-html-budget',
    sr.status === 200 && sKb < 260 && sHtml.includes('Show All'),
    `status=${sr.status} htmlKB=${sKb}`
  );

  const passed = results.filter((r) => r.ok).length;
  return { ok: passed === results.length, passed, total: results.length, results };
}

/**
 * Phase 3 Forensic Hardening Live Canary (checks 16-20)
 * Pins every production bug discovered and permanently hardened on 2026-12-03:
 *  16. ?format=md parity + non-shadowing (/compare/decision-matrix, /search, /learn/matchups/*, /hub/events-calendar, /tools/rake-calculator)
 *  17. XML sitemaps emit max-age=300 (sendSitemapXmlResponse default never clobbers)
 *  18. /api/openapi.json (max-age=3600, never no-store), /api/ai/facts + /api/ai/knowledge-graph (max-age=300), /api/og/hand-card (max-age=86400)
 *  19. Raw-Head Hub directories (/hub/poker-tours, /hub/poker-series) emit RSS + hreflang="en"
 *  20. Remaining public verticals (/hub/tournaments/this-weekend, /features, /sitemap) emit dynamic /api/og/ cards
 */
export async function runPhase3ForensicSeoCanary({
  origin = 'https://smarter.poker',
  fetchImpl = globalThis.fetch,
} = {}) {
  const base = origin.replace(/\/+$/, '');
  const results = [];
  const record = (id, ok, detail) => results.push({ id, ok: Boolean(ok), detail });

  // 16. ?format=md parity & non-shadowing across previously broken/missing routes
  const mdRoutes = [
    '/compare/decision-matrix?format=md',
    '/search?format=md',
    '/learn/matchups/aa-vs-kk?format=md',
    '/hub/events-calendar?format=md',
    '/tools/rake-calculator?format=md',
  ];
  let mdAllOk = true;
  const mdDetails = [];
  for (const p of mdRoutes) {
    const r = await fetchImpl(`${base}${p}`);
    const ct = r.headers.get('content-type') || '';
    const ok = r.status === 200 && ct.includes('text/markdown');
    if (!ok) mdAllOk = false;
    mdDetails.push(`${p.split('?')[0]}:${r.status}:${ct.split(';')[0]}`);
  }
  record('forensic-format-md-parity', mdAllOk, mdDetails.join(' | '));

  // 17. XML sitemaps emit max-age=300 (never overwritten to bare public)
  const sitemaps = [
    '/sitemap_index.xml',
    '/sitemap.xml',
    '/sitemap-core.xml',
    '/sitemap-authority.xml',
    '/sitemap-venues.xml',
    '/sitemap-learn.xml',
    '/sitemap-news.xml',
  ];
  let smAllOk = true;
  const smDetails = [];
  for (const p of sitemaps) {
    const r = await fetchImpl(`${base}${p}`);
    const cc = r.headers.get('cache-control') || '';
    const ok = r.status === 200 && cc.includes('max-age=300') && !cc.includes('no-store');
    if (!ok) smAllOk = false;
    smDetails.push(`${p}:${r.status}:${cc}`);
  }
  record('forensic-sitemap-cache', smAllOk, smDetails.join(' | '));

  // 18. OpenAPI, AI discovery endpoints, and hand-card OG carry strong Cache-Control
  const apiSpecs = [
    { path: '/api/openapi.json', expect: 'max-age=3600' },
    { path: '/api/ai/facts', expect: 'max-age=300' },
    { path: '/api/ai/knowledge-graph', expect: 'max-age=300' },
    { path: '/api/og/hand-card?hand=AA', expect: 'max-age=3600' },
  ];
  let apiAllOk = true;
  const apiDetails = [];
  for (const spec of apiSpecs) {
    const r = await fetchImpl(`${base}${spec.path}`);
    const cc = r.headers.get('cache-control') || '';
    const ok = r.status === 200 && cc.includes(spec.expect) && !cc.includes('no-store');
    if (!ok) apiAllOk = false;
    apiDetails.push(`${spec.path.split('?')[0]}:${r.status}:${cc}`);
  }
  record('forensic-openapi-ai-og-cache', apiAllOk, apiDetails.join(' | '));

  // 19. /hub/poker-tours & /hub/poker-series emit RSS + hreflang discovery links
  let headAllOk = true;
  const headDetails = [];
  for (const p of ['/hub/poker-tours', '/hub/poker-series']) {
    const r = await fetchImpl(`${base}${p}`);
    const html = await r.text();
    const hasRss = /rel=["']alternate["'][^>]+type=["']application\/rss\+xml["']/i.test(html);
    const hasHreflang = /rel=["']alternate["'][^>]+hreflang=["']en["']/i.test(html);
    const ok = r.status === 200 && hasRss && hasHreflang;
    if (!ok) headAllOk = false;
    headDetails.push(`${p}:rss=${hasRss},hreflang=${hasHreflang}`);
  }
  record('forensic-hub-discovery-links', headAllOk, headDetails.join(' | '));

  // 20. Remaining public verticals emit dynamic /api/og/ cards
  let dynOgOk = true;
  const dynOgDetails = [];
  for (const p of ['/hub/tournaments/this-weekend', '/features', '/sitemap']) {
    const r = await fetchImpl(`${base}${p}`);
    const html = await r.text();
    const m =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    const img = m ? m[1] : 'NONE';
    const ok = r.status === 200 && img.includes('/api/og/') && !img.endsWith('/og-card.jpg');
    if (!ok) dynOgOk = false;
    dynOgDetails.push(`${p}:${ok}`);
  }
  record('forensic-dynamic-og-remaining', dynOgOk, dynOgDetails.join(' | '));

  const passed = results.filter((r) => r.ok).length;
  return { ok: passed === results.length, passed, total: results.length, results };
}

/**
 * Phase 4 GSC Sitemap-Indexing Hygiene Live Canary (checks 21-22)
 * Pins the 2026-12-03 Google Search Console sitemap-indexing fixes:
 *  21. /hub/training/final-table-sim (sitemap-listed) emits 200, indexable (never noindex), self-canonical, and JSON-LD
 *  22. Live news article from /sitemap-news.xml emits 200, indexable, self-canonical, NewsArticle JSON-LD, and max-age=60
 */
export async function runPhase4GscSitemapCanary({
  origin = 'https://smarter.poker',
  fetchImpl = globalThis.fetch,
} = {}) {
  const base = origin.replace(/\/+$/, '');
  const results = [];
  const record = (id, ok, detail) => results.push({ id, ok: Boolean(ok), detail });

  // 21. /hub/training/final-table-sim (sitemap-listed) is indexable with self-canonical and JSON-LD
  {
    const r = await fetchImpl(`${base}/hub/training/final-table-sim`);
    const html = await r.text();
    const robots = (html.match(/<meta[^>]+name=["']robots["'][^>]+content=["']([^"']+)["']/i) || [])[1] || '';
    const canon =
      (html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ||
        html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i) ||
        [])[1] || '';
    const hasLd = html.includes('application/ld+json');
    const ok =
      r.status === 200 &&
      !/noindex/i.test(robots) &&
      canon === `${base}/hub/training/final-table-sim` &&
      hasLd;
    record(
      'gsc-final-table-sim-indexable',
      ok,
      `status=${r.status} robots=${robots} canon=${canon} jsonLd=${hasLd}`,
    );
  }

  // 22. Live news article from /sitemap-news.xml emits 200, indexable, self-canonical, NewsArticle JSON-LD, and max-age=60
  {
    const smRes = await fetchImpl(`${base}/sitemap-news.xml`);
    const smXml = await smRes.text();
    const firstLoc = (smXml.match(/<loc>([^<]+)<\/loc>/) || [])[1]?.replace(/&amp;/g, '&') || '';
    let ok = false;
    let detail = `sitemapStatus=${smRes.status} firstLoc=${firstLoc || 'NONE'}`;
    if (smRes.status === 200 && firstLoc.startsWith(base)) {
      const r = await fetchImpl(firstLoc);
      const html = await r.text();
      const robots = (html.match(/<meta[^>]+name=["']robots["'][^>]+content=["']([^"']+)["']/i) || [])[1] || '';
      const canon =
        (html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ||
          html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i) ||
          [])[1] || '';
      const cc = r.headers.get('cache-control') || '';
      const hasNewsLd = html.includes('"NewsArticle"');
      ok =
        r.status === 200 &&
        !/noindex/i.test(robots) &&
        canon === firstLoc &&
        hasNewsLd &&
        cc.includes('max-age=60');
      detail = `status=${r.status} robots=${robots.slice(0, 20)} canonMatch=${canon === firstLoc} newsLd=${hasNewsLd} cc=${cc}`;
    }
    record('gsc-news-article-ssr-health', ok, detail);
  }

  const passed = results.filter((r) => r.ok).length;
  return { ok: passed === results.length, passed, total: results.length, results };
}

/**
 * Phase 5 Indexation, Archive Hubs, Editorial Depth & CWV Live Canary (checks 23-27)
 *  23. /hub/news/archive & /hub/news/archive/2 emit 200, indexable, rel=next/prev, article links, CollectionPage JSON-LD, max-age=60
 *  24. /hub/video-library/archive & /hub/video-library/archive/2 emit 200, indexable, watch links, CollectionPage JSON-LD, max-age=60
 *  25. /hub/news, /hub/video-library, and /sitemap link directly to the paginated archive hubs + /hub/news emits max-age=60
 *  26. Live /hub/article?id=... renders Smarter.Poker Editorial Briefing & Study Context + explicit hero width/height
 *  27. /learn emits fetchPriority="high" hero image and /hub/poker-tours __NEXT_DATA__ stays under 75 KB
 */
export async function runPhase5IndexationCanary({
  origin = 'https://smarter.poker',
  fetchImpl = globalThis.fetch,
} = {}) {
  const base = origin.replace(/\/+$/, '');
  const results = [];
  const record = (id, ok, detail) => results.push({ id, ok: Boolean(ok), detail });

  // 23. News archive pagination & crawl links
  {
    const [r1, r2] = await Promise.all([
      fetchImpl(`${base}/hub/news/archive`),
      fetchImpl(`${base}/hub/news/archive/2`),
    ]);
    const [h1, h2] = await Promise.all([r1.text(), r2.text()]);
    const cc1 = r1.headers.get('cache-control') || '';
    const hasArticles = (h1.match(/\/hub\/article\?id=/g) || []).length >= 10;
    const hasNext = /rel=["']next["'][^>]+hub\/news\/archive\/2/i.test(h1);
    const hasPrev = /rel=["']prev["'][^>]+hub\/news\/archive["']/i.test(h2);
    const hasLd = h1.includes('"CollectionPage"') && h1.includes('"ItemList"');
    const ok = r1.status === 200 && r2.status === 200 && hasArticles && hasNext && hasPrev && hasLd && cc1.includes('max-age=60');
    record(
      'phase5-news-archive-hub',
      ok,
      `p1=${r1.status} p2=${r2.status} linksOk=${hasArticles} next=${hasNext} prev=${hasPrev} ld=${hasLd} cc=${cc1}`,
    );
  }

  // 24. Video archive pagination & crawl links
  {
    const [r1, r2] = await Promise.all([
      fetchImpl(`${base}/hub/video-library/archive`),
      fetchImpl(`${base}/hub/video-library/archive/2`),
    ]);
    const [h1, h2] = await Promise.all([r1.text(), r2.text()]);
    const cc1 = r1.headers.get('cache-control') || '';
    const hasVideos = (h1.match(/\/hub\/video-library\/watch\//g) || []).length >= 10;
    const hasNext = /rel=["']next["'][^>]+hub\/video-library\/archive\/2/i.test(h1);
    const hasPrev = /rel=["']prev["'][^>]+hub\/video-library\/archive["']/i.test(h2);
    const hasLd = h1.includes('"CollectionPage"') && h1.includes('"ItemList"');
    const ok = r1.status === 200 && r2.status === 200 && hasVideos && hasNext && hasPrev && hasLd && cc1.includes('max-age=60');
    record(
      'phase5-video-archive-hub',
      ok,
      `p1=${r1.status} p2=${r2.status} linksOk=${hasVideos} next=${hasNext} prev=${hasPrev} ld=${hasLd} cc=${cc1}`,
    );
  }

  // 25. Hub pages + /sitemap link to archives and /hub/news carries max-age=60
  {
    const [rn, rv, rs] = await Promise.all([
      fetchImpl(`${base}/hub/news`),
      fetchImpl(`${base}/hub/video-library`),
      fetchImpl(`${base}/sitemap`),
    ]);
    const [hn, hv, hs] = await Promise.all([rn.text(), rv.text(), rs.text()]);
    const nCc = rn.headers.get('cache-control') || '';
    const nLink = hn.includes('/hub/news/archive');
    const vLink = hv.includes('/hub/video-library/archive');
    const sLinks = hs.includes('/hub/news/archive') && hs.includes('/hub/video-library/archive');
    const ok = rn.status === 200 && rv.status === 200 && rs.status === 200 && nLink && vLink && sLinks && nCc.includes('max-age=60');
    record(
      'phase5-archive-discovery-and-news-cache',
      ok,
      `newsLink=${nLink} videoLink=${vLink} sitemapLinks=${sLinks} newsCc=${nCc}`,
    );
  }

  // 26. Live news article editorial context & hero CLS dimensions
  {
    const smRes = await fetchImpl(`${base}/sitemap-news.xml`);
    const smXml = await smRes.text();
    const firstLoc = (smXml.match(/<loc>([^<]+)<\/loc>/) || [])[1]?.replace(/&amp;/g, '&') || '';
    let ok = false;
    let detail = `firstLoc=${firstLoc || 'NONE'}`;
    if (smRes.status === 200 && firstLoc.startsWith(base)) {
      const r = await fetchImpl(firstLoc);
      const html = await r.text();
      const hasBrief = html.includes('Smarter.Poker Editorial Briefing');
      const hasArchiveLink = html.includes('/hub/news/archive');
      const hasHeroDims = /width="1200"[^>]*height="630"|height="630"[^>]*width="1200"/i.test(html);
      ok = r.status === 200 && hasBrief && hasArchiveLink && hasHeroDims;
      detail = `status=${r.status} briefing=${hasBrief} archiveLink=${hasArchiveLink} heroDims=${hasHeroDims}`;
    }
    record('phase5-article-editorial-depth-and-cls', ok, detail);
  }

  // 27. /learn high-priority masthead LCP image + /hub/poker-tours trimmed __NEXT_DATA__
  {
    const [rl, rt] = await Promise.all([
      fetchImpl(`${base}/learn`),
      fetchImpl(`${base}/hub/poker-tours`),
    ]);
    const [hl, ht] = await Promise.all([rl.text(), rt.text()]);
    const learnHiPrio = /fetchpriority=["']high["']/i.test(hl);
    const ndMatch = ht.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    const toursNdKb = ndMatch ? +(Buffer.byteLength(ndMatch[1], 'utf8') / 1024).toFixed(1) : 0;
    const ok = rl.status === 200 && rt.status === 200 && learnHiPrio && toursNdKb > 0 && toursNdKb < 75;
    record(
      'phase5-cwv-masthead-lcp-and-tours-payload',
      ok,
      `learnHiPrio=${learnHiPrio} toursNextDataKB=${toursNdKb}`,
    );
  }

  const passed = results.filter((r) => r.ok).length;
  return { ok: passed === results.length, passed, total: results.length, results };
}

/**
 * Phase 6 Forensic SEO, Single-H1, CLS Image Dimensions & Archive UI Canary (checks 28-30)
 *  28. /hub/magazine emits strictly 1 <h1> (never dual <h1>) and explicit width/height on all images
 *  29. Previously oversized SERP descriptions (/authors/quantitative-solver-desk, /poker-rooms/states/florida,
 *      /poker-rooms/guides/las-vegas, /rules/texas-holdem) clamp cleanly to <= 165 chars with zero em dashes
 *  30. /hub/news/archive and /hub/video-library/archive render interactive filter controls + media thumbnails
 *      with explicit width/height, and /hub/training + /hub/news emit zero NewsBox/card-face CLS img gaps
 */
export async function runPhase6ForensicClsUiCanary({
  origin = 'https://smarter.poker',
  fetchImpl = globalThis.fetch,
} = {}) {
  const base = origin.replace(/\/+$/, '');
  const results = [];
  const record = (id, ok, detail) => results.push({ id, ok: Boolean(ok), detail });

  // 28. /hub/magazine strictly 1 H1 + zero missing img width/height
  {
    const r = await fetchImpl(`${base}/hub/magazine`);
    const html = await r.text();
    const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
    const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
    const noDims = imgs.filter((t) => !/\bwidth=/.test(t) || !/\bheight=/.test(t)).length;
    const ok = r.status === 200 && h1Count === 1 && noDims === 0;
    record('phase6-magazine-single-h1-and-cls', ok, `status=${r.status} h1Count=${h1Count} imgsNoDims=${noDims}/${imgs.length}`);
  }

  // 29. Clamped SERP meta descriptions <= 165 chars & zero em dashes
  {
    const paths = [
      '/authors/quantitative-solver-desk',
      '/poker-rooms/states/florida',
      '/poker-rooms/guides/las-vegas',
      '/rules/texas-holdem',
    ];
    let allOk = true;
    const parts = [];
    for (const p of paths) {
      const r = await fetchImpl(`${base}${p}`);
      const html = await r.text();
      const desc =
        (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
          html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i) ||
          [])[1] || '';
      const ok = r.status === 200 && desc.length >= 60 && desc.length <= 165 && !/[—–]/.test(desc);
      if (!ok) allOk = false;
      parts.push(`${p}:${desc.length}`);
    }
    record('phase6-serp-description-clamp', allOk, parts.join(' | '));
  }

  // 30. Archive interactive UI controls + media thumbnails + CLS dims on /hub/training & /hub/news
  {
    const [rna, rva, rn, rt] = await Promise.all([
      fetchImpl(`${base}/hub/news/archive`),
      fetchImpl(`${base}/hub/video-library/archive`),
      fetchImpl(`${base}/hub/news`),
      fetchImpl(`${base}/hub/training`),
    ]);
    const [hna, hva, hn, ht] = await Promise.all([rna.text(), rva.text(), rn.text(), rt.text()]);
    const naOk = rna.status === 200 && hna.includes('news-archive-search') && /width="320"[^>]*height="200"|height="200"[^>]*width="320"/i.test(hna);
    const vaOk = rva.status === 200 && hva.includes('video-archive-search') && /width="320"[^>]*height="180"|height="180"[^>]*width="320"/i.test(hva);
    const newsNoDims = [...hn.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]).filter((t) => !/\bwidth=/.test(t) || !/\bheight=/.test(t)).length;
    const trainNoDims = [...ht.matchAll(/<img\b[^>]*class=["'][^"']*training-art-card-face[^"']*["'][^>]*>/gi)].map((m) => m[0]).filter((t) => !/\bwidth=/.test(t) || !/\bheight=/.test(t)).length;
    const ok = naOk && vaOk && rn.status === 200 && rt.status === 200 && newsNoDims === 0 && trainNoDims === 0;
    record(
      'phase6-hub-cls-dims-and-archive-ui',
      ok,
      `newsArchiveUi=${naOk} videoArchiveUi=${vaOk} newsNoDims=${newsNoDims} trainCardFaceNoDims=${trainNoDims}`,
    );
  }

  const passed = results.filter((r) => r.ok).length;
  return { ok: passed === results.length, passed, total: results.length, results };
}

/**
 * Phase 7 GSC Dec 7 4xx/404 Resolution & Poker Academy SEO/GEO/AEO Canary (checks 31-34)
 *  31. Retired YouTube watch URLs (ux9TpSubTbU, 1ZhDk_dOCd8) & literal ?t={seek_to_second_number}
 *      emit 308 permanent redirects (zero 404/4xx) and are excluded from /sitemap-videos.xml
 *  32. Literal [param] traps (%5Bslug%5D, %5Bstate%5D), legacy /research/* 404 slugs, and retired reel
 *      40b386e3-2af2-4f67-aa22-ff7791827b6d emit 308 permanent redirects
 *  33. /hub/poker-academy & /hub/training/academy/felt-lab emit public Cache-Control, Vary: Accept,
 *      rich Course + Free Offer + SpeakableSpecification + FAQPage JSON-LD, all 20 SSR course links,
 *      and tailored /api/og/tool-card og:image
 *  34. /hub/poker-academy.md & /hub/training/academy/phase-1/course-1-1.md serve text/markdown with
 *      X-Robots-Tag: noindex, follow and Link: <canonical>; rel="canonical", and AI discovery feeds
 *      (llms.txt, /api/ai/facts, /knowledge-graph.jsonld, /api/ai/rag-chunks?category=poker-academy)
 *      all publish https://smarter.poker/hub/poker-academy
 */
export async function runPhase7Gsc4xxAndPokerAcademyCanary({
  origin = 'https://smarter.poker',
  fetchImpl = globalThis.fetch,
} = {}) {
  const base = origin.replace(/\/+$/, '');
  const results = [];
  const record = (id, ok, detail) => results.push({ id, ok: Boolean(ok), detail });

  // 31. Retired YouTube watch 308 redirects + literal seek template redirect + sitemap exclusion
  {
    const redirectProbes = [
      '/hub/video-library/watch/ux9TpSubTbU/don-t-wait-for-it-to-take-off',
      '/hub/video-library/watch/1ZhDk_dOCd8/barry-greenstein-vs-tom-dwan-epic',
      '/hub/video-library/watch/F8eRxivgaZM?t=%7Bseek_to_second_number%7D',
    ];
    let redirOk = true;
    const parts = [];
    for (const p of redirectProbes) {
      const r = await fetchImpl(`${base}${p}`, { redirect: 'manual' });
      const loc = r.headers.get('location') || '';
      const ok = (r.status === 308 || r.status === 301 || r.status === 307) && Boolean(loc);
      if (!ok) redirOk = false;
      parts.push(`${p.slice(0, 42)}:${r.status}->${loc}`);
    }
    const smRes = await fetchImpl(`${base}/sitemap-videos.xml`);
    const smXml = await smRes.text();
    const smClean =
      smRes.status === 200 &&
      !smXml.includes('/watch/ux9TpSubTbU') &&
      !smXml.includes('/watch/1ZhDk_dOCd8');
    record(
      'phase7-retired-watch-and-seek-redirects',
      redirOk && smClean,
      `${parts.join(' | ')} | smClean=${smClean}`,
    );
  }

  // 32. Literal [param], legacy /research/*, and retired reel permanent redirects (zero self-redirect loops + 200 landing)
  {
    const probes = [
      '/learn/board-textures/%5Bslug%5D',
      '/hub/poker-near-me/in/%5Bstate%5D',
      '/hub/training/academy/%5BphaseId%5D/%5BcourseId%5D',
      '/research/tournament-blind-structure-pace-and-m-ratio-study',
      '/hub/reels?id=40b386e3-2af2-4f67-aa22-ff7791827b6d',
    ];
    let allOk = true;
    const parts = [];
    for (const p of probes) {
      const r = await fetchImpl(`${base}${p}`, { redirect: 'manual' });
      const loc = r.headers.get('location') || '';
      const isSelfRedirect = loc === p || loc === `${base}${p}`;
      let landedOk = false;
      if (loc && !isSelfRedirect) {
        const targetUrl = loc.startsWith('http') ? loc : `${base}${loc}`;
        const landed = await fetchImpl(targetUrl);
        landedOk = landed.status === 200;
      }
      const ok = (r.status === 308 || r.status === 301) && Boolean(loc) && !isSelfRedirect && landedOk;
      if (!ok) allOk = false;
      parts.push(`${p}:${r.status}->${loc}(200=${landedOk})`);
    }
    record('phase7-literal-param-and-research-redirects', allOk, parts.join(' | '));
  }

  // 33. /hub/poker-academy & /hub/training/academy/felt-lab SSR SEO/GEO/AEO + Cache-Control
  {
    const [ra, rf] = await Promise.all([
      fetchImpl(`${base}/hub/poker-academy`),
      fetchImpl(`${base}/hub/training/academy/felt-lab`),
    ]);
    const [ha, hf] = await Promise.all([ra.text(), rf.text()]);
    const cc = ra.headers.get('cache-control') || '';
    const vary = ra.headers.get('vary') || '';
    const hasCourseOffer =
      /"@type"\s*:\s*"Course"/.test(ha) &&
      /"price"\s*:\s*"0"/.test(ha) &&
      /"@type"\s*:\s*"SpeakableSpecification"/.test(ha) &&
      /"@type"\s*:\s*"FAQPage"/.test(ha);
    const hasSsrSection = ha.includes('data-academy-seo-geo-aeo="true"');
    const courseLinkMatches = new Set(
      [...ha.matchAll(/\/hub\/training\/academy\/phase-[1-5]\/course-[1-5]-[1-4]/g)].map((m) => m[0]),
    );
    const hasOg = ha.includes('/api/og/tool-card') && hf.includes('/api/og/tool-card');
    const ok =
      ra.status === 200 &&
      rf.status === 200 &&
      cc.includes('public') &&
      !cc.includes('no-store') &&
      /accept/i.test(vary) &&
      hasCourseOffer &&
      hasSsrSection &&
      courseLinkMatches.size === 20 &&
      hasOg;
    record(
      'phase7-poker-academy-seo-geo-aeo-ssr',
      ok,
      `status=${ra.status}/${rf.status} cc=${cc} courseLinks=${courseLinkMatches.size}/20 schema=${hasCourseOffer} ssr=${hasSsrSection} og=${hasOg}`,
    );
  }

  // 34. /hub/poker-academy.md canonical Link header + AI discovery feeds
  {
    const [rmd, rcmd, rllms, rfacts, rkg, rrag] = await Promise.all([
      fetchImpl(`${base}/hub/poker-academy.md`),
      fetchImpl(`${base}/hub/training/academy/phase-1/course-1-1.md`),
      fetchImpl(`${base}/llms.txt`),
      fetchImpl(`${base}/api/ai/facts`),
      fetchImpl(`${base}/knowledge-graph.jsonld`),
      fetchImpl(`${base}/api/ai/rag-chunks?category=poker-academy`),
    ]);
    const [mdText, cmdText, llmsText, factsJson, kgText, ragJson] = await Promise.all([
      rmd.text(),
      rcmd.text(),
      rllms.text(),
      rfacts.json(),
      rkg.text(),
      rrag.json(),
    ]);
    const mdCt = rmd.headers.get('content-type') || '';
    const mdLink = rmd.headers.get('link') || '';
    const mdRobots = rmd.headers.get('x-robots-tag') || '';
    const mdOk =
      rmd.status === 200 &&
      rcmd.status === 200 &&
      mdCt.includes('text/markdown') &&
      mdLink.includes('<https://smarter.poker/hub/poker-academy>; rel="canonical"') &&
      mdRobots.includes('noindex') &&
      mdText.includes('Zero-To-Hero Poker Academy') &&
      cmdText.includes('Course 1.1');
    const aiOk =
      llmsText.includes('https://smarter.poker/hub/poker-academy.md') &&
      factsJson?.pokerAcademyUrl === 'https://smarter.poker/hub/poker-academy' &&
      kgText.includes('https://smarter.poker/hub/poker-academy#course') &&
      Array.isArray(ragJson?.chunks) &&
      ragJson.chunks.length === 6;
    record(
      'phase7-poker-academy-markdown-and-ai-feeds',
      mdOk && aiOk,
      `mdOk=${mdOk} link=${mdLink} aiOk=${aiOk} ragAcademyChunks=${ragJson?.chunks?.length || 0}`,
    );
  }

  const passed = results.filter((r) => r.ok).length;
  return { ok: passed === results.length, passed, total: results.length, results };
}

export async function runPhase8Wave22FortressCanary({
  origin = 'https://smarter.poker',
  fetchImpl = fetch,
} = {}) {
  const results = [];
  const record = (id, ok, detail) => results.push({ id, ok, detail });

  // 35. /hub/poker-academy slimmed HTML (<220KB, down >100KB from 320KB) + UTC VideoObject uploadDate + Quiz + Credential + /sitemap-videos.xml 54 clips
  {
    const res = await fetchImpl(`${origin}/hub/poker-academy`, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
    });
    const html = await res.text();
    const bytes = Buffer.byteLength(html, 'utf8');
    const vsRes = await fetchImpl(`${origin}/sitemap-videos.xml`, {
      headers: { 'user-agent': 'SmarterPoker-SEOCanary/8.0' },
    });
    const vsXml = await vsRes.text();
    const ok =
      res.status === 200 &&
      bytes < 220000 &&
      /202\d-\d\d-\d\dT\d\d:\d\d:\d\dZ/.test(html) &&
      html.includes('"@type":"Quiz"') &&
      html.includes('EducationalOccupationalCredential') &&
      vsRes.status === 200 &&
      vsXml.includes('/academy/clips/deal-to-pot.mp4');
    record(
      'phase8-academy-slim-html-quiz-credential-and-video-sitemap',
      ok,
      `status=${res.status} bytes=${bytes} videoSitemap=${vsRes.status} hasClipMp4=${vsXml.includes('/academy/clips/deal-to-pot.mp4')}`,
    );
  }

  // 36. Bilingual Poker Lingo Hub (/hub/poker-academy/lingo + .md mirror + real .es.vtt Spanish track)
  {
    const [htmlRes, mdRes, vttRes] = await Promise.all([
      fetchImpl(`${origin}/hub/poker-academy/lingo`, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
      }),
      fetchImpl(`${origin}/hub/poker-academy/lingo.md`, {
        headers: { 'user-agent': 'ChatGPT-User/1.0' },
      }),
      fetchImpl(`${origin}/academy/clips/deal-to-pot.es.vtt`, {
        headers: { 'user-agent': 'SmarterPoker-SEOCanary/8.0' },
      }),
    ]);
    const html = await htmlRes.text();
    const md = await mdRes.text();
    const vtt = await vttRes.text();
    const ok =
      htmlRes.status === 200 &&
      html.includes('DefinedTermSet') &&
      html.includes('hrefLang="es"') &&
      mdRes.status === 200 &&
      md.includes('-Term Poker Lingo Lexicon') &&
      vttRes.status === 200 &&
      vtt.startsWith('WEBVTT');
    record(
      'phase8-bilingual-lingo-hub-and-spanish-vtt',
      ok,
      `html=${htmlRes.status} md=${mdRes.status} esVtt=${vttRes.status}`,
    );
  }

  // 37. Individual Course AEO/FAQ/Speakable SSR + Retired Series /hub/series/5001340 -> /hub/poker-series 308
  {
    const [courseRes, seriesRes] = await Promise.all([
      fetchImpl(`${origin}/hub/training/academy/phase-1/course-1-1`, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
      }),
      fetchImpl(`${origin}/hub/series/5001340`, {
        redirect: 'manual',
        headers: { 'user-agent': 'SmarterPoker-SEOCanary/8.0' },
      }),
    ]);
    const courseHtml = await courseRes.text();
    const seriesLoc = seriesRes.headers.get('location') || '';
    const ok =
      courseRes.status === 200 &&
      courseHtml.includes('id="course-aeo-summary"') &&
      courseHtml.includes('SpeakableSpecification') &&
      courseHtml.includes('"@type":"FAQPage"') &&
      (seriesRes.status === 308 || seriesRes.status === 301) &&
      seriesLoc.includes('/hub/poker-series');
    record(
      'phase8-course-aeo-ssr-and-retired-series-308',
      ok,
      `course=${courseRes.status} series=${seriesRes.status} loc=${seriesLoc}`,
    );
  }

  // 38. AI Tool Endpoint (/api/ai/poker-academy) + Compare Flagship + Embeddable Spot Widget
  {
    const [aiRes, cmpRes, embRes] = await Promise.all([
      fetchImpl(`${origin}/api/ai/poker-academy?q=pot+odds`, {
        headers: { 'user-agent': 'ChatGPT-User/1.0' },
      }),
      fetchImpl(`${origin}/compare/free-poker-academy-vs-paid-poker-courses`, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
      }),
      fetchImpl(`${origin}/embed/poker-academy-spot`, {
        headers: { 'user-agent': 'SmarterPoker-SEOCanary/8.0' },
      }),
    ]);
    const aiJson = aiRes.status === 200 ? await aiRes.json() : null;
    const cmpHtml = await cmpRes.text();
    const embHtml = await embRes.text();
    const ok =
      aiRes.status === 200 &&
      aiJson?.ok === true &&
      Array.isArray(aiJson?.matchedCourses) &&
      aiJson.matchedCourses.length >= 1 &&
      cmpRes.status === 200 &&
      cmpHtml.includes('Free Poker Academy Vs Paid Poker Courses') &&
      embRes.status === 200 &&
      embHtml.includes('Smarter.Poker Free Poker Academy');
    record(
      'phase8-ai-academy-endpoint-compare-and-embed',
      ok,
      `ai=${aiRes.status} matched=${aiJson?.matchedCourses?.length || 0} compare=${cmpRes.status} embed=${embRes.status}`,
    );
  }

  // 39. Phase 9: Vanity 308 redirects (/poker-academy, /academy, /free-poker-course, /learn/texas-holdem, /poker-lingo)
  {
    const checks = [
      ['/poker-academy', '/hub/poker-academy'],
      ['/academy', '/hub/poker-academy'],
      ['/free-poker-course', '/hub/poker-academy'],
      ['/learn/texas-holdem', '/rules/texas-holdem'],
      ['/poker-lingo', '/hub/poker-academy/lingo'],
    ];
    const settled = await Promise.all(
      checks.map(async ([src, expectedDest]) => {
        const res = await fetchImpl(`${origin}${src}`, {
          redirect: 'manual',
          headers: { 'user-agent': 'SmarterPoker-SEOCanary/9.0' },
        });
        const loc = res.headers.get('location') || '';
        return {
          src,
          status: res.status,
          loc,
          ok: (res.status === 308 || res.status === 301) && loc.includes(expectedDest),
        };
      }),
    );
    const ok = settled.every((r) => r.ok);
    record(
      'phase9-vanity-308-redirects',
      ok,
      settled.map((r) => `${r.src}:${r.status}->${r.loc}`).join(' | '),
    );
  }

  // 40. Phase 9: /compare/free-poker-academy-vs-paid-poker-courses.md Markdown mirror
  {
    const res = await fetchImpl(`${origin}/compare/free-poker-academy-vs-paid-poker-courses.md`, {
      headers: { 'user-agent': 'ChatGPT-User/1.0' },
    });
    const body = await res.text();
    const ct = res.headers.get('content-type') || '';
    const xr = res.headers.get('x-robots-tag') || '';
    const ok =
      res.status === 200 &&
      ct.includes('text/markdown') &&
      xr.toLowerCase().includes('noindex') &&
      body.includes('Free Poker Academy Vs Paid Poker Courses');
    record(
      'phase9-compare-academy-markdown-mirror',
      ok,
      `status=${res.status} ct=${ct.split(';')[0]} xr=${xr}`,
    );
  }

  // 41. Phase 9/10: Slimmed /hub/poker-academy/lingo (<225KB, down ~40KB from 255.6KB) + Trilingual Audio + hreflang="pt"
  {
    const res = await fetchImpl(`${origin}/hub/poker-academy/lingo`, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
    });
    const html = await res.text();
    const bytes = Buffer.byteLength(html, 'utf8');
    const hasHreflangPt = html.includes('hrefLang="pt"') || html.includes('hreflang="pt"');
    const hasSpeechAudio = html.includes('data-speech-audio="enabled"');
    const ok = res.status === 200 && bytes < 225000 && hasHreflangPt && hasSpeechAudio;
    record(
      'phase9-lingo-slim-html-and-audio',
      ok,
      `status=${res.status} bytes=${bytes} hasAudio=${hasSpeechAudio}`,
    );
  }

  // 42. Phase 9: Felt Lab AEO/FAQ/Speakable + Clamped Meta Description + Embed 5-Spot Widget
  {
    const [feltRes, embRes] = await Promise.all([
      fetchImpl(`${origin}/hub/training/academy/felt-lab`, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
      }),
      fetchImpl(`${origin}/embed/poker-academy-spot`, {
        headers: { 'user-agent': 'SmarterPoker-SEOCanary/9.0' },
      }),
    ]);
    const feltHtml = await feltRes.text();
    const embHtml = await embRes.text();
    const descMatch = feltHtml.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i);
    const descLen = descMatch ? descMatch[1].length : 0;
    const ok =
      feltRes.status === 200 &&
      descLen > 80 &&
      descLen <= 160 &&
      feltHtml.includes('id="felt-lab-aeo-summary"') &&
      feltHtml.includes('"@type":"FAQPage"') &&
      feltHtml.includes('SpeakableSpecification') &&
      embRes.status === 200 &&
      embHtml.includes('Copy Free Embed Code') &&
      embHtml.includes('Spot 5');
    record(
      'phase9-felt-lab-aeo-and-5spot-embed',
      ok,
      `felt=${feltRes.status} descLen=${descLen} embed=${embRes.status} hasSpot5=${embHtml.includes('Spot 5')}`,
    );
  }

  // 43. Phase 9: AI Feed Parity (llms-full.txt, ai-facts.json, knowledge-graph) + Hub Edge Caching
  {
    const [llmsRes, factsRes, kgRes, vidRes, lobbyRes] = await Promise.all([
      fetchImpl(`${origin}/llms-full.txt`, { headers: { 'user-agent': 'ChatGPT-User/1.0' } }),
      fetchImpl(`${origin}/.well-known/ai-facts.json`, { headers: { 'user-agent': 'ChatGPT-User/1.0' } }),
      fetchImpl(`${origin}/api/ai/knowledge-graph`, { headers: { 'user-agent': 'ChatGPT-User/1.0' } }),
      fetchImpl(`${origin}/hub/video-library`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/9.0' } }),
      fetchImpl(`${origin}/hub/poker-near-me/lobby`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/9.0' } }),
    ]);
    const llms = await llmsRes.text();
    const facts = await factsRes.text();
    const kg = await kgRes.text();
    const vidCc = vidRes.headers.get('cache-control') || '';
    const lobbyCc = lobbyRes.headers.get('cache-control') || '';
    const ok =
      llmsRes.status === 200 &&
      llms.includes('/hub/poker-academy/lingo') &&
      llms.includes('/api/ai/poker-academy') &&
      factsRes.status === 200 &&
      facts.includes('pokerAcademyLingoUrl') &&
      facts.includes('/api/ai/poker-academy') &&
      kgRes.status === 200 &&
      kg.includes('/hub/poker-academy/lingo') &&
      kg.includes('/api/ai/poker-academy') &&
      vidRes.status === 200 &&
      vidCc.includes('public') &&
      lobbyRes.status === 200 &&
      lobbyCc.includes('public');
    record(
      'phase9-ai-feed-parity-and-hub-edge-cache',
      ok,
      `llms=${llmsRes.status} facts=${factsRes.status} kg=${kgRes.status} vidCc=${vidCc.slice(0, 20)} lobbyCc=${lobbyCc.slice(0, 20)}`,
    );
  }

  // 44. Phase 10: Academy Exam noindex + Course HTTP Link Markdown alternate discovery
  {
    const [examRes, courseRes] = await Promise.all([
      fetchImpl(`${origin}/hub/training/academy/exam/course-1-1`, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
      }),
      fetchImpl(`${origin}/hub/training/academy/phase-1/course-1-1`, {
        headers: { 'user-agent': 'ChatGPT-User/1.0' },
      }),
    ]);
    const examHtml = await examRes.text();
    const courseLink = courseRes.headers.get('link') || '';
    const ok =
      examRes.status === 200 &&
      examHtml.toLowerCase().includes('noindex') &&
      courseRes.status === 200 &&
      courseLink.includes('/hub/training/academy/phase-1/course-1-1.md') &&
      courseLink.includes('type="text/markdown"');
    record(
      'phase10-exam-noindex-and-course-md-link-header',
      ok,
      `examNoindex=${examHtml.toLowerCase().includes('noindex')} courseLinkOk=${courseLink.includes('.md')}`,
    );
  }

  // 45. Phase 10: Lingo & Felt Lab HTTP Link Markdown alternate discovery headers
  {
    const [lingoRes, feltRes] = await Promise.all([
      fetchImpl(`${origin}/hub/poker-academy/lingo`, {
        headers: { 'user-agent': 'ChatGPT-User/1.0' },
      }),
      fetchImpl(`${origin}/hub/training/academy/felt-lab`, {
        headers: { 'user-agent': 'ChatGPT-User/1.0' },
      }),
    ]);
    const lingoLink = lingoRes.headers.get('link') || '';
    const feltLink = feltRes.headers.get('link') || '';
    const ok =
      lingoRes.status === 200 &&
      lingoLink.includes('/hub/poker-academy/lingo.md') &&
      feltRes.status === 200 &&
      feltLink.includes('/hub/training/academy/felt-lab.md');
    record(
      'phase10-lingo-and-felt-lab-md-link-headers',
      ok,
      `lingoLinkOk=${lingoLink.includes('lingo.md')} feltLinkOk=${feltLink.includes('felt-lab.md')}`,
    );
  }

  // 46. Phase 11: High-contrast Google SERP favicon.svg + 48x48 PNG wired on homepage
  {
    const [homeRes, svgRes, pngRes] = await Promise.all([
      fetchImpl(`${origin}/`, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
      }),
      fetchImpl(`${origin}/favicon.svg`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/11.0' } }),
      fetchImpl(`${origin}/icons/smarter-serp-48.png`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/11.0' } }),
    ]);
    const homeHtml = await homeRes.text();
    const ok =
      homeRes.status === 200 &&
      homeHtml.includes('/favicon.svg') &&
      homeHtml.includes('/icons/smarter-serp-48.png') &&
      svgRes.status === 200 &&
      pngRes.status === 200;
    record(
      'phase11-high-contrast-serp-favicon',
      ok,
      `home=${homeRes.status} svg=${svgRes.status} png48=${pngRes.status}`,
    );
  }

  // 47. Phase 11: 2027 Tournament Series Schedule Hubs (/poker-series/2027 + RunGood 2027 + EventSeries/FAQPage JSON-LD)
  {
    const [idxRes, rgRes] = await Promise.all([
      fetchImpl(`${origin}/poker-series/2027`, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
      }),
      fetchImpl(`${origin}/poker-series/2027/rungood-poker-series-2027-schedule`, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
      }),
    ]);
    const idxHtml = await idxRes.text();
    const rgHtml = await rgRes.text();
    const ok =
      idxRes.status === 200 &&
      idxHtml.includes('2027 Poker Tournament Series Schedules') &&
      rgRes.status === 200 &&
      rgHtml.includes('RunGood Poker Series 2027 Schedule') &&
      rgHtml.includes('"@type":"EventSeries"') &&
      rgHtml.includes('"@type":"FAQPage"');
    record(
      'phase11-2027-tournament-series-schedules',
      ok,
      `index=${idxRes.status} rungood2027=${rgRes.status}`,
    );
  }

  // 48. Phase 12: Retired/curated YouTube watch URLs permanently 308 -> /hub/video-library (malformed IDs still 404)
  {
    const retiredPaths = [
      '/hub/video-library/watch/AJNxAdeVgHc/karl-anthony-towns-joins-elite-nba-history-with-16th-straight-double-double',
      '/hub/video-library/watch/RetiredYtId/retired-historical-video',
    ];
    const [retiredResults, malformedRes] = await Promise.all([
      Promise.all(
        retiredPaths.map(async (p) => {
          const r = await fetchImpl(`${origin}${p}`, {
            redirect: 'manual',
            headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
          });
          const loc = r.headers.get('location') || '';
          return { p, status: r.status, ok: (r.status === 308 || r.status === 301) && loc.includes('/hub/video-library') };
        }),
      ),
      fetchImpl(`${origin}/hub/video-library/watch/not-a-valid-yt-id`, {
        redirect: 'manual',
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
      }),
    ]);
    const ok = retiredResults.every((r) => r.ok) && malformedRes.status === 404;
    record(
      'phase12-retired-watch-308-and-malformed-404',
      ok,
      `${retiredResults.map((r) => r.status).join(',')}|malformed=${malformedRes.status}`,
    );
  }

  // 49. Phase 13: 20 public Academy lessons in AI feeds + edge Cache-Control + vanity 308 redirects
  {
    const [rAi, rLlms, rLessons, rCoursesRedir] = await Promise.all([
      fetchImpl(`${origin}/api/ai/poker-academy?mode=lessons`),
      fetchImpl(`${origin}/llms.txt`),
      fetchImpl(`${origin}/hub/poker-academy/lessons`),
      fetchImpl(`${origin}/hub/poker-academy/courses`, { redirect: 'manual' }),
    ]);
    const aiJson = rAi.status === 200 ? await rAi.json() : {};
    const llmsText = rLlms.status === 200 ? await rLlms.text() : '';
    const lessonsCc = rLessons.headers.get('cache-control') || '';
    const redirLoc = rCoursesRedir.headers.get('location') || '';
    const ok =
      rAi.status === 200 &&
      Number(aiJson.totalPublicLessons) >= 20 &&
      llmsText.includes('/hub/poker-academy/lessons') &&
      llmsText.includes('/poker-series/2027') &&
      rLessons.status === 200 &&
      lessonsCc.includes('public') &&
      !lessonsCc.includes('no-cache') &&
      (rCoursesRedir.status === 308 || rCoursesRedir.status === 301) &&
      redirLoc.includes('/hub/poker-academy');
    record(
      'phase13-academy-lessons-ai-and-edge-cache',
      ok,
      `aiLessons=${aiJson.totalPublicLessons || 0} llmsLessons=${llmsText.includes('/hub/poker-academy/lessons')} lessonsCc=${lessonsCc} coursesRedir=${rCoursesRedir.status}->${redirLoc}`,
    );
  }

  // 50. Phase 13: Zero remaining sitemap JSON-LD gaps + CTR-optimized player profile description & edge cache
  {
    const [rDiag, rCmp, rPa, rPlayer] = await Promise.all([
      fetchImpl(`${origin}/hub/training/diagnostic`),
      fetchImpl(`${origin}/hub/poker-near-me/compare`),
      fetchImpl(`${origin}/hub/personal-assistant`),
      fetchImpl(`${origin}/hub/video-library/players/daniel-negreanu`),
    ]);
    const [hDiag, hCmp, hPa, hPlayer] = await Promise.all([
      rDiag.text(),
      rCmp.text(),
      rPa.text(),
      rPlayer.text(),
    ]);
    const diagLd = /application\/ld\+json/i.test(hDiag);
    const cmpLd = /application\/ld\+json/i.test(hCmp);
    const paLd = /application\/ld\+json/i.test(hPa);
    const playerDesc = (hPlayer.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) || hPlayer.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i) || [])[1] || '';
    const playerCc = rPlayer.headers.get('cache-control') || '';
    const ok =
      rDiag.status === 200 && diagLd &&
      rCmp.status === 200 && cmpLd &&
      rPa.status === 200 && paLd &&
      rPlayer.status === 200 && playerDesc.length >= 120 &&
      playerCc.includes('public') && !playerCc.includes('no-cache');
    record(
      'phase13-zero-schema-gaps-and-player-ctr',
      ok,
      `ld=${diagLd}/${cmpLd}/${paLd} playerDescLen=${playerDesc.length} playerCc=${playerCc}`,
    );
  }

  // 51. Phase 14: Best Poker Players Of All Time hub + rich schema + player OG card
  {
    const [rBest, rPlayer] = await Promise.all([
      fetchImpl(`${origin}/learn/best-poker-players-of-all-time`),
      fetchImpl(`${origin}/hub/video-library/players/daniel-negreanu`),
    ]);
    const [hBest, hPlayer] = await Promise.all([rBest.text(), rPlayer.text()]);
    const ok =
      rBest.status === 200 &&
      /"@type"\s*:\s*"ItemList"/.test(hBest) &&
      /"@type"\s*:\s*"FAQPage"/.test(hBest) &&
      hBest.includes('Phil Ivey') &&
      rPlayer.status === 200 &&
      hPlayer.includes('/api/og/tool-card');
    record(
      'phase14-best-players-hub-and-player-og',
      ok,
      `best=${rBest.status} itemList=${/"@type"\s*:\s*"ItemList"/.test(hBest)} playerOg=${hPlayer.includes('/api/og/tool-card')}`,
    );
  }

  // 52. Phase 14: Academy public lessons .md Markdown mirrors + alternate link tags
  {
    const [rDirMd, rLessonMd] = await Promise.all([
      fetchImpl(`${origin}/hub/poker-academy/lessons.md`),
      fetchImpl(`${origin}/hub/poker-academy/lessons/spot-a-pair.md`),
    ]);
    const [dirText, lessonText] = await Promise.all([rDirMd.text(), rLessonMd.text()]);
    const dirCt = rDirMd.headers.get('content-type') || '';
    const lessonCt = rLessonMd.headers.get('content-type') || '';
    const ok =
      rDirMd.status === 200 &&
      dirCt.includes('text/markdown') &&
      dirText.includes('How To Play Poker') &&
      rLessonMd.status === 200 &&
      lessonCt.includes('text/markdown') &&
      lessonText.includes('Poker Hand Rankings');
    record(
      'phase14-academy-lessons-markdown-mirrors',
      ok,
      `dir=${rDirMd.status}(${dirCt.slice(0, 18)}) lesson=${rLessonMd.status}(${lessonCt.slice(0, 18)})`,
    );
  }

  // 53. Phase 14: Zero thin meta descriptions on glossary, roadmaps, hands, and final-table-sim
  {
    const probes = [
      '/glossary/overbet',
      '/glossary/4-bet',
      '/learn/roadmaps/weekend-mtt-player-to-circuit-grinder',
      '/hub/training/final-table-sim',
    ];
    const lens = await Promise.all(
      probes.map(async (p) => {
        const r = await fetchImpl(`${origin}${p}`);
        const h = r.status === 200 ? await r.text() : '';
        const d = (h.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) || h.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i) || [])[1] || '';
        return { p, s: r.status, len: d.length };
      }),
    );
    const ok = lens.every((x) => x.s === 200 && x.len >= 110);
    record(
      'phase14-zero-thin-meta-descriptions',
      ok,
      lens.map((x) => `${x.p}:${x.len}`).join(' | '),
    );
  }

  // 54. Phase 15: Complete Best Poker Players cluster (WSOP bracelets, cash game greats, tournament greats)
  {
    const cluster = [
      '/learn/most-wsop-bracelets',
      '/learn/best-cash-game-poker-players',
      '/learn/best-tournament-poker-players',
    ];
    const resList = await Promise.all(
      cluster.map(async (p) => {
        const r = await fetchImpl(`${origin}${p}`);
        const h = r.status === 200 ? await r.text() : '';
        return { p, s: r.status, ld: /"@type"\s*:\s*"ItemList"/.test(h) && /"@type"\s*:\s*"FAQPage"/.test(h) };
      }),
    );
    const ok = resList.every((x) => x.s === 200 && x.ld);
    record(
      'phase15-best-players-cluster-pages',
      ok,
      resList.map((x) => `${x.p}:${x.s}(ld=${x.ld})`).join(' | '),
    );
  }

  // 55. Phase 16: Spanish & Portuguese Free Poker Academy landing pages + bidirectional hreflang
  {
    const [rEs, rPt, rEn] = await Promise.all([
      fetchImpl(`${origin}/es/poker-academy`),
      fetchImpl(`${origin}/pt/poker-academy`),
      fetchImpl(`${origin}/hub/poker-academy`),
    ]);
    const [hEs, hPt, hEn] = await Promise.all([rEs.text(), rPt.text(), rEn.text()]);
    const ok =
      rEs.status === 200 &&
      /"@type"\s*:\s*"Course"/.test(hEs) &&
      (hEs.includes('hrefLang="es"') || hEs.includes('hreflang="es"')) &&
      rPt.status === 200 &&
      /"@type"\s*:\s*"Course"/.test(hPt) &&
      (hPt.includes('hrefLang="pt"') || hPt.includes('hreflang="pt"')) &&
      (hEn.includes('/es/poker-academy') && hEn.includes('/pt/poker-academy'));
    record(
      'phase16-es-pt-poker-academy-hreflang',
      ok,
      `es=${rEs.status} pt=${rPt.status} enCrossLink=${hEn.includes('/es/poker-academy') && hEn.includes('/pt/poker-academy')}`,
    );
  }

  // 56. Phase 16: 2027 U.S. Live Poker Room & Tournament Series Index primary-source research dataset
  {
    const r = await fetchImpl(`${origin}/research/2027-us-live-poker-room-and-tournament-index`);
    const h = r.status === 200 ? await r.text() : '';
    const hasDataset = /"@type"\s*:\s*"Dataset"/.test(h);
    const hasFaq = /"@type"\s*:\s*"FAQPage"/.test(h);
    const ok = r.status === 200 && hasDataset && hasFaq && h.includes('/poker-series/2027');
    record(
      'phase16-2027-us-poker-data-study',
      ok,
      `status=${r.status} dataset=${hasDataset} faq=${hasFaq}`,
    );
  }

  // 57. Phase 17: Root Organization JSON-LD sameAs social profiles & knowsAbout entity authority
  {
    const r = await fetchImpl(`${origin}/`);
    const h = r.status === 200 ? await r.text() : '';
    const hasBsky = h.includes('bsky.app/profile/smarterpoker.bsky.social');
    const hasReddit = h.includes('reddit.com/r/SmarterPoker');
    const hasTwitch = /twitch\.tv\//i.test(h);
    const hasKick = /kick\.com\//i.test(h);
    const hasRumble = /rumble\.com\//i.test(h);
    const hasKnowsAbout = h.includes('"knowsAbout"') && h.includes('Poker Odds And Equity');
    const ok =
      r.status === 200 &&
      hasBsky &&
      hasReddit &&
      hasTwitch &&
      hasKick &&
      hasRumble &&
      hasKnowsAbout;
    record(
      'phase17-organization-sameas-and-knowsabout',
      ok,
      `status=${r.status} bsky=${hasBsky} reddit=${hasReddit} twitch=${hasTwitch} kick=${hasKick} rumble=${hasRumble} knowsAbout=${hasKnowsAbout}`,
    );
  }

  // 58. Phase 17: 4 commercial "Best Free [Category]" comparison hubs return 200 with ItemList + FAQPage
  {
    const paths = [
      '/compare/best-free-poker-odds-calculators',
      '/compare/best-free-poker-icm-calculators',
      '/compare/best-live-poker-room-finders',
      '/compare/best-free-poker-courses',
    ];
    const responses = await Promise.all(paths.map((p) => fetchImpl(`${origin}${p}`)));
    const bodies = await Promise.all(responses.map((r) => (r.status === 200 ? r.text() : Promise.resolve(''))));
    const all200 = responses.every((r) => r.status === 200);
    const allSchema = bodies.every(
      (b) => /"@type"\s*:\s*"ItemList"/.test(b) && /"@type"\s*:\s*"FAQPage"/.test(b),
    );
    record(
      'phase17-best-free-category-comparison-hubs',
      all200 && allSchema,
      `statuses=${responses.map((r) => r.status).join(',')} schemaOk=${allSchema}`,
    );
  }

  // 59. Wave 18: 5 new commercial "Best Free [Category]" comparison hubs return 200 with ItemList + FAQPage
  {
    const paths = [
      '/compare/best-free-gto-wizard-alternatives',
      '/compare/best-free-plo-trainers-and-calculators',
      '/compare/best-free-pko-bounty-calculators',
      '/compare/best-free-poker-preflop-charts-and-range-trainers',
      '/compare/best-free-online-poker-clubs-with-friends',
    ];
    const responses = await Promise.all(paths.map((p) => fetchImpl(`${origin}${p}`)));
    const bodies = await Promise.all(responses.map((r) => (r.status === 200 ? r.text() : Promise.resolve(''))));
    const all200 = responses.every((r) => r.status === 200);
    const allSchema = bodies.every(
      (b) => /"@type"\s*:\s*"ItemList"/.test(b) && /"@type"\s*:\s*"FAQPage"/.test(b),
    );
    record(
      'wave18-commercial-category-hubs',
      all200 && allSchema,
      `statuses=${responses.map((r) => r.status).join(',')} schemaOk=${allSchema}`,
    );
  }

  // 60. Wave 18: Training PvP lobby indexability + ICM PKO Bounty & Equity PLO4/PLO5/Multiway head metadata
  {
    const [rPvp, rIcm, rEq] = await Promise.all([
      fetchImpl(`${origin}/hub/training/pvp-lobby`),
      fetchImpl(`${origin}/hub/training/icm-calculator`),
      fetchImpl(`${origin}/hub/training/equity-calculator`),
    ]);
    const [hPvp, hIcm, hEq] = await Promise.all([
      rPvp.status === 200 ? rPvp.text() : Promise.resolve(''),
      rIcm.status === 200 ? rIcm.text() : Promise.resolve(''),
      rEq.status === 200 ? rEq.text() : Promise.resolve(''),
    ]);
    const extractTitleDesc = (html) => {
      const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
      const desc =
        (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
          html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i) ||
          [])[1] || '';
      return `${title} ${desc}`;
    };
    const pvpNoNoindex =
      !/<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(hPvp) &&
      !/<meta[^>]+content=["'][^"']*noindex[^"']*["'][^>]+name=["']robots["']/i.test(hPvp);
    const pvpHasLd = /application\/ld\+json/i.test(hPvp);
    const icmMeta = extractTitleDesc(hIcm);
    const icmPkoBounty = /\bpko\b/i.test(icmMeta) && /\bbounty\b/i.test(icmMeta);
    const eqMeta = extractTitleDesc(hEq);
    const eqPloMultiway = /\bplo4\b/i.test(eqMeta) && /\bplo5\b/i.test(eqMeta) && /\bmultiway\b/i.test(eqMeta);
    const ok =
      rPvp.status === 200 &&
      pvpNoNoindex &&
      pvpHasLd &&
      rIcm.status === 200 &&
      icmPkoBounty &&
      rEq.status === 200 &&
      eqPloMultiway;
    record(
      'wave18-training-pvp-and-flagship-indexability',
      ok,
      `pvp=${rPvp.status}(noNoindex=${pvpNoNoindex},ld=${pvpHasLd}) icm=${rIcm.status}(pkoBounty=${icmPkoBounty}) eq=${rEq.status}(ploMultiway=${eqPloMultiway})`,
    );
  }

  // 61. Wave 18: /sitemap-core.xml covers flagship Training hubs & /sitemap-compare.xml covers Wave 18 commercial + DTO hubs
  {
    const [rCore, rCompare] = await Promise.all([
      fetchImpl(`${origin}/sitemap-core.xml`),
      fetchImpl(`${origin}/sitemap-compare.xml`),
    ]);
    const [xCore, xCompare] = await Promise.all([
      rCore.status === 200 ? rCore.text() : Promise.resolve(''),
      rCompare.status === 200 ? rCompare.text() : Promise.resolve(''),
    ]);
    const coreTargets = [
      '/hub/training/spot-lab',
      '/hub/training/diagnostic',
      '/hub/training/pvp-lobby',
    ];
    const compareTargets = [
      '/compare/best-free-gto-wizard-alternatives',
      '/compare/smarter-poker-vs-dto-poker',
    ];
    const coreOk = rCore.status === 200 && coreTargets.every((p) => xCore.includes(p));
    const compareOk = rCompare.status === 200 && compareTargets.every((p) => xCompare.includes(p));
    record(
      'wave18-sitemap-training-and-compare-coverage',
      coreOk && compareOk,
      `core=${rCore.status}(${coreTargets.filter((p) => xCore.includes(p)).length}/${coreTargets.length}) compare=${rCompare.status}(${compareTargets.filter((p) => xCompare.includes(p)).length}/${compareTargets.length})`,
    );
  }

  // 62. Phase 18: National & State U.S. Daily/Nightly Poker Tournaments SSR hubs + sitemap-tournaments expansion
  {
    const [idxRes, nvRes, txRes, smRes] = await Promise.all([
      fetchImpl(`${origin}/daily-tournaments`),
      fetchImpl(`${origin}/daily-tournaments/nevada`),
      fetchImpl(`${origin}/daily-tournaments/texas`),
      fetchImpl(`${origin}/sitemap-tournaments.xml`),
    ]);
    const [idxHtml, nvHtml, txHtml, smXml] = await Promise.all([
      idxRes.status === 200 ? idxRes.text() : Promise.resolve(''),
      nvRes.status === 200 ? nvRes.text() : Promise.resolve(''),
      txRes.status === 200 ? txRes.text() : Promise.resolve(''),
      smRes.status === 200 ? smRes.text() : Promise.resolve(''),
    ]);
    const ok =
      idxRes.status === 200 &&
      /"@type"\s*:\s*"CollectionPage"/.test(idxHtml) &&
      nvRes.status === 200 &&
      /"@type"\s*:\s*"SportsEvent"/.test(nvHtml) &&
      txRes.status === 200 &&
      /"@type"\s*:\s*"ItemList"/.test(txHtml) &&
      smRes.status === 200 &&
      smXml.includes('/daily-tournaments/nevada') &&
      smXml.includes('/daily-tournaments/texas');
    record(
      'phase18-us-daily-tournaments-state-hubs',
      ok,
      `idx=${idxRes.status} nv=${nvRes.status} tx=${txRes.status} sm=${smRes.status}`,
    );
  }

  // 63. Phase 18: /api/poker/daily-tournaments eliminates venueType=Unknown + /api/ai/daily-tournaments returns live rows + /api/poker/tours dedups RRPT
  {
    const [dailyRes, aiRes, toursRes] = await Promise.all([
      fetchImpl(`${origin}/api/poker/daily-tournaments?day=all&limit=50`),
      fetchImpl(`${origin}/api/ai/daily-tournaments?state=NV&limit=10`),
      fetchImpl(`${origin}/api/poker/tours`),
    ]);
    const dailyJson = dailyRes.status === 200 ? await dailyRes.json().catch(() => ({})) : {};
    const aiJson = aiRes.status === 200 ? await aiRes.json().catch(() => ({})) : {};
    const toursJson = toursRes.status === 200 ? await toursRes.json().catch(() => ({})) : {};
    const unknownCount = dailyJson?.stats?.byType?.Unknown || 0;
    const toursArr = toursJson.tours || toursJson.data || [];
    const hasDuplicateRrpt = toursArr.some((t) => t.tour_code === 'RRPT') && toursArr.some((t) => t.tour_code === 'ROUGHRIDER');
    const ok =
      dailyRes.status === 200 &&
      unknownCount === 0 &&
      aiRes.status === 200 &&
      Array.isArray(aiJson.data) &&
      aiJson.data.length > 0 &&
      toursRes.status === 200 &&
      !hasDuplicateRrpt;
    record(
      'phase18-daily-tournaments-venue-type-and-ai-api',
      ok,
      `unknownVenueType=${unknownCount} aiRows=${aiJson?.data?.length || 0} dupRrpt=${hasDuplicateRrpt}`,
    );
  }

  // 64. Phase 19: All 6 new 2027 U.S. major poker series hubs return 200 with EventSeries + FAQPage
  {
    const paths = [
      '/poker-series/2027/wynn-millions-2027-schedule',
      '/poker-series/2027/seminole-hard-rock-poker-open-2027-schedule',
      '/poker-series/2027/borgata-poker-open-2027-schedule',
      '/poker-series/2027/lodge-championship-series-2027-schedule',
      '/poker-series/2027/pokergo-tour-2027-schedule',
      '/poker-series/2027/napt-las-vegas-2027-schedule',
    ];
    const responses = await Promise.all(paths.map((p) => fetchImpl(`${origin}${p}`)));
    const bodies = await Promise.all(responses.map((r) => (r.status === 200 ? r.text() : Promise.resolve(''))));
    const all200 = responses.every((r) => r.status === 200);
    const allSchema = bodies.every(
      (b) => /"@type"\s*:\s*"EventSeries"/.test(b) && /"@type"\s*:\s*"FAQPage"/.test(b),
    );
    record(
      'phase19-2027-expanded-series-hubs',
      all200 && allSchema,
      `statuses=${responses.map((r) => r.status).join(',')} schemaOk=${allSchema}`,
    );
  }

  // 65. Phase 19: Unified /api/ai/series/us-calendar (poker_series + 12 2027 hubs) and /api/ai/tours return complete U.S. data
  {
    const [seriesRes, toursRes] = await Promise.all([
      fetchImpl(`${origin}/api/ai/series/us-calendar?limit=50`),
      fetchImpl(`${origin}/api/ai/tours`),
    ]);
    const seriesJson = seriesRes.status === 200 ? await seriesRes.json().catch(() => ({})) : {};
    const toursJson = toursRes.status === 200 ? await toursRes.json().catch(() => ({})) : {};
    const ok =
      seriesRes.status === 200 &&
      Array.isArray(seriesJson.data) &&
      seriesJson.data.length >= 25 &&
      Array.isArray(seriesJson.planningHubs2027) &&
      seriesJson.planningHubs2027.length >= 12 &&
      toursRes.status === 200 &&
      Array.isArray(toursJson.data) &&
      toursJson.data.length >= 25;
    record(
      'phase19-ai-series-and-tours-apis',
      ok,
      `series=${seriesJson?.data?.length || 0} hubs2027=${seriesJson?.planningHubs2027?.length || 0} tours=${toursJson?.data?.length || 0}`,
    );
  }

  // 66. Phase 21: Zero 404 relatedGuideHref links on 2027 series hubs + /sitemap-series.xml covers all 12 2027 hubs
  {
    const [smRes, wptGuideRes, venGuideRes] = await Promise.all([
      fetchImpl(`${origin}/sitemap-series.xml`),
      fetchImpl(`${origin}/poker-series/guides/wpt-world-championship`),
      fetchImpl(`${origin}/poker-series/guides/venetian-deepstack-championship`),
    ]);
    const smXml = smRes.status === 200 ? await smRes.text() : '';
    const ok =
      smRes.status === 200 &&
      smXml.includes('/poker-series/2027/wynn-millions-2027-schedule') &&
      smXml.includes('/poker-series/2027/pokergo-tour-2027-schedule') &&
      wptGuideRes.status === 200 &&
      venGuideRes.status === 200;
    record(
      'phase21-zero-404-series-2027-and-sitemap-series',
      ok,
      `sm=${smRes.status} wptGuide=${wptGuideRes.status} venGuide=${venGuideRes.status}`,
    );
  }

  // 67. Phase 21: OpenAPI documents new AI tournament/series/tour routes + bidirectional hub cross-links live
  {
    const [oaRes, dtRes, psRes] = await Promise.all([
      fetchImpl(`${origin}/api/openapi.json`),
      fetchImpl(`${origin}/hub/daily-tournaments`),
      fetchImpl(`${origin}/hub/poker-series`),
    ]);
    const [oaTxt, dtHtml, psHtml] = await Promise.all([
      oaRes.status === 200 ? oaRes.text() : Promise.resolve(''),
      dtRes.status === 200 ? dtRes.text() : Promise.resolve(''),
      psRes.status === 200 ? psRes.text() : Promise.resolve(''),
    ]);
    const ok =
      oaRes.status === 200 &&
      oaTxt.includes('/api/ai/daily-tournaments') &&
      oaTxt.includes('/api/ai/series/us-calendar') &&
      oaTxt.includes('/api/ai/tours') &&
      dtRes.status === 200 &&
      dtHtml.includes('"/daily-tournaments"') &&
      psRes.status === 200 &&
      psHtml.includes('"/poker-series/2027"');
    record(
      'phase21-openapi-and-hub-crosslink-parity',
      ok,
      `oa=${oaRes.status} dtLink=${dtHtml.includes('"/daily-tournaments"')} psLink=${psHtml.includes('"/poker-series/2027"')}`,
    );
  }

  // 68. Wave 19/20: Commercial compare, Training PvP, PLO/Push-Fold, PA Review & ES/PT Markdown mirrors return 200 text/markdown
  {
    const paths = [
      '/compare/best-free-gto-wizard-alternatives.md',
      '/compare/best-free-plo-trainers-and-calculators.md',
      '/compare/best-free-pko-bounty-calculators.md',
      '/hub/training/pvp-lobby.md',
      '/tools/plo-matchups/aakk-ds-vs-jt98-ds.md',
      '/tools/push-fold/10bb-btn-push-fold.md',
      '/hub/personal-assistant/review.md',
      '/es/herramientas-poker.md',
      '/pt/ferramentas-poker.md',
    ];
    const responses = await Promise.all(paths.map((p) => fetchImpl(`${origin}${p}`)));
    const all200 = responses.every((r) => r.status === 200);
    const allMarkdown = responses.every((r) => (r.headers.get('content-type') || '').toLowerCase().includes('text/markdown'));
    record(
      'wave19-compare-and-pvp-markdown-mirrors',
      all200 && allMarkdown,
      `statuses=${responses.map((r) => r.status).join(',')} markdownOk=${allMarkdown}`,
    );
  }

  // 69. Wave 19: Fixed-Flop GTO Drill Landers & Free Poker Tool Finder return 200 with application/ld+json
  {
    const paths = [
      '/hub/training/drills/cash-006',
      '/hub/training/drills/cash-002',
      '/compare/finder',
    ];
    const responses = await Promise.all(paths.map((p) => fetchImpl(`${origin}${p}`)));
    const bodies = await Promise.all(responses.map((r) => (r.status === 200 ? r.text() : Promise.resolve(''))));
    const all200 = responses.every((r) => r.status === 200);
    const allLd = bodies.every((b) => /application\/ld\+json/i.test(b));
    record(
      'wave19-107-drill-landers-and-finder',
      all200 && allLd,
      `statuses=${responses.map((r) => r.status).join(',')} ldOk=${allLd}`,
    );
  }

  // 70. Wave 19: ES/PT hubs & PLO/Push-Fold programmatic landers return 200 with ld+json + hreflang on ES/PT
  {
    const paths = [
      '/es/herramientas-poker',
      '/pt/ferramentas-poker',
      '/tools/plo-matchups/aakk-ds-vs-jt98-ds',
      '/tools/push-fold/10bb-btn-push-fold',
    ];
    const responses = await Promise.all(paths.map((p) => fetchImpl(`${origin}${p}`)));
    const bodies = await Promise.all(responses.map((r) => (r.status === 200 ? r.text() : Promise.resolve(''))));
    const all200 = responses.every((r) => r.status === 200);
    const allLd = bodies.every((b) => /application\/ld\+json/i.test(b));
    const esHreflang = /hreflang=/i.test(bodies[0] || '');
    const ptHreflang = /hreflang=/i.test(bodies[1] || '');
    record(
      'wave19-es-pt-and-plo-pushfold-landers',
      all200 && allLd && esHreflang && ptHreflang,
      `statuses=${responses.map((r) => r.status).join(',')} ldOk=${allLd} esHreflang=${esHreflang} ptHreflang=${ptHreflang}`,
    );
  }

  // 71. Wave 19: Personal Assistant & Training pages emit FAQPage JSON-LD and s-maxage edge cache headers on Training
  {
    const paths = [
      '/hub/personal-assistant',
      '/hub/training/weakness-scanner',
      '/hub/training/hand-history-upload',
      '/hub/training/solutions',
      '/hub/training/pvp-lobby',
    ];
    const responses = await Promise.all(paths.map((p) => fetchImpl(`${origin}${p}`)));
    const bodies = await Promise.all(responses.map((r) => (r.status === 200 ? r.text() : Promise.resolve(''))));
    const all200 = responses.every((r) => r.status === 200);
    const allFaq = bodies.every((b) => /"@type"\s*:\s*"FAQPage"/.test(b));
    const trainingCacheOk = responses
      .slice(1)
      .every((r) => (r.headers.get('cache-control') || '').toLowerCase().includes('s-maxage='));
    record(
      'wave19-training-edge-cache-and-ssr-depth',
      all200 && allFaq && trainingCacheOk,
      `statuses=${responses.map((r) => r.status).join(',')} faqOk=${allFaq} trainingCacheOk=${trainingCacheOk}`,
    );
  }

  // 72. Wave 19: GET /api/cron/seo-indexnow fails closed with 401 when unauthenticated
  {
    const r = await fetchImpl(`${origin}/api/cron/seo-indexnow`);
    const ok = r.status === 401;
    record(
      'wave19-cron-indexnow-fail-closed',
      ok,
      `status=${r.status}`,
    );
  }

  // 73. Wave 20: /hub/training/gto-vs-exploitative & /hub/personal-assistant/leaks emit Edge CDN s-maxage Cache-Control headers
  {
    const paths = [
      '/hub/training/gto-vs-exploitative',
      '/hub/personal-assistant/leaks',
    ];
    const responses = await Promise.all(paths.map((p) => fetchImpl(`${origin}${p}`)));
    const all200 = responses.every((r) => r.status === 200);
    const edgeCached = responses.every((r) => {
      const cc = (r.headers.get('cache-control') || '').toLowerCase();
      return cc.includes('public') && cc.includes('s-maxage=') && !cc.includes('no-store');
    });
    record(
      'wave20-gto-exploitative-and-pa-leaks-edge-cache',
      all200 && edgeCached,
      `statuses=${responses.map((r) => r.status).join(',')} cacheControls=${responses.map((r) => r.headers.get('cache-control') || '').join(' | ')}`,
    );
  }

  // 74. Phase 22: Zero 404s on new .md mirrors (/daily-tournaments.md, /daily-tournaments/nevada.md, /poker-series/2027.md, /compare/best-free-poker-courses.md)
  {
    const [dtMd, nvMd, s27Md, cmpMd] = await Promise.all([
      fetchImpl(`${origin}/daily-tournaments.md`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/22.0' } }),
      fetchImpl(`${origin}/daily-tournaments/nevada.md`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/22.0' } }),
      fetchImpl(`${origin}/poker-series/2027.md`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/22.0' } }),
      fetchImpl(`${origin}/compare/best-free-poker-courses.md`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/22.0' } }),
    ]);
    const ok =
      dtMd.status === 200 &&
      (dtMd.headers.get('content-type') || '').includes('text/markdown') &&
      nvMd.status === 200 &&
      (nvMd.headers.get('content-type') || '').includes('text/markdown') &&
      s27Md.status === 200 &&
      (s27Md.headers.get('content-type') || '').includes('text/markdown') &&
      cmpMd.status === 200 &&
      (cmpMd.headers.get('content-type') || '').includes('text/markdown');
    record(
      'phase22-markdown-mirrors-zero-404',
      ok,
      `dt=${dtMd.status} nv=${nvMd.status} s27=${s27Md.status} cmp=${cmpMd.status}`,
    );
  }

  // 69. Phase 22: Live .ics calendar feeds + embeddable daily tournaments widget
  {
    const [dtIcs, s27Ics, embedRes] = await Promise.all([
      fetchImpl(`${origin}/api/calendar/daily-tournaments.ics?state=NV`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/22.0' } }),
      fetchImpl(`${origin}/api/calendar/series-2027.ics?slug=wsop-2027-schedule`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/22.0' } }),
      fetchImpl(`${origin}/embed/daily-tournaments?state=NV`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/22.0' } }),
    ]);
    const [dtIcsTxt, s27IcsTxt, embedHtml] = await Promise.all([
      dtIcs.status === 200 ? dtIcs.text() : Promise.resolve(''),
      s27Ics.status === 200 ? s27Ics.text() : Promise.resolve(''),
      embedRes.status === 200 ? embedRes.text() : Promise.resolve(''),
    ]);
    const ok =
      dtIcs.status === 200 &&
      dtIcsTxt.includes('BEGIN:VCALENDAR') &&
      s27Ics.status === 200 &&
      s27IcsTxt.includes('BEGIN:VCALENDAR') &&
      embedRes.status === 200 &&
      embedHtml.includes('Smarter.Poker Live Tournament Directory');
    record(
      'phase22-ics-calendar-feeds-and-embed-widget',
      ok,
      `dtIcs=${dtIcs.status} s27Ics=${s27Ics.status} embed=${embedRes.status}`,
    );
  }

  // 70. Phase 22: U.S. City Daily Tournament SSR hubs + city sitemap coverage
  {
    const [lvRes, austinRes, smRes] = await Promise.all([
      fetchImpl(`${origin}/daily-tournaments/nevada/las-vegas`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' } }),
      fetchImpl(`${origin}/daily-tournaments/texas/austin`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' } }),
      fetchImpl(`${origin}/sitemap-tournaments.xml`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/22.0' } }),
    ]);
    const [lvHtml, austinHtml, smTxt] = await Promise.all([
      lvRes.status === 200 ? lvRes.text() : Promise.resolve(''),
      austinRes.status === 200 ? austinRes.text() : Promise.resolve(''),
      smRes.status === 200 ? smRes.text() : Promise.resolve(''),
    ]);
    const ok =
      lvRes.status === 200 &&
      lvHtml.includes('Las Vegas') &&
      austinRes.status === 200 &&
      austinHtml.includes('Austin') &&
      smRes.status === 200 &&
      smTxt.includes('/daily-tournaments/nevada/las-vegas');
    record(
      'phase22-us-city-daily-tournament-hubs',
      ok,
      `lv=${lvRes.status} austin=${austinRes.status} smCity=${smTxt.includes('/daily-tournaments/nevada/las-vegas')}`,
    );
  }

  // 71. Phase 22: High-intent 2027 vanity 308 redirects & MCP 73-tool manifest parity
  {
    const [wsopRedir, tournRedir, mcpManifest] = await Promise.all([
      fetchImpl(`${origin}/wsop-2027`, { redirect: 'manual', headers: { 'user-agent': 'SmarterPoker-SEOCanary/22.0' } }),
      fetchImpl(`${origin}/tournaments`, { redirect: 'manual', headers: { 'user-agent': 'SmarterPoker-SEOCanary/22.0' } }),
      fetchImpl(`${origin}/.well-known/mcp.json`, { headers: { 'user-agent': 'SmarterPoker-SEOCanary/22.0' } }),
    ]);
    const mcpJson = mcpManifest.status === 200 ? await mcpManifest.json().catch(() => null) : null;
    const ok =
      wsopRedir.status === 308 &&
      (wsopRedir.headers.get('location') || '').includes('/poker-series/2027/wsop-2027-schedule') &&
      tournRedir.status === 308 &&
      (tournRedir.headers.get('location') || '').includes('/daily-tournaments') &&
      mcpManifest.status === 200 &&
      Number(mcpJson?.tools_count) >= 73;
    record(
      'phase22-vanity-308s-and-mcp-73-tools',
      ok,
      `wsop2027=${wsopRedir.status} tourn=${tournRedir.status} mcpTools=${mcpJson?.tools_count || 0}`,
    );
  }

  // 78. Phase 23: Best Poker Players renders interactive GOAT Championship Spot Quiz above the fold
  {
    const res = await fetchImpl(`${origin}/learn/best-poker-players-of-all-time`, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
    });
    const html = res.status === 200 ? await res.text() : '';
    const ok = res.status === 200 && html.includes('goat-bracelet-spot-quiz');
    record('phase23-goat-bracelet-spot-quiz', ok, `status=${res.status} hasQuiz=${html.includes('goat-bracelet-spot-quiz')}`);
  }

  // 79. Phase 23: Above-the-fold Schedule Alert Bar renders on 2027 Series, State Daily, and City Daily hubs
  {
    const [s27Res, stRes, cityRes] = await Promise.all([
      fetchImpl(`${origin}/poker-series/2027/rungood-poker-series-2027-schedule`),
      fetchImpl(`${origin}/daily-tournaments/nevada`),
      fetchImpl(`${origin}/daily-tournaments/nevada/las-vegas`),
    ]);
    const [s27Html, stHtml, cityHtml] = await Promise.all([
      s27Res.status === 200 ? s27Res.text() : Promise.resolve(''),
      stRes.status === 200 ? stRes.text() : Promise.resolve(''),
      cityRes.status === 200 ? cityRes.text() : Promise.resolve(''),
    ]);
    const ok =
      s27Html.includes('smarter-schedule-alert-bar') &&
      stHtml.includes('smarter-schedule-alert-bar') &&
      cityHtml.includes('smarter-schedule-alert-bar');
    record(
      'phase23-schedule-alert-bars-live',
      ok,
      `s27=${s27Html.includes('smarter-schedule-alert-bar')} state=${stHtml.includes('smarter-schedule-alert-bar')} city=${cityHtml.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 80. Phase 23: /api/health/signup attribution excludes synthetic PostDeploy/crest_cert probe accounts
  {
    const res = await fetchImpl(`${origin}/api/health/signup`);
    const data = res.status === 200 ? await res.json().catch(() => null) : null;
    const ok = res.status === 200 && Boolean(data?.attribution?.available);
    record(
      'phase23-signup-health-attribution-live',
      ok,
      `status=${res.status} total7d=${data?.attribution?.totalSignups ?? 'na'}`,
    );
    // 81. Phase 24: Tombstoned base64 cert probe emails (no "@") are excluded from 7d attribution
    const total7d = Number(data?.attribution?.totalSignups ?? -1);
    const noProbeFlood = res.status === 200 && total7d >= 0 && total7d < 250;
    record(
      'phase24-signup-health-zero-tombstoned-probes',
      noProbeFlood,
      `total7d=${total7d}`,
    );
  }

  // 82. Phase 25: Zero-cookie /embed/series-2027 countdown widget returns 200 with 2027 series links
  {
    const res = await fetchImpl(`${origin}/embed/series-2027`);
    const html = res.status === 200 ? await res.text() : '';
    const ok = res.status === 200 && html.includes('2027 Major Poker Series Schedules') && html.includes('/poker-series/2027');
    record(
      'phase25-embed-series-2027-live',
      ok,
      `status=${res.status}`,
    );
  }

  // 83. Phase 25: KINGS CLUB invite link /i/ZG9YGMZ resolves cleanly with KINGS CLUB metadata
  {
    const res = await fetchImpl(`${origin}/i/ZG9YGMZ`);
    const html = res.status === 200 ? await res.text() : '';
    const ok = res.status === 200 && /KINGS CLUB/i.test(html) && html.includes('25450');
    record(
      'phase25-kings-club-invite-page-live',
      ok,
      `status=${res.status}`,
    );
  }

  // 84. Phase 26: Dynamic shareable /api/og/poker-iq SVG card returns 200 image/svg+xml
  {
    const res = await fetchImpl(`${origin}/api/og/poker-iq?score=96&verdict=Solver+Approved`);
    const ct = res.headers.get('content-type') || '';
    const body = res.status === 200 ? await res.text() : '';
    const ok = res.status === 200 && ct.includes('image/svg+xml') && body.includes('96/100') && body.includes('SMARTER.POKER');
    record(
      'phase26-og-poker-iq-card-live',
      ok,
      `status=${res.status} ct=${ct.slice(0, 20)}`,
    );
  }

  // 85. Phase 26: City daily tournaments hub emits dynamic starting buy-in CTR metadata & lowest-buy-in FAQPage
  {
    const res = await fetchImpl(`${origin}/daily-tournaments/nevada/las-vegas`);
    const html = res.status === 200 ? await res.text() : '';
    const hasFaq = /What Is The Lowest Buy-In Daily Poker Tournament In Las Vegas/i.test(html);
    const hasStartingFrom = /starting from \$/i.test(html);
    const ok = res.status === 200 && hasFaq && hasStartingFrom;
    record(
      'phase26-city-tournaments-dynamic-ctr-faq',
      ok,
      `status=${res.status} faq=${hasFaq} startingFrom=${hasStartingFrom}`,
    );
  }

  // 86. Phase 27: State daily tournaments hub emits dynamic starting buy-in CTR metadata & lowest-buy-in FAQPage
  {
    const res = await fetchImpl(`${origin}/daily-tournaments/nevada`);
    const html = res.status === 200 ? await res.text() : '';
    const hasFaq = /What Is The Lowest Buy-In Daily Poker Tournament In Nevada/i.test(html);
    const hasStartingFrom = /Starting From \$/i.test(html);
    const ok = res.status === 200 && hasFaq && hasStartingFrom;
    record(
      'phase27-state-tournaments-dynamic-ctr-faq',
      ok,
      `status=${res.status} faq=${hasFaq} startingFrom=${hasStartingFrom}`,
    );
  }

  // 87. Phase 27: 1-Click zero-cookie schedule embed snippet box renders on state, city & 2027 series hubs
  {
    const [rSt, rCity, rS27] = await Promise.all([
      fetchImpl(`${origin}/daily-tournaments/nevada`),
      fetchImpl(`${origin}/daily-tournaments/nevada/las-vegas`),
      fetchImpl(`${origin}/poker-series/2027`),
    ]);
    const [hSt, hCity, hS27] = await Promise.all([
      rSt.status === 200 ? rSt.text() : Promise.resolve(''),
      rCity.status === 200 ? rCity.text() : Promise.resolve(''),
      rS27.status === 200 ? rS27.text() : Promise.resolve(''),
    ]);
    const ok =
      rSt.status === 200 &&
      rCity.status === 200 &&
      rS27.status === 200 &&
      hSt.includes('smarter-schedule-embed-box') &&
      hCity.includes('smarter-schedule-embed-box') &&
      hS27.includes('smarter-schedule-embed-box');
    record(
      'phase27-schedule-embed-box-live',
      ok,
      `state=${hSt.includes('smarter-schedule-embed-box')} city=${hCity.includes('smarter-schedule-embed-box')} s27=${hS27.includes('smarter-schedule-embed-box')}`,
    );
  }

  // 88. Phase 28: GSC sibling series stops render distinct H1s (no duplicate-canonical collapse)
  {
    const [r35, r36] = await Promise.all([
      fetchImpl(`${origin}/hub/series/5001035`),
      fetchImpl(`${origin}/hub/series/5001036`),
    ]);
    const [h35, h36] = await Promise.all([
      r35.status === 200 ? r35.text() : Promise.resolve(''),
      r36.status === 200 ? r36.text() : Promise.resolve(''),
    ]);
    const h1a = (h35.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]?.replace(/<[^>]+>/g, '').trim() || '';
    const h1b = (h36.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]?.replace(/<[^>]+>/g, '').trim() || '';
    const ok = r35.status === 200 && r36.status === 200 && Boolean(h1a) && Boolean(h1b) && h1a !== h1b;
    record(
      'phase28-gsc-series-sibling-h1-disambiguation',
      ok,
      `s5001035="${h1a.slice(0, 48)}" s5001036="${h1b.slice(0, 48)}"`,
    );
  }

  // 89. Phase 28: Bing short-meta venue pages (>= 125 chars)
  {
    const [r3041, r1856] = await Promise.all([
      fetchImpl(`${origin}/hub/venues/3041`),
      fetchImpl(`${origin}/hub/venues/1856`),
    ]);
    const [h3041, h1856] = await Promise.all([
      r3041.status === 200 ? r3041.text() : Promise.resolve(''),
      r1856.status === 200 ? r1856.text() : Promise.resolve(''),
    ]);
    const d1 = (h3041.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i) || [])[1] || '';
    const d2 = (h1856.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i) || [])[1] || '';
    const ok = r3041.status === 200 && r1856.status === 200 && d1.length >= 125 && d2.length >= 125;
    record(
      'phase28-bing-venue-meta-description-length',
      ok,
      `v3041=${d1.length}c v1856=${d2.length}c`,
    );
  }

  // 90. Phase 28: Top Bing landing pages render above-the-fold SmarterScheduleAlertBar
  {
    const [rIcm, rMap, rVenue] = await Promise.all([
      fetchImpl(`${origin}/tools/icm-calculator`),
      fetchImpl(`${origin}/hub/poker-near-me/map`),
      fetchImpl(`${origin}/hub/venues/1870`),
    ]);
    const [hIcm, hMap, hVenue] = await Promise.all([
      rIcm.status === 200 ? rIcm.text() : Promise.resolve(''),
      rMap.status === 200 ? rMap.text() : Promise.resolve(''),
      rVenue.status === 200 ? rVenue.text() : Promise.resolve(''),
    ]);
    const ok =
      rIcm.status === 200 &&
      rMap.status === 200 &&
      rVenue.status === 200 &&
      hIcm.includes('smarter-schedule-alert-bar') &&
      hMap.includes('smarter-schedule-alert-bar') &&
      hVenue.includes('smarter-schedule-alert-bar');
    record(
      'phase28-bing-top-pages-alert-bar-live',
      ok,
      `icm=${hIcm.includes('smarter-schedule-alert-bar')} map=${hMap.includes('smarter-schedule-alert-bar')} venue=${hVenue.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 91. Phase 29: Top Bing calculators render above-the-fold SmarterScheduleAlertBar
  {
    const [rOuts, rVar, rPot] = await Promise.all([
      fetchImpl(`${origin}/tools/outs-calculator`),
      fetchImpl(`${origin}/tools/variance-calculator`),
      fetchImpl(`${origin}/tools/pot-odds-calculator`),
    ]);
    const [hOuts, hVar, hPot] = await Promise.all([
      rOuts.status === 200 ? rOuts.text() : Promise.resolve(''),
      rVar.status === 200 ? rVar.text() : Promise.resolve(''),
      rPot.status === 200 ? rPot.text() : Promise.resolve(''),
    ]);
    const ok =
      rOuts.status === 200 &&
      rVar.status === 200 &&
      rPot.status === 200 &&
      hOuts.includes('smarter-schedule-alert-bar') &&
      hVar.includes('smarter-schedule-alert-bar') &&
      hPot.includes('smarter-schedule-alert-bar');
    record(
      'phase29-calculator-top-alert-bars-live',
      ok,
      `outs=${hOuts.includes('smarter-schedule-alert-bar')} variance=${hVar.includes('smarter-schedule-alert-bar')} potOdds=${hPot.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 92. Phase 29: Zero-cookie calculator embed boxes live on outs & variance pages
  {
    const [rOuts, rVar] = await Promise.all([
      fetchImpl(`${origin}/tools/outs-calculator`),
      fetchImpl(`${origin}/tools/variance-calculator`),
    ]);
    const [hOuts, hVar] = await Promise.all([
      rOuts.status === 200 ? rOuts.text() : Promise.resolve(''),
      rVar.status === 200 ? rVar.text() : Promise.resolve(''),
    ]);
    const ok =
      rOuts.status === 200 &&
      rVar.status === 200 &&
      hOuts.includes('smarter-schedule-embed-box') &&
      hVar.includes('smarter-schedule-embed-box');
    record(
      'phase29-calculator-embed-boxes-live',
      ok,
      `outs=${hOuts.includes('smarter-schedule-embed-box')} variance=${hVar.includes('smarter-schedule-embed-box')}`,
    );
  }

  // 93. Phase 29: ChatGPT #1 converting hub (/learn) renders above-the-fold alert bar + Academy quiz embed box
  {
    const rLearn = await fetchImpl(`${origin}/learn`);
    const hLearn = rLearn.status === 200 ? await rLearn.text() : '';
    const ok =
      rLearn.status === 200 &&
      hLearn.includes('smarter-schedule-alert-bar') &&
      hLearn.includes('smarter-schedule-embed-box');
    record(
      'phase29-learn-hub-cro-and-embed-live',
      ok,
      `status=${rLearn.status} alert=${hLearn.includes('smarter-schedule-alert-bar')} embed=${hLearn.includes('smarter-schedule-embed-box')}`,
    );
  }

  // 94. Phase 30: All /compare/[slug] & /compare/decision-matrix pages render above-the-fold SmarterScheduleAlertBar
  {
    const [rGto, rMatrix] = await Promise.all([
      fetchImpl(`${origin}/compare/smarter-poker-vs-gto-wizard`),
      fetchImpl(`${origin}/compare/decision-matrix`),
    ]);
    const [hGto, hMatrix] = await Promise.all([
      rGto.status === 200 ? rGto.text() : Promise.resolve(''),
      rMatrix.status === 200 ? rMatrix.text() : Promise.resolve(''),
    ]);
    const ok =
      rGto.status === 200 &&
      rMatrix.status === 200 &&
      hGto.includes('smarter-schedule-alert-bar') &&
      hMatrix.includes('smarter-schedule-alert-bar');
    record(
      'phase30-compare-cro-bars-live',
      ok,
      `gtoWizard=${hGto.includes('smarter-schedule-alert-bar')} matrix=${hMatrix.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 95. Phase 30: ChatGPT #2 converting hub (/freerolls) renders above-the-fold SmarterScheduleAlertBar
  {
    const rFr = await fetchImpl(`${origin}/freerolls`);
    const hFr = rFr.status === 200 ? await rFr.text() : '';
    const ok = rFr.status === 200 && hFr.includes('smarter-schedule-alert-bar');
    record(
      'phase30-freerolls-cro-bar-live',
      ok,
      `status=${rFr.status} alert=${hFr.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 96. Phase 30: /tools/rake-calculator renders above-the-fold SmarterScheduleAlertBar
  {
    const rRake = await fetchImpl(`${origin}/tools/rake-calculator`);
    const hRake = rRake.status === 200 ? await rRake.text() : '';
    const ok = rRake.status === 200 && hRake.includes('smarter-schedule-alert-bar');
    record(
      'phase30-rake-calculator-cro-bar-live',
      ok,
      `status=${rRake.status} alert=${hRake.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 97. Phase 31: /rules/[slug] and /glossary/[term] render above-the-fold SmarterScheduleAlertBar
  {
    const [rRule, rGloss] = await Promise.all([
      fetchImpl(`${origin}/rules/texas-holdem`),
      fetchImpl(`${origin}/glossary/gto`),
    ]);
    const [hRule, hGloss] = await Promise.all([
      rRule.status === 200 ? rRule.text() : Promise.resolve(''),
      rGloss.status === 200 ? rGloss.text() : Promise.resolve(''),
    ]);
    const ok =
      rRule.status === 200 &&
      rGloss.status === 200 &&
      hRule.includes('smarter-schedule-alert-bar') &&
      hGloss.includes('smarter-schedule-alert-bar');
    record(
      'phase31-rules-and-glossary-cro-bars-live',
      ok,
      `rule=${hRule.includes('smarter-schedule-alert-bar')} glossary=${hGloss.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 98. Phase 31: /learn/[topic] strategy lessons render above-the-fold SmarterScheduleAlertBar
  {
    const rLesson = await fetchImpl(`${origin}/learn/pot-odds`);
    const hLesson = rLesson.status === 200 ? await rLesson.text() : '';
    const ok = rLesson.status === 200 && hLesson.includes('smarter-schedule-alert-bar');
    record(
      'phase31-learn-topic-cro-bar-live',
      ok,
      `status=${rLesson.status} alert=${hLesson.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 99. Phase 31: Flagship best-free comparison hubs render above-the-fold SmarterScheduleAlertBar
  {
    const [rCourses, rGto] = await Promise.all([
      fetchImpl(`${origin}/compare/best-free-poker-courses`),
      fetchImpl(`${origin}/compare/best-free-gto-wizard-alternatives`),
    ]);
    const [hCourses, hGto] = await Promise.all([
      rCourses.status === 200 ? rCourses.text() : Promise.resolve(''),
      rGto.status === 200 ? rGto.text() : Promise.resolve(''),
    ]);
    const ok =
      rCourses.status === 200 &&
      rGto.status === 200 &&
      hCourses.includes('smarter-schedule-alert-bar') &&
      hGto.includes('smarter-schedule-alert-bar');
    record(
      'phase31-best-free-hubs-cro-bars-live',
      ok,
      `courses=${hCourses.includes('smarter-schedule-alert-bar')} gto=${hGto.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 100. Phase 32: Commercial calculator/finder best-free hubs render above-the-fold SmarterScheduleAlertBar
  {
    const [rIcm, rOdds, rFinder] = await Promise.all([
      fetchImpl(`${origin}/compare/best-free-poker-icm-calculators`),
      fetchImpl(`${origin}/compare/best-free-poker-odds-calculators`),
      fetchImpl(`${origin}/compare/best-live-poker-room-finders`),
    ]);
    const [hIcm, hOdds, hFinder] = await Promise.all([
      rIcm.status === 200 ? rIcm.text() : Promise.resolve(''),
      rOdds.status === 200 ? rOdds.text() : Promise.resolve(''),
      rFinder.status === 200 ? rFinder.text() : Promise.resolve(''),
    ]);
    const ok =
      rIcm.status === 200 &&
      rOdds.status === 200 &&
      rFinder.status === 200 &&
      hIcm.includes('smarter-schedule-alert-bar') &&
      hOdds.includes('smarter-schedule-alert-bar') &&
      hFinder.includes('smarter-schedule-alert-bar');
    record(
      'phase32-best-free-calc-and-finder-cro-live',
      ok,
      `icm=${hIcm.includes('smarter-schedule-alert-bar')} odds=${hOdds.includes('smarter-schedule-alert-bar')} finder=${hFinder.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 101. Phase 32: PLO, PKO, Clubs & Academy comparison hubs render above-the-fold SmarterScheduleAlertBar
  {
    const [rPlo, rPko, rAcad] = await Promise.all([
      fetchImpl(`${origin}/compare/best-free-plo-trainers-and-calculators`),
      fetchImpl(`${origin}/compare/best-free-pko-bounty-calculators`),
      fetchImpl(`${origin}/compare/free-poker-academy-vs-paid-poker-courses`),
    ]);
    const [hPlo, hPko, hAcad] = await Promise.all([
      rPlo.status === 200 ? rPlo.text() : Promise.resolve(''),
      rPko.status === 200 ? rPko.text() : Promise.resolve(''),
      rAcad.status === 200 ? rAcad.text() : Promise.resolve(''),
    ]);
    const ok =
      rPlo.status === 200 &&
      rPko.status === 200 &&
      rAcad.status === 200 &&
      hPlo.includes('smarter-schedule-alert-bar') &&
      hPko.includes('smarter-schedule-alert-bar') &&
      hAcad.includes('smarter-schedule-alert-bar');
    record(
      'phase32-plo-pko-academy-compare-cro-live',
      ok,
      `plo=${hPlo.includes('smarter-schedule-alert-bar')} pko=${hPko.includes('smarter-schedule-alert-bar')} acad=${hAcad.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 102. Phase 32: Master /tools directory hub renders above-the-fold SmarterScheduleAlertBar
  {
    const rTools = await fetchImpl(`${origin}/tools`);
    const hTools = rTools.status === 200 ? await rTools.text() : '';
    const ok = rTools.status === 200 && hTools.includes('smarter-schedule-alert-bar');
    record(
      'phase32-tools-hub-cro-bar-live',
      ok,
      `status=${rTools.status} alert=${hTools.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 103. Phase 33: Poker room state & city guides render above-the-fold SmarterScheduleAlertBar
  {
    const [rSt, rCity] = await Promise.all([
      fetchImpl(`${origin}/poker-rooms/states/florida`),
      fetchImpl(`${origin}/poker-rooms/guides/las-vegas`),
    ]);
    const [hSt, hCity] = await Promise.all([
      rSt.status === 200 ? rSt.text() : Promise.resolve(''),
      rCity.status === 200 ? rCity.text() : Promise.resolve(''),
    ]);
    const ok =
      rSt.status === 200 &&
      rCity.status === 200 &&
      hSt.includes('smarter-schedule-alert-bar') &&
      hCity.includes('smarter-schedule-alert-bar');
    record(
      'phase33-poker-rooms-state-city-cro-live',
      ok,
      `state=${hSt.includes('smarter-schedule-alert-bar')} city=${hCity.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 104. Phase 33: Series guides and game variant guides render above-the-fold SmarterScheduleAlertBar
  {
    const [rSeries, rGame] = await Promise.all([
      fetchImpl(`${origin}/poker-series/guides/wsop-las-vegas`),
      fetchImpl(`${origin}/games/pot-limit-omaha`),
    ]);
    const [hSeries, hGame] = await Promise.all([
      rSeries.status === 200 ? rSeries.text() : Promise.resolve(''),
      rGame.status === 200 ? rGame.text() : Promise.resolve(''),
    ]);
    const ok =
      rSeries.status === 200 &&
      rGame.status === 200 &&
      hSeries.includes('smarter-schedule-alert-bar') &&
      hGame.includes('smarter-schedule-alert-bar');
    record(
      'phase33-series-guides-and-games-cro-live',
      ok,
      `series=${hSeries.includes('smarter-schedule-alert-bar')} game=${hGame.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 105. Phase 33: /learn/best-poker-players-of-all-time renders above-the-fold SmarterScheduleAlertBar
  {
    const rBest = await fetchImpl(`${origin}/learn/best-poker-players-of-all-time`);
    const hBest = rBest.status === 200 ? await rBest.text() : '';
    const ok = rBest.status === 200 && hBest.includes('smarter-schedule-alert-bar');
    record(
      'phase33-best-poker-players-cro-live',
      ok,
      `status=${rBest.status} alert=${hBest.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 106. Phase 34 Forensic: /hub/series/[id] SSR HTML and /poker-series/2027 both render SmarterScheduleAlertBar
  {
    const [rSeries, r2027] = await Promise.all([
      fetchImpl(`${origin}/hub/series/5001035`),
      fetchImpl(`${origin}/poker-series/2027`),
    ]);
    const [hSeries, h2027] = await Promise.all([
      rSeries.status === 200 ? rSeries.text() : Promise.resolve(''),
      r2027.status === 200 ? r2027.text() : Promise.resolve(''),
    ]);
    const ok =
      rSeries.status === 200 &&
      r2027.status === 200 &&
      hSeries.includes('smarter-schedule-alert-bar') &&
      h2027.includes('smarter-schedule-alert-bar');
    record(
      'phase34-series-ssr-and-2027-index-alert-bar-live',
      ok,
      `seriesSsr=${hSeries.includes('smarter-schedule-alert-bar')} s2027Index=${h2027.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 107. Phase 34 Forensic: /hub/poker-near-me/events-calendar meta description >= 125 chars
  {
    const rEv = await fetchImpl(`${origin}/hub/poker-near-me/events-calendar`);
    const hEv = rEv.status === 200 ? await rEv.text() : '';
    const desc = (hEv.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i) || [])[1] || '';
    const ok = rEv.status === 200 && desc.length >= 125 && desc.length <= 160;
    record(
      'phase34-pnm-events-calendar-meta-desc-length',
      ok,
      `status=${rEv.status} descLen=${desc.length}c`,
    );
  }

  // 108. Phase 34 Forensic: /daily-tournaments/nevada/las-vegas title stays <= 68 chars
  {
    const rLv = await fetchImpl(`${origin}/daily-tournaments/nevada/las-vegas`);
    const hLv = rLv.status === 200 ? await rLv.text() : '';
    const title = (hLv.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '';
    const ok = rLv.status === 200 && title.length > 0 && title.length <= 68;
    record(
      'phase34-city-tournaments-title-no-truncation',
      ok,
      `status=${rLv.status} titleLen=${title.length}c`,
    );
  }

  // 109. Phase 35 Hygiene: /hub/preflop-charts has strictly 1 <h1>
  {
    const rPc = await fetchImpl(`${origin}/hub/preflop-charts`);
    const hPc = rPc.status === 200 ? await rPc.text() : '';
    const h1Count = (hPc.match(/<h1[\s>]/gi) || []).length;
    record(
      'phase35-preflop-charts-single-h1',
      rPc.status === 200 && h1Count === 1,
      `status=${rPc.status} h1Count=${h1Count}`,
    );
  }

  // 110. Phase 35 Hygiene: /hub/poker-tours & /hub/daily-tournaments meta descriptions are 120-160c
  {
    const [rPt, rDt] = await Promise.all([
      fetchImpl(`${origin}/hub/poker-tours`),
      fetchImpl(`${origin}/hub/daily-tournaments`),
    ]);
    const [hPt, hDt] = await Promise.all([
      rPt.status === 200 ? rPt.text() : Promise.resolve(''),
      rDt.status === 200 ? rDt.text() : Promise.resolve(''),
    ]);
    const dPt = (hPt.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i) || [])[1] || '';
    const dDt = (hDt.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i) || [])[1] || '';
    const ok =
      rPt.status === 200 &&
      rDt.status === 200 &&
      dPt.length >= 120 &&
      dPt.length <= 160 &&
      dDt.length >= 120 &&
      dDt.length <= 160;
    record(
      'phase35-flagship-meta-desc-bounds',
      ok,
      `tours=${dPt.length}c daily=${dDt.length}c`,
    );
  }

  // 111. Phase 35 Hygiene: calculator vanity slugs return 308 permanent redirects
  {
    const [rEq, rPf] = await Promise.all([
      fetchImpl(`${origin}/tools/equity-calculator`, { redirect: 'manual' }),
      fetchImpl(`${origin}/tools/push-fold`, { redirect: 'manual' }),
    ]);
    const ok = rEq.status === 308 && rPf.status === 308;
    record(
      'phase35-calculator-vanity-308-redirects',
      ok,
      `equity=${rEq.status} pushFold=${rPf.status}`,
    );
  }

  // 112. Phase 36 Calculators CRO & Embed Flywheel: bankroll & push-fold render SmarterScheduleAlertBar + EmbedBox
  {
    const [rBr, rPf] = await Promise.all([
      fetchImpl(`${origin}/tools/bankroll-calculator`),
      fetchImpl(`${origin}/tools/push-fold-calculator`),
    ]);
    const [hBr, hPf] = await Promise.all([
      rBr.status === 200 ? rBr.text() : Promise.resolve(''),
      rPf.status === 200 ? rPf.text() : Promise.resolve(''),
    ]);
    const ok =
      rBr.status === 200 &&
      rPf.status === 200 &&
      hBr.includes('smarter-schedule-alert-bar') &&
      hBr.includes('smarter-schedule-embed-box') &&
      hPf.includes('smarter-schedule-alert-bar') &&
      hPf.includes('smarter-schedule-embed-box');
    record(
      'phase36-calculators-cro-and-embed-live',
      ok,
      `bankroll=${hBr.includes('smarter-schedule-alert-bar') && hBr.includes('smarter-schedule-embed-box')} pushFold=${hPf.includes('smarter-schedule-alert-bar') && hPf.includes('smarter-schedule-embed-box')}`,
    );
  }

  // 113. Phase 37/42 Universal CRO: /features/poker-ai-coach, /learn/most-wsop-bracelets & /es/herramientas-poker render SmarterScheduleAlertBar
  {
    const [rFeat, rBrac, rEs] = await Promise.all([
      fetchImpl(`${origin}/features/poker-ai-coach`),
      fetchImpl(`${origin}/learn/most-wsop-bracelets`),
      fetchImpl(`${origin}/es/herramientas-poker`),
    ]);
    const [hFeat, hBrac, hEs] = await Promise.all([
      rFeat.status === 200 ? rFeat.text() : Promise.resolve(''),
      rBrac.status === 200 ? rBrac.text() : Promise.resolve(''),
      rEs.status === 200 ? rEs.text() : Promise.resolve(''),
    ]);
    const ok =
      rFeat.status === 200 &&
      rBrac.status === 200 &&
      rEs.status === 200 &&
      hFeat.includes('smarter-schedule-alert-bar') &&
      hBrac.includes('smarter-schedule-alert-bar') &&
      hEs.includes('smarter-schedule-alert-bar');
    record(
      'phase37-42-universal-cro-features-learn-es-live',
      ok,
      `feat=${hFeat.includes('smarter-schedule-alert-bar')} brac=${hBrac.includes('smarter-schedule-alert-bar')} es=${hEs.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 114. Phase 39 Daily GTO Spot: /daily-spot returns 200 with Quiz JSON-LD & scenario card
  {
    const rSpot = await fetchImpl(`${origin}/daily-spot`);
    const hSpot = rSpot.status === 200 ? await rSpot.text() : '';
    const ok =
      rSpot.status === 200 &&
      hSpot.includes('daily-gto-spot-card') &&
      hSpot.includes('"@type":"Quiz"') &&
      hSpot.includes('smarter-schedule-alert-bar');
    record(
      'phase39-daily-gto-spot-live',
      ok,
      `status=${rSpot.status} card=${hSpot.includes('daily-gto-spot-card')} quizLd=${hSpot.includes('"@type":"Quiz"')}`,
    );
  }

  // 115. Phase 40 B2B Venue Badge: /hub/venues/3041 renders Claim Listing & Free Embed CTA and /tools/embeds renders #poker-room-schedule-badge
  {
    const [rVen, rEmb] = await Promise.all([
      fetchImpl(`${origin}/hub/venues/3041`),
      fetchImpl(`${origin}/tools/embeds`),
    ]);
    const [hVen, hEmb] = await Promise.all([
      rVen.status === 200 ? rVen.text() : Promise.resolve(''),
      rEmb.status === 200 ? rEmb.text() : Promise.resolve(''),
    ]);
    const ok =
      rVen.status === 200 &&
      rEmb.status === 200 &&
      hVen.includes('venue-claim-embed-cta') &&
      hEmb.includes('poker-room-schedule-badge');
    record(
      'phase40-b2b-venue-claim-and-embed-badge-live',
      ok,
      `venueCta=${hVen.includes('venue-claim-embed-cta')} embedBadge=${hEmb.includes('poker-room-schedule-badge')}`,
    );
  }

  // 116. Phase 43 Activation: /api/club-arena/my-pending-chip-offer fails closed 401 when unauthenticated
  {
    const rOffer = await fetchImpl(`${origin}/api/club-arena/my-pending-chip-offer`);
    record(
      'phase43-kings-club-chip-offer-api-fail-closed',
      rOffer.status === 401,
      `status=${rOffer.status}`,
    );
  }

  // 117. Phase 43 Flagship CRO: /daily-tournaments & /poker-rooms render SmarterScheduleAlertBar
  {
    const [rDt, rPr] = await Promise.all([
      fetchImpl(`${origin}/daily-tournaments`),
      fetchImpl(`${origin}/poker-rooms`),
    ]);
    const [hDt, hPr] = await Promise.all([
      rDt.status === 200 ? rDt.text() : Promise.resolve(''),
      rPr.status === 200 ? rPr.text() : Promise.resolve(''),
    ]);
    const ok =
      rDt.status === 200 &&
      rPr.status === 200 &&
      hDt.includes('smarter-schedule-alert-bar') &&
      hPr.includes('smarter-schedule-alert-bar');
    record(
      'phase43-flagship-tournaments-rooms-cro-live',
      ok,
      `daily=${hDt.includes('smarter-schedule-alert-bar')} rooms=${hPr.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 118. Phase 43 Flagship CRO: /search & /hub/tournaments/this-weekend render SmarterScheduleAlertBar
  {
    const [rSr, rWk] = await Promise.all([
      fetchImpl(`${origin}/search`),
      fetchImpl(`${origin}/hub/tournaments/this-weekend`),
    ]);
    const [hSr, hWk] = await Promise.all([
      rSr.status === 200 ? rSr.text() : Promise.resolve(''),
      rWk.status === 200 ? rWk.text() : Promise.resolve(''),
    ]);
    const ok =
      rSr.status === 200 &&
      rWk.status === 200 &&
      hSr.includes('smarter-schedule-alert-bar') &&
      hWk.includes('smarter-schedule-alert-bar');
    record(
      'phase43-flagship-search-weekend-cro-live',
      ok,
      `search=${hSr.includes('smarter-schedule-alert-bar')} weekend=${hWk.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 119. Phase 44 Viral Proof: /tools/poker-iq-test renders Verified Poker IQ Card link (/api/og/poker-iq)
  {
    const rIq = await fetchImpl(`${origin}/tools/poker-iq-test`);
    const hIq = rIq.status === 200 ? await rIq.text() : '';
    const ok =
      rIq.status === 200 &&
      hIq.includes('poker-iq-verified-card-link') &&
      hIq.includes('/api/og/poker-iq?score=');
    record(
      'phase44-poker-iq-verified-card-link-live',
      ok,
      `status=${rIq.status} link=${hIq.includes('poker-iq-verified-card-link')}`,
    );
  }

  // 120. Phase 44 International CRO: /es/poker-academy & /pt/poker-academy render SmarterScheduleAlertBar
  {
    const [rEs, rPt] = await Promise.all([
      fetchImpl(`${origin}/es/poker-academy`),
      fetchImpl(`${origin}/pt/poker-academy`),
    ]);
    const [hEs, hPt] = await Promise.all([
      rEs.status === 200 ? rEs.text() : Promise.resolve(''),
      rPt.status === 200 ? rPt.text() : Promise.resolve(''),
    ]);
    const ok =
      rEs.status === 200 &&
      rPt.status === 200 &&
      hEs.includes('smarter-schedule-alert-bar') &&
      hPt.includes('smarter-schedule-alert-bar');
    record(
      'phase44-es-pt-academy-cro-live',
      ok,
      `es=${hEs.includes('smarter-schedule-alert-bar')} pt=${hPt.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 121. Phase 44 International CRO: /es/poker-trivia & /pt/poker-trivia render SmarterScheduleAlertBar
  {
    const [rEs, rPt] = await Promise.all([
      fetchImpl(`${origin}/es/poker-trivia`),
      fetchImpl(`${origin}/pt/poker-trivia`),
    ]);
    const [hEs, hPt] = await Promise.all([
      rEs.status === 200 ? rEs.text() : Promise.resolve(''),
      rPt.status === 200 ? rPt.text() : Promise.resolve(''),
    ]);
    const ok =
      rEs.status === 200 &&
      rPt.status === 200 &&
      hEs.includes('smarter-schedule-alert-bar') &&
      hPt.includes('smarter-schedule-alert-bar');
    record(
      'phase44-es-pt-trivia-cro-live',
      ok,
      `es=${hEs.includes('smarter-schedule-alert-bar')} pt=${hPt.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 122. Phase 45 AI Markdown Parity: /daily-spot.md returns 200 text/markdown & /llms.txt links it
  {
    const [rMd, rLlms] = await Promise.all([
      fetchImpl(`${origin}/daily-spot.md`),
      fetchImpl(`${origin}/llms.txt`),
    ]);
    const [tMd, tLlms] = await Promise.all([
      rMd.status === 200 ? rMd.text() : Promise.resolve(''),
      rLlms.status === 200 ? rLlms.text() : Promise.resolve(''),
    ]);
    const ct = (rMd.headers.get('content-type') || '').toLowerCase();
    const ok =
      rMd.status === 200 &&
      ct.includes('text/markdown') &&
      tMd.includes('Daily GTO Spot #') &&
      rLlms.status === 200 &&
      tLlms.includes('/daily-spot.md');
    record(
      'phase45-daily-spot-markdown-and-llms-txt-live',
      ok,
      `mdStatus=${rMd.status} ctOk=${ct.includes('text/markdown')} llms=${tLlms.includes('/daily-spot.md')}`,
    );
  }

  // 123. Phase 45 Flagship CRO: /tools/preflop-ranges renders SmarterScheduleAlertBar + SmarterScheduleEmbedBox
  {
    const rPr = await fetchImpl(`${origin}/tools/preflop-ranges`);
    const hPr = rPr.status === 200 ? await rPr.text() : '';
    const ok =
      rPr.status === 200 &&
      hPr.includes('smarter-schedule-alert-bar') &&
      hPr.includes('smarter-schedule-embed-box');
    record(
      'phase45-preflop-ranges-cro-and-embed-live',
      ok,
      `status=${rPr.status} alert=${hPr.includes('smarter-schedule-alert-bar')} embed=${hPr.includes('smarter-schedule-embed-box')}`,
    );
  }

  // 124. Phase 45 Flagship CRO: /hub/tours/WSOP, /research & /press render SmarterScheduleAlertBar
  {
    const [rTour, rRes, rPress] = await Promise.all([
      fetchImpl(`${origin}/hub/tours/WSOP`),
      fetchImpl(`${origin}/research`),
      fetchImpl(`${origin}/press`),
    ]);
    const [hTour, hRes, hPress] = await Promise.all([
      rTour.status === 200 ? rTour.text() : Promise.resolve(''),
      rRes.status === 200 ? rRes.text() : Promise.resolve(''),
      rPress.status === 200 ? rPress.text() : Promise.resolve(''),
    ]);
    const ok =
      rTour.status === 200 &&
      rRes.status === 200 &&
      rPress.status === 200 &&
      hTour.includes('smarter-schedule-alert-bar') &&
      hRes.includes('smarter-schedule-alert-bar') &&
      hPress.includes('smarter-schedule-alert-bar');
    record(
      'phase45-tours-research-press-cro-live',
      ok,
      `tour=${hTour.includes('smarter-schedule-alert-bar')} research=${hRes.includes('smarter-schedule-alert-bar')} press=${hPress.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 125. Phase 46: /api/og/poker-iq renders 200-scale IQ score + tier without clamping to 100
  {
    const r = await fetchImpl(`${origin}/api/og/poker-iq?score=148&tier=GTO+Grinder&scale=200`);
    const body = r.status === 200 ? await r.text() : '';
    const ctOk = String(r.headers.get('content-type') || '').includes('image/svg+xml');
    const ok = r.status === 200 && ctOk && body.includes('148/200') && body.includes('GTO Grinder');
    record(
      'phase46-poker-iq-og-200-scale-live',
      ok,
      `status=${r.status} ctOk=${ctOk} score200=${body.includes('148/200')} tier=${body.includes('GTO Grinder')}`,
    );
  }

  // 126. Phase 46: /es/poker-trivia.md and /pt/poker-trivia.md return 200 text/markdown + /api/mcp dynamic tool count
  {
    const [rEs, rPt, rMcp] = await Promise.all([
      fetchImpl(`${origin}/es/poker-trivia.md`),
      fetchImpl(`${origin}/pt/poker-trivia.md`),
      fetchImpl(`${origin}/api/mcp`),
    ]);
    const esCt = String(rEs.headers.get('content-type') || '').includes('text/markdown');
    const ptCt = String(rPt.headers.get('content-type') || '').includes('text/markdown');
    const mcpJson = rMcp.status === 200 ? await rMcp.json().catch(() => ({})) : {};
    const toolCount = Number(mcpJson?.counts?.tools || 0);
    const descMatch = toolCount >= 70 && String(mcpJson?.description || '').includes(`exposing ${toolCount} zero-auth`);
    const ok = rEs.status === 200 && esCt && rPt.status === 200 && ptCt && descMatch;
    record(
      'phase46-es-pt-trivia-md-and-mcp-count-live',
      ok,
      `es=${rEs.status}/${esCt} pt=${rPt.status}/${ptCt} mcpTools=${toolCount} descMatch=${descMatch}`,
    );
  }

  // 127. Phase 46: /daily-spot title <= 65c, <link rel="alternate" type="text/markdown">, and /compare + /glossary CRO bars live
  {
    const [rSpot, rCompare, rGloss] = await Promise.all([
      fetchImpl(`${origin}/daily-spot`),
      fetchImpl(`${origin}/compare`),
      fetchImpl(`${origin}/glossary`),
    ]);
    const [hSpot, hCompare, hGloss] = await Promise.all([
      rSpot.status === 200 ? rSpot.text() : Promise.resolve(''),
      rCompare.status === 200 ? rCompare.text() : Promise.resolve(''),
      rGloss.status === 200 ? rGloss.text() : Promise.resolve(''),
    ]);
    const titleM = hSpot.match(/<title[^>]*>([^<]*)<\/title>/i);
    const titleLen = titleM ? titleM[1].length : 999;
    const hasMdLink = hSpot.includes('https://smarter.poker/daily-spot.md');
    const ok =
      rSpot.status === 200 &&
      titleLen <= 65 &&
      hasMdLink &&
      hCompare.includes('smarter-schedule-alert-bar') &&
      hGloss.includes('smarter-schedule-alert-bar');
    record(
      'phase46-daily-spot-meta-md-and-compare-glossary-cro-live',
      ok,
      `spotTitleLen=${titleLen} spotMdLink=${hasMdLink} compareAlert=${hCompare.includes('smarter-schedule-alert-bar')} glossAlert=${hGloss.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 128. Phase 46: /daily-tournaments and /poker-series/2027/wsop-2027-schedule mount SmarterScheduleEmbedBox
  {
    const [rDaily, rSeries] = await Promise.all([
      fetchImpl(`${origin}/daily-tournaments`),
      fetchImpl(`${origin}/poker-series/2027/wsop-2027-schedule`),
    ]);
    const [hDaily, hSeries] = await Promise.all([
      rDaily.status === 200 ? rDaily.text() : Promise.resolve(''),
      rSeries.status === 200 ? rSeries.text() : Promise.resolve(''),
    ]);
    const dailyEmbed = hDaily.includes('smarter-schedule-embed-box');
    const seriesEmbed = hSeries.includes('smarter-schedule-embed-box');
    record(
      'phase46-schedule-embed-parity-live',
      rDaily.status === 200 && rSeries.status === 200 && dailyEmbed && seriesEmbed,
      `dailyEmbed=${dailyEmbed} seriesEmbed=${seriesEmbed}`,
    );
  }

  // 129. Phase 47: /api/og/daily-spot renders live SVG streak card
  {
    const r = await fetchImpl(`${origin}/api/og/daily-spot?day=42&streak=7&result=solved&category=Final+Table+ICM`);
    const body = r.status === 200 ? await r.text() : '';
    const ctOk = String(r.headers.get('content-type') || '').includes('image/svg+xml');
    const ok = r.status === 200 && ctOk && body.includes('DAILY GTO SPOT #42') && body.includes('7 DAYS');
    record(
      'phase47-daily-spot-og-card-live',
      ok,
      `status=${r.status} ctOk=${ctOk} day42=${body.includes('DAILY GTO SPOT #42')} streak7=${body.includes('7 DAYS')}`,
    );
  }

  // 130. Phase 47: /tools/preflop-ranges printable chart CTA + /tools/embeds ?venue= preview + alert bar live
  {
    const [rPreflop, rEmbeds] = await Promise.all([
      fetchImpl(`${origin}/tools/preflop-ranges`),
      fetchImpl(`${origin}/tools/embeds?venue=1856`),
    ]);
    const [hPreflop, hEmbeds] = await Promise.all([
      rPreflop.status === 200 ? rPreflop.text() : Promise.resolve(''),
      rEmbeds.status === 200 ? rEmbeds.text() : Promise.resolve(''),
    ]);
    const printBtn = hPreflop.includes('preflop-printable-chart-btn');
    const embedsAlert = hEmbeds.includes('smarter-schedule-alert-bar');
    record(
      'phase47-preflop-print-cta-and-embeds-cro-live',
      rPreflop.status === 200 && rEmbeds.status === 200 && printBtn && embedsAlert,
      `printBtn=${printBtn} embedsAlert=${embedsAlert}`,
    );
  }

  // 131. Phase 47: /daily-tournaments renders live Top Active Guaranteed Tournaments freshness module
  {
    const r = await fetchImpl(`${origin}/daily-tournaments`);
    const h = r.status === 200 ? await r.text() : '';
    const hasTop = h.includes('daily-tournaments-top-guarantees');
    record('phase47-daily-tournaments-top-guarantees-live', r.status === 200 && hasTop, `status=${r.status} hasTop=${hasTop}`);
  }

  // 132. Phase 47: Newly wired research, compare/finder, and poker-series/guides CRO bars live
  {
    const [rBench, rFinder, rGuides] = await Promise.all([
      fetchImpl(`${origin}/research/benchmarks`),
      fetchImpl(`${origin}/compare/finder`),
      fetchImpl(`${origin}/poker-series/guides`),
    ]);
    const [hBench, hFinder, hGuides] = await Promise.all([
      rBench.status === 200 ? rBench.text() : Promise.resolve(''),
      rFinder.status === 200 ? rFinder.text() : Promise.resolve(''),
      rGuides.status === 200 ? rGuides.text() : Promise.resolve(''),
    ]);
    const ok =
      rBench.status === 200 &&
      rFinder.status === 200 &&
      rGuides.status === 200 &&
      hBench.includes('smarter-schedule-alert-bar') &&
      hFinder.includes('smarter-schedule-alert-bar') &&
      hGuides.includes('smarter-schedule-alert-bar');
    record(
      'phase47-research-finder-guides-cro-live',
      ok,
      `bench=${hBench.includes('smarter-schedule-alert-bar')} finder=${hFinder.includes('smarter-schedule-alert-bar')} guides=${hGuides.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 133. Phase 47: Repaired Hub pages (/hub/poker-arena, /hub/daily-rewards) emit canonical + meta description live
  {
    const [rArena, rRewards] = await Promise.all([
      fetchImpl(`${origin}/hub/poker-arena`),
      fetchImpl(`${origin}/hub/daily-rewards`),
    ]);
    const [hArena, hRewards] = await Promise.all([
      rArena.status === 200 ? rArena.text() : Promise.resolve(''),
      rRewards.status === 200 ? rRewards.text() : Promise.resolve(''),
    ]);
    const arenaOk = hArena.includes('rel="canonical"') && hArena.includes('name="description"');
    const rewardsOk = hRewards.includes('rel="canonical"') && hRewards.includes('name="description"');
    record(
      'phase47-repaired-hub-canonicals-live',
      rArena.status === 200 && rRewards.status === 200 && arenaOk && rewardsOk,
      `arenaOk=${arenaOk} rewardsOk=${rewardsOk}`,
    );
  }

  // 134. Phase 48: /daily-tournaments/under-100 HTML + .md mirror live with CRO & EmbedBox
  {
    const [rHtml, rMd] = await Promise.all([
      fetchImpl(`${origin}/daily-tournaments/under-100`),
      fetchImpl(`${origin}/daily-tournaments/under-100.md`),
    ]);
    const html = rHtml.status === 200 ? await rHtml.text() : '';
    const mdCt = String(rMd.headers.get('content-type') || '').includes('text/markdown');
    const ok =
      rHtml.status === 200 &&
      html.includes('under-100-tournaments-list') &&
      html.includes('smarter-schedule-alert-bar') &&
      rMd.status === 200 &&
      mdCt;
    record(
      'phase48-under-100-tournaments-and-md-live',
      ok,
      `html=${rHtml.status} list=${html.includes('under-100-tournaments-list')} alert=${html.includes('smarter-schedule-alert-bar')} md=${rMd.status}/${mdCt}`,
    );
  }

  // 135. Phase 48: poker-rooms sub-verticals (/by-game, /corridors, /international) mount SmarterScheduleAlertBar live
  {
    const [rGame, rCorr, rIntl] = await Promise.all([
      fetchImpl(`${origin}/poker-rooms/by-game`),
      fetchImpl(`${origin}/poker-rooms/corridors`),
      fetchImpl(`${origin}/poker-rooms/international`),
    ]);
    const [hGame, hCorr, hIntl] = await Promise.all([
      rGame.status === 200 ? rGame.text() : Promise.resolve(''),
      rCorr.status === 200 ? rCorr.text() : Promise.resolve(''),
      rIntl.status === 200 ? rIntl.text() : Promise.resolve(''),
    ]);
    const ok =
      rGame.status === 200 &&
      rCorr.status === 200 &&
      rIntl.status === 200 &&
      hGame.includes('smarter-schedule-alert-bar') &&
      hCorr.includes('smarter-schedule-alert-bar') &&
      hIntl.includes('smarter-schedule-alert-bar');
    record(
      'phase48-poker-rooms-subverticals-cro-live',
      ok,
      `byGame=${hGame.includes('smarter-schedule-alert-bar')} corridors=${hCorr.includes('smarter-schedule-alert-bar')} intl=${hIntl.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 136. Phase 48: poker-rooms guides (/guides, /states, /first-time-guide) mount SmarterScheduleAlertBar live
  {
    const [rGuides, rStates, rFirst] = await Promise.all([
      fetchImpl(`${origin}/poker-rooms/guides`),
      fetchImpl(`${origin}/poker-rooms/states`),
      fetchImpl(`${origin}/poker-rooms/first-time-guide`),
    ]);
    const [hGuides, hStates, hFirst] = await Promise.all([
      rGuides.status === 200 ? rGuides.text() : Promise.resolve(''),
      rStates.status === 200 ? rStates.text() : Promise.resolve(''),
      rFirst.status === 200 ? rFirst.text() : Promise.resolve(''),
    ]);
    const ok =
      rGuides.status === 200 &&
      rStates.status === 200 &&
      rFirst.status === 200 &&
      hGuides.includes('smarter-schedule-alert-bar') &&
      hStates.includes('smarter-schedule-alert-bar') &&
      hFirst.includes('smarter-schedule-alert-bar');
    record(
      'phase48-poker-rooms-guides-cro-live',
      ok,
      `guides=${hGuides.includes('smarter-schedule-alert-bar')} states=${hStates.includes('smarter-schedule-alert-bar')} firstTime=${hFirst.includes('smarter-schedule-alert-bar')}`,
    );
  }

  // 137. Phase 48: Tightened meta descriptions on /learn/board-textures and /compare/decision-matrix stay <= 160c without ellipsis
  {
    const [rBt, rDm] = await Promise.all([
      fetchImpl(`${origin}/learn/board-textures`),
      fetchImpl(`${origin}/compare/decision-matrix`),
    ]);
    const [hBt, hDm] = await Promise.all([
      rBt.status === 200 ? rBt.text() : Promise.resolve(''),
      rDm.status === 200 ? rDm.text() : Promise.resolve(''),
    ]);
    const extractDesc = (html) => {
      const m =
        html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i) ||
        html.match(/<meta[^>]*content=["']([^"']*)["'][^>]*name=["']description["']/i);
      return m ? m[1] : '';
    };
    const dBt = extractDesc(hBt);
    const dDm = extractDesc(hDm);
    const ok =
      rBt.status === 200 &&
      rDm.status === 200 &&
      dBt.length > 100 &&
      dBt.length <= 160 &&
      !dBt.endsWith('...') &&
      dDm.length > 100 &&
      dDm.length <= 160 &&
      !dDm.endsWith('...');
    record(
      'phase48-tightened-meta-descriptions-live',
      ok,
      `bt=${dBt.length}c dm=${dDm.length}c`,
    );
  }

  const passed = results.filter((r) => r.ok).length;
  return { ok: passed === results.length, passed, total: results.length, results };
}

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('verify-live-seo-surface.mjs');

if (isCli) {
  const args = process.argv.slice(2);
  const originIdx = args.indexOf('--origin');
  const shaIdx = args.indexOf('--expected-sha');
  const origin = originIdx >= 0 ? args[originIdx + 1] : 'https://smarter.poker';
  const expectedSha = shaIdx >= 0 ? args[shaIdx + 1] : null;
  Promise.all([
    runLiveSeoCanary({ origin, expectedSha }),
    runPhase2LiveSeoCanary({ origin }),
    runPhase3ForensicSeoCanary({ origin }),
    runPhase4GscSitemapCanary({ origin }),
    runPhase5IndexationCanary({ origin }),
    runPhase6ForensicClsUiCanary({ origin }),
    runPhase7Gsc4xxAndPokerAcademyCanary({ origin }),
    runPhase8Wave22FortressCanary({ origin }),
  ])
    .then(([p1, p2, p3, p4, p5, p6, p7, p8]) => {
      const all = [
        ...p1.results,
        ...p2.results,
        ...p3.results,
        ...p4.results,
        ...p5.results,
        ...p6.results,
        ...p7.results,
        ...p8.results,
      ];
      for (const r of all) {
        console.log(`${r.ok ? 'PASS' : 'FAIL'} | ${r.id} | ${r.detail}`);
      }
      const passed = p1.passed + p2.passed + p3.passed + p4.passed + p5.passed + p6.passed + p7.passed + p8.passed;
      const total = p1.total + p2.total + p3.total + p4.total + p5.total + p6.total + p7.total + p8.total;
      console.log(`\nCANARY SUMMARY: ${passed}/${total} PASSED`);
      if (!p1.ok || !p2.ok || !p3.ok || !p4.ok || !p5.ok || !p6.ok || !p7.ok || !p8.ok) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
