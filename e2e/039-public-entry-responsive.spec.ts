import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });

test('public entry actions remain reachable when a phone rotates', async ({ page }) => {
  await page.setViewportSize({ width: 812, height: 375 });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Create Free Account', exact: true }).first()).toBeInViewport({ ratio: 1 });

  await page.goto('/auth/login');
  await expect(page.getByLabel('Email Address', { exact: true })).toBeInViewport({ ratio: 1 });

  await page.goto('/auth/signup');
  await expect(page.getByRole('button', { name: 'Continue With Google' })).toBeInViewport({ ratio: 1 });
  await page.getByLabel('First Name', { exact: true }).fill('Layout');
  await page.getByLabel('Last Name', { exact: true }).fill('Review');
  await page.getByLabel('Email Address', { exact: true }).fill('layout@example.invalid');
  await page.getByLabel('Password', { exact: true }).fill('OnlyForLayoutProof42!');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Profile Details' })).toBeVisible();

  // Reset the natural scroll after Playwright brought Continue into view.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(page.getByLabel('Birth Month', { exact: true })).toBeInViewport({ ratio: 1 });
  for (const width of [280, 320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  }
});

test('the welcome artwork leaves its heading, action and directory in view on ultrawide displays', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1080 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your Poker World, Connected' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('link', { name: 'Create Free Account', exact: true }).first()).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('Explore Smarter.Poker', { exact: true })).toBeInViewport({ ratio: 1 });
});
