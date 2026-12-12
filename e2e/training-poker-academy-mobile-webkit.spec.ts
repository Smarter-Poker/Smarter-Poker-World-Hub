import { test, expect } from '@playwright/test';
import { advanceGuestCheckpoint } from './fixtures/academyGuestCheckpoint';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
test.setTimeout(60000);

test.beforeEach(async ({ context }) => {
  await installRealtimeSessionGuard(context);
  await context.route(/\/api\/training\/academy\/(?:telemetry|tutor)(?:[/?#]|$)/, async (route) => {
    await route.continue({
      headers: {
        ...route.request().headers(),
        'x-academy-synthetic-test': '1',
      },
    });
  });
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
    await page.setViewportSize({ width: 390, height: 844 });
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const res = await page.goto(`${BASE}/hub/training/academy/phase-1/course-1-1`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    expect(res?.status()).toBe(200);

    const reader = page.locator('article[data-academy-reader]');
    const pager = reader.getByRole('navigation', { name: 'Lesson pages' });
    const title = reader.getByRole('heading', { level: 1 });
    await expect(title).toHaveText('Meet The Cards', { useInnerText: true });
    const copy = reader.locator('h1 + p');
    const bodySize = () => copy.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    expect(await bodySize()).toBeGreaterThanOrEqual(22);
    expect(await title.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(36);
    const queen = reader.locator('[data-foundation]').getByRole('img', { name: /^queen of spades$/i });
    expect((await queen.boundingBox())?.width).toBeGreaterThanOrEqual(170);
    const next = pager.getByRole('button', { name: /^Next\b/ });
    const nextBounds = await next.boundingBox();
    expect(nextBounds?.height).toBeGreaterThanOrEqual(48);
    expect(nextBounds && nextBounds.y + nextBounds.height).toBeGreaterThanOrEqual(844 * .9);
    await expect(next).toBeInViewport();
    await expect(pager.getByRole('button')).toHaveText(['Previous', 'Next']);
    await expect(pager.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await advanceGuestCheckpoint(next, 'tap');
    await expect(title).toHaveText(/reading card ranks/i);
    await expect(reader.locator('[data-foundation="ranks"]').getByRole('img')).toHaveCount(13);
    await advanceGuestCheckpoint(next, 'tap');
    await expect(title).toHaveText(/the four suits/i);
    // The teaching figure's four queens. Quick Activity cards are named with
    // where they sit ("queen of spades, Quick Activity"), so the figure is
    // scoped explicitly and the names are matched whole.
    const suits = reader.locator('[data-foundation]').getByRole('img', { name: /^queen of \w+$/i });
    await expect(suits).toHaveCount(4);
    for (const suit of await suits.all()) {
      const bounds = await suit.boundingBox();
      expect(bounds?.width).toBeGreaterThanOrEqual(90);
      expect(bounds && bounds.height / bounds.width).toBeCloseTo(1.4, 1);
    }

    await page.setViewportSize({ width: 320, height: 568 });
    const regularSize = await bodySize();
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    expect(await bodySize()).toBeGreaterThan(regularSize);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
    await pager.getByRole('button', { name: 'Previous' }).scrollIntoViewIfNeeded();
    await pager.getByRole('button', { name: 'Previous' }).tap();
    await expect(title).toHaveText(/reading card ranks/i);
    await pager.getByRole('button', { name: 'Previous' }).tap();
    await expect(title).toHaveText(/meet the cards/i);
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
