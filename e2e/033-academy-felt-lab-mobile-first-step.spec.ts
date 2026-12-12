import { expect, test } from '@playwright/test';

test.use({
  storageState: { cookies: [], origins: [] },
  extraHTTPHeaders: { 'x-academy-synthetic-test': '1' },
});

test('Felt Lab keeps table play primary and guided practice discoverable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/hub/training/academy/felt-lab');

  const academyNav = page.getByRole('navigation', { name: 'Poker Academy' });
  await expect(academyNav.getByRole('link')).toHaveText(['Home', 'Chapters', 'Videos', 'Practice', 'My Study']);
  await expect(academyNav.getByRole('link', { name: 'Practice', exact: true })).toHaveAttribute('aria-current', 'page');

  await expect(page.getByText('Your Turn', { exact: true })).toBeVisible();
  const primaryAction = page.locator('.sp-fl-action-btn').first();
  await expect(primaryAction).toBeVisible();
  await expect(primaryAction).toBeEnabled();
  const decisionCopy = page.locator('.sp-fl-decisions p').first();
  expect(await decisionCopy.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18);
  const dealtCard = page.locator('[data-arena-table] [aria-label^="Hero Card "] [data-arena-card]').first();
  await expect(dealtCard).toBeVisible();
  await expect.poll(async () => (await dealtCard.boundingBox())?.width || 0).toBeGreaterThanOrEqual(53);

  const guided = page.locator('details.guided-practice-option');
  await expect(guided.getByText('Want a guided hand?', { exact: false })).toBeVisible();
  await expect(guided.getByRole('link', { name: 'Start guided practice' })).toBeHidden();
  await guided.locator('summary').click();
  const guidedLink = guided.getByRole('link', { name: 'Start guided practice' });
  await expect(guidedLink).toBeVisible();
  await expect(guidedLink).toHaveAttribute('href', /drill=showdown/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
