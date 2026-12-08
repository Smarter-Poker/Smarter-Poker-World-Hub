import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });

test.beforeEach(async ({ context }) => {
  await context.route('**/rest/v1/reddit_start_events*', route => route.fulfill({ status: 204 }));
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'globalPrivacyControl', { configurable: true, value: true });
  });
});

test('the quiz and signup remain usable when a player rotates a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/start');
  const hand = page.locator('.quiz-hand').first();
  await hand.getByRole('button').first().click();
  await expect(hand.locator('.explain')).toBeVisible();

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(hand.locator('.explain')).toBeVisible();
  await expect(hand.getByRole('button').first()).toBeInViewport({ ratio: 1 });
  await page.locator('#save-result').click();
  await expect(page.locator('#start-email')).toBeInViewport({ ratio: 1 });

  await page.locator('#start-email').fill('layout@example.invalid');
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(page.locator('#start-email')).toHaveValue('layout@example.invalid');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('a wider monitor keeps the usable quiz column at least as wide', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/start');
  const answer = page.locator('#quiz').getByRole('button').first();
  const desktop = await answer.evaluate(element => element.clientWidth);

  await page.setViewportSize({ width: 3440, height: 1440 });
  const ultrawide = await answer.evaluate(element => element.clientWidth);
  expect(ultrawide).toBeGreaterThanOrEqual(desktop);
  await expect(answer).toBeInViewport({ ratio: 1 });
});
