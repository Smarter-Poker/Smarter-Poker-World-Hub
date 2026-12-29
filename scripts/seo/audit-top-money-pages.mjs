#!/usr/bin/env node
/**
 * Top-25 Money Pages Quality, CTR & Crawl-Hygiene Live Audit (Phase 95)
 *
 * Verifies live on https://smarter.poker that the Top-25 highest-value organic
 * landing pages return HTTP 200, valid <title> and <meta description>, a single
 * canonical tag, and that ?embed=1 tool variants emit `X-Robots-Tag: noindex, follow`
 * so Googlebot never wastes crawl budget on iframe embed duplicates.
 *
 * Usage:
 *   node scripts/seo/audit-top-money-pages.mjs --dry-run
 *   node scripts/seo/audit-top-money-pages.mjs
 */

const BASE = process.env.SITE_URL || 'https://smarter.poker';

export const TOP_25_MONEY_PAGES = [
  '/',
  '/daily-tournaments',
  '/daily-tournaments/tonight',
  '/poker-rooms',
  '/poker-rooms/states/nevada',
  '/poker-rooms/states/texas',
  '/poker-rooms/states/california',
  '/poker-rooms/states/florida',
  '/freerolls',
  '/daily-spot',
  '/tools/poker-odds-calculator',
  '/tools/icm-calculator',
  '/tools/pot-odds-calculator',
  '/tools/bankroll-calculator',
  '/tools/home-game-director',
  '/tools/home-game-kit',
  '/club-commander',
  '/club-commander/demo',
  '/club-commander/best-poker-room-management-software',
  '/club-commander/home-game-and-league-software',
  '/club-commander/vs-blind-valet',
  '/club-commander/vs-bravo-poker-live',
  '/hub/home-games',
  '/hub/home-games/in',
  '/hub/home-games/host-guide',
];

export const SESSION_CHAIN_REQUIRED_PATHS = new Set(
  TOP_25_MONEY_PAGES.filter((p) => p !== '/')
);

export const TOOL_SHELL_SESSION_CHAIN_PROBES = [
  '/tools/rake-calculator',
  '/tools/push-fold-calculator',
  '/tools/spr-calculator',
  '/tools/outs-calculator',
  '/tools/variance-calculator',
];

export const SECONDARY_HUB_SESSION_CHAIN_PROBES = [
  '/learn',
  '/research',
  '/compare',
  '/poker-series/2027',
  '/hub/trivia/quiz',
];

export const LONGTAIL_CLUSTER_PROBES = [
  '/poker-rooms/guides/las-vegas',
  '/learn/hud-stats/vpip',
  '/compare/decision-matrix',
  '/features',
];

export const DIRECTORY_INDEX_PROBES = [
  '/tools',
  '/poker-rooms/guides',
  '/learn/formulas',
  '/learn/hud-stats',
  '/learn/leaks',
  '/charity',
];

export const HREFLANG_RECIPROCITY_PROBES = [
  '/es/herramientas-poker',
  '/pt/ferramentas-poker',
  '/es/juegos-poker-caseros',
  '/pt/jogos-poker-caseiros',
];

export const NOINDEX_QUERY_PROBES = [
  '/tools/home-game-director?embed=1',
  '/tools/poker-odds-calculator?embed=1',
  '/tools/home-game-kit?print=1',
  '/daily-spot?embed=1',
  '/club-commander/demo?embed=1',
  '/tools/rake-calculator?embed=1',
  '/daily-tournaments?embed=1',
  '/daily-tournaments/tonight?embed=1',
];

function validateJsonLdBlocks(html) {
  const matches = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  let valid = 0;
  let invalid = 0;
  for (const m of matches) {
    try {
      JSON.parse(m[1]);
      valid += 1;
    } catch (_) {
      invalid += 1;
    }
  }
  return { valid, invalid };
}

