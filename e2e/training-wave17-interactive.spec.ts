/**
 * Wave 17 Interactive Surfaces, Mobile Viewport Hygiene & API Contract E2E Gate
 * -----------------------------------------------------------------------------
 * Targets process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000'.
 * Verifies 375x812 phone viewport hygiene (zero horizontal overflow, zero
 * pageerror, zero signed-out 401s), Wave 17 flagship UI markers across upgraded
 * calculators/tools, and the fail-closed replay-hand-drill API contract.
 */
import { expect, test, type Page } from '@playwright/test';

const BASE_URL = (process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const BASE_ORIGIN = new URL(BASE_URL).origin;
const MOBILE_VIEWPORT = { width: 375, height: 812 };

test.use({ storageState: { cookies: [], origins: [] } });

type PageMonitors = {
  pageErrors: string[];
  unauthorized: string[];
};

function attachPageMonitors(page: Page): PageMonitors {
  const monitors: PageMonitors = { pageErrors: [], unauthorized: [] };
  page.on('pageerror', (err) => {
    monitors.pageErrors.push(String(err?.message || err).slice(0, 300));
  });
  page.on('response', (response) => {
    if (response.status() !== 401) return;
    try {
      const parsed = new URL(response.url());
      if (parsed.origin === BASE_ORIGIN) {
        monitors.unauthorized.push(`${response.request().method()} ${parsed.pathname}`);
      }
    } catch {
      // Ignore non-standard response URLs.
    }
  });
  return monitors;
}

async function assertNoHorizontalOverflow(page: Page, routeLabel: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    metrics.scrollWidth,
    `${routeLabel} overflowed horizontally at 375px: scrollWidth=${metrics.scrollWidth}, clientWidth=${metrics.clientWidth}`,
  ).toBeLessThanOrEqual(metrics.clientWidth + 2);
}

test.describe('Wave 17 Interactive Surfaces & Mobile Hygiene', () => {
  test('/hub/training/icm-calculator at 375x812: PKO Bounty mode toggles cleanly with zero overflow or 401s', async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    const monitors = attachPageMonitors(page);

    await page.goto(`${BASE_URL}/hub/training/icm-calculator`, { waitUntil: 'domcontentloaded' });
    const pkoPanel = page.locator('[data-icm-pko-mode="true"]').first();
    await expect(pkoPanel).toBeVisible({ timeout: 30_000 });

    const pkoButton = pkoPanel.getByRole('button', { name: /pko|bounty/i }).first();
    const fallbackControl = pkoPanel.locator('button, input[type="checkbox"], [role="switch"]').first();
    if ((await pkoButton.count()) > 0) {
      await pkoButton.click();
    } else if ((await fallbackControl.count()) > 0) {
      await fallbackControl.click();
    } else {
      await pkoPanel.click();
    }
    await page.waitForTimeout(400);

    await assertNoHorizontalOverflow(page, '/hub/training/icm-calculator');
    expect(monitors.pageErrors, 'uncaught page errors on /hub/training/icm-calculator').toEqual([]);
    expect(monitors.unauthorized, 'unexpected signed-out 401 requests on /hub/training/icm-calculator').toEqual([]);
  });

  test('/hub/training/equity-calculator at 375x812: multiway MDF/equity panel and PLO taxonomy visible with zero overflow', async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    const monitors = attachPageMonitors(page);

    await page.goto(`${BASE_URL}/hub/training/equity-calculator`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-equity-multiway-panel="true"]').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-equity-plo-taxonomy="true"]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(400);

    await assertNoHorizontalOverflow(page, '/hub/training/equity-calculator');
    expect(monitors.pageErrors, 'uncaught page errors on /hub/training/equity-calculator').toEqual([]);
    expect(monitors.unauthorized, 'unexpected signed-out 401 requests on /hub/training/equity-calculator').toEqual([]);
  });

  test('/hub/training/preflop-charts at 375x812: range diff and save-range controls visible with zero 401s', async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    const monitors = attachPageMonitors(page);

    await page.goto(`${BASE_URL}/hub/training/preflop-charts`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-preflop-range-diff="true"]').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-preflop-save-range="true"]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(400);

    await assertNoHorizontalOverflow(page, '/hub/training/preflop-charts');
    expect(monitors.pageErrors, 'uncaught page errors on /hub/training/preflop-charts').toEqual([]);
    expect(monitors.unauthorized, 'unexpected signed-out 401 requests on /hub/training/preflop-charts').toEqual([]);
  });

  test('/hub/training/solutions at 375x812: board texture filters visible with zero overflow or 401s', async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    const monitors = attachPageMonitors(page);

    await page.goto(`${BASE_URL}/hub/training/solutions`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-solutions-texture-filters="true"]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(400);

    await assertNoHorizontalOverflow(page, '/hub/training/solutions');
    expect(monitors.pageErrors, 'uncaught page errors on /hub/training/solutions').toEqual([]);
    expect(monitors.unauthorized, 'unexpected signed-out 401 requests on /hub/training/solutions').toEqual([]);
  });

  test('/hub/training/tournament-prep at 375x812: PKO bounty slider visible with zero overflow or 401s', async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    const monitors = attachPageMonitors(page);

    await page.goto(`${BASE_URL}/hub/training/tournament-prep`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-tournament-pko-slider="true"]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(400);

    await assertNoHorizontalOverflow(page, '/hub/training/tournament-prep');
    expect(monitors.pageErrors, 'uncaught page errors on /hub/training/tournament-prep').toEqual([]);
    expect(monitors.unauthorized, 'unexpected signed-out 401 requests on /hub/training/tournament-prep').toEqual([]);
  });

  test('/hub/training/multi-table: start session shows live performance ticker & auto-advance toggle with zero pageerror', async ({ page }) => {
    const monitors = attachPageMonitors(page);

    await page.goto(`${BASE_URL}/hub/training/multi-table`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-multitable-preset-summary="true"]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(300);
    expect(monitors.unauthorized, 'unexpected signed-out 401 requests on /hub/training/multi-table setup screen').toEqual([]);

    await page.getByRole('button', { name: /Start 2 Tables/i }).click();
    await expect(page.locator('[data-multitable-live-ticker="true"]').first()).toBeVisible({ timeout: 30_000 });
    const autoBtn = page.locator('[data-multitable-auto-advance="true"]').first();
    await expect(autoBtn).toBeVisible({ timeout: 15_000 });
    const beforePressed = await autoBtn.getAttribute('aria-pressed');
    await autoBtn.click();
    const afterPressed = await autoBtn.getAttribute('aria-pressed');
    expect(afterPressed, 'Auto-Advance toggle must flip aria-pressed on click').not.toBe(beforePressed);
    await page.waitForTimeout(400);

    expect(monitors.pageErrors, 'uncaught page errors on /hub/training/multi-table').toEqual([]);
  });

  test('/api/training/replay-hand-drill returns 401 fail-closed with Server-Timing header when signed out', async ({ request }) => {
    const res = await request.get(`${BASE_URL}/api/training/replay-hand-drill`);
    expect(res.status(), 'Unauthenticated GET /api/training/replay-hand-drill must fail closed with 401').toBe(401);
    const serverTiming = res.headers()['server-timing'] || '';
    expect(serverTiming.length, 'GET /api/training/replay-hand-drill must emit Server-Timing header').toBeGreaterThan(0);
  });
});
