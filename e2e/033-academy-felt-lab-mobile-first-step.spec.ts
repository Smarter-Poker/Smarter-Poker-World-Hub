import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test('Felt Lab keeps table play primary and guided practice discoverable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/hub/training/academy/felt-lab');

  const academyNav = page.getByRole('navigation', { name: 'Poker Academy' });
  await expect(academyNav.getByRole('link', { name: 'Course Home' })).toBeVisible();
  const moreAcademy = academyNav.getByText('More Academy', { exact: true });
  await expect(moreAcademy).toBeVisible();
  await expect(academyNav.getByRole('link', { name: 'Training Games' })).toBeHidden();
  await moreAcademy.click();
  await expect(academyNav.getByRole('link', { name: 'Training Games' })).toBeVisible();
  await expect(academyNav.getByRole('link', { name: 'Roadmaps' })).toBeVisible();

  await expect(page.getByText('Your Turn', { exact: true })).toBeVisible();
  const primaryAction = page.locator('.sp-fl-action-btn').first();
  await expect(primaryAction).toBeVisible();
  await expect(primaryAction).toBeEnabled();

  const guided = page.locator('details.guided-practice-option');
  await expect(guided.getByText('Want a guided hand?', { exact: false })).toBeVisible();
  await expect(guided.getByRole('link', { name: 'Start guided practice' })).toBeHidden();
  await guided.locator('summary').click();
  const guidedLink = guided.getByRole('link', { name: 'Start guided practice' });
  await expect(guidedLink).toBeVisible();
  await expect(guidedLink).toHaveAttribute('href', /drill=showdown/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