async function run() {
  if (process.argv.includes('--dry-run')) {
    console.log(
      `[top-25-money-audit] dry-run: ${TOP_25_MONEY_PAGES.length} money pages, ${SESSION_CHAIN_REQUIRED_PATHS.size} session-chain pages, ${TOOL_SHELL_SESSION_CHAIN_PROBES.length} universal tool-shell probes, ${SECONDARY_HUB_SESSION_CHAIN_PROBES.length} secondary hub probes, ${LONGTAIL_CLUSTER_PROBES.length} longtail probes, ${DIRECTORY_INDEX_PROBES.length} directory index probes, ${HREFLANG_RECIPROCITY_PROBES.length} hreflang probes, ${NOINDEX_QUERY_PROBES.length} crawl-hygiene probes, 3 crawl-infra checks configured.`
    );
    return;
  }

  let failures = 0;
  const seenTitles = new Map();
  const seenDescs = new Map();
  for (const rel of TOP_25_MONEY_PAGES) {
    const url = `${BASE}${rel}`;
    const t0 = Date.now();
    const res = await fetch(url, { headers: { 'User-Agent': 'SmarterPokerTop25Audit/1.0' } });
    const html = await res.text();
    const ms = Date.now() - t0;

    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
    const canonCount = (html.match(/<link[^>]+rel=["']canonical["'][^>]*>/gi) || []).length;

    const titleText = titleMatch ? titleMatch[1].trim() : '';
    const descText = descMatch ? descMatch[1].trim() : '';
    const titleLen = titleText.length;
    const descLen = descText.length;
    const dupTitle = titleText && seenTitles.has(titleText);
    const dupDesc = descText && seenDescs.has(descText);
    if (titleText) seenTitles.set(titleText, rel);
    if (descText) seenDescs.set(descText, rel);

    const needsChain = SESSION_CHAIN_REQUIRED_PATHS.has(rel);
    const hasChain = !needsChain || html.includes('next-step-session-chain');
    const jsonLd = validateJsonLdBlocks(html);
    const direct200 = res.status === 200 && !res.redirected;
    const ok =
      direct200 &&
      titleLen >= 20 &&
      titleLen <= 62 &&
      descLen >= 80 &&
      descLen <= 160 &&
      !dupTitle &&
      !dupDesc &&
      canonCount === 1 &&
      jsonLd.valid >= 1 &&
      jsonLd.invalid === 0 &&
      hasChain;
    if (!ok) failures += 1;
    console.log(
      `${ok ? 'PASS' : 'FAIL'} ${res.status} ${ms}ms ${rel} (title=${titleLen}ch, desc=${descLen}ch, canon=${canonCount}, ld=${jsonLd.valid}/${jsonLd.invalid}${dupTitle ? ', DUP_TITLE' : ''}${dupDesc ? ', DUP_DESC' : ''}${needsChain ? `, chain=${hasChain}` : ''})`
    );
  }

  // Verify universal ToolPageShell session chaining on representative calculator pages
  for (const rel of TOOL_SHELL_SESSION_CHAIN_PROBES) {
    const t0 = Date.now();
    const res = await fetch(`${BASE}${rel}`, { headers: { 'User-Agent': 'SmarterPokerTop25Audit/1.0' } });
    const html = await res.text();
    const ms = Date.now() - t0;
    const canonCount = (html.match(/<link[^>]+rel=["']canonical["'][^>]*>/gi) || []).length;
    const hasChain = html.includes('next-step-session-chain');
    const ok = res.status === 200 && !res.redirected && canonCount === 1 && hasChain;
    if (!ok) failures += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${res.status} ${ms}ms ${rel} (canon=${canonCount}, chain=${hasChain})`);
  }

  // Verify Phase 99 secondary content & discovery hubs
  for (const rel of SECONDARY_HUB_SESSION_CHAIN_PROBES) {
    const t0 = Date.now();
    const res = await fetch(`${BASE}${rel}`, { headers: { 'User-Agent': 'SmarterPokerTop25Audit/1.0' } });
    const html = await res.text();
    const ms = Date.now() - t0;
    const canonCount = (html.match(/<link[^>]+rel=["']canonical["'][^>]*>/gi) || []).length;
    const hasChain = html.includes('next-step-session-chain');
    const ok = res.status === 200 && !res.redirected && canonCount === 1 && hasChain;
    if (!ok) failures += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${res.status} ${ms}ms ${rel} (canon=${canonCount}, chain=${hasChain})`);
  }

  // Verify Phase 100 long-tail cluster templates
  for (const rel of LONGTAIL_CLUSTER_PROBES) {
    const t0 = Date.now();
    const res = await fetch(`${BASE}${rel}`, { headers: { 'User-Agent': 'SmarterPokerTop25Audit/1.0' } });
    const html = await res.text();
    const ms = Date.now() - t0;
    const canonCount = (html.match(/<link[^>]+rel=["']canonical["'][^>]*>/gi) || []).length;
    const hasChain = html.includes('next-step-session-chain');
    const ok = res.status === 200 && !res.redirected && canonCount === 1 && hasChain;
    if (!ok) failures += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${res.status} ${ms}ms ${rel} (canon=${canonCount}, chain=${hasChain})`);
  }

  // Verify Phase 101 directory index hubs
  for (const rel of DIRECTORY_INDEX_PROBES) {
    const t0 = Date.now();
    const res = await fetch(`${BASE}${rel}`, { headers: { 'User-Agent': 'SmarterPokerTop25Audit/1.0' } });
    const html = await res.text();
    const ms = Date.now() - t0;
    const canonCount = (html.match(/<link[^>]+rel=["']canonical["'][^>]*>/gi) || []).length;
    const hasChain = html.includes('next-step-session-chain');
    const ok = res.status === 200 && !res.redirected && canonCount === 1 && hasChain;
    if (!ok) failures += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${res.status} ${ms}ms ${rel} (canon=${canonCount}, chain=${hasChain})`);
  }

  // Verify Phase 100/101 bilingual hreflang reciprocity (en, es, pt) + session chaining
  for (const rel of HREFLANG_RECIPROCITY_PROBES) {
    const t0 = Date.now();
    const res = await fetch(`${BASE}${rel}`, { headers: { 'User-Agent': 'SmarterPokerTop25Audit/1.0' } });
    const html = await res.text();
    const ms = Date.now() - t0;
    const canonCount = (html.match(/<link[^>]+rel=["']canonical["'][^>]*>/gi) || []).length;
    const hasEn = /hreflang=["']en["']/i.test(html);
    const hasEs = /hreflang=["']es["']/i.test(html);
    const hasPt = /hreflang=["']pt["']/i.test(html);
    const hasChain = html.includes('next-step-session-chain');
    const ok = res.status === 200 && !res.redirected && canonCount === 1 && hasEn && hasEs && hasPt && hasChain;
    if (!ok) failures += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${res.status} ${ms}ms ${rel} (canon=${canonCount}, hreflang=en:${hasEn}/es:${hasEs}/pt:${hasPt}, chain=${hasChain})`);
  }

  // Verify ?embed=1 and ?print=1 emit X-Robots-Tag: noindex, follow for crawl-budget hygiene
  for (const probe of NOINDEX_QUERY_PROBES) {
    const probeRes = await fetch(`${BASE}${probe}`);
    const xRobots = String(probeRes.headers.get('x-robots-tag') || '').toLowerCase();
    const probeOk = probeRes.status === 200 && xRobots.includes('noindex');
    if (!probeOk) failures += 1;
    console.log(`${probeOk ? 'PASS' : 'FAIL'} ${probeRes.status} ${probe} (x-robots-tag=${xRobots || 'MISSING'})`);
  }

  // Verify live robots.txt, sitemap.xml, and llms.txt crawl infrastructure
  const robotsRes = await fetch(`${BASE}/robots.txt`);
  const robotsTxt = await robotsRes.text();
  const robotsOk =
    robotsRes.status === 200 &&
    !/Disallow:\s*\/(?:tools|poker-rooms|daily-tournaments|club-commander|llms\.txt)\b/i.test(robotsTxt);
  if (!robotsOk) failures += 1;
  console.log(`${robotsOk ? 'PASS' : 'FAIL'} ${robotsRes.status} /robots.txt (ai-and-seo-paths-open=${robotsOk})`);

  const sitemapRes = await fetch(`${BASE}/sitemap.xml`);
  const sitemapXml = await sitemapRes.text();
  const sitemapOk = sitemapRes.status === 200 && /<(?:sitemapindex|urlset)\b/i.test(sitemapXml);
  if (!sitemapOk) failures += 1;
  console.log(`${sitemapOk ? 'PASS' : 'FAIL'} ${sitemapRes.status} /sitemap.xml (valid-xml=${sitemapOk})`);

  const llmsRes = await fetch(`${BASE}/llms.txt`);
  const llmsTxt = await llmsRes.text();
  const llmsOk = llmsRes.status === 200 && llmsTxt.includes('https://smarter.poker');
  if (!llmsOk) failures += 1;
  console.log(`${llmsOk ? 'PASS' : 'FAIL'} ${llmsRes.status} /llms.txt (len=${llmsTxt.length})`);

  const totalChecks =
    TOP_25_MONEY_PAGES.length +
    TOOL_SHELL_SESSION_CHAIN_PROBES.length +
    SECONDARY_HUB_SESSION_CHAIN_PROBES.length +
    LONGTAIL_CLUSTER_PROBES.length +
    DIRECTORY_INDEX_PROBES.length +
    HREFLANG_RECIPROCITY_PROBES.length +
    NOINDEX_QUERY_PROBES.length +
    3;
  console.log(`[top-25-money-audit] Summary: ${totalChecks - failures}/${totalChecks} passed.`);
  if (failures > 0) process.exit(1);
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));
if (isMain) {
  run().catch((err) => {
    console.error('[top-25-money-audit] ERROR:', err);
    process.exit(1);
  });
}
