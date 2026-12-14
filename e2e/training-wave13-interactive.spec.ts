import { test, expect } from '@playwright/test';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3033';

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Training Wave 13 Interactive Surfaces & Public APIs', () => {
  test('Public APIs /api/training/spot-of-the-day and /api/training/health return valid Wave 13 contracts', async ({ request }) => {
    const spotRes = await request.get(`${BASE_URL}/api/training/spot-of-the-day`);
    expect(spotRes.status()).toBe(200);
    const spotJson = await spotRes.json();
    expect(spotJson.success).toBe(true);
    expect(spotJson.dateCST).toBeTruthy();
    expect(spotJson.spotLabUrl).toBeTruthy();

    const healthRes = await request.get(`${BASE_URL}/api/training/health`);
    expect([200, 503]).toContain(healthRes.status());
    const healthJson = await healthRes.json();
    expect(healthJson.observability?.rateLimitedApiCoverage).toBe('100%');
  });

  test('/hub/training renders Consolidated 7-Workspace Navigation Dock, Auto-Pilot Curriculum, Choose A Drill, and JSON-LD', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training`, { waitUntil: 'domcontentloaded' });
    const jsonLdCount = await page.locator('script[type="application/ld+json"]').count();
    expect(jsonLdCount).toBeGreaterThan(0);

    await page.goto(`${BASE_URL}/hub/training?tab=tools`, { waitUntil: 'domcontentloaded' });
    const dock = page.locator('[data-training-workspace-dock="true"]');
    await expect(dock).toBeVisible();
    await expect(dock.locator('[data-workspace-link]')).toHaveCount(7);

    await page.goto(`${BASE_URL}/hub/training?tab=plan`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-autopilot-curriculum="true"]')).toBeVisible();
    await expect(page.locator('[data-open-placement-modal="true"]')).toBeVisible();
    await page.getByRole('button', { name: 'Choose A Drill', exact: true }).click();
    const chooser = page.getByRole('dialog', { name: 'Choose A Drill' });
    await expect(chooser).toBeVisible();
    await expect(chooser.locator('[data-study-game="cash-002"]')).toBeVisible();
    await expect(chooser.locator('[data-study-game="cash-001"]')).toHaveCount(0);
    await chooser.getByRole('button', { name: 'Close' }).click();
    await expect(chooser).toBeHidden();
  });

  test('/hub/training/spot-lab renders Population Exploit Nodelock Presets, Equity-CDF Curve, Range String IO, and Play Full Hand Vs. Pio', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training/spot-lab`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-population-exploit-presets="true"]')).toBeVisible();
    await expect(page.locator('[data-spot-lab-equity-cdf="true"]')).toBeVisible();
    await expect(page.locator('[data-spot-lab-range-io="true"]')).toBeVisible();
    await expect(page.locator('[data-spot-lab-play-pio="true"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play Full Hand Vs. Pio', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Over-Folding Micro Pool', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Over-Folding Micro Pool', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('/hub/training/gto-preloader renders IndexedDB Offline Study Pack and storage engine badge', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training/gto-preloader`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-offline-study-pack="true"]')).toBeVisible();
    await expect(page.locator('[data-offline-storage-engine]')).toBeVisible();
  });

  test('/hub/training/daily-challenge renders Spot Of The Day card and JSON-LD Quiz schema', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training/daily-challenge`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-spot-of-the-day="true"]')).toBeVisible();
    await expect(page.locator('[data-share-spot-permalink="true"]')).toBeVisible();
    const jsonLdCount = await page.locator('script[type="application/ld+json"]').count();
    expect(jsonLdCount).toBeGreaterThan(0);
  });

  test('/hub/training/pvp-lobby renders Ranked Season Divisions & 8-Player Blitz Bracket', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training/pvp-lobby`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-pvp-season-divisions="true"]')).toBeVisible();
    await expect(page.locator('[data-share-pvp-feed="true"]')).toBeVisible();
  });

  test('/hub/training/diagnostic renders Bankroll & Training ROI section with ZERO 401 errors when signed out', async ({ page }) => {
    const unauthorizedResponses: string[] = [];
    page.on('response', (res) => {
      if (res.status() === 401 && res.url().includes('/api/training/')) {
        unauthorizedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto(`${BASE_URL}/hub/training/diagnostic`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-training-bankroll-roi="true"]')).toBeVisible();
    await page.waitForTimeout(800);
    expect(unauthorizedResponses).toEqual([]);
  });

  test('/hub/training/range-builder renders Range String IO wired to the live 13x13 matrix', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training/range-builder`, { waitUntil: 'domcontentloaded' });
    const ioBar = page.locator('[data-range-string-io="true"]');
    await expect(ioBar).toBeVisible();
    await ioBar.locator('input[type="text"]').fill('QQ+, AKs');
    await ioBar.getByRole('button', { name: 'Import To Matrix', exact: true }).click();
    await expect(ioBar.getByRole('status')).toContainText(/Imported 4 Hands/i);
  });
});
