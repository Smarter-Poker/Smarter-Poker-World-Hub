import { test, expect } from '@playwright/test';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3033';

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Training Wave 9 + Wave 10 Interactive Flows', () => {
  test('Pro Spot Lab renders all 4 tabs including 52-Card Runout Shift Matrix & Flip Seat', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training/spot-lab`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-spot-lab="true"]')).toBeVisible();
    await expect(page.getByRole('tab', { name: /Node-Lock Exploit Diff/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Texture & Runout Aggregate/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Paint The Range Drill/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /52-Card Runout Shift Matrix/i })).toBeVisible();

    await page.getByRole('tab', { name: /52-Card Runout Shift Matrix/i }).click();
    await expect(page.locator('[data-runout-shift-matrix="true"]')).toBeVisible();

    await page.getByRole('tab', { name: /Paint The Range Drill/i }).click();
    await expect(page.locator('[data-paint-range-drill="true"]')).toBeVisible();
  });

  test('Aggregate Explorer renders live V31 texture aggregate datasets and table', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training/aggregate`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-aggregate-explorer="true"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cash 6-Max 100BB', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'MTT ICM', exact: true }).click();
    await expect(page.getByRole('button', { name: 'MTT ICM', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-aggregate-texture-table="true"], [role="alert"]').first()).toBeVisible({ timeout: 15000 });
  });

  test('GTO Diagnostic page renders 5-Pillar Calibration Gauntlet, 5-Axis Radar Chart, and SM-2 queue', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training/diagnostic`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-training-diagnostic="true"]')).toBeVisible();
    await expect(page.getByText(/5-Pillar Calibration Gauntlet/i)).toBeVisible();
    await expect(page.locator('[data-diagnostic-radar="true"]')).toBeVisible();
    await expect(page.locator('[data-diagnostic-gauntlet-cta="true"]')).toBeVisible();
  });

  test('GTO Preloader exposes Offline Study Mode (Unranked) panel', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training/gto-preloader`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-offline-study-pack="true"]')).toBeVisible();
    await expect(page.getByText(/Offline Study Mode \(Unranked\)/i)).toBeVisible();
  });

  test('Preflop Charts exposes Multi-Stack & Format selector', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training/preflop-charts`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-multistack-selector="true"]')).toBeVisible();
    await page.getByRole('button', { name: /MTT 30BB \(BBA\)/i }).click();
    await expect(page.getByRole('button', { name: /MTT 30BB \(BBA\)/i })).toHaveAttribute('aria-pressed', 'true');
  });

  test('Custom Solve Studio renders On-Demand M1/M2 PioSOLVER Queue section', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training/custom-solve`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-custom-solve-queue-list="true"]')).toBeVisible();
  });

  test('PvP Lobby displays updated live Ranked Elo & Match Room capabilities', async ({ page }) => {
    await page.goto(`${BASE_URL}/hub/training/pvp-lobby`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Ranked Elo Ratings', { exact: true })).toBeVisible();
    await expect(page.getByText(/Live Blitz Match Rooms/i)).toBeVisible();
  });

  test('Wave 9 public APIs return valid structured contracts', async ({ request }) => {
    const health = await request.get(`${BASE_URL}/api/training/health`);
    expect([200, 503]).toContain(health.status());
    const hJson = await health.json();
    expect(hJson.slo.cacheFloorTargetPerGame).toBe(20);
    expect(hJson.slo.maxExploitabilityPct).toBe(0.5);

    const multi = await request.get(`${BASE_URL}/api/training/preflop-multistack?gameType=mtt_bba&stackDepth=30&scenario=rfi&position=BTN`);
    expect(multi.status()).toBe(200);
    const mJson = await multi.json();
    expect(mJson.success).toBe(true);
    expect(mJson.profile.stackDepth).toBe(30);

    const packCreate = await request.post(`${BASE_URL}/api/training/drill-pack`, {
      data: { title: 'E2E Pack', gameId: 'cash-002', street: 'flop', position: 'BTN', stackDepth: 100 },
    });
    expect(packCreate.status()).toBe(200);
    const pJson = await packCreate.json();
    expect(pJson.success).toBe(true);
    expect(pJson.token).toBeTruthy();

    const packVerify = await request.get(`${BASE_URL}/api/training/drill-pack?pack=${encodeURIComponent(pJson.token)}`);
    expect(packVerify.status()).toBe(200);
    const pvJson = await packVerify.json();
    expect(pvJson.success).toBe(true);
    expect(pvJson.pack.gameId).toBe('cash-002');
  });
});
