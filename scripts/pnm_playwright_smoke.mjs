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
  { path: '/hub/poker-near-me/in/nv/las-vegas', selectors: ['main#main-content', 'a[href*="/hub/daily-tournaments"]', 'a[href*="/hub/poker-near-me/compare"]'] },
  { path: '/hub/poker-near-me/claim-venue', selectors: ['main#main-content', 'input#pnm-claim-search'] },
  { path: '/hub/events-calendar', selectors: ['[data-testid="calendar-weekend-filter-btn"]', 'main#main-content'] },
];

async function main() {
  const origin = parseOrigin(process.argv.slice(2));
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  const results = [];
  const a11yIssues = [];

  // Desktop pass (1280x900)
  const desktopPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  desktopPage.on('pageerror', (e) => errors.push(`desktop[${desktopPage.url()}]: ${String(e)}`));
  for (const route of ROUTES) {
    const url = `${origin}${route.path}`;
    await desktopPage.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    for (const sel of route.selectors) {
      await desktopPage.waitForSelector(sel, { state: 'attached', timeout: 20000 });
    }
    const a11y = await desktopPage.evaluate(() => {
      const allMains = document.querySelectorAll('main');
      const mainById = document.querySelectorAll('main#main-content');
      const h1s = Array.from(document.querySelectorAll('h1'));
      const hasNonEmptyH1 = h1s.some((el) => (el.textContent || '').trim().length > 0);
      const skipLink = document.querySelector('a[href="#main-content"]');
      return {
        mainCount: allMains.length,
        mainIdCount: mainById.length,
        hasH1: hasNonEmptyH1,
        skipTargetOk: !skipLink || Boolean(document.getElementById('main-content')),
      };
    });
    const a11yOk = a11y.mainCount === 1 && a11y.mainIdCount === 1 && a11y.hasH1 && a11y.skipTargetOk;
    if (!a11yOk) {
      a11yIssues.push({ path: route.path, ...a11y });
    }
    results.push({ path: route.path, viewport: 'desktop', ok: true, a11yOk });
  }

  // Interactive E2E assertions on Desktop
  const interactions = [];
  // 1. Events Calendar weekend filter toggle (always navigate explicitly so route order cannot break it)
  await desktopPage.goto(`${origin}/hub/events-calendar`, { waitUntil: 'load', timeout: 30000 });
  const disclosureSummary = desktopPage.locator('details.ec-map-filter-disclosure:not([open]) > summary').first();
  if (await disclosureSummary.count() > 0) {
    await disclosureSummary.click();
  }
  const wkBtn = desktopPage.locator('[data-testid="calendar-weekend-filter-btn"]').first();
  await wkBtn.waitFor({ state: 'visible', timeout: 20000 });
  await wkBtn.click();
  await desktopPage.waitForFunction(
    () => document.querySelector('[data-testid="calendar-weekend-filter-btn"]')?.getAttribute('aria-pressed') === 'true',
    { timeout: 10000 }
  );
  interactions.push({ name: 'events_calendar_weekend_filter', ok: true });

  // 2. Compare rooms <-> tournaments tab toggle
  await desktopPage.goto(`${origin}/hub/poker-near-me/compare`, { waitUntil: 'load', timeout: 30000 });
  const tourTab = desktopPage.locator('button[role="tab"]:has-text("Compare Tournament Structures")').first();
  const roomTab = desktopPage.locator('button[role="tab"]:has-text("Compare Rooms")').first();
  await tourTab.waitFor({ state: 'visible', timeout: 20000 });
  await tourTab.click();
  await desktopPage.waitForFunction(
    () => Array.from(document.querySelectorAll('button[role="tab"]')).some((b) => /Compare Tournament Structures/i.test(b.textContent || '') && b.getAttribute('aria-selected') === 'true'),
    { timeout: 10000 }
  );
  await roomTab.click();
  await desktopPage.waitForFunction(
    () => Array.from(document.querySelectorAll('button[role="tab"]')).some((b) => /Compare Rooms/i.test(b.textContent || '') && b.getAttribute('aria-selected') === 'true'),
    { timeout: 10000 }
  );
  interactions.push({ name: 'compare_rooms_tournaments_toggle', ok: true });

  // 3. Compare Memberships & Rewards + Corridor Planner ICS wiring
  await desktopPage.waitForSelector('[data-testid="compare-membership-rewards"]', { state: 'attached', timeout: 15000 });
  await desktopPage.waitForSelector('[data-testid="road-trip-corridor-planner"]', { state: 'attached', timeout: 15000 });
  await desktopPage.waitForSelector('[data-testid="corridor-export-ics-btn"]', { state: 'attached', timeout: 15000 });
  interactions.push({ name: 'compare_membership_and_corridor_wiring', ok: true });

  // 4. Daily Tournaments My Plan tray + Save Radar click + Report Outdated modal + Offline Plan wiring
  await desktopPage.goto(`${origin}/hub/daily-tournaments`, { waitUntil: 'load', timeout: 30000 });
  const radarBtn = desktopPage.locator('[data-testid="daily-save-radar-btn"]').first();
  await radarBtn.waitFor({ state: 'visible', timeout: 20000 });
  await radarBtn.click();
  await desktopPage.waitForFunction(() => Boolean(window.localStorage.getItem('sp_pnm_player_radar_v1')), { timeout: 10000 });
  const planToggle = desktopPage.locator('[data-testid="daily-plan-toggle-btn"]').first();
  await planToggle.waitFor({ state: 'visible', timeout: 20000 });
  await planToggle.click();
  await desktopPage.waitForSelector('[data-testid="daily-session-plan-tray"]', { state: 'attached', timeout: 10000 });
  await desktopPage.waitForSelector('[data-testid="daily-plan-copy-link"]', { state: 'attached', timeout: 10000 });
  await desktopPage.waitForSelector('[data-testid="daily-plan-export-ics"]', { state: 'attached', timeout: 10000 });
  await desktopPage.waitForSelector('[data-testid="daily-plan-save-offline-btn"]', { state: 'attached', timeout: 10000 });
  const webcalHref = await desktopPage.locator('[data-testid="daily-webcal-subscribe-link"]').first().getAttribute('href');
  if (!webcalHref || webcalHref.includes('object') || !/\?(state=[A-Z]{2}|day=)/.test(webcalHref)) {
    throw new Error(`Invalid daily-webcal-subscribe-link href: ${webcalHref}`);
  }
  const reportBtn = desktopPage.locator('[data-testid="daily-report-outdated-btn"]').first();
  await reportBtn.waitFor({ state: 'visible', timeout: 15000 });
  await reportBtn.click();
  await desktopPage.waitForSelector('[data-testid="daily-submit-schedule-modal"]', { state: 'visible', timeout: 10000 });
  await desktopPage.waitForSelector('[data-testid="daily-report-reason-select"]', { state: 'visible', timeout: 10000 });
  interactions.push({ name: 'daily_plan_tray_and_export_wiring', ok: true });

  // 5. Events Calendar ?view=calendar deep link renders ARIA grid without clobbering to map
  await desktopPage.goto(`${origin}/hub/events-calendar?view=calendar`, { waitUntil: 'load', timeout: 30000 });
  await desktopPage.waitForSelector('[role="grid"]', { state: 'visible', timeout: 15000 });
  interactions.push({ name: 'events_calendar_view_deep_link', ok: true });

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

  // 6. Mobile 390px interactive modal open/close + zero horizontal overflow
  await mobilePage.goto(`${origin}/hub/daily-tournaments`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const mobileReportBtn = mobilePage.locator('[data-testid="daily-report-outdated-btn"]').first();
  await mobileReportBtn.waitFor({ state: 'visible', timeout: 15000 });
  await mobileReportBtn.click();
  await mobilePage.waitForSelector('[data-testid="daily-submit-schedule-modal"]', { state: 'visible', timeout: 10000 });
  const mobileModalMetrics = await mobilePage.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  if (mobileModalMetrics.scrollWidth > mobileModalMetrics.innerWidth + 2) {
    mobileOverflows.push({ path: '/hub/daily-tournaments#report-modal', ...mobileModalMetrics });
  }
  const closeModalBtn = mobilePage.locator('button[aria-label="Close Submit Schedule Modal"]').first();
  if (await closeModalBtn.count()) {
    await closeModalBtn.click();
    await mobilePage.waitForSelector('[data-testid="daily-submit-schedule-modal"]', { state: 'hidden', timeout: 10000 });
  }
  interactions.push({ name: 'mobile_daily_report_modal_and_overflow', ok: mobileModalMetrics.scrollWidth <= mobileModalMetrics.innerWidth + 2 });
  await mobilePage.close();

  // 7. Offline fallback verification (cached venue banner on browser offline event)
  const offlineCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const offlinePage = await offlineCtx.newPage();
  offlinePage.on('pageerror', (e) => errors.push(`offline[${offlinePage.url()}]: ${String(e)}`));
  await offlinePage.goto(`${origin}/hub/venues/bellagio-poker-room`, { waitUntil: 'load', timeout: 30000 });
  await offlinePage.waitForSelector('main#main-content', { state: 'attached', timeout: 15000 });
  await offlineCtx.setOffline(true);
  await offlinePage.evaluate(() => window.dispatchEvent(new Event('offline')));
  await offlinePage.waitForSelector('[data-testid="venue-offline-banner"]', { state: 'visible', timeout: 10000 });
  interactions.push({ name: 'offline_venue_cache_banner', ok: true });
  await offlineCtx.setOffline(false);
  await offlineCtx.close();

  await browser.close();
  console.log(JSON.stringify({
    origin,
    desktopPassed: results.filter((r) => r.viewport === 'desktop' && r.ok).length,
    mobilePassed: results.filter((r) => r.viewport === 'mobile' && r.ok).length,
    routesPassed: results.filter((r) => r.ok).length,
    interactionsPassed: interactions.filter((i) => i.ok).length,
    interactions,
    pageErrors: errors.length,
    mobileOverflows,
    a11yIssues,
    results,
  }, null, 2));

  if (errors.length > 0 || mobileOverflows.length > 0 || a11yIssues.length > 0) {
    if (errors.length > 0) console.error('PAGE_ERRORS:', errors);
    if (mobileOverflows.length > 0) console.error('MOBILE_OVERFLOWS:', mobileOverflows);
    if (a11yIssues.length > 0) console.error('A11Y_ISSUES:', a11yIssues);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[pnm_playwright_smoke] FAILED:', err?.message || err);
  process.exit(1);
});
