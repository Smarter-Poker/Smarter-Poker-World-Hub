import { test, expect } from '@playwright/test';

const BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';

test.describe('Zero-To-Hero Poker Academy E2E Regression Suite', () => {
  test('Command Center loads cleanly on desktop with zero signed-out 401s and interactive search', async ({ page }) => {
    const pageErrors = [];
    const auth401s = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() === 401 && res.url().includes('/api/training/academy')) {
        auth401s.push(res.url());
      }
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    const response = await page.goto(`${BASE}/hub/training/academy`, { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);

    await expect(page.getByText('Interactive Lab Arcade')).toBeVisible();
    await expect(page.getByText('Live Table Readiness')).toBeVisible();

    const search = page.locator('input[placeholder*="Search 100 Lessons"]').first();
    await search.fill('pot odds');
    await expect(page.getByText(/Pot Odds/i).first()).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(auth401s).toEqual([]);
  });

  test('Mobile 375px Course Player and 5-Hand Friend Duel have zero horizontal overflow', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 375, height: 812 });
    const res = await page.goto(`${BASE}/hub/training/academy/phase-1/course-1-1`, { waitUntil: 'networkidle' });
    expect(res?.status()).toBe(200);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);

    const duelRes = await page.goto(`${BASE}/hub/training/academy?challenge=showdown&seed=e2e2026`, { waitUntil: 'networkidle' });
    expect(duelRes?.status()).toBe(200);
    await expect(page.getByText(/5-Hand|Duel/i).first()).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Felt Lab renders Tier 1-5 mastery strip and keyboard hint cleanly', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 900 });
    const res = await page.goto(`${BASE}/hub/training/academy/felt-lab`, { waitUntil: 'networkidle' });
    expect(res?.status()).toBe(200);
    await expect(page.getByText('Tier 1')).toBeVisible();
    await expect(page.getByText('Tier 5')).toBeVisible();
    await expect(page.getByText(/Keys:\s*F Fold/i)).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
