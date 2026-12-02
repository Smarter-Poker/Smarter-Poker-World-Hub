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
  ])
    .then(([p1, p2]) => {
      const all = [...p1.results, ...p2.results];
      for (const r of all) {
        console.log(`${r.ok ? 'PASS' : 'FAIL'} | ${r.id} | ${r.detail}`);
      }
      const passed = p1.passed + p2.passed;
      const total = p1.total + p2.total;
      console.log(`\nCANARY SUMMARY: ${passed}/${total} PASSED`);
      if (!p1.ok || !p2.ok) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
