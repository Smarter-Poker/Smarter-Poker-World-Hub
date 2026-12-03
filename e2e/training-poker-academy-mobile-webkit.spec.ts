import { test, expect } from '@playwright/test';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
test.setTimeout(60000);

test.beforeEach(async ({ context }) => {
  await installRealtimeSessionGuard(context);
});

const BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';

test.describe('Zero-To-Hero Poker Academy Mobile Safari / WebKit Smoke', () => {
  test('1. Command Center renders cleanly on iPhone WebKit (390x844) with zero overflow & zero 401s', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const auth401s: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() === 401 && res.url().includes('/api/training/academy')) {
        auth401s.push(res.url());
      }
    });

    const res = await page.goto(`${BASE}/hub/training/academy`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    expect(res?.status()).toBe(200);

    await expect(page.getByText('Test Your Poker Instinct')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/60-Second Pre-Session Ritual/i)).toBeVisible({ timeout: 15000 });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow, 'Mobile Safari horizontal overflow on /hub/training/academy').toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
    expect(auth401s).toEqual([]);
  });

  test('2. Course Player renders 4-Color toggle, Felt Spot bridge & zero overflow on iPhone WebKit', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const res = await page.goto(`${BASE}/hub/training/academy/phase-1/course-1-1`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    expect(res?.status()).toBe(200);

    await expect(page.getByText(/4-Color/i).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Practice This Exact Spot On The Felt/i).first()).toBeVisible({
      timeout: 15000,
    });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow, 'Mobile Safari horizontal overflow on Course 1.1').toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });

  test('3. Felt Lab renders Tier 1, Table Look picker & variant bar with zero overflow on iPhone WebKit', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const res = await page.goto(`${BASE}/hub/training/academy/felt-lab`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    expect(res?.status()).toBe(200);

    await expect(page.getByText('Tier 1')).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /Table Look/i }).first()).toBeVisible({
      timeout: 15000,
    });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow, 'Mobile Safari horizontal overflow on /hub/training/academy/felt-lab').toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });
});
