/**
 * Wave 16 Mobile Viewport Hygiene & Training Core Flows E2E Gate
 * -----------------------------------------------------------------------------
 * Targets process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000'.
 * Verifies 375x812 phone viewport hygiene (zero horizontal overflow, zero
 * pageerror, zero signed-out 401s), Wave 15 & Wave 16 flagship UI markers,
 * live natural-language hand parsing, and public/fail-closed API contracts.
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

test.describe('Wave 16 Mobile Device Gate & Training Flows', () => {
  test('/hub/training at 375x812: zero overflow, zero pageerror, zero signed-out 401, dock & daily warmup visible', async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    const monitors = attachPageMonitors(page);

    await page.goto(`${BASE_URL}/hub/training`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-training-daily-warmup="true"]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(500);
    await assertNoHorizontalOverflow(page, '/hub/training');

    await page.goto(`${BASE_URL}/hub/training?tab=tools`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-training-workspace-dock="true"]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(500);

    await assertNoHorizontalOverflow(page, '/hub/training?tab=tools');
    expect(monitors.pageErrors, 'uncaught page errors on /hub/training').toEqual([]);
    expect(monitors.unauthorized, 'unexpected signed-out 401 requests on /hub/training').toEqual([]);
  });

  test('/hub/training/spot-lab at 375x812: zero overflow, runout texture filters & EQR strip visible', async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    const monitors = attachPageMonitors(page);

    await page.goto(`${BASE_URL}/hub/training/spot-lab`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-spot-lab-eqr-strip="true"]').first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('tab', { name: /52-Card Runout Shift Matrix/i }).click();
    await expect(page.locator('[data-runout-texture-filters="true"]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(500);

    await assertNoHorizontalOverflow(page, '/hub/training/spot-lab');
    expect(monitors.pageErrors, 'uncaught page errors on /hub/training/spot-lab').toEqual([]);
  });

  test('/hub/training/diagnostic at 375x812: pos-street heatmap & share card visible with zero 401s', async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    const monitors = attachPageMonitors(page);

    await page.goto(`${BASE_URL}/hub/training/diagnostic`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-diagnostic-pos-street-heatmap="true"]').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-diagnostic-share-card="true"]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(500);

    await assertNoHorizontalOverflow(page, '/hub/training/diagnostic');
    expect(monitors.pageErrors, 'uncaught page errors on /hub/training/diagnostic').toEqual([]);
    expect(monitors.unauthorized, 'unexpected signed-out 401 requests on /hub/training/diagnostic').toEqual([]);
  });

  test('/hub/training/daily-challenge at 375x812: spoiler-free share & earned streak shield visible', async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    const monitors = attachPageMonitors(page);

    await page.goto(`${BASE_URL}/hub/training/daily-challenge`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-daily-spoiler-free-share="true"]').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-earned-streak-shield="true"]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(500);

    await assertNoHorizontalOverflow(page, '/hub/training/daily-challenge');
    expect(monitors.pageErrors, 'uncaught page errors on /hub/training/daily-challenge').toEqual([]);
  });

  test('/hub/training/range-builder at 375x812: personal range library visible with zero 401s', async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    const monitors = attachPageMonitors(page);

    await page.goto(`${BASE_URL}/hub/training/range-builder`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-personal-range-library="true"]').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(500);

    await assertNoHorizontalOverflow(page, '/hub/training/range-builder');
    expect(monitors.pageErrors, 'uncaught page errors on /hub/training/range-builder').toEqual([]);
    expect(monitors.unauthorized, 'unexpected signed-out 401 requests on /hub/training/range-builder').toEqual([]);
  });

  test('/hub/training/hand-history-upload: live natural-language spot entry parses a sample hand cleanly', async ({ page }) => {
    const monitors = attachPageMonitors(page);

    await page.goto(`${BASE_URL}/hub/training/hand-history-upload`, { waitUntil: 'domcontentloaded' });
    const nlPanel = page.locator('[data-live-nl-spot-entry="true"]').first();
    await expect(nlPanel).toBeVisible({ timeout: 30_000 });

    const input = nlPanel.locator('textarea, input[type="text"]').first();
    await expect(input).toBeVisible({ timeout: 15_000 });
    await input.fill('Live 2/5 100bb effective. BTN opens 2.5bb, hero in SB 3-bets As Ks to 10bb, BTN calls. Flop Qs 7s 2d, hero c-bets 6bb.');

    const parseButton = nlPanel.getByRole('button', { name: /parse|analyze|convert|extract/i }).first();
    await expect(parseButton).toBeVisible({ timeout: 15_000 });
    await parseButton.click();

    await expect(nlPanel).toContainText(/As\s*Ks|AKs|Qs|BTN|SB|Flop/i, { timeout: 15_000 });
    expect(monitors.pageErrors, 'uncaught page errors during natural-language hand parse').toEqual([]);
  });

  test('Public Training APIs, OG SVG cards, and fail-closed auth endpoints obey Wave 16 contracts', async ({ request }) => {
    // 1. /api/training/health
    const healthRes = await request.get(`${BASE_URL}/api/training/health`);
    expect(healthRes.status()).toBe(200);
    const serverTiming = healthRes.headers()['server-timing'] || '';
    expect(serverTiming.length, 'GET /api/training/health must emit Server-Timing header').toBeGreaterThan(0);
    const healthJson = await healthRes.json();
    expect(healthJson).toHaveProperty('coverageGaps');

    // 2. OG SVG cards
    for (const ogPath of ['/api/og/training-daily-card', '/api/og/training-diagnostic-card']) {
      const ogRes = await request.get(`${BASE_URL}${ogPath}`);
      expect(ogRes.status(), `GET ${ogPath} must return 200`).toBe(200);
      expect(String(ogRes.headers()['content-type'] || '')).toContain('image/svg+xml');
      const svgBody = await ogRes.text();
      expect(svgBody).toContain('<svg');
    }

    // 3. Fail-closed 401 endpoints without Authorization
    for (const authPath of [
      '/api/training/preferences',
      '/api/training/range-library',
      '/api/training/coach-assignments',
      '/api/training/ops-funnel',
    ]) {
      const authRes = await request.get(`${BASE_URL}${authPath}`);
      expect(authRes.status(), `Unauthenticated GET ${authPath} must fail closed with 401`).toBe(401);
    }
  });
});
