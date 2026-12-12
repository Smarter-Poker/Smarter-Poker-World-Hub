#!/usr/bin/env node
/**
 * Reusable 6-Route Post-Deploy Headless Playwright Smoke Verifier for Poker Near Me.
 * Usage:
 *   PLAYWRIGHT_BROWSERS_PATH="$HOME/Library/Caches/ms-playwright" \
 *     node scripts/pnm_playwright_smoke.mjs --origin https://smarter.poker
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

function parseOrigin(argv) {
  const idx = argv.indexOf('--origin');
  const raw = idx >= 0 && argv[idx + 1] ? argv[idx + 1] : 'https://smarter.poker';
  return raw.replace(/\/+$/, '');
}

const ROUTES = [
  { path: '/hub/daily-tournaments', selectors: ['[data-testid="daily-time-slot-filter"]', '[data-testid="daily-value-filter-btn"]', '[data-testid="daily-export-csv-btn"]'] },
  { path: '/hub/poker-near-me/compare', selectors: ['[data-testid="road-trip-corridor-planner"]', 'button:has-text("Print Comparison")'] },
  { path: '/hub/venues/bellagio-poker-room', selectors: ['[data-testid="venue-compare-room-link"]', '[data-testid="venue-nightly-filter-btn"]'] },
  { path: '/hub/poker-series', selectors: ['a[href="#main-content"]', 'main#main-content'] },
  { path: '/hub/poker-tours', selectors: ['[data-testid="tour-state-filter"]', '[data-testid="tour-gtd-filter"]'] },
  { path: '/hub/tours/WSOP', selectors: ['[data-testid="festival-budget-estimator"]', 'main#main-content'] },
];

async function main() {
  const origin = parseOrigin(process.argv.slice(2));
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const results = [];
  for (const route of ROUTES) {
    const url = `${origin}${route.path}`;
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    for (const sel of route.selectors) {
      await page.waitForSelector(sel, { state: 'attached', timeout: 20000 });
    }
    results.push({ path: route.path, ok: true });
  }

  await browser.close();
  console.log(JSON.stringify({ origin, routesPassed: results.length, pageErrors: errors.length, results }, null, 2));
  if (errors.length > 0) {
    console.error('PAGE_ERRORS:', errors);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[pnm_playwright_smoke] FAILED:', err?.message || err);
  process.exit(1);
});
