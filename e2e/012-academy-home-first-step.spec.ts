import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test('a fresh phone opens each Academy destination without starting a lesson', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const response = await page.goto('/hub/poker-academy');
  expect(response?.status()).toBe(200);

  const start = page.getByRole('link', { name: 'Start My First Lesson', exact: true });
  await expect(start).toHaveAttribute('href', /course-1-1\?lesson=lesson-1-1-1$/);
  await expect(page.getByRole('heading', { name: 'Meet The Cards' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Poker Academy', exact: true });
  await expect(nav.getByRole('link')).toHaveText(['Home', 'Chapters', 'Videos', 'Practice', 'My Study']);
  await expect(page.getByRole('region', { name: 'Course Overview' }).getByRole('button')).toHaveCount(6);
  await expect(page.locator('#video-library')).toHaveCount(0);
  await expect(page.getByText('Glossary & Study Tools', { exact: true })).toHaveCount(0);
  const sample = page.getByRole('link', { name: 'Try A Sample Hand', exact: true });
  await sample.click();
  await expect(page.getByRole('region', { name: 'An Illustrated Hold’em Hand' })).toBeVisible();
  await nav.getByRole('link', { name: 'Videos' }).click();
  const library = page.locator('#video-library');
  await expect(library).toBeVisible();
  await expect(library.getByRole('button', { name: /Watch Club Arena Guide/i })).toHaveCount(52);
  await library.getByRole('button', { name: /Lesson Examples/i }).click();
  await expect(library.getByRole('button', { name: /Watch Club Arena Guide/i })).toHaveCount(27);
  await library.getByRole('button', { name: /On-Demand Guides/i }).click();
  await expect(library.getByRole('button', { name: /Watch Club Arena Guide/i })).toHaveCount(25);
  await library.getByRole('button', { name: /Watch Club Arena Guide/i }).first().click();
  await expect(library.locator('video')).toBeVisible();
  await nav.getByRole('link', { name: 'My Study' }).click();
  await expect(page.getByText('Glossary & Study Tools', { exact: true })).toBeVisible();
  await nav.getByRole('link', { name: 'Home' }).click();
  await expect(start).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue Learning', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a reader jumps by page number and returns to their actual last lesson', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/hub/poker-academy');
  await expect(page.getByRole('heading', { name: 'Course Overview' })).toBeVisible();
  const jump = page.getByRole('region', { name: 'Jump To Page' });
  const input = jump.getByLabel('Page Number');
  for (const value of ['0', '1.5', '101', 'abc']) {
    await input.fill(value);
    await input.press('Enter');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/\/hub\/poker-academy$/);
  }
  await input.fill('100');
  await expect(jump).toContainText('Page 100');
  await expect(jump).toContainText('Chapter 5');
  await input.fill('2');
  await expect(jump).toContainText('How a Hand Is Won');
  await input.press('Enter');
  await expect(page).toHaveURL(/course-1-1\?lesson=lesson-1-1-2$/);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sp_academy_last_visited_v1') || '{}').lessonId)).toBe('lesson-1-1-2');
  await page.goto('/hub/poker-academy');
  await expect(page.getByRole('heading', { name: /^How A Hand Is Won$/i })).toBeVisible();
  await expect(page.getByText(/Page 2 Of 100/i).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue Learning' })).toHaveAttribute('href', /lesson=lesson-1-1-2$/);
  await page.getByRole('region', { name: 'Course Overview' }).getByRole('button', { name: /After The Flop/i }).click();
  await expect(page.locator('#academy-chapter h3')).toHaveText('After The Flop');
});
