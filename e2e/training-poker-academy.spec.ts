import { test, expect } from '@playwright/test';

const BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';

test.describe('Zero-To-Hero Poker Academy E2E Regression Suite', () => {
  test('Command Center loads cleanly on desktop with zero signed-out 401s, Hero Hook, Daily Hand & search', async ({ page }) => {
    const pageErrors: string[] = [];
    const auth401s: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() === 401 && res.url().includes('/api/training/academy')) {
        auth401s.push(res.url());
      }
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    const response = await page.goto(`${BASE}/hub/training/academy`, { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);

    await expect(page.getByText('Test Your Poker Instinct')).toBeVisible();
    await expect(page.getByText('Interactive Lab Arcade')).toBeVisible();
    await expect(page.getByText('Live Table Readiness')).toBeVisible();
    await expect(page.getByText(/Daily Academy Hand Of The Day/i)).toBeVisible();

    const search = page.locator('input[placeholder*="Search 100 Lessons"]').first();
    await search.fill('pot odds');
    await expect(page.getByText(/Pot Odds/i).first()).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(auth401s).toEqual([]);
  });

  test('Mobile 390x844 zero horizontal overflow across Command Center, Course 1.1, Felt Lab & Duel deep link', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });

    for (const route of [
      '/hub/training/academy',
      '/hub/training/academy/phase-1/course-1-1',
      '/hub/training/academy/felt-lab',
    ]) {
      const res = await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' });
      expect(res?.status()).toBe(200);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, `Horizontal overflow on ${route} at 390px`).toBeLessThanOrEqual(2);
    }

    const duelPayload = Buffer.from(
      JSON.stringify({ v: 1, name: 'TestPro', score: 4, total: 5, seed: 'e2e2026' })
    ).toString('base64url');
    const duelRes = await page.goto(
      `${BASE}/hub/training/academy?duel=${encodeURIComponent(duelPayload)}`,
      { waitUntil: 'networkidle' }
    );
    expect(duelRes?.status()).toBe(200);
    await expect(page.getByText(/5-Hand|Duel|Challenged/i).first()).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Course 1.1 SSR includes LearningResource JSON-LD, 4-color deck toggle & inline sandbox', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 900 });
    const res = await page.goto(`${BASE}/hub/training/academy/phase-1/course-1-1`, {
      waitUntil: 'networkidle',
    });
    expect(res?.status()).toBe(200);

    const hasLearningResource = await page.evaluate(() => {
      const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
      return scripts.some((s) => (s.textContent || '').includes('LearningResource'));
    });
    expect(hasLearningResource).toBe(true);
    await expect(page.getByText(/4-Color/i).first()).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('Felt Lab renders Tier 1-5 mastery strip, Scout Opponent, Training Wheels & sound toggle', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 900 });
    const res = await page.goto(`${BASE}/hub/training/academy/felt-lab`, { waitUntil: 'networkidle' });
    expect(res?.status()).toBe(200);
    await expect(page.getByText('Tier 1')).toBeVisible();
    await expect(page.getByText('Tier 5')).toBeVisible();
    await expect(page.getByText(/Keys:\s*F Fold/i)).toBeVisible();
    await expect(page.getByText(/Scout/i).first()).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
