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

async function run() {
  if (process.argv.includes('--dry-run')) {
    console.log(`[top-25-money-audit] dry-run: ${TOP_25_MONEY_PAGES.length} money pages configured.`);
    return;
  }

  let failures = 0;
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

    const titleLen = titleMatch ? titleMatch[1].trim().length : 0;
    const descLen = descMatch ? descMatch[1].trim().length : 0;
    const ok = res.status === 200 && titleLen >= 20 && descLen >= 80 && canonCount === 1;
    if (!ok) failures += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${res.status} ${ms}ms ${rel} (title=${titleLen}ch, desc=${descLen}ch, canon=${canonCount})`);
  }

  // Verify ?embed=1 emits X-Robots-Tag: noindex, follow for crawl-budget hygiene
  const embedRes = await fetch(`${BASE}/tools/home-game-director?embed=1`);
  const xRobots = String(embedRes.headers.get('x-robots-tag') || '').toLowerCase();
  const embedOk = embedRes.status === 200 && xRobots.includes('noindex');
  if (!embedOk) failures += 1;
  console.log(`${embedOk ? 'PASS' : 'FAIL'} ${embedRes.status} /tools/home-game-director?embed=1 (x-robots-tag=${xRobots || 'MISSING'})`);

  console.log(`[top-25-money-audit] Summary: ${TOP_25_MONEY_PAGES.length + 1 - failures}/${TOP_25_MONEY_PAGES.length + 1} passed.`);
  if (failures > 0) process.exit(1);
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));
if (isMain) {
  run().catch((err) => {
    console.error('[top-25-money-audit] ERROR:', err);
    process.exit(1);
  });
}
