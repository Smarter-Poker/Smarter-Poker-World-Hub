#!/usr/bin/env node
/**
 * Live Post-Deploy JSON-LD Schema & TTFB Canary (Phase 77)
 *
 * Fetches priority live organic & Club Commander URLs after a production
 * deploy, parses every <script type="application/ld+json"> block in the live
 * HTML, verifies valid JSON, single canonical tag, and zero ImageObject nodes
 * missing `license` or `acquireLicensePage`, and reports TTFB latencies.
 *
 * Usage:
 *   node scripts/seo/audit-live-schema-and-ttfb.mjs --dry-run
 *   node scripts/seo/audit-live-schema-and-ttfb.mjs
 */

const BASE = 'https://smarter.poker';

export const CANARY_URLS = [
  '/',
  '/daily-tournaments',
  '/poker-rooms',
  '/poker-series/2027',
  '/daily-spot',
  '/freerolls',
  '/compare',
  '/tools/embeds',
  '/tools/poker-odds-calculator',
  '/tools/icm-calculator',
  '/club-commander',
  '/club-commander/demo',
  '/club-commander/compare',
  '/club-commander/2027-cardroom-benchmark',
  '/club-commander/startup-cost-calculator',
  '/club-commander/cities/las-vegas',
  '/club-commander/states/texas',
  '/club-commander/global/london',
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
  '/es/herramientas-poker',
  '/pt/ferramentas-poker',
];

function collectImageObjectViolations(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectImageObjectViolations(item, out);
    return out;
  }
  const t = node['@type'];
  const isImageObject = t === 'ImageObject' || (Array.isArray(t) && t.includes('ImageObject'));
  if (isImageObject) {
    if (!node.license || !node.acquireLicensePage) {
      out.push(node.url || node.contentUrl || '(unnamed-image)');
    }
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') collectImageObjectViolations(val, out);
  }
  return out;
}

async function run() {
  const dryRun = process.argv.includes('--dry-run');
  if (dryRun) {
    console.log(`[live-schema-canary] dry-run: ${CANARY_URLS.length} priority URLs configured.`);
    return;
  }

  let failures = 0;
  let slowCount = 0;
  for (const rel of CANARY_URLS) {
    const url = `${BASE}${rel}`;
    const t0 = Date.now();
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'SmarterPokerSchemaCanary/1.0' } });
      const html = await res.text();
      const ms = Date.now() - t0;
      if (ms > 600) slowCount += 1;

      const canonicalMatches = html.match(/<link[^>]+rel=["']canonical["'][^>]*>/gi) || [];
      const ldMatches = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
      const imageViolations = [];
      let jsonErrors = 0;
      for (const m of ldMatches) {
        try {
          const parsed = JSON.parse(m[1]);
          collectImageObjectViolations(parsed, imageViolations);
        } catch (_e) {
          jsonErrors += 1;
        }
      }

      const ok = res.status === 200 && canonicalMatches.length === 1 && jsonErrors === 0 && imageViolations.length === 0;
      if (!ok) failures += 1;
      console.log(
        `${ok ? 'PASS' : 'FAIL'} ${res.status} ${ms}ms ${rel} (ld=${ldMatches.length}, canon=${canonicalMatches.length}, imgIssues=${imageViolations.length}, jsonErr=${jsonErrors})`
      );
    } catch (err) {
      failures += 1;
      console.log(`FAIL ERR ${rel}: ${err?.message || err}`);
    }
  }

  console.log(`\n[live-schema-canary] Summary: ${CANARY_URLS.length - failures}/${CANARY_URLS.length} passed (${slowCount} > 600ms).`);
  if (failures > 0) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch((err) => {
    console.error(`[live-schema-canary] ${err?.message || err}`);
    process.exit(1);
  });
}
