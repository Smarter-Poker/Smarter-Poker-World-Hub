#!/usr/bin/env node
/**
 * Reusable 6-Route Post-Deploy Headless Playwright Smoke Verifier for Poker Near Me.
 * Verifies BOTH Desktop (1280x900) and Mobile (390x844) viewports:
 *   - zero uncaught pageerrors
 *   - all required interactive selectors attached
 *   - zero mobile horizontal overflow (scrollWidth <= innerWidth + 2)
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
  const errors = [];
  const results = [];

  // Desktop pass (1280x900)
  const desktopPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  desktopPage.on('pageerror', (e) => errors.push(`desktop: ${String(e)}`));
  for (const route of ROUTES) {
    const url = `${origin}${route.path}`;
    await desktopPage.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    for (const sel of route.selectors) {
      await desktopPage.waitForSelector(sel, { state: 'attached', timeout: 20000 });
    }
    results.push({ path: route.path, viewport: 'desktop', ok: true });
  }
  await desktopPage.close();

  // Mobile pass (390x844) — checks zero horizontal overflow
  const mobilePage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  mobilePage.on('pageerror', (e) => errors.push(`mobile: ${String(e)}`));
  const mobileOverflows = [];
  for (const route of ROUTES) {
    const url = `${origin}${route.path}`;
    await mobilePage.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await mobilePage.waitForSelector('main#main-content', { state: 'attached', timeout: 20000 });
    const metrics = await mobilePage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    const overflow = metrics.scrollWidth > metrics.innerWidth + 2;
    if (overflow) {
      mobileOverflows.push({ path: route.path, ...metrics });
    }
    results.push({ path: route.path, viewport: 'mobile', ok: !overflow, ...metrics });
  }
  await mobilePage.close();

  await browser.close();
  console.log(JSON.stringify({
    origin,
    desktopPassed: results.filter((r) => r.viewport === 'desktop' && r.ok).length,
    mobilePassed: results.filter((r) => r.viewport === 'mobile' && r.ok).length,
    routesPassed: results.filter((r) => r.ok).length,
    pageErrors: errors.length,
    mobileOverflows,
    results,
  }, null, 2));

  if (errors.length > 0 || mobileOverflows.length > 0) {
    if (errors.length > 0) console.error('PAGE_ERRORS:', errors);
    if (mobileOverflows.length > 0) console.error('MOBILE_OVERFLOWS:', mobileOverflows);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[pnm_playwright_smoke] FAILED:', err?.message || err);
  process.exit(1);
});
