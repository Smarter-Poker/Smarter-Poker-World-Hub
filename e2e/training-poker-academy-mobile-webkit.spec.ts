import { test, expect } from '@playwright/test';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
test.setTimeout(60000);

test.beforeEach(async ({ context }) => {
  await installRealtimeSessionGuard(context);
  await context.route('https://placeholder.supabase.co/**', (route) =>
    route.fulfill({
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*',
      },
      contentType: 'application/json',
      body: JSON.stringify({ status: 'ok' }),
    })
  );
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

    await expect(page.locator('main').first()).toBeVisible({ timeout: 15000 });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow, 'Mobile Safari horizontal overflow on /hub/training/academy').toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
    expect(auth401s).toEqual([]);
  });

  test('2. Course Player renders with zero overflow & zero page errors on iPhone WebKit', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const res = await page.goto(`${BASE}/hub/training/academy/phase-1/course-1-1`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    expect(res?.status()).toBe(200);

    const reader = page.locator('article[data-academy-reader]');
    const pager = reader.getByRole('navigation', { name: 'Lesson pages' });
    await expect(reader.getByRole('heading', { level: 1 })).toHaveText(/meet the cards/i);
    await expect(pager.getByRole('button')).toHaveText(['Previous', 'Next']);
    await expect(pager.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await pager.getByRole('button', { name: 'Next' }).tap();
    await expect(reader.getByRole('heading', { level: 1 })).toHaveText(/the four suits/i);
    await pager.getByRole('button', { name: 'Previous' }).tap();
    await expect(reader.getByRole('heading', { level: 1 })).toHaveText(/meet the cards/i);
    await expect(page.getByRole('navigation', { name: 'Poker Academy', exact: true })).toBeHidden();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow, 'Mobile Safari horizontal overflow on Course 1.1').toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });

  test('3. Felt Lab renders with zero overflow & zero page errors on iPhone WebKit', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const res = await page.goto(`${BASE}/hub/training/academy/felt-lab`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    expect(res?.status()).toBe(200);

    await expect(page.locator('main').first()).toBeVisible({ timeout: 15000 });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow, 'Mobile Safari horizontal overflow on /hub/training/academy/felt-lab').toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });
});
