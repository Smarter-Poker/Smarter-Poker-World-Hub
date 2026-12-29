#!/usr/bin/env node
/**
 * Post-Deploy Edge Cache Warmer (Phase 72B)
 *
 * Warms Vercel's regional edge cache across the highest-traffic organic SEO
 * landers immediately after a production deploy so Googlebot, Bingbot, AI
 * crawlers, and human search clicks hit warm cache (< 100ms TTFB) instead of
 * cold SSR serverless functions.
 *
 * Usage:
 *   node scripts/seo/warm-edge-cache.mjs
 *   node scripts/seo/warm-edge-cache.mjs --dry-run
 */

const BASE = 'https://smarter.poker';

export const PRIORITY_EDGE_URLS = [
  '/',
  '/daily-tournaments',
  '/daily-tournaments/tonight',
  '/daily-tournaments/under-100',
  '/daily-tournaments/guaranteed',
  '/daily-tournaments/california',
  '/daily-tournaments/nevada',
  '/daily-tournaments/texas',
  '/daily-tournaments/florida',
  '/poker-rooms',
  '/poker-rooms/states/nevada',
  '/poker-rooms/states/california',
  '/poker-rooms/states/texas',
  '/poker-rooms/states/florida',
  '/poker-rooms/guides/las-vegas',
  '/poker-rooms/guides/los-angeles',
  '/poker-series/2027',
  '/poker-series/2027/wsop-2027-schedule',
  '/poker-series/2027/wpt-2027-schedule',
  '/poker-series/2027/rungood-poker-series-2027-schedule',
  '/freerolls',
  '/daily-spot',
  '/tools/poker-odds-calculator',
  '/tools/icm-calculator',
  '/tools/pot-odds-calculator',
  '/tools/rake-calculator',
  '/tools/bankroll-calculator',
  '/club-commander',
  '/club-commander/best-poker-room-management-software',
  '/club-commander/vs-lynx-poker',
  '/club-commander/vs-the-tournament-director',
  '/club-commander/demo',
  '/club-commander/compare',
  '/club-commander/2027-cardroom-benchmark',
  '/club-commander/room-audit',
  '/club-commander/startup-cost-calculator',
  '/club-commander/blind-structures',
  '/club-commander/payout-structures',
  '/club-commander/hardware-guide',
  '/club-commander/home-game-and-league-software',
  '/hub/home-games',
  '/hub/home-games/in',
  '/hub/home-games/host-guide',
  '/club-commander/home-game-partners',
  '/club-commander/home-game-templates',
  '/club-commander/bar-poker-league-software',
  '/club-commander/charity-poker-tournament-software',
  '/club-commander/home-game-qr-poster',
  '/club-commander/migrate-home-game-to-club-commander',
  '/club-commander/vs-blind-valet',
  '/club-commander/vs-pokernow',
  '/club-commander/vs-blinds-are-up',
  '/club-commander/vs-pokerrrr-2',
  '/club-commander/vs-pokerbros',
  '/club-commander/vs-clubgg',
  '/club-commander/corporate-and-office-poker-nights',
  '/club-commander/vs-pppoker',
  '/club-commander/college-and-fraternity-poker-nights',
  '/club-commander/bachelor-party-and-private-event-poker',
  '/club-commander/vs-poker-timer-pro',
  '/club-commander/vs-easy-poker',
  '/club-commander/home-game-cash-settlement-and-ledger-software',
  '/club-commander/weekly-home-poker-league-points-and-standings',
  '/club-commander/home-game-poker-rules-and-variants',
  '/club-commander/2027-home-game-benchmark',
  '/club-commander/vs-chips-of-fury',
  '/club-commander/vs-poker-ledger',
  '/club-commander/nonprofit-and-community-poker-fundraisers',
  '/club-commander/home-game-bounty-and-reentry-tournaments',
  '/es/juegos-poker-caseros',
  '/pt/jogos-poker-caseiros',
  '/fr/parties-poker-maison',
  '/de/poker-heimspiele',
  '/features/home-poker-games',
  '/compare/best-poker-home-game-apps',
  '/compare/smarter-poker-vs-chips-of-fury',
  '/compare/smarter-poker-vs-pokerrrr-2',
  '/compare/best-free-gto-poker-trainers-2027',
  '/compare/best-poker-trivia-and-quiz-apps',
  '/compare/best-free-poker-bankroll-tracker-apps',
  '/compare/best-poker-dealer-toke-tracker-apps',
  '/compare/best-ai-poker-coaches-2027',
  '/compare/best-free-online-poker-clubs-with-friends',
  '/compare/free-poker-academy-vs-paid-poker-courses',
  '/compare/smarter-poker-vs-live-poker-theory',
  '/compare/smarter-poker-vs-pokerstars-learn',
  '/compare/best-live-poker-room-finders',
  '/compare',
  '/tools',
  '/tools/embeds',
  '/learn',
  '/glossary',
  '/research',
  '/guides/how-to-run-a-poker-home-game-league',
  '/es/herramientas-poker',
  '/es/club-commander',
  '/es/poker-academy',
  '/es/poker-trivia',
  '/pt/ferramentas-poker',
  '/pt/club-commander',
  '/pt/poker-academy',
  '/pt/poker-trivia',
];

async function run() {
  const dryRun = process.argv.includes('--dry-run');
  if (dryRun) {
    console.log(`[warm-edge-cache] dry-run: ${PRIORITY_EDGE_URLS.length} URLs configured.`);
    return;
  }

  let okCount = 0;
  let slowCount = 0;
  const failures = [];

  for (let i = 0; i < PRIORITY_EDGE_URLS.length; i += 6) {
    const batch = PRIORITY_EDGE_URLS.slice(i, i + 6);
    const results = await Promise.all(
      batch.map(async (relPath) => {
        const url = `${BASE}${relPath}`;
        const t0 = Date.now();
        try {
          const res = await fetch(url, {
            method: 'GET',
            headers: { 'User-Agent': 'SmarterPoker-EdgeWarmer/1.0' },
          });
          await res.arrayBuffer();
          const ms = Date.now() - t0;
          const cache = res.headers.get('x-vercel-cache') || 'UNKNOWN';
          return { relPath, status: res.status, ms, cache };
        } catch (err) {
          return { relPath, status: 0, ms: Date.now() - t0, cache: 'ERR', error: String(err?.message || err) };
        }
      })
    );
    for (const r of results) {
      if (r.status === 200) {
        okCount += 1;
        if (r.ms > 600) slowCount += 1;
      } else {
        failures.push(r);
      }
    }
  }

  console.log(
    `[warm-edge-cache] Warmed ${okCount}/${PRIORITY_EDGE_URLS.length} URLs (${slowCount} > 600ms, ${failures.length} non-200).`
  );
  if (failures.length > 0) {
    for (const f of failures) {
      console.error(`  FAIL ${f.relPath} -> HTTP ${f.status} (${f.error || f.cache})`);
    }
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run();
}
